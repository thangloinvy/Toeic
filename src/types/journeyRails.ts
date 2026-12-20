import type {
  AssignmentRecord,
  ErrorBankRecord,
  SpeakingSubmissionRecord,
  SpeedReadingAttemptRecord,
  StudentTrackId,
  SubmissionRecord,
  WritingSubmissionRecord,
} from './index';

export type JourneyActionType =
  | 'exam'
  | 'error_redo'
  | 'reading'
  | 'writing'
  | 'speaking'
  | 'speed_reading'
  | 'srs'
  | 'assignments'
  | 'insights';

export type JourneyGateNumber = 1 | 2 | 3 | 4 | 5;

export type JourneyGateCheckState =
  | 'none'
  | 'ready_check_1'
  | 'check_1_passed'
  | 'consistency_due'
  | 'check_2_failed'
  | 'mastered';

export type JourneyInterventionRuleId =
  | 'error_spike'
  | 'gate_ready'
  | 'consistency_due'
  | 'stall_stuck'
  | 'stall_inactive'
  | 'speed_vs_accuracy'
  | 'skill_imbalance'
  | 'ws_ready_check';

export interface StudentJourneyRailRecord {
  id: string;
  student_id: string;
  track: StudentTrackId;
  rail_key: string;
  current_gate: JourneyGateNumber;
  micro_goals: [boolean, boolean, boolean];
  gate_check_1_passed_at?: string | null;
  gate_check_2_passed_at?: string | null;
  gate_check_2_failed_at?: string | null;
  pinned_weekly_goal?: string | null;
  pinned_action_type?: JourneyActionType | null;
  pinned_action_id?: string | null;
  pinned_action_label?: string | null;
  pinned_updated_at?: string | null;
  dismissed_rules: Record<string, string>;
  teacher_note?: string | null;
  updated_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface JourneyRailGateSpec {
  gate: JourneyGateNumber;
  stopLabel: string;
  shortTitle: string;
  microGoalLabels: [string, string, string];
}

export interface JourneyRailDefinition {
  railKey: string;
  label: string;
  shortLabel: string;
  gates: [
    JourneyRailGateSpec,
    JourneyRailGateSpec,
    JourneyRailGateSpec,
    JourneyRailGateSpec,
    JourneyRailGateSpec,
  ];
}

export interface ComputedJourneyRailView {
  track: StudentTrackId;
  railKey: string;
  label: string;
  shortLabel: string;
  definition: JourneyRailDefinition;
  record: StudentJourneyRailRecord | null;
  currentGate: JourneyGateNumber;
  gateSpec: JourneyRailGateSpec;
  teacherMicroGoals: [boolean, boolean, boolean];
  autoMicroGoals: [boolean, boolean, boolean];
  autoSubSteps: 0 | 1 | 2 | 3;
  effectiveSubSteps: 0 | 1 | 2 | 3;
  dominantErrorTag: string | null;
  dominantErrorCount: number;
  unresolvedErrorCount: number;
  totalErrorCount: number;
  errorClearancePct: number;
  recentSubmissionCount: number;
  pendingReviewCount: number;
  hasMeasuredEvidence: boolean;
  daysSinceProgress: number | null;
  gateCheckState: JourneyGateCheckState;
  lastUpdatedAt: string | null;
}

export interface PinnedWeeklyGoalView {
  track: StudentTrackId;
  railKey: string;
  railLabel: string;
  goalText: string;
  actionType: JourneyActionType | null;
  actionId: string | null;
  actionLabel: string | null;
  updatedAt: string | null;
}

export interface TeacherJourneySuggestion {
  ruleKey: string;
  ruleId: JourneyInterventionRuleId;
  priority: 'high' | 'medium' | 'low';
  railKey: string;
  railLabel: string;
  headline: string;
  rationale: string;
  suggestedWeeklyGoal: string;
  recommendedActionType: JourneyActionType;
}

export interface JourneySignalInputs {
  submissions?: readonly SubmissionRecord[];
  assignments?: readonly AssignmentRecord[];
  errorBank?: readonly ErrorBankRecord[];
  speedReadingAttempts?: readonly SpeedReadingAttemptRecord[];
  writingSubmissions?: readonly WritingSubmissionRecord[];
  speakingSubmissions?: readonly SpeakingSubmissionRecord[];
  writingCompletedCount?: number;
  speakingCompletedCount?: number;
  clinicCompletedCount?: number;
  readingCompletedCount?: number;
  nowMs?: number;
}
