import type { ErrorTagCategory, ErrorTagId } from '../constants/errorTaxonomy';
export type { ErrorTagCategory, ErrorTagId };
import type {
  AssignmentModuleType,
  AssignmentTrack,
  ClassMemberRecord,
  ClassRecord,
  ClassroomProgressStatus,
  StudentClassSummary,
  StudentTrackId,
  TrackTargets,
} from './classTrack';
export * from './classTrack';
export * from './examFormats';
export * from './structureClinic';
export * from './journeyRails';
export * from './library';
import type {
  QuestionFormat,
  QuestionSkillSection,
  ScoreScaleType,
  SectionBreakdownItem,
} from './examFormats';

export type ToeicPart = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type AnswerOption = 'A' | 'B' | 'C' | 'D';

export function getChoicesForPart(part: ToeicPart): AnswerOption[] {
  return part === 2 ? ['A', 'B', 'C'] : ['A', 'B', 'C', 'D'];
}

export type ErrorTag = ErrorTagId | (string & {});
export type ErrorTagSource = 'auto' | 'teacher' | 'hybrid';
export type AssignmentType = 'micro_homework' | 'mini_test' | 'full_test' | 'weakness_drill';
export type ErrorStatus = 'new' | 'reviewing' | 'resolved' | 'mastered' | 'relapsed';

export type TagMasteryStatus =
  | 'weak'
  | 'resolved_only'
  | 'in_transfer'
  | 'mastered'
  | 'relapsed';

export interface StudentTagAttemptRecord {
  id: string;
  student_id: string;
  tag_id: ErrorTagId;
  question_id?: string | null;
  assignment_id?: string | null;
  submission_id?: string | null;
  is_correct: boolean;
  is_lucky_guess: boolean;
  time_spent_seconds: number;
  audio_replay_count: number;
  is_unseen: boolean;
  is_interleaved: boolean;
  cbt_passed: boolean;
  attempt_date: string;
  created_at: string;
}

export interface StudentTagMasteryRecord {
  id: string;
  student_id: string;
  tag_id: ErrorTagId;
  status: TagMasteryStatus;
  unseen_correct_count: number;
  unseen_wrong_count: number;
  unseen_distinct_days: number;
  interleaved_pass_count: number;
  recent_unseen_accuracy: number;
  mastered_at?: string | null;
  relapsed_at?: string | null;
  last_attempted_at?: string | null;
  updated_at?: string;
}

export interface TagAttemptSubmitItem {
  question_id: string;
  tag_ids: ErrorTagId[];
  is_correct: boolean;
  is_lucky_guess: boolean;
  time_spent_seconds: number;
  audio_replay_count: number;
  is_unseen: boolean;
  is_interleaved: boolean;
  cbt_passed: boolean;
}

export interface ErrorReviewAttemptResult {
  error_id: string;
  status: ErrorStatus;
  consecutive_correct_count: number;
  review_pass_count: number;
  unlock_review_at?: string | null;
  resolved_at?: string | null;
  last_review_verified_reason?: boolean;
  locked?: boolean;
}
export type SubmissionStatus = 'submitted' | 'reviewed' | 'needs_redo';
export type ChunkType = 'subject' | 'verb' | 'distractor' | 'evidence';

export interface VisualChunkSpan {
  id: string;
  target: 'question' | 'passage';
  start: number;
  end: number;
  type: ChunkType;
}

export interface StudentRecord {
  id: string;
  name: string;
  pin_code: string;
  current_listening: number;
  current_reading: number;
  target_score: number;
  baseline_listening?: number;
  baseline_reading?: number;
  buffer_target_score?: number | null;
  target_listening?: number;
  target_reading?: number;
  completed_sessions?: number;
  total_sessions?: number;
  vocab_goal_count?: number;
  active_tracks?: StudentTrackId[];
  track_targets?: TrackTargets;
  baseline_scores?: Partial<Record<StudentTrackId, number | null>>;
  current_scores?: Partial<Record<StudentTrackId, number | null>>;
  is_demo_account?: boolean;
  is_test_student?: boolean;
  isTestStudent?: boolean;
  created_at: string;
}

export type Student = StudentRecord;

export interface ResetTestStudentResult {
  student_id: string;
  total_deleted: number;
  deleted_submissions: number;
  deleted_submission_answers: number;
  deleted_error_bank: number;
  deleted_games: number;
  deleted_reading: number;
  deleted_vocab_cards: number;
}

export function isTestStudentAccount(
  student?: {
    isTestStudent?: boolean | null;
    is_test_student?: boolean | null;
    is_demo_account?: boolean | null;
  } | null
): boolean {
  if (!student) return false;
  const hasCamel = typeof student.isTestStudent === 'boolean';
  const hasSnake = typeof student.is_test_student === 'boolean';
  if (hasCamel && hasSnake) {
    return Boolean(student.isTestStudent || student.is_test_student);
  }
  if (hasCamel) return Boolean(student.isTestStudent);
  if (hasSnake) return Boolean(student.is_test_student);
  return Boolean(student.is_demo_account);
}

export function resolveNextTestStudentFlag(
  input: {
    isTestStudent?: boolean | null;
    is_test_student?: boolean | null;
    is_demo_account?: boolean | null;
  },
  previous?: {
    isTestStudent?: boolean | null;
    is_test_student?: boolean | null;
    is_demo_account?: boolean | null;
  } | null
): boolean {
  const prevFlag = isTestStudentAccount(previous);
  const hasCamel = typeof input.isTestStudent === 'boolean';
  const hasSnake = typeof input.is_test_student === 'boolean';
  if (hasCamel && hasSnake && input.isTestStudent !== input.is_test_student) {
    // One field was mutated after spreading a normalized record: pick the changed direction
    return !prevFlag;
  }
  return isTestStudentAccount(input);
}

export function normalizeStudentRecord<T extends StudentRecord>(raw: T): T {
  const flag = isTestStudentAccount(raw);
  return {
    ...raw,
    is_test_student: flag,
    isTestStudent: flag,
  };
}

export type StudentScoreCheckpointType =
  | 'baseline'
  | 'mini_test'
  | 'half_test'
  | 'full_test'
  | 'teacher_eval';

export interface StudentScoreCheckpointRecord {
  id: string;
  student_id: string;
  checkpoint_type: StudentScoreCheckpointType;
  session_number: number | null;
  title: string;
  listening_score: number;
  reading_score: number;
  total_score: number;
  lucky_guess_rate?: number | null;
  is_official_full_test: boolean;
  note?: string | null;
  recorded_at: string;
}

export interface StudentRoadmapConfigInput {
  baseline_listening?: number;
  baseline_reading?: number;
  current_listening?: number;
  current_reading?: number;
  target_score?: number;
  buffer_target_score?: number | null;
  target_listening?: number;
  target_reading?: number;
  completed_sessions?: number;
  total_sessions?: number;
  vocab_goal_count?: number;
}

export interface AddStudentScoreCheckpointInput {
  checkpoint_type: StudentScoreCheckpointType;
  session_number?: number | null;
  title: string;
  listening_score: number;
  reading_score: number;
  lucky_guess_rate?: number | null;
  is_official_full_test?: boolean;
  note?: string | null;
  recorded_at?: string;
  sync_current_score?: boolean;
  completed_sessions?: number;
}

export type MilestoneId = 'M0' | 'M1' | 'M2' | 'M3' | 'M4' | 'M5';

export interface ProgressPartMetric {
  part: ToeicPart;
  answered: number;
  raw_correct: number;
  real_correct_credits: number;
  lucky_guess_count: number;
  raw_accuracy: number;
  real_accuracy: number;
  avg_seconds: number | null;
}

export interface StudentProgressSummary {
  student_profile: {
    id: string;
    name: string;
    baseline_listening: number;
    baseline_reading: number;
    current_listening: number;
    current_reading: number;
    target_score: number;
    buffer_target_score: number;
    target_listening: number;
    target_reading: number;
    completed_sessions: number;
    total_sessions: number;
    vocab_goal_count: number;
  };
  checkpoints: StudentScoreCheckpointRecord[];
  cbt_metrics: {
    parts: Partial<Record<string, ProgressPartMetric>>;
    part5_avg_seconds: number | null;
    part5_question_count: number;
    part7_avg_seconds: number | null;
    total_answered_questions: number;
    total_submissions: number;
    global_lucky_guess_rate: number;
    recent_lucky_guess_rate: number;
    last_submission_at: string | null;
    submissions_last_14_days: number;
  };
  error_bank_summary: {
    total_errors: number;
    mastered_count: number;
    resolved_count?: number;
    relapsed_count?: number;
    active_count: number;
    verified_count: number;
    repeat_error_count: number;
    total_tracked_tags?: number;
    transfer_mastered_tags_count?: number;
    relapsed_tags_count?: number;
    tag_mastery_list?: StudentTagMasteryRecord[];
  };
  vocab_habit_summary: {
    approved_total: number;
    mastered_vocab_count: number;
    overdue_srs_count: number;
    gravity_recent_accuracy: number | null;
    gravity_games_count: number;
  };
  reading_habit_summary: {
    total_assigned_sections: number;
    completed_sections_count: number;
  };
}

export interface MilestoneDefinition {
  id: MilestoneId;
  shortName: string;
  title: string;
  thresholdPercent: number;
  suggestedSessionLabel: string;
  suggestedSessionNumber: number;
  scoreRangeLabel: string;
  targetScoreMin: number;
  targetScoreMax: number;
  targetListening: number;
  targetReading: number;
  breakthroughSummary: string;
  studentFriendlySummary: string;
}

export interface MilestoneGateCriterion {
  id: string;
  label: string;
  studentLabel: string;
  passed: boolean;
  currentText: string;
  targetText: string;
  actionTarget?: 'srs' | 'arcade' | 'insights' | 'reading' | 'error-bank' | 'vocab' | 'analytics';
}

export interface MilestoneRedFlag {
  id: 'flag_high_lucky_guess' | 'flag_slow_part5' | 'flag_habit_drift' | 'flag_relapsed_skills' | 'flag_ielts_skill_imbalance';
  severity: 'warning' | 'blocking';
  title: string;
  teacherMessage: string;
  studentMessage: string;
  actionLabel: string;
  actionTarget: 'error-bank' | 'vocab' | 'srs' | 'insights';
}

export interface ProgressPillarBreakdown {
  scorePillar: {
    score: number;
    max: 40;
    effectiveScore: number;
    baselineTotal: number;
    targetScore: number;
    bufferTargetScore: number;
    effectiveSourceLabel: string;
  };
  cbtSkillsPillar: {
    score: number;
    max: 25;
    part5SpeedScore: number;
    part5SpeedMax: 8;
    readingAccuracyScore: number;
    readingAccuracyMax: 7;
    listeningAccuracyScore: number;
    listeningAccuracyMax: 6;
    luckyGuessDisciplineScore: number;
    luckyGuessDisciplineMax: 4;
    part5AvgSeconds: number | null;
    part5RealAccuracy: number | null;
    part7RealAccuracy: number | null;
    listeningRealAccuracy: number | null;
    globalLuckyGuessRate: number;
  };
  errorBankPillar: {
    score: number;
    max: 20;
    resolvedSubScore: number;
    resolvedMax: 5;
    transferMasteredSubScore: number;
    transferMax: 15;
    resolvedCount: number;
    masteredCount: number;
    relapsedCount: number;
    totalErrors: number;
    denominator: number;
    transferMasteredTagsCount: number;
    totalTrackedTags: number;
    transferDenominator: number;
    relapsedTagsCount: number;
    rawMasteredRatio: string;
    rawTransferRatio: string;
  };
  habitsPillar: {
    score: number;
    max: 15;
    srsScore: number;
    srsMax: number;
    gravityScore: number;
    gravityMax: 5;
    readingScore: number;
    readingMax: number;
    masteredVocabCount: number;
    vocabGoalCount: number;
    overdueSrsCount: number;
    gravityRecentAccuracy: number | null;
    readingCompletedSections: number;
    readingTotalSections: number;
    readingMergedIntoSrs: boolean;
  };
}

export interface StudentActionStep {
  id: string;
  title: string;
  detail: string;
  ctaLabel: string;
  actionTarget: 'srs' | 'arcade' | 'insights' | 'reading';
}

export interface ProgressCalculationResult {
  summary: StudentProgressSummary;
  totalPercent: number;
  rawTotalPercent: number;
  pillars: ProgressPillarBreakdown;
  milestones: MilestoneDefinition[];
  currentMilestone: MilestoneDefinition;
  nextMilestone: MilestoneDefinition | null;
  gateChecklistsByMilestone: Record<MilestoneId, MilestoneGateCriterion[]>;
  nextGateChecklist: MilestoneGateCriterion[];
  redFlags: MilestoneRedFlag[];
  isMilestoneHeld: boolean;
  holdReason: string | null;
  antiPrematureCapActive: boolean;
  antiPrematureCapMessage: string | null;
  qualifyingConsecutiveFullTests: number;
}

export interface ScoreCheckpointRecord {
  id: string;
  student_id: string;
  label: string;
  listening: number;
  reading: number;
  recorded_at: string;
  note?: string;
}

export type AssignmentStatus = 'draft' | 'published' | 'archived';

export interface AssignmentFolderRecord {
  id: string;
  name: string;
  parent_id: string | null;
  color: string;
  sort_order: number;
  created_at: string;
}

export type ListeningMaskMode = 'off' | 'exam_standard' | 'stem_only';

export interface AssignmentRecord {
  wave_only?: boolean;
  allow_pause?: boolean;
  closes_at?: string | null;
  id: string;
  code: string;
  title: string;
  type: AssignmentType;
  status?: AssignmentStatus;
  folder_id?: string | null;
  tags?: string[];
  is_template?: boolean;
  source_template_id?: string | null;
  track?: AssignmentTrack;
  module_type?: AssignmentModuleType;
  target_class_ids?: string[];
  assigned_student_ids?: string[];
  due_at?: string | null;
  time_limit_minutes: number;
  show_result_immediately: boolean;
  max_audio_replays?: number | null;
  pre_read_seconds?: number | null;
  listening_mask_mode?: ListeningMaskMode;
  allow_student_toggle_mask?: boolean;
  audio_url?: string | null;
  student_id: string | null;
  created_at: string;
}

export type ChunkHighlightColor = 'subject' | 'verb' | 'distractor' | 'evidence';

export interface QuestionChunkHighlight {
  id: string;
  startOffset: number;
  endOffset: number;
  colorType: ChunkHighlightColor;
  targetField: 'question_text' | 'passage_text';
}

export interface ScriptHighlightSpan {
  quote: string;
  turnIndex?: number | 'Q' | 'A' | 'B' | 'C' | 'D';
  kind: 'trap' | 'answer' | 'pivot' | 'wrong_speaker';
  tooltip: string;
}

export type DiagnosticHypothesisLayer =
  | 'COMPREHENSION / PRAGMATICS'
  | 'COMPREHENSION / FORM'
  | 'LISTENING / PROCESSING'
  | 'PROCESS';

export interface ListeningDiagnosticHypothesis {
  rank: number;
  layer: DiagnosticHypothesisLayer;
  likelihood: 'highest' | 'high' | 'possible';
  title_vi: string;
  detail_vi: string;
}

export interface SuspiciousKeyConflict {
  currentKey: 'A' | 'B' | 'C' | 'D';
  suggestedOption: 'A' | 'B' | 'C' | 'D';
  promptText: string;
  currentKeyText: string;
  suggestedOptionText: string;
  studentPickedSuggested: boolean;
  reason_vi: string;
}

export interface SavedAnswerLoopRange {
  startSec: number;
  endSec: number;
  updatedAt: string;
  source?: 'manual' | 'drag' | 'nudge';
}

export interface ListeningDiagnosticEvidence {
  engine_version?: number;
  script_mode: 'full' | 'partial' | 'fallback_explanation';
  selected_option: string | null;
  correct_option: string | null;
  stem_speech_act?: string | null;
  selected_speech_act?: string | null;
  is_double_trap?: boolean;
  double_trap_label_vi?: string | null;
  hypotheses?: ListeningDiagnosticHypothesis[];
  remediation_tip_vi?: string | null;
  matched_trap_pairs?: Array<{ from: string; to: string; type: 'repeat' | 'phonetic' }>;
  target_speaker?: 'man' | 'woman' | null;
  selected_found_in_speaker?: 'man' | 'woman' | null;
  answer_position_bucket?: 'start_25' | 'middle_50' | 'end_25' | null;
  pivot_word?: string | null;
  script_highlights: ScriptHighlightSpan[];
  taught_in_class?: boolean;
  taught_at?: string | null;
  answer_loop_range?: SavedAnswerLoopRange | null;
  suspicious_key_conflict?: SuspiciousKeyConflict | null;
}

export interface QuestionRecord {
  id: string;
  assignment_id: string;
  order_index: number;
  part: ToeicPart;
  group_id?: string | null;
  source_label: string;
  passage_text?: string | null;
  audio_script?: string | null;
  audioScript?: string | null;
  audio_url?: string | null;
  question_text: string;
  options: Record<AnswerOption | (string & {}), string>;
  correct_option: AnswerOption | (string & {});
  explanation: string;
  evidence_sentence?: string | null;
  chunk_highlights?: QuestionChunkHighlight[];
  question_format?: QuestionFormat;
  accepted_answers?: string[];
  word_limit_rule?: string | null;
  shared_options_pool?: Array<{ key: string; text: string }> | null;
  skill_section?: QuestionSkillSection | null;
  target_tags?: ErrorTagId[];
}

export type StudentQuestionPayload = Omit<
  QuestionRecord,
  'correct_option' | 'accepted_answers' | 'explanation' | 'evidence_sentence' | 'audio_script'
> & {
  // Các trường đáp án/giải thích chỉ xuất hiện ở Local Demo Sandbox hoặc sau khi nộp bài
  correct_option?: AnswerOption | (string & {});
  accepted_answers?: string[];
  explanation?: string;
  evidence_sentence?: string | null;
  audio_script?: string | null;
};

export interface TimeLogByPartSeconds {
  part1?: number;
  part2?: number;
  part3?: number;
  part4?: number;
  part5?: number;
  part6?: number;
  part7_single?: number;
  part7_double?: number;
  part7_triple?: number;
}

export interface SubmissionRecord {
  distribution_id?: string | null;
  id: string;
  assignment_id: string;
  student_id: string;
  started_at: string;
  submitted_at: string;
  total_seconds: number;
  score_correct: number;
  score_total: number;
  tab_switch_count: number;
  time_log_by_part: TimeLogByPartSeconds;
  status: SubmissionStatus;
  redo_note?: string | null;
  teacher_feedback?: string | null;
  teacher_reviewed_at?: string | null;
  scaled_score?: number | null;
  score_scale_type?: ScoreScaleType;
  section_breakdown?: Record<string, SectionBreakdownItem>;
  client_attempt_id?: string | null;
}

export interface SubmissionAnswerRecord {
  id: string;
  submission_id: string;
  question_id: string;
  selected_option: AnswerOption | (string & {}) | null;
  initial_option?: AnswerOption | (string & {}) | null;
  text_answer?: string | null;
  multi_selected_options?: string[] | null;
  is_correct: boolean;
  is_lucky_guess: boolean;
  time_spent_seconds: number;
  answer_change_count: number;
  audio_replay_count: number;
}

export interface ErrorBankRecord {
  id: string;
  student_id: string;
  question_id?: string | null;
  assignment_id?: string | null;
  track?: AssignmentTrack | null;
  source_label: string;
  part: ToeicPart;
  question_text: string;
  passage_text?: string | null;
  audio_script?: string | null;
  audio_url?: string | null;
  group_id?: string | null;
  options: Record<AnswerOption | (string & {}), string>;
  correct_option: AnswerOption | (string & {});
  selected_option?: AnswerOption | (string & {}) | null;
  explanation: string;
  evidence_sentence?: string | null;
  error_tags: ErrorTag[];
  primary_tag?: ErrorTag | null;
  auto_tags?: ErrorTag[];
  tag_source?: ErrorTagSource;
  tag_verified?: boolean;
  auto_confidence?: number;
  auto_tag_reason?: string | null;
  diagnostic_evidence?: ListeningDiagnosticEvidence | null;
  sub_skill?: string | null;
  last_selected_option?: AnswerOption | (string & {}) | null;
  last_time_spent_seconds?: number;
  last_is_lucky_guess?: boolean;
  wrong_count?: number;
  self_practice_correct_count?: number;
  verified_at?: string | null;
  updated_at?: string;
  teacher_note: string;
  status: ErrorStatus;
  consecutive_correct_count: number;
  mastery_threshold?: number;
  mastered_at?: string | null;
  unlock_review_at?: string | null;
  resolved_at?: string | null;
  review_pass_count?: number;
  last_review_verified_reason?: boolean;
  visual_chunks: VisualChunkSpan[];
  created_at: string;
}

export interface AutoTagAnalysisSubmitItem {
  question_id: string;
  error_tags: ErrorTagId[];
  primary_tag: ErrorTagId | null;
  sub_skill: string;
  auto_confidence: number;
  auto_tag_reason: string;
  diagnostic_evidence?: ListeningDiagnosticEvidence | null;
}

export interface StudentWeaknessPartStat {
  part: ToeicPart;
  total_answered: number;
  correct_count: number;
  lucky_guess_count: number;
  lucky_guess_correct_count?: number;
  avg_time_seconds: number;
  total_time_seconds: number;
}

export interface StudentWeaknessPendingAssignment {
  id: string;
  code: string;
  title: string;
  type: AssignmentType;
  time_limit_minutes: number;
  parts: ToeicPart[];
  question_count: number;
}

export interface StudentWeaknessProfilePayload {
  student: {
    id: string;
    name: string;
  };
  error_items: ErrorBankRecord[];
  part_stats: StudentWeaknessPartStat[];
  recent_time_logs: TimeLogByPartSeconds[];
  vocab_summary: {
    due_count: number;
    approved_total: number;
    top_missed_words: string[];
  };
  pending_assignments: StudentWeaknessPendingAssignment[];
}

export interface DrillPresetConfig {
  title: string;
  timeLimitMinutes: number;
  errorBankIds: string[];
  studentId?: string | null;
  assignedStudentIds?: string[];
  lockToAssignedStudents?: boolean;
  track?: AssignmentTrack | null;
  primaryTag?: ErrorTagId;
  preReadSeconds?: number | null;
}

export type VocabMediaType = 'image' | 'gif' | 'video';
export type VocabCardStatus = 'pending' | 'approved' | 'rejected';
export type VocabRequestedBy = 'teacher' | 'student';

export interface VocabLibraryRecord {
  id: string;
  word: string;
  word_normalized?: string;
  part_of_speech?: string | null;
  toeic_meaning: string;
  common_trap_meaning?: string | null;
  example_sentence?: string | null;
  media_url?: string | null;
  media_type?: VocabMediaType | null;
  is_shared?: boolean;
  created_by_student_id?: string | null;
  contributor_name?: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface VocabCardRecord {
  id: string;
  student_id: string;
  library_id?: string | null;
  word: string;
  part_of_speech?: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
  media_url?: string | null;
  media_type?: VocabMediaType | null;
  source_label: string;
  cohort: 'recent' | 'older';
  status?: VocabCardStatus;
  requested_by?: VocabRequestedBy;
  is_shared?: boolean;
  created_by_student_id?: string | null;
  contributor_name?: string | null;
  student_note?: string | null;
  next_review_at: string;
  mastery_level: number;
  stability_days?: number | null;
  difficulty_score?: number | null;
  lapse_count?: number | null;
  en_to_vi_correct?: number;
  en_to_vi_wrong?: number;
  vi_to_en_correct?: number;
  vi_to_en_wrong?: number;
  last_review_direction?: 'en_to_vi' | 'vi_to_en' | null;
  last_reviewed_at?: string | null;
  created_at: string;
}

export interface VocabCardDirectionalTelemetryInput {
  direction?: 'en_to_vi' | 'vi_to_en' | 'vi_media_to_en';
  isCorrect?: boolean;
  gradeChoice?: 'forgot' | 'hard' | 'good' | 'easy';
}

export interface TeacherPedagogySettings {
  teacher_id?: string;
  mastery_streak_threshold: 1 | 2 | 3 | 4 | 5;
  updated_at?: string;
}

export interface ErrorInterventionCloudRecord {
  id: string;
  teacher_id: string;
  student_id: string;
  error_bank_id?: string | null;
  question_id?: string | null;
  intervention_type:
    | 'targeted_redo'
    | 'listening_redo'
    | 'reading_redo'
    | 'booster_drill'
    | 'structure_clinic'
    | 'vocab_srs'
    | 'live_teaching_note';
  title: string;
  code?: string | null;
  note?: string | null;
  created_at: string;
}

export interface StudentVocabRequestResult {
  outcome:
    | 'created_pending'
    | 'already_approved'
    | 'already_pending'
    | 'added_shared'
    | 'already_shared';
  matched_library: boolean;
  message: string;
  card: VocabCardRecord;
}

export interface StudentBulkAddVocabItem {
  word: string;
  partOfSpeech?: string;
  toeicMeaning: string;
  commonTrapMeaning?: string;
  exampleSentence?: string;
  mediaUrl?: string | null;
  mediaType?: VocabMediaType | null;
  sourceLabel?: string;
}

export interface StudentBulkAddVocabResult {
  added: number;
  alreadyShared: number;
  skipped: number;
  failed: number;
  failedWords: string[];
  cards: VocabCardRecord[];
}

export type VocabBulkImportMode = 'skip' | 'overwrite';

export interface VocabBulkImportItem {
  word: string;
  part_of_speech?: string;
  common_trap_meaning: string;
  toeic_meaning: string;
  example_sentence: string;
  media_url?: string | null;
  media_type?: VocabMediaType | null;
  source_label?: string;
  cohort?: 'recent' | 'older';
}

export interface StudentVocabDeckPayload {
  student: {
    id: string;
    name: string;
    teacher_id?: string | null;
    vocab_study_direction?: 'en_to_vi' | 'vi_media_to_en' | 'mixed';
  };
  session_token?: string | null;
  session_expires_at?: string | null;
  cards: VocabCardRecord[];
  pending_cards?: VocabCardRecord[];
}

export interface VocabBulkImportResult {
  added: number;
  updated: number;
  skipped: number;
  cards: VocabCardRecord[];
}

export type VocabGameType = 'word_search' | 'match' | 'gravity' | 'audition' | 'word_scramble';

export type AuditionMasteryBucket = 'mastered' | 'weak' | 'urgent';

export type AuditionChunkStatKind = 'prefix' | 'root' | 'suffix' | 'syllable' | 'word';

export interface AuditionChunkErrorStat {
  kind: AuditionChunkStatKind;
  attempts: number;
  errors: number;
}

export interface AuditionSessionSummary {
  track_id?: string;
  track_title?: string;
  bpm?: number;
  pace_mode?: string;
  prompt_mode?: string;
  battle_mode?: string;
  song_duration_sec?: number;
  played_duration_sec?: number;
  max_combo?: number;
  max_perfect_chain?: number;
  total_turns?: number;
  grade_counts?: {
    PERFECT: number;
    GREAT: number;
    COOL: number;
    BAD: number;
    MISS: number;
  };
  rival_name?: string | null;
  rival_score?: number | null;
  chunk_stats?: AuditionChunkErrorStat[];
  mastered_count?: number;
  weak_count?: number;
  urgent_count?: number;
}

export interface AuditionWordAttemptPayload {
  word: string;
  meaning?: string;
  attempts_count: number;
  perfect_count: number;
  great_count: number;
  cool_count: number;
  bad_count: number;
  miss_count: number;
  wrong_key_count: number;
  wrong_keys: string[];
  avg_timing_offset_ms: number | null;
  chunk_kinds: AuditionChunkStatKind[];
  chunk_errors: Partial<Record<AuditionChunkStatKind, { attempts: number; errors: number }>>;
  mastery_bucket: AuditionMasteryBucket;
}

export interface AuditionWordAttemptRecord extends AuditionWordAttemptPayload {
  id: string;
  teacher_id?: string;
  student_id: string;
  session_id: string;
  word_key: string;
  created_at: string;
}

export interface AuditionWordHistoryStat {
  word_key: string;
  word: string;
  total_attempts: number;
  clean_hits: number;
  miss_count: number;
  bad_count: number;
  wrong_key_count: number;
  wrong_keys?: string[];
  avg_timing_offset_ms: number | null;
  last_bucket: AuditionMasteryBucket;
  last_played_at: string;
  student_id?: string;
  student_name?: string;
}

export interface VocabGameSessionRecord {
  id: string;
  student_id: string;
  student_name?: string;
  game_type: VocabGameType;
  score: number;
  duration_seconds: number;
  accuracy: number | null;
  missed_words: string[];
  is_completed?: boolean;
  audition_summary?: AuditionSessionSummary | null;
  played_at: string;
}

export interface StudentAuditionHistoryPayload {
  sessions: VocabGameSessionRecord[];
  word_stats: AuditionWordHistoryStat[];
}

export interface TeacherAuditionAnalyticsPayload {
  sessions: VocabGameSessionRecord[];
  weak_words: AuditionWordHistoryStat[];
  chunk_stats: AuditionChunkErrorStat[];
}

export interface AuditionSongRecord {
  id: string;
  teacher_id?: string;
  title: string;
  artist: string;
  vibe: string;
  audio_url: string;
  storage_path?: string | null;
  bpm: number;
  /** Giây (ms) từ đầu file tới beat 1 thực sự của bài; 0 nếu nhạc vào nhịp ngay. */
  first_beat_offset_ms?: number;
  /** Điểm bắt đầu khi học sinh nghe thử bài (giây), thường là điệp khúc. */
  preview_start_sec?: number;
  /** Điểm kết thúc tùy chọn (giây) cho bài dài; null = chơi hết file nhạc. */
  play_end_sec?: number | null;
  accent_hex: string;
  secondary_hex: string;
  target_student_ids?: string[];
  is_active?: boolean;
  created_at: string;
}

export type AuditionAvatarTier = 'basic' | 'shop_premium';

export type AuditionDanceSlot =
  | 'idle'
  | 'groove'
  | 'great'
  | 'perfect'
  | 'fever'
  | 'miss';

export interface AuditionAvatarAssetRecord {
  id: string;
  teacher_id?: string;
  name: string;
  subtitle: string;
  model_url: string | null;
  storage_path?: string | null;
  theme_color: string;
  tier: AuditionAvatarTier;
  price_coins: number;
  unlocked_student_ids?: string[];
  is_unlocked?: boolean;
  is_active?: boolean;
  created_at: string;
}

export interface AuditionDanceClipRecord {
  id: string;
  teacher_id?: string;
  title: string;
  slot: AuditionDanceSlot;
  clip_url: string;
  storage_path?: string | null;
  is_active?: boolean;
  created_at: string;
}

export interface StudentAuditionAssetsPayload {
  avatars: AuditionAvatarAssetRecord[];
  dance_clips: AuditionDanceClipRecord[];
}

export interface StudentHubAssignmentItem {
  id: string;
  code: string;
  title: string;
  type: AssignmentType;
  status: AssignmentStatus;
  track?: AssignmentTrack;
  module_type?: AssignmentModuleType;
  due_at?: string | null;
  time_limit_minutes: number;
  show_result_immediately: boolean;
  question_count: number;
  created_at: string;
  progress_status?: ClassroomProgressStatus;
  redo_note?: string | null;
  latest_submission: {
    id: string;
    score_correct: number;
    score_total: number;
    total_seconds: number;
    submitted_at: string;
    status: SubmissionStatus;
    redo_note?: string | null;
  } | null;
}

export interface StudentHubPayload {
  student: {
    id: string;
    name: string;
    teacher_id?: string | null;
    current_listening: number;
    current_reading: number;
    target_score: number;
    active_tracks?: StudentTrackId[];
    track_targets?: TrackTargets;
    baseline_scores?: Partial<Record<StudentTrackId, number | null>>;
    current_scores?: Partial<Record<StudentTrackId, number | null>>;
    vocab_study_direction?: 'en_to_vi' | 'vi_media_to_en' | 'mixed';
    is_demo_account?: boolean;
    is_test_student?: boolean;
    isTestStudent?: boolean;
  };
  pedagogy_settings?: {
    mastery_streak_threshold?: number;
  };
  session_token?: string | null;
  session_expires_at?: string | null;
  classes?: StudentClassSummary[];
  assignments: StudentHubAssignmentItem[];
  vocab_cards: VocabCardRecord[];
  pending_vocab_cards?: VocabCardRecord[];
  recent_game_sessions: VocabGameSessionRecord[];
}

export interface TeacherProfile {
  id: string;
  email: string;
  name: string;
  mode: 'demo' | 'supabase';
}

export interface StudentPublicExamInfo {
  id: string;
  code: string;
  title: string;
  type: AssignmentType;
  status?: AssignmentStatus;
  time_limit_minutes: number;
  show_result_immediately: boolean;
  student_name: string | null;
  question_count: number;
}

export interface ResetAssignmentResult {
  deleted_submissions: number;
  deleted_error_bank: number;
  cleared_browser_draft: boolean;
}

export interface StudentExamStartPayload {
  previous_result?: StudentSubmissionResult | null;
  attempt_block?: string | null;
  assignment: Omit<AssignmentRecord, 'student_id' | 'created_at'>;
  student: {
    id: string;
    name: string;
    teacher_id?: string | null;
    is_test_student?: boolean;
    isTestStudent?: boolean;
  };
  session_token?: string | null;
  session_expires_at?: string | null;
  questions: StudentQuestionPayload[];
}

export interface StudentAnswerSubmitItem {
  question_id: string;
  selected_option: AnswerOption | (string & {}) | null;
  initial_option: AnswerOption | (string & {}) | null;
  text_answer?: string | null;
  multi_selected_options?: string[] | null;
  is_lucky_guess: boolean;
  time_spent_seconds: number;
  answer_change_count: number;
  audio_replay_count: number;
}

export interface StudentSubmissionResult {
  submission_id: string;
  assignment_title: string;
  student_name: string;
  score_correct: number;
  score_total: number;
  scaled_score?: number | null;
  score_scale_type?: ScoreScaleType;
  is_estimated_band?: boolean;
  section_breakdown?: Record<string, SectionBreakdownItem>;
  total_seconds: number;
  show_result_immediately: boolean;
  idempotent_replay?: boolean;
  review_items: Array<{
    question_id: string;
    order_index: number;
    part: ToeicPart;
    group_id?: string | null;
    source_label: string;
    audio_url?: string | null;
    audio_script?: string | null;
    passage_text?: string | null;
    question_text: string;
    options: Record<AnswerOption | (string & {}), string>;
    selected_option: AnswerOption | (string & {}) | null;
    text_answer?: string | null;
    multi_selected_options?: string[] | null;
    correct_option: AnswerOption | (string & {});
    accepted_answers?: string[];
    question_format?: QuestionFormat;
    word_limit_rule?: string | null;
    shared_options_pool?: Array<{ key: string; text: string }> | null;
    is_correct: boolean;
    is_lucky_guess: boolean;
    explanation: string;
    evidence_sentence?: string | null;
    primary_tag?: ErrorTag | null;
    auto_tag_reason?: string | null;
    diagnostic_evidence?: ListeningDiagnosticEvidence | null;
  }>;
}

import type {
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
} from './reading';

export * from './reading';
export * from './speedReading';
export * from './writing';
export * from './speaking';

export interface WorkspaceSnapshot {
  progressIncomplete?: boolean;
  paraphraseMappings?: import('../utils/paraphraseAlignmentEngine').ParaphraseMapping[];
  students: StudentRecord[];
  checkpoints: ScoreCheckpointRecord[];
  studentScoreCheckpoints?: StudentScoreCheckpointRecord[];
  folders: AssignmentFolderRecord[];
  assignments: AssignmentRecord[];
  contentDistributions?: import('./library').ContentDistributionRecord[];
  questions: QuestionRecord[];
  submissions: SubmissionRecord[];
  submissionAnswers: SubmissionAnswerRecord[];
  errorBank: ErrorBankRecord[];
  studentTagAttempts?: StudentTagAttemptRecord[];
  studentTagMastery?: StudentTagMasteryRecord[];
  vocabCards: VocabCardRecord[];
  vocabLibrary?: VocabLibraryRecord[];
  vocabGameSessions?: VocabGameSessionRecord[];
  auditionWordAttempts?: AuditionWordAttemptRecord[];
  auditionSongs?: AuditionSongRecord[];
  auditionAvatars?: AuditionAvatarAssetRecord[];
  auditionDanceClips?: AuditionDanceClipRecord[];
  auditionShopWallets?: Record<string, {
    coinsBalance: number;
    lifetimeCoinsEarned: number;
    ownedItemIds: string[];
    equippedAvatarId: string | null;
    equippedAccessories: Partial<Record<'head' | 'back' | 'hand' | 'aura', string | null>>;
    dailyCapDate?: string;
    dailySrsEarned?: number;
    dailyGameEarned?: number;
    dailySrsCardIds?: string[];
    studyStreakDays?: number;
    lastStreakDate?: string;
  }>;
  readingBooks?: ReadingBookRecord[];
  readingSections?: ReadingSectionRecord[];
  readingActivities?: ReadingActivityRecord[];
  readingSubmissions?: ReadingSubmissionRecord[];
  readingRevisions?: ReadingSubmissionRecord[];
  classes?: ClassRecord[];
  classMembers?: ClassMemberRecord[];
}

export type TeacherTab =
  | 'paraphrase'
  | 'classes'
  | 'submissions'
  | 'assignments'
  | 'error-bank'
  | 'analytics'
  | 'vocab'
  | 'reading'
  | 'speed-reading'
  | 'writing'
  | 'speaking';

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentType, string> = {
  micro_homework: 'Micro-Homework 15p',
  mini_test: 'Mini Test',
  full_test: 'Full Test',
  weakness_drill: 'Weakness Drill',
};

export const PART_TIME_TARGETS = [
  { key: 'part5' as const, label: 'Part 5', targetMinutes: 14, fullLabel: 'Part 5 (≤ 14 phút)' },
  { key: 'part6' as const, label: 'Part 6', targetMinutes: 8, fullLabel: 'Part 6 (≤ 8 phút)' },
  {
    key: 'part7_single' as const,
    label: 'P7 Single',
    targetMinutes: 30,
    fullLabel: 'Part 7 Single (≤ 30 phút)',
  },
  {
    key: 'part7_double' as const,
    label: 'P7 Double',
    targetMinutes: 12,
    fullLabel: 'Part 7 Double (≤ 12 phút)',
  },
  {
    key: 'part7_triple' as const,
    label: 'P7 Triple',
    targetMinutes: 11,
    fullLabel: 'Part 7 Triple (11 phút cuối)',
  },
] as const;

export * from './issueReport';
export * from './listeningRedo';
export * from './errorRedo';
export * from './feedbackReceipt';
