import {
  SpeakingAttemptRecord,
  SpeakingPromptsPayload,
  SpeakingRubricScores,
  SpeakingSourceType,
  SpeakingSubmissionRecord,
  SpeakingTaskMode,
  SpeakingTaskRecord,
  SpeakingTaskStatus,
  SpeakingTimestampNote,
  SpeakingTrack,
  SpeakingWorkflowStatus,
  StudentSpeakingHubPayload,
  StudentSpeakingTaskDetailPayload,
} from '../../types';
import {
  assertValidSpeakingUrl,
  computeIeltsSpeakingOverallBand,
  detectSpeakingSourceType,
} from '../../utils/speakingMediaResolver';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export const SAMPLE_SPEAKING_TASKS: SpeakingTaskRecord[] = [
  {
    id: 'sample-spk-ielts-p2',
    title: 'IELTS Speaking Part 2 · Describe a useful skill you learned',
    track: 'ielts',
    task_mode: 'ielts_part2',
    status: 'published',
    prompts: {
      topic: 'Describe a practical skill that you learned recently (e.g., cooking, public speaking, or time management).',
      cue_points: [
        'What the skill is and when you learned it',
        'How you learned it (who taught you or which tools you used)',
        'Why this skill is useful in your study or daily life',
        'And explain how you felt when you finally mastered the basics',
      ],
    },
    prep_seconds: 60,
    speaking_seconds: 120,
    model_audio_url: null,
    reference_script:
      'One practical skill that has truly transformed my daily routine is time blocking. I picked it up about six months ago when I felt overwhelmed by university deadlines...',
    external_practice_tool_url: null,
    show_script_before_submit: true,
    target_vocab_phrases: [
      'transform my daily routine',
      'feel overwhelmed by',
      'gain a sense of accomplishment',
      'in the long run',
    ],
    target_class_ids: ['cls-phuc-ngoc'],
    assigned_student_ids: ['stu-03'],
    due_at: null,
    created_at: new Date().toISOString(),
  },
  {
    id: 'sample-spk-432',
    title: 'Fluency 4/3/2 · Talking About Your Favorite Hobby',
    track: 'communication',
    task_mode: 'fluency_432',
    status: 'published',
    prompts: {
      topic:
        'Luyện nói liên hoàn 4 phút → 3 phút → 2 phút cùng 1 chủ đề: "Describe a hobby that helps you recharge after a long week."',
      cue_points: [
        'Vòng 1 (4 phút): Nói đủ ý, không lo sai ngữ pháp',
        'Vòng 2 (3 phút): Lược bỏ ngập ngừng (um/uh), giữ đủ thông tin',
        'Vòng 3 (2 phút): Nói nhanh, tự nhiên và nhấn trọng âm từ khóa',
      ],
    },
    prep_seconds: 30,
    speaking_seconds: 240,
    model_audio_url: null,
    reference_script: null,
    external_practice_tool_url: null,
    show_script_before_submit: true,
    target_vocab_phrases: ['unwind after work', 'recharge my batteries'],
    target_class_ids: ['cls-phuc-ngoc'],
    assigned_student_ids: ['stu-03'],
    due_at: null,
    created_at: new Date().toISOString(),
  },
];

export interface UpsertSpeakingTaskInput {
  id?: string;
  title: string;
  track: SpeakingTrack;
  task_mode: SpeakingTaskMode;
  status: SpeakingTaskStatus;
  prompts: SpeakingPromptsPayload;
  prep_seconds: number;
  speaking_seconds: number;
  model_audio_url?: string | null;
  reference_script?: string | null;
  external_practice_tool_url?: string | null;
  show_script_before_submit: boolean;
  target_vocab_phrases: string[];
  target_class_ids: string[];
  assigned_student_ids: string[];
  due_at?: string | null;
}

export const speakingService = {
  async fetchTeacherSpeakingWorkspace(teacherId: string): Promise<{
    tasks: SpeakingTaskRecord[];
    submissions: SpeakingSubmissionRecord[];
  }> {
    if (!isLiveSupabase()) {
      return {
        tasks: SAMPLE_SPEAKING_TASKS,
        submissions: [],
      };
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const { data: taskData, error: taskErr } = await sb
      .from('speaking_tasks')
      .select('*')
      .eq('teacher_id', authTeacherId)
      .order('created_at', { ascending: false });

    if (taskErr) {
      const msg = taskErr.message || '';
      if (
        /relation .* does not exist|schema cache/i.test(msg)
      ) {
        return { tasks: [], submissions: [] };
      }
      throw new Error(
        formatPermissionError(msg, 'Không tải được dữ liệu Speaking.')
      );
    }

    const tasks = (taskData ?? []) as SpeakingTaskRecord[];
    const taskIds = tasks.map((t) => t.id);
    let submissions: SpeakingSubmissionRecord[] = [];
    if (taskIds.length > 0) {
      const { data: subData, error: subErr } = await sb
        .from('speaking_submissions')
        .select('*')
        .in('task_id', taskIds)
        .order('updated_at', { ascending: false });
      if (subErr) {
        throw new Error(
          formatPermissionError(subErr.message, 'Không tải được bài nộp Speaking.')
        );
      }
      if (Array.isArray(subData)) {
        submissions = subData as SpeakingSubmissionRecord[];
      }
    }

    return { tasks, submissions };
  },

  async fetchStudentSpeakingSubmissions(
    studentId: string
  ): Promise<SpeakingSubmissionRecord[]> {
    if (!isLiveSupabase() || !studentId) return [];
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { data, error } = await sb
      .from('speaking_submissions')
      .select('*')
      .eq('student_id', studentId)
      .order('updated_at', { ascending: false });

    if (error) return [];
    return (data ?? []) as SpeakingSubmissionRecord[];
  },

  async upsertTask(
    teacherId: string,
    input: UpsertSpeakingTaskInput
  ): Promise<SpeakingTaskRecord> {
    const cleanModelUrl = assertValidSpeakingUrl(input.model_audio_url, {
      allowEmpty: true,
    });
    const cleanExternalUrl = assertValidSpeakingUrl(
      input.external_practice_tool_url,
      { allowEmpty: true }
    );

    if (!isLiveSupabase()) {
      throw new Error(
        'Chế độ lưu đề Speaking & Shadowing yêu cầu kết nối Supabase Live.'
      );
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      title: input.title.trim(),
      track: input.track,
      task_mode: input.task_mode,
      status: input.status,
      prompts: input.prompts ?? {},
      prep_seconds: Math.max(0, Math.round(input.prep_seconds)),
      speaking_seconds: Math.max(10, Math.round(input.speaking_seconds)),
      model_audio_url: cleanModelUrl,
      reference_script: input.reference_script?.trim() || null,
      external_practice_tool_url: cleanExternalUrl,
      show_script_before_submit: Boolean(input.show_script_before_submit),
      target_vocab_phrases: (input.target_vocab_phrases ?? [])
        .map((s) => s.trim())
        .filter(Boolean),
      target_class_ids: input.target_class_ids ?? [],
      assigned_student_ids: input.assigned_student_ids ?? [],
      due_at: input.due_at || null,
    };

    if (input.id && !input.id.startsWith('sample-')) {
      const { data, error } = await sb
        .from('speaking_tasks')
        .update(payload)
        .eq('id', input.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(
          formatPermissionError(error?.message, 'Không thể cập nhật đề Speaking.')
        );
      }
      return data as SpeakingTaskRecord;
    }

    const { data, error } = await sb
      .from('speaking_tasks')
      .insert(payload)
      .select()
      .single();
    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể tạo đề Speaking.')
      );
    }
    return data as SpeakingTaskRecord;
  },

  async deleteTask(taskId: string): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb.from('speaking_tasks').delete().eq('id', taskId);
    if (error) {
      throw new Error(formatPermissionError(error.message, 'Không thể xóa đề Speaking.'));
    }
  },

  async attachZaloOrExternalSubmission(params: {
    taskId: string;
    studentId: string;
    recordingUrl: string;
    sourceType?: SpeakingSourceType;
    externalScorePct?: number | null;
    resultScreenshotUrl?: string | null;
    studentNote?: string | null;
  }): Promise<SpeakingSubmissionRecord> {
    const cleanUrl = assertValidSpeakingUrl(params.recordingUrl, {
      allowEmpty: false,
    })!;
    const cleanSs = assertValidSpeakingUrl(params.resultScreenshotUrl, {
      allowEmpty: true,
    });

    if (!isLiveSupabase()) {
      throw new Error('Gắn bài nộp Zalo yêu cầu kết nối Supabase Live.');
    }

    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { data: existing } = await sb
      .from('speaking_submissions')
      .select('*')
      .eq('task_id', params.taskId)
      .eq('student_id', params.studentId)
      .maybeSingle();

    const existingSub = existing as SpeakingSubmissionRecord | null;
    const prevAttempts = Array.isArray(existingSub?.attempts)
      ? existingSub.attempts
      : [];
    const nextAttempt: SpeakingAttemptRecord = {
      attempt_number: prevAttempts.length + 1,
      submitted_at: new Date().toISOString(),
      submitted_by: 'teacher_zalo_upload',
      recording_url: cleanUrl,
      source_type: params.sourceType ?? detectSpeakingSourceType(cleanUrl),
      external_score_pct:
        typeof params.externalScorePct === 'number'
          ? params.externalScorePct
          : null,
      result_screenshot_url: cleanSs,
      student_note: params.studentNote?.trim() || null,
    };

    const nextAttempts = [...prevAttempts, nextAttempt];
    const nowIso = new Date().toISOString();

    if (existingSub) {
      const { data, error } = await sb
        .from('speaking_submissions')
        .update({
          workflow_status: 'submitted_pending' as SpeakingWorkflowStatus,
          attempts: nextAttempts,
          latest_recording_url: cleanUrl,
          latest_submitted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', existingSub.id)
        .select()
        .single();
      if (error || !data) {
        throw new Error(error?.message || 'Không thể cập nhật lượt nộp Zalo.');
      }
      return data as SpeakingSubmissionRecord;
    }

    const { data, error } = await sb
      .from('speaking_submissions')
      .insert({
        task_id: params.taskId,
        student_id: params.studentId,
        workflow_status: 'submitted_pending' as SpeakingWorkflowStatus,
        attempts: nextAttempts,
        latest_recording_url: cleanUrl,
        latest_submitted_at: nowIso,
        timestamp_notes: [],
        rubric_scores: {},
        teacher_overall_feedback: '',
        updated_at: nowIso,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Không thể lưu bài nộp Zalo.');
    }
    return data as SpeakingSubmissionRecord;
  },

  async saveTeacherSpeakingGrading(params: {
    submissionId: string;
    timestampNotes: SpeakingTimestampNote[];
    rubricScores: SpeakingRubricScores;
    teacherOverallFeedback: string;
    modelAnswerUpgrade?: string | null;
    outcome: 'completed' | 'needs_redo';
  }): Promise<SpeakingSubmissionRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Lưu kết quả chấm Speaking yêu cầu kết nối Supabase Live.');
    }

    const computedBand = computeIeltsSpeakingOverallBand(params.rubricScores);
    const mergedScores: SpeakingRubricScores = {
      ...params.rubricScores,
      ...(typeof params.rubricScores.overall_band === 'number'
        ? { overall_band: params.rubricScores.overall_band }
        : typeof computedBand === 'number'
          ? { overall_band: computedBand }
          : {}),
    };

    const sortedNotes = [...params.timestampNotes].sort(
      (a, b) => a.second_mark - b.second_mark
    );

    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('speaking_submissions')
      .update({
        workflow_status: params.outcome,
        timestamp_notes: sortedNotes,
        rubric_scores: mergedScores,
        teacher_overall_feedback: params.teacherOverallFeedback.trim(),
        model_answer_upgrade: params.modelAnswerUpgrade?.trim() || null,
        graded_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', params.submissionId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể lưu điểm Speaking.')
      );
    }
    return data as SpeakingSubmissionRecord;
  },

  /**
   * 1-Click đẩy từ/cụm từ phát âm sai hoặc từ nâng cấp ở mốc giây vào:
   * 1) Kho chung `vocab_library`
   * 2) Thẻ `vocab_cards` (status = 'approved') của riêng học sinh để ôn trên SRS & Game.
   * Đồng thời đánh dấu `pushed_to_vocab = true` trên timestamp note đó.
   */
  async pushNoteToStudentFlashcard(params: {
    teacherId: string;
    studentId: string;
    submissionId: string;
    noteId: string;
    word: string;
    phoneticOrFix: string;
    comment: string;
    taskTitle: string;
    currentNotes: SpeakingTimestampNote[];
  }): Promise<{
    updatedSubmission: SpeakingSubmissionRecord;
    word: string;
  }> {
    const cleanWord = params.word.trim();
    if (!cleanWord) {
      throw new Error(
        'Vui lòng điền Từ / Cụm từ phát âm sai trước khi đẩy vào Flashcard SRS.'
      );
    }
    if (!isLiveSupabase()) {
      throw new Error('Đẩy vào Flashcard SRS yêu cầu kết nối Supabase Live.');
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, params.teacherId);
    const normWord = cleanWord.toLowerCase();
    const nowIso = new Date().toISOString();
    const fixText = params.phoneticOrFix.trim();
    const meaningText = fixText
      ? `${fixText}${params.comment.trim() ? ` — ${params.comment.trim()}` : ''}`
      : params.comment.trim() || 'Từ cần sửa phát âm / cách dùng trong Speaking';
    const trapText = 'Lỗi phát âm / cách dùng trong Speaking';
    const exampleText = `Speaking (${params.taskTitle}): "${cleanWord}"${fixText ? ` → ${fixText}` : ''}`;

    // Step A: Upsert vào vocab_library
    let libraryId: string | null = null;
    const { data: existingLib } = await sb
      .from('vocab_library')
      .select('id, tags')
      .eq('word_normalized', normWord)
      .maybeSingle();

    if (existingLib) {
      libraryId = (existingLib as { id: string }).id;
      const oldTags = Array.isArray((existingLib as { tags?: string[] }).tags)
        ? (existingLib as { tags: string[] }).tags
        : [];
      const nextTags = Array.from(new Set([...oldTags, 'speaking', 'pronunciation']));
      await sb
        .from('vocab_library')
        .update({
          tags: nextTags,
          updated_at: nowIso,
        })
        .eq('id', libraryId);
    } else {
      const { data: insertedLib, error: libErr } = await sb
        .from('vocab_library')
        .insert({
          word: cleanWord,
          part_of_speech: '',
          toeic_meaning: meaningText,
          common_trap_meaning: trapText,
          example_sentence: exampleText,
          tags: ['speaking', 'pronunciation'],
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select('id')
        .single();
      if (!libErr && insertedLib) {
        libraryId = (insertedLib as { id: string }).id;
      }
    }

    // Step B: Upsert thẻ approved vào vocab_cards của học sinh
    const { data: existingCard } = await sb
      .from('vocab_cards')
      .select('id')
      .eq('teacher_id', authTeacherId)
      .eq('student_id', params.studentId)
      .ilike('word', normWord)
      .maybeSingle();

    if (existingCard) {
      const { error: updCardErr } = await sb
        .from('vocab_cards')
        .update({
          library_id: libraryId,
          toeic_meaning: meaningText,
          common_trap_meaning: trapText,
          example_sentence: exampleText,
          source_label: `Speaking: ${params.taskTitle.slice(0, 48)}`,
          status: 'approved',
          requested_by: 'teacher',
          student_note: params.comment.trim() || fixText || null,
          next_review_at: nowIso,
          mastery_level: 0,
        })
        .eq('id', (existingCard as { id: string }).id);
      if (updCardErr) {
        throw new Error(updCardErr.message);
      }
    } else {
      const { error: insCardErr } = await sb.from('vocab_cards').insert({
        teacher_id: authTeacherId,
        student_id: params.studentId,
        library_id: libraryId,
        word: cleanWord,
        part_of_speech: '',
        common_trap_meaning: trapText,
        toeic_meaning: meaningText,
        example_sentence: exampleText,
        source_label: `Speaking: ${params.taskTitle.slice(0, 48)}`,
        cohort: 'recent',
        next_review_at: nowIso,
        mastery_level: 0,
        status: 'approved',
        requested_by: 'teacher',
        student_note: params.comment.trim() || fixText || null,
      });
      if (insCardErr) {
        throw new Error(insCardErr.message);
      }
    }

    // Step C: Đánh dấu pushed_to_vocab = true trên timestamp_notes
    const nextNotes = params.currentNotes.map((n) =>
      n.id === params.noteId ? { ...n, pushed_to_vocab: true } : n
    );
    const { data: updatedSub, error: subErr } = await sb
      .from('speaking_submissions')
      .update({
        timestamp_notes: nextNotes,
        updated_at: nowIso,
      })
      .eq('id', params.submissionId)
      .select()
      .single();

    if (subErr || !updatedSub) {
      throw new Error(
        subErr?.message || 'Đã thêm thẻ SRS nhưng không đánh dấu được timestamp note.'
      );
    }

    return {
      updatedSubmission: updatedSub as SpeakingSubmissionRecord,
      word: cleanWord,
    };
  },

  async getStudentSpeakingHub(
    pinCode: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentSpeakingHubPayload> {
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
      return {
        student: {
          id: stuId || 'demo-student',
          name: stu?.name ?? 'Học sinh Demo',
          is_demo_account: stu?.is_demo_account ?? true,
        },
        tasks: SAMPLE_SPEAKING_TASKS.filter(
          (t) =>
            t.status === 'published' &&
            ((t.assigned_student_ids ?? []).includes(stuId) ||
              (t.target_class_ids ?? []).some((cid) => clsSet.has(cid)))
        ).map((t) => ({ ...t, submission: null })),
      };
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview && options.studentId) {
      const { data, error } = await sb.rpc('get_teacher_speaking_hub_preview', {
        p_student_id: options.studentId,
      });
      if (error || !data) {
        throw new Error(
          error?.message || 'Không thể tải danh sách Speaking (Preview).'
        );
      }
      return data as StudentSpeakingHubPayload;
    }

    const { data, error } = await sb.rpc('get_student_speaking_hub', {
      p_pin_code: effectivePin,
    });
    if (error || !data) {
      throw new Error(
        error?.message || 'Không thể tải danh sách bài Speaking & Shadowing.'
      );
    }
    return data as StudentSpeakingHubPayload;
  },

  async getStudentSpeakingTaskDetail(
    pinCode: string,
    taskId: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentSpeakingTaskDetailPayload> {
    const effectivePin = options?.isPreview
      ? pinCode.trim()
      : pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    if (!isLiveSupabase()) {
      const task =
        SAMPLE_SPEAKING_TASKS.find((t) => t.id === taskId) ??
        SAMPLE_SPEAKING_TASKS[0];
      return {
        student: { id: 'demo-student', name: 'Học sinh Demo', is_demo_account: true },
        task,
        submission: null,
      };
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview && options.studentId) {
      const hub = await this.getStudentSpeakingHub(effectivePin, {
        isPreview: true,
        studentId: options.studentId,
      });
      const task = hub.tasks.find((t) => t.id === taskId) ?? hub.tasks[0];
      if (!task) {
        throw new Error('Không tìm thấy bài Speaking để xem thử.');
      }
      return {
        student: hub.student,
        task,
        submission: task.submission ?? null,
      };
    }

    const { data, error } = await sb.rpc('get_student_speaking_task_detail', {
      p_pin_code: effectivePin,
      p_task_id: taskId,
    });
    if (error || !data) {
      throw new Error(
        error?.message || 'Không thể tải chi tiết bài Speaking.'
      );
    }
    return data as StudentSpeakingTaskDetailPayload;
  },

  async submitStudentSpeakingLink(
    params: {
      pinCode: string;
      taskId: string;
      studentId: string;
      recordingUrl: string;
      sourceType?: SpeakingSourceType;
      externalScorePct?: number | null;
      resultScreenshotUrl?: string | null;
      studentNote?: string | null;
    },
    options?: { isPreview?: boolean }
  ): Promise<SpeakingSubmissionRecord> {
    const cleanUrl = assertValidSpeakingUrl(params.recordingUrl, {
      allowEmpty: false,
    })!;
    const cleanSs = assertValidSpeakingUrl(params.resultScreenshotUrl, {
      allowEmpty: true,
    });
    const resolvedSource = params.sourceType ?? detectSpeakingSourceType(cleanUrl);
    const nowIso = new Date().toISOString();

    if (options?.isPreview || !isLiveSupabase()) {
      return {
        id: `preview-spk-${Date.now()}`,
        task_id: params.taskId,
        student_id: params.studentId,
        workflow_status: 'submitted_pending',
        attempts: [
          {
            attempt_number: 1,
            submitted_at: nowIso,
            submitted_by: 'student',
            recording_url: cleanUrl,
            source_type: resolvedSource,
            external_score_pct:
              typeof params.externalScorePct === 'number'
                ? params.externalScorePct
                : null,
            result_screenshot_url: cleanSs,
            student_note: params.studentNote?.trim() || null,
          },
        ],
        latest_recording_url: cleanUrl,
        latest_submitted_at: nowIso,
        timestamp_notes: [],
        rubric_scores: {},
        teacher_overall_feedback: '',
        updated_at: nowIso,
      };
    }

    const sb = getSupabaseClient()!;
    const effectivePin =
      params.pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    const { data, error } = await sb.rpc('submit_student_speaking_link', {
      p_pin_code: effectivePin,
      p_task_id: params.taskId,
      p_recording_url: cleanUrl,
      p_source_type: resolvedSource,
      p_external_score_pct:
        typeof params.externalScorePct === 'number'
          ? params.externalScorePct
          : null,
      p_result_screenshot_url: cleanSs,
      p_student_note: params.studentNote?.trim() || null,
    });

    if (error || !data) {
      throw new Error(
        error?.message || 'Không thể nộp link bài Speaking. Vui lòng thử lại.'
      );
    }
    return data as SpeakingSubmissionRecord;
  },
};
