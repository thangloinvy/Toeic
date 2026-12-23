import assert from 'node:assert/strict';
import {
  buildPersistableGradeMap,
  computeSubmissionGradingSummary,
  countAnswerKeyStats,
  derivePromptEquivalentVariants,
  matchVideoMcqAnswer,
  matchVideoObjectiveAnswer,
  parseBulkVideoAnswerKeys,
  parseBulkVideoAnswerKeysDetailed,
} from '../videoWorksheetGrading';
import { loadDemoSnapshot, saveDemoSnapshot } from '../../services/demoStore';
import { isLiveSupabaseMode } from '../../services/supabaseClient';
import { videoWorksheetService } from '../../services/modules/videoWorksheetService';

// Setup minimal window.localStorage shim for Node tests
const store = new Map<string, string>();
const storageShim = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => {
    store.clear();
  },
};
Object.defineProperty(globalThis, 'localStorage', { value: storageShim, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: { localStorage: storageShim },
  configurable: true,
});

// 1. MCQ Answer Matching
assert.equal(matchVideoMcqAnswer('(A)', 'A'), true);
assert.equal(matchVideoMcqAnswer('A.', 'a'), true);
assert.equal(matchVideoMcqAnswer('a) Increased budget', 'A'), true);
assert.equal(matchVideoMcqAnswer('B - Increased budget', 'B'), true);
assert.equal(matchVideoMcqAnswer('A lot of people', 'A'), false);
assert.equal(matchVideoMcqAnswer('T', 'True'), true);
assert.equal(matchVideoMcqAnswer('false.', 'F'), true);
assert.equal(matchVideoMcqAnswer('NG', 'Not Given'), true);
assert.equal(matchVideoMcqAnswer('C', 'A|C'), true);
assert.equal(matchVideoMcqAnswer('D', 'A|C'), false);
assert.equal(matchVideoMcqAnswer('photosynthesis', 'Photosynthesis.'), true);
assert.equal(matchVideoMcqAnswer('', 'A'), false);
assert.equal(matchVideoMcqAnswer('1', '1/one'), true);
assert.equal(matchVideoMcqAnswer('One', '1/one'), true);
assert.equal(matchVideoMcqAnswer('two hundred', 'Two hundred/200'), true);
assert.equal(matchVideoMcqAnswer('200', 'Two hundred/200'), true);
assert.equal(matchVideoMcqAnswer('40000', '40,000'), true);
assert.equal(matchVideoMcqAnswer('40,000', '40,000'), true);
assert.equal(matchVideoMcqAnswer('Go Through', 'go through'), true);
assert.equal(matchVideoMcqAnswer('millions of dollars', 'millions of dollars'), true);

// 2. Bulk Answer Key Parser
const bulkMixed = parseBulkVideoAnswerKeys(
  [
    '1. A',
    '2) True',
    '3. [Tự luận] Người nói giải thích chi phí chăm sóc sức khỏe tăng nhanh.',
    '4: B | C',
    '5. Because healthcare costs doubled over a decade.',
    '99. D',
  ].join('\n'),
  5
);
assert.deepEqual(bulkMixed['0'], { kind: 'mcq', correct_answer: 'A' });
assert.deepEqual(bulkMixed['1'], { kind: 'mcq', correct_answer: 'True' });
assert.deepEqual(bulkMixed['2'], {
  kind: 'open',
  correct_answer: 'Người nói giải thích chi phí chăm sóc sức khỏe tăng nhanh.',
});
assert.deepEqual(bulkMixed['3'], { kind: 'mcq', correct_answer: 'B | C' });
assert.deepEqual(bulkMixed['4'], {
  kind: 'open',
  correct_answer: 'Because healthcare costs doubled over a decade.',
});
assert.equal(bulkMixed['98'], undefined);

const inlineParsed = parseBulkVideoAnswerKeys('1. A 2. B 3. True 4. False', 4);
assert.deepEqual(inlineParsed['0'], { kind: 'mcq', correct_answer: 'A' });
assert.deepEqual(inlineParsed['1'], { kind: 'mcq', correct_answer: 'B' });
assert.deepEqual(inlineParsed['2'], { kind: 'mcq', correct_answer: 'True' });
assert.deepEqual(inlineParsed['3'], { kind: 'mcq', correct_answer: 'False' });

assert.deepEqual(countAnswerKeyStats(bulkMixed), {
  total: 5,
  mcqCount: 3,
  openCount: 2,
  hiddenCount: 0,
});

// 2b. Full Teacher's Book multi-section "Money" answer key (38 slots)
const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const moneyWorksheetMarkdown = [
  '### 1 BEFORE YOU WATCH',
  'a Work in pairs. Ask and answer the questions.',
  '1. What is an important health charity in your country? [[answer:1]]',
  '2. How do they raise money? [[answer:2]]',
  '3. What do they use the money for? [[answer:3]]',
  '',
  'b Look at the pictures. What activities do you think the people are doing, or preparing to do, to raise money for charity?',
  `![Picture 1](${tinyPng})`,
  '[[answer:4:image]]',
  `![Picture 2](${tinyPng})`,
  '[[answer:5:image]]',
  `![Picture 3](${tinyPng})`,
  '[[answer:6:image]]',
  `![Picture 4](${tinyPng})`,
  '[[answer:7:image]]',
  `![Picture 5](${tinyPng})`,
  '[[answer:8:image]]',
  '',
  'c Underline the correct words to complete the phrases.',
  '1. give / do your time [[answer:9]]',
  '2. fight against / do a physical challenge [[answer:10]]',
  '3. go on / raise a journey [[answer:11]]',
  '4. give / go through chemotherapy [[answer:12]]',
  '5. go through / fight against cancer [[answer:13]]',
  '6. go on / raise money [[answer:14]]',
  '',
  '### 2 WHILE YOU WATCH',
  'a Watch the video. Were your answers in 1b correct? [[answer:15]]',
  '',
  'b Watch again. Complete the ‘Reason’ column in the table.',
  'c Watch again and complete the ‘Extra information’ column in the table.',
  '',
  '| Person / Organisation | Reason | Extra information |',
  '| --- | --- | --- |',
  '| 1 SEA Blue Chicago | [[answer:16]] | began in ___ [[answer:21]]; raises ___ [[answer:22]] every year |',
  '| 2 Claire Williamson | [[answer:17]] | raised money for a ___ [[answer:23]] |',
  '| 3 Des Lally | [[answer:18]] | climbed a mountain in all ___ [[answer:24]] and when he was ___ [[answer:25]] |',
  '| 4 Rob Smith | [[answer:19]] | first walked to the ___ [[answer:26]] and then the ___ [[answer:27]] |',
  '| 5 Eli Lilly Company | [[answer:20]] | cancer patients use the blankets during ___ [[answer:28]] |',
  '',
  'd Watch again and complete sentences 1–5 with a number.',
  '1. Cancer causes about ___ [[answer:29]] million deaths worldwide every year.',
  '2. The cost internationally is more than ___ [[answer:30]] trillion dollars.',
  '3. Runners have completed over ___ [[answer:31]] kilometres.',
  '4. Des Lally climbed the same mountain ___ [[answer:32]] times.',
  '5. ___ [[answer:33]] workers from Eli Lilly helped make blankets.',
  '',
  '### 3 AFTER YOU WATCH',
  'a Work in small groups. Discuss the questions.',
  '1. What’s the name of the charity? [[answer:34]]',
  '2. Why do you want to raise money? [[answer:35]]',
  '3. How will you raise money? [[answer:36]]',
  '4. How much money do you want to raise? [[answer:37]]',
  '',
  'b Work in new groups. Are your ideas similar or different? [[answer:38]]',
].join('\n');

const moneyTeacherBookRaw = [
  '# 1 BEFORE YOU WATCH',
  'a-b',
  'Answers will vary.',
  'c 1 give 2 do 3 go on 4 go through 5 fight against 6 raise',
  '',
  '# 2 WHILE YOU WATCH',
  'a Possible answers:',
  '1 Women are doing the Walk and Run in Chicago.',
  '2 A woman is preparing for a marathon in Northern Ireland.',
  '3 People are climbing a mountain in Wales.',
  '4 A man is preparing for a journey from the North Pole to the South Pole.',
  '5 A woman is making blankets for cancer patients.',
  'b 1 To raise money for cancer.',
  '2 She is a cancer survivor.',
  '3 He knew someone who had cancer.',
  '4 He is a cancer survivor.',
  'He knew someone who had cancer.',
  '5 To help cancer patients.',
  'c 1 2005 2 millions of dollars 3 local charity',
  '4 kinds of weather 5 injured 6 North Pole',
  '7 South Pole 8 chemotherapy',
  'd 1 10 2 1/one 3 40,000 4 365 5 Two hundred/200',
  '',
  '# 3 AFTER YOU WATCH',
  'Answers will vary.',
].join('\n');

const moneyParsed = parseBulkVideoAnswerKeysDetailed(moneyTeacherBookRaw, 38, {
  instructions: moneyWorksheetMarkdown,
});
assert.equal(moneyParsed.alignedBySections, true);
assert.equal(moneyParsed.openVaryCount, 13);
assert.equal(moneyParsed.mcqCount, 19);
assert.equal(moneyParsed.openWithRefCount, 6);
assert.equal(moneyParsed.warnings.length, 0);

// 1a-b (slots 0..7): Answers will vary -> open, empty
for (let i = 0; i <= 7; i += 1) {
  assert.deepEqual(moneyParsed.entries[String(i)], { kind: 'open', correct_answer: '' });
}
// 1c (slots 8..13): quick auto-graded collocation keys with auto-derived full-phrase variants!
assert.deepEqual(
  [8, 9, 10, 11, 12, 13].map((i) => moneyParsed.entries[String(i)]),
  [
    { kind: 'mcq', correct_answer: 'give', accepted_variants: ['give your time'], grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: 'do', accepted_variants: ['do a physical challenge'], grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: 'go on', accepted_variants: ['go on a journey'], grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: 'go through', accepted_variants: ['go through chemotherapy'], grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: 'fight against', accepted_variants: ['fight against cancer'], grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: 'raise', accepted_variants: ['raise money'], grading_tier: 'variant' },
  ]
);
// 2a (slot 14): 5 possible answers combined into 1 open reference key
assert.equal(moneyParsed.entries['14'].kind, 'open');
assert.equal(
  moneyParsed.entries['14'].correct_answer,
  [
    '1. Women are doing the Walk and Run in Chicago.',
    '2. A woman is preparing for a marathon in Northern Ireland.',
    '3. People are climbing a mountain in Wales.',
    '4. A man is preparing for a journey from the North Pole to the South Pole.',
    '5. A woman is making blankets for cancer patients.',
  ].join('\n')
);
// 2b (slots 15..19): Reasons in table col 1 (teacher-confirmed open, preserving multiline #4)
assert.deepEqual(
  [15, 16, 17, 18, 19].map((i) => moneyParsed.entries[String(i)]),
  [
    { kind: 'open', correct_answer: 'To raise money for cancer.', grading_tier: 'semantic' },
    { kind: 'open', correct_answer: 'She is a cancer survivor.', grading_tier: 'semantic' },
    { kind: 'open', correct_answer: 'He knew someone who had cancer.', grading_tier: 'semantic' },
    { kind: 'open', correct_answer: 'He is a cancer survivor.\nHe knew someone who had cancer.', grading_tier: 'semantic' },
    { kind: 'open', correct_answer: 'To help cancer patients.', grading_tier: 'semantic' },
  ]
);
// 2c (slots 20..27): Extra information in table col 2
assert.deepEqual(
  [20, 21, 22, 23, 24, 25, 26, 27].map((i) => moneyParsed.entries[String(i)]),
  [
    { kind: 'mcq', correct_answer: '2005', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'millions of dollars', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'local charity', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'kinds of weather', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'injured', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'North Pole', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'South Pole', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'chemotherapy', grading_tier: 'exact' },
  ]
);
// 2d (slots 28..32): Numbers & slash alternatives
assert.deepEqual(
  [28, 29, 30, 31, 32].map((i) => moneyParsed.entries[String(i)]),
  [
    { kind: 'mcq', correct_answer: '10', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: '1/one', grading_tier: 'variant' },
    { kind: 'mcq', correct_answer: '40,000', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: '365', grading_tier: 'exact' },
    { kind: 'mcq', correct_answer: 'Two hundred/200', grading_tier: 'variant' },
  ]
);
// 3a-b (slots 33..37): Answers will vary -> open, empty
for (let i = 33; i <= 37; i += 1) {
  assert.deepEqual(moneyParsed.entries[String(i)], { kind: 'open', correct_answer: '' });
}

// 2c. Edge cases: avoid false-splitting numbers inside sentences, handle numeric-to-numeric pairs & sequential fallback
const noFalseSplitPunct = parseBulkVideoAnswerKeys('1. Because there are 2 reasons.', 3);
assert.deepEqual(noFalseSplitPunct['0'], {
  kind: 'open',
  correct_answer: 'Because there are 2 reasons.',
});
assert.equal(noFalseSplitPunct['1'], undefined);

const noFalseSplitProse = parseBulkVideoAnswerKeysDetailed(
  '# 1 CHECK\na Possible answers:\n1 Women are doing 2 runs.\n2 A woman is preparing.',
  2
);
assert.deepEqual(noFalseSplitProse.entries['0'], {
  kind: 'open',
  correct_answer: 'Women are doing 2 runs.',
});
assert.deepEqual(noFalseSplitProse.entries['1'], {
  kind: 'open',
  correct_answer: 'A woman is preparing.',
});

const numericPairSplit = parseBulkVideoAnswerKeys('1 2 2 5', 2);
assert.deepEqual(numericPairSplit['0'], { kind: 'mcq', correct_answer: '2' });
assert.deepEqual(numericPairSplit['1'], { kind: 'mcq', correct_answer: '5' });

// Structured Teacher's Book WITHOUT worksheet instructions extracts all 29 numbered items sequentially without overwriting 0..4
const moneySequentialFallback = parseBulkVideoAnswerKeysDetailed(moneyTeacherBookRaw, 38);
assert.equal(moneySequentialFallback.alignedBySections, false);
assert.equal(moneySequentialFallback.matchedCount, 29);
assert.deepEqual(moneySequentialFallback.entries['0'], { kind: 'mcq', correct_answer: 'give' });
assert.deepEqual(moneySequentialFallback.entries['5'], { kind: 'mcq', correct_answer: 'raise' });
assert.deepEqual(moneySequentialFallback.entries['28'], { kind: 'mcq', correct_answer: 'Two hundred/200' });

// 3. Summary computation: MCQ auto-graded, open NEVER auto-graded even with reference answer
const summary1 = computeSubmissionGradingSummary({
  questionCount: 4,
  answers: ['(A) option', 'F', 'My own explanation', 'Hidden ignored'],
  hiddenIndexes: [3],
  answerKeys: {
    '0': { kind: 'mcq', correct_answer: 'A' },
    '1': { kind: 'mcq', correct_answer: 'True' },
    '2': { kind: 'open', correct_answer: 'Reference explanation' },
    '3': { kind: 'open', correct_answer: 'Also reference' },
  },
  savedGrades: {},
});
assert.equal(summary1.mcqTotal, 2);
assert.equal(summary1.mcqCorrect, 1);
assert.equal(summary1.mcqIncorrect, 1);
assert.equal(summary1.openTotal, 1);
assert.equal(summary1.openPending, 1);
assert.equal(summary1.openGraded, 0);
assert.equal(summary1.canConfirm, false);
assert.equal(summary1.items[0].status, 'correct');
assert.equal(summary1.items[0].source, 'auto');
assert.equal(summary1.items[1].status, 'incorrect');
assert.equal(summary1.items[2].status, 'pending');
assert.equal(summary1.items[2].source, 'teacher');

// Once teacher grades open question #2 (and #3 is hidden), confirmation unlocks
const summary2 = computeSubmissionGradingSummary({
  questionCount: 4,
  answers: ['(A) option', 'F', 'My own explanation', ''],
  hiddenIndexes: [3],
  answerKeys: {
    '0': { kind: 'mcq', correct_answer: 'A' },
    '1': { kind: 'mcq', correct_answer: 'True' },
    '2': { kind: 'open', correct_answer: 'Reference explanation' },
  },
  savedGrades: {
    '1': { status: 'partial', source: 'teacher', note: 'Gần đúng' },
    '2': { status: 'correct', source: 'teacher', note: 'Ý chính rất rõ' },
  },
});
assert.equal(summary2.items[1].status, 'partial');
assert.equal(summary2.items[1].source, 'teacher');
assert.equal(summary2.items[2].status, 'correct');
assert.equal(summary2.openPending, 0);
assert.equal(summary2.openGraded, 1);
assert.equal(summary2.canConfirm, true);

const persistable = buildPersistableGradeMap(summary2);
assert.deepEqual(persistable['0'], { status: 'correct', source: 'auto' });
assert.deepEqual(persistable['1'], { status: 'partial', source: 'teacher', note: 'Gần đúng' });
assert.deepEqual(persistable['2'], { status: 'correct', source: 'teacher', note: 'Ý chính rất rõ' });
assert.equal(persistable['3'], undefined);

// 4. Demo Service end-to-end verification (answer-key isolation + confirmation guard)
if (!isLiveSupabaseMode()) {
  const snapshot = loadDemoSnapshot();
  const activeClass = (snapshot.classes ?? []).find((c) => !c.is_archived);
  assert.ok(activeClass, 'Expected active demo class');
  snapshot.classMembers ??= [];
  const member = snapshot.classMembers.find((m) => m.class_id === activeClass.id);
  const studentId = member?.student_id ?? snapshot.students[0].id;
  if (!member) {
    snapshot.classMembers.push({
      id: 'cm-vw-test',
      class_id: activeClass.id,
      student_id: studentId,
      joined_at: new Date().toISOString(),
    });
    saveDemoSnapshot(snapshot);
  }

  const createKey = '11111111-1111-4111-8111-111111111111';
  const savedAssignment = await videoWorksheetService.saveTeacher({
    create_key: createKey,
    class_id: activeClass.id,
    title: 'Money Video Quick Grade Test',
    instructions: '1. Pick answer [[answer]]\n2. Explain why [[answer]]',
    video_url: null,
    questions: ['Pick answer', 'Explain why'],
    status: 'published',
  });

  await videoWorksheetService.saveTeacherAnswerKeys(savedAssignment.id, {
    '0': { kind: 'mcq', correct_answer: 'B' },
    '1': { kind: 'open', correct_answer: 'Because healthcare costs rose sharply.' },
  });

  // Student opens worksheet (not yet submitted) -> getStudentSubmissionGrading MUST return null
  await videoWorksheetService.getStudent(studentId, savedAssignment.id);
  const beforeSubmit = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.equal(beforeSubmit, null, 'Unsubmitted learner must NEVER receive answer keys');

  // Student submits: MCQ wrong/right works immediately; open stays pending without reference_answer leak
  const sub = await videoWorksheetService.submitStudent(
    studentId,
    savedAssignment.id,
    ['(B) Cost increased', 'My custom essay answer'],
    1
  );
  const afterSubmit = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.ok(afterSubmit);
  assert.equal(afterSubmit.confirmed_at, null);
  assert.equal(afterSubmit.items['0'].status, 'correct');
  assert.equal(afterSubmit.items['0'].source, 'auto');
  assert.equal(afterSubmit.items['0'].correct_answer, 'B');
  assert.equal(afterSubmit.items['1'].status, 'pending');
  assert.equal(afterSubmit.items['1'].reference_answer, undefined, 'Open reference answer must stay hidden before confirmation');

  // Attempting auto-grade on open question MUST reject
  await assert.rejects(
    () =>
      videoWorksheetService.saveTeacherSubmissionGrading(
        sub.id,
        {
          '0': { status: 'correct', source: 'auto' },
          '1': { status: 'correct', source: 'auto' },
        },
        false
      ),
    /tự luận/
  );

  // Attempting confirm while open question is pending MUST reject
  await assert.rejects(
    () =>
      videoWorksheetService.saveTeacherSubmissionGrading(
        sub.id,
        {
          '0': { status: 'correct', source: 'auto' },
          '1': { status: 'pending', source: 'teacher' },
        },
        true
      ),
    /chấm và xác nhận/
  );

  // Teacher grades open question explicitly and confirms
  const confirmed = await videoWorksheetService.saveTeacherSubmissionGrading(
    sub.id,
    {
      '0': { status: 'correct', source: 'auto' },
      '1': { status: 'partial', source: 'teacher', note: 'Đủ ý chính, thêm số liệu nhé.' },
    },
    true,
    'Làm tốt câu trắc nghiệm, phần tự luận cần thêm dẫn chứng.'
  );
  assert.ok(confirmed.confirmed_at);
  assert.equal(confirmed.feedback, 'Làm tốt câu trắc nghiệm, phần tự luận cần thêm dẫn chứng.');

  const afterConfirm = await videoWorksheetService.getStudentSubmissionGrading(
    studentId,
    savedAssignment.id
  );
  assert.ok(afterConfirm?.confirmed_at);
  assert.equal(afterConfirm?.items['1'].status, 'partial');
  assert.equal(afterConfirm?.items['1'].note, 'Đủ ý chính, thêm số liệu nhé.');
  assert.equal(
    afterConfirm?.items['1'].reference_answer,
    'Because healthcare costs rose sharply.'
  );
}

// 5. Quỳnh "Money" real-world smart grading verification (9/9 collocations & numbers, 0 false positives)
{
  const collocationPrompts = [
    '1. give / do your time',
    '2. fight against / do a physical challenge',
    '3. go on / raise a journey',
    '4. give / go through chemotherapy',
    '5. go through / fight against cancer',
    '6. go on / raise money',
  ];
  const collocationKeys = ['give', 'do', 'go on', 'go through', 'fight against', 'raise'];
  const quynhFullPhrases = [
    'give your time',
    'do a physical challenge',
    'go on a journey',
    'go through chemotherapy',
    'fight against cancer',
    'raise money',
  ];
  collocationPrompts.forEach((prompt, idx) => {
    const derived = derivePromptEquivalentVariants(prompt, collocationKeys[idx]);
    assert.deepEqual(derived, [quynhFullPhrases[idx]], `Derived variant mismatch for ${prompt}`);
    const res = matchVideoObjectiveAnswer(quynhFullPhrases[idx], collocationKeys[idx], {
      questionPrompt: prompt,
    });
    assert.equal(res.matched, true, `Expected match for ${quynhFullPhrases[idx]}`);
    assert.equal(res.matchType, 'variant');
    // Bare key still matches as exact
    const exactRes = matchVideoObjectiveAnswer(collocationKeys[idx], collocationKeys[idx], {
      questionPrompt: prompt,
    });
    assert.equal(exactRes.matched, true);
    assert.equal(exactRes.matchType, 'exact');
  });

  // Strict negative checks: zero false positives on wrong option, copied slash, or negation
  assert.equal(matchVideoMcqAnswer('do your time', 'give', '1. give / do your time'), false);
  assert.equal(matchVideoMcqAnswer('fight against a physical challenge', 'do', '2. fight against / do a physical challenge'), false);
  assert.equal(matchVideoMcqAnswer('give / do your time', 'give', '1. give / do your time'), false);
  assert.equal(matchVideoMcqAnswer('never give your time', 'give', '1. give / do your time'), false);
  assert.equal(matchVideoMcqAnswer('raise a journey', 'go on', '3. go on / raise a journey'), false);

  // Near-match detection (flagged for teacher review, NEVER auto-marked correct)
  const nearWeather = matchVideoObjectiveAnswer('weather', 'kinds of weather');
  assert.equal(nearWeather.matched, false);
  assert.equal(nearWeather.matchType, 'near');
  const nearCharity = matchVideoObjectiveAnswer('local charity that fights the disease', 'local charity');
  assert.equal(nearCharity.matched, false);
  assert.equal(nearCharity.matchType, 'near');
  const negConflict = matchVideoObjectiveAnswer('not local charity', 'local charity');
  assert.equal(negConflict.matched, false);
  assert.equal(negConflict.matchType, 'none');

  // Verify 9/9 objective score (Q9-14 + Q31-33) + batchConfirmableIndexes for exact short open keys + hidden Q38
  const q9To14Keys: Record<string, { kind: 'mcq'; correct_answer: string }> = {};
  collocationKeys.forEach((k, i) => { q9To14Keys[String(i)] = { kind: 'mcq', correct_answer: k }; });
  const moneySmartSummary = computeSubmissionGradingSummary({
    questionCount: 12,
    questions: [
      ...collocationPrompts,
      '3. Runners have completed over ___ kilometres.',
      '4. Des Lally climbed the same mountain ___ times.',
      '5. ___ workers from Eli Lilly helped make blankets.',
      'began in ___',
      'first walked to the ___',
      'Hidden discussion question',
    ],
    answers: [
      ...quynhFullPhrases,
      '40,000',
      '365',
      '200',
      '2005',
      'North Pole',
      '',
    ],
    hiddenIndexes: [11],
    answerKeys: {
      ...q9To14Keys,
      '6': { kind: 'mcq', correct_answer: '40,000' },
      '7': { kind: 'mcq', correct_answer: '365' },
      '8': { kind: 'mcq', correct_answer: 'Two hundred/200' },
      '9': { kind: 'open', correct_answer: '2005' },
      '10': { kind: 'open', correct_answer: 'North Pole' },
      '11': { kind: 'open', correct_answer: '' },
    },
  });
  assert.equal(moneySmartSummary.mcqTotal, 9);
  assert.equal(moneySmartSummary.mcqCorrect, 9, 'All 6 collocations + 3 numbers should score 9/9!');
  assert.equal(moneySmartSummary.visibleCount, 11);
  assert.equal(moneySmartSummary.hiddenCount, 1);
  assert.deepEqual(moneySmartSummary.batchConfirmableIndexes, [9, 10]);

  const statsWithHidden = countAnswerKeyStats(
    {
      '0': { kind: 'mcq', correct_answer: 'give' },
      '1': { kind: 'open', correct_answer: 'Ref' },
      '2': { kind: 'open', correct_answer: 'Hidden ref' },
    },
    [2]
  );
  assert.deepEqual(statsWithHidden, { total: 2, mcqCount: 1, openCount: 1, hiddenCount: 1 });
}

console.log('PASS videoWorksheetGrading: MCQ matching, collocation variants, negative guards, bulk parser, open-question confirmation guard & post-submit isolation');
