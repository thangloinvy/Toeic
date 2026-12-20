import { readAllPages } from '../pagedQuery';
import type {
  CreateErrorRedoTaskInput,
  ErrorRedoTaskRecord,
  TargetedRedoStudentAnswerEntry,
} from '../../types';
import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import { loadDemoStore } from '../domains/sharedRpcHelpers';

export const DEMO_ERROR_REDO_KEY = 'toeic_cbt_error_redo_demo_v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function formatErrorRedoCreateError(rawMessage: string): string {
  const msg = String(rawMessage || '').trim();
  if (
    /relation\s+["']?(?:public\.)?error_redo_tasks["']?\s+does not exist/i.test(msg) ||
    /could not find the table\s+['"]?(?:public\.)?error_redo_tasks['"]?/i.test(msg)
  ) {
    return 'Bảng error_redo_tasks chưa sẵn sàng trên Supabase. Vui lòng đồng bộ migration 054_repair_error_redo_tasks_and_reading_books.sql.';
  }
  if (
    /could not find the\s+['"][^'"]+['"]\s+column of\s+['"]?error_redo_tasks['"]?/i.test(msg) ||
    /column\s+["']?[^"'\s]+["']?\s+of relation\s+["']?error_redo_tasks["']?\s+does not exist/i.test(msg)
  ) {
    return `Cấu trúc bảng error_redo_tasks trên Supabase chưa đồng bộ (cần migration 054_repair_error_redo_tasks_and_reading_books.sql): ${msg}`;
  }
  return `Không thể giao bài làm lại câu yếu: ${msg || 'Lỗi không xác định'}`;
}

function normalizeTaskRow(row: Record<string, unknown>): ErrorRedoTaskRecord {
  return {
    id: String(row.id ?? ''),
    teacher_id: row.teacher_id ? String(row.teacher_id) : null,
    student_id: String(row.student_id ?? ''),
    title: String(row.title ?? 'Làm lại câu sai chọn lọc'),
    track: (row.track as ErrorRedoTaskRecord['track']) ?? 'toeic',
    teacher_note: row.teacher_note ? String(row.teacher_note) : null,
    due_at: row.due_at ? String(row.due_at) : null,
    shuffle_options: row.shuffle_options !== false,
    require_evidence: row.require_evidence !== false,
    listening_mask_mode:
      (row.listening_mask_mode as ErrorRedoTaskRecord['listening_mask_mode']) ?? 'exam_standard',
    allow_student_toggle_mask: row.allow_student_toggle_mask !== false,
    items: Array.isArray(row.items) ? (row.items as ErrorRedoTaskRecord['items']) : [],
    student_answers:
      row.student_answers && typeof row.student_answers === 'object' && !Array.isArray(row.student_answers)
        ? (row.student_answers as Record<string, TargetedRedoStudentAnswerEntry>)
        : {},
    score_correct: Number(row.score_correct ?? row.correct_count ?? 0),
    score_total: Number(row.score_total ?? row.total_count ?? (Array.isArray(row.items) ? row.items.length : 0)),
    workflow_status:
      (row.workflow_status as ErrorRedoTaskRecord['workflow_status']) ?? 'assigned',
    completed_at: row.completed_at
      ? String(row.completed_at)
      : row.submitted_at
        ? String(row.submitted_at)
        : null,
    teacher_reviewed_at: row.teacher_reviewed_at ? String(row.teacher_reviewed_at) : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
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
      const { loadDemoErrorRedoTasks, makeId, saveDemoErrorRedoTasks } = await loadDemoStore();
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
      const existing = loadDemoErrorRedoTasks();
      saveDemoErrorRedoTasks([record, ...existing]);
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
      throw new Error(formatErrorRedoCreateError(error.message));
    }
    return normalizeTaskRow(data as Record<string, unknown>);
  },

  async fetchTeacherTasks(teacherId?: string | null): Promise<ErrorRedoTaskRecord[]> {
    if (!isLiveSupabase()) {
      const { loadDemoErrorRedoTasks } = await loadDemoStore();
      return loadDemoErrorRedoTasks().sort((a, b) => b.created_at.localeCompare(a.created_at));
    }

    const sb = getSupabaseClient()!;
    let query = sb
      .from('error_redo_tasks')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false });
    if (teacherId && UUID_RE.test(teacherId)) {
      query = query.or(`teacher_id.eq.${teacherId},teacher_id.is.null`);
    }
    const { data, error } = await readAllPages(query.order('id'));
    if (error) {
      throw new Error(error.message);
    }
    return (data ?? []).map((row) => normalizeTaskRow(row as Record<string, unknown>));
  },

  async fetchStudentTasks(studentId: string): Promise<ErrorRedoTaskRecord[]> {
    if (!studentId) return [];
    if (!isLiveSupabase()) {
      const { demoFetchStudentErrorRedoTasks } = await loadDemoStore();
      return demoFetchStudentErrorRedoTasks(studentId);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_error_redo_tasks', {
      p_student_id: studentId,
    });
    if (error) {
      console.warn('[errorRedoService.fetchStudentTasks]', error.message);
      return [];
    }
    return Array.isArray(data)
      ? data.map((row) => normalizeTaskRow(row as Record<string, unknown>))
      : [];
  },

  async submitStudentTask(params: {
    taskId: string;
    studentId: string;
    answers: Record<string, TargetedRedoStudentAnswerEntry>;
    scoreCorrect: number;
    scoreTotal: number;
  }): Promise<{
    task: ErrorRedoTaskRecord;
    upgradedCount: number;
    masteredErrorBankIds: string[];
  }> {
    const { taskId, studentId, answers } = params;

    if (!isLiveSupabase()) {
      const { demoSubmitStudentErrorRedoTask } = await loadDemoStore();
      return demoSubmitStudentErrorRedoTask({
        taskId,
        studentId,
        answers,
      });
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('submit_student_error_redo_task', {
      p_task_id: taskId,
      p_student_id: studentId,
      p_answers: answers,
    });

    if (error) {
      throw new Error(`Không thể nộp bài làm lại câu yếu: ${error.message}`);
    }

    const payload = (data ?? {}) as {
      task?: Record<string, unknown>;
      items?: unknown[];
      upgraded_count?: number;
      mastered_error_bank_ids?: string[];
    };

    if (!payload.task) {
      throw new Error('Máy chủ không trả kết quả bài làm lại câu yếu.');
    }

    const normalizedTask = normalizeTaskRow({
      ...payload.task,
      items: Array.isArray(payload.items) ? payload.items : payload.task.items,
    });

    return {
      task: normalizedTask,
      upgradedCount: Number(payload.upgraded_count ?? 0),
      masteredErrorBankIds: Array.isArray(payload.mastered_error_bank_ids)
        ? payload.mastered_error_bank_ids
        : [],
    };
  },

  async markTeacherReviewed(taskId: string): Promise<string> {
    const nowIso = new Date().toISOString();
    if (!isLiveSupabase()) {
      const { loadDemoErrorRedoTasks, saveDemoErrorRedoTasks } = await loadDemoStore();
      const next = loadDemoErrorRedoTasks().map((t) =>
        t.id === taskId ? { ...t, teacher_reviewed_at: nowIso, updated_at: nowIso } : t
      );
      saveDemoErrorRedoTasks(next);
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

  async deleteTask(taskId: string): Promise<void> {
    if (!isLiveSupabase()) {
      const { loadDemoErrorRedoTasks, saveDemoErrorRedoTasks } = await loadDemoStore();
      saveDemoErrorRedoTasks(loadDemoErrorRedoTasks().filter((t) => t.id !== taskId));
      return;
    }

    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('error_redo_tasks')
      .delete()
      .eq('id', taskId);
    if (error) {
      throw new Error(`Không thể thu hồi phiếu làm lại câu sai: ${error.message}`);
    }
  },
};
