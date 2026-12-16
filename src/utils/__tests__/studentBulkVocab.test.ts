import assert from 'node:assert/strict';
import {
  clearForceDemoMode,
  clearSupabaseConfig,
  saveSupabaseConfig,
  setSupabaseBaseFetchForTests,
  STUDENT_TOKEN_HEADER,
} from '../../services/supabaseClient';
import { vocabLibraryDomain } from '../../services/domains/vocabLibraryDomain';
import {
  clearStudentSessionSync,
  saveStudentSessionSync,
} from '../studentSessionStorage';
import {
  MAX_STUDENT_BULK_VOCAB_ITEMS,
  SAMPLE_STUDENT_VOCAB_BULK_TEXT,
  extractHeadwordAndPos,
  parseVocabBulkText,
} from '../vocabBulkParser';

console.log('Running studentBulkVocab.test.ts...');

// 1. Parser extracts POS/IPA, preserves mid-phrase parens & URLs, and handles all delimiters
{
  assert.deepEqual(extractHeadwordAndPos('itinerary (n) /aɪˈtɪn.ər.er.i/'), {
    word: 'itinerary',
    partOfSpeech: '(n) /aɪˈtɪn.ər.er.i/',
  });
  assert.deepEqual(extractHeadwordAndPos('reimburse /ˌriː.ɪmˈbɜːs/ (v)'), {
    word: 'reimburse',
    partOfSpeech: '(v) /ˌriː.ɪmˈbɜːs/',
  });
  assert.deepEqual(extractHeadwordAndPos('in the (best) interests of'), {
    word: 'in the (best) interests of',
    partOfSpeech: '',
  });

  const sampleRows = parseVocabBulkText(SAMPLE_STUDENT_VOCAB_BULK_TEXT);
  assert.equal(sampleRows.length, 5);
  assert.equal(sampleRows[0].word, 'itinerary');
  assert.equal(sampleRows[0].part_of_speech, '(n) /aɪˈtɪn.ər.er.i/');
  assert.equal(sampleRows[0].toeic_meaning, 'lịch trình chuyến đi');
  assert.equal(sampleRows[0].example_sentence, 'Please send me your travel itinerary.');
  assert.equal(sampleRows[1].word, 'reimburse');
  assert.equal(sampleRows[1].part_of_speech, '(v)');
  assert.equal(sampleRows[1].toeic_meaning, 'hoàn trả, bồi hoàn chi phí');
  assert.equal(sampleRows[2].word, 'put off');
  assert.equal(sampleRows[2].part_of_speech, '(phr v)');
  assert.equal(sampleRows[2].toeic_meaning, 'trì hoãn');
  assert.equal(sampleRows[3].word, 'tentative');
  assert.equal(sampleRows[4].word, 'resilient');
  assert.equal(sampleRows[4].toeic_meaning, 'kiên cường, phục hồi nhanh');

  const multiFormatRows = parseVocabBulkText(`
Term\tDefinition
|---|---|
1. **up-to-date** (adj) ; cập nhật mới nhất ; Keep your profile up-to-date.
2. delegate -> ủy quyền, giao việc
3. consensus => sự đồng thuận
https://example.com/media.png
4. in the (best) interests of = vì lợi ích tốt nhất của
`);
  assert.equal(multiFormatRows.length, 5);
  assert.equal(multiFormatRows[0].word, 'up-to-date');
  assert.equal(multiFormatRows[0].part_of_speech, '(adj)');
  assert.equal(multiFormatRows[0].toeic_meaning, 'cập nhật mới nhất');
  assert.equal(multiFormatRows[1].word, 'delegate');
  assert.equal(multiFormatRows[1].toeic_meaning, 'ủy quyền, giao việc');
  assert.equal(multiFormatRows[2].word, 'consensus');
  assert.equal(multiFormatRows[2].toeic_meaning, 'sự đồng thuận');
  assert.equal(multiFormatRows[3].word, 'https://example.com/media.png');
  assert.equal(multiFormatRows[3].isValid, false);
  assert.equal(multiFormatRows[4].word, 'in the (best) interests of');
  assert.equal(multiFormatRows[4].toeic_meaning, 'vì lợi ích tốt nhất của');
  console.log('✓ Test 1 passed: parseVocabBulkText delimiters, POS/IPA, URL & phrase guards verified');
}

const store = new Map<string, string>();
const storageStub: Storage = {
  get length() {
    return store.size;
  },
  clear() {
    store.clear();
  },
  getItem(k: string) {
    return store.get(k) ?? null;
  },
  key(i: number) {
    return Array.from(store.keys())[i] ?? null;
  },
  removeItem(k: string) {
    store.delete(k);
  },
  setItem(k: string, v: string) {
    store.set(k, v);
  },
};

const g = globalThis as {
  window?: unknown;
  localStorage?: Storage;
  CustomEvent?: unknown;
};
const prevWin = g.window;
const prevLs = g.localStorage;
const prevCustomEvent = g.CustomEvent;

g.window = {
  localStorage: storageStub,
  sessionStorage: storageStub,
  dispatchEvent: () => true,
};
g.localStorage = storageStub;
g.CustomEvent = class {
  type: string;
  detail: unknown;
  constructor(type: string, init?: { detail?: unknown }) {
    this.type = type;
    this.detail = init?.detail;
  }
};

try {
  const { loadDemoSnapshot } = await import('../../services/demoStore');
  const demoStudent = loadDemoSnapshot().students[0];
  assert.ok(demoStudent?.id);

  // 2. Demo mode skip vs overwrite, progress callback & max cap guard
  {
    const progressEvents: Array<[number, number]> = [];
    const skipRes = await vocabLibraryDomain.studentBulkAddSharedVocabWords({
      pin: '5678',
      studentId: demoStudent.id,
      existingWords: ['existing-demo-word'],
      duplicateMode: 'skip',
      items: [
        { word: 'existing-demo-word', toeicMeaning: 'đã có' },
        { word: 'unique_word_alpha', partOfSpeech: '(n)', toeicMeaning: 'từ alpha' },
        { word: 'UNIQUE_WORD_ALPHA', toeicMeaning: 'trùng trong batch' },
        { word: 'unique_word_beta', partOfSpeech: '(v)', toeicMeaning: 'từ beta' },
      ],
      onProgress: (done, total) => progressEvents.push([done, total]),
    });

    assert.equal(skipRes.added, 2);
    assert.equal(skipRes.skipped, 2);
    assert.equal(skipRes.failed, 0);
    assert.equal(skipRes.cards.length, 2);
    assert.deepEqual(progressEvents, [
      [1, 2],
      [2, 2],
    ]);

    const overwriteRes = await vocabLibraryDomain.studentBulkAddSharedVocabWords({
      pin: '5678',
      studentId: demoStudent.id,
      existingWords: ['unique_word_alpha'],
      duplicateMode: 'overwrite',
      items: [{ word: 'unique_word_alpha', toeicMeaning: 'từ alpha' }],
    });
    assert.equal(overwriteRes.alreadyShared, 1);
    assert.equal(overwriteRes.cards.length, 1);

    await assert.rejects(
      () =>
        vocabLibraryDomain.studentBulkAddSharedVocabWords({
          pin: '5678',
          studentId: demoStudent.id,
          items: Array.from({ length: MAX_STUDENT_BULK_VOCAB_ITEMS + 1 }, (_, i) => ({
            word: `word_${i}`,
            toeicMeaning: `nghĩa ${i}`,
          })),
        }),
      /tối đa 100 từ/i
    );
    console.log('✓ Test 2 passed: Demo mode batch skip, overwrite, progress & cap verified');
  }

  // 3. Live token-only mode calls student_add_shared_vocab_word with x-student-token & isolates per-word error
  {
    clearForceDemoMode();
    saveSupabaseConfig('https://example.supabase.co', 'anon-key-test');
    const fakeToken = 'tok-bulk-0123456789abcdef0123456789abcdef';
    saveStudentSessionSync({
      studentId: demoStudent.id,
      pin: '',
      name: demoStudent.name,
      sessionToken: fakeToken,
      sessionExpiresAt: '2028-01-01T00:00:00Z',
    });

    const rpcTokens: Array<string | null> = [];
    setSupabaseBaseFetchForTests(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof Request
            ? input.url
            : String(input);
      const hdrs = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined)
      );
      rpcTokens.push(hdrs.get(STUDENT_TOKEN_HEADER));
      const bodyObj = JSON.parse(String(init?.body ?? '{}')) as { p_word?: string };

      if (!url.includes('/rpc/student_add_shared_vocab_word')) {
        return new Response('Not Found', { status: 404 });
      }

      if (bodyObj.p_word === 'bad_word') {
        return new Response(JSON.stringify({ message: 'Temporary error' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const isShared = bodyObj.p_word === 'shared_word';
      return new Response(
        JSON.stringify({
          outcome: isShared ? 'already_shared' : 'added_shared',
          matched_library: isShared,
          message: 'OK',
          card: {
            id: `card-${bodyObj.p_word}`,
            teacher_id: 'teacher-1',
            student_id: demoStudent.id,
            word: bodyObj.p_word,
            part_of_speech: '(n)',
            common_trap_meaning: '',
            toeic_meaning: 'nghĩa test',
            example_sentence: '',
            source_label: 'Bulk',
            cohort: 'recent',
            status: 'approved',
            mastery_level: 0,
            next_review_at: '2026-12-17T00:00:00Z',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const liveRes = await vocabLibraryDomain.studentBulkAddSharedVocabWords({
      pin: '',
      studentId: demoStudent.id,
      items: [
        { word: 'new_word', toeicMeaning: 'từ mới' },
        { word: 'bad_word', toeicMeaning: 'từ lỗi' },
        { word: 'shared_word', toeicMeaning: 'từ đã có chung' },
      ],
    });

    assert.equal(liveRes.added, 1);
    assert.equal(liveRes.alreadyShared, 1);
    assert.equal(liveRes.failed, 1);
    assert.deepEqual(liveRes.failedWords, ['bad_word']);
    assert.equal(liveRes.cards.length, 2);
    assert.equal(rpcTokens.length, 3);
    assert.ok(rpcTokens.every((tok) => tok === fakeToken));
    console.log('✓ Test 3 passed: Live token-only batch RPC & partial failure isolation verified');
  }
} finally {
  setSupabaseBaseFetchForTests(null);
  clearStudentSessionSync();
  clearSupabaseConfig();
  g.window = prevWin;
  g.localStorage = prevLs;
  g.CustomEvent = prevCustomEvent;
}

console.log('ALL studentBulkVocab TESTS PASSED!');
