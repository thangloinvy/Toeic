import type {
  AssignmentRecord,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ListeningRedoWithSubmission,
} from '../types';

const STORAGE_KEY = 'toeic_error_interventions_v1';

export type ErrorInterventionKind =
  | 'targeted_redo'
  | 'listening_redo'
  | 'reading_redo'
  | 'booster_drill'
  | 'structure_clinic'
  | 'vocab_srs';

export interface ErrorInterventionRecord {
  kind: ErrorInterventionKind;
  title: string;
  code?: string | null;
  assignedAt: string;
}

export type ErrorInterventionMap = Record<string, ErrorInterventionRecord[]>;

const KIND_LABELS_VI: Record<ErrorInterventionKind, string> = {
  targeted_redo: 'Làm lại câu sai chọn lọc',
  listening_redo: 'Làm lại Nghe 2 bước',
  reading_redo: 'Làm lại Đọc 2 bước',
  booster_drill: 'Bài tập Bổ sung',
  structure_clinic: 'Phiếu Phòng khám Cấu trúc',
  vocab_srs: 'Đẩy từ vựng SRS',
};

function getEbKey(studentId: string, ebId: string): string {
  return `${studentId}::eb::${ebId}`;
}

function getQKey(studentId: string, qId: string): string {
  return `${studentId}::q::${qId}`;
}

export function readErrorInterventions(): ErrorInterventionMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ErrorInterventionMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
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

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
  return next;
}

export type ErrorInterventionBadgeState = 'mastered' | 'assigned' | 'new';

export interface ErrorInterventionStatusResult {
  status: ErrorInterventionBadgeState;
  badgeLabel: string;
  detailLabel: string | null;
  latestRecord: ErrorInterventionRecord | null;
}

/**
 * Determines clean pedagogical status of an error item:
 * - mastered: student mastered it
 * - assigned: teacher already assigned Redo (Listening/Reading), Booster, Clinic, or Vocab SRS
 * - new: newly recorded mistake without teacher intervention yet
 */
export function getErrorInterventionStatus(
  eb: ErrorBankRecord,
  map: ErrorInterventionMap,
  assignments: readonly AssignmentRecord[] = [],
  listeningRedos: readonly ListeningRedoWithSubmission[] = [],
  errorRedos: readonly ErrorRedoTaskRecord[] = []
): ErrorInterventionStatusResult {
  if (eb.status === 'mastered') {
    return {
      status: 'mastered',
      badgeLabel: '✓ Đã làm chủ',
      detailLabel: 'Học sinh đã làm đúng & vượt qua câu này',
      latestRecord: null,
    };
  }

  // Kiểm tra xem câu yếu này có đang nằm trong 1 phiếu Giao làm lại chọn lọc chưa hoàn thành hay không
  const pendingTargeted = errorRedos.find(
    (t) =>
      t.student_id === eb.student_id &&
      t.workflow_status !== 'completed' &&
      t.items.some(
        (it) =>
          it.error_bank_id === eb.id ||
          (eb.question_id && it.question_id === eb.question_id)
      )
  );
  if (pendingTargeted) {
    const rec: ErrorInterventionRecord = {
      kind: 'targeted_redo',
      title: pendingTargeted.title,
      assignedAt: pendingTargeted.created_at,
    };
    return {
      status: 'assigned',
      badgeLabel: '⏳ Đang giao HS làm lại',
      detailLabel: `${pendingTargeted.title} (${pendingTargeted.items.length} câu)`,
      latestRecord: rec,
    };
  }

  const fromMapEb = map[getEbKey(eb.student_id, eb.id)] ?? [];
  const fromMapQ = eb.question_id ? map[getQKey(eb.student_id, eb.question_id)] ?? [] : [];
  const localRecords = [...fromMapEb, ...fromMapQ].sort((a, b) =>
    b.assignedAt.localeCompare(a.assignedAt)
  );

  // Cross-check real Listening Redo tasks assigned to this student containing this question
  if (eb.question_id) {
    const matchedRedo = listeningRedos.find(
      (lr) =>
        lr.task.student_id === eb.student_id &&
        lr.task.items.some((item) => item.question_id === eb.question_id)
    );
    if (matchedRedo) {
      const rec: ErrorInterventionRecord = {
        kind: 'listening_redo',
        title: matchedRedo.task.title,
        assignedAt: matchedRedo.task.created_at,
      };
      return {
        status: 'assigned',
        badgeLabel: '⏳ Đã giao Làm lại / Bài bổ sung',
        detailLabel: `${KIND_LABELS_VI.listening_redo}: ${matchedRedo.task.title}`,
        latestRecord: rec,
      };
    }
  }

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
    return {
      status: 'assigned',
      badgeLabel: '⏳ Đã giao Làm lại / Bài bổ sung',
      detailLabel: `${KIND_LABELS_VI[latest.kind]}: ${latest.title}${
        latest.code ? ` (${latest.code})` : ''
      }`,
      latestRecord: latest,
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
    const rec: ErrorInterventionRecord = {
      kind: matchedAssignmentByTitle.code.toUpperCase().startsWith('REDO-R-')
        ? 'reading_redo'
        : 'booster_drill',
      title: matchedAssignmentByTitle.title,
      code: matchedAssignmentByTitle.code,
      assignedAt: matchedAssignmentByTitle.created_at,
    };
    return {
      status: 'assigned',
      badgeLabel: '⏳ Đã giao Làm lại / Bài bổ sung',
      detailLabel: `${KIND_LABELS_VI[rec.kind]}: ${rec.title}`,
      latestRecord: rec,
    };
  }

  return {
    status: 'new',
    badgeLabel: '● Mới sai · Chưa giao ôn lại',
    detailLabel: 'Chưa giao Làm lại hoặc Bài tập bổ sung cho câu này',
    latestRecord: null,
  };
}
