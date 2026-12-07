import {
  getListeningOptionLabelText,
  resolveListeningMaskDisplay,
} from '../listeningMaskPolicy';
import {
  formatErrorMasteryProgress,
  getErrorMasteryThreshold,
  setErrorMasteryThreshold,
} from '../errorMasteryConfig';
import {
  demoStudentAddSharedVocabWord,
  demoSyncStudentQuestionOutcomes,
  loadDemoSnapshot,
  resetDemoSnapshot,
} from '../../services/demoStore';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
  };
}

function setupMockBrowserGlobals() {
  const storage = createMemoryStorage();
  const listeners = new Map<string, Set<(ev: Event) => void>>();
  const win = {
    localStorage: storage,
    addEventListener(type: string, cb: (ev: Event) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type: string, cb: (ev: Event) => void) {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent(ev: Event) {
      listeners.get(ev.type)?.forEach((cb) => cb(ev));
      return true;
    },
  };
  (globalThis as unknown as { window: unknown }).window = win;
  (globalThis as unknown as { localStorage: Storage }).localStorage = storage;
  if (typeof CustomEvent === 'undefined') {
    (globalThis as unknown as { CustomEvent: unknown }).CustomEvent = class {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  }
  return storage;
}

function runTests() {
  setupMockBrowserGlobals();

  // 1. Listening mask display invariants
  {
    const offP2 = resolveListeningMaskDisplay({
      part: 2,
      maskMode: 'off',
      allowStudentToggle: true,
    });
    assert.equal(offP2.maskStem, false);
    assert.equal(offP2.maskOptionText, false);
    assert.equal(offP2.optionsAlwaysSelectable, true);

    const stdP2 = resolveListeningMaskDisplay({
      part: 2,
      maskMode: 'exam_standard',
      allowStudentToggle: true,
    });
    assert.equal(stdP2.maskStem, true);
    assert.equal(stdP2.maskOptionText, true);
    assert.equal(stdP2.optionsAlwaysSelectable, true);
    assert.equal(
      getListeningOptionLabelText(2, 'B', '(B) Placeholder', stdP2.maskOptionText),
      'Phương án (B) trong băng audio'
    );

    // Part 3 & 4 NEVER hide A-D option text!
    const stdP3 = resolveListeningMaskDisplay({
      part: 3,
      maskMode: 'exam_standard',
      allowStudentToggle: true,
    });
    assert.equal(stdP3.maskStem, false);
    assert.equal(stdP3.maskOptionText, false);
    assert.equal(stdP3.optionsAlwaysSelectable, true);

    const stemOnlyP4 = resolveListeningMaskDisplay({
      part: 4,
      maskMode: 'stem_only',
      allowStudentToggle: true,
    });
    assert.equal(stemOnlyP4.maskStem, true);
    assert.equal(stemOnlyP4.maskOptionText, false);
    assert.equal(stemOnlyP4.optionsAlwaysSelectable, true);
    assert.equal(
      getListeningOptionLabelText(4, 'C', 'At the front desk', stemOnlyP4.maskOptionText),
      'At the front desk'
    );

    // Student reveal toggle reveals stem & options for Part 2
    const revealedP2 = resolveListeningMaskDisplay({
      part: 2,
      maskMode: 'exam_standard',
      allowStudentToggle: true,
      studentShowTextOverride: true,
    });
    assert.equal(revealedP2.maskStem, false);
    assert.equal(revealedP2.maskOptionText, false);

    // Student hide override in Part 3 still NEVER masks option text
    const hiddenP3 = resolveListeningMaskDisplay({
      part: 3,
      maskMode: 'off',
      allowStudentToggle: true,
      studentShowTextOverride: false,
    });
    assert.equal(hiddenP3.maskStem, true);
    assert.equal(hiddenP3.maskOptionText, false);
  }

  // 2. Error mastery threshold config & progress formatting
  {
    assert.equal(getErrorMasteryThreshold(), 2);
    setErrorMasteryThreshold(3);
    assert.equal(getErrorMasteryThreshold(), 3);
    const p1 = formatErrorMasteryProgress(1, 3);
    assert.equal(p1.dots, '●○○');
    assert.equal(p1.isMastered, false);
    assert.equal(p1.remaining, 2);
    setErrorMasteryThreshold(2);
    const p2 = formatErrorMasteryProgress(2, 2);
    assert.equal(p2.dots, '●●');
    assert.equal(p2.isMastered, true);
  }

  // 3. Closed-loop error sync (wrong -> resolved on old question, NEVER auto-mastered from old question)
  {
    const snap = resetDemoSnapshot();
    const stu = snap.students[0];
    assert.ok(Boolean(stu), 'Expected demo student');

    const syncWrong = demoSyncStudentQuestionOutcomes(
      stu.id,
      [
        {
          question_id: 'q-loop-test-1',
          part: 5,
          question_text: 'Mr. Tan _____ the contract before Friday.',
          options: { A: 'sign', B: 'signed', C: 'signing', D: 'signature' },
          correct_option: 'B',
          selected_option: 'A',
          is_correct: false,
          is_lucky_guess: false,
          source_label: 'Loop Test Q1',
        },
      ],
      2
    );
    assert.equal(syncWrong.syncedCount, 1);

    const afterWrong = loadDemoSnapshot().errorBank.find(
      (e) => e.student_id === stu.id && e.question_id === 'q-loop-test-1'
    );
    assert.ok(Boolean(afterWrong), 'Expected new error_bank record on wrong answer');
    assert.equal(afterWrong!.status, 'new');
    assert.equal(afterWrong!.consecutive_correct_count, 0);

    // Solving the SAME old question right caps at Tier-1 `resolved` (no auto-mastered)
    const syncRight1 = demoSyncStudentQuestionOutcomes(
      stu.id,
      [
        {
          error_bank_id: afterWrong!.id,
          question_id: 'q-loop-test-1',
          is_correct: true,
          selected_option: 'B',
        },
      ],
      2
    );
    assert.equal(syncRight1.newlyMasteredIds.length, 0);
    const afterRight1 = loadDemoSnapshot().errorBank.find(
      (e) => e.id === afterWrong!.id
    )!;
    assert.equal(afterRight1.status, 'resolved');
    assert.equal(afterRight1.consecutive_correct_count, 1);
    assert.ok(Boolean(afterRight1.resolved_at), 'resolved_at should be recorded');

    // Even a 2nd right answer on the SAME old question never promotes to mastered
    const syncRight2 = demoSyncStudentQuestionOutcomes(
      stu.id,
      [
        {
          error_bank_id: afterWrong!.id,
          question_id: 'q-loop-test-1',
          is_correct: true,
          selected_option: 'B',
        },
      ],
      2
    );
    assert.equal(syncRight2.newlyMasteredIds.length, 0);
    const afterRight2 = loadDemoSnapshot().errorBank.find(
      (e) => e.id === afterWrong!.id
    )!;
    assert.equal(afterRight2.status, 'resolved');
    assert.equal(afterRight2.consecutive_correct_count, 2);
  }

  // 4. Student direct shared vocabulary + zero pending queue + duplicate check
  {
    const snap = resetDemoSnapshot();
    const stu = snap.students[0];
    const uniqueWord = 'reimburse_qa_test';

    const firstRes = demoStudentAddSharedVocabWord({
      pin: stu.pin_code,
      studentId: stu.id,
      word: uniqueWord,
      partOfSpeech: '(v)',
      toeicMeaning: 'hoàn trả chi phí công tác',
      exampleSentence: 'The firm will reimburse travel expenses.',
      sourceLabel: 'QA Test',
    });
    assert.equal(firstRes.outcome, 'added_shared');
    assert.equal(firstRes.card.status, 'approved');
    assert.equal(firstRes.card.is_shared, true);
    assert.equal(firstRes.card.contributor_name, stu.name);

    const afterAdd = loadDemoSnapshot();
    const libMatches = (afterAdd.vocabLibrary ?? []).filter(
      (l) => l.word.toLowerCase() === uniqueWord
    );
    assert.equal(libMatches.length, 1);
    assert.equal(libMatches[0].contributor_name, stu.name);
    assert.equal(libMatches[0].created_by_student_id, stu.id);

    // Duplicate add -> returns already_shared & does not duplicate library/cards
    const dupRes = demoStudentAddSharedVocabWord({
      pin: stu.pin_code,
      studentId: stu.id,
      word: uniqueWord,
      toeicMeaning: 'hoàn lại tiền',
    });
    assert.equal(dupRes.outcome, 'already_shared');
    const afterDup = loadDemoSnapshot();
    assert.equal(
      (afterDup.vocabLibrary ?? []).filter(
        (l) => l.word.toLowerCase() === uniqueWord
      ).length,
      1
    );
    assert.equal(
      afterDup.vocabCards.filter(
        (c) => c.student_id === stu.id && c.word.toLowerCase() === uniqueWord
      ).length,
      1
    );
  }

  console.log('✓ closedLoopAndListeningMask.test.ts: All assertions passed!');
}

runTests();
