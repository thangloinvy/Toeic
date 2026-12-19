import { readAllPages } from '../pagedQuery';
import {
  DEFAULT_ENABLED_MODES,
  DEFAULT_PACER_CONFIG,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentSpeedReadingHubPayload,
  UpsertSpeedReadingTaskInput,
} from '../../types';
import { countEnglishWords } from '../../utils/speedReadingEngine';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import type { SubmitSpeedReadingAttemptParams } from '../demoStore';
import { loadDemoStore } from '../domains/sharedRpcHelpers';
import { getSupabaseClient, isLiveSupabaseMode as isLiveSupabase } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

export type { SubmitSpeedReadingAttemptParams };

function normalizeTaskRow(row: SpeedReadingTaskRecord): SpeedReadingTaskRecord {
  const passage = row.passage_text ?? '';
  return {
    ...row,
    word_count: row.word_count > 0 ? row.word_count : countEnglishWords(passage),
    enabled_modes: row.enabled_modes ?? { ...DEFAULT_ENABLED_MODES },
    pacer_config: row.pacer_config ?? { ...DEFAULT_PACER_CONFIG },
    comprehension_questions: Array.isArray(row.comprehension_questions)
      ? row.comprehension_questions
      : [],
    scan_items: Array.isArray(row.scan_items) ? row.scan_items : [],
    target_class_ids: Array.isArray(row.target_class_ids) ? row.target_class_ids : [],
    assigned_student_ids: Array.isArray(row.assigned_student_ids)
      ? row.assigned_student_ids
      : [],
  };
}

export const speedReadingService = {
  async fetchTeacherTasks(teacherId: string): Promise<SpeedReadingTaskRecord[]> {
    if (!isLiveSupabase()) {
      const { DEMO_SPEED_READING_TASKS } = await loadDemoStore();
      return DEMO_SPEED_READING_TASKS;
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const { data, error } = await readAllPages(sb
      .from('speed_reading_tasks')
      .select('*', { count: 'exact' })
      .eq('teacher_id', authTeacherId)
      .order('created_at', { ascending: false }).order('id'));

    if (error) {
      if (/relation .* does not exist|schema cache/i.test(error.message)) {
        return [];
      }
      throw new Error(formatPermissionError(error.message, 'Không tải được danh sách bài Đọc nhanh.'));
    }

    return ((data ?? []) as SpeedReadingTaskRecord[]).map(normalizeTaskRow);
  },

  async upsertTask(
    teacherId: string,
    input: UpsertSpeedReadingTaskInput
  ): Promise<SpeedReadingTaskRecord> {
    const wordCount = countEnglishWords(input.passage_text);

    if (!isLiveSupabase()) {
      throw new Error(
        'Vui lòng kết nối Supabase Live và chạy migration 002_speed_reading_lab.sql để lưu bài Đọc nhanh.'
      );
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      title: input.title.trim(),
      topic: input.topic.trim(),
      cefr_level: input.cefr_level,
      track: input.track,
      status: input.status,
      passage_text: input.passage_text.trim(),
      word_count: wordCount,
      custom_chunks:
        input.custom_chunks && input.custom_chunks.length > 0
          ? input.custom_chunks
          : null,
      enabled_modes: input.enabled_modes,
      pacer_config: input.pacer_config,
      comprehension_questions: input.comprehension_questions,
      scan_items: input.scan_items,
      target_class_ids: input.target_class_ids,
      assigned_student_ids: input.assigned_student_ids,
      allow_self_practice: input.allow_self_practice,
      due_at: input.due_at || null,
    };

    if (input.id) {
      const { data, error } = await sb
        .from('speed_reading_tasks')
        .update(payload)
        .eq('id', input.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(
          formatPermissionError(error?.message, 'Không thể cập nhật bài Đọc nhanh.')
        );
      }
      return normalizeTaskRow(data as SpeedReadingTaskRecord);
    }

    const { data, error } = await sb
      .from('speed_reading_tasks')
      .insert(payload)
      .select()
      .single();
    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể tạo bài Đọc nhanh mới.')
      );
    }
    return normalizeTaskRow(data as SpeedReadingTaskRecord);
  },

  async deleteTask(taskId: string): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb
      .from('speed_reading_tasks')
      .delete()
      .eq('id', taskId);
    if (error) {
      throw new Error(formatPermissionError(error.message, 'Không thể xóa bài Đọc nhanh.'));
    }
  },

  async fetchTeacherAttempts(studentId?: string): Promise<SpeedReadingAttemptRecord[]> {
    if (!isLiveSupabase()) {
      return [];
    }
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    let query = sb
      .from('speed_reading_attempts')
      .select('*, speed_reading_tasks(title)', { count: 'exact' })
      .order('created_at', { ascending: true });

    if (studentId) {
      query = query.eq('student_id', studentId);
    }

    const { data, error } = await readAllPages(query.order('id'));
    if (error) {
      if (/relation .* does not exist|schema cache/i.test(error.message)) {
        return [];
      }
      throw new Error(
        formatPermissionError(error.message, 'Không tải được lịch sử Đọc nhanh.')
      );
    }

    return (data ?? []).map((row) => {
      const joined = row as unknown as SpeedReadingAttemptRecord & {
        speed_reading_tasks?: { title?: string } | null;
      };
      return {
        ...joined,
        task_title: joined.speed_reading_tasks?.title ?? joined.task_title,
      };
    });
  },

  async getStudentSpeedReadingHub(
    pinCode: string,
    options?: { studentId?: string | null }
  ): Promise<StudentSpeedReadingHubPayload> {
    const savedSession = getSavedStudentSessionSync();
    const effectivePin = pinCode.trim() || savedSession?.pin || '';
    if (!isLiveSupabase()) {
      const { demoGetStudentSpeedReadingHub } = await loadDemoStore();
      return demoGetStudentSpeedReadingHub(effectivePin, {
        studentId: options?.studentId,
      });
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_speed_reading_hub', {
      p_pin_code: effectivePin || null,
      p_student_id: options?.studentId ?? savedSession?.studentId ?? null,
    });

    if (error) {
      if (/function .* does not exist|schema cache/i.test(error.message)) {
        return {
          student: {
            id: options?.studentId ?? '',
            name: '',
          },
          assigned_tasks: [],
          self_practice_tasks: [],
          attempts: [],
        };
      }
      throw new Error(error.message);
    }

    const raw = (data ?? {}) as Partial<StudentSpeedReadingHubPayload>;
    return {
      student: raw.student ?? { id: options?.studentId ?? '', name: '' },
      assigned_tasks: (raw.assigned_tasks ?? []).map(normalizeTaskRow),
      self_practice_tasks: (raw.self_practice_tasks ?? []).map(normalizeTaskRow),
      attempts: raw.attempts ?? [],
    };
  },

  async submitAttempt(
    params: SubmitSpeedReadingAttemptParams
  ): Promise<SpeedReadingAttemptRecord> {
    if (!isLiveSupabase()) {
      const { demoSubmitSpeedReadingAttempt } = await loadDemoStore();
      return demoSubmitSpeedReadingAttempt(params);
    }

    const readingSec =
      typeof params.readingSeconds === 'number' &&
      Number.isFinite(params.readingSeconds) &&
      params.readingSeconds > 0
        ? Number(params.readingSeconds.toFixed(2))
        : null;
    const pacerMax =
      typeof params.pacerMaxWpm === 'number' &&
      Number.isFinite(params.pacerMaxWpm) &&
      params.pacerMaxWpm > 0
        ? Math.round(params.pacerMaxWpm)
        : null;
    const sb = getSupabaseClient()!;
    const savedSession = getSavedStudentSessionSync();
    const effectivePin = params.pinCode.trim() || savedSession?.pin || '';
    const computedAvgSec =
      params.scanAnswers && params.scanAnswers.length > 0
        ? params.scanAnswers.reduce((s, r) => s + Math.max(0, r.reaction_sec), 0) /
          params.scanAnswers.length
        : (params.scanAvgSeconds ?? 0);
    const safeAvgSec = Number.isFinite(computedAvgSec) ? Number(computedAvgSec.toFixed(2)) : 0;

    const { data, error } = await sb.rpc('submit_speed_reading_attempt', {
      p_task_id: params.task.id,
      p_pin_code: effectivePin || undefined,
      p_student_id: params.studentId || savedSession?.studentId || undefined,
      p_attempt_context: params.attemptContext,
      p_pacer_max_wpm: pacerMax ?? undefined,
      p_reading_seconds: readingSec ?? undefined,
      p_quiz_answers: params.quizAnswers ?? {},
      p_scan_answers: params.scanAnswers ?? [],
      p_scan_avg_seconds: safeAvgSec,
      p_tab_switch_count: Math.max(0, Math.round(params.tabSwitchCount || 0)),
    });

    if (error || !data) {
      throw new Error(error?.message || 'Không thể lưu kết quả Đọc nhanh.');
    }

    const row = data as unknown as SpeedReadingAttemptRecord;
    return {
      ...row,
      wpm_score:
        row.wpm_score !== null && row.wpm_score !== undefined
          ? Number(row.wpm_score)
          : null,
      pacer_max_wpm:
        row.pacer_max_wpm !== null && row.pacer_max_wpm !== undefined
          ? Number(row.pacer_max_wpm)
          : null,
      reading_seconds:
        row.reading_seconds !== null && row.reading_seconds !== undefined
          ? Number(row.reading_seconds)
          : null,
    };
  },

  /**
   * Lấy các mẫu tốc độ đọc (reading_wpm) gần nhất từ Đọc mở rộng cho Giáo viên
   * để gợi ý tốc độ khởi đầu Pacer khi soạn bài Đọc nhanh.
   */
  async fetchTeacherReadingWpmSamples(
    teacherId: string
  ): Promise<Array<{ student_id: string; reading_wpm: number }>> {
    if (!isLiveSupabase()) {
      return [];
    }
    const sb = getSupabaseClient()!;
    try {
      await resolveAuthenticatedTeacherId(sb, teacherId);
      const { data, error } = await sb
        .from('reading_submissions')
        .select('student_id, reading_wpm')
        .gt('reading_wpm', 0)
        .order('updated_at', { ascending: false })
        .limit(200);
      if (error || !data) return [];
      return (data as Array<{ student_id?: string; reading_wpm?: number }>)
        .filter(
          (row) =>
            Boolean(row.student_id) &&
            typeof row.reading_wpm === 'number' &&
            row.reading_wpm >= 40 &&
            row.reading_wpm <= 500
        )
        .map((row) => ({
          student_id: row.student_id as string,
          reading_wpm: row.reading_wpm as number,
        }));
    } catch {
      return [];
    }
  },

  /**
   * Lấy lịch sử WPM của chính học sinh (gộp Speed Lab + Đọc mở rộng) qua RPC 071.
   * An toàn nếu migration 071 chưa chạy (trả mảng rỗng để fallback CEFR).
   */
  async getStudentReadingWpmBaseline(
    pinCode: string,
    studentId?: string | null
  ): Promise<{ speedReadingWpms: number[]; extensiveReadingWpms: number[] }> {
    if (!isLiveSupabase()) {
      return { speedReadingWpms: [], extensiveReadingWpms: [] };
    }
    try {
      const sb = getSupabaseClient()!;
      const savedSession = getSavedStudentSessionSync();
      const effectivePin = pinCode.trim() || savedSession?.pin || '';
      const { data, error } = await sb.rpc('get_student_reading_wpm_baseline', {
        p_pin_code: effectivePin || undefined,
        p_student_id: studentId ?? savedSession?.studentId ?? undefined,
      });
      if (error || !data || typeof data !== 'object') {
        return { speedReadingWpms: [], extensiveReadingWpms: [] };
      }
      const raw = data as {
        speed_reading_wpms?: unknown;
        extensive_reading_wpms?: unknown;
      };
      const toNums = (arr: unknown): number[] =>
        Array.isArray(arr)
          ? arr.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 40 && n <= 500)
          : [];
      return {
        speedReadingWpms: toNums(raw.speed_reading_wpms),
        extensiveReadingWpms: toNums(raw.extensive_reading_wpms),
      };
    } catch {
      return { speedReadingWpms: [], extensiveReadingWpms: [] };
    }
  },
};
