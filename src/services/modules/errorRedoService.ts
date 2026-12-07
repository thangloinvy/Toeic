import type {
  CreateErrorRedoTaskInput,
  ErrorRedoTaskRecord,
  TargetedRedoStudentAnswerEntry,
} from '../../types';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import { loadDemoSnapshot, makeId, saveDemoSnapshot } from '../demoStore';
import { getErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { normalizeListeningMaskMode } from '../../utils/listeningMaskPolicy';

export const DEMO_ERROR_REDO_KEY = 'toeic_cbt_error_redo_demo_v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isLiveSupabase(): boolean {
  if (!isSupabaseConfigured() || getSupabaseClient() === null) return false;
  if (typeof window !== 'undefined') {
    if (localStorage.getItem('toeic_cbt_force_demo') === 'true') return false;
  }
  return true;
}

function normalizeTaskRow(raw: Record<string, unknown>): ErrorRedoTaskRecord {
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
      raw.student_answers && typeof raw.student_answers === 'object' && !Array.isArray(raw.student_answers)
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

function loadDemoTasks(): ErrorRedoTaskRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DEMO_ERROR_REDO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((row) => normalizeTaskRow(row as Record<string, unknown>))
      : [];
  } catch {
    return [];
  }
}

function saveDemoTasks(tasks: ErrorRedoTaskRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEMO_ERROR_REDO_KEY, JSON.stringify(tasks));
  } catch {
    // ignore storage limits
  }
}

function creditDemoErrorBank(
  studentId: string,
  answers: Record<string, TargetedRedoStudentAnswerEntry>
): string[] {
  const masteredIds: string[] = [];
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
        const nextStatus = nextConsec >= threshold ? ('mastered' as const) : ('reviewing' as const);
        if (nextStatus === 'mastered') {
          masteredIds.push(eb.id);
        }
        return {
          ...eb,
          consecutive_correct_count: nextConsec,
          self_practice_correct_count: (eb.self_practice_correct_count ?? 0) + 1,
          mastery_threshold: threshold,
          mastered_at: nextStatus === 'mastered' ? nowIso : eb.mastered_at ?? null,
          status: nextStatus,
          updated_at: nowIso,
        };
      }

      return {
        ...eb,
        consecutive_correct_count: 0,
        mastered_at: null,
        status: eb.status === 'mastered' ? ('reviewing' as const) : eb.status,
        updated_at: nowIso,
      };
    });

    if (changed) {
      saveDemoSnapshot({ ...snap, errorBank: nextErrorBank });
    }
  } catch {
    // ignore demo sync error
  }
  return masteredIds;
}

export const errorRedoService = {
  async createTask(input: CreateErrorRedoTaskInput): Promise<ErrorRedoTaskRecord> {
    if (!input.studentId) {
      throw new Error('Thiếu mã học sinh để giao bài làm lại câu yếu.');
    }
    if (!input.items || input.items.length === 0) {
      throw new Error('Vui lòng chọn ít nhất 1 câu yếu để giao.');
    }

    const cleanTitle = input.title.trim() || 'Làm lại câu sai chọn lọc';
    const now = new Date().toISOString();

    if (!isLiveSupabase()) {
      const record: ErrorRedoTaskRecord = {
        id: makeId('ert'),
        teacher_id: input.teacherId ?? null,
        student_id: input.studentId,
        title: cleanTitle,
        track: input.track ?? 'toeic',
        teacher_note: input.teacherNote?.trim() || null,
        due_at: input.dueAt || null,
        shuffle_options: input.shuffleOptions,
        require_evidence: input.requireEvidence,
        listening_mask_mode: input.listeningMaskMode ?? 'exam_standard',
        allow_student_toggle_mask: input.allowStudentToggleMask ?? true,
        items: input.items,
        student_answers: {},
        score_correct: 0,
        score_total: input.items.length,
        workflow_status: 'assigned',
        completed_at: null,
        teacher_reviewed_at: null,
        created_at: now,
        updated_at: now,
      };
      const existing = loadDemoTasks();
      saveDemoTasks([record, ...existing]);
      return record;
    }

    const sb = getSupabaseClient()!;
    const insertRow = {
      ...(input.teacherId && UUID_RE.test(input.teacherId) ? { teacher_id: input.teacherId } : {}),
      student_id: input.studentId,
      title: cleanTitle,
      track: input.track ?? 'toeic',
      teacher_note: input.teacherNote?.trim() || null,
      due_at: input.dueAt || null,
      shuffle_options: input.shuffleOptions,
      require_evidence: input.requireEvidence,
      listening_mask_mode: input.listeningMaskMode ?? 'exam_standard',
      allow_student_toggle_mask: input.allowStudentToggleMask ?? true,
      items: input.items,
      student_answers: {},
      score_correct: 0,
      score_total: input.items.length,
      workflow_status: 'assigned',
    };

    let { data, error } = await sb
      .from('error_redo_tasks')
      .insert(insertRow)
      .select('*')
      .single();

    if (error && /(listening_mask_mode|allow_student_toggle_mask)/i.test(error.message)) {
      const {
        listening_mask_mode: _lm,
        allow_student_toggle_mask: _at,
        ...fallbackRow
      } = insertRow;
      const retry = await sb
        .from('error_redo_tasks')
        .insert(fallbackRow)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      throw new Error(
        error.message.includes('error_redo_tasks')
          ? 'Bảng error_redo_tasks chưa sẵn sàng trên Supabase. Vui lòng chạy migration 016_targeted_error_redo.sql.'
          : `Không thể giao bài làm lại câu yếu: ${error.message}`
      );
    }
    return normalizeTaskRow(data as Record<string, unknown>);
  },

  async fetchTeacherTasks(teacherId?: string | null): Promise<ErrorRedoTaskRecord[]> {
    if (!isLiveSupabase()) {
      return loadDemoTasks().sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    const sb = getSupabaseClient()!;
    let query = sb
      .from('error_redo_tasks')
      .select('*')
      .order('created_at', { ascending: false });
    if (teacherId && UUID_RE.test(teacherId)) {
      query = query.or(`teacher_id.eq.${teacherId},teacher_id.is.null`);
    }
    const { data, error } = await query;
    if (error) {
      console.warn('[errorRedoService.fetchTeacherTasks]', error.message);
      return [];
    }
    return (data ?? []).map((row) => normalizeTaskRow(row as Record<string, unknown>));
  },

  async fetchStudentTasks(studentId: string): Promise<ErrorRedoTaskRecord[]> {
    if (!studentId) return [];
    if (!isLiveSupabase()) {
      return loadDemoTasks()
        .filter((t) => t.student_id === studentId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_error_redo_tasks', {
      p_student_id: studentId,
    });
    if (!error && Array.isArray(data)) {
      return data.map((row) => normalizeTaskRow(row as Record<string, unknown>));
    }

    // Fallback nếu user là teacher đang preview bằng session authenticated
    const { data: rows, error: fallbackErr } = await sb
      .from('error_redo_tasks')
      .select('*')
      .eq('student_id', studentId)
      .order('created_at', { ascending: false });
    if (fallbackErr) {
      console.warn('[errorRedoService.fetchStudentTasks]', error?.message || fallbackErr.message);
      return [];
    }
    return (rows ?? []).map((row) => normalizeTaskRow(row as Record<string, unknown>));
  },

  async submitStudentTask(params: {
    taskId: string;
    studentId: string;
    answers: Record<string, TargetedRedoStudentAnswerEntry>;
    scoreCorrect: number;
    scoreTotal: number;
    isPreviewMode?: boolean;
  }): Promise<{
    task: ErrorRedoTaskRecord;
    upgradedCount: number;
    masteredErrorBankIds: string[];
  }> {
    const { taskId, studentId, answers, scoreCorrect, scoreTotal, isPreviewMode } = params;
    const nowIso = new Date().toISOString();

    // Bảo toàn tuyệt đối chế độ Preview (?mode=preview): Zero-Write
    if (isPreviewMode) {
      const demo = loadDemoTasks().find((t) => t.id === taskId);
      const baseTask: ErrorRedoTaskRecord = demo ?? {
        id: taskId,
        student_id: studentId,
        title: 'Xem thử bài Làm lại câu sai',
        track: 'toeic',
        shuffle_options: true,
        require_evidence: false,
        items: [],
        student_answers: answers,
        score_correct: scoreCorrect,
        score_total: scoreTotal,
        workflow_status: 'completed',
        completed_at: nowIso,
        created_at: nowIso,
      };
      return {
        task: {
          ...baseTask,
          student_answers: answers,
          score_correct: scoreCorrect,
          score_total: scoreTotal,
          workflow_status: 'completed',
          completed_at: nowIso,
        },
        upgradedCount: Object.values(answers).filter((a) => a.is_correct).length,
        masteredErrorBankIds: [],
      };
    }

    if (!isLiveSupabase()) {
      const existing = loadDemoTasks();
      let updatedTask: ErrorRedoTaskRecord | null = null;
      const next = existing.map((t) => {
        if (t.id !== taskId || t.student_id !== studentId) return t;
        updatedTask = {
          ...t,
          student_answers: answers,
          score_correct: scoreCorrect,
          score_total: scoreTotal,
          workflow_status: 'completed',
          completed_at: t.completed_at ?? nowIso,
          updated_at: nowIso,
        };
        return updatedTask;
      });
      if (!updatedTask) {
        throw new Error('Không tìm thấy phiếu làm lại câu yếu để nộp.');
      }
      saveDemoTasks(next);
      const masteredIds = creditDemoErrorBank(studentId, answers);
      const upgradedCount = Object.values(answers).filter((a) => a.is_correct).length;
      return {
        task: updatedTask,
        upgradedCount,
        masteredErrorBankIds: masteredIds,
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('submit_student_error_redo_task', {
      p_task_id: taskId,
      p_student_id: studentId,
      p_answers: answers,
      p_score_correct: scoreCorrect,
      p_score_total: scoreTotal,
    });

    if (error) {
      throw new Error(`Không thể nộp bài làm lại câu yếu: ${error.message}`);
    }

    const payload = (data ?? {}) as {
      task?: Record<string, unknown>;
      upgraded_count?: number;
      mastered_error_bank_ids?: string[];
    };

    if (!payload.task) {
      throw new Error('Máy chủ không trả kết quả bài làm lại câu yếu.');
    }

    return {
      task: normalizeTaskRow(payload.task),
      upgradedCount: Number(payload.upgraded_count ?? 0),
      masteredErrorBankIds: Array.isArray(payload.mastered_error_bank_ids)
        ? payload.mastered_error_bank_ids
        : [],
    };
  },

  async markTeacherReviewed(taskId: string): Promise<string> {
    const nowIso = new Date().toISOString();
    if (!isLiveSupabase()) {
      const next = loadDemoTasks().map((t) =>
        t.id === taskId ? { ...t, teacher_reviewed_at: nowIso, updated_at: nowIso } : t
      );
      saveDemoTasks(next);
      return nowIso;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('error_redo_tasks')
      .update({ teacher_reviewed_at: nowIso, updated_at: nowIso })
      .eq('id', taskId);
    if (error) {
      console.warn('[errorRedoService.markTeacherReviewed]', error.message);
    }
    return nowIso;
  },
};
