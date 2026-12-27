import { readAllPages, WorkspaceCache } from '../pagedQuery';
import { normalizeErrorTagList, normalizeLegacyTag } from '../../constants/errorTaxonomy';
import {
  AssignmentFolderRecord,
  AssignmentRecord,
  ContentDistributionRecord,
  ErrorBankRecord,
  QuestionRecord,
  ReadingActivityRecord,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingSubmissionRecord,
  ResetTestStudentResult,
  ScoreCheckpointRecord,
  StudentHubPayload,
  StudentRecord,
  StudentScoreCheckpointRecord,
  StudentTagAttemptRecord,
  StudentTagMasteryRecord,
  SubmissionRecord,
  TeacherProfile,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabLibraryRecord,
  WorkspaceSnapshot,
  isTestStudentAccount,
  normalizeStudentRecord,
  resolveNextTestStudentFlag,
} from '../../types';
import { normalizeMasteryThreshold, setErrorMasteryThreshold } from '../../utils/errorMasteryConfig';
import { HOMEWORK_REVIEWED_FALLBACK_NOTE } from '../../utils/pendingGradingAuditor';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  isInvalidStudentPinError,
  saveStudentSessionSync,
  unwrapPinAuthRpcPayload,
} from '../../utils/studentSessionStorage';
import { saveStudyDirection } from '../../utils/vocabStudy';
import { classTrackService } from '../modules/classTrackService';
import { fetchContentDistributionsSafe } from '../modules/contentLibraryService';
import { setLocalReviewedAt } from '../modules/inboxReviewService';
import { getSupabaseClient } from '../supabaseClient';
import {
  DEMO_STORE_STORAGE_KEY,
  isMissingRpcError,
  loadDemoStore,
  useLiveSupabase,
} from './sharedRpcHelpers';

export const studentAuthDomain = {
  isLiveSupabase(): boolean {
    return useLiveSupabase();
  },

  // --------------------------------------------------------------------------
  // TEACHER AUTH
  // --------------------------------------------------------------------------
  async getCurrentTeacher(): Promise<TeacherProfile | null> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient();
      if (!sb) return null;
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      return {
        id: data.user.id,
        email: data.user.email ?? 'teacher@supabase',
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          data.user.email ||
          'Giáo viên TOEIC',
        mode: 'supabase',
      };
    }
    const { getDemoTeacherSession } = await loadDemoStore();
    return getDemoTeacherSession();
  },

  async signInTeacher(email: string, password: string): Promise<TeacherProfile> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient()!;
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        throw new Error(error?.message || 'Đăng nhập Supabase thất bại.');
      }
      void Promise.resolve(sb.rpc('claim_initial_solo_teacher')).catch(() => undefined);
      return {
        id: data.user.id,
        email: data.user.email ?? email,
        name:
          (data.user.user_metadata?.full_name as string | undefined) ||
          data.user.email ||
          'Giáo viên TOEIC',
        mode: 'supabase',
      };
    }
    const { loginDemoTeacher } = await loadDemoStore();
    return loginDemoTeacher(email, password);
  },

  async signUpTeacher(email: string, password: string, fullName: string): Promise<TeacherProfile> {
    if (!useLiveSupabase()) {
      throw new Error('Đăng ký tài khoản mới chỉ khả dụng khi đã kết nối Supabase Live.');
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });
    if (error || !data.user) {
      throw new Error(error?.message || 'Đăng ký tài khoản Supabase thất bại.');
    }
    return {
      id: data.user.id,
      email: data.user.email ?? email,
      name: fullName || email,
      mode: 'supabase',
    };
  },

  async signOutTeacher(): Promise<void> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient();
      await sb?.auth.signOut();
      return;
    }
    const { logoutDemoTeacher } = await loadDemoStore();
    logoutDemoTeacher();
  },

  // --------------------------------------------------------------------------
  // TEACHER WORKSPACE FETCH
  // --------------------------------------------------------------------------
  async fetchGradingDetails(kind: 'exam' | 'reading', id: string) {
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snapshot = loadDemoSnapshot();
      return {
        submissions: snapshot.submissions,
        answers: snapshot.submissionAnswers.filter(row => row.submission_id === id),
        activities: (snapshot.readingActivities ?? []).filter(row => row.section_id === id),
        section: snapshot.readingSections?.find(row => row.id === id),
      };
    }
    const sb = getSupabaseClient()!;
    if (kind === 'exam') {
      const target = await sb.from('submissions').select('student_id').eq('id', id).single();
      if (target.error) throw target.error;
      const [answers, history] = await Promise.all([
        readAllPages(sb.from('submission_answers').select('*', { count: 'exact' }).eq('submission_id', id).order('id')),
        readAllPages(sb.from('submissions').select('*', { count: 'exact' })
          .eq('student_id', target.data.student_id).order('submitted_at', { ascending: false }).order('id')),
      ]);
      if (answers.error) throw answers.error;
      if (history.error) throw history.error;
      return {
        answers: answers.data as WorkspaceSnapshot['submissionAnswers'],
        submissions: history.data as SubmissionRecord[], activities: [], section: null,
      };
    }
    const [activities, section] = await Promise.all([
      readAllPages(sb.from('reading_activities').select('*', { count: 'exact' })
        .eq('section_id', id).order('sort_order').order('id')),
      sb.from('reading_sections').select('*').eq('id', id).maybeSingle(),
    ]);
    if (activities.error) throw new Error(activities.error.message);
    if (section.error) throw new Error(section.error.message);
    return {
      answers: [], submissions: [] as SubmissionRecord[],
      activities: activities.data as ReadingActivityRecord[],
      section: section.data as ReadingSectionRecord | null,
    };
  },

  async fetchWorkspace(cache = new WorkspaceCache(), inboxOnly = false): Promise<WorkspaceSnapshot> {
    const normalizeQuestionRow = (q: QuestionRecord): QuestionRecord => {
      const script =
        typeof q.audio_script === 'string'
          ? q.audio_script
          : typeof q.audioScript === 'string'
            ? q.audioScript
            : '';
      return {
        ...q,
        audio_script: script,
        audioScript: script,
      };
    };

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const demoSnap = loadDemoSnapshot();
      return {
        ...demoSnap,
        questions: (demoSnap.questions ?? []).map(normalizeQuestionRow),
      };
    }

    const sb = getSupabaseClient()!;
    const [
      studentsRes,
      checkpointsRes,
      studentScoreCheckpointsRes,
      foldersRes,
      assignmentsRes,
      questionsRes,
      submissionsRes,
      answersRes,
      errorBankRes,
      tagAttemptsRes,
      tagMasteryRes,
      vocabRes,
      vocabLibRes,
      vocabGameRes,
      rBooksRes,
      rSectionsRes,
      rActivitiesRes,
      rSubsRes,
      distributionsRes,
      classData,
    ] = await Promise.all([
      cache.read('students', () => readAllPages(sb.from('students').select('*', { count: 'exact' }).order('created_at', { ascending: true }).order('id'))),
      cache.read('score_checkpoints', () => readAllPages(sb.from('score_checkpoints').select('*', { count: 'exact' }).order('recorded_at', { ascending: true }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('student_score_checkpoints', () => readAllPages(sb.from('student_score_checkpoints').select('*', { count: 'exact' }).order('recorded_at', { ascending: false }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('assignment_folders', () => readAllPages(sb.from('assignment_folders').select('*', { count: 'exact' }).order('sort_order', { ascending: true }).order('id'))),
      cache.read('assignments', () => readAllPages(sb.from('assignments').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id'))),
      cache.read('questions', () => readAllPages(sb.from('questions').select('*', { count: 'exact' }).order('order_index', { ascending: true }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('submissions', () => readAllPages(sb.from('submissions').select('*', { count: 'exact' }).order('submitted_at', { ascending: false }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('submission_answers', () => readAllPages(sb.from('submission_answers').select('*', { count: 'exact' }).order('id'))),
      cache.read('error_bank', () => readAllPages(sb.from('error_bank').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('student_tag_attempts', () => readAllPages(sb.from('student_tag_attempts').select('*', { count: 'exact' }).order('attempted_at', { ascending: false }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null, count: 0 })
        : cache.read('student_tag_mastery', () => readAllPages(sb.from('student_tag_mastery').select('*', { count: 'exact' }).order('updated_at', { ascending: false }).order('id'))),
      cache.read('vocab_cards', () => readAllPages(sb.from('vocab_cards').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id'))),
      cache.read('vocab_library', () => readAllPages(sb.from('vocab_library').select('*', { count: 'exact' }).order('updated_at', { ascending: false }).order('id'))),
      inboxOnly
        ? Promise.resolve({ data: [], error: null })
        : cache.read('vocab_game_sessions', async () =>
            await sb.from('vocab_game_sessions').select('*').order('played_at', { ascending: false }).limit(100)),
      cache.read('reading_books', () => readAllPages(sb.from('reading_books').select('*', { count: 'exact' }).order('created_at', { ascending: false }).order('id'))),
      inboxOnly
        ? cache.read('reading_sections:inbox', () => readAllPages(sb.from('reading_sections')
            .select('id,book_id,category,title,sort_order,is_unlocked,word_count', { count: 'exact' })
            .order('sort_order').order('id')))
        : cache.read('reading_sections', () => readAllPages(sb.from('reading_sections').select('*', { count: 'exact' }).order('sort_order').order('id'))),
      inboxOnly
        ? cache.read('reading_activities:inbox', () => readAllPages(sb.from('reading_activities').select('id,section_id,sort_order,title,activity_type,grading_mode', { count: 'exact' })
            .order('sort_order').order('id')))
        : cache.read('reading_activities', () => readAllPages(sb.from('reading_activities').select('*', { count: 'exact' }).order('sort_order', { ascending: true }).order('id'))),
      inboxOnly ? Promise.resolve({ data: [], error: null, count: 0 }) : cache.read('reading_submissions', () => readAllPages(sb.from('reading_submissions').select('*', { count: 'exact' }).order('updated_at', { ascending: false }).order('id'))),
      cache.read('content_distributions', () => fetchContentDistributionsSafe(sb)),
      cache.read('classes', () => classTrackService.fetchClassesAndMembers()),
    ]);

    const firstErr =
      studentsRes.error ||
      checkpointsRes.error ||
      assignmentsRes.error ||
      questionsRes.error ||
      submissionsRes.error ||
      answersRes.error ||
      rBooksRes.error || rSectionsRes.error || rActivitiesRes.error || rSubsRes.error ||
      tagAttemptsRes.error || tagMasteryRes.error ||
      errorBankRes.error ||
      vocabRes.error;

    if (firstErr) {
      throw new Error(`Lỗi tải dữ liệu Supabase: ${firstErr.message}`);
    }

    const normalizedVocabCards: VocabCardRecord[] = (
      (vocabRes.data ?? []) as VocabCardRecord[]
    ).map((c) => ({
      ...c,
      status: c.status ?? 'approved',
      requested_by: c.requested_by ?? 'teacher',
      student_note: c.student_note ?? null,
    }));

    let vocabLibrary: VocabLibraryRecord[] = [];
    if (!vocabLibRes.error && Array.isArray(vocabLibRes.data)) {
      vocabLibrary = (vocabLibRes.data as VocabLibraryRecord[]).map((l) => ({
        ...l,
        word_normalized: l.word_normalized || l.word.trim().toLowerCase(),
        tags: Array.isArray(l.tags) ? l.tags : [],
      }));
    } else {
      // Fallback tự suy diễn Kho chung từ các thẻ đã duyệt nếu bảng vocab_library chưa chạy migration
      const seen = new Map<string, VocabLibraryRecord>();
      for (const c of normalizedVocabCards) {
        if (c.status !== 'approved' || !c.word?.trim() || !c.toeic_meaning?.trim()) continue;
        const norm = c.word.trim().toLowerCase();
        if (!seen.has(norm)) {
          seen.set(norm, {
            id: c.library_id || `derived-${c.id}`,
            word: c.word.trim(),
            word_normalized: norm,
            part_of_speech: c.part_of_speech ?? '',
            toeic_meaning: c.toeic_meaning,
            common_trap_meaning: c.common_trap_meaning ?? '',
            example_sentence: c.example_sentence ?? '',
            media_url: c.media_url ?? null,
            media_type: c.media_type ?? null,
            tags: c.source_label ? [c.source_label] : [],
            created_at: c.created_at,
            updated_at: c.created_at,
          });
        }
      }
      vocabLibrary = Array.from(seen.values());
    }

    return {
      students: ((studentsRes.data ?? []) as StudentRecord[]).map(normalizeStudentRecord),
      checkpoints: (checkpointsRes.data ?? []) as ScoreCheckpointRecord[],
      studentScoreCheckpoints: studentScoreCheckpointsRes.error
        ? []
        : ((studentScoreCheckpointsRes.data ?? []) as StudentScoreCheckpointRecord[]).map((cp) => ({
            ...cp,
            listening_score: Number(cp.listening_score),
            reading_score: Number(cp.reading_score),
            total_score:
              cp.total_score !== undefined && cp.total_score !== null
                ? Number(cp.total_score)
                : Number(cp.listening_score) + Number(cp.reading_score),
            lucky_guess_rate:
              cp.lucky_guess_rate === null || cp.lucky_guess_rate === undefined
                ? null
                : Number(cp.lucky_guess_rate),
            is_official_full_test: Boolean(
              cp.is_official_full_test || cp.checkpoint_type === 'full_test'
            ),
          })),
      folders: foldersRes.error
        ? []
        : ((foldersRes.data ?? []) as AssignmentFolderRecord[]),
      assignments: ((assignmentsRes.data ?? []) as AssignmentRecord[]).map((a) => ({ ...a, status: a.status ?? 'published', tags: Array.isArray(a.tags) ? a.tags : [] })),
      progressIncomplete: Boolean(distributionsRes.error || rBooksRes.error || rSectionsRes.error ||
        rActivitiesRes.error || rSubsRes.error),
      contentDistributions: distributionsRes.error ? [] : ((distributionsRes.data ?? []) as ContentDistributionRecord[]),
      questions: ((questionsRes.data ?? []) as QuestionRecord[]).map(normalizeQuestionRow),
      submissions: (submissionsRes.data ?? []) as SubmissionRecord[],
      submissionAnswers: (answersRes.data ?? []) as WorkspaceSnapshot['submissionAnswers'],
      errorBank: ((errorBankRes.data ?? []) as ErrorBankRecord[]).map((eb) => {
        const normTags = normalizeErrorTagList(eb.error_tags ?? [], eb.part);
        const hasTags = normTags.length > 0;
        const tagSource = eb.tag_source ?? (hasTags ? 'teacher' : 'auto');
        const tagVerified =
          eb.tag_verified !== undefined
            ? Boolean(eb.tag_verified)
            : hasTags && tagSource === 'teacher';
        return {
          ...eb,
          error_tags: normTags,
          primary_tag: eb.primary_tag
            ? normalizeLegacyTag(eb.primary_tag, eb.part)
            : (normTags[0] ?? null),
          auto_tags: Array.isArray(eb.auto_tags) ? eb.auto_tags : [],
          tag_source: tagSource,
          tag_verified: tagVerified,
          auto_confidence:
            eb.auto_confidence !== undefined && eb.auto_confidence !== null
              ? Number(eb.auto_confidence)
              : 0,
          wrong_count: eb.wrong_count ?? 1,
          self_practice_correct_count: eb.self_practice_correct_count ?? 0,
          updated_at: eb.updated_at ?? eb.created_at,
        };
      }),
      studentTagAttempts: tagAttemptsRes.error
        ? []
        : ((tagAttemptsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id ?? ''),
            student_id: String(row.student_id ?? ''),
            tag_id: String(row.tag_id ?? '') as StudentTagAttemptRecord['tag_id'],
            question_id: (row.question_id as string | null) ?? null,
            assignment_id: (row.assignment_id as string | null) ?? null,
            submission_id: (row.submission_id as string | null) ?? null,
            is_correct: Boolean(row.is_correct),
            is_lucky_guess: Boolean(row.is_lucky_guess),
            time_spent_seconds: Number(row.time_spent_seconds ?? 0),
            audio_replay_count: Number(row.audio_replay_count ?? 0),
            is_unseen: Boolean(row.is_unseen),
            is_interleaved: Boolean(row.is_interleaved),
            cbt_passed: Boolean(row.cbt_passed ?? row.meets_cbt_threshold),
            attempt_date: String(row.attempt_date ?? ''),
            created_at: String(row.created_at ?? row.attempted_at ?? ''),
          })),
      studentTagMastery: tagMasteryRes.error
        ? []
        : ((tagMasteryRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
            id: String(row.id ?? ''),
            student_id: String(row.student_id ?? ''),
            tag_id: String(row.tag_id ?? '') as StudentTagMasteryRecord['tag_id'],
            status: String(row.status ?? 'weak') as StudentTagMasteryRecord['status'],
            unseen_correct_count: Number(row.unseen_correct_count ?? row.transfer_valid_passes ?? 0),
            unseen_wrong_count: Number(row.unseen_wrong_count ?? 0),
            unseen_distinct_days: Number(row.unseen_distinct_days ?? row.transfer_distinct_days ?? 0),
            interleaved_pass_count: Number(row.interleaved_pass_count ?? 0),
            recent_unseen_accuracy: Number(row.recent_unseen_accuracy ?? 0),
            mastered_at: (row.mastered_at as string | null) ?? null,
            relapsed_at: (row.relapsed_at as string | null) ?? null,
            last_attempted_at: (row.last_attempted_at as string | null) ?? null,
            updated_at: String(row.updated_at ?? ''),
          })),
      vocabCards: normalizedVocabCards,
      vocabLibrary,
      vocabGameSessions: vocabGameRes.error
        ? []
        : ((vocabGameRes.data ?? []) as VocabGameSessionRecord[]).map((g) => ({
            ...g,
            accuracy: g.accuracy !== null && g.accuracy !== undefined ? Number(g.accuracy) : null,
            missed_words: Array.isArray(g.missed_words) ? g.missed_words : [],
          })),
      readingBooks: rBooksRes.error ? [] : ((rBooksRes.data ?? []) as ReadingBookRecord[]).map((b) => ({
        ...b, tags: Array.isArray(b.tags) ? b.tags : [], folder_id: b.folder_id ?? null, assigned_student_ids: Array.isArray(b.assigned_student_ids) ? b.assigned_student_ids : [],
      })),
      readingSections: rSectionsRes.error
        ? []
        : ((rSectionsRes.data ?? []) as ReadingSectionRecord[]),
      readingActivities: rActivitiesRes.error
        ? []
        : ((rActivitiesRes.data ?? []) as ReadingActivityRecord[]),
      readingSubmissions: rSubsRes.error
        ? []
        : ((rSubsRes.data ?? []) as ReadingSubmissionRecord[]),
      classes: classData.classes,
      classMembers: classData.classMembers,
    };
  },

  // --------------------------------------------------------------------------
  // SUBMISSIONS
  // --------------------------------------------------------------------------
  async markSubmissionReviewed(
    submissionId: string,
    teacherFeedback?: string
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    const cleanFb = teacherFeedback?.trim();
    setLocalReviewedAt('exam', submissionId, nowIso);
    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      snap.submissions = snap.submissions.map((s) =>
        s.id === submissionId
          ? {
              ...s,
              status: s.status === 'submitted' ? 'reviewed' : s.status,
              teacher_reviewed_at: nowIso,
              ...(cleanFb ? { teacher_feedback: cleanFb } : {}),
            }
          : s
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const updatePayload: Record<string, unknown> = {
      status: 'reviewed',
      teacher_reviewed_at: nowIso,
    };
    if (cleanFb) updatePayload.teacher_feedback = cleanFb;
    const { error } = await sb
      .from('submissions')
      .update(updatePayload)
      .eq('id', submissionId);
    if (error && /teacher_reviewed_at/i.test(error.message)) {
      const { error: fallbackErr } = await sb
        .from('submissions')
        .update({
          status: 'reviewed',
          teacher_feedback: cleanFb || HOMEWORK_REVIEWED_FALLBACK_NOTE,
        })
        .eq('id', submissionId);
      if (fallbackErr) throw new Error(fallbackErr.message);
      return;
    }
    if (error) throw new Error(error.message);
  },

  // --------------------------------------------------------------------------
  // STUDENTS
  // --------------------------------------------------------------------------
  async upsertStudent(
    teacherId: string,
    student: Omit<StudentRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<StudentRecord> {
    const resolvedTestFlag =
      student.isTestStudent !== undefined ||
      student.is_test_student !== undefined ||
      student.is_demo_account !== undefined
        ? isTestStudentAccount(student)
        : undefined;

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot, makeId, saveDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      if (student.id) {
        let updated: StudentRecord | null = null;
        snap.students = snap.students.map((s) => {
          if (s.id === student.id) {
            const flag =
              resolvedTestFlag !== undefined
                ? resolveNextTestStudentFlag(student, s)
                : isTestStudentAccount(s);
            updated = normalizeStudentRecord<StudentRecord>({
              ...s,
              ...student,
              is_test_student: flag,
              isTestStudent: flag,
              is_demo_account: flag,
            });
            return updated;
          }
          return s;
        });
        saveDemoSnapshot(snap);
        return updated!;
      }
      const flag = resolvedTestFlag ?? false;
      const created = normalizeStudentRecord<StudentRecord>({
        id: makeId('stu'),
        name: student.name,
        pin_code: student.pin_code,
        current_listening: student.current_listening,
        current_reading: student.current_reading,
        target_score: student.target_score,
        is_test_student: flag,
        isTestStudent: flag,
        is_demo_account: flag,
        created_at: new Date().toISOString(),
      });
      snap.students.push(created);
      saveDemoSnapshot(snap);
      return created;
    }

    const sb = getSupabaseClient()!;
    if (student.id) {
      const patch: Record<string, unknown> = {
        name: student.name,
        pin_code: student.pin_code,
        current_listening: student.current_listening,
        current_reading: student.current_reading,
        target_score: student.target_score,
      };
      if (resolvedTestFlag !== undefined) {
        patch.is_test_student = resolvedTestFlag;
        patch.is_demo_account = resolvedTestFlag;
      }
      let { data, error } = await sb
        .from('students')
        .update(patch)
        .eq('id', student.id)
        .select()
        .single();
      if (error && /(is_test_student|is_demo_account)/i.test(error.message)) {
        const {
          is_test_student: _it,
          is_demo_account: _id,
          ...legacyPatch
        } = patch;
        const retry = await sb
          .from('students')
          .update(legacyPatch)
          .eq('id', student.id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      return normalizeStudentRecord(data as StudentRecord);
    }

    const { isTestStudent: _its, ...restStudent } = student;
    const flag = resolvedTestFlag ?? false;
    const insertPayload: Record<string, unknown> = {
      ...restStudent,
      teacher_id: teacherId,
      is_test_student: flag,
      is_demo_account: flag,
    };
    let { data, error } = await sb
      .from('students')
      .insert(insertPayload)
      .select()
      .single();
    if (error && /(is_test_student|is_demo_account)/i.test(error.message)) {
      const {
        is_test_student: _it,
        is_demo_account: _id,
        ...legacyInsert
      } = insertPayload;
      const retry = await sb
        .from('students')
        .insert(legacyInsert)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return normalizeStudentRecord(data as StudentRecord);
  },

  async createQuickTestStudent(
    teacherId?: string,
    options?: { name?: string }
  ): Promise<StudentRecord> {
    return classTrackService.createQuickTestStudent(teacherId, options);
  },

  async resetTestStudentData(studentId: string): Promise<ResetTestStudentResult> {
    return classTrackService.resetTestStudentData(studentId);
  },

  // --------------------------------------------------------------------------
  // STUDENT HUB LOGIN & REALTIME SYNC
  // --------------------------------------------------------------------------
  async loginStudentHub(pin: string): Promise<StudentHubPayload> {
    const cleanPin = pin.trim();
    const existingToken = getSavedStudentSessionSync()?.sessionToken?.trim() ?? '';
    if (!cleanPin && !existingToken) {
      throw new Error('Vui lòng nhập mã PIN học sinh.');
    }
    if (!useLiveSupabase()) {
      const { demoLoginStudentHub } = await loadDemoStore();
      return demoLoginStudentHub(cleanPin || getSavedStudentSessionSync()?.pin || '');
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('login_student_hub', {
      p_pin: cleanPin,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC login_student_hub chưa được cập nhật trên Supabase. Vui lòng chạy lại migration mới nhất.'
        );
      }
      if (
        isInvalidStudentPinError(error.message) &&
        (!cleanPin ||
          getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
            cleanPin.trim().toUpperCase())
      ) {
        clearStudentSessionSync();
      }
      throw new Error(error.message);
    }
    let raw: StudentHubPayload;
    try {
      raw = unwrapPinAuthRpcPayload(data as unknown as StudentHubPayload);
    } catch (rpcErr) {
      const msg = rpcErr instanceof Error ? rpcErr.message : String(rpcErr ?? '');
      if (
        isInvalidStudentPinError(msg) &&
        (!cleanPin ||
          getSavedStudentSessionSync()?.pin?.trim().toUpperCase() ===
            cleanPin.trim().toUpperCase())
      ) {
        clearStudentSessionSync();
      }
      throw rpcErr instanceof Error ? rpcErr : new Error(msg);
    }
    if (raw?.pedagogy_settings?.mastery_streak_threshold !== undefined) {
      setErrorMasteryThreshold(
        normalizeMasteryThreshold(raw.pedagogy_settings.mastery_streak_threshold)
      );
    }
    if (raw?.student?.vocab_study_direction) {
      saveStudyDirection(raw.student.vocab_study_direction);
    }
    if (raw?.student?.id && raw.session_token) {
      // Never persist plaintext PIN in browser storage once a server-issued session_token is active
      saveStudentSessionSync({
        studentId: raw.student.id,
        pin: '',
        name: raw.student.name,
        teacherId: raw.student.teacher_id ?? null,
        sessionToken: raw.session_token,
        sessionExpiresAt: raw.session_expires_at ?? null,
      });
    }
    const rawCards = raw.vocab_cards ?? [];
    const testStuFlag = isTestStudentAccount(raw.student);
    return {
      ...raw,
      student: raw.student
        ? {
            ...raw.student,
            is_test_student: testStuFlag,
            isTestStudent: testStuFlag,
          }
        : raw.student,
      assignments: (raw.assignments ?? []).filter((a) => (a.status ?? 'published') === 'published'),
      vocab_cards: rawCards.filter((c) => (c.status ?? 'approved') === 'approved'),
      pending_vocab_cards:
        raw.pending_vocab_cards ?? rawCards.filter((c) => c.status === 'pending'),
      recent_game_sessions: (raw.recent_game_sessions ?? []).map((g) => ({
        ...g,
        accuracy: g.accuracy !== null && g.accuracy !== undefined ? Number(g.accuracy) : null,
        missed_words: Array.isArray(g.missed_words) ? g.missed_words : [],
      })),
    };
  },

  async issueStudentQuickLoginLink(
    studentId: string,
    ttlHours = 168
  ): Promise<{
    student_id: string;
    student_name: string;
    quick_token: string;
    expires_at: string;
    url: string;
  }> {
    const buildLink = (token: string) => {
      if (typeof window === 'undefined') return `/student?quick_token=${encodeURIComponent(token)}`;
      if (window.location.protocol === 'file:') {
        return `${window.location.href.split('#')[0]}#/student?quick_token=${encodeURIComponent(token)}`;
      }
      return `${window.location.origin}/student?quick_token=${encodeURIComponent(token)}`;
    };

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const stu = snap.students.find((s) => s.id === studentId);
      if (!stu) throw new Error('Không tìm thấy học sinh trong Demo Mode.');
      const demoToken = `demo_${stu.id}_${stu.pin_code}`;
      return {
        student_id: stu.id,
        student_name: stu.name,
        quick_token: demoToken,
        expires_at: new Date(Date.now() + ttlHours * 3600_000).toISOString(),
        url: buildLink(demoToken),
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('teacher_issue_student_login_link', {
      p_student_id: studentId,
      p_ttl_hours: ttlHours,
    });
    if (error) {
      throw new Error(error.message || 'Không thể tạo liên kết đăng nhập 1-chạm.');
    }
    const payload = (data ?? {}) as {
      student_id?: string;
      student_name?: string;
      quick_token?: string;
      expires_at?: string;
    };
    const token = String(payload.quick_token ?? '').trim();
    if (!token) {
      throw new Error('Không nhận được mã đăng nhập 1-chạm từ máy chủ.');
    }
    return {
      student_id: payload.student_id ?? studentId,
      student_name: payload.student_name ?? 'Học sinh',
      quick_token: token,
      expires_at: payload.expires_at ?? new Date(Date.now() + ttlHours * 3600_000).toISOString(),
      url: buildLink(token),
    };
  },

  async redeemStudentLoginLink(token: string): Promise<{
    studentId: string;
    name: string | null;
    teacherId: string | null;
    sessionToken: string | null;
    sessionExpiresAt: string | null;
    pin: string;
  }> {
    const clean = token.trim();
    if (!clean) {
      throw new Error('Liên kết đăng nhập không hợp lệ.');
    }

    if (!useLiveSupabase()) {
      const { loadDemoSnapshot } = await loadDemoStore();
      const snap = loadDemoSnapshot();
      const m = clean.match(/^demo_([^_]+)_(.+)$/);
      const stu = m
        ? snap.students.find((s) => s.id === m[1] || s.pin_code === m[2])
        : snap.students[0];
      if (!stu) throw new Error('Không tìm thấy học sinh Demo tương ứng.');
      saveStudentSessionSync({
        studentId: stu.id,
        pin: stu.pin_code,
        name: stu.name,
        teacherId: null,
      });
      return {
        studentId: stu.id,
        name: stu.name,
        teacherId: null,
        sessionToken: null,
        sessionExpiresAt: null,
        pin: stu.pin_code,
      };
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('redeem_student_login_link', {
      p_token: clean,
    });
    if (error) {
      throw new Error(error.message || 'Liên kết đăng nhập đã hết hạn hoặc không hợp lệ.');
    }
    const payload = unwrapPinAuthRpcPayload(
      data as unknown as {
        ok?: boolean;
        error_code?: string;
        error_message?: string;
        student?: { id?: string; name?: string; teacher_id?: string | null };
        session_token?: string | null;
        session_expires_at?: string | null;
      }
    );
    const stuId = String(payload?.student?.id ?? '').trim();
    const sessToken = String(payload?.session_token ?? '').trim();
    if (!stuId || !sessToken) {
      throw new Error('Không thể khởi tạo phiên học sinh từ liên kết đăng nhập.');
    }
    saveStudentSessionSync({
      studentId: stuId,
      pin: '',
      name: payload.student?.name ?? null,
      teacherId: payload.student?.teacher_id ?? null,
      sessionToken: sessToken,
      sessionExpiresAt: payload.session_expires_at ?? null,
    });
    return {
      studentId: stuId,
      name: payload.student?.name ?? null,
      teacherId: payload.student?.teacher_id ?? null,
      sessionToken: sessToken,
      sessionExpiresAt: payload.session_expires_at ?? null,
      pin: '',
    };
  },

  subscribeToSubmissions(onUpdate: () => void): () => void {
    if (!useLiveSupabase()) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === DEMO_STORE_STORAGE_KEY) onUpdate();
      };
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
    const sb = getSupabaseClient();
    if (!sb) return () => {};
    const channel = sb
      .channel('submissions-inbox-sync')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'submissions' },
        () => onUpdate()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'vocab_game_sessions' },
        () => onUpdate()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reading_submissions' },
        () => onUpdate()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'vocab_cards' },
        () => onUpdate()
      )
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  },
};
