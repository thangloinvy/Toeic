import assert from 'node:assert/strict';
import { buildEllisIslandSeedBundle } from '../../data/ellisIslandSeed';
import type { ReadingActivityRecord, ReadingSubmissionRecord, WorkspaceSnapshot } from '../../types';
import { buildUnifiedInboxItems } from '../inboxClassifier';
import { auditReadingSubmissionPendingParts } from '../pendingGradingAuditor';
import {
  SAMPLE_READING_ANSWER_KEY,
  matchParsedAnswerKeysToBook,
  parseActivityBulkAnswerKey,
  parseReadingBulkAnswerKey,
  remapParsedAnswerKeyForActivity,
} from '../readingBulkAnswerKeyParser';
import { evaluateReadingSection, resolveTrueFalseItemReview } from '../readingEngine';

const BOOK_ID = 'book-ellis-test';

function testParseSampleReadingAnswerKey(): void {
  const parsed = parseReadingBulkAnswerKey(SAMPLE_READING_ANSWER_KEY);

  assert.equal(parsed.bookTitle, 'BEYOND THE STORY');
  assert.equal(
    parsed.blocks.length,
    12,
    `Expected 12 blocks (READ & RESEARCH + Think Ahead 1..3 + Chapters 1..8), got ${parsed.blocks.length}`
  );

  const readResearch = parsed.blocks[0];
  assert.equal(readResearch.title, 'READ & RESEARCH');
  assert.equal(readResearch.gradingMode, 'manual');
  assert.equal(readResearch.answerKey, null);

  const ta1 = parsed.blocks[1];
  assert.equal(ta1.sectionGroupTitle, 'Think Ahead');
  assert.equal(ta1.gradingMode, 'manual');
  assert.deepEqual(ta1.candidateAutoAnswerKey, ['1', '3', '4']);
  assert.deepEqual(ta1.possibleAnswers?.candidate_indices, [1, 3, 4]);
  assert.ok(
    (ta1.teacherReference ?? '').includes('1, 3, and 4'),
    'Think Ahead 1 should capture parenthetical reference'
  );

  const ta2 = parsed.blocks[2];
  assert.equal(ta2.gradingMode, 'manual');
  assert.equal(ta2.answerKey, null);

  const ta3 = parsed.blocks[3];
  assert.equal(ta3.gradingMode, 'manual');
  assert.equal(ta3.possibleAnswers?.answers?.length, 3);
  assert.equal(ta3.possibleAnswers?.answers?.[0]?.number, '1');
  assert.ok(
    (ta3.possibleAnswers?.answers?.[0]?.text ?? '').includes('Upper New York Bay')
  );

  const ch1 = parsed.blocks[4];
  assert.equal(ch1.detectedPattern, 'true_false');
  assert.equal(ch1.gradingMode, 'auto');
  assert.deepEqual(ch1.answerKey, {
    '1': true,
    '2': false,
    '3': true,
    '4': false,
    '5': true,
    '6': true,
  });
  assert.equal(
    ch1.itemExplanations['2'],
    "Rosalia didn't know where her sketchbook was."
  );
  assert.equal(
    ch1.itemExplanations['4'],
    "Rosalia doesn't know where Nicoletta is now."
  );

  const ch2 = parsed.blocks[5];
  assert.equal(ch2.detectedPattern, 'fill_or_choice');
  assert.deepEqual(ch2.answerKey, {
    '1': 'October 5',
    '2': 'three weeks',
    '3': '1908',
    '4': 'in winter',
    '5': 'November 2',
  });

  const ch3 = parsed.blocks[6];
  assert.equal(ch3.detectedPattern, 'ordering');
  assert.deepEqual(ch3.answerKey, ['e', 'c', 'f', 'b', 'd', 'a']);

  const ch4 = parsed.blocks[7];
  assert.equal(ch4.detectedPattern, 'multi_select');
  assert.deepEqual(ch4.answerKey, ['2', '3', '4', '6']);

  const ch5 = parsed.blocks[8];
  assert.equal(ch5.detectedPattern, 'matching');
  assert.deepEqual(ch5.answerKey, {
    '1': 'c',
    '2': 'd',
    '3': 'a',
    '4': 'f',
    '5': 'e',
    '6': 'b',
  });

  const ch6 = parsed.blocks[9];
  assert.equal(ch6.detectedPattern, 'ordering');
  assert.deepEqual(ch6.answerKey, ['c', 'b', 'f', 'd', 'a', 'e']);

  const ch7 = parsed.blocks[10];
  assert.equal(ch7.detectedPattern, 'fill_or_choice');
  assert.deepEqual(ch7.answerKey, {
    '1': 'first-class',
    '2': 'Ellis Island',
    '3': 'Watchmen',
    '4': 'label',
    '5': 'eyes',
  });

  const ch8 = parsed.blocks[11];
  assert.equal(ch8.detectedPattern, 'true_false');
  assert.deepEqual(ch8.answerKey, {
    '1': false,
    '2': false,
    '3': true,
    '4': true,
    '5': false,
  });
  assert.equal(
    ch8.itemExplanations['1'],
    "Rosalia looks for Vincenzo, but doesn't see him."
  );
  assert.equal(
    ch8.itemExplanations['2'],
    'Rosalia was born in the next village, Rometta.'
  );
  assert.equal(
    ch8.itemExplanations['5'],
    'Roberto had to go back to Italy.'
  );
}

function testCurlyStraightQuotesAndOptionalDots(): void {
  const raw = `**1 Tell us your view.**
Students' own answers
Possible answers:
1 First point.

**CHAPTER 1 Are these true or false?**
1. False (Notice lowercase and straight apostrophe 'test'.)
2. TRUE`;

  const parsed = parseReadingBulkAnswerKey(raw);
  assert.equal(parsed.blocks.length, 2);
  assert.equal(parsed.blocks[0].gradingMode, 'manual');
  assert.equal(parsed.blocks[0].possibleAnswers?.answers?.length, 1);

  assert.equal(parsed.blocks[1].gradingMode, 'auto');
  assert.deepEqual(parsed.blocks[1].answerKey, { '1': false, '2': true });
  assert.equal(
    parsed.blocks[1].itemExplanations['1'],
    "Notice lowercase and straight apostrophe 'test'."
  );
}

function testFuzzyMatchAndRemapAgainstEllisIsland(): void {
  const seed = buildEllisIslandSeedBundle();
  const parsed = parseReadingBulkAnswerKey(SAMPLE_READING_ANSWER_KEY);
  const matches = matchParsedAnswerKeysToBook(
    parsed.blocks,
    seed.sections,
    seed.activities
  );

  assert.equal(matches.length, 12);

  // READ & RESEARCH (index 0) is not in Ellis Island seed -> proposes scaffold_new
  assert.equal(matches[0].action, 'scaffold_new');

  // Think Ahead 1..3 + Chapters 1..8 (indices 1..11) match existing Ellis Island activities
  for (let i = 1; i <= 11; i += 1) {
    assert.equal(
      matches[i].action,
      'update_existing',
      `Block #${i} (${matches[i].block.title}) should match existing Ellis Island activity, got ${matches[i].action}`
    );
  }

  // Unmatched Chapter 10 proposes scaffold_new
  const ch10Parsed = parseReadingBulkAnswerKey(
    '## Chapter Check\n**CHAPTER 10 Summary**\nStudents’ own answers'
  );
  const ch10Match = matchParsedAnswerKeysToBook(
    ch10Parsed.blocks,
    seed.sections,
    seed.activities
  );
  assert.equal(ch10Match[0].action, 'scaffold_new');

  // Think Ahead 1 toggle manual -> auto remaps [1,3,4] to Ellis Island's IDs ['1', '3', '4']
  const ta1Match = matches[1];
  assert.ok(ta1Match.matchedActivity);
  const remappedTa1 = remapParsedAnswerKeyForActivity(
    ta1Match.block,
    ta1Match.matchedActivity,
    'auto'
  );
  assert.deepEqual(remappedTa1.mappedAnswerKey, ['1', '3', '4']);

  // Index fallback remapping when DB item IDs are custom (e.g. ta1_1..ta1_4)
  const customTa1: ReadingActivityRecord = {
    ...ta1Match.matchedActivity,
    payload: {
      items: [
        { id: 'ta1_1', text: 'Item 1' },
        { id: 'ta1_2', text: 'Item 2' },
        { id: 'ta1_3', text: 'Item 3' },
        { id: 'ta1_4', text: 'Item 4' },
      ],
    },
  };
  const remappedCustomTa1 = remapParsedAnswerKeyForActivity(
    ta1Match.block,
    customTa1,
    'auto'
  );
  assert.deepEqual(remappedCustomTa1.mappedAnswerKey, ['ta1_1', 'ta1_3', 'ta1_4']);

  // Chapter 7 case-insensitive inline choice option match (e.g., 'watchmen' matches 'Watchmen')
  const ch7Act = matches[10].matchedActivity;
  assert.ok(ch7Act);
  const ch7Key = matches[10].mappedAnswerKey as Record<string, string>;
  assert.equal(ch7Key['1'], 'first-class');
  assert.equal(ch7Key['3'], 'Watchmen');
}

function testManualEvaluationAndInboxIntegration(): void {
  const manualAct: ReadingActivityRecord = {
    id: 'act-manual-1',
    section_id: 'sec-1',
    sort_order: 1,
    title: 'Research Ellis Island',
    instruction: 'Answer these questions.',
    activity_type: 'short_answer',
    grading_mode: 'manual',
    payload: {
      questions: [
        { id: 'q1', prompt: 'Where is Ellis Island?' },
        { id: 'q2', prompt: 'Why is it famous?' },
      ],
    },
    answer_key: null,
    possible_answers: {
      answers: [
        { number: '1', text: 'Upper New York Bay' },
        { number: '2', text: 'Immigrants arrived there' },
      ],
    },
  };

  const autoAct: ReadingActivityRecord = {
    id: 'act-auto-1',
    section_id: 'sec-1',
    sort_order: 2,
    title: 'Chapter Check',
    instruction: 'True or False?',
    activity_type: 'true_false',
    grading_mode: 'auto',
    payload: {
      items: [
        { id: '1', text: 'Statement 1' },
        { id: '2', text: 'Statement 2' },
      ],
    },
    answer_key: { '1': true, '2': false },
  };

  // Evaluate mixed section: manual item is NEVER counted as 0/total or unconfigured auto
  const evalRes = evaluateReadingSection([manualAct, autoAct], {
    'act-manual-1': { responses: { q1: 'Near Manhattan', q2: 'Gateway to USA' } },
    'act-auto-1': { '1': true, '2': true },
  });
  assert.equal(evalRes.autoScore, 1);
  assert.equal(evalRes.autoTotal, 2);
  assert.equal(evalRes.hasManualReviewItems, true);
  assert.equal(evalRes.hasOpenReviewItems, true);
  assert.equal(evalRes.hasUnconfiguredAutoItems, false);

  const pendingSub: ReadingSubmissionRecord = {
    id: 'rsub-pending-1',
    student_id: 'stu-test-1',
    book_id: BOOK_ID,
    section_id: 'sec-1',
    answers: {
      'act-manual-1': { responses: { q1: 'Near Manhattan', q2: 'Gateway to USA' } },
      'act-auto-1': { '1': true, '2': false },
    },
    auto_score: 2,
    auto_total: 2,
    status: 'submitted',
    grading_status: 'pending_review',
    manual_evaluations: {},
    time_spent_seconds: 120,
    teacher_feedback: null,
    teacher_item_notes: {},
    submitted_at: '2026-12-08T08:00:00.000Z',
    reviewed_at: null,
    updated_at: '2026-12-08T08:00:00.000Z',
  };

  const auditPending = auditReadingSubmissionPendingParts(pendingSub, [
    manualAct,
    autoAct,
  ]);
  assert.equal(auditPending.isPending, true);
  assert.equal(auditPending.state, 'ungraded_open');
  assert.deepEqual(auditPending.ungradedActivityIds, ['act-manual-1']);

  const baseWorkspace: WorkspaceSnapshot = {
    classes: [],
    classMembers: [],
    students: [
      {
        id: 'stu-test-1',
        name: 'Test Student QA',
        pin_code: '999999',
        current_listening: 250,
        current_reading: 250,
        target_score: 650,
        active_tracks: ['toeic'],
        is_test_student: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    folders: [],
    assignments: [],
    questions: [],
    submissions: [],
    submissionAnswers: [],
    errorBank: [],
    vocabCards: [],
    checkpoints: [],
    vocabLibrary: [],
    readingBooks: [
      {
        id: BOOK_ID,
        title: 'Ellis Island',
        level: 'A2',
        description: '',
        cover_url: null,
        status: 'published',
        assigned_student_ids: [],
        show_answers_after_submit: true,
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    readingSections: [
      {
        id: 'sec-1',
        book_id: BOOK_ID,
        category: 'pre_reading',
        title: 'Think Ahead',
        sort_order: 1,
        is_unlocked: true,
      },
    ],
    readingActivities: [manualAct, autoAct],
    readingSubmissions: [pendingSub],
  };

  const makeInboxInput = (ws: WorkspaceSnapshot) => ({
    workspace: ws,
    writingTasks: [],
    writingSubs: [],
    clinics: [],
    clinicSubs: [],
    speakingTasks: [],
    speakingSubs: [],
    speedTasks: [],
    speedAttempts: [],
    listeningRedos: [],
  });

  const inboxPending = buildUnifiedInboxItems(makeInboxInput(baseWorkspace));
  assert.equal(inboxPending.length, 1);
  assert.equal(inboxPending[0].skill, 'reading');
  assert.equal(inboxPending[0].reviewState, 'needs_manual_grading');
  assert.equal(inboxPending[0].isTestStudent, true);
  assert.ok((inboxPending[0].warningLabel ?? '').includes('Chờ chấm tự luận'));

  const gradedSub: ReadingSubmissionRecord = {
    ...pendingSub,
    status: 'reviewed',
    grading_status: 'teacher_graded',
    manual_evaluations: {
      'act-manual-1': {
        verdict: 'pass',
        score: 9,
        max_score: 10,
        graded_at: '2026-12-08T09:00:00.000Z',
      },
    },
    teacher_feedback: 'Làm tốt lắm!',
    reviewed_at: '2026-12-08T09:00:00.000Z',
    teacher_reviewed_at: '2026-12-08T09:00:00.000Z',
  };

  const inboxGraded = buildUnifiedInboxItems(
    makeInboxInput({
      ...baseWorkspace,
      readingSubmissions: [gradedSub],
    })
  );
  assert.equal(inboxGraded.length, 1);
  assert.equal(inboxGraded[0].reviewState, 'reviewed_completed');
}

function testTrueFalseItemReviewComparison(): void {
  const correctFalse = resolveTrueFalseItemReview(false, false);
  assert.equal(correctFalse.status, 'correct');
  assert.equal(correctFalse.isCorrect, true);
  assert.equal(correctFalse.studentLabel, 'False (Sai)');
  assert.equal(correctFalse.correctLabel, 'False (Sai)');

  const wrongTrue = resolveTrueFalseItemReview(true, false);
  assert.equal(wrongTrue.status, 'wrong');
  assert.equal(wrongTrue.isCorrect, false);
  assert.equal(wrongTrue.studentLabel, 'True (Đúng)');
  assert.equal(wrongTrue.correctLabel, 'False (Sai)');

  const unanswered = resolveTrueFalseItemReview(undefined, true);
  assert.equal(unanswered.status, 'unanswered');
  assert.equal(unanswered.isCorrect, false);
  assert.equal(unanswered.studentLabel, 'Chưa trả lời');
  assert.equal(unanswered.correctLabel, 'True (Đúng)');

  const unconfigured = resolveTrueFalseItemReview(true, undefined);
  assert.equal(unconfigured.status, 'unconfigured');
  assert.equal(unconfigured.hasKey, false);
  assert.equal(unconfigured.studentLabel, 'True (Đúng)');
  assert.equal(unconfigured.correctLabel, null);
}

function testSingleActivityBulkAnswerKeysAllTypes(): void {
  // 1. Multiple Choice (compact inline + explanations)
  const mcRes = parseActivityBulkAnswerKey({
    activityType: 'multiple_choice',
    rawText: '1. B (Robin hid in Sherwood), 2. C, 3. A',
    payload: {
      items: [
        { id: 'q1', prompt: 'Q1', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] },
        { id: 'q2', prompt: 'Q2', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] },
        { id: 'q3', prompt: 'Q3', options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }] },
      ],
    },
  });
  assert.ok(mcRes);
  assert.deepEqual(mcRes.answerKey, { q1: 'b', q2: 'c', q3: 'a' });
  assert.equal(mcRes.itemExplanations?.q1, 'Robin hid in Sherwood');

  // 2. True/False (skip Câu 0 + extract explanation)
  const tfRes = parseActivityBulkAnswerKey({
    activityType: 'true_false',
    rawText: '0. true\n1. false (He moved to Sherwood)\n2. T | đúng rồi',
    payload: {
      items: [
        { id: 'tf_1', text: 'S1' },
        { id: 'tf_2', text: 'S2' },
      ],
    },
  });
  assert.ok(tfRes);
  assert.deepEqual(tfRes.answerKey, { tf_1: false, tf_2: true });
  assert.equal(tfRes.itemExplanations?.tf_1, 'He moved to Sherwood');
  assert.equal(tfRes.itemExplanations?.tf_2, 'đúng rồi');

  // 3. Multi-Select (comma list & prose)
  const msRes = parseActivityBulkAnswerKey({
    activityType: 'multi_select',
    rawText: '1, 3',
    payload: {
      items: [
        { id: 'm1', text: 'Opt 1' },
        { id: 'm2', text: 'Opt 2' },
        { id: 'm3', text: 'Opt 3' },
      ],
    },
  });
  assert.ok(msRes);
  assert.deepEqual(msRes.answerKey, ['m1', 'm3']);

  // 4. Fill Word Bank (case-insensitive word_bank resolution + skip Câu 0)
  const fbRes = parseActivityBulkAnswerKey({
    activityType: 'fill_word_bank',
    rawText: '0. Outlaw\n1. taxes, 2. forest',
    payload: {
      variant: 'sentence_list',
      reusable: false,
      word_bank: ['Outlaw', 'Taxes', 'Forest'],
      items: [
        { id: '1', text: 'He collected ___.' },
        { id: '2', text: 'They hid in the ___.' },
      ],
    },
  });
  assert.ok(fbRes);
  assert.deepEqual(fbRes.answerKey, { '1': 'Taxes', '2': 'Forest' });

  // 5. Matching (letter OR right text + skip Câu 0)
  const matchRes = parseActivityBulkAnswerKey({
    activityType: 'matching',
    rawText: '0. e\n1. b, 2. a',
    payload: {
      left_items: [
        { id: '1', text: 'earl' },
        { id: '2', text: 'cave' },
      ],
      right_items: [
        { id: 'a', text: 'hole in a hill' },
        { id: 'b', text: 'nobleman' },
      ],
    },
  });
  assert.ok(matchRes);
  assert.deepEqual(matchRes.answerKey, { '1': 'b', '2': 'a' });

  // 6. Ordering (letter list)
  const ordRes = parseActivityBulkAnswerKey({
    activityType: 'ordering',
    rawText: 'Order: c, a, b',
    payload: {
      items: [
        { id: 'a', label: 'a', text: 'First' },
        { id: 'b', label: 'b', text: 'Second' },
        { id: 'c', label: 'c', text: 'Third' },
      ],
    },
  });
  assert.ok(ordRes);
  assert.deepEqual(ordRes.answerKey, ['c', 'a', 'b']);

  // 7. Inline Choice (case-insensitive option matching)
  const icRes = parseActivityBulkAnswerKey({
    activityType: 'inline_choice',
    rawText: '1. sherwood\n2. hated',
    payload: {
      items: [
        { id: '1', template: '{{Sherwood|Nottingham}}', options: ['Sherwood', 'Nottingham'] },
        { id: '2', template: '{{loved|hated}}', options: ['loved', 'hated'] },
      ],
    },
  });
  assert.ok(icRes);
  assert.deepEqual(icRes.answerKey, { '1': 'Sherwood', '2': 'hated' });

  // 8. Short Answer (sample_answer mapping)
  const saRes = parseActivityBulkAnswerKey({
    activityType: 'short_answer',
    rawText: 'Possible answers:\n1. In Nottingham.\n2. To help the poor.',
    payload: {
      questions: [
        { id: 'q1', prompt: 'Where?' },
        { id: 'q2', prompt: 'Why?' },
      ],
    },
  });
  assert.ok(saRes && saRes.updatedPayload);
  const updatedSa = saRes.updatedPayload as { questions: Array<{ sample_answer?: string }> };
  assert.equal(updatedSa.questions[0].sample_answer, 'In Nottingham.');
  assert.equal(updatedSa.questions[1].sample_answer, 'To help the poor.');

  // 9. Text Highlight DECODE + book-wide compact lines check
  const thRes = parseActivityBulkAnswerKey({
    activityType: 'text_highlight',
    rawText: 'her, his',
    payload: {
      variant: 'decode',
      text: 'She gave her book to his brother.',
    },
  });
  assert.ok(thRes);
  assert.deepEqual(thRes.answerKey, ['2', '5']);

  const bookCompact = parseReadingBulkAnswerKey(
    '## Chapter Check\n**CHAPTER 1 Check**\n1. B, 2. C, 3. A'
  );
  assert.equal(bookCompact.blocks.length, 1);
  assert.deepEqual(bookCompact.blocks[0].answerKey, { '1': 'b', '2': 'c', '3': 'a' });
}

function testFullSentenceAndEchoExtraction(): void {
  // User's exact example: "No one (1) No one liked King John. King John."
  const robinSentenceRes = parseActivityBulkAnswerKey({
    activityType: 'fill_word_bank',
    rawText: 'No one (1) No one liked King John. King John.\n(2) Robin lived in Sherwood Forest.',
    payload: {
      variant: 'sentence_list',
      reusable: false,
      word_bank: ['No one', 'Sherwood Forest'],
      items: [
        { id: '1', text: '_________ liked King John.' },
        { id: '2', text: 'Robin lived in _________.' },
      ],
    },
  });
  assert.ok(robinSentenceRes);
  assert.deepEqual(robinSentenceRes.answerKey, {
    '1': 'No one',
    '2': 'Sherwood Forest',
  });

  // Same exact example mapped into a Cloze Passage with {{1}}
  const robinClozeSingle = parseActivityBulkAnswerKey({
    activityType: 'fill_word_bank',
    rawText: 'No one (1) No one liked King John. King John.',
    payload: {
      variant: 'cloze_passage',
      reusable: false,
      word_bank: [],
      passage: '{{1}} liked King John.',
      blank_ids: ['1'],
    },
  });
  assert.ok(robinClozeSingle);
  assert.deepEqual(robinClozeSingle.answerKey, { '1': 'No one' });

  // Continuous paragraph Cloze extraction (no numbers at all)
  const clozeContinuous = parseActivityBulkAnswerKey({
    activityType: 'fill_word_bank',
    rawText: 'No one liked King John. He invented a new tax every day.',
    payload: {
      variant: 'cloze_passage',
      reusable: false,
      word_bank: ['No one', 'new tax'],
      passage: '{{1}} liked King John. He invented a {{2}} every day.',
      blank_ids: ['1', '2'],
    },
  });
  assert.ok(clozeContinuous);
  assert.deepEqual(clozeContinuous.answerKey, { '1': 'No one', '2': 'new tax' });

  // Full sentences for inline_choice
  const icFull = parseActivityBulkAnswerKey({
    activityType: 'inline_choice',
    rawText: '1. Robin Hood lived in Sherwood Forest.\n2. The Sheriff hated Robin Hood.',
    payload: {
      items: [
        { id: '1', template: 'Robin Hood lived in {{Sherwood|Nottingham}} Forest.', options: ['Sherwood', 'Nottingham'] },
        { id: '2', template: 'The Sheriff {{loved|hated}} Robin Hood.', options: ['loved', 'hated'] },
      ],
    },
  });
  assert.ok(icFull);
  assert.deepEqual(icFull.answerKey, { '1': 'Sherwood', '2': 'hated' });

  // Full sentences in order for ordering
  const ordFull = parseActivityBulkAnswerKey({
    activityType: 'ordering',
    rawText: `1. King Richard leaves England.
2. Robin becomes an outlaw.
3. Robin meets Little John on the bridge.`,
    payload: {
      items: [
        { id: 'a', label: 'a', text: 'Robin meets Little John on the bridge.' },
        { id: 'b', label: 'b', text: 'King Richard leaves England.' },
        { id: 'c', label: 'c', text: 'Robin becomes an outlaw.' },
      ],
    },
  });
  assert.ok(ordFull);
  assert.deepEqual(ordFull.answerKey, ['b', 'c', 'a']);

  // Full option phrasing for multiple_choice + left-to-right text for matching
  const mcFull = parseActivityBulkAnswerKey({
    activityType: 'multiple_choice',
    rawText: '1. He hid there to escape from the Sheriff.',
    payload: {
      items: [
        {
          id: '1',
          prompt: 'Why did Robin hide?',
          options: [
            { id: 'a', text: 'To meet King Henry' },
            { id: 'b', text: 'To escape from the Sheriff' },
            { id: 'c', text: 'To sell horses' },
          ],
        },
      ],
    },
  });
  assert.ok(mcFull);
  assert.deepEqual(mcFull.answerKey, { '1': 'b' });

  const matchFull = parseActivityBulkAnswerKey({
    activityType: 'matching',
    rawText: '1. earl - a nobleman in medieval England',
    payload: {
      left_items: [{ id: '1', text: 'earl' }],
      right_items: [
        { id: 'a', text: 'a hole in a hill' },
        { id: 'b', text: 'a nobleman in medieval England' },
      ],
    },
  });
  assert.ok(matchFull);
  assert.deepEqual(matchFull.answerKey, { '1': 'b' });

  // Book-wide Answer Key parser + remap onto fill_word_bank with full sentence + echo
  const bookParsed = parseReadingBulkAnswerKey(
    `## Chapter Check
**CHAPTER 1 Complete the sentences**
No one (1) No one liked King John. King John.`
  );
  assert.equal(bookParsed.blocks.length, 1);
  const targetAct: ReadingActivityRecord = {
    id: 'act-rh-ch1',
    section_id: 'sec-1',
    sort_order: 1,
    title: 'Chapter 1 Check',
    instruction: 'Complete the sentences',
    activity_type: 'fill_word_bank',
    grading_mode: 'auto',
    payload: {
      variant: 'sentence_list',
      reusable: false,
      word_bank: ['No one', 'taxes'],
      items: [{ id: '1', text: '_________ liked King John.' }],
    },
    answer_key: null,
  };
  const remapped = remapParsedAnswerKeyForActivity(bookParsed.blocks[0], targetAct, 'auto');
  assert.deepEqual(remapped.mappedAnswerKey, { '1': 'No one' });
}

function runAll(): void {
  testParseSampleReadingAnswerKey();
  testCurlyStraightQuotesAndOptionalDots();
  testFuzzyMatchAndRemapAgainstEllisIsland();
  testManualEvaluationAndInboxIntegration();
  testTrueFalseItemReviewComparison();
  testSingleActivityBulkAnswerKeysAllTypes();
  testFullSentenceAndEchoExtraction();
  console.log('✓ readingBulkAnswerKeyParser.test.ts passed all assertions');
}

runAll();
