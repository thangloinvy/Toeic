import assert from 'node:assert/strict';
import type { VocabCardRecord } from '../../types';
import type {
  ReadingActivityRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from '../../types/reading';
import {
  evaluateGapAnswerDetail,
  evaluateReadingActivity,
  extractUnscrambleTokensFromPrompt,
  joinUnscrambleTokens,
  splitAcceptedGapVariants,
} from '../readingEngine';
import { findEvidenceBlockIndex } from '../readingEvidenceLocator';
import {
  buildBookWpmAccuracySeries,
  extractBookGlossaryEntries,
  pickQuickWarmupWords,
} from '../readingAnalyticsAndVault';
import { parseReadingStoryBlocks } from '../readingStoryParser';

// 1. Open Cloze pipe variants, curly apostrophes & near-miss hints
assert.deepEqual(splitAcceptedGapVariants("didn't | did not"), [
  "didn't",
  'did not',
]);

const okCurly = evaluateGapAnswerDetail('didn’t', "didn't | did not");
assert.equal(okCurly.isCorrect, true);
assert.equal(okCurly.isNearMiss, false);

const okFull = evaluateGapAnswerDetail('Did not.', "didn't | did not");
assert.equal(okFull.isCorrect, true);

const nearApos = evaluateGapAnswerDetail('didnt', "didn't | did not");
assert.equal(nearApos.isCorrect, false);
assert.equal(nearApos.isNearMiss, true);
assert.equal(nearApos.hintReason, 'apostrophe_hyphen');
assert.equal(nearApos.primaryExpected, "didn't");

const nearHyphen = evaluateGapAnswerDetail('first class', 'first-class');
assert.equal(nearHyphen.isCorrect, false);
assert.equal(nearHyphen.isNearMiss, true);
assert.equal(nearHyphen.hintReason, 'apostrophe_hyphen');

const nearTypo = evaluateGapAnswerDetail('Sherif', 'Sheriff');
assert.equal(nearTypo.isCorrect, false);
assert.equal(nearTypo.isNearMiss, true);
assert.equal(nearTypo.hintReason, 'typo');

const wrongAns = evaluateGapAnswerDetail('London', 'Nottingham');
assert.equal(wrongAns.isCorrect, false);
assert.equal(wrongAns.isNearMiss, false);

const fillActivity: ReadingActivityRecord = {
  id: 'act-cloze',
  section_id: 'sec-1',
  sort_order: 1,
  instruction: 'Complete with one word',
  activity_type: 'fill_word_bank',
  grading_mode: 'auto',
  payload: {
    variant: 'cloze_passage',
    reusable: false,
    word_bank: [],
    passage: '{{1}} and {{2}}',
    blank_ids: ['1', '2'],
  },
  answer_key: {
    '1': "didn't | did not",
    '2': 'first-class',
  },
};
const evalRes = evaluateReadingActivity(fillActivity, {
  '1': 'did not',
  '2': 'First-Class',
});
assert.equal(evalRes.score, 2);
assert.equal(evalRes.total, 2);

// 2. Word-Chip Unscramble extraction & joining
const chips = extractUnscrambleTokensFromPrompt(
  '1. Robin / did / Why / Sherwood Forest / go to / ?'
);
assert.deepEqual(chips, [
  'Robin',
  'did',
  'Why',
  'Sherwood Forest',
  'go to',
  '?',
]);
assert.equal(
  joinUnscrambleTokens(['Why', 'did', 'Robin', 'go to', 'Sherwood Forest', '?']),
  'Why did Robin go to Sherwood Forest?'
);
assert.equal(
  extractUnscrambleTokensFromPrompt('Visit https://example.com/a/b/c for audio'),
  null
);
assert.equal(
  extractUnscrambleTokensFromPrompt('What did Robin give to the poor?'),
  null
);

// 3. Two-Way Jump-to-Evidence locator
const storyMd = `# Chapter 1

The Sheriff called him ‘The Outlaw<sup>1</sup> Robin Hood’ because Robin and his men helped the poor people of Nottingham.

<small><span class="docvortex-page-footnote" data-block-type="page_footnote">1 outlaw criminal</span></small>

**Think What good things did Robin do?**

However they never harmed<sup>1</sup> the rich people they stole from. Instead they outwitted<sup>2</sup> them.`;
const blocks = parseReadingStoryBlocks(storyMd);
assert.equal(
  findEvidenceBlockIndex(blocks, 'The Outlaw Robin Hood helped the poor people of Nottingham'),
  1,
  'Exact normalized match ignoring <sup> tags finds paragraph 1'
);
assert.equal(
  findEvidenceBlockIndex(blocks, 'Robin never harmed rich people and outwitted them instead'),
  4,
  'Token-overlap fallback locates paragraph block 4 even when explanation rewords slightly'
);
assert.equal(
  findEvidenceBlockIndex(blocks, 'Completely unrelated elephant sentence in Tokyo'),
  null
);

// 4. Book WPM x Accuracy Analytics & Book Word Vault
const makeSec = (
  id: string,
  title: string,
  sort: number,
  md: string,
  words: number
): ReadingSectionRecord => ({
  id,
  book_id: 'book-robin',
  category: 'chapter_check',
  title,
  sort_order: sort,
  is_unlocked: true,
  content_markdown: md,
  word_count: words,
});

const sec1 = makeSec(
  's1',
  'Chapter 1',
  1,
  `He was an outlaw<sup>1</sup>.\n\n<small><span class="docvortex-page-footnote">1 outlaw criminal</span></small>`,
  240
);
const sec2 = makeSec(
  's2',
  'Chapter 2',
  2,
  `Robin outwitted<sup>1</sup> the Sheriff in Nottingham.\n\n<small><span class="docvortex-page-footnote">1 to outwit to be cleverer than someone</span></small>`,
  300
);

const makeSub = (
  secId: string,
  wpm: number,
  autoScore: number,
  autoTotal: number
): ReadingSubmissionRecord => ({
  id: `sub-${secId}`,
  student_id: 'stu-1',
  book_id: 'book-robin',
  section_id: secId,
  answers: {},
  auto_score: autoScore,
  auto_total: autoTotal,
  status: 'submitted',
  time_spent_seconds: 90,
  reading_duration_seconds: 120,
  reading_wpm: wpm,
  teacher_feedback: null,
  teacher_item_notes: {},
  submitted_at: '2026-12-09T10:00:00Z',
  reviewed_at: null,
  updated_at: '2026-12-09T10:00:00Z',
});

const summary = buildBookWpmAccuracySeries(
  [sec2, sec1],
  [makeSub('s1', 120, 4, 5), makeSub('s2', 150, 5, 5)]
);
assert.equal(summary.points.length, 2);
assert.equal(summary.points[0].shortLabel, 'Ch.1');
assert.equal(summary.points[0].accuracyPct, 80);
assert.equal(summary.points[1].shortLabel, 'Ch.2');
assert.equal(summary.points[1].accuracyPct, 100);
assert.equal(summary.avgWpm, 135);
assert.equal(summary.wpmTrendReady, false, 'Must not conclude WPM trend from only 2 chapters');
assert.equal(summary.wpmDelta, null);
assert.equal(summary.wpmTrendStatus, 'insufficient_data');
assert.equal(summary.eligibleWpmCount, 2);
assert.equal(summary.avgAccuracyPct, 90);
assert.equal(summary.totalWordsRead, 540);

const sec3 = makeSec(
  's3',
  'Chapter 3',
  3,
  `Robin returned to Sherwood Forest.`,
  280
);
const summary3 = buildBookWpmAccuracySeries(
  [sec1, sec2, sec3],
  [makeSub('s1', 120, 4, 5), makeSub('s2', 135, 4, 5), makeSub('s3', 150, 5, 5)]
);
assert.equal(summary3.wpmTrendReady, true, '3 eligible chapters unlock WPM trend');
assert.equal(summary3.wpmDelta, 30);
assert.equal(summary3.wpmTrendStatus, 'improving');
assert.equal(summary3.eligibleWpmCount, 3);

const savedCard: VocabCardRecord = {
  id: 'vc-1',
  student_id: 'stu-1',
  word: 'outlaw',
  common_trap_meaning: '',
  toeic_meaning: 'ke ngoai vong phap luat',
  example_sentence: 'The Outlaw Robin Hood.',
  source_label: 'Robin Hood • Chapter 1',
  cohort: 'recent',
  next_review_at: '2026-12-10T00:00:00Z',
  mastery_level: 1,
  created_at: '2026-12-09T09:00:00Z',
};

const vault = extractBookGlossaryEntries('Robin Hood', [sec1, sec2], [savedCard]);
assert.equal(vault.length, 2);
assert.equal(vault[0].word, 'outlaw');
assert.equal(vault[0].isSavedInFlashcards, true);
assert.equal(vault[1].word, 'to outwit');
assert.equal(vault[1].isSavedInFlashcards, false);

const warmup = pickQuickWarmupWords(vault, 's2', 5);
assert.equal(warmup[0].word, 'to outwit', 'Unsaved & current-section words come first in 60s warmup');

console.log('✓ readingPhase2B1AndAnalytics.test.ts: All Phase 2 B1, evidence locator, WPM chart & Book Word Vault assertions passed!');
