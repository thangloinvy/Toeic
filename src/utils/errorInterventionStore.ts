import type {
  AssignmentRecord,
  ErrorBankRecord,
  ErrorInterventionCloudRecord,
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
} from '../types';
import { getSupabaseClient, isLiveSupabaseMode } from '../services/supabaseClient';

export const ERROR_INTERVENTIONS_STORAGE_KEY = 'toeic_error_interventions_v1';
export const ERROR_INTERVENTIONS_MIGRATED_PREFIX = 'toeic_error_interventions_migrated_v1_';
export const ERROR_INTERVENTIONS_CHANGED_EVENT = 'toeic:error-interventions-changed';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ErrorInterventionKind =
  | 'targeted_redo'
  | 'listening_redo'
  | 'reading_redo'
  | 'booster_drill'
  | 'structure_clinic'
  | 'vocab_srs'
  | 'live_teaching_note';

export interface ErrorInterventionRecord {
  kind: ErrorInterventionKind;
  title: string;
  code?: string | null;
  note?: string | null;
  assignedAt: string;
}

export type ErrorInterventionMap = Record<string, ErrorInterventionRecord[]>;

export interface CloudErrorInterventionPayloadItem {
  student_id: string;
  error_bank_id: string | null;
  question_id: string | null;
  intervention_type: ErrorInterventionKind;
  title: string;
  code: string | null;
  note: string | null;
  created_at: string;
}

const VALID_INTERVENTION_KINDS = new Set<string>([
  'targeted_redo',
  'listening_redo',
  'reading_redo',
  'booster_drill',
  'structure_clinic',
  'vocab_srs',
  'live_teaching_note',
]);

export function isUuidString(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

const KIND_LABELS_VI: Record<ErrorInterventionKind, string> = {
  targeted_redo: 'Làm lại câu sai chọn lọc',
  listening_redo: 'Làm lại Nghe 2 bước',
  reading_redo: 'Làm lại Đọc 2 bước',
  booster_drill: 'Bài tập Bổ sung',
  structure_clinic: 'Phiếu Phòng khám Cấu trúc',
  vocab_srs: 'Đẩy từ vựng SRS',
  live_teaching_note: 'Đã giảng trực tiếp 1:1',
};

function getEbKey(studentId: string, ebId: string): string {
  return `${studentId}::eb::${ebId}`;
}

function getQKey(studentId: string, qId: string): string {
  return `${studentId}::q::${qId}`;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

function dispatchInterventionsChanged(map: ErrorInterventionMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<ErrorInterventionMap>(ERROR_INTERVENTIONS_CHANGED_EVENT, {
        detail: map,
      })
    );
  } catch {
    // ignore
  }
}

export function subscribeErrorInterventions(
  listener: (map: ErrorInterventionMap) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChanged = (ev: Event) => {
    const custom = ev as CustomEvent<ErrorInterventionMap>;
    listener(custom.detail ?? readErrorInterventions());
  };
  window.addEventListener(ERROR_INTERVENTIONS_CHANGED_EVENT, onChanged);
  return () => {
    window.removeEventListener(ERROR_INTERVENTIONS_CHANGED_EVENT, onChanged);
  };
}

export function readErrorInterventions(): ErrorInterventionMap {
  try {
    const raw = getSafeLocalStorage()?.getItem(ERROR_INTERVENTIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ErrorInterventionMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeErrorInterventionsCache(map: ErrorInterventionMap): void {
  try {
    getSafeLocalStorage()?.setItem(ERROR_INTERVENTIONS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota failures
  }
  dispatchInterventionsChanged(map);
}

/**
 * Chuẩn hóa bản đồ localStorage cũ (`studentId::eb::id` và `studentId::q::id`)
 * thành danh sách payload hợp lệ để đẩy lên Supabase `upsert_teacher_error_interventions`.
 * Tự động lọc bỏ ID Demo không phải UUID và chống trùng lặp.
 */
export function normalizeLocalInterventionsForCloudMigration(
  map: ErrorInterventionMap
): CloudErrorInterventionPayloadItem[] {
  if (!map || typeof map !== 'object') return [];
  const deduped = new Map<string, CloudErrorInterventionPayloadItem>();

  for (const [rawKey, entries] of Object.entries(map)) {
    if (!Array.isArray(entries) || entries.length === 0) continue;
    const ebMatch = /^([^:]+)::eb::([^:]+)$/.exec(rawKey);
    const qMatch = /^([^:]+)::q::([^:]+)$/.exec(rawKey);
    const studentId = (ebMatch?.[1] ?? qMatch?.[1] ?? '').trim();
    if (!isUuidString(studentId)) continue;

    const ebId = ebMatch ? ebMatch[2].trim() : null;
    const qId = qMatch ? qMatch[2].trim() : null;
    if (ebId !== null && !isUuidString(ebId)) continue;
    if (qId !== null && !isUuidString(qId)) continue;
    if (!ebId && !qId) continue;

    for (const rec of entries) {
      if (!rec || typeof rec !== 'object') continue;
      const kind = String(rec.kind ?? '').trim() as ErrorInterventionKind;
      if (!VALID_INTERVENTION_KINDS.has(kind)) continue;
      const title = String(rec.title ?? '').trim() || KIND_LABELS_VI[kind];
      const code = typeof rec.code === 'string' && rec.code.trim() ? rec.code.trim() : null;
      const assignedAtRaw = typeof rec.assignedAt === 'string' ? rec.assignedAt.trim() : '';
      const createdAt =
        assignedAtRaw && Number.isFinite(Date.parse(assignedAtRaw))
          ? new Date(assignedAtRaw).toISOString()
          : new Date().toISOString();

      const dedupeKey = `${studentId}|${ebId ?? ''}|${qId ?? ''}|${kind}|${code ?? ''}|${title}`;
      if (!deduped.has(dedupeKey)) {
        deduped.set(dedupeKey, {
          student_id: studentId,
          error_bank_id: ebId,
          question_id: qId,
          intervention_type: kind,
          title,
          code,
          note: typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim() : null,
          created_at: createdAt,
        });
      }
    }
  }

  return Array.from(deduped.values());
}

/**
 * Gộp các bản ghi `public.error_interventions` từ Cloud vào ErrorInterventionMap.
 */
export function mergeCloudInterventionsIntoMap(
  rows: readonly ErrorInterventionCloudRecord[],
  baseMap: ErrorInterventionMap = {}
): ErrorInterventionMap {
  const next: ErrorInterventionMap = { ...baseMap };

  const addForKey = (key: string, record: ErrorInterventionRecord) => {
    const existing = next[key] ?? [];
    const filtered = existing.filter(
      (item) =>
        !(
          item.kind === record.kind &&
          item.title === record.title &&
          (item.code ?? null) === (record.code ?? null)
        )
    );
    const merged = [record, ...filtered]
      .sort((a, b) => b.assignedAt.localeCompare(a.assignedAt))
      .slice(0, 12);
    next[key] = merged;
  };

  for (const row of rows) {
    if (!row || !row.student_id) continue;
    const kind = VALID_INTERVENTION_KINDS.has(row.intervention_type)
      ? (row.intervention_type as ErrorInterventionKind)
      : 'targeted_redo';
    const rec: ErrorInterventionRecord = {
      kind,
      title: row.title || KIND_LABELS_VI[kind],
      code: row.code ?? null,
      note: row.note ?? null,
      assignedAt: row.created_at || new Date().toISOString(),
    };
    if (row.error_bank_id) {
      addForKey(getEbKey(row.student_id, row.error_bank_id), rec);
    }
    if (row.question_id) {
      addForKey(getQKey(row.student_id, row.question_id), rec);
    }
  }

  return next;
}

export function hasCompletedErrorInterventionMigration(teacherId: string): boolean {
  if (!teacherId) return false;
  try {
    return (
      getSafeLocalStorage()?.getItem(`${ERROR_INTERVENTIONS_MIGRATED_PREFIX}${teacherId}`) ===
      'true'
    );
  } catch {
    return false;
  }
}

export function markErrorInterventionMigrationComplete(teacherId: string): void {
  if (!teacherId) return;
  try {
    getSafeLocalStorage()?.setItem(`${ERROR_INTERVENTIONS_MIGRATED_PREFIX}${teacherId}`, 'true');
  } catch {
    // ignore storage errors
  }
}

function buildCloudItemsForRecord(
  studentId: string,
  errorIds: string[],
  questionIds: string[],
  record: ErrorInterventionRecord
): CloudErrorInterventionPayloadItem[] {
  if (!isUuidString(studentId)) return [];
  const validEbIds = errorIds.map((id) => id.trim()).filter((id) => isUuidString(id));
  const validQIds = questionIds.map((id) => id.trim()).filter((id) => isUuidString(id));
  const out: CloudErrorInterventionPayloadItem[] = [];
  const createdAt =
    record.assignedAt && Number.isFinite(Date.parse(record.assignedAt))
      ? new Date(record.assignedAt).toISOString()
      : new Date().toISOString();

  if (validEbIds.length > 0) {
    for (let i = 0; i < validEbIds.length; i++) {
      out.push({
        student_id: studentId,
        error_bank_id: validEbIds[i],
        question_id: validQIds[i] ?? null,
        intervention_type: record.kind,
        title: record.title,
        code: record.code ?? null,
        note: record.note ?? null,
        created_at: createdAt,
      });
    }
  } else {
    for (const qId of validQIds) {
      out.push({
        student_id: studentId,
        error_bank_id: null,
        question_id: qId,
        intervention_type: record.kind,
        title: record.title,
        code: record.code ?? null,
        note: record.note ?? null,
        created_at: createdAt,
      });
    }
  }
  return out;
}

export function recordErrorInterventions(
  studentId: string,
  errorIds: string[],
  questionIds: string[],
  record: ErrorInterventionRecord
): ErrorInterventionMap {
  const current = readErrorInterventions();
  const next: ErrorInterventionMap = { ...current };

  const appendEntry = (key: string) => {
    const existing = next[key] ?? [];
    // Avoid exact duplicate title+kind+code spam in the same session
    const deduped = existing.filter(
      (item) =>
        !(
          item.kind === record.kind &&
          item.title === record.title &&
          (item.code ?? null) === (record.code ?? null)
        )
    );
    next[key] = [record, ...deduped].slice(0, 12);
  };

  for (const ebId of errorIds) {
    if (ebId) appendEntry(getEbKey(studentId, ebId));
  }
  for (const qId of questionIds) {
    if (qId) appendEntry(getQKey(studentId, qId));
  }

  writeErrorInterventionsCache(next);

  // Đồng bộ ngầm lên Supabase Cloud nếu đang ở Live Mode
  if (isLiveSupabaseMode()) {
    const cloudItems = buildCloudItemsForRecord(studentId, errorIds, questionIds, record);
    if (cloudItems.length > 0) {
      const sb = getSupabaseClient();
      if (sb) {
        void sb
          .rpc('upsert_teacher_error_interventions', {
            p_items: cloudItems,
          })
          .then(({ error }) => {
            if (error) {
              console.warn('[errorInterventionStore] Cloud sync warning:', error.message);
            }
          });
      }
    }
  }

  return next;
}

/**
 * One-Time Silent Migration + Cloud Hydration cho Giáo viên:
 * 1. Nếu máy cũ còn dữ liệu trong `localStorage` và chưa migrate -> đẩy ngầm lên Supabase.
 * 2. Tải danh sách `public.error_interventions` của giáo viên và cập nhật cache đồng bộ UI.
 */
export async function hydrateAndMigrateTeacherErrorInterventions(
  teacherId: string
): Promise<ErrorInterventionMap> {
  const localCurrent = readErrorInterventions();
  if (!isLiveSupabaseMode() || !teacherId) {
    return localCurrent;
  }

  const sb = getSupabaseClient();
  if (!sb) return localCurrent;

  // One-Time Silent Migration
  if (!hasCompletedErrorInterventionMigration(teacherId)) {
    const legacyItems = normalizeLocalInterventionsForCloudMigration(localCurrent);
    if (legacyItems.length > 0) {
      const { error: migErr } = await sb.rpc('upsert_teacher_error_interventions', {
        p_items: legacyItems,
      });
      if (!migErr) {
        markErrorInterventionMigrationComplete(teacherId);
      } else {
        console.warn('[errorInterventionStore] Silent migration deferred:', migErr.message);
      }
    } else {
      markErrorInterventionMigrationComplete(teacherId);
    }
  }

  const { data, error } = await sb
    .from('error_interventions')
    .select('*')
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false })
    .limit(1000);

  if (error) {
    console.warn('[errorInterventionStore] Fetch error_interventions failed:', error.message);
    return localCurrent;
  }

  const merged = mergeCloudInterventionsIntoMap(
    (data ?? []) as ErrorInterventionCloudRecord[],
    localCurrent
  );
  writeErrorInterventionsCache(merged);
  return merged;
}

export type ErrorInterventionBadgeState = 'mastered' | 'assigned' | 'new';
export type ErrorInterventionFilterBucket = 'unassigned' | 'pending' | 'completed';

export interface ErrorInterventionStatusResult {
  status: ErrorInterventionBadgeState;
  filterBucket: ErrorInterventionFilterBucket;
  badgeLabel: string;
  detailLabel: string | null;
  latestRecord: ErrorInterventionRecord | null;
  taskId?: string | null;
  taskKind?: 'targeted_redo' | 'listening_redo' | 'reading_redo' | 'booster_drill' | 'other' | null;
  taskTitle?: string | null;
  workflowStatus?: 'new' | 'assigned' | 'in_progress' | 'completed' | 'mastered';
  assignedAt?: string | null;
  dueAt?: string | null;
  completedAt?: string | null;
  scoreCorrect?: number | null;
  scoreTotal?: number | null;
  isOverdue?: boolean;
}

function isPastDue(dueAt: string | null | undefined, nowMs = Date.now()): boolean {
  if (!dueAt) return false;
  const ms = Date.parse(dueAt);
  return Number.isFinite(ms) && ms < nowMs;
}

function matchesErrorInTargetedTask(eb: ErrorBankRecord, task: ErrorRedoTaskRecord): boolean {
  return task.items.some(
    (it) =>
      it.error_bank_id === eb.id ||
      (Boolean(eb.question_id) && it.question_id === eb.question_id)
  );
}

/**
 * Determines clean pedagogical status of an error item:
 * - mastered: student mastered it (completed bucket)
 * - assigned: teacher already assigned Redo (Listening/Reading), Booster, Clinic, or Vocab SRS
 * - new: newly recorded mistake without teacher intervention yet (unassigned bucket)
 */
export function getErrorInterventionStatus(
  eb: ErrorBankRecord,
  map: ErrorInterventionMap,
  assignments: readonly AssignmentRecord[] = [],
  listeningRedos: readonly ListeningRedoWithSubmission[] = [],
  errorRedos: readonly ErrorRedoTaskRecord[] = [],
  nowMs: number = Date.now()
): ErrorInterventionStatusResult {
  if (eb.status === 'mastered') {
    return {
      status: 'mastered',
      filterBucket: 'completed',
      badgeLabel: '✓ Đã làm chủ',
      detailLabel: 'Học sinh đã làm đúng & vượt qua câu này',
      latestRecord: null,
      workflowStatus: 'mastered',
    };
  }

  // 1) Ưu tiên phiếu Giao làm lại chọn lọc đang mở (chưa hoàn thành)
  const matchingTargeted = errorRedos
    .filter((t) => t.student_id === eb.student_id && matchesErrorInTargetedTask(eb, t))
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  const pendingTargeted = matchingTargeted.find((t) => t.workflow_status !== 'completed');
  if (pendingTargeted) {
    const overdue = isPastDue(pendingTargeted.due_at, nowMs);
    const inProgress = pendingTargeted.workflow_status === 'in_progress';
    const rec: ErrorInterventionRecord = {
      kind: 'targeted_redo',
      title: pendingTargeted.title,
      assignedAt: pendingTargeted.created_at,
    };
    return {
      status: 'assigned',
      filterBucket: 'pending',
      badgeLabel: overdue
        ? '⚠ Quá hạn · Chờ HS làm'
        : inProgress
          ? '◔ HS đang làm lại'
          : '⏳ Đang chờ HS làm lại',
      detailLabel: `${pendingTargeted.title} (${pendingTargeted.items.length} câu)`,
      latestRecord: rec,
      taskId: pendingTargeted.id,
      taskKind: 'targeted_redo',
      taskTitle: pendingTargeted.title,
      workflowStatus: pendingTargeted.workflow_status,
      assignedAt: pendingTargeted.created_at,
      dueAt: pendingTargeted.due_at ?? null,
      scoreCorrect: pendingTargeted.score_correct,
      scoreTotal: pendingTargeted.score_total || pendingTargeted.items.length,
      isOverdue: overdue,
    };
  }

  // 2) Cross-check Listening Redo 2-step tasks (pending before completed)
  if (eb.question_id) {
    const matchingListening = listeningRedos
      .filter(
        (lr) =>
          lr.task.student_id === eb.student_id &&
          lr.task.items.some((item) => item.question_id === eb.question_id)
      )
      .sort((a, b) => (b.task.created_at || '').localeCompare(a.task.created_at || ''));
    const pendingListening = matchingListening.find(
      (lr) => lr.task.workflow_status !== 'completed'
    );
    if (pendingListening) {
      const inProgress = pendingListening.task.workflow_status === 'in_progress';
      const rec: ErrorInterventionRecord = {
        kind: 'listening_redo',
        title: pendingListening.task.title,
        assignedAt: pendingListening.task.created_at,
      };
      return {
        status: 'assigned',
        filterBucket: 'pending',
        badgeLabel: inProgress ? '◔ HS đang làm Nghe 2 bước' : '⏳ Chờ HS làm Nghe 2 bước',
        detailLabel: `${KIND_LABELS_VI.listening_redo}: ${pendingListening.task.title}`,
        latestRecord: rec,
        taskId: pendingListening.task.id,
        taskKind: 'listening_redo',
        taskTitle: pendingListening.task.title,
        workflowStatus: pendingListening.task.workflow_status,
        assignedAt: pendingListening.task.created_at,
        dueAt: pendingListening.task.due_at ?? null,
        scoreTotal: pendingListening.task.items.length,
        isOverdue: isPastDue(pendingListening.task.due_at, nowMs),
      };
    }

    const completedListening = matchingListening[0];
    if (completedListening && matchingTargeted.length === 0) {
      const rec: ErrorInterventionRecord = {
        kind: 'listening_redo',
        title: completedListening.task.title,
        assignedAt: completedListening.task.created_at,
      };
      return {
        status: 'assigned',
        filterBucket: 'completed',
        badgeLabel: '✓ Đã nộp Nghe 2 bước',
        detailLabel: `${KIND_LABELS_VI.listening_redo}: ${completedListening.task.title}`,
        latestRecord: rec,
        taskId: completedListening.task.id,
        taskKind: 'listening_redo',
        taskTitle: completedListening.task.title,
        workflowStatus: 'completed',
        assignedAt: completedListening.task.created_at,
        completedAt:
          completedListening.task.completed_at ??
          completedListening.submission?.submitted_at ??
          completedListening.submission?.updated_at ??
          null,
        scoreTotal: completedListening.task.items.length,
        isOverdue: false,
      };
    }
  }

  // 3) Nếu đã có phiếu làm lại chọn lọc hoàn thành (mà câu chưa lên mastered)
  const completedTargeted = matchingTargeted[0];
  if (completedTargeted) {
    const rec: ErrorInterventionRecord = {
      kind: 'targeted_redo',
      title: completedTargeted.title,
      assignedAt: completedTargeted.created_at,
    };
    const total = completedTargeted.score_total || completedTargeted.items.length;
    return {
      status: 'assigned',
      filterBucket: 'completed',
      badgeLabel: `✓ Đã nộp phiếu (${completedTargeted.score_correct}/${total})`,
      detailLabel: `${completedTargeted.title} (${completedTargeted.items.length} câu)`,
      latestRecord: rec,
      taskId: completedTargeted.id,
      taskKind: 'targeted_redo',
      taskTitle: completedTargeted.title,
      workflowStatus: 'completed',
      assignedAt: completedTargeted.created_at,
      dueAt: completedTargeted.due_at ?? null,
      completedAt: completedTargeted.completed_at ?? completedTargeted.updated_at ?? null,
      scoreCorrect: completedTargeted.score_correct,
      scoreTotal: total,
      isOverdue: false,
    };
  }

  const fromMapEb = map[getEbKey(eb.student_id, eb.id)] ?? [];
  const fromMapQ = eb.question_id ? map[getQKey(eb.student_id, eb.question_id)] ?? [] : [];
  const localRecords = [...fromMapEb, ...fromMapQ].sort((a, b) =>
    b.assignedAt.localeCompare(a.assignedAt)
  );

  // Cross-check Reading Redo or Booster assignments explicitly locked to this student
  const studentLockedDrills = assignments.filter((a) => {
    const codeUpper = (a.code ?? '').toUpperCase();
    const isRemediation =
      codeUpper.startsWith('REDO-R-') ||
      codeUpper.startsWith('BOOST-') ||
      a.type === 'weakness_drill';
    if (!isRemediation) return false;
    return (
      a.student_id === eb.student_id ||
      (Array.isArray(a.assigned_student_ids) &&
        a.assigned_student_ids.includes(eb.student_id))
    );
  });

  if (localRecords.length > 0) {
    const latest = localRecords[0];
    const mappedKind: ErrorInterventionStatusResult['taskKind'] =
      latest.kind === 'targeted_redo' ||
      latest.kind === 'listening_redo' ||
      latest.kind === 'reading_redo' ||
      latest.kind === 'booster_drill'
        ? latest.kind
        : 'other';
    return {
      status: 'assigned',
      filterBucket: 'pending',
      badgeLabel: '⏳ Đã giao Làm lại / Bài bổ sung',
      detailLabel: `${KIND_LABELS_VI[latest.kind]}: ${latest.title}${
        latest.code ? ` (${latest.code})` : ''
      }`,
      latestRecord: latest,
      taskKind: mappedKind,
      taskTitle: latest.title,
      workflowStatus: 'assigned',
      assignedAt: latest.assignedAt,
    };
  }

  // Fallback: if there's an uncompleted locked REDO-R matching source_label/part in title
  const matchedAssignmentByTitle = studentLockedDrills.find((a) => {
    const normCode = (a.code ?? '').toUpperCase();
    return (
      (normCode.startsWith('REDO-R-') || normCode.startsWith('BOOST-')) &&
      eb.source_label &&
      a.title.includes(eb.source_label)
    );
  });
  if (matchedAssignmentByTitle) {
    const kind = matchedAssignmentByTitle.code.toUpperCase().startsWith('REDO-R-')
      ? 'reading_redo'
      : 'booster_drill';
    const rec: ErrorInterventionRecord = {
      kind,
      title: matchedAssignmentByTitle.title,
      code: matchedAssignmentByTitle.code,
      assignedAt: matchedAssignmentByTitle.created_at,
    };
    return {
      status: 'assigned',
      filterBucket: 'pending',
      badgeLabel: '⏳ Đã giao Làm lại / Bài bổ sung',
      detailLabel: `${KIND_LABELS_VI[rec.kind]}: ${rec.title}`,
      latestRecord: rec,
      taskKind: kind,
      taskTitle: matchedAssignmentByTitle.title,
      workflowStatus: 'assigned',
      assignedAt: matchedAssignmentByTitle.created_at,
      dueAt: matchedAssignmentByTitle.due_at ?? null,
      isOverdue: isPastDue(matchedAssignmentByTitle.due_at, nowMs),
    };
  }

  return {
    status: 'new',
    filterBucket: 'unassigned',
    badgeLabel: '● Mới sai · Chưa giao ôn lại',
    detailLabel: 'Chưa giao Làm lại hoặc Bài tập bổ sung cho câu này',
    latestRecord: null,
    workflowStatus: 'new',
  };
}

export function hasRecordedInterventionForError(
  studentId: string,
  ebId: string,
  questionId: string | null | undefined,
  map: ErrorInterventionMap
): boolean {
  const cleanStudent = String(studentId ?? '').trim();
  const cleanEb = String(ebId ?? '').trim();
  if (!cleanStudent) return false;
  if (cleanEb && (map[getEbKey(cleanStudent, cleanEb)]?.length ?? 0) > 0) {
    return true;
  }
  const cleanQ = String(questionId ?? '').trim();
  if (cleanQ && (map[getQKey(cleanStudent, cleanQ)]?.length ?? 0) > 0) {
    return true;
  }
  return false;
}
