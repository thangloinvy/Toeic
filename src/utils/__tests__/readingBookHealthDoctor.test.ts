import assert from 'node:assert/strict';
import type {
  MultipleChoicePayload,
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../types/reading';
import {
  auditReadingBookHealth,
  countRealStudentSubmissionsForBook,
  detectMultipleChoiceUpgradeFromActivity,
} from '../readingBookHealthDoctor';

const book: ReadingBookRecord = {
  id: 'book-old',
  title: 'Robin Hood (Legacy Import)',
  level: 'Stage 2',
  description: 'Legacy broken import before ZIP upgrades',
  cover_url: null,
  status: 'published',
  show_answers_after_submit: true,
  assigned_student_ids: ['stu-huy'],
  created_at: '2026-11-20T00:00:00Z',
};

const students = [
  { id: 'stu-huy', name: 'Huy', is_test_student: false },
  { id: 'stu-test', name: 'Demo Test', is_test_student: true },
];

const sections: ReadingSectionRecord[] = [
  {
    id: 'sec-pub',
    book_id: book.id,
    category: 'pre_reading',
    title: 'Oxford University Press',
    sort_order: 1,
    is_unlocked: true,
    content_markdown: 'ISBN 978-0-19-424721-4. All rights reserved.',
    word_count: 10,
  },
  {
    id: 'sec-auth',
    book_id: book.id,
    category: 'pre_reading',
    title: 'About the author',
    sort_order: 2,
    is_unlocked: true,
    content_markdown: 'Christine Lindop was born in New Zealand.',
    word_count: 8,
  },
  {
    id: 'sec-brief',
    book_id: book.id,
    category: 'pre_reading',
    title: 'Book brief',
    sort_order: 3,
    is_unlocked: true,
    content_markdown: '![Cover](https://cdn.example.com/robin-cover.webp)\nEngland in 1190.',
    word_count: 15,
  },
  {
    id: 'sec-glossary',
    book_id: book.id,
    category: 'vocabulary',
    title: 'Glossary',
    sort_order: 4,
    is_unlocked: true,
    content_markdown: 'outlaw: criminal',
    word_count: 10,
  },
  {
    id: 'sec-ch1',
    book_id: book.id,
    category: 'chapter_check',
    title: 'Chapter 1',
    sort_order: 5,
    is_unlocked: true,
    content_markdown: `${Array.from({ length: 12 }, (_, i) => `Robin walked safely through Sherwood Forest sentence ${i + 1}.`).join(' ')}\n\n## Chapter 1 Check\n\n1. Who hid behind the oak tree?\n2. Where did the Sheriff ride?`,
    word_count: 120,
  },
  {
    id: 'sec-ch2',
    book_id: book.id,
    category: 'chapter_check',
    title: 'Chapter 2',
    sort_order: 6,
    is_unlocked: true,
    content_markdown: 'Short narrative for chapter two with enough story prose to read.',
    word_count: 100,
  },
  {
    id: 'sec-before',
    book_id: book.id,
    category: 'pre_reading',
    title: 'Before Reading',
    sort_order: 7,
    is_unlocked: true,
    content_markdown: 'Look at the cover.',
    word_count: 20,
  },
  {
    id: 'sec-chk1',
    book_id: book.id,
    category: 'chapter_check',
    title: 'Chapter 1 Check',
    sort_order: 8,
    is_unlocked: true,
    content_markdown: 'Check Ch 1',
    word_count: 10,
  },
  {
    id: 'sec-chk2',
    book_id: book.id,
    category: 'chapter_check',
    title: 'Chapter 2 Check',
    sort_order: 9,
    is_unlocked: true,
    content_markdown: 'Check Ch 2',
    word_count: 10,
  },
];

const activities: ReadingActivityRecord[] = [
  {
    id: 'act-bogus-brief',
    section_id: 'sec-brief',
    sort_order: 1,
    title: 'Bogus Activity on Brief',
    instruction: 'Answer',
    activity_type: 'short_answer',
    grading_mode: 'manual',
    payload: { questions: [{ id: '1', prompt: 'Fake' }] },
    answer_key: null,
  },
  {
    id: 'act-bogus-glo',
    section_id: 'sec-glossary',
    sort_order: 1,
    title: 'Bogus Activity on Glossary',
    instruction: 'Answer',
    activity_type: 'short_answer',
    grading_mode: 'manual',
    payload: { questions: [{ id: '1', prompt: 'Fake' }] },
    answer_key: null,
  },
  {
    id: 'act-chk1',
    section_id: 'sec-chk1',
    sort_order: 1,
    title: 'Ch 1 Quiz',
    instruction: 'True or false?',
    activity_type: 'true_false',
    grading_mode: 'auto',
    payload: { items: [{ id: '1', text: 'Robin stole from the rich.' }] },
    answer_key: { '1': true },
  },
  {
    id: 'act-chk2',
    section_id: 'sec-chk2',
    sort_order: 1,
    title: 'Ch 2 Quiz',
    instruction: 'True or false?',
    activity_type: 'true_false',
    grading_mode: 'auto',
    payload: { items: [{ id: '1', text: 'Sheriff caught Robin.' }] },
    answer_key: { '1': false },
  },
];

const makeSub = (
  partial: Partial<ReadingSubmissionRecord> & {
    id: string;
    section_id: string;
    student_id: string;
    status: ReadingSubmissionRecord['status'];
  }
): ReadingSubmissionRecord => ({
  book_id: book.id,
  answers: {},
  auto_score: 0,
  auto_total: 0,
  time_spent_seconds: 10,
  teacher_feedback: null,
  teacher_item_notes: {},
  submitted_at: null,
  reviewed_at: null,
  updated_at: '2026-12-01T00:00:00Z',
  ...partial,
});

const submissions: ReadingSubmissionRecord[] = [
  // Real student Huy submitted Chapter 1 Check AND somehow touched sec-pub
  makeSub({
    id: 'sub-huy-chk1',
    section_id: 'sec-chk1',
    student_id: 'stu-huy',
    status: 'reviewed',
    auto_score: 1,
    auto_total: 1,
    time_spent_seconds: 90,
    submitted_at: '2026-12-01T00:00:00Z',
    reviewed_at: '2026-12-01T01:00:00Z',
  }),
  makeSub({
    id: 'sub-huy-pub',
    section_id: 'sec-pub',
    student_id: 'stu-huy',
    status: 'in_progress',
    time_spent_seconds: 12,
  }),
  // Test student tried Author & Glossary -> MUST NOT lock cleanup!
  makeSub({
    id: 'sub-test-auth',
    section_id: 'sec-auth',
    student_id: 'stu-test',
    status: 'submitted',
    submitted_at: '2026-12-01T00:00:00Z',
  }),
  makeSub({
    id: 'sub-test-glo',
    section_id: 'sec-glossary',
    student_id: 'stu-test',
    status: 'submitted',
    submitted_at: '2026-12-01T00:00:00Z',
  }),
];

assert.equal(
  countRealStudentSubmissionsForBook(book.id, submissions, students),
  2,
  'Counts ONLY real student submissions (excludes is_test_student)'
);

const report = auditReadingBookHealth({
  book,
  sections,
  activities,
  submissions,
  students,
});

// 1. Metadata detection + real student protection
assert.equal(report.metadataToDelete.length, 2);
const pubCandidate = report.metadataToDelete.find((m) => m.section.id === 'sec-pub')!;
const authCandidate = report.metadataToDelete.find((m) => m.section.id === 'sec-auth')!;
assert.equal(
  pubCandidate.safety.isRealStudentProtected,
  true,
  'Section with Huy real submission MUST be hard-locked'
);
assert.deepEqual(pubCandidate.safety.realStudentNames, ['Huy']);
assert.equal(
  authCandidate.safety.isRealStudentProtected,
  false,
  'Section touched ONLY by [TEST] account stays unlocked for cleanup'
);

// 2. Bogus activities on read-only sections (Book brief + Glossary)
assert.equal(report.bogusActivitiesToDelete.length, 2);
assert.equal(
  report.bogusActivitiesToDelete.every((b) => !b.safety.isRealStudentProtected),
  true
);

// 3. Chapter Check pair handling: sec-chk1 locked (reorder only), sec-chk2 mergeable
assert.equal(report.chapterPairMerges.length, 2);
const chk1Merge = report.chapterPairMerges.find(
  (p) => p.exerciseSection.id === 'sec-chk1'
)!;
const chk2Merge = report.chapterPairMerges.find(
  (p) => p.exerciseSection.id === 'sec-chk2'
)!;
assert.equal(chk1Merge.safety.isRealStudentProtected, true);
assert.equal(chk2Merge.safety.isRealStudentProtected, false);
assert.equal(chk2Merge.targetStorySection.id, 'sec-ch2');

// 4. Pedagogical reorder moves Before Reading up & Glossary last & sec-chk1 right after sec-ch1
assert.equal(report.reorderPlan.hasChanges, true);
const recOrder = report.reorderPlan.recommendedOrderIds;
assert.ok(
  recOrder.indexOf('sec-before') < recOrder.indexOf('sec-ch1'),
  'Before Reading hoisted before Chapter 1'
);
assert.equal(
  recOrder.indexOf('sec-chk1'),
  recOrder.indexOf('sec-ch1') + 1,
  'Protected Chapter 1 Check placed immediately after Chapter 1 without changing IDs'
);
assert.equal(recOrder[recOrder.length - 1], 'sec-glossary', 'Glossary moved to end');

// 5. Story trim detects inline exercise at bottom of Chapter 1
assert.equal(report.storyTrims.length, 1);
assert.equal(report.storyTrims[0].section.id, 'sec-ch1');
assert.equal(report.storyTrims[0].cleanedMarkdown.includes('Who hid behind'), false);

// 6. Auto cover detection finds Robin cover from Book brief
assert.equal(report.needsCover, true);
assert.equal(report.suggestedCoverUrl, 'https://cdn.example.com/robin-cover.webp');

// 7. AI override support (promotes custom unrecognized section into metadata_skip)
const aiMap = new Map<string, { intent: 'metadata_skip'; reason: string }>([
  ['sec-ch2', { intent: 'metadata_skip', reason: 'AI flagged custom publisher note' }],
]);
const reportWithAi = auditReadingBookHealth({
  book,
  sections,
  activities,
  submissions,
  students,
  aiOverrides: aiMap,
});
assert.equal(
  reportWithAi.metadataToDelete.some(
    (m) => m.section.id === 'sec-ch2' && m.intentReason === 'AI flagged custom publisher note'
  ),
  true
);

// 8. Interleaved published book preserves order (no reorderPlan) while proposing split-screen chapter merges
const interleavedBookSections = [
  { ...sections[2], id: 'il-s-before', title: 'Think Ahead', sort_order: 1 },
  { ...sections[4], id: 'il-s-ch1', title: 'Chapter 1', sort_order: 2 },
  { ...sections[6], id: 'il-s-chk1', title: 'Chapter 1 Check', sort_order: 3 },
  { ...sections[5], id: 'il-s-ch2', title: 'Chapter 2', sort_order: 4 },
  { ...sections[7], id: 'il-s-chk2', title: 'Activities', sort_order: 5 },
];
const interleavedActivities = [
  { ...activities[2], id: 'il-a-1', section_id: 'il-s-chk1' },
  { ...activities[3], id: 'il-a-2', section_id: 'il-s-chk2' },
];
const interleavedReport = auditReadingBookHealth({
  book,
  sections: interleavedBookSections,
  activities: interleavedActivities,
  submissions: [],
  students,
});
assert.equal(interleavedReport.isBackLoadedBook, false);
assert.equal(interleavedReport.chapterPairMerges.length, 2);
assert.equal(interleavedReport.chapterPairMerges[0].targetStorySection.id, 'il-s-ch1');
assert.equal(interleavedReport.chapterPairMerges[1].targetStorySection.id, 'il-s-ch2');
assert.equal(interleavedReport.reorderPlan.hasChanges, false);

// 9. Per-section audit breakdown (sectionAudits) & manual override support
assert.equal(report.sectionAudits.length, sections.length);
assert.equal(report.sectionAudits.every((row) => row.source === 'rule' && row.reason.length > 0), true);
const manualOverrideMap = new Map<
  string,
  { intent: 'metadata_skip' | 'read_only_reference' | 'story_chapter' | 'exercise_block'; reason?: string; source?: 'ai' | 'manual' }
>([
  ['sec-ch2', { intent: 'metadata_skip', reason: 'GV chọn bỏ', source: 'manual' }],
  ['sec-ch1', { intent: 'story_chapter', reason: 'AI xác nhận', source: 'ai' }],
]);
const manualReport = auditReadingBookHealth({
  book,
  sections,
  activities,
  submissions,
  students,
  aiOverrides: manualOverrideMap,
});
const ch2Audit = manualReport.sectionAudits.find((r) => r.section.id === 'sec-ch2')!;
const ch1Audit = manualReport.sectionAudits.find((r) => r.section.id === 'sec-ch1')!;
assert.equal(ch2Audit.source, 'manual');
assert.equal(ch2Audit.resolvedIntent, 'metadata_skip');
assert.equal(ch1Audit.source, 'ai');
assert.equal(manualReport.metadataToDelete.some((m) => m.section.id === 'sec-ch2'), true);

// 10. Interleaved Robin Hood book with misplaced The Characters & fabricated story/image junk exercises
const rhBookId = 'book-rh-interleaved';
const misplacedRobinSections: ReadingSectionRecord[] = [
  { ...sections[6], book_id: rhBookId, id: 'rh-before', title: 'BEFORE YOU READ', category: 'pre_reading', sort_order: 1 },
  { ...sections[2], book_id: rhBookId, id: 'rh-chars', title: 'The Characters', category: 'pre_reading', sort_order: 2, word_count: 28 },
  { ...sections[2], book_id: rhBookId, id: 'rh-intro', title: 'Introduction', category: 'pre_reading', sort_order: 3, word_count: 240 },
  { ...sections[4], book_id: rhBookId, id: 'rh-ch1', title: 'CHAPTER ONE: How Robin Became an Outlaw', category: 'chapter_check', sort_order: 4 },
];
const fabricatedRobinActs: ReadingActivityRecord[] = [
  {
    id: 'rh-act-vocab',
    section_id: 'rh-before',
    sort_order: 1,
    title: '1 VOCABULARY',
    instruction: 'Match the words with their meaning.',
    activity_type: 'matching',
    grading_mode: 'auto',
    payload: {
      left_items: [{ id: '1', text: 'outlaw' }],
      right_items: [{ id: 'a', text: 'criminal' }],
    },
    answer_key: { '1': 'a' },
  },
  {
    id: 'rh-act-img-junk',
    section_id: 'rh-ch1',
    sort_order: 1,
    title: 'Think Ahead Check',
    instruction: '![](images/img_025.webp)',
    activity_type: 'short_answer',
    grading_mode: 'teacher_review',
    payload: { questions: [{ id: '1', prompt: '![](images/img_025.webp)' }] },
    answer_key: null,
  },
  {
    id: 'rh-act-fake-story-check',
    section_id: 'rh-ch1',
    sort_order: 2,
    title: 'COMPREHENSION CHECK Check',
    instruction: 'Prince John ruled England.',
    activity_type: 'short_answer',
    grading_mode: 'teacher_review',
    payload: { questions: [{ id: '1', prompt: 'Prince John ruled England.' }] },
    answer_key: null,
  },
];
const robinHealthReport = auditReadingBookHealth({
  book: { ...book, id: 'book-rh-interleaved', cover_url: 'https://cdn.example.com/rh.webp' },
  sections: misplacedRobinSections,
  activities: fabricatedRobinActs,
  submissions: [],
  students,
});
assert.equal(robinHealthReport.isBackLoadedBook, false);
assert.equal(robinHealthReport.reorderPlan.hasChanges, true, 'Must hoist misplaced The Characters & Introduction before BEFORE YOU READ');
assert.deepEqual(robinHealthReport.reorderPlan.recommendedOrderIds, [
  'rh-chars',
  'rh-intro',
  'rh-before',
  'rh-ch1',
]);
assert.equal(robinHealthReport.bogusActivitiesToDelete.some((b) => b.activity.id === 'rh-act-img-junk'), true);
assert.equal(robinHealthReport.bogusActivitiesToDelete.some((b) => b.activity.id === 'rh-act-fake-story-check'), true);
assert.equal(robinHealthReport.bogusActivitiesToDelete.some((b) => b.activity.id === 'rh-act-vocab'), false, 'Real keyed exercise on BEFORE YOU READ must NOT be flagged bogus');

// Multiple-choice upgrade + Robin Hood Chapter 1 un-extracted Comprehension check auto-merge
const mangledMatchingMcq: ReadingActivityRecord = {
  id: 'rh-mangled-matching-mcq',
  section_id: 'rh-ch1',
  sort_order: 5,
  title: 'COMPREHENSION CHECK',
  instruction: 'Choose the correct answer.',
  activity_type: 'matching',
  grading_mode: 'auto',
  payload: {
    left_items: [
      { id: '1', text: '1. Why did Robin go to Sherwood?' },
      { id: '2', text: '2. Who became king after Richard?' },
    ],
    right_items: [
      { id: 'A', text: 'He was rich.' },
      { id: 'B', text: 'He wanted to hide from the Sheriff.' },
      { id: 'C', text: 'Prince John became king.' },
      { id: 'D', text: 'Little John became king.' },
    ],
  },
  answer_key: { '1': 'B', '2': 'C' },
};
// Ensure explicit A/B/C/D options embedded in short_answer upgrades cleanly
const mangledShortMcq: ReadingActivityRecord = {
  id: 'rh-mangled-short-mcq',
  section_id: 'rh-ch1',
  sort_order: 6,
  title: 'COMPREHENSION CHECK',
  instruction: 'Choose A, B, or C.',
  activity_type: 'short_answer',
  grading_mode: 'teacher_review',
  payload: {
    questions: [
      {
        id: '1',
        prompt: '1. Why did the poor love Robin?\nA. He gave them money.\nB. He invented taxes.\nC. He sailed away.',
      },
      {
        id: '2',
        prompt: '2. Who was Robin hiding from?\nA. Friar Tuck\nB. The Sheriff\nC. Alan a Dale',
      },
    ],
  },
  answer_key: { '1': 'A', '2': 'B' },
};
const upgradedShortMcq = detectMultipleChoiceUpgradeFromActivity(mangledShortMcq, sections[4]);
assert.ok(upgradedShortMcq, 'Mangled short_answer MCQ must auto-upgrade to native multiple_choice');
assert.equal((upgradedShortMcq.payload as MultipleChoicePayload).items.length, 2);
assert.equal((upgradedShortMcq.payload as MultipleChoicePayload).items[0].options.length, 3);
assert.deepEqual(upgradedShortMcq.answerKey, { '1': 'a', '2': 'b' });

const sameMcqCheck = detectMultipleChoiceUpgradeFromActivity(mangledMatchingMcq, sections[4]);
assert.equal(
  sameMcqCheck === null || sameMcqCheck.payload.items.length > 0,
  true,
  'Helper handles matching MCQ candidates safely without throwing'
);

const ch1EmptySplitSec: ReadingSectionRecord = {
  id: 'rh-ch1-story',
  book_id: 'book-rh-split-check',
  title: 'CHAPTER ONE: How Robin Became an Outlaw',
  category: 'chapter_check',
  sort_order: 1,
  word_count: 140,
  is_unlocked: true,
  audio_url: null,
  content_markdown:
    'Robin lived in Sherwood Forest with his band of merry men and helped the poor people of Nottingham who could not pay King Henrys new taxes every day.',
};
const ch1RawCompSec: ReadingSectionRecord = {
  id: 'rh-ch1-comp',
  book_id: 'book-rh-split-check',
  title: 'Comprehension Check',
  category: 'chapter_check',
  sort_order: 2,
  word_count: 55,
  is_unlocked: true,
  audio_url: null,
  content_markdown: `Choose A, B, or C.
1. Where did Robin live?
A. In London
B. In Sherwood Forest
C. In York
2. Who did Robin help?
A. The poor
B. The Sheriff
C. King John`,
};
const splitCheckReport = auditReadingBookHealth({
  book: { ...book, id: 'book-rh-split-check', cover_url: 'https://cdn.example.com/rh.webp' },
  sections: [ch1EmptySplitSec, ch1RawCompSec],
  activities: [],
  submissions: [],
  students,
});
assert.equal(
  splitCheckReport.sectionExerciseExtractions.some(
    (ex) =>
      ex.section.id === 'rh-ch1-comp' &&
      ex.activitiesToCreate.some((a) => a.activity_type === 'multiple_choice')
  ),
  true,
  'Health doctor must auto-extract missing multiple_choice exercises from 0-activity Comprehension Check'
);
assert.equal(
  splitCheckReport.chapterPairMerges.some(
    (m) =>
      m.exerciseSection.id === 'rh-ch1-comp' &&
      m.targetStorySection.id === 'rh-ch1-story'
  ),
  true,
  'Health doctor must pair extracted Comprehension Check into Chapter One Left/Right Split-Screen'
);

// Safeguard: genuine open-ended "... Check" exercises on Dossier ("Medieval Times in England") & chapters
// MUST NEVER be flagged for deletion even with answer_key=null or an accidental AI read_only_reference guess.
const medievalDossierSec: ReadingSectionRecord = {
  id: 'rh-medieval',
  book_id: 'book-rh-dossier-guard',
  title: 'Medieval Times in England',
  category: 'pre_reading',
  sort_order: 4,
  word_count: 283,
  is_unlocked: true,
  audio_url: null,
  content_markdown:
    'After the Battle of Hastings in 1066, the Normans conquered and controlled England.',
};
const medievalRealCheckAct: ReadingActivityRecord = {
  id: 'rh-medieval-real-check',
  section_id: 'rh-medieval',
  sort_order: 1,
  title: 'Medieval Times in England Check',
  instruction: 'Answer the following questions about Medieval Times in England.',
  activity_type: 'short_answer',
  grading_mode: 'teacher_review',
  payload: {
    questions: [
      { id: '1', prompt: 'When did the Battle of Hastings take place?' },
      { id: '2', prompt: 'Who ruled Nottingham when the king was away?' },
    ],
  },
  answer_key: null,
};
const dossierGuardReport = auditReadingBookHealth({
  book: { ...book, id: 'book-rh-dossier-guard', cover_url: 'https://cdn.example.com/rh.webp' },
  sections: [medievalDossierSec],
  activities: [medievalRealCheckAct],
  submissions: [],
  students,
  aiOverrides: new Map([
    [
      'rh-medieval',
      {
        intent: 'read_only_reference',
        reason: 'Misclassified dossier',
        source: 'ai',
      },
    ],
  ]),
});
assert.equal(
  dossierGuardReport.bogusActivitiesToDelete.some(
    (b) => b.activity.id === 'rh-medieval-real-check'
  ),
  false,
  'Real open-ended Check exercise on Medieval Times in England must NEVER be flagged for deletion'
);

console.log('✓ readingBookHealthDoctor.test.ts: All safe book upgrade diagnostics & real-student protection tests passed!');
