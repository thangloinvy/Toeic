export type ReadingBookStatus = 'draft' | 'published';

export type ReadingSectionCategory =
  | 'pre_reading'
  | 'chapter_check'
  | 'vocabulary'
  | 'language'
  | 'discussion'
  | 'project';

export type MinerUSectionRole =
  | 'front_matter'
  | 'intro'
  | 'story'
  | 'activity'
  | 'dossier'
  | 'vocabulary'
  | 'grammar'
  | 'back_matter';

export const READING_CATEGORY_LABELS: Record<ReadingSectionCategory, string> = {
  pre_reading: 'Mở đầu / Trước khi đọc (Think Ahead)',
  chapter_check: 'Truyện đọc & Kiểm tra chương (Chapter)',
  vocabulary: 'Từ vựng / Glossary (Vocabulary)',
  language: 'Ngữ pháp & Cấu trúc (Language)',
  discussion: 'Sau khi đọc / Thảo luận (After Reading)',
  project: 'Dự án / Viết mở rộng (Project)',
};

export type ReadingActivityType =
  | 'multi_select'
  | 'multiple_choice'
  | 'true_false'
  | 'fill_word_bank'
  | 'ordering'
  | 'matching'
  | 'inline_choice'
  | 'text_highlight'
  | 'short_answer'
  | 'writing_project';

export const READING_ACTIVITY_TYPE_LABELS: Record<ReadingActivityType, string> = {
  multi_select: 'Tick chọn câu đúng (Multi-select)',
  multiple_choice: 'Trắc nghiệm (Multiple Choice A/B/C/D)',
  true_false: 'Đúng / Sai (True / False)',
  fill_word_bank: 'Điền từ từ hộp từ (Word Bank)',
  ordering: 'Sắp xếp thứ tự (Ordering)',
  matching: 'Nối cặp (Matching)',
  inline_choice: 'Chọn 1 trong 2 từ trong câu (Inline Choice)',
  text_highlight: 'Bấm gạch chân / Truy tìm từ (Word Search)',
  short_answer: 'Trả lời câu hỏi mở / Thảo luận',
  writing_project: 'Đọc mẫu & Viết dự án (Writing Project)',
};

export type ReadingGradingMode = 'auto' | 'manual' | 'teacher_review' | 'opinion_only';

export type ReadingSubmissionStatus = 'in_progress' | 'submitted' | 'reviewed';

export type ReadingSubmissionGradingStatus =
  | 'auto_graded'
  | 'pending_review'
  | 'teacher_graded';

export function isManualReadingGradingMode(
  mode: ReadingGradingMode | string | null | undefined
): boolean {
  return mode === 'manual' || mode === 'teacher_review';
}

export type StorySceneMode = 'static' | 'layered' | 'book3d' | 'hybrid';

export interface ResponsiveImageVariant {
  url: string;
  width: number;
}

export type StorySceneVariantSlot =
  | 'scene'
  | 'base'
  | 'midground'
  | 'clouds'
  | 'foreground'
  | 'light';

export type StorySceneLayerVariants = Partial<
  Record<StorySceneVariantSlot, ResponsiveImageVariant[]>
>;

export interface StorySceneLayers {
  /** Absent on legacy books. Automatic selection keeps their original artwork priority. */
  mode?: StorySceneMode;
  base_url?: string | null;
  midground_url?: string | null;
  clouds_url?: string | null;
  foreground_url?: string | null;
  light_url?: string | null;
  /** Optional responsive WebP variants per slot for multi-size device loading. */
  variants?: StorySceneLayerVariants;
}

export interface ReadingBookRecord {
  wave_only?: boolean;
  /** Non-null identifies a legacy single-class worksheet, not an extensive-reading book. */
  worksheet_class_id?: string | null;
  /** 'worksheet' lets master worksheets live in Kho bài gốc without forcing a single class upfront. */
  content_kind?: 'reading_book' | 'worksheet' | null;
  folder_id?: string | null;
  tags?: string[];
  id: string;
  title: string;
  author?: string | null;
  level: string | null;
  description: string | null;
  cover_url: string | null;
  story_scene_url?: string | null;
  story_scene_layers?: StorySceneLayers | null;
  audio_url?: string | null;
  status: ReadingBookStatus;
  show_answers_after_submit?: boolean;
  assigned_student_ids: string[];
  created_at: string;
}

export interface ReadingSectionRecord {
  id: string;
  book_id: string;
  category: ReadingSectionCategory;
  title: string;
  sort_order: number;
  is_unlocked: boolean;
  content_markdown?: string | null;
  word_count?: number | null;
  audio_url?: string | null;
  audio_start_sec?: number | null;
  audio_end_sec?: number | null;
}

// ----------------------------------------------------------------------------
// Activity Payloads for the 9 Activity Types
// ----------------------------------------------------------------------------

export interface MultiSelectItem {
  id: string;
  text: string;
  correction?: string;
  evidence?: string;
  keywords?: string[];
}

export interface MultiSelectPayload {
  max_select?: number;
  passage?: string;
  require_missed_evidence?: boolean;
  items: MultiSelectItem[];
}

export interface TrueFalseItem {
  id: string;
  text: string;
  /** Gom nhóm trực quan theo người nói (VD: "Speaker 1", "Speaker 2") */
  speaker?: string | null;
  /** Mốc bắt đầu bằng chứng (giây) để tự nhảy audio khi xem lại */
  evidenceStartSec?: number | null;
  /** Mốc kết thúc bằng chứng (giây) để tự dừng audio khi xem lại */
  evidenceEndSec?: number | null;
  /** Câu transcript bằng chứng tương ứng (hiện sau khi nghe bằng chứng lần thứ 2) */
  transcript?: string | null;
}

export interface TrueFalsePayload {
  items: TrueFalseItem[];
  /** True / False & Correction requires a rewrite for every False selection. */
  require_false_reason?: boolean;
}

export interface MultipleChoiceOption {
  image_url?: string;
  id: string;
  text: string;
}

export interface MultipleChoiceItem {
  id: string;
  prompt: string;
  options: MultipleChoiceOption[];
}

export interface MultipleChoicePayload {
  passage?: string;
  items: MultipleChoiceItem[];
}

export type FillWordBankVariant = 'sentence_list' | 'replace_underlined' | 'cloze_passage';

export interface FillWordBankPayload {
  columns?: [string, string];
  variant: FillWordBankVariant;
  reusable: boolean;
  word_bank: string[];
  example_text?: string;
  items?: Array<{ id: string; text: string }>;
  passage?: string; // Dùng {{1}}, {{2}}... cho cloze_passage
  blank_ids?: string[];
}

export interface OrderingPayload {
  top_label?: string;
  bottom_label?: string;
  items: Array<{ id: string; label?: string; text: string; image_url?: string; speaker?: string }>;
}

export interface MatchingPayload {
  left_items: Array<{ id: string; text: string }>;
  right_items: Array<{ id: string; text: string }>;
}

export interface InlineChoicePayload {
  items: Array<{
    id: string;
    // Chuỗi có chứa {{optA|optB}}
    template: string;
    options: [string, string];
  }>;
}

export interface ReadingWordSearchPlacedWord {
  word: string;
  normalized: string;
  hint?: string;
  cells: Array<{ r: number; c: number }>;
}

export interface ReadingWordSearchData {
  size: number;
  grid: string[][];
  words: ReadingWordSearchPlacedWord[];
}

export interface TextHighlightPayload {
  text: string;
  target_hint?: string;
  variant?: 'decode' | 'word_search';
  word_search?: ReadingWordSearchData;
}

export type ReadingWritingTemplate = 'combine' | 'dialogue' | 'speaker' | 'letter' | 'paragraph' | 'opinion';

export interface ShortAnswerPayload {
  writing_template?: ReadingWritingTemplate;
  /** Public connectors or character names, never a per-question key. */
  writing_options?: string;
  reading_box?: {
    title?: string;
    text: string;
  };
  dialogue_lines?: Array<{
    speaker: string;
    text: string;
  }>;
  choice_prompt?: {
    label: string;
    options: string[];
  };
  questions?: Array<{
    id: string;
    prompt: string;
    sample_answer?: string;
    placeholder?: string;
  }>;
  reference_note?: string;
  checklist_label?: string;
}

export interface WritingProjectPayload {
  model_profile?: {
    title: string;
    text: string;
  };
  prompt_hint?: string;
  placeholder?: string;
}

/** The activity's section_id is the single chapter after which it is submitted. */
export interface ReadingChapterScope {
  mode: 'single' | 'multiple' | 'book';
  chapter_ids: string[];
  allow_reread: boolean;
  require_read: boolean;
}

export interface ReadingActivityAudioAttachment {
  chapter_scope?: ReadingChapterScope;
  instruction_vi?: string;
  audio_url?: string | null;
  audio_label?: string | null;
  /** Giới hạn số lượt nghe trước khi nộp (null/undefined = không giới hạn) */
  audio_max_plays?: number | null;
  /** Câu ví dụ mẫu (Câu 0 / Example) hiển thị cho học sinh, không chấm điểm */
  example_text?: string | null;
}

export type ReadingActivityPayload = (
  | MultiSelectPayload
  | MultipleChoicePayload
  | TrueFalsePayload
  | FillWordBankPayload
  | OrderingPayload
  | MatchingPayload
  | InlineChoicePayload
  | TextHighlightPayload
  | ShortAnswerPayload
  | WritingProjectPayload
) &
  ReadingActivityAudioAttachment;

// Answer key schemas:
// - multi_select: string[] (item ids)
// - multiple_choice: Record<string, string> (question id -> option id e.g. 'a'|'b'|'c'|'d')
// - true_false: Record<string, boolean>
// - fill_word_bank: Record<string, string>
// - ordering: string[] (ordered item ids)
// - matching: Record<string, string> (left id -> right id)
// - inline_choice: Record<string, string> (item id -> chosen option)
// - text_highlight: string[] (0-based word token indices as strings, e.g. ["7", "14", "19", "38"])
export type ReadingAnswerKey =
  | string[]
  | Record<string, boolean>
  | Record<string, string>
  | null;

/** Structural hint for the reader. Never include correct IDs, words or their order. */
export type ReadingTemplateKeyKind =
  | 'one_to_one' | 'reusable' | 'permutation' | 'bank' | 'open_gap' | 'incompatible';

export interface ReadingPossibleAnswerItem {
  number?: string;
  text: string;
}

export interface ReadingPossibleAnswersRef {
  answers?: ReadingPossibleAnswerItem[];
  raw_text?: string;
  candidate_indices?: number[];
  note?: string;
}

export interface ReadingActivityRecord {
  id: string;
  section_id: string;
  sort_order: number;
  title?: string | null;
  instruction: string;
  activity_type: ReadingActivityType;
  grading_mode: ReadingGradingMode;
  payload: ReadingActivityPayload;
  answer_key: ReadingAnswerKey;
  has_answer_key?: boolean;
  /** Whole dialogue only, never individual speaker or position verdicts. */
  dialogue_solved?: boolean | null;
  template_key_kind?: ReadingTemplateKeyKind | null;
  item_explanations?: Record<string, string>;
  possible_answers?: ReadingPossibleAnswersRef | null;
  teacher_reference?: string | null;
  allow_student_reference?: boolean;
}

export interface OpinionSentenceFields {
  character?: string;
  comparison?: string;
  word?: string;
  ending?: string;
}

export interface ShortAnswerStudentResponse {
  choice?: string;
  responses?: Record<string, string>;
  /** Preserve speaker selection and blank turns alongside the plain text answer. */
  dialogue_drafts?: Record<string, { speaker: string; text: string }[]>;
  /** Preserve unfinished blanks and distinguish the two frames that allow "brave". */
  opinion_draft?: { rows: OpinionSentenceFields[]; previous?: string };
  checked?: boolean;
  redo_rewrites?: Record<string, string>;
}

export interface WritingProjectStudentResponse {
  fields?: string[];
  notes?: string[];
  text: string;
  redo_rewrite?: string;
}

export type MultiSelectRemediationKind = 'wrong_extra' | 'missed_correct';

export interface MultiSelectRemediationItemSubmission {
  item_id: string;
  kind: MultiSelectRemediationKind;
  correction_text?: string;
  evidence_text: string;
  passed: boolean;
  feedback?: string;
  checked_at?: string;
}

export interface MultiSelectRemediationState {
  items: Record<string, MultiSelectRemediationItemSubmission>;
  completed: boolean;
  completed_at?: string;
  updated_at?: string;
}

export const MULTI_SELECT_REMEDIATION_PREFIX = '__ms_remediation__';

export function getMultiSelectRemediationAnswerKey(activityId: string): string {
  return `${MULTI_SELECT_REMEDIATION_PREFIX}${activityId}`;
}

export const TRUE_FALSE_REASON_PREFIX = '__tf_reason__';

export function getTrueFalseReasonAnswerKey(activityId: string): string {
  return `${TRUE_FALSE_REASON_PREFIX}${activityId}`;
}

export type ReadingStudentActivityAnswer =
  | string[]
  | Record<string, boolean>
  | Record<string, string>
  | ShortAnswerStudentResponse
  | WritingProjectStudentResponse
  | MultiSelectRemediationState
  | undefined;

/** Immutable excerpt and exact location within the comparison chapter at grading time. */
export interface ReadingSourceCitation {
  section_id: string;
  block_index: number;
  start_offset: number;
  end_offset: number;
  quote: string;
  /** Original paragraph disambiguates repeated phrases and safely detects edits. */
  context: string;
}

export interface ReadingQuestionFeedbackEntry {
  source_citations?: ReadingSourceCitation[];
  comment?: string;
  corrected_sentence?: string;
  error_chips?: string[];
  redo_required?: boolean;
  original_snapshot?: string;
}

export interface ReadingWorkflowMeta {
  redo_required: boolean;
  requested_at?: string;
  resolved_at?: string;
}

export type ReadingTeacherItemNotesMap = Record<
  string,
  string | ReadingQuestionFeedbackEntry | ReadingWorkflowMeta | unknown
>;

export type ReadingManualVerdict = 'pass' | 'needs_revision' | 'partial';

export interface ReadingManualEvaluationEntry {
  verdict?: ReadingManualVerdict;
  score?: number | null;
  max_score?: number | null;
  comment?: string;
  graded_at?: string;
  item_verdicts?: Record<string, ReadingManualVerdict>;
}

export interface ReadingSubmissionRecord {
  id: string;
  student_id: string;
  book_id: string;
  section_id: string;
  answers: Record<string, ReadingStudentActivityAnswer>;
  auto_score: number;
  auto_total: number;
  status: ReadingSubmissionStatus;
  grading_status?: ReadingSubmissionGradingStatus;
  manual_evaluations?: Record<string, ReadingManualEvaluationEntry>;
  time_spent_seconds: number;
  reading_duration_seconds?: number | null;
  reading_wpm?: number | null;
  teacher_feedback: string | null;
  teacher_item_notes: ReadingTeacherItemNotesMap;
  submitted_at: string | null;
  reviewed_at: string | null;
  teacher_reviewed_at?: string | null;
  updated_at: string;
}

export interface StudentReadingBookSummary {
  due_at?: string | null;
  book: ReadingBookRecord;
  total_sections: number;
  completed_sections: number;
  reviewed_sections: number;
  in_progress_sections: number;
  redo_sections?: number;
  redo_section_titles?: string[];
  latest_teacher_note?: string | null;
  next_section_index?: number | null;
  next_section_title?: string | null;
  section_titles_by_id?: Record<string, string>;
  teacher_notes_by_submission_id?: Record<
    string,
    {
      section_id: string;
      section_title: string;
      teacher_feedback?: string | null;
      teacher_item_notes?: Record<string, unknown> | null;
    }
  >;
  section_progress: Array<{
    section_id: string;
    status: ReadingSubmissionStatus;
    grading_status?: ReadingSubmissionGradingStatus;
    auto_score: number;
    auto_total: number;
    time_spent_seconds: number;
    reading_duration_seconds?: number | null;
    reading_wpm?: number | null;
    submitted_at: string | null;
    reviewed_at: string | null;
  }>;
}

export interface StudentReadingBookDetailPayload {
  book: ReadingBookRecord;
  sections: ReadingSectionRecord[];
  activities: ReadingActivityRecord[];
  submissions: ReadingSubmissionRecord[];
}
