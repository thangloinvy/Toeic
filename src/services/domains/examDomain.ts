import {
  AssignmentFolderRecord,
  AssignmentRecord,
  AssignmentStatus,
  AutoTagAnalysisSubmitItem,
  QuestionRecord,
  ResetAssignmentResult,
  StudentAnswerSubmitItem,
  StudentExamStartPayload,
  StudentPublicExamInfo,
  StudentSubmissionResult,
  TagAttemptSubmitItem,
  TimeLogByPartSeconds,
  isTestStudentAccount,
} from '../../types';
import { DraftQuestionInput, EditableQuestionDraft } from '../../utils/bulkParser';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  unwrapPinAuthRpcPayload,
} from '../../utils/studentSessionStorage';
import { assertNoBase64MediaUrl } from '../audioUrlService';
import { getSupabaseClient } from '../supabaseClient';
import {
  clearAssignmentBrowserDraft,
  isMissingRpcError,
  loadDemoStore,
  resolveEffectiveStudentPin,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const examDomain = {
  // --------------------------------------------------------------------------
  // ASSIGNMENTS & QUESTIONS
  // --------------------------------------------------------------------------
  async createAssignmentWithQuestions(
    teacherId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ): Promise<{ assignment: AssignmentRecord; questions: QuestionRecord[] }> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const codeExists = snap.assignments.some(
        (a) => a.code.toLowerCase() === assignment.code.trim().toLowerCase()
      );
      if (codeExists) {
        throw new Error(`Mã bài "${assignment.code}" đã tồn tại. Vui lòng chọn mã khác.`);
      }
      const createdAssign: AssignmentRecord = {
        ...assignment,
        code: assignment.code.trim().toUpperCase(),
        id: makeId('asg'),
        created_at: new Date().toISOString(),
      };
      const createdQs: QuestionRecord[] = questions.map((q, idx) => {
        const { correct_option_missing: _dropMissing, ...cleanQ } = q;
        return {
          ...cleanQ,
          id: makeId('q'),
          assignment_id: createdAssign.id,
          order_index: idx + 1,
        };
      });
      snap.assignments.unshift(createdAssign);
      snap.questions.push(...createdQs);
      saveDemoSnapshot(snap);
      return { assignment: createdAssign, questions: createdQs };
    }

    questions.forEach((q) => assertNoBase64MediaUrl(q.audio_url));
    const sb = getSupabaseClient()!;
    const assignPayload = {
      ...assignment,
      status: assignment.status ?? 'draft',
      code: assignment.code.trim().toUpperCase(),
      teacher_id: teacherId,
    };
    let { data: assignData, error: assignErr } = await sb
      .from('assignments')
      .insert(assignPayload)
      .select()
      .single();
    if (
      assignErr &&
      /(max_audio_replays|status|folder_id|pre_read_seconds|listening_mask_mode|allow_student_toggle_mask|track|module_type|target_class_ids|assigned_student_ids|due_at)/i.test(
        assignErr.message
      )
    ) {
      const {
        max_audio_replays: _m,
        status: _s,
        folder_id: _f,
        pre_read_seconds: _p,
        listening_mask_mode: _lm,
        allow_student_toggle_mask: _at,
        track: _tr,
        module_type: _mt,
        target_class_ids: _tc,
        assigned_student_ids: _as,
        due_at: _da,
        ...fallbackAssign
      } = assignPayload;
      const retry = await sb.from('assignments').insert(fallbackAssign).select().single();
      assignData = retry.data;
      assignErr = retry.error;
    }
    if (assignErr || !assignData) {
      throw new Error(assignErr?.message || 'Không thể tạo bài tập.');
    }

    const qRows = questions.map((q, idx) => {
      const { id: _dropId, correct_option_missing: _dropMissing, ...rest } =
        q as EditableQuestionDraft;
      return {
        ...rest,
        assignment_id: assignData.id,
        order_index: idx + 1,
      };
    });
    let { data: qData, error: qErr } = await sb
      .from('questions')
      .insert(qRows)
      .select();
    if (
      qErr &&
      /(group_id|chunk_highlights|audio_script|question_format|accepted_answers|word_limit_rule|shared_options_pool|skill_section|target_tags)/i.test(
        qErr.message
      )
    ) {
      const fallbackRows = qRows.map(
        ({
          group_id: _g,
          chunk_highlights: _ch,
          audio_script: _as,
          question_format: _qf,
          accepted_answers: _aa,
          word_limit_rule: _wl,
          shared_options_pool: _sp,
          skill_section: _ss,
          target_tags: _tt,
          ...r
        }) => r
      );
      const retry = await sb.from('questions').insert(fallbackRows).select();
      qData = retry.data;
      qErr = retry.error;
    }
    if (qErr) throw new Error(qErr.message);

    return {
      assignment: assignData as AssignmentRecord,
      questions: (qData ?? []) as QuestionRecord[],
    };
  },

  async updateAssignmentWithQuestions(
    teacherId: string,
    assignmentId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: EditableQuestionDraft[]
  ): Promise<{ assignment: AssignmentRecord; questions: QuestionRecord[] }> {
    const normalizedCode = assignment.code.trim().toUpperCase();

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const idx = snap.assignments.findIndex((a) => a.id === assignmentId);
      if (idx === -1) {
        throw new Error('Không tìm thấy bài tập cần chỉnh sửa.');
      }
      const codeExists = snap.assignments.some(
        (a) => a.id !== assignmentId && a.code.toLowerCase() === normalizedCode.toLowerCase()
      );
      if (codeExists) {
        throw new Error(`Mã bài "${normalizedCode}" đã được dùng cho bài khác. Vui lòng chọn mã khác.`);
      }

      const updatedAssign: AssignmentRecord = {
        ...snap.assignments[idx],
        ...assignment,
        code: normalizedCode,
      };
      snap.assignments[idx] = updatedAssign;

      const updatedQs: QuestionRecord[] = questions.map((q, qIdx) => {
        const { id, correct_option_missing: _dropMissing, ...rest } = q;
        return {
          ...rest,
          id: id || makeId('q'),
          assignment_id: assignmentId,
          order_index: qIdx + 1,
        };
      });
      snap.questions = [
        ...snap.questions.filter((q) => q.assignment_id !== assignmentId),
        ...updatedQs,
      ];
      saveDemoSnapshot(snap);
      return { assignment: updatedAssign, questions: updatedQs };
    }

    questions.forEach((q) => assertNoBase64MediaUrl(q.audio_url));
    const sb = getSupabaseClient()!;
    const updateAssignPayload = {
      code: normalizedCode,
      title: assignment.title.trim(),
      type: assignment.type,
      status: assignment.status ?? 'published',
      folder_id: assignment.folder_id ?? null,
      track: assignment.track ?? 'toeic',
      module_type: assignment.module_type ?? 'standard_exam',
      target_class_ids: assignment.target_class_ids ?? [],
      assigned_student_ids: assignment.assigned_student_ids ?? [],
      due_at: assignment.due_at ?? null,
      time_limit_minutes: assignment.time_limit_minutes,
      show_result_immediately: assignment.show_result_immediately,
      max_audio_replays: assignment.max_audio_replays ?? null,
      pre_read_seconds: assignment.pre_read_seconds ?? null,
      listening_mask_mode: assignment.listening_mask_mode ?? 'exam_standard',
      allow_student_toggle_mask: assignment.allow_student_toggle_mask ?? true,
      student_id: assignment.student_id,
    };
    let { data: assignData, error: assignErr } = await sb
      .from('assignments')
      .update(updateAssignPayload)
      .eq('id', assignmentId)
      .eq('teacher_id', teacherId)
      .select()
      .single();
    if (
      assignErr &&
      /(max_audio_replays|status|folder_id|pre_read_seconds|listening_mask_mode|allow_student_toggle_mask|track|module_type|target_class_ids|assigned_student_ids|due_at)/i.test(
        assignErr.message
      )
    ) {
      const {
        max_audio_replays: _m,
        status: _s,
        folder_id: _f,
        pre_read_seconds: _p,
        listening_mask_mode: _lm,
        allow_student_toggle_mask: _at,
        track: _tr,
        module_type: _mt,
        target_class_ids: _tc,
        assigned_student_ids: _as,
        due_at: _da,
        ...fallbackAssign
      } = updateAssignPayload;
      const retry = await sb
        .from('assignments')
        .update(fallbackAssign)
        .eq('id', assignmentId)
        .eq('teacher_id', teacherId)
        .select()
        .single();
      assignData = retry.data;
      assignErr = retry.error;
    }
    if (assignErr || !assignData) {
      throw new Error(assignErr?.message || 'Không thể cập nhật bài tập.');
    }

    const { data: existingRows, error: exErr } = await sb
      .from('questions')
      .select('id')
      .eq('assignment_id', assignmentId);
    if (exErr) throw new Error(exErr.message);

    const existingIdSet = new Set((existingRows ?? []).map((r: { id: string }) => r.id));
    const keptIdSet = new Set(
      questions.map((q) => q.id).filter((id): id is string => Boolean(id && existingIdSet.has(id)))
    );
    const removedIds = Array.from(existingIdSet).filter((id) => !keptIdSet.has(id));

    if (removedIds.length > 0) {
      const { error: delErr } = await sb.from('questions').delete().in('id', removedIds);
      if (delErr) throw new Error(delErr.message);
    }

    const toInsert: Array<
      Omit<DraftQuestionInput, 'correct_option_missing'> & {
        assignment_id: string;
        order_index: number;
      }
    > = [];
    for (let i = 0; i < questions.length; i += 1) {
      const { id, correct_option_missing: _dropMissing, ...rest } = questions[i];
      const payload = {
        ...rest,
        assignment_id: assignmentId,
        order_index: i + 1,
      };
      if (id && existingIdSet.has(id)) {
        let { error: upErr } = await sb
          .from('questions')
          .update(payload)
          .eq('id', id)
          .eq('assignment_id', assignmentId);
        if (
          upErr &&
          /(group_id|audio_script|question_format|accepted_answers|word_limit_rule|shared_options_pool|skill_section|target_tags)/i.test(
            upErr.message
          )
        ) {
          const {
            group_id: _g,
            audio_script: _as,
            question_format: _qf,
            accepted_answers: _aa,
            word_limit_rule: _wl,
            shared_options_pool: _sp,
            skill_section: _ss,
            target_tags: _tt,
            ...fallbackPayload
          } = payload;
          const retry = await sb
            .from('questions')
            .update(fallbackPayload)
            .eq('id', id)
            .eq('assignment_id', assignmentId);
          upErr = retry.error;
        }
        if (upErr) throw new Error(upErr.message);
      } else {
        toInsert.push(payload);
      }
    }

    if (toInsert.length > 0) {
      let { error: insErr } = await sb.from('questions').insert(toInsert);
      if (
        insErr &&
        /(group_id|question_format|accepted_answers|word_limit_rule|shared_options_pool|skill_section)/i.test(
          insErr.message
        )
      ) {
        const fallbackIns = toInsert.map(
          ({
            group_id: _g,
            question_format: _qf,
            accepted_answers: _aa,
            word_limit_rule: _wl,
            shared_options_pool: _sp,
            skill_section: _ss,
            ...r
          }) => r
        );
        const retry = await sb.from('questions').insert(fallbackIns);
        insErr = retry.error;
      }
      if (insErr) throw new Error(insErr.message);
    }

    const { data: finalQs, error: fetchErr } = await sb
      .from('questions')
      .select('*')
      .eq('assignment_id', assignmentId)
      .order('order_index', { ascending: true });
    if (fetchErr) throw new Error(fetchErr.message);

    return {
      assignment: assignData as AssignmentRecord,
      questions: (finalQs ?? []) as QuestionRecord[],
    };
  },

  async deleteAssignment(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const subIds = new Set(
        snap.submissions.filter((s) => s.assignment_id === id).map((s) => s.id)
      );
      snap.assignments = snap.assignments.filter((a) => a.id !== id);
      snap.questions = snap.questions.filter((q) => q.assignment_id !== id);
      snap.submissions = snap.submissions.filter((s) => s.assignment_id !== id);
      snap.submissionAnswers = snap.submissionAnswers.filter(
        (sa) => !subIds.has(sa.submission_id)
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('assignments').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async updateAssignmentStatus(
    assignmentId: string,
    status: AssignmentStatus
  ): Promise<AssignmentRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const idx = snap.assignments.findIndex((a) => a.id === assignmentId);
      if (idx === -1) throw new Error('Không tìm thấy bài tập.');
      const updated: AssignmentRecord = { ...snap.assignments[idx], status };
      snap.assignments[idx] = updated;
      saveDemoSnapshot(snap);
      return updated;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('assignments')
      .update({ status })
      .eq('id', assignmentId)
      .select()
      .single();
    if (error || !data) {
      if (error && /status/i.test(error.message) && isMissingRpcError(error.message)) {
        throw new Error(
          'Cơ sở dữ liệu Supabase chưa có cột "status". Vui lòng chạy lại file supabase/schema.sql trong Supabase SQL Editor để cập nhật schema.'
        );
      }
      throw new Error(error?.message || 'Không thể cập nhật trạng thái bài tập.');
    }
    return data as AssignmentRecord;
  },

  async resetAssignmentData(
    assignmentId: string,
    assignmentCode?: string
  ): Promise<ResetAssignmentResult> {
    const clearedDraft = assignmentCode ? clearAssignmentBrowserDraft(assignmentCode) : false;

    if (!useLiveSupabase()) {
      const { demoResetAssignmentData } = await loadDemoStore();
      const res = demoResetAssignmentData(assignmentId);
      return {
        ...res,
        cleared_browser_draft: clearedDraft,
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('reset_assignment_data', {
      p_assignment_id: assignmentId,
    });
    if (!error) {
      const parsed = (data ?? {}) as {
        deleted_submissions?: number;
        deleted_error_bank?: number;
      };
      return {
        deleted_submissions: parsed.deleted_submissions ?? 0,
        deleted_error_bank: parsed.deleted_error_bank ?? 0,
        cleared_browser_draft: clearedDraft,
      };
    }

    if (!isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }

    const { data: qRows, error: qErr } = await sb
      .from('questions')
      .select('id')
      .eq('assignment_id', assignmentId);
    if (qErr) throw new Error(qErr.message);

    const qIds = (qRows ?? []).map((q: { id: string }) => q.id);
    let deletedErrors = 0;
    if (qIds.length > 0) {
      const { data: delErrRows, error: errDelErr } = await sb
        .from('error_bank')
        .delete()
        .in('question_id', qIds)
        .select('id');
      if (errDelErr) throw new Error(errDelErr.message);
      deletedErrors = delErrRows?.length ?? 0;
    }

    const { data: delSubs, error: subDelErr } = await sb
      .from('submissions')
      .delete()
      .eq('assignment_id', assignmentId)
      .select('id');
    if (subDelErr) throw new Error(subDelErr.message);

    return {
      deleted_submissions: delSubs?.length ?? 0,
      deleted_error_bank: deletedErrors,
      cleared_browser_draft: clearedDraft,
    };
  },

  async deleteSingleSubmission(submissionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteSingleSubmission } = await loadDemoStore();
      demoDeleteSingleSubmission(submissionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.rpc('delete_single_submission', {
      p_submission_id: submissionId,
    });
    if (!error) return;

    if (!isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }

    const { error: delErr } = await sb.from('submissions').delete().eq('id', submissionId);
    if (delErr) throw new Error(delErr.message);
  },

  // --------------------------------------------------------------------------
  // ASSIGNMENT FOLDERS
  // --------------------------------------------------------------------------
  async upsertAssignmentFolder(
    teacherId: string,
    folder: Omit<AssignmentFolderRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<AssignmentFolderRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      if (folder.id) {
        let updated: AssignmentFolderRecord | null = null;
        snap.folders = snap.folders.map((f) => {
          if (f.id === folder.id) {
            updated = { ...f, ...folder };
            return updated;
          }
          return f;
        });
        saveDemoSnapshot(snap);
        if (!updated) throw new Error('Không tìm thấy thư mục.');
        return updated;
      }
      const created: AssignmentFolderRecord = {
        ...folder,
        id: makeId('fld'),
        created_at: new Date().toISOString(),
      };
      snap.folders.push(created);
      saveDemoSnapshot(snap);
      return created;
    }

    const sb = getSupabaseClient()!;
    if (folder.id) {
      const { id, ...rest } = folder;
      const { data, error } = await sb
        .from('assignment_folders')
        .update(rest)
        .eq('id', id)
        .eq('teacher_id', teacherId)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as AssignmentFolderRecord;
    }
    const { data, error } = await sb
      .from('assignment_folders')
      .insert({ ...folder, teacher_id: teacherId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as AssignmentFolderRecord;
  },

  async deleteAssignmentFolder(folderId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const childIds = new Set(
        snap.folders.filter((f) => f.parent_id === folderId).map((f) => f.id)
      );
      childIds.add(folderId);
      snap.folders = snap.folders.filter((f) => !childIds.has(f.id));
      snap.assignments = snap.assignments.map((a) =>
        a.folder_id && childIds.has(a.folder_id) ? { ...a, folder_id: null } : a
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('assignment_folders').delete().eq('id', folderId);
    if (error) throw new Error(error.message);
  },

  async moveAssignmentToFolder(
    assignmentId: string,
    folderId: string | null
  ): Promise<AssignmentRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      let updated: AssignmentRecord | null = null;
      snap.assignments = snap.assignments.map((a) => {
        if (a.id === assignmentId) {
          updated = { ...a, folder_id: folderId };
          return updated;
        }
        return a;
      });
      saveDemoSnapshot(snap);
      if (!updated) throw new Error('Không tìm thấy bài tập.');
      return updated;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('assignments')
      .update({ folder_id: folderId })
      .eq('id', assignmentId)
      .select()
      .single();
    if (error || !data) {
      throw new Error(error?.message || 'Không thể chuyển thư mục.');
    }
    return data as AssignmentRecord;
  },

  // --------------------------------------------------------------------------
  // STUDENT EXAM PORTAL (NO LOGIN REQUIRED — CODE + PIN)
  // --------------------------------------------------------------------------
  async getAssignmentPublicInfo(code: string): Promise<StudentPublicExamInfo | null> {
    if (!useLiveSupabase()) {
      const { demoGetAssignmentPublicInfo } = await loadDemoStore();
      return demoGetAssignmentPublicInfo(code);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_assignment_public_info', { p_code: code });
    if (error) throw new Error(error.message);
    return (data as StudentPublicExamInfo | null) ?? null;
  },

  async startStudentExam(code: string, pin: string): Promise<StudentExamStartPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoStartStudentExam } = await loadDemoStore();
      return demoStartStudentExam(code, effectivePin);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('start_student_exam', {
      p_code: code,
      p_pin: effectivePin || null,
    });
    if (error) {
      if (
        isInvalidStudentPinError(error.message) &&
        effectivePin &&
        getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
          effectivePin.trim().toUpperCase()
      ) {
        clearStudentSessionSync();
      }
      throw new Error(error.message);
    }
    let payload: StudentExamStartPayload;
    try {
      payload = unwrapPinAuthRpcPayload(data as unknown as StudentExamStartPayload);
    } catch (rpcErr) {
      const msg = rpcErr instanceof Error ? rpcErr.message : String(rpcErr ?? '');
      if (
        isInvalidStudentPinError(msg) &&
        effectivePin &&
        getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
          effectivePin.trim().toUpperCase()
      ) {
        clearStudentSessionSync();
      }
      throw rpcErr instanceof Error ? rpcErr : new Error(msg);
    }
    if (payload?.student) {
      const flag = isTestStudentAccount(payload.student);
      payload.student.is_test_student = flag;
      payload.student.isTestStudent = flag;
    }
    if (payload?.student?.id && effectivePin && payload.session_token) {
      saveStudentSessionSync({
        studentId: payload.student.id,
        pin: effectivePin,
        name: payload.student.name,
        teacherId: payload.student.teacher_id ?? null,
        sessionToken: payload.session_token,
        sessionExpiresAt: payload.session_expires_at ?? null,
      });
    }
    if (payload?.assignment) {
      payload.assignment.listening_mask_mode =
        payload.assignment.listening_mask_mode ?? 'exam_standard';
      payload.assignment.allow_student_toggle_mask =
        payload.assignment.allow_student_toggle_mask ?? true;
    }
    return payload;
  },

  async submitStudentExam(params: {
    code: string;
    pin: string;
    startedAt: string;
    totalSeconds: number;
    tabSwitchCount: number;
    timeLogByPart: TimeLogByPartSeconds;
    answers: StudentAnswerSubmitItem[];
    autoAnalysis?: AutoTagAnalysisSubmitItem[];
    tagAttempts?: TagAttemptSubmitItem[];
    clientAttemptId?: string | null;
  }): Promise<StudentSubmissionResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      const { demoSubmitStudentExam } = await loadDemoStore();
      return demoSubmitStudentExam({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const normalizedTagAttempts = (params.tagAttempts ?? []).map((t) => ({
      ...t,
      target_tags: t.tag_ids,
    }));
    const baseRpcPayload = {
      p_code: params.code,
      p_pin: effectivePin || null,
      p_started_at: params.startedAt,
      p_total_seconds: params.totalSeconds,
      p_tab_switch_count: params.tabSwitchCount,
      p_time_log_by_part: params.timeLogByPart,
      p_answers: params.answers,
      p_auto_analysis: params.autoAnalysis ?? [],
      p_tag_attempts: normalizedTagAttempts,
    };
    let { data, error } = await sb.rpc('submit_student_exam', {
      ...baseRpcPayload,
      p_client_attempt_id: params.clientAttemptId ?? null,
    });
    if (
      error &&
      (isMissingRpcError(error.message) || error.message.includes('p_client_attempt_id'))
    ) {
      const legacyRes = await sb.rpc('submit_student_exam', baseRpcPayload);
      data = legacyRes.data;
      error = legacyRes.error;
    }
    if (error) throw new Error(error.message);
    return data as unknown as StudentSubmissionResult;
  },
};
