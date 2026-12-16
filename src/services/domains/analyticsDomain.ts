import {
  AddStudentScoreCheckpointInput,
  ProgressCalculationResult,
  QuestionRecord,
  ScoreCheckpointRecord,
  StudentProgressSummary,
  StudentRoadmapConfigInput,
  StudentScoreCheckpointRecord,
  WorkspaceSnapshot,
} from '../../types';
import {
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../../utils/progressEngine';
import { getSavedStudentSessionSync } from '../../utils/studentSessionStorage';
import { getSupabaseClient } from '../supabaseClient';
import { examDomain } from './examDomain';
import {
  loadDemoStore,
  resolveEffectiveStudentPin,
  useLiveSupabase,
} from './sharedRpcHelpers';
import { studentAuthDomain } from './studentAuthDomain';

export const analyticsDomain = {
  // --------------------------------------------------------------------------
  // SCORE CHECKPOINTS (LEGACY)
  // --------------------------------------------------------------------------
  async addCheckpoint(
    teacherId: string,
    cp: Omit<ScoreCheckpointRecord, 'id'>
  ): Promise<ScoreCheckpointRecord> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const created: ScoreCheckpointRecord = { id: makeId('cp'), ...cp };
      snap.checkpoints.push(created);
      snap.students = snap.students.map((s) =>
        s.id === cp.student_id
          ? { ...s, current_listening: cp.listening, current_reading: cp.reading }
          : s
      );
      saveDemoSnapshot(snap);
      return created;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('score_checkpoints')
      .insert({ ...cp, teacher_id: teacherId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    await sb
      .from('students')
      .update({ current_listening: cp.listening, current_reading: cp.reading })
      .eq('id', cp.student_id);
    return data as ScoreCheckpointRecord;
  },

  async deleteCheckpoint(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.checkpoints = snap.checkpoints.filter((c) => c.id !== id);
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('score_checkpoints').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  // --------------------------------------------------------------------------
  // ONE-CLICK CLOUD DEMO SEED FOR NEW SUPABASE TEACHER ACCOUNT
  // --------------------------------------------------------------------------
  async seedInitialCloudData(teacherId: string): Promise<void> {
    if (!useLiveSupabase()) return;
    const sb = getSupabaseClient()!;
    const { INITIAL_DEMO_SNAPSHOT } = await import('../../data/demoSeed');
    const seed = INITIAL_DEMO_SNAPSHOT;
    const stuSeed = seed.students[0];

    const { data: stuRow, error: stuErr } = await sb
      .from('students')
      .insert({
        teacher_id: teacherId,
        name: stuSeed.name,
        pin_code: stuSeed.pin_code,
        current_listening: stuSeed.current_listening,
        current_reading: stuSeed.current_reading,
        target_score: stuSeed.target_score,
      })
      .select()
      .single();
    if (stuErr || !stuRow) throw new Error(stuErr?.message || 'Không thể tạo học sinh mẫu.');
    const studentId = stuRow.id as string;

    await sb.from('score_checkpoints').insert(
      seed.checkpoints.map((c) => ({
        teacher_id: teacherId,
        student_id: studentId,
        label: c.label,
        listening: c.listening,
        reading: c.reading,
        recorded_at: c.recorded_at,
        note: c.note ?? null,
      }))
    );

    const existingHw = await examDomain.getAssignmentPublicInfo('HW-460');
    const hwCode = existingHw ? `HW-${Math.floor(100 + Math.random() * 899)}` : 'HW-460';
    const existingDrill = await examDomain.getAssignmentPublicInfo('DRILL-P5');
    const drillCode = existingDrill ? `DRILL-${Math.floor(100 + Math.random() * 899)}` : 'DRILL-P5';

    const [asg1Seed, asg2Seed] = seed.assignments;
    const { data: asg1, error: asg1Err } = await sb
      .from('assignments')
      .insert({
        teacher_id: teacherId,
        student_id: studentId,
        code: hwCode,
        title: asg1Seed.title,
        type: asg1Seed.type,
        time_limit_minutes: asg1Seed.time_limit_minutes,
        show_result_immediately: asg1Seed.show_result_immediately,
      })
      .select()
      .single();
    if (asg1Err || !asg1) throw new Error(asg1Err?.message || 'Không thể tạo bài mẫu HW.');

    const { data: asg2 } = await sb
      .from('assignments')
      .insert({
        teacher_id: teacherId,
        student_id: studentId,
        code: drillCode,
        title: asg2Seed.title,
        type: asg2Seed.type,
        time_limit_minutes: asg2Seed.time_limit_minutes,
        show_result_immediately: asg2Seed.show_result_immediately,
      })
      .select()
      .single();

    const asg1QsSeed = seed.questions.filter((q) => q.assignment_id === asg1Seed.id);
    const { data: insertedQs1 } = await sb
      .from('questions')
      .insert(
        asg1QsSeed.map((q) => ({
          assignment_id: asg1.id,
          order_index: q.order_index,
          part: q.part,
          source_label: q.source_label,
          passage_text: q.passage_text ?? null,
          audio_url: q.audio_url ?? null,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
        }))
      )
      .select();

    if (asg2) {
      const asg2QsSeed = seed.questions.filter((q) => q.assignment_id === asg2Seed.id);
      await sb.from('questions').insert(
        asg2QsSeed.map((q) => ({
          assignment_id: asg2.id,
          order_index: q.order_index,
          part: q.part,
          source_label: q.source_label,
          passage_text: q.passage_text ?? null,
          audio_url: q.audio_url ?? null,
          question_text: q.question_text,
          options: q.options,
          correct_option: q.correct_option,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
        }))
      );
    }

    const subSeed = seed.submissions[0];
    const { data: insertedSub } = await sb
      .from('submissions')
      .insert({
        assignment_id: asg1.id,
        student_id: studentId,
        started_at: subSeed.started_at,
        submitted_at: subSeed.submitted_at,
        total_seconds: subSeed.total_seconds,
        score_correct: subSeed.score_correct,
        score_total: subSeed.score_total,
        tab_switch_count: subSeed.tab_switch_count,
        time_log_by_part: subSeed.time_log_by_part,
        status: subSeed.status,
      })
      .select()
      .single();

    if (insertedSub && insertedQs1) {
      const qIdBySeedId = new Map<string, string>();
      asg1QsSeed.forEach((sq) => {
        const match = (insertedQs1 as QuestionRecord[]).find(
          (iq) => iq.order_index === sq.order_index
        );
        if (match) qIdBySeedId.set(sq.id, match.id);
      });

      const ansRows = seed.submissionAnswers
        .filter((sa) => qIdBySeedId.has(sa.question_id))
        .map((sa) => ({
          submission_id: insertedSub.id,
          question_id: qIdBySeedId.get(sa.question_id)!,
          selected_option: sa.selected_option,
          initial_option: sa.initial_option ?? sa.selected_option,
          is_correct: sa.is_correct,
          is_lucky_guess: sa.is_lucky_guess,
          time_spent_seconds: sa.time_spent_seconds,
          answer_change_count: sa.answer_change_count,
          audio_replay_count: sa.audio_replay_count,
        }));
      if (ansRows.length > 0) {
        await sb.from('submission_answers').insert(ansRows);
      }

      await sb.from('error_bank').insert(
        seed.errorBank.map((eb) => ({
          teacher_id: teacherId,
          student_id: studentId,
          question_id: eb.question_id ? qIdBySeedId.get(eb.question_id) ?? null : null,
          source_label: eb.source_label,
          part: eb.part,
          question_text: eb.question_text,
          passage_text: eb.passage_text ?? null,
          options: eb.options,
          correct_option: eb.correct_option,
          selected_option: eb.selected_option ?? null,
          explanation: eb.explanation,
          evidence_sentence: eb.evidence_sentence ?? null,
          error_tags: eb.error_tags,
          teacher_note: eb.teacher_note,
          status: eb.status,
          consecutive_correct_count: eb.consecutive_correct_count,
          visual_chunks: eb.visual_chunks,
        }))
      );
    }

    await sb.from('vocab_cards').insert(
      seed.vocabCards.map((vc) => ({
        teacher_id: teacherId,
        student_id: studentId,
        word: vc.word,
        common_trap_meaning: vc.common_trap_meaning,
        toeic_meaning: vc.toeic_meaning,
        example_sentence: vc.example_sentence,
        source_label: vc.source_label,
        cohort: vc.cohort,
        next_review_at: vc.next_review_at,
        mastery_level: vc.mastery_level,
      }))
    );
  },

  // --------------------------------------------------------------------------
  // MILESTONE PROGRESS TRACKER (0% -> 100%)
  // --------------------------------------------------------------------------
  async getTeacherStudentProgress(
    studentId: string,
    workspaceHint?: WorkspaceSnapshot
  ): Promise<ProgressCalculationResult | null> {
    if (!useLiveSupabase()) {
      if (workspaceHint) {
        const summary = buildStudentProgressSummaryFromWorkspace(workspaceHint, studentId);
        return summary ? calculateStudentProgress(summary) : null;
      }
      const { demoGetTeacherStudentProgress } = await loadDemoStore();
      return demoGetTeacherStudentProgress(studentId);
    }
    const ws = workspaceHint ?? (await studentAuthDomain.fetchWorkspace());
    const summary = buildStudentProgressSummaryFromWorkspace(ws, studentId);
    return summary ? calculateStudentProgress(summary) : null;
  },

  async getStudentProgressByPin(
    pin: string,
    options?: { studentId?: string | null }
  ): Promise<ProgressCalculationResult | null> {
    const trimmedPin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      const { demoGetStudentProgressByPin } = await loadDemoStore();
      return demoGetStudentProgressByPin(trimmedPin, options?.studentId);
    }

    const sb = getSupabaseClient()!;
    const hasToken = Boolean(getSavedStudentSessionSync()?.sessionToken);
    if (trimmedPin || hasToken) {
      const { data, error } = await sb.rpc('get_student_progress_summary', {
        p_pin: trimmedPin,
      });

      if (!error && data) {
        return calculateStudentProgress(data as unknown as StudentProgressSummary);
      }
    }

    return null;
  },

  async updateStudentRoadmapConfig(
    studentId: string,
    config: StudentRoadmapConfigInput
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoUpdateStudentRoadmapConfig } = await loadDemoStore();
      demoUpdateStudentRoadmapConfig(studentId, config);
      return;
    }

    const sb = getSupabaseClient()!;
    const payload: Record<string, unknown> = {};
    if (config.baseline_listening !== undefined) payload.baseline_listening = config.baseline_listening;
    if (config.baseline_reading !== undefined) payload.baseline_reading = config.baseline_reading;
    if (config.current_listening !== undefined) payload.current_listening = config.current_listening;
    if (config.current_reading !== undefined) payload.current_reading = config.current_reading;
    if (config.target_score !== undefined) payload.target_score = config.target_score;
    if (config.buffer_target_score !== undefined) payload.buffer_target_score = config.buffer_target_score;
    if (config.target_listening !== undefined) payload.target_listening = config.target_listening;
    if (config.target_reading !== undefined) payload.target_reading = config.target_reading;
    if (config.completed_sessions !== undefined) payload.completed_sessions = config.completed_sessions;
    if (config.total_sessions !== undefined) payload.total_sessions = config.total_sessions;
    if (config.vocab_goal_count !== undefined) payload.vocab_goal_count = config.vocab_goal_count;

    if (Object.keys(payload).length === 0) return;
    const { error } = await sb.from('students').update(payload).eq('id', studentId);
    if (error) {
      if (error.message.includes('column') || error.code === '42703' || error.code === 'PGRST204') {
        throw new Error(
          'Vui lòng chạy file migration 016_milestone_progress_tracker.sql trên Supabase để lưu cấu hình Lộ trình.'
        );
      }
      throw new Error(error.message);
    }
  },

  async addScoreCheckpoint(
    studentId: string,
    payload: AddStudentScoreCheckpointInput
  ): Promise<StudentScoreCheckpointRecord> {
    if (!useLiveSupabase()) {
      const { demoAddScoreCheckpoint } = await loadDemoStore();
      return demoAddScoreCheckpoint(studentId, payload);
    }

    const sb = getSupabaseClient()!;
    const listening = Math.max(5, Math.min(495, Math.round(payload.listening_score)));
    const reading = Math.max(5, Math.min(495, Math.round(payload.reading_score)));

    const { data, error } = await sb
      .from('student_score_checkpoints')
      .insert({
        student_id: studentId,
        checkpoint_type: payload.checkpoint_type,
        session_number: payload.session_number ?? null,
        title: payload.title.trim() || 'Kiểm tra chốt mốc',
        listening_score: listening,
        reading_score: reading,
        lucky_guess_rate:
          payload.lucky_guess_rate === undefined || payload.lucky_guess_rate === null
            ? null
            : Number(payload.lucky_guess_rate),
        is_official_full_test: Boolean(
          payload.is_official_full_test || payload.checkpoint_type === 'full_test'
        ),
        note: payload.note ?? null,
        recorded_at: payload.recorded_at || new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      throw new Error(
        error.message.includes('student_score_checkpoints')
          ? 'Vui lòng chạy migration 016_milestone_progress_tracker.sql trên Supabase trước khi lưu Điểm Mốc.'
          : error.message
      );
    }

    const stuPatch: Record<string, unknown> = {};
    if (payload.sync_current_score) {
      stuPatch.current_listening = listening;
      stuPatch.current_reading = reading;
    }
    if (payload.completed_sessions !== undefined) {
      stuPatch.completed_sessions = Math.max(0, Math.round(payload.completed_sessions));
    }
    if (Object.keys(stuPatch).length > 0) {
      await sb.from('students').update(stuPatch).eq('id', studentId);
    }

    const row = data as StudentScoreCheckpointRecord;
    return {
      ...row,
      listening_score: Number(row.listening_score),
      reading_score: Number(row.reading_score),
      total_score:
        row.total_score !== undefined && row.total_score !== null
          ? Number(row.total_score)
          : listening + reading,
      lucky_guess_rate:
        row.lucky_guess_rate === null || row.lucky_guess_rate === undefined
          ? null
          : Number(row.lucky_guess_rate),
      is_official_full_test: Boolean(
        row.is_official_full_test || row.checkpoint_type === 'full_test'
      ),
    };
  },

  async deleteScoreCheckpoint(checkpointId: string): Promise<void> {
    if (!useLiveSupabase()) {
      const { demoDeleteScoreCheckpoint } = await loadDemoStore();
      demoDeleteScoreCheckpoint(checkpointId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { data: existing } = await sb
      .from('student_score_checkpoints')
      .select('student_id')
      .eq('id', checkpointId)
      .maybeSingle();

    const { error } = await sb
      .from('student_score_checkpoints')
      .delete()
      .eq('id', checkpointId);
    if (error) throw new Error(error.message);

    if (existing?.student_id) {
      const { data: latest } = await sb
        .from('student_score_checkpoints')
        .select('listening_score, reading_score')
        .eq('student_id', existing.student_id)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest) {
        await sb
          .from('students')
          .update({
            current_listening: Number(latest.listening_score),
            current_reading: Number(latest.reading_score),
          })
          .eq('id', existing.student_id);
      }
    }
  },
};
