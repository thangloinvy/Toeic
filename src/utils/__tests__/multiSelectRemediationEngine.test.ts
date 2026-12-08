import assert from 'node:assert/strict';
import {
  getMultiSelectRemediationAnswerKey,
  type MultiSelectPayload,
  type ReadingActivityRecord,
  type ReadingSubmissionRecord,
} from '../../types/reading';
import {
  checkCorrectionMatch,
  checkEvidenceMatch,
  computeMultiSelectRemediationProgress,
  evaluateMultiSelectRemediationItem,
  getMultiSelectRemediationTasks,
  maskMultiSelectPayloadForPreSubmit,
  normalizeRemediationText,
  validateRemediationInput,
} from '../multiSelectRemediationEngine';
import { auditReadingSubmissionPendingParts } from '../pendingGradingAuditor';

const SAMPLE_PASSAGE =
  'In steerage, Rosalia met two sisters, Angelina and Carolina. Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia. Rosalia showed Vincenzo and Angelina her secret closet behind the stairs where she kept her sketchbook. One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.';

const BASE_ACTIVITY: ReadingActivityRecord = {
  id: 'ra-ch4-test',
  section_id: 'rs-ch4',
  sort_order: 1,
  title: 'Chapter 4 Check',
  instruction: 'Check (✓) the four correct sentences.',
  activity_type: 'multi_select',
  grading_mode: 'auto',
  payload: {
    max_select: 4,
    require_missed_evidence: true,
    passage: SAMPLE_PASSAGE,
    items: [
      {
        id: '1',
        text: 'Rosalia was soon friends with Carolina.',
        correction:
          'Rosalia soon became good friends with Angelina, while Carolina was often angry with her.',
        evidence:
          'Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia.',
        keywords: ['Angelina', 'angry'],
      },
      {
        id: '2',
        text: 'Rosalia showed Vincenzo and Angelina the closet.',
        evidence:
          'Rosalia showed Vincenzo and Angelina her secret closet behind the stairs where she kept her sketchbook.',
      },
      {
        id: '3',
        text: 'Angelina’s and Rosalia’s fathers thought that they could make more money in America than in Italy.',
      },
      {
        id: '4',
        text: 'Rosalia was excited about seeing America.',
        evidence:
          'One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
      },
      {
        id: '5',
        text: 'Rosalia’s favorite time of day was when she played cards.',
        correction:
          'Rosalia did not enjoy playing cards; she loved drawing in her sketchbook.',
        keywords: ['sketchbook'],
      },
      {
        id: '6',
        text: 'Rosalia drew a group of people playing soccer.',
      },
    ],
  },
  answer_key: ['2', '3', '4', '6'],
};

function testTaskExtractionAndToggle(): void {
  // Student picked ['1', '2', '3', '6']: #1 is wrong_extra ("Thừa"), #4 is missed_correct ("Đáp án đúng")
  const res = getMultiSelectRemediationTasks(BASE_ACTIVITY, ['1', '2', '3', '6']);
  assert.equal(res.needsRemediation, true);
  assert.equal(res.wrongExtraCount, 1);
  assert.equal(res.missedCorrectCount, 1);
  assert.equal(res.tasks.length, 2);
  assert.equal(res.tasks[0].itemId, '1');
  assert.equal(res.tasks[0].kind, 'wrong_extra');
  assert.equal(res.tasks[1].itemId, '4');
  assert.equal(res.tasks[1].kind, 'missed_correct');

  // When require_missed_evidence === false: only wrong_extra ('1') is required
  const onlyWrongAct: ReadingActivityRecord = {
    ...BASE_ACTIVITY,
    payload: {
      ...(BASE_ACTIVITY.payload as MultiSelectPayload),
      require_missed_evidence: false,
    },
  };
  const resWrongOnly = getMultiSelectRemediationTasks(onlyWrongAct, [
    '1',
    '2',
    '3',
    '6',
  ]);
  assert.equal(resWrongOnly.tasks.length, 1);
  assert.equal(resWrongOnly.tasks[0].itemId, '1');

  // Perfect 4/4 submission requires no remediation
  const perfect = getMultiSelectRemediationTasks(BASE_ACTIVITY, [
    '2',
    '3',
    '4',
    '6',
  ]);
  assert.equal(perfect.needsRemediation, false);
  assert.equal(perfect.tasks.length, 0);
}

function testInputValidationAntiSpam(): void {
  assert.equal(validateRemediationInput('').valid, false);
  assert.equal(validateRemediationInput('too short').valid, false);
  assert.equal(validateRemediationInput('aaaaaaaaaaaaaaa').valid, false); // >= 15 chars, only 1 word
  assert.equal(
    validateRemediationInput('Rosalia became friends with Angelina').valid,
    true
  );
}

function testEvidenceAndCorrectionMatching(): void {
  assert.equal(
    normalizeRemediationText('“Carolina’s friend!”'),
    'carolina s friend'
  );

  // Valid passage quote ignoring case and punctuation
  const okEvidence = checkEvidenceMatch(
    'carolina was older and often angry with rosalia',
    {
      passage: SAMPLE_PASSAGE,
      sampleEvidence:
        'Angelina and her family lived in the next village to Rosalia, and they soon became good friends. Carolina was older and often angry with Rosalia.',
    }
  );
  assert.equal(okEvidence.passed, true);
  assert.equal(okEvidence.matchedPassage, true);

  // Fabricated evidence not in passage -> rejected
  const fakeEvidence = checkEvidenceMatch(
    'Rosalia and Carolina played tennis together every morning on deck.',
    { passage: SAMPLE_PASSAGE }
  );
  assert.equal(fakeEvidence.passed, false);
  assert.equal(fakeEvidence.matchedPassage, false);

  // Copying verbatim wrong sentence -> rejected
  const verbatimCopy = checkCorrectionMatch(
    'Rosalia was soon friends with Carolina.',
    {
      originalWrongText: 'Rosalia was soon friends with Carolina.',
      keywords: ['Angelina', 'angry'],
    }
  );
  assert.equal(verbatimCopy.passed, false);

  // Missing required keywords -> rejected
  const missingKw = checkCorrectionMatch(
    'Rosalia met a girl on the big ship going to America.',
    {
      originalWrongText: 'Rosalia was soon friends with Carolina.',
      keywords: ['Angelina', 'angry'],
    }
  );
  assert.equal(missingKw.passed, false);

  // Valid semantic correction matching keywords -> passed
  const goodCorrection = checkCorrectionMatch(
    'Rosalia became good friends with Angelina, and Carolina was angry with her.',
    {
      originalWrongText: 'Rosalia was soon friends with Carolina.',
      keywords: ['Angelina', 'angry'],
    }
  );
  assert.equal(goodCorrection.passed, true);
}

function testProgressAndEvaluationFlow(): void {
  const { tasks } = getMultiSelectRemediationTasks(BASE_ACTIVITY, [
    '1',
    '2',
    '3',
    '6',
  ]);
  const initialProg = computeMultiSelectRemediationProgress(tasks, null);
  assert.equal(initialProg.passedCount, 0);
  assert.equal(initialProg.totalCount, 2);
  assert.equal(initialProg.allPassed, false);

  const evalWrong = evaluateMultiSelectRemediationItem(
    tasks[0],
    {
      correctionText:
        'Rosalia made friends with Angelina while Carolina was angry with her.',
      evidenceText:
        'Carolina was older and often angry with Rosalia.',
    },
    SAMPLE_PASSAGE
  );
  assert.equal(evalWrong.passed, true);

  const halfProg = computeMultiSelectRemediationProgress(tasks, {
    items: {
      '1': {
        item_id: '1',
        kind: 'wrong_extra',
        correction_text: '...',
        evidence_text: '...',
        passed: true,
      },
    },
    completed: false,
  });
  assert.equal(halfProg.passedCount, 1);
  assert.equal(halfProg.allPassed, false);

  const evalMissed = evaluateMultiSelectRemediationItem(
    tasks[1],
    {
      evidenceText:
        'One afternoon, Rosalia was excited about seeing America soon and drew a group of people playing soccer.',
    },
    SAMPLE_PASSAGE
  );
  assert.equal(evalMissed.passed, true);

  const fullProg = computeMultiSelectRemediationProgress(tasks, {
    items: {
      '1': {
        item_id: '1',
        kind: 'wrong_extra',
        correction_text: '...',
        evidence_text: '...',
        passed: true,
      },
      '4': {
        item_id: '4',
        kind: 'missed_correct',
        evidence_text: '...',
        passed: true,
      },
    },
    completed: true,
  });
  assert.equal(fullProg.passedCount, 2);
  assert.equal(fullProg.allPassed, true);
}

function testPreSubmitMaskingAndAuditorCompatibility(): void {
  const masked = maskMultiSelectPayloadForPreSubmit(
    BASE_ACTIVITY.payload as MultiSelectPayload
  );
  assert.equal(masked.items.length, 6);
  for (const it of masked.items) {
    assert.equal('correction' in it, false);
    assert.equal('evidence' in it, false);
    assert.equal('keywords' in it, false);
  }

  // Pending grading auditor must ignore __ms_remediation__ key so it does not invent an extra exercise
  const sub: ReadingSubmissionRecord = {
    id: 'rsub-1',
    student_id: 'stu-1',
    book_id: 'book-1',
    section_id: 'rs-ch4',
    answers: {
      [BASE_ACTIVITY.id]: ['1', '2', '3', '6'],
      [getMultiSelectRemediationAnswerKey(BASE_ACTIVITY.id)]: {
        items: {},
        completed: false,
      },
    },
    auto_score: 2,
    auto_total: 4,
    status: 'submitted',
    grading_status: 'auto_graded',
    time_spent_seconds: 60,
    teacher_feedback: null,
    teacher_item_notes: {},
    submitted_at: '2026-12-08T10:00:00.000Z',
    reviewed_at: null,
    updated_at: '2026-12-08T10:00:00.000Z',
  };

  const audit = auditReadingSubmissionPendingParts(sub, [BASE_ACTIVITY]);
  assert.equal(audit.parts.length, 1);
  assert.equal(audit.parts[0].activityId, BASE_ACTIVITY.id);
}

function runAll(): void {
  testTaskExtractionAndToggle();
  testInputValidationAntiSpam();
  testEvidenceAndCorrectionMatching();
  testProgressAndEvaluationFlow();
  testPreSubmitMaskingAndAuditorCompatibility();
  console.log('✓ multiSelectRemediationEngine.test.ts passed all assertions');
}

runAll();
