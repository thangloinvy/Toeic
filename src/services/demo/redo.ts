import { loadDemoSnapshot, saveDemoSnapshot } from './storage';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { AnswerOption, ErrorRedoTaskRecord, TargetedRedoItemPayload, TargetedRedoStudentAnswerEntry } from '../../types';
import { normalizeListeningMaskMode } from '../../utils/listeningMaskPolicy';

export const DEMO_ERROR_REDO_KEY = 'toeic_cbt_error_redo_demo_v1';

export function normalizeDemoErrorRedoTaskRow(raw: Record<string, unknown>): ErrorRedoTaskRecord {
  return {
    id: String(raw.id ?? ''),
    teacher_id: raw.teacher_id ? String(raw.teacher_id) : null,
    student_id: String(raw.student_id ?? ''),
    title: String(raw.title ?? 'Làm lại câu sai chọn lọc'),
    track: (raw.track as ErrorRedoTaskRecord['track']) ?? 'toeic',
    teacher_note: raw.teacher_note ? String(raw.teacher_note) : null,
    due_at: raw.due_at ? String(raw.due_at) : null,
    shuffle_options: raw.shuffle_options !== false,
    require_evidence: Boolean(raw.require_evidence),
    listening_mask_mode: normalizeListeningMaskMode(
      typeof raw.listening_mask_mode === 'string' ? raw.listening_mask_mode : 'exam_standard'
    ),
    allow_student_toggle_mask: raw.allow_student_toggle_mask !== false,
    items: Array.isArray(raw.items) ? (raw.items as ErrorRedoTaskRecord['items']) : [],
    student_answers:
      raw.student_answers &&
      typeof raw.student_answers === 'object' &&
      !Array.isArray(raw.student_answers)
        ? (raw.student_answers as Record<string, TargetedRedoStudentAnswerEntry>)
        : {},
    score_correct: Number(raw.score_correct ?? 0),
    score_total: Number(raw.score_total ?? (Array.isArray(raw.items) ? raw.items.length : 0)),
    workflow_status:
      (raw.workflow_status as ErrorRedoTaskRecord['workflow_status']) ?? 'assigned',
    completed_at: raw.completed_at ? String(raw.completed_at) : null,
    teacher_reviewed_at: raw.teacher_reviewed_at ? String(raw.teacher_reviewed_at) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : undefined,
  };
}

export function loadDemoErrorRedoTasks(): ErrorRedoTaskRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DEMO_ERROR_REDO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((row) => normalizeDemoErrorRedoTaskRow(row as Record<string, unknown>))
      : [];
  } catch {
    return [];
  }
}

export function saveDemoErrorRedoTasks(tasks: ErrorRedoTaskRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEMO_ERROR_REDO_KEY, JSON.stringify(tasks));
  } catch {
    // ignore storage limits
  }
}

export function gradeTargetedRedoItemsLocally(
  items: TargetedRedoItemPayload[],
  rawAnswers: Record<string, TargetedRedoStudentAnswerEntry>
): {
  verifiedAnswers: Record<string, TargetedRedoStudentAnswerEntry>;
  scoreCorrect: number;
  scoreTotal: number;
} {
  const verifiedAnswers: Record<string, TargetedRedoStudentAnswerEntry> = {};
  let scoreCorrect = 0;

  items.forEach((item, idx) => {
    const itemKey = item.error_bank_id || item.question_id || `item-${idx}`;
    const raw =
      rawAnswers[itemKey] ??
      (item.error_bank_id ? rawAnswers[item.error_bank_id] : undefined) ??
      (item.question_id ? rawAnswers[item.question_id] : undefined);

    const disp = (raw?.selected_display_letter ?? null) as AnswerOption | null;
    const d2o = raw?.option_mapping ?? raw?.display_to_original;
    let selectedOrig = '';

    if (d2o && disp && d2o[disp]) {
      const vals = Object.values(d2o).map((v) => String(v ?? '').trim().toUpperCase());
      const isBijection = vals.length > 0 && new Set(vals).size === vals.length;
      if (isBijection) {
        selectedOrig = String(d2o[disp] ?? '').trim().toUpperCase();
      }
    } else if (raw?.selected_original_key || disp) {
      selectedOrig = String(raw?.selected_original_key ?? disp ?? '')
        .trim()
        .toUpperCase();
    }

    const expected = String(item.correct_option ?? '').trim().toUpperCase();
    let isOk = false;
    if (
      item.question_format === 'gap_fill' ||
      item.question_format === 'short_answer'
    ) {
      const stuText = String(raw?.text_answer ?? selectedOrig).trim().toLowerCase();
      const accepted = [
        ...(item.accepted_answers ?? []),
        ...(expected ? [expected] : []),
      ].map((x) => x.trim().toLowerCase());
      isOk = Boolean(stuText && accepted.includes(stuText));
    } else {
      isOk = Boolean(selectedOrig && expected && selectedOrig === expected);
    }

    if (isOk) scoreCorrect += 1;
    verifiedAnswers[itemKey] = {
      error_bank_id: item.error_bank_id,
      question_id: item.question_id,
      selected_display_letter: disp,
      selected_original_key: selectedOrig || null,
      text_answer: raw?.text_answer ?? null,
      evidence_quote: raw?.evidence_quote ?? null,
      display_to_original: d2o,
      option_mapping: d2o,
      shuffled_entries: raw?.shuffled_entries,
      is_correct: isOk,
    };
  });

  return {
    verifiedAnswers,
    scoreCorrect,
    scoreTotal: items.length,
  };
}

function creditDemoErrorBankFromRedo(
  studentId: string,
  answers: Record<string, TargetedRedoStudentAnswerEntry>
): string[] {
  const resolvedIds: string[] = [];
  try {
    const snap = loadDemoSnapshot();
    const nowIso = new Date().toISOString();
    const ansByEbId = new Map<string, TargetedRedoStudentAnswerEntry>();
    for (const [k, entry] of Object.entries(answers)) {
      ansByEbId.set(entry.error_bank_id || k, entry);
    }

    const threshold = getErrorMasteryThreshold();
    let changed = false;
    const nextErrorBank = snap.errorBank.map((eb) => {
      if (eb.student_id !== studentId) return eb;
      const ans = ansByEbId.get(eb.id);
      if (!ans) return eb;

      changed = true;
      if (ans.is_correct) {
        const nextConsec = (eb.consecutive_correct_count ?? 0) + 1;
        const nextStatus =
          eb.status === 'mastered'
            ? ('mastered' as const)
            : nextConsec >= threshold
              ? ('resolved' as const)
              : ('reviewing' as const);
        if (nextStatus === 'resolved' || nextStatus === 'mastered') {
          resolvedIds.push(eb.id);
        }
        return {
          ...eb,
          consecutive_correct_count: nextConsec,
          self_practice_correct_count: (eb.self_practice_correct_count ?? 0) + 1,
          review_pass_count: (eb.review_pass_count ?? 0) + 1,
          mastery_threshold: threshold,
          resolved_at:
            nextStatus === 'resolved' || nextStatus === 'mastered'
              ? (eb.resolved_at ?? nowIso)
              : (eb.resolved_at ?? null),
          status: nextStatus,
          updated_at: nowIso,
        };
      }

      return {
        ...eb,
        consecutive_correct_count: 0,
        status:
          eb.status === 'mastered' || eb.status === 'resolved'
            ? ('relapsed' as const)
            : eb.status,
        updated_at: nowIso,
      };
    });

    if (changed) {
      saveDemoSnapshot({ ...snap, errorBank: nextErrorBank });
    }
  } catch {
    // ignore demo sync error
  }
  return resolvedIds;
}

export function demoFetchStudentErrorRedoTasks(studentId: string): ErrorRedoTaskRecord[] {
  return loadDemoErrorRedoTasks()
    .filter((t) => t.student_id === studentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function demoSubmitStudentErrorRedoTask(params: {
  taskId: string;
  studentId: string;
  answers: Record<string, TargetedRedoStudentAnswerEntry>;
}): {
  task: ErrorRedoTaskRecord;
  upgradedCount: number;
  masteredErrorBankIds: string[];
} {
  const { taskId, studentId, answers } = params;
  const nowIso = new Date().toISOString();
  const existing = loadDemoErrorRedoTasks();
  let updatedTask: ErrorRedoTaskRecord | null = null;
  let verifiedForBank: Record<string, TargetedRedoStudentAnswerEntry> = answers;

  const next = existing.map((t) => {
    if (t.id !== taskId || t.student_id !== studentId) return t;
    const graded = gradeTargetedRedoItemsLocally(t.items, answers);
    verifiedForBank = graded.verifiedAnswers;
    updatedTask = {
      ...t,
      student_answers: graded.verifiedAnswers,
      score_correct: graded.scoreCorrect,
      score_total: graded.scoreTotal,
      workflow_status: 'completed',
      completed_at: t.completed_at ?? nowIso,
      updated_at: nowIso,
    };
    return updatedTask;
  });

  if (!updatedTask) {
    throw new Error('Không tìm thấy phiếu làm lại câu yếu để nộp.');
  }
  saveDemoErrorRedoTasks(next);
  const masteredIds = creditDemoErrorBankFromRedo(studentId, verifiedForBank);
  const upgradedCount = Object.values(verifiedForBank).filter((a) => a.is_correct).length;
  return {
    task: updatedTask,
    upgradedCount,
    masteredErrorBankIds: masteredIds,
  };
}
