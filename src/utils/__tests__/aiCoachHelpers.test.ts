import assert from 'node:assert/strict';
import {
  applyAiReadingDraftToGradingState,
  buildDemoAiExtractReadingActivities,
  buildDemoAiMatchReadingAudio,
  buildDemoAiReadingDraft,
  buildDemoAiTwinQuestions,
  buildReadingGradingAiPayload,
  buildTwinQuestionAiRequestPayload,
  compactAudioContextIdsForAiRequest,
  compactSectionIdsForAiRequest,
  formatAiTwinQuestionsAsPasteJson,
  restoreAudioContextIdsFromAiResponse,
  restoreCompactSectionIdsFromAiResponse,
  sanitizeAiExtractReadingActivitiesResponse,
  sanitizeAiMatchReadingAudioResponse,
  sanitizeAiReadingGradingResponse,
  sanitizeAiTwinQuestionsResponse,
  stripBase64ImagesForAiPrompt,
  stripMarkdownImagesForAiExcerpt,
} from '../aiCoachHelpers';
import { parseTwinQuestionsInput } from '../twinQuestionGenerator';
import { getActivityGeneralNote, getQuestionFeedback } from '../readingFeedbackCodec';
import {
  getMultiSelectRemediationAnswerKey,
  type ErrorBankRecord,
  type ReadingActivityRecord,
  type ReadingSectionRecord,
  type ReadingSubmissionRecord,
  type StudentRecord,
} from '../../types';

const student: StudentRecord = {
  id: 'stu-1',
  name: 'Gia Huy',
  pin_code: '4601',
  current_listening: 320,
  current_reading: 210,
  target_score: 650,
  created_at: '2026-12-01T00:00:00Z',
};

const section: ReadingSectionRecord = {
  id: 'sec-1',
  book_id: 'book-1',
  category: 'chapter_check',
  title: 'Chapter 1 — Robin Hood',
  sort_order: 1,
  is_unlocked: true,
  content_markdown:
    '# Chapter 1\n\nRobin Hood lived in Sherwood Forest with Little John and helped poor villagers against the Sheriff.',
  word_count: 18,
};

const openAct: ReadingActivityRecord = {
  id: 'act-open-1',
  section_id: 'sec-1',
  sort_order: 1,
  title: 'Exercise 1',
  instruction: 'Answer the questions in your own words.',
  activity_type: 'short_answer',
  grading_mode: 'manual',
  payload: {
    questions: [
      {
        id: 'q1',
        prompt: 'Why did villagers trust Robin Hood?',
        sample_answer: 'Because he protected and shared food and money with poor villagers.',
      },
    ],
  },
  answer_key: null,
  possible_answers: {
    answers: [{ number: '1', text: 'He helped the poor against unfair taxes.' }],
  },
};

const msAct: ReadingActivityRecord = {
  id: 'act-ms-1',
  section_id: 'sec-1',
  sort_order: 2,
  title: 'Chapter Check',
  instruction: 'Choose the 2 true sentences.',
  activity_type: 'multi_select',
  grading_mode: 'auto',
  payload: {
    max_select: 2,
    items: [
      {
        id: 'opt-wrong',
        text: 'Robin Hood worked for the Sheriff of Nottingham.',
        correction: 'Robin Hood opposed the Sheriff and lived in Sherwood Forest.',
        evidence: 'Robin Hood lived in Sherwood Forest with Little John and helped poor villagers against the Sheriff.',
      },
      {
        id: 'opt-missed',
        text: 'Little John was with Robin Hood in Sherwood Forest.',
        evidence: 'Robin Hood lived in Sherwood Forest with Little John',
      },
    ],
  },
  answer_key: ['opt-missed'],
};

const submission: ReadingSubmissionRecord = {
  id: 'sub-1',
  student_id: 'stu-1',
  book_id: 'book-1',
  section_id: 'sec-1',
  answers: {
    [openAct.id]: {
      responses: {
        q1: 'Because he help poor villagers from Sheriff.',
      },
    },
    [getMultiSelectRemediationAnswerKey(msAct.id)]: {
      completed: false,
      items: {
        'opt-wrong': {
          item_id: 'opt-wrong',
          kind: 'wrong_extra',
          correction_text: 'Robin Hood fought against the Sheriff, not for him.',
          evidence_text:
            'Robin Hood lived in Sherwood Forest with Little John and helped poor villagers against the Sheriff.',
          passed: true,
        },
        'opt-missed': {
          item_id: 'opt-missed',
          kind: 'missed_correct',
          evidence_text: 'Robin Hood lived in Sherwood Forest with Little John',
          passed: true,
        },
      },
    },
  },
  auto_score: 0,
  auto_total: 1,
  status: 'submitted',
  grading_status: 'pending_review',
  time_spent_seconds: 180,
  teacher_feedback: null,
  teacher_item_notes: {},
  submitted_at: '2026-12-09T10:00:00Z',
  reviewed_at: null,
  updated_at: '2026-12-09T10:00:00Z',
};

// 1. Payload builder extracts BOTH open-ended + multi-select remediation items
const gradingPayload = buildReadingGradingAiPayload({
  bookTitle: 'Robin Hood',
  section,
  student,
  activities: [openAct, msAct],
  submission,
});

assert.equal(gradingPayload.items.length, 3);
assert.equal(gradingPayload.items[0].kind, 'open_ended');
assert.equal(gradingPayload.items[1].kind, 'remediation_false');
assert.equal(gradingPayload.items[2].kind, 'remediation_missed');
assert.ok(
  gradingPayload.passageExcerpt.includes('Sherwood Forest'),
  'Clean story excerpt must be sent for remediation verification'
);

// 2. Sanitizer clamps out-of-range scores, normalizes verdicts, and drops unknown activity IDs
const sanitizedDraft = sanitizeAiReadingGradingResponse(
  `\`\`\`json
  {
    "overall_feedback": "Gia Huy làm bài tốt và tìm bằng chứng rất chắc.",
    "activities": [
      {
        "activity_id": "act-open-1",
        "verdict": "PASSED",
        "score": 14,
        "max_score": 10,
        "activity_feedback": "Trả lời đúng trọng tâm câu hỏi.",
        "item_feedbacks": [
          {
            "item_key": "q1",
            "verdict": "passed",
            "comment": "Ý đúng, chú ý chia quá khứ đơn động từ helped nhé.",
            "suggested_rewrite": "Because he helped poor villagers against the Sheriff."
          }
        ]
      },
      {
        "activity_id": "act-ms-1",
        "verdict": "passed",
        "score": 10,
        "max_score": 10,
        "activity_feedback": "Sửa lỗi và tìm bằng chứng chính xác.",
        "item_feedbacks": [
          {
            "item_key": "opt-wrong",
            "verdict": "passed",
            "comment": "Sửa đúng sự thật.",
            "suggested_rewrite": ""
          },
          {
            "item_key": "opt-missed",
            "verdict": "needs_revision",
            "comment": "Nên trích trọn vế sau cho đủ nghĩa.",
            "suggested_rewrite": ""
          }
        ]
      },
      {
        "activity_id": "unknown-injected-id",
        "verdict": "passed",
        "score": 9,
        "max_score": 10,
        "activity_feedback": "Should be ignored",
        "item_feedbacks": []
      }
    ]
  }
  \`\`\``,
  new Set([openAct.id, msAct.id])
);

assert.equal(sanitizedDraft.activities.length, 2, 'Unknown activity_id must be filtered out');
assert.equal(sanitizedDraft.activities[0].score, 10, 'Score must be clamped to max_score');

// 3. Applying draft cleanly merges into grading state
const merged = applyAiReadingDraftToGradingState({
  aiDraft: sanitizedDraft,
  activities: [openAct, msAct],
  submission,
  prevFeedback: '',
  prevItemNotes: {},
  prevManualEvals: {},
});

assert.equal(merged.appliedActivityCount, 2);
assert.equal(merged.appliedItemCount, 3);
assert.equal(
  merged.nextFeedback,
  'Gia Huy làm bài tốt và tìm bằng chứng rất chắc.'
);
const qFb = getQuestionFeedback(merged.nextItemNotes, openAct.id, 'q1');
assert.equal(
  qFb?.corrected_sentence,
  'Because he helped poor villagers against the Sheriff.'
);
assert.ok(merged.openedCorrectionKeys.includes(`${openAct.id}__q1`));
assert.equal(merged.nextManualEvals[openAct.id]?.verdict, 'pass');
assert.equal(merged.nextManualEvals[msAct.id]?.verdict, 'partial');
assert.ok(getActivityGeneralNote(merged.nextItemNotes, msAct.id).includes('[opt-missed]'));

// 4. Demo Reading fallback produces valid non-empty evaluation
const demoReading = buildDemoAiReadingDraft(gradingPayload);
assert.equal(demoReading.activities.length, 2);
assert.ok(demoReading.overall_feedback.includes('Gia Huy'));

// 5. Twin Question AI payload + sanitizer + parseTwinQuestionsInput round-trip
const sampleErr: ErrorBankRecord = {
  id: 'eb-1',
  student_id: 'stu-1',
  question_id: 'q-orig',
  assignment_id: 'asg-1',
  part: 5,
  source_label: 'ETS 2022 T1 Q105',
  question_text: 'Mr. Tan requested the report _____ before Friday.',
  options: { A: 'submit', B: 'submitted', C: 'submission', D: 'submitting' },
  correct_option: 'B',
  selected_option: 'C',
  explanation: 'Cần quá khứ phân từ bị động (requested sth submitted).',
  primary_tag: 'p56_word_form',
  error_tags: ['p56_word_form'],
  wrong_count: 2,
  teacher_note: '',
  status: 'new',
  consecutive_correct_count: 0,
  visual_chunks: [],
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

const twinReq = buildTwinQuestionAiRequestPayload({
  part: 5,
  skillTag: 'p56_word_form',
  twinCount: 3,
  studentName: 'Gia Huy',
  sourceErrors: [sampleErr],
});
assert.equal(twinReq.twinCount, 3);
assert.equal(twinReq.sourceErrors.length, 1);

const demoTwin = buildDemoAiTwinQuestions(twinReq);
const sanitizedTwin = sanitizeAiTwinQuestionsResponse(demoTwin, {
  part: 5,
  skillTag: 'p56_word_form',
  twinCount: 3,
});
assert.equal(sanitizedTwin.questions.length, 3);

const pasteJson = formatAiTwinQuestionsAsPasteJson(sanitizedTwin.questions);
const parsedTwin = parseTwinQuestionsInput(pasteJson, {
  targetSkillTag: 'p56_word_form',
  defaultPart: 5,
  sourceErrors: [sampleErr],
});
assert.equal(parsedTwin.errors.length, 0);
assert.equal(parsedTwin.valid.length, 3);
assert.deepEqual(parsedTwin.valid[0].target_tags, ['p56_word_form']);

// 6. Phase 3 AI Extract Reading Activities: Base64 stripping, Sanitizer, & Demo Adapter
const rawMdWithImg = `# Chapter 1 Activities
![Illustration](data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAA==)
1. Robin lived in Sherwood Forest.
2. King Henry helped the poor.`;
const strippedForAi = stripBase64ImagesForAiPrompt(rawMdWithImg);
assert.equal(strippedForAi.includes('base64,'), false, 'Base64 payload must be stripped before calling AI');
assert.ok(strippedForAi.includes('1. Robin lived in Sherwood Forest.'));

const sanitizedExtract = sanitizeAiExtractReadingActivitiesResponse({
  summary_note: 'Tách thành công 5 dạng bài',
  activities: [
    {
      title: 'True/False',
      instruction: 'Are they true or false?',
      activity_type: 'true_false',
      grading_mode: 'auto',
      payload: { items: [{ id: '1', text: 'Robin helped poor people.' }] },
      answer_key: { '1': 'true' },
      item_explanations: { '1': 'He stole from the rich to give to the poor.' },
    },
    {
      title: 'Open Cloze',
      instruction: 'Complete with one word.',
      activity_type: 'fill_word_bank',
      grading_mode: 'auto',
      payload: {
        variant: 'cloze_passage',
        reusable: false,
        word_bank: [],
        passage: 'He {{1}} want to harm anyone.',
      },
      answer_key: { '1': "didn't | did not" },
    },
    {
      title: 'Matching',
      instruction: 'Match halves',
      activity_type: 'matching',
      grading_mode: 'auto',
      payload: {
        left: [{ id: '1', text: 'Robin' }],
        right: [{ id: 'a', text: 'lived in Sherwood' }],
      },
      answer_key: { '1': 'a' },
    },
    {
      title: 'Think',
      instruction: 'Think carefully.',
      activity_type: 'short_answer',
      grading_mode: 'manual',
      payload: { questions: [{ id: 'q1', prompt: 'Why did villagers love Robin?' }] },
      answer_key: null,
    },
    {
      title: 'Malformed should skip',
      activity_type: 'true_false',
      payload: { items: [] },
    },
  ],
});

assert.equal(sanitizedExtract.activities.length, 4, 'Malformed empty activity should be skipped');
assert.deepEqual(sanitizedExtract.activities[0].answer_key, { '1': true });
assert.equal(sanitizedExtract.activities[1].activity_type, 'fill_word_bank');
assert.deepEqual(sanitizedExtract.activities[1].answer_key, { '1': "didn't | did not" });
assert.equal(sanitizedExtract.activities[2].activity_type, 'matching');
assert.equal(sanitizedExtract.activities[3].grading_mode, 'manual');

const demoExtracted = buildDemoAiExtractReadingActivities({
  bookTitle: 'Robin Hood',
  sectionTitle: 'Chapter 1 Check',
  sectionCategory: 'chapter_check',
  sectionMarkdown: `Are the sentences true or false?\n1. Robin lived in London.\n2. Little John was tall.`,
});
assert.equal(demoExtracted.activities.length, 1);
assert.equal(demoExtracted.activities[0].activity_type, 'true_false');

// 7. Compact section ID aliasing & Markdown image stripping for classify_reading_structure (26 UUIDs round-trip)
const rawUuidSections = Array.from({ length: 26 }, (_, idx) => ({
  tempId: `11111111-2222-4333-8444-${String(idx + 1).padStart(12, '0')}`,
  title: `Section ${idx + 1}`,
  wordCount: 120,
  excerpt: `![Cover](https://cdn.example.com/very-long-url-${idx + 1}.webp) Actual reading prose for unit ${idx + 1}.`,
}));
const { compacted, aliasToOriginal, originalIds } = compactSectionIdsForAiRequest(rawUuidSections);
assert.equal(compacted.length, 26);
assert.equal(compacted[0].tempId, 'S1');
assert.equal(compacted[25].tempId, 'S26');
assert.equal(compacted[0].excerpt.includes('https://cdn.example.com'), false, 'Markdown image URLs stripped from excerpt');
assert.ok(compacted[0].excerpt.includes('Actual reading prose for unit 1.'));
assert.equal(
  stripMarkdownImagesForAiExcerpt('<img src="https://x.test/a.png" /> Hello world ![x](https://y.test/b.jpg)'),
  'Hello world'
);

const restoredItems = restoreCompactSectionIdsFromAiResponse(
  [
    { tempId: 's1', intent: 'metadata_skip', reason: 'Bìa sách' },
    { tempId: 'S26', intent: 'read_only_reference', reason: 'Glossary' },
    { tempId: 's26', intent: 'story_chapter', reason: 'Duplicate lowercase skipped' },
    { tempId: rawUuidSections[4].tempId, intent: 'story_chapter', reason: 'Direct UUID fallback works' },
    { tempId: 'S999', intent: 'metadata_skip', reason: 'Unknown alias ignored' },
  ],
  aliasToOriginal,
  originalIds
);
assert.equal(restoredItems.length, 3);
assert.equal(restoredItems[0].tempId, rawUuidSections[0].tempId);
assert.equal(restoredItems[1].tempId, rawUuidSections[25].tempId);
assert.equal(restoredItems[1].intent, 'read_only_reference');
assert.equal(restoredItems[2].tempId, rawUuidSections[4].tempId);

// 8. Reading Audio 10s AI matching contracts (compact S/A IDs, sanitizer, & N+1 demo fallback)
const audioCtx = compactAudioContextIdsForAiRequest(
  [
    {
      id: 'sec-uuid-1',
      title: 'Chapter 1',
      sortOrder: 1,
      isStoryChapter: true,
      excerpt: '![Img](https://cdn.example.com/pic.webp) Robin stood in Sherwood Forest.',
    },
    {
      id: 'sec-uuid-2',
      title: 'Chapter 2',
      sortOrder: 2,
      isStoryChapter: true,
      excerpt: 'Little John crossed the bridge.',
    },
  ],
  [
    {
      id: 'act-uuid-1',
      sectionId: 'sec-uuid-1',
      title: 'Listening Exercise',
      instruction: 'Listen and choose.',
    },
  ]
);
assert.equal(audioCtx.compactedSections[0].id, 'S1');
assert.equal(audioCtx.compactedActivities[0].id, 'A1');
assert.equal(audioCtx.compactedActivities[0].sectionId, 'S1');
assert.equal(audioCtx.compactedSections[0].excerpt.includes('https://cdn.example.com'), false);

const sanitizedAudioMatches = sanitizeAiMatchReadingAudioResponse({
  matches: [
    {
      trackIndex: 0,
      transcriptSnippet: 'Robin Hood. Retold for learners.',
      targetType: 'intro_skip',
      targetId: '',
      confidence: 0.92,
      reason: 'Giọng đọc giới thiệu tên sách & NXB',
    },
    {
      trackIndex: 1,
      transcriptSnippet: 'Chapter One. Robin stood in Sherwood.',
      targetType: 'section',
      targetId: 'S1',
      confidence: 0.98,
      reason: 'Đọc rõ Chapter One',
    },
    {
      trackIndex: 2,
      transcriptSnippet: 'Listen and choose.',
      targetType: 'activity',
      targetId: 'A1',
      confidence: 0.95,
      reason: 'Lời dẫn bài nghe Chapter 1',
    },
  ],
});
const restoredAudioMatches = restoreAudioContextIdsFromAiResponse(
  sanitizedAudioMatches.matches,
  audioCtx.sectionAliasToOriginal,
  audioCtx.activityAliasToOriginal,
  audioCtx.originalSectionIds,
  audioCtx.originalActivityIds
);
assert.equal(restoredAudioMatches[0].targetType, 'intro_skip');
assert.equal(restoredAudioMatches[1].targetId, 'sec-uuid-1');
assert.equal(restoredAudioMatches[2].targetId, 'act-uuid-1');

const demoAudioMatch = buildDemoAiMatchReadingAudio({
  bookTitle: 'Robin Hood',
  totalTrackCount: 3,
  storyChapterCount: 2,
  skipExtraIntroFile: true,
  sections: [
    { id: 'sec-uuid-1', title: 'Chapter 1', sortOrder: 1, isStoryChapter: true, excerpt: 'Story 1' },
    { id: 'sec-uuid-2', title: 'Chapter 2', sortOrder: 2, isStoryChapter: true, excerpt: 'Story 2' },
  ],
  activities: [],
  tracks: [
    { trackIndex: 0, name: 'track01.mp3', url: 'https://cdn.example.com/t1.mp3' },
    { trackIndex: 1, name: 'track02.mp3', url: 'https://cdn.example.com/t2.mp3' },
    { trackIndex: 2, name: 'track03.mp3', url: 'https://cdn.example.com/t3.mp3' },
  ],
});
assert.equal(demoAudioMatch.matches[0].targetType, 'intro_skip');
assert.equal(demoAudioMatch.matches[1].targetId, 'sec-uuid-1');
assert.equal(demoAudioMatch.matches[2].targetId, 'sec-uuid-2');

const demoAnchoredAiMatch = buildDemoAiMatchReadingAudio({
  bookTitle: 'Robin Hood',
  totalTrackCount: 2,
  storyChapterCount: 2,
  skipExtraIntroFile: true,
  sections: [
    {
      id: 'sec-uuid-1',
      title: 'Chapter 1',
      sortOrder: 1,
      isStoryChapter: true,
      excerpt: 'Story 1',
      alreadyMatchedAudioName: 'file_01.mp3',
    },
    {
      id: 'sec-uuid-2',
      title: 'Chapter 2',
      sortOrder: 2,
      isStoryChapter: true,
      excerpt: 'Story 2',
    },
  ],
  activities: [],
  tracks: [
    { trackIndex: 0, name: 'file_02.mp3', url: 'https://cdn.example.com/file_02.mp3' },
  ],
});
assert.equal(demoAnchoredAiMatch.matches[0].targetId, 'sec-uuid-2');

console.log('✓ aiCoachHelpers.test.ts: All reading grading, twin generation & AI extract assertions passed!');
