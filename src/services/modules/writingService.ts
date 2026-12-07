import {
  DEFAULT_WRITING_ERROR_TAGS,
  StudentWritingHubPayload,
  StudentWritingTaskDetailPayload,
  WritingAnnotation,
  WritingAssignedRewriteMode,
  WritingCommentBankItem,
  WritingCriteriaScores,
  WritingErrorTagRecord,
  WritingFlaggedSentenceFix,
  WritingRequiredItem,
  WritingRewritePolicy,
  WritingSubmissionRecord,
  WritingTaskRecord,
  WritingTaskStatus,
  WritingTaskType,
  WritingTelemetry,
  WritingTrack,
} from '../../types';
import {
  assertNoBase64ImageUrl,
  computeErrorSummaryCounts,
  computeIeltsWritingOverallBand,
  createEmptyTelemetry,
} from '../../utils/writingAntiCheat';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { getSupabaseClient, isSupabaseConfigured } from '../supabaseClient';
import {
  formatPermissionError,
  resolveAuthenticatedTeacherId,
} from './teacherAuthGuard';

function isLiveSupabase(): boolean {
  return isSupabaseConfigured() && getSupabaseClient() !== null;
}

export const SAMPLE_WRITING_TASKS: WritingTaskRecord[] = [
  {
    id: 'sample-wt-1',
    title: 'IELTS Task 2 · Remote Work vs Office Collaboration',
    track: 'ielts',
    task_type: 'ielts_task2',
    status: 'published',
    prompt_text:
      'Many companies now allow employees to work from home several days a week. Do the advantages of remote work outweigh the disadvantages?\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience.',
    chart_image_url: null,
    rubric_notes: 'Viết đủ 4 đoạn: Intro, Body 1 (Nhược điểm), Body 2 (Ưu điểm vượt trội), Conclusion.',
    min_words: 250,
    time_limit_minutes: 40,
    required_items: [
      { id: 'req-1', phrase: 'work-life balance', hint: 'Cân bằng công việc - cuộc sống' },
      { id: 'req-2', phrase: 'commuting time', hint: 'Thời gian di chuyển đi làm' },
      { id: 'req-3', phrase: 'spontaneous collaboration', hint: 'Sự phối hợp ngẫu hứng trực tiếp' },
      { id: 'req-4', phrase: 'outweigh the drawbacks', hint: 'Vượt trội hơn mặt hạn chế' },
      { id: 'req-5', phrase: 'mitigate isolation', hint: 'Giảm bớt cảm giác cô lập' },
    ],
    strict_no_paste: true,
    rewrite_policy: 'teacher_decides',
    allow_prefill_draft1_on_rewrite: true,
    target_class_ids: ['cls-phuc-ngoc'],
    assigned_student_ids: ['stu-03'],
    due_at: null,
    created_at: new Date().toISOString(),
  },
];

function defaultTagsAsRecords(teacherId?: string): WritingErrorTagRecord[] {
  return DEFAULT_WRITING_ERROR_TAGS.map((t, idx) => ({
    id: `default-tag-${t.code}-${idx}`,
    teacher_id: teacherId,
    ...t,
    is_active: true,
  }));
}

export interface UpsertWritingTaskInput {
  id?: string;
  title: string;
  track: WritingTrack;
  task_type: WritingTaskType;
  status: WritingTaskStatus;
  prompt_text: string;
  chart_image_url?: string | null;
  rubric_notes?: string | null;
  min_words: number;
  time_limit_minutes?: number | null;
  required_items: WritingRequiredItem[];
  strict_no_paste: boolean;
  rewrite_policy: WritingRewritePolicy;
  allow_prefill_draft1_on_rewrite: boolean;
  target_class_ids: string[];
  assigned_student_ids: string[];
  due_at?: string | null;
}

export const writingService = {
  async fetchTeacherWritingWorkspace(teacherId: string): Promise<{
    tasks: WritingTaskRecord[];
    submissions: WritingSubmissionRecord[];
    errorTags: WritingErrorTagRecord[];
    commentBank: WritingCommentBankItem[];
  }> {
    if (!isLiveSupabase()) {
      return {
        tasks: SAMPLE_WRITING_TASKS,
        submissions: [],
        errorTags: defaultTagsAsRecords(teacherId),
        commentBank: [],
      };
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);

    // Seed default 7 IELTS tags on first access (safe no-op if migration not applied yet)
    await sb.rpc('seed_default_writing_error_tags', { p_teacher_id: authTeacherId }).then(
      () => undefined,
      () => undefined
    );

    const [tasksRes, subsRes, tagsRes, bankRes] = await Promise.all([
      sb
        .from('writing_tasks')
        .select('*')
        .eq('teacher_id', authTeacherId)
        .order('created_at', { ascending: false }),
      sb
        .from('writing_submissions')
        .select('*')
        .order('updated_at', { ascending: false }),
      sb
        .from('writing_error_tags')
        .select('*')
        .eq('teacher_id', authTeacherId)
        .order('sort_order', { ascending: true }),
      sb
        .from('writing_comment_bank')
        .select('*')
        .eq('teacher_id', authTeacherId)
        .order('usage_count', { ascending: false }),
    ]);

    if (tasksRes.error && /relation .* does not exist|schema cache/i.test(tasksRes.error.message)) {
      return {
        tasks: [],
        submissions: [],
        errorTags: defaultTagsAsRecords(authTeacherId),
        commentBank: [],
      };
    }
    const firstErr =
      tasksRes.error ?? subsRes.error ?? tagsRes.error ?? bankRes.error;
    if (firstErr) {
      throw new Error(
        formatPermissionError(
          firstErr.message,
          'Không tải được dữ liệu IELTS Writing.'
        )
      );
    }

    return {
      tasks: (tasksRes.data ?? []) as WritingTaskRecord[],
      submissions: (subsRes.data ?? []) as WritingSubmissionRecord[],
      errorTags:
        (tagsRes.data?.length ?? 0) > 0
          ? (tagsRes.data as WritingErrorTagRecord[])
          : defaultTagsAsRecords(authTeacherId),
      commentBank: (bankRes.data ?? []) as WritingCommentBankItem[],
    };
  },

  async fetchStudentWritingSubmissions(
    studentId: string
  ): Promise<WritingSubmissionRecord[]> {
    if (!isLiveSupabase() || !studentId) return [];
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { data, error } = await sb
      .from('writing_submissions')
      .select('*')
      .eq('student_id', studentId)
      .order('updated_at', { ascending: true });

    if (error) {
      if (/relation .* does not exist|schema cache/i.test(error.message)) {
        return [];
      }
      throw new Error(
        formatPermissionError(
          error.message,
          'Không tải được lịch sử bài Writing.'
        )
      );
    }
    return (data ?? []) as WritingSubmissionRecord[];
  },

  async upsertTask(
    teacherId: string,
    input: UpsertWritingTaskInput
  ): Promise<WritingTaskRecord> {
    assertNoBase64ImageUrl(input.chart_image_url);

    if (!isLiveSupabase()) {
      throw new Error(
        'Vui lòng kết nối Supabase Live và chạy migration 004_ielts_writing_studio.sql để lưu đề Writing.'
      );
    }

    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      title: input.title.trim(),
      track: input.track,
      task_type: input.task_type,
      status: input.status,
      prompt_text: input.prompt_text.trim(),
      chart_image_url: input.chart_image_url?.trim() || null,
      rubric_notes: input.rubric_notes?.trim() || null,
      min_words: Math.max(10, Math.round(input.min_words || 150)),
      time_limit_minutes: input.time_limit_minutes || null,
      required_items: input.required_items.filter((r) => r.phrase.trim()),
      strict_no_paste: input.strict_no_paste,
      rewrite_policy: input.rewrite_policy,
      allow_prefill_draft1_on_rewrite: input.allow_prefill_draft1_on_rewrite,
      target_class_ids: input.target_class_ids,
      assigned_student_ids: input.assigned_student_ids,
      due_at: input.due_at || null,
    };

    if (input.id) {
      const { data, error } = await sb
        .from('writing_tasks')
        .update(payload)
        .eq('id', input.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(
          formatPermissionError(error?.message, 'Không thể cập nhật đề Writing.')
        );
      }
      return data as WritingTaskRecord;
    }

    const { data, error } = await sb
      .from('writing_tasks')
      .insert(payload)
      .select()
      .single();
    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể tạo đề Writing.')
      );
    }
    return data as WritingTaskRecord;
  },

  async deleteTask(taskId: string): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb.from('writing_tasks').delete().eq('id', taskId);
    if (error) {
      throw new Error(
        formatPermissionError(error.message, 'Không thể xóa đề Writing.')
      );
    }
  },

  async upsertErrorTag(
    teacherId: string,
    tag: Omit<WritingErrorTagRecord, 'id' | 'teacher_id'> & { id?: string }
  ): Promise<WritingErrorTagRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Quản lý mã màu yêu cầu kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      code: tag.code.trim().toUpperCase(),
      label: tag.label.trim(),
      description: tag.description.trim(),
      color_hex: tag.color_hex || '#2563EB',
      sort_order: tag.sort_order,
      is_active: tag.is_active,
    };

    if (tag.id && !tag.id.startsWith('default-tag-')) {
      const { data, error } = await sb
        .from('writing_error_tags')
        .update(payload)
        .eq('id', tag.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(
          formatPermissionError(error?.message, 'Không thể cập nhật mã lỗi.')
        );
      }
      return data as WritingErrorTagRecord;
    }

    const { data, error } = await sb
      .from('writing_error_tags')
      .upsert(payload, { onConflict: 'teacher_id,code' })
      .select()
      .single();
    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể lưu mã lỗi.')
      );
    }
    return data as WritingErrorTagRecord;
  },

  async upsertCommentBankItem(
    teacherId: string,
    item: Omit<WritingCommentBankItem, 'id' | 'teacher_id' | 'usage_count' | 'created_at'> & {
      id?: string;
    }
  ): Promise<WritingCommentBankItem> {
    if (!isLiveSupabase()) {
      throw new Error('Lưu Kho nhận xét yêu cầu kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const authTeacherId = await resolveAuthenticatedTeacherId(sb, teacherId);
    const payload = {
      teacher_id: authTeacherId,
      tag_code: item.tag_code.trim().toUpperCase(),
      short_title: item.short_title.trim(),
      comment_text: item.comment_text.trim(),
      suggested_pattern: item.suggested_pattern?.trim() || null,
    };
    if (item.id) {
      const { data, error } = await sb
        .from('writing_comment_bank')
        .update(payload)
        .eq('id', item.id)
        .eq('teacher_id', authTeacherId)
        .select()
        .single();
      if (error || !data) {
        throw new Error(
          formatPermissionError(
            error?.message,
            'Không thể cập nhật nhận xét mẫu.'
          )
        );
      }
      return data as WritingCommentBankItem;
    }
    const { data, error } = await sb
      .from('writing_comment_bank')
      .insert(payload)
      .select()
      .single();
    if (error || !data) {
      throw new Error(
        formatPermissionError(error?.message, 'Không thể thêm nhận xét mẫu.')
      );
    }
    return data as WritingCommentBankItem;
  },

  async incrementCommentUsage(commentId: string, currentCount: number): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    await sb
      .from('writing_comment_bank')
      .update({ usage_count: currentCount + 1 })
      .eq('id', commentId);
  },

  async deleteCommentBankItem(commentId: string): Promise<void> {
    if (!isLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const { error } = await sb
      .from('writing_comment_bank')
      .delete()
      .eq('id', commentId);
    if (error) {
      throw new Error(
        formatPermissionError(error.message, 'Không thể xóa nhận xét mẫu.')
      );
    }
  },

  async saveTeacherGrading(params: {
    submissionId: string;
    annotations: WritingAnnotation[];
    criteriaScores: WritingCriteriaScores;
    teacherOverallFeedback: string;
    sampleUpgradeText?: string | null;
    outcome: 'completed' | 'needs_redo';
    assignedRewriteMode: WritingAssignedRewriteMode;
    teacherFinalComment?: string | null;
  }): Promise<WritingSubmissionRecord> {
    if (!isLiveSupabase()) {
      throw new Error('Lưu bài chấm Writing yêu cầu kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    await resolveAuthenticatedTeacherId(sb);
    const summaryCounts = computeErrorSummaryCounts(params.annotations);
    const overall =
      typeof params.criteriaScores.overall_band === 'number'
        ? params.criteriaScores.overall_band
        : computeIeltsWritingOverallBand(params.criteriaScores);

    const payload: Record<string, unknown> = {
      annotations: params.annotations,
      criteria_scores: { ...params.criteriaScores, overall_band: overall },
      error_summary_counts: summaryCounts,
      teacher_overall_feedback: params.teacherOverallFeedback.trim(),
      sample_upgrade_text: params.sampleUpgradeText?.trim() || null,
      workflow_status: params.outcome,
      assigned_rewrite_mode:
        params.outcome === 'needs_redo' ? params.assignedRewriteMode : 'none',
      graded_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (params.outcome === 'completed') {
      payload.completed_at = new Date().toISOString();
      if (params.teacherFinalComment !== undefined) {
        payload.teacher_final_comment = params.teacherFinalComment?.trim() || null;
      }
    }

    const { data, error } = await sb
      .from('writing_submissions')
      .update(payload)
      .eq('id', params.submissionId)
      .select()
      .single();

    if (error || !data) {
      throw new Error(
        formatPermissionError(
          error?.message,
          'Không thể lưu kết quả chấm bài Writing.'
        )
      );
    }
    return data as WritingSubmissionRecord;
  },

  // ---------------- Student / Preview RPCs ----------------
  async getStudentWritingHub(
    pinCode: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentWritingHubPayload> {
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
        error_tags: defaultTagsAsRecords(),
        tasks: SAMPLE_WRITING_TASKS.filter(
          (t) =>
            t.status === 'published' &&
            ((t.assigned_student_ids ?? []).includes(stuId) ||
              (t.target_class_ids ?? []).some((cid) => clsSet.has(cid)))
        ).map((t) => ({ ...t, submission: null })),
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } =
      options?.isPreview && options.studentId
        ? await sb.rpc('get_teacher_writing_hub_preview', {
            p_student_id: options.studentId,
          })
        : await sb.rpc('get_student_writing_hub', {
            p_pin_code: effectivePin,
          });

    if (error) {
      if (/function .* does not exist|schema cache/i.test(error.message)) {
        return {
          student: { id: options?.studentId ?? '', name: '' },
          error_tags: defaultTagsAsRecords(),
          tasks: [],
        };
      }
      throw new Error(error.message);
    }

    return data as StudentWritingHubPayload;
  },

  async getStudentWritingTaskDetail(
    pinCode: string,
    taskId: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentWritingTaskDetailPayload> {
    const effectivePin = options?.isPreview
      ? pinCode.trim()
      : pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    if (!isLiveSupabase()) {
      const task =
        SAMPLE_WRITING_TASKS.find((t) => t.id === taskId) ?? SAMPLE_WRITING_TASKS[0];
      return {
        student: { id: 'demo-student', name: 'Học sinh Demo', is_demo_account: true },
        task,
        error_tags: defaultTagsAsRecords(),
        submission: null,
      };
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview && options.studentId) {
      const hub = await this.getStudentWritingHub(effectivePin, {
        isPreview: true,
        studentId: options.studentId,
      });
      const task = hub.tasks.find((t) => t.id === taskId) ?? hub.tasks[0];
      if (!task) {
        throw new Error('Không tìm thấy bài Writing để xem thử.');
      }
      return {
        student: hub.student,
        task,
        error_tags: hub.error_tags,
        submission: task.submission ?? null,
      };
    }

    const { data, error } = await sb.rpc('get_student_writing_task_detail', {
      p_pin_code: effectivePin,
      p_task_id: taskId,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Không thể tải chi tiết bài Writing.');
    }
    return data as StudentWritingTaskDetailPayload;
  },

  async submitDraft1(
    params: {
      pinCode: string;
      taskId: string;
      studentId: string;
      draft1Text: string;
      draft1WordCount: number;
      usedRequiredItems: string[];
      telemetry: WritingTelemetry;
    },
    options?: { isPreview?: boolean }
  ): Promise<WritingSubmissionRecord> {
    // Zero-Write guarantee in Teacher Preview Mode (?mode=preview) or offline mode
    if (options?.isPreview || !isLiveSupabase()) {
      return {
        id: `preview-ws-${Date.now()}`,
        task_id: params.taskId,
        student_id: params.studentId,
        workflow_status: 'submitted_pending',
        draft1_text: params.draft1Text,
        draft1_word_count: params.draft1WordCount,
        draft1_submitted_at: new Date().toISOString(),
        used_required_items: params.usedRequiredItems,
        draft1_telemetry: params.telemetry,
        annotations: [],
        criteria_scores: {},
        error_summary_counts: {},
        teacher_overall_feedback: '',
        assigned_rewrite_mode: 'none',
        updated_at: new Date().toISOString(),
      };
    }

    const sb = getSupabaseClient()!;
    const effectivePin =
      params.pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    const { data, error } = await sb.rpc('submit_student_writing_draft1', {
      p_pin_code: effectivePin,
      p_task_id: params.taskId,
      p_draft1_text: params.draft1Text,
      p_draft1_word_count: params.draft1WordCount,
      p_used_required_items: params.usedRequiredItems,
      p_telemetry: params.telemetry,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Không thể nộp bài Draft 1.');
    }
    return data as WritingSubmissionRecord;
  },

  async submitRewrite(
    params: {
      pinCode: string;
      taskId: string;
      studentId: string;
      existingSubmission: WritingSubmissionRecord;
      draft2Text: string;
      draft2WordCount: number;
      flaggedSentenceFixes: WritingFlaggedSentenceFix[] | null;
      telemetry: WritingTelemetry;
    },
    options?: { isPreview?: boolean }
  ): Promise<WritingSubmissionRecord> {
    if (options?.isPreview || !isLiveSupabase()) {
      return {
        ...params.existingSubmission,
        workflow_status: 'submitted_pending',
        draft2_text: params.draft2Text,
        draft2_word_count: params.draft2WordCount,
        flagged_sentence_fixes: params.flaggedSentenceFixes,
        draft2_telemetry: params.telemetry ?? createEmptyTelemetry(),
        draft2_submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    const sb = getSupabaseClient()!;
    const effectivePin =
      params.pinCode.trim() || getSavedStudentSessionSync()?.pin || '';
    const { data, error } = await sb.rpc('submit_student_writing_rewrite', {
      p_pin_code: effectivePin,
      p_task_id: params.taskId,
      p_draft2_text: params.draft2Text,
      p_draft2_word_count: params.draft2WordCount,
      p_flagged_sentence_fixes: params.flaggedSentenceFixes,
      p_telemetry: params.telemetry,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Không thể nộp bản viết lại (Draft 2).');
    }
    return data as WritingSubmissionRecord;
  },
};
