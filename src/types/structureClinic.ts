export type StructureClinicStatus = 'draft' | 'published' | 'archived';

export type StructureClinicTrack =
  | 'ielts'
  | 'toeic'
  | 'thptqg'
  | 'communication'
  | 'general';

export type ClinicSubmissionWorkflowStatus =
  | 'not_started'
  | 'submitted_pending'
  | 'needs_redo'
  | 'completed';

export interface ClinicFormulaToken {
  text: string;
  role: 'anchor' | 'subject' | 'verb' | 'beneficiary' | 'modifier' | 'punctuation';
}

export interface ClinicFormulaCard {
  id: string;
  label: string;
  formula_pattern: string;
  tokens?: ClinicFormulaToken[];
  usage_note_vi: string;
  good_example_en: string;
  good_example_vi: string;
}

export type ClinicXrayInkStyleSetting =
  | 'auto'
  | 'strike'
  | 'circle'
  | 'wavy'
  | 'box';

export interface ClinicXrayMark {
  text: string;
  style: 'strike' | 'circle' | 'wavy' | 'box' | 'underline';
  color?: string;
}

export interface ClinicXrayDiffPair {
  from: string;
  from_note?: string;
  to: string;
  to_note?: string;
  is_delete?: boolean;
}

export interface ClinicXrayMistake {
  id: string;
  wrong_sentence: string;
  why_wrong_vi: string;
  fixed_sentence: string;
  alternative_fixed_sentence?: string;
  highlight_trap: string;
  ink_style?: ClinicXrayInkStyleSetting;
  wrong_marks?: ClinicXrayMark[];
  fixed_marks?: ClinicXrayMark[];
  diff_pairs?: ClinicXrayDiffPair[];
}

export interface ClinicConceptCheckQuestion {
  id: string;
  question_vi: string;
  options: string[];
  correct_index: number;
  explanation_vi: string;
}

export interface ClinicConceptPoolQuestion {
  id: string;
  construct_id: string;
  construct_label_vi: string;
  prompt_vi: string;
  scenario_en?: string;
  options: string[];
  correct_index: number;
  option_feedback_vi: string[];
  theory_section_hint?: 'core_meaning' | 'formulas' | 'xray_mistakes';
}

export interface ConceptGateMistakeLogItem {
  question_id: string;
  construct_id: string;
  chosen_option_text: string;
  diagnostic_vi: string;
  timestamp: string;
}

export interface ConceptGateTelemetry {
  total_attempts: number;
  total_mistakes: number;
  failed_constructs: string[];
  mastered_constructs: string[];
  mistakes_log: ConceptGateMistakeLogItem[];
}

export interface ClinicTheoryGuide {
  core_meaning_vi: string;
  core_register_note_vi?: string;
  formulas: ClinicFormulaCard[];
  xray_mistakes: ClinicXrayMistake[];
  concept_check_questions: ClinicConceptCheckQuestion[];
  concept_check_pool?: ClinicConceptPoolQuestion[];
}

export interface ClinicInlineChoiceItem {
  id: string;
  prompt_before: string;
  prompt_after: string;
  options: string[];
  correct_option: string;
  explanation_vi: string;
}

export interface ClinicChunkOrderingItem {
  id: string;
  instruction_vi: string;
  chunks: string[];
  correct_sentence: string;
  explanation_vi: string;
}

export type ClinicErrorOptionKey = 'A' | 'B' | 'C' | 'D';

export interface ClinicErrorSentencePart {
  text: string;
  option?: ClinicErrorOptionKey;
}

export interface ClinicErrorFixItem {
  id: string;
  wrong_sentence: string;
  marked_sentence?: string;
  sentence_parts?: ClinicErrorSentencePart[];
  error_option?: ClinicErrorOptionKey;
  accepted_replacements?: string[];
  replacement_regex?: string;
  distractor_notes?: Partial<Record<ClinicErrorOptionKey, string>>;
  subtle_hint_vi?: string;
  trap_hint_vi: string;
  reference_answers: string[];
  explanation_vi: string;
}

export interface ClinicVocabScaffold {
  en: string;
  vi: string;
}

export interface ClinicProductionPrompt {
  id: string;
  topic_label: string;
  context_vi: string;
  required_hint_en?: string;
  must_include_any?: string[];
  vocab_scaffolds?: ClinicVocabScaffold[];
  sample_answer_en: string;
}

export interface ClinicPracticeSteps {
  inline_choices: ClinicInlineChoiceItem[];
  chunk_orderings: ClinicChunkOrderingItem[];
  error_fixes: ClinicErrorFixItem[];
  production_prompts: ClinicProductionPrompt[];
}

export interface ClinicForbiddenPattern {
  pattern: string;
  reason_vi: string;
}

export interface ClinicTrapRules {
  must_include_any: string[];
  forbidden_words_or_phrases: ClinicForbiddenPattern[];
  forbid_double_be_verb: boolean;
  forbid_passive_infinitive: boolean;
  min_words: number;
}

export interface StructureClinicRecord {
  id: string;
  teacher_id?: string;
  title: string;
  target_structure: string;
  track: StructureClinicTrack;
  cefr_or_band: string;
  status: StructureClinicStatus;
  theory_guide: ClinicTheoryGuide;
  practice_steps: ClinicPracticeSteps;
  trap_rules: ClinicTrapRules;
  target_class_ids: string[];
  assigned_student_ids: string[];
  teacher_personal_note?: string | null;
  student_personal_notes?: Record<string, string>;
  due_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StudentClinicSentenceEntry {
  prompt_id: string;
  prompt_label?: string;
  sentence: string;
  trap_warnings_triggered: number;
  self_fixed_traps: number;
  passed_local_validator: boolean;
  revealed_scaffold_hints?: string[];
}

export interface ClinicAntiCheatTelemetry {
  blocked_paste_count: number;
  tab_switch_count: number;
  typing_seconds: number;
}

export type ClinicSentenceReviewVerdict = 'great' | 'needs_polish' | 'wrong';

export interface ClinicSentenceCorrection {
  prompt_id: string;
  verdict: ClinicSentenceReviewVerdict;
  comment_vi: string;
  upgraded_sentence?: string;
}

export interface StructureClinicSubmissionRecord {
  id: string;
  clinic_id: string;
  student_id: string;
  workflow_status: ClinicSubmissionWorkflowStatus;
  concept_check_passed: boolean;
  guided_answers: Record<string, unknown>;
  guided_score_correct: number;
  guided_score_total: number;
  student_sentences: StudentClinicSentenceEntry[];
  anti_cheat_telemetry: ClinicAntiCheatTelemetry;
  teacher_feedback?: string | null;
  sentence_corrections?: ClinicSentenceCorrection[] | null;
  submitted_at?: string | null;
  graded_at?: string | null;
  updated_at: string;
}

export interface StudentStructureClinicItem extends StructureClinicRecord {
  submission: StructureClinicSubmissionRecord | null;
}

export interface StudentStructureClinicHubPayload {
  student: {
    id: string;
    name: string;
    is_demo_account?: boolean;
  };
  clinics: StudentStructureClinicItem[];
}

export interface UpsertStructureClinicInput {
  id?: string;
  title: string;
  target_structure: string;
  track: StructureClinicTrack;
  cefr_or_band: string;
  status: StructureClinicStatus;
  theory_guide: ClinicTheoryGuide;
  practice_steps: ClinicPracticeSteps;
  trap_rules: ClinicTrapRules;
  target_class_ids: string[];
  assigned_student_ids: string[];
  teacher_personal_note?: string | null;
  student_personal_notes?: Record<string, string>;
  due_at?: string | null;
}

export interface ClinicPrefillDraft {
  studentId?: string;
  studentName?: string;
  wrongExcerpt?: string;
  suggestedStructure?: string;
  teacherComment?: string;
  betterSuggestion?: string;
}
