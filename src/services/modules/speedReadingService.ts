import {
  DEFAULT_ENABLED_MODES,
  DEFAULT_PACER_CONFIG,
  SpeedReadingAttemptContext,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentSpeedReadingHubPayload,
  UpsertSpeedReadingTaskInput,
} from '../../types';
import { calculateWpm, countEnglishWords } from '../../utils/speedReadingEngine';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

const SAMPLE_PASSAGE = `Urban vertical farming has evolved from an experimental concept into a practical solution for crowded cities. By stacking crops indoors under precision LED lighting, modern farms use up to 95 percent less water than traditional open fields. Moreover, growing leafy greens inside vacant warehouses cuts transportation distances from thousands of kilometers to just a few city blocks.

Critics still point out that high electricity costs limit which crops are profitable. For instance, wheat and rice require too much energy per calorie to grow indoors. However, engineers are rapidly pairing vertical farms with solar microgrids and waste heat from nearby data centers. In Singapore, a rooftop facility already supplies fresh herbs to forty local supermarkets year-round, proving that clean urban agriculture can scale efficiently when energy and logistics align.`;

export const SAMPLE_SPEED_READING_TASKS: SpeedReadingTaskRecord[] = [
  {
    id: 'sample-sr-1',
    title: 'Urban Vertical Farming & Sustainable Cities',
    topic: 'Environment & Urban Innovation',
    cefr_level: 'B2',
    track: 'ielts',
    status: 'published',
    passage_text: SAMPLE_PASSAGE,
    word_count: countEnglishWords(SAMPLE_PASSAGE),
    custom_chunks: null,
    enabled_modes: { ...DEFAULT_ENABLED_MODES },
    pacer_config: { ...DEFAULT_PACER_CONFIG },
    comprehension_questions: [
      {
        id: 'sq-1',
        question: 'What is the main advantage of indoor vertical farms mentioned in paragraph 1?',
        options: {
          A: 'They eliminate the need for lighting completely.',
          B: 'They reduce water usage dramatically and shorten food transport.',
          C: 'They can produce rice cheaper than open fields.',
          D: 'They only operate during summer months.',
        },
        correct_option: 'B',
        explanation: 'Đoạn 1 nêu nông trại thẳng đứng tiết kiệm tới 95% nước và rút ngắn quãng đường vận chuyển xuống vài dãy phố.',
      },
      {
        id: 'sq-2',
        question: 'Why are wheat and rice currently unsuitable for indoor farming?',
        options: {
          A: 'They require too much electricity per calorie produced.',
          B: 'Supermarkets prefer imported grains.',
          C: 'LED lighting damages grain roots.',
          D: 'Warehouses lack enough rooftop space.',
        },
        correct_option: 'A',
        explanation: 'Đoạn 2 nêu rõ: "wheat and rice require too much energy per calorie to grow indoors."',
      },
      {
        id: 'sq-3',
        question: 'How are engineers addressing high power consumption?',
        options: {
          A: 'By banning LED lights in warehouses.',
          B: 'By moving farms back to rural valleys.',
          C: 'By combining solar microgrids and waste heat from data centers.',
          D: 'By watering crops less frequently.',
        },
        correct_option: 'C',
        explanation: 'Kỹ sư đang kết hợp lưới điện mặt trời mini và nhiệt thải từ trung tâm dữ liệu gần đó.',
      },
    ],
    scan_items: [
      {
        id: 'scan-1',
        prompt: 'Tìm câu chứa con số phần trăm nước được tiết kiệm nhờ nông trại thẳng đứng.',
        target_sentence_index: 1,
        time_limit_seconds: 20,
        explanation: 'Câu thứ 2: "...use up to 95 percent less water than traditional open fields."',
      },
      {
        id: 'scan-2',
        prompt: 'Tìm câu nêu ví dụ thành phố Singapore đang cung cấp rau thơm cho 40 siêu thị.',
        target_sentence_index: 6,
        time_limit_seconds: 20,
        explanation: 'Câu cuối cùng nhắc tới Singapore và forty local supermarkets.',
      },
    ],
    target_class_ids: [],
    assigned_student_ids: ['stu-01'],
    allow_self_practice: true,
    due_at: null,
    created_at: new Date().toISOString(),
  },
];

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

export interface SubmitSpeedReadingAttemptParams {
  pinCode: string;
  task: SpeedReadingTaskRecord;
  studentId: string;
  attemptContext: SpeedReadingAttemptContext;
  pacerMaxWpm?: number | null;
  readingSeconds?: number | null;
  comprehensionCorrect: number;
  comprehensionTotal: number;
  scanCorrect: number;
  scanTotal: number;
  scanAvgSeconds: number;
  tabSwitchCount: number;
}

export const speedReadingService = {
  async fetchTeacherTasks(teacherId: string): Promise<SpeedReadingTaskRecord[]> {
    if (!isLiveSupabase()) {
      return SAMPLE_SPEED_READING_TASKS;
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const { data, error } = await sb
      .from('speed_reading_tasks')
      .select('*')
      .eq('teacher_id', authTeacherId)
      .order('created_at', { ascending: false });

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
      .select('*, speed_reading_tasks(title)')
      .order('created_at', { ascending: true });

    if (studentId) {
      query = query.eq('student_id', studentId);
    }

    const { data, error } = await query;
    if (error) {
      if (/relation .* does not exist|schema cache/i.test(error.message)) {
        return [];
      }
      throw new Error(
        formatPermissionError(error.message, 'Không tải được lịch sử Đọc nhanh.')
      );
    }

    return (data ?? []).map((row) => {
      const joined = row as SpeedReadingAttemptRecord & {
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
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentSpeedReadingHubPayload> {
    const effectivePin = options?.isPreview
      ? pinCode.trim()
      : pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    if (!isLiveSupabase()) {
      const { loadDemoSnapshot } = await import('../demoStore');
      const snap = loadDemoSnapshot();
      const cleanPin = effectivePin.toUpperCase();
      const stu =
        (options?.studentId
          ? snap.students.find((s) => s.id === options.studentId)
          : undefined) ??
        snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
      const stuId = stu?.id ?? options?.studentId ?? '';
      const clsSet = new Set(
        (snap.classMembers ?? [])
          .filter((cm) => cm.student_id === stuId)
          .map((cm) => cm.class_id)
      );
      const assigned = SAMPLE_SPEED_READING_TASKS.filter(
        (t) =>
          t.status === 'published' &&
          ((t.assigned_student_ids ?? []).includes(stuId) ||
            (t.target_class_ids ?? []).some((cid) => clsSet.has(cid)))
      );
      return {
        student: {
          id: stuId || 'demo-student',
          name: stu?.name ?? 'Học sinh Demo',
          is_demo_account: stu?.is_demo_account ?? true,
        },
        assigned_tasks: assigned,
        self_practice_tasks: assigned,
        attempts: [],
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } =
      options?.isPreview && options.studentId
        ? await sb.rpc('get_teacher_speed_reading_preview', {
            p_student_id: options.studentId,
          })
        : await sb.rpc('get_student_speed_reading_hub', {
            p_pin_code: effectivePin,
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
    params: SubmitSpeedReadingAttemptParams,
    options?: { isPreview?: boolean }
  ): Promise<SpeedReadingAttemptRecord> {
    const readingSec =
      typeof params.readingSeconds === 'number' && params.readingSeconds > 0
        ? Number(params.readingSeconds.toFixed(2))
        : null;
    const { wpm, isSuspicious } =
      readingSec !== null
        ? calculateWpm(params.task.word_count, readingSec)
        : { wpm: null as number | null, isSuspicious: false };
    const compPct =
      params.comprehensionTotal > 0
        ? Math.round((params.comprehensionCorrect / params.comprehensionTotal) * 1000) / 10
        : 0;

    // Zero-Write guarantee in Teacher Preview mode (?mode=preview) or offline sandbox
    if (options?.isPreview || !isLiveSupabase()) {
      return {
        id: `preview-${Date.now()}`,
        task_id: params.task.id,
        student_id: params.studentId,
        attempt_context: params.attemptContext,
        pacer_max_wpm: params.pacerMaxWpm ?? null,
        reading_seconds: readingSec,
        wpm_score: wpm,
        is_suspicious_wpm: isSuspicious,
        comprehension_correct: params.comprehensionCorrect,
        comprehension_total: params.comprehensionTotal,
        comprehension_pct: compPct,
        scan_correct: params.scanCorrect,
        scan_total: params.scanTotal,
        scan_avg_seconds: Number(params.scanAvgSeconds.toFixed(2)),
        tab_switch_count: params.tabSwitchCount,
        created_at: new Date().toISOString(),
        task_title: params.task.title,
      };
    }

    const sb = getSupabaseClient()!;
    const effectivePin =
      params.pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    const { data, error } = await sb.rpc('submit_speed_reading_attempt', {
      p_pin_code: effectivePin,
      p_task_id: params.task.id,
      p_attempt_context: params.attemptContext,
      p_pacer_max_wpm: params.pacerMaxWpm ?? null,
      p_reading_seconds: readingSec,
      p_comprehension_correct: params.comprehensionCorrect,
      p_comprehension_total: params.comprehensionTotal,
      p_scan_correct: params.scanCorrect,
      p_scan_total: params.scanTotal,
      p_scan_avg_seconds: Number(params.scanAvgSeconds.toFixed(2)),
      p_tab_switch_count: params.tabSwitchCount,
    });

    if (error || !data) {
      throw new Error(error?.message || 'Không thể lưu kết quả Đọc nhanh.');
    }

    return data as SpeedReadingAttemptRecord;
  },
};
