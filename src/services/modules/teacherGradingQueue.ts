import type { ReadingSubmissionRecord, StudentFeedbackNotificationRecord, SubmissionRecord, TeacherTab, WorkspaceSnapshot } from '../../types';
import type { Json } from '../../types/supabaseDatabase';
import {
  computeWaitHours, countKeyConflicts, formatExamCard, formatReadingCard,
  isNeedsTeacherAction,
  type InboxReviewState, type InboxSkillType, type UnifiedInboxItem,
} from '../../utils/inboxClassifier';
import { auditReadingSubmissionPendingParts, type PendingStudentGroup } from '../../utils/pendingGradingAuditor';
import { summarizeListeningRedoStats } from './listeningRedoService';
import { getSupabaseClient, isLiveSupabaseMode } from '../supabaseClient';
import { readAllPages } from '../pagedQuery';

export type QueueSortOrder = 'priority' | 'oldest' | 'newest' | 'student';

export type QueueFilters = {
  bookId?: string;
  classId: string;
  track: string;
  studentId: string | null;
  showTests: boolean;
  skill: InboxSkillType | 'all';
  status: InboxReviewState | 'all' | 'needs_action' | 'partially_graded';
  unseen: boolean;
  page: number;
  search?: string;
  sort?: QueueSortOrder;
};

type QueueCard = Omit<UnifiedInboxItem, 'waitHours' | 'targetTab' | 'scoreLabel'> & {
  scoreLabel?: string;
  sectionId?: string;
  partial?: boolean;
  words?: number;
  risk?: string;
  band?: number;
  sentence?: string;
  paste?: number;
  match?: number;
  feedback?: string;
};

type QueueResponse = {
  items: QueueCard[];
  receipts: StudentFeedbackNotificationRecord[];
  followups: StudentFeedbackNotificationRecord[];
  pageIds: string[];
  nextIds: string[];
  globalPending: number;
  globalTotal: number;
  globalReading: number;
  byStudent: Record<string, number>;
  groups: (Omit<PendingStudentGroup<UnifiedInboxItem>, 'items'> & { ids: string[] })[];
  hiddenTests: number;
  outside: number;
  sampleNames: string[];
  hasStudent: boolean;
  badges: Record<string, { pending: number; total: number; hasManual: boolean }>;
  unseenCount: number;
  digest: { studentId: string; studentName: string; isTestStudent: boolean; skills: Record<string, number> }[];
  counts: Record<InboxReviewState | 'all' | 'needs_action', number> & { partially_graded?: number };
  supportsSearch?: boolean;
  compact?: boolean;
};

const tabs: Record<InboxSkillType, TeacherTab> = {
  exam: 'submissions', reading: 'reading', writing: 'writing', structure_clinic: 'writing',
  speaking: 'speaking', listening_redo: 'submissions', error_redo: 'submissions', speed_reading: 'speed-reading',
  video_worksheet: 'assignments',
};

export function assignmentConflicts(questions: WorkspaceSnapshot['questions']) {
  const counts = new Map<string, number>();
  for (const question of questions) {
    if (countKeyConflicts([question])) {
      const id = question.assignment_id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

export function isMissingOrIncompatibleQueueRpcError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: unknown; status?: unknown; message?: unknown; details?: unknown };
  const code = String(err.code ?? '').trim().toUpperCase();
  if (
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === '42883' ||
    code === '42P01' ||
    code === '42703'
  ) {
    return true;
  }
  if (Number(err.status) === 404) return true;
  const text = `${String(err.message ?? '')} ${String(err.details ?? '')}`;
  return /PGRST202|could not find the function|schema cache|function .*teacher_grading_queue/i.test(text);
}

export function decodeTeacherQueue(
  value: Json, workspace: WorkspaceSnapshot, conflicts: Map<string, number>, reviewed: Record<string, string>
) {
  const data = value as unknown as QueueResponse;
  if (!Array.isArray(data?.receipts) || !Array.isArray(data.followups) || !Array.isArray(data.items) || !Array.isArray(data.pageIds) ||
      !Array.isArray(data.groups) || !Number.isInteger(data.counts?.all)) {
    throw new Error('Dữ liệu hộp thư không hợp lệ.');
  }
  const assignments = new Map(workspace.assignments.map(x => [x.id, x]));
  const sections = new Map(workspace.readingSections?.map(x => [x.id, x]));
  const items = new Map<string, UnifiedInboxItem>();
  for (const row of data.items) {
    const item: UnifiedInboxItem = {
      ...row, targetTab: tabs[row.skill] ?? 'submissions', waitHours: computeWaitHours(row.submittedAt),
      scoreLabel: row.scoreLabel ?? '',
    };
    if (row.skill === 'exam') {
      const sub = row.examSummary;
      if (sub) Object.assign(item, formatExamCard(sub, assignments.get(sub.assignment_id),
        sub.teacher_reviewed_at || reviewed['exam:' + sub.id] ? 0 : conflicts.get(sub.assignment_id) ?? 0));
    } else if (row.skill === 'reading' && row.sectionId) {
      item.readingSection = sections.get(row.sectionId);
      // Only page and advance candidates carry answers. The bell uses the SQL summary.
      if (row.readingSubmission) {
        const acts = workspace.readingActivities?.filter(a => a.section_id === row.sectionId) ?? [];
        const audit = auditReadingSubmissionPendingParts(row.readingSubmission, acts, reviewed['reading:' + row.rawSubmissionId]);
        item.readingAudit = audit;
        item.isPartial = Boolean(row.partial || audit.state === 'partially_graded');
        item.firstUngradedActivityId = audit.ungradedActivityIds[0] ?? row.firstUngradedActivityId;
        Object.assign(item, formatReadingCard(row.readingSubmission, audit, row.reviewState, acts));
      } else if (row.partial) {
        item.isPartial = true;
        item.warningLabel = 'Chấm dở · Còn phần tự luận';
      }
    } else if (row.skill === 'writing') {
      item.scoreLabel = (typeof row.band === 'number' ? 'Band ' + row.band.toFixed(1) + ' · ' : '') + (row.words ?? 0) + ' từ';
      item.warningLabel = row.risk === 'high' ? 'Cảnh báo AI Đỏ' : row.risk === 'medium' ? 'Nghi vấn AI Vàng' : null;
    } else if (row.skill === 'speaking') {
      item.scoreLabel = typeof row.band === 'number' ? 'Band ' + row.band.toFixed(1)
        : typeof row.match === 'number' ? row.match + '% Shadowing' : 'Đã nộp bản thu';
      if (row.feedback) item.previewSnippet = 'Nhận xét: ' + row.feedback;
    } else if (row.skill === 'structure_clinic') {
      if (row.sentence) item.previewSnippet = 'Câu viết: "' + row.sentence + '"';
      if (row.paste) item.warningLabel = 'Chặn Paste ' + row.paste + 'x';
    } else if (row.listeningRedoRecord?.task) {
      const stats = summarizeListeningRedoStats(row.listeningRedoRecord);
      item.scoreLabel += ` · Nghe TB ${stats.avgAudioReplays}x · Đúng lần 1 B2: ${stats.firstTryCorrectCount}/${stats.totalCount}`;
      if (stats.cleanRetryItemCount) item.warningLabel = stats.cleanRetryItemCount + ' câu chép lại tự lực';
    } else if (row.errorRedoRecord) {
      item.previewSnippet = row.errorRedoRecord.teacher_note;
    }
    if (item.reviewState === 'waiting_student_redo') item.reviewModule = undefined;
    items.set(item.id, item);
  }
  const lookup = (id: string) => {
    const item = items.get(id);
    if (!item) throw new Error('Thiếu bài nộp trong hộp thư.');
    return item;
  };
  const nextIds = Array.isArray(data.nextIds) ? data.nextIds : [];
  const itemList = Array.from(items.values());
  const normalizedCounts: Record<QueueFilters['status'], number> = {
    all: data.counts.all ?? 0,
    needs_action: data.counts.needs_action ?? 0,
    needs_manual_grading: data.counts.needs_manual_grading ?? 0,
    needs_homework_review: data.counts.needs_homework_review ?? 0,
    waiting_student_redo: data.counts.waiting_student_redo ?? 0,
    reviewed_completed: data.counts.reviewed_completed ?? 0,
    partially_graded:
      data.counts.partially_graded ??
      itemList.filter((i) => i.isPartial && isNeedsTeacherAction(i.reviewState)).length,
  };
  return {
    ...data,
    counts: normalizedCounts,
    supportsSearch: Boolean(data.supportsSearch),
    badges: data.badges ?? {},
    digest: Array.isArray(data.digest) ? data.digest : [],
    items: itemList,
    page: data.pageIds.map(lookup),
    next: nextIds.map(lookup),
    pendingCountByStudentId: new Map(Object.entries(data.byStudent ?? {})),
    groupsByStudent: data.groups.map(group => ({ ...group, items: group.ids.map(lookup) })),
  };
}

export type TeacherQueueResult = ReturnType<typeof decodeTeacherQueue>;

export async function fetchTeacherGradingQueue(
  filters: QueueFilters | null, workspace: WorkspaceSnapshot, conflicts: Map<string, number>,
  reviewed: Record<string, string>, signal: AbortSignal, bellStudentId?: string
) {
  // Local workspaces use the existing in-memory classifier in useTeacherInboxData.
  if (!isLiveSupabaseMode()) return undefined;
  const { data, error } = await getSupabaseClient()!.rpc('teacher_grading_queue', {
    p_filters: { ...filters, compact: true, bellStudentId, reviewedAt: reviewed, conflicts: [...conflicts.keys()], reviewed: Object.keys(reviewed).filter(key => reviewed[key]) },
  }).abortSignal(signal);
  if (error) throw error;
  return decodeTeacherQueue(data, workspace, conflicts, reviewed);
}

// The matrix is independent of queue filters. Fetch only the fields used by its cells.
export async function fetchMatrixExams() {
  if (!isLiveSupabaseMode()) return [];
  const rows = await readAllPages(getSupabaseClient()!.from('submissions')
    .select('id,assignment_id,student_id,submitted_at,status,score_correct,score_total,teacher_reviewed_at,teacher_feedback', { count: 'exact' }).order('id'));
  if (rows.error) throw rows.error;
  return (rows.data ?? []) as Pick<SubmissionRecord, 'id' | 'assignment_id' | 'student_id' | 'submitted_at' |
    'status' | 'score_correct' | 'score_total' | 'teacher_reviewed_at' | 'teacher_feedback'>[];
}

export async function fetchMatrixReading() {
  if (!isLiveSupabaseMode()) return [];
  const rows = await readAllPages(getSupabaseClient()!.from('reading_submissions')
    .select('id,section_id,student_id,status,grading_status,auto_score,auto_total,submitted_at,reviewed_at,teacher_reviewed_at,teacher_feedback,teacher_item_notes', { count: 'exact' }).order('id'));
  if (rows.error) throw rows.error;
  return (rows.data ?? []) as Pick<
    ReadingSubmissionRecord,
    | 'id'
    | 'section_id'
    | 'student_id'
    | 'status'
    | 'grading_status'
    | 'auto_score'
    | 'auto_total'
    | 'submitted_at'
    | 'reviewed_at'
    | 'teacher_reviewed_at'
    | 'teacher_feedback'
    | 'teacher_item_notes'
  >[];
}
