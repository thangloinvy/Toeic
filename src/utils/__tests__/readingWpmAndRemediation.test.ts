import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  demoGetStudentReadingBooks,
  demoImportReadingBookBulk,
  demoSaveStudentReadingSection,
  demoUpsertReadingBook,
  loadDemoSnapshot,
} from '../../services/demoStore';
import {
  REMEDIATION_MAX_EVIDENCE_CHARS,
  checkEvidenceMatch,
  validateRemediationInput,
} from '../multiSelectRemediationEngine';
import {
  calculateReadingWpm,
  computeAverageReadingWpm,
  formatReadingDuration,
  stripMarkdownForEvidenceMatching,
} from '../readingWpmHelper';

function setupMemoryStorage(): void {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, val: string) {
      store.set(key, val);
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
  });
}

function testWpmHelpersAndMarkdownStrip(): void {
  assert.equal(calculateReadingWpm(300, 0), 0);
  assert.equal(calculateReadingWpm(300, 4), 0, '< 5s guard must return 0 WPM');
  assert.equal(calculateReadingWpm(0, 60), 0);
  assert.equal(calculateReadingWpm(300, 120), 150);
  assert.equal(calculateReadingWpm(5000, 5), 1200, 'Should clamp unrealistic WPM at 1200');

  assert.equal(formatReadingDuration(0), '0s');
  assert.equal(formatReadingDuration(45), '45s');
  assert.equal(formatReadingDuration(125), '2p 05s');
  assert.equal(formatReadingDuration(180), '3p');

  assert.equal(
    computeAverageReadingWpm([
      { reading_wpm: 140 },
      { reading_wpm: 0 },
      { reading_wpm: null },
      { reading_wpm: 180 },
    ]),
    160
  );

  const md = `## CHAPTER 1\n\n![Forest Scene](https://example.com/a.webp)\n\nRobin **hunted** deer in *Sherwood Forest* cleanly.`;
  const stripped = stripMarkdownForEvidenceMatching(md);
  assert.equal(stripped.includes('Forest Scene'), false);
  assert.equal(stripped.includes('**'), false);
  assert.equal(stripped.includes('Robin hunted deer in Sherwood Forest cleanly.'), true);
}

function testRemediation250CharAntiCopyLimit(): void {
  assert.equal(REMEDIATION_MAX_EVIDENCE_CHARS, 250);

  const shortValid = 'Robin lived in Sherwood Forest with his merry men and helped the poor.';
  assert.equal(
    validateRemediationInput(shortValid, { maxChars: REMEDIATION_MAX_EVIDENCE_CHARS }).valid,
    true
  );

  const exact240 = `${'Robin helped villagers across England '.repeat(6).trim()}`.slice(0, 240);
  assert.equal(
    validateRemediationInput(exact240, { maxChars: REMEDIATION_MAX_EVIDENCE_CHARS }).valid,
    true
  );

  const over260 = 'Robin of Locksley lived in Sherwood Forest with Little John. '.repeat(6);
  assert.ok(over260.length > 250);
  const longCheck = validateRemediationInput(over260, {
    maxChars: REMEDIATION_MAX_EVIDENCE_CHARS,
  });
  assert.equal(longCheck.valid, false);
  assert.ok(longCheck.message?.includes('250'));

  const storyMd = `# Chapter 1\n\n![Img](https://cdn.test/1.webp)\n\nRosalia was not friends with Carolina; they argued every morning on the ship.`;
  const plainStory = stripMarkdownForEvidenceMatching(storyMd);

  const rejectedCopyAll = checkEvidenceMatch(over260, { passage: plainStory });
  assert.equal(rejectedCopyAll.passed, false);
  assert.ok(rejectedCopyAll.feedback.includes('250'));

  const acceptedQuote = checkEvidenceMatch(
    'Rosalia was not friends with Carolina; they argued every morning on the ship.',
    { passage: plainStory }
  );
  assert.equal(acceptedQuote.passed, true);
}

function testDemoWpmPersistenceAndPreservation(): void {
  setupMemoryStorage();
  const snap = loadDemoSnapshot();
  const student = snap.students[0];
  assert.ok(student, 'Demo student required');

  const book = demoUpsertReadingBook({
    title: 'Robin Hood WPM Test',
    level: 'A2',
    description: '',
    cover_url: null,
    status: 'published',
    show_answers_after_submit: true,
    assigned_student_ids: [],
  });

  const imported = demoImportReadingBookBulk(
    {
      title: book.title,
      level: 'A2',
      description: '',
      globalWarnings: [],
      sections: [
        {
          tempId: 'ch1',
          category: 'chapter_check',
          title: 'Chapter 1: Outlaw',
          sort_order: 1,
          is_unlocked: true,
          content_markdown: 'Robin lived in Sherwood Forest with thirty loyal friends.',
          word_count: 300,
          activities: [],
        },
      ],
    },
    book.id,
    { mergeMode: 'append' }
  );
  const secId = imported.firstSectionId!;
  assert.ok(secId);

  // Save with readingDurationSeconds = 90s -> (300 / 90) * 60 = 200 WPM
  const savedTimed = demoSaveStudentReadingSection({
    pin: student.pin_code,
    bookId: book.id,
    sectionId: secId,
    answers: {},
    status: 'submitted',
    timeSpentSeconds: 110,
    readingDurationSeconds: 90,
  });
  assert.equal(savedTimed.reading_duration_seconds, 90);
  assert.equal(savedTimed.reading_wpm, 200);

  // Subsequent save (e.g., remediation) without WPM params must PRESERVE existing 90s & 200 WPM
  const savedLater = demoSaveStudentReadingSection({
    pin: student.pin_code,
    bookId: book.id,
    sectionId: secId,
    answers: { extra: ['1'] },
    status: 'submitted',
    timeSpentSeconds: 135,
  });
  assert.equal(savedLater.reading_duration_seconds, 90);
  assert.equal(savedLater.reading_wpm, 200);

  // Bookshelf summary must expose reading_duration_seconds & reading_wpm for avg WPM badge
  const summaries = demoGetStudentReadingBooks(student.pin_code);
  const bookSummary = summaries.find((s) => s.book.id === book.id);
  assert.ok(bookSummary);
  assert.equal(bookSummary.section_progress?.[0]?.reading_wpm, 200);
  assert.equal(bookSummary.section_progress?.[0]?.reading_duration_seconds, 90);
}

function testMigration032Structure(): void {
  const sqlPath = path.resolve(
    process.cwd(),
    'supabase/migrations/032_reading_wpm_submit_rpc.sql'
  );
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.equal(sql.includes('p_reading_duration_seconds'), true);
  assert.equal(sql.includes('p_reading_wpm'), true);
  assert.equal(sql.includes("p.proname = 'save_student_reading_section'"), true);
  assert.equal(/notify pgrst,\s*'reload schema'/i.test(sql), true);
}

testWpmHelpersAndMarkdownStrip();
testRemediation250CharAntiCopyLimit();
testDemoWpmPersistenceAndPreservation();
testMigration032Structure();
console.log('✅ All Đợt 2 WPM & 250-char Remediation tests passed!');
