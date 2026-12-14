import { readAllPages } from '../pagedQuery';
import type {
  CreateErrorRedoTaskInput,
  ErrorRedoTaskRecord,
  TargetedRedoStudentAnswerEntry,
} from '../../types';
import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import {
  DEMO_ERROR_REDO_KEY,
  demoFetchStudentErrorRedoTasks,
  demoSubmitStudentErrorRedoTask,
  gradeTargetedRedoItemsLocally,
  loadDemoErrorRedoTasks,
  makeId,
  normalizeDemoErrorRedoTaskRow,
  saveDemoErrorRedoTasks,
} from '../demoStore';

export { DEMO_ERROR_REDO_KEY, gradeTargetedRedoItemsLocally };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const normalizeTaskRow = normalizeDemoErrorRedoTaskRow;
const loadDemoTasks = loadDemoErrorRedoTasks;
const saveDemoTasks = saveDemoErrorRedoTasks;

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
          ? 'Bảng error_redo_tasks chưa sẵn sàng trên Supabase. Vui lòng chạy migration 017_targeted_error_redo.sql.'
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
