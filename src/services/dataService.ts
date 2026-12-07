import { INITIAL_DEMO_SNAPSHOT } from '../data/demoSeed';
import { buildEllisIslandSeedBundle } from '../data/ellisIslandSeed';
import {
  buildWorkspaceQuestionLookup,
  extractCanonicalQuestionCode,
  formatCanonicalCodeLabel,
  resolveQuestionRealAudioAndScript,
} from '../utils/questionAudioResolver';
import { isSubmissionRedoPendingForStudent } from '../utils/readingFeedbackCodec';
import { isReadingSubmissionCompleted } from '../utils/readingProgressHelper';
import { extractReadingFeedbackPreview } from './modules/feedbackReceiptService';
import {
  normalizeErrorTagList,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  AddStudentScoreCheckpointInput,
  AnswerOption,
  AssignmentFolderRecord,
  AssignmentRecord,
  AssignmentStatus,
  AutoTagAnalysisSubmitItem,
  ErrorBankRecord,
  ErrorReviewAttemptResult,
  ErrorTag,
  ProgressCalculationResult,
  QuestionChunkHighlight,
  QuestionRecord,
  ReadingActivityRecord,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  ResetAssignmentResult,
  ScoreCheckpointRecord,
  StudentAnswerSubmitItem,
  StudentExamStartPayload,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentProgressSummary,
  StudentPublicExamInfo,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  StudentRecord,
  StudentRoadmapConfigInput,
  StudentScoreCheckpointRecord,
  StudentSubmissionResult,
  StudentTagAttemptRecord,
  StudentTagMasteryRecord,
  StudentVocabDeckPayload,
  StudentVocabRequestResult,
  StudentWeaknessPendingAssignment,
  StudentWeaknessProfilePayload,
  SubmissionRecord,
  TagAttemptSubmitItem,
  TeacherProfile,
  TimeLogByPartSeconds,
  ToeicPart,
  VocabBulkImportItem,
  VocabBulkImportMode,
  VocabBulkImportResult,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
  VocabLibraryRecord,
  VocabMediaType,
  WorkspaceSnapshot,
} from '../types';
import {
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../utils/progressEngine';
import { DraftQuestionInput, EditableQuestionDraft } from '../utils/bulkParser';
import { ParsedReadingBookDraft } from '../utils/readingBulkParser';
import { autoTagErrorQuestion } from '../utils/errorAutoTagger';
import { getErrorMasteryThreshold } from '../utils/errorMasteryConfig';
import { evaluateReadingSection } from '../utils/readingEngine';
import { computePartStatsFromWorkspace } from '../utils/recommendationEngine';
import { getTodayDateString } from '../utils/srs';
import {
  DEMO_STORE_KEY,
  QuestionOutcomeSyncItem,
  SyncQuestionOutcomesResult,
  demoAddScoreCheckpoint,
  demoAddStudentVocabByPin,
  demoApprovePendingVocabCard,
  demoAssignLibraryItemsToStudents,
  demoBackfillAutoTagsForStudent,
  demoReanalyzeListeningErrorsFromScript,
  demoBulkApproveMatchedPendingCards,
  demoBulkVerifyErrorBankItems,
  demoDeleteReadingBook,
  demoDeleteReadingSection,
  demoDeleteScoreCheckpoint,
  demoDeleteSingleSubmission,
  demoDeleteVocabLibraryItem,
  demoGetAssignmentPublicInfo,
  demoGetReadingBookDetail,
  demoGetStudentProgressByPin,
  demoGetStudentReadingBooks,
  demoGetStudentVocabDeck,
  demoGetStudentWeaknessProfile,
  demoGetTeacherStudentHubPreview,
  demoGetTeacherStudentProgress,
  demoGetTeacherVocabPreview,
  demoUpdateStudentRoadmapConfig,
  demoGradeStudentVocabCard,
  demoGradeVocabCardAsTeacher,
  demoLoginStudentHub,
  demoRecordErrorReviewAttempt,
  demoRecordSelfPracticeAttempt,
  demoUnlockErrorReviewEarly,
  demoRejectPendingVocabCard,
  demoResetAssignmentData,
  demoResetReadingSubmission,
  demoReviewReadingSubmission,
  demoSaveStudentReadingSection,
  demoSaveVocabGameSession,
  demoSeedEllisIslandBook,
  demoStartStudentExam,
  demoStartTeacherPreview,
  demoStudentAddSharedVocabWord,
  demoStudentRequestVocabCard,
  demoSubmitStudentExam,
  demoSyncStudentQuestionOutcomes,
  demoUpdateErrorBankTags,
  demoUpdateReadingActivityAnswerKey,
  demoUpsertReadingBook,
  demoImportReadingBookBulk,
  demoUpsertReadingSection,
  demoUpsertVocabLibraryItem,
  demoVerifyErrorBankItem,
  getDemoTeacherSession,
  loadDemoSnapshot,
  loginDemoTeacher,
  logoutDemoTeacher,
  makeId,
  saveDemoSnapshot,
  upsertDemoLibraryEntryInSnap,
} from './demoStore';
import { assertNoBase64MediaUrl } from './audioUrlService';
import { classTrackService } from './modules/classTrackService';
import { setLocalReviewedAt } from './modules/inboxReviewService';
import { HOMEWORK_REVIEWED_FALLBACK_NOTE } from '../utils/pendingGradingAuditor';
import {
  clearStudentSessionSync,
  getSavedStudentSessionSync,
  saveStudentSessionSync,
} from '../utils/studentSessionStorage';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export function getExamDraftStorageKey(code: string): string {
  return `toeic_exam_draft_${code.trim().toUpperCase()}`;
}

export function resolveEffectiveStudentPin(pin?: string | null): string {
  const direct = String(pin ?? '').trim();
  if (direct) return direct;
  return getSavedStudentSessionSync()?.pin ?? '';
}

export function saveStudentSession(
  studentId: string,
  pin: string,
  meta?: { name?: string | null; teacherId?: string | null }
): void {
  saveStudentSessionSync({
    studentId,
    pin,
    name: meta?.name,
    teacherId: meta?.teacherId,
  });
}

export function loadStudentSession(): {
  studentId: string;
  pin: string;
  name?: string | null;
  teacherId?: string | null;
} | null {
  return getSavedStudentSessionSync();
}

export function clearStudentSession(): void {
  clearStudentSessionSync();
}

export function clearAssignmentBrowserDraft(code: string): boolean {
  if (typeof window === 'undefined' || !code.trim()) return false;
  const key = getExamDraftStorageKey(code);
  try {
    const existed = localStorage.getItem(key) !== null;
    localStorage.removeItem(key);
    return existed;
  } catch {
    return false;
  }
}

function useLiveSupabase(): boolean {
  return isSupabaseConfigured();
}

function isMissingRpcError(message: string): boolean {
  return /could not find the function|schema cache|does not exist/i.test(message);
}

function isMissingColumnOrTableError(message: string): boolean {
  return /column .* does not exist|could not find the .* column|relation .* does not exist|schema cache/i.test(
    message
  );
}

async function syncWordToSupabaseLibrary(entry: {
  word: string;
  part_of_speech?: string;
  toeic_meaning: string;
  common_trap_meaning?: string;
  example_sentence?: string;
  media_url?: string | null;
  media_type?: VocabMediaType | null;
  source_tag?: string;
}): Promise<VocabLibraryRecord | null> {
  const sb = getSupabaseClient();
  const cleanWord = entry.word.trim();
  const cleanMeaning = entry.toeic_meaning.trim();
  if (!sb || !cleanWord || !cleanMeaning) return null;

  const norm = cleanWord.toLowerCase();
  const nowIso = new Date().toISOString();

  try {
    const { data: existing, error: selErr } = await sb
      .from('vocab_library')
      .select('*')
      .eq('word_normalized', norm)
      .maybeSingle();

    if (selErr) {
      return null;
    }

    if (existing) {
      const prev = existing as VocabLibraryRecord;
      const mergedTags = Array.from(
        new Set([
          ...(Array.isArray(prev.tags) ? prev.tags : []),
          ...(entry.source_tag?.trim() ? [entry.source_tag.trim()] : []),
        ])
      );
      const { data: updated, error: updErr } = await sb
        .from('vocab_library')
        .update({
          word: cleanWord,
          part_of_speech: entry.part_of_speech?.trim() || prev.part_of_speech || '',
          toeic_meaning: cleanMeaning,
          common_trap_meaning:
            entry.common_trap_meaning?.trim() || prev.common_trap_meaning || '',
          example_sentence:
            entry.example_sentence?.trim() || prev.example_sentence || '',
          media_url: entry.media_url ?? prev.media_url ?? null,
          media_type: entry.media_type ?? prev.media_type ?? null,
          tags: mergedTags,
          updated_at: nowIso,
        })
        .eq('id', prev.id)
        .select()
        .single();
      if (updErr || !updated) return prev;
      return updated as VocabLibraryRecord;
    }

    const { data: inserted, error: insErr } = await sb
      .from('vocab_library')
      .insert({
        word: cleanWord,
        part_of_speech: entry.part_of_speech?.trim() || '',
        toeic_meaning: cleanMeaning,
        common_trap_meaning: entry.common_trap_meaning?.trim() || '',
        example_sentence: entry.example_sentence?.trim() || '',
        media_url: entry.media_url ?? null,
        media_type: entry.media_type ?? null,
        tags: entry.source_tag?.trim() ? [entry.source_tag.trim()] : [],
        updated_at: nowIso,
      })
      .select()
      .single();
    if (insErr || !inserted) return null;
    return inserted as VocabLibraryRecord;
  } catch {
    return null;
  }
}

export const dataService = {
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
    return getDemoTeacherSession();
  },

  async signInTeacher(email: string, password: string): Promise<TeacherProfile> {
    if (useLiveSupabase()) {
      const sb = getSupabaseClient()!;
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data.user) {
        throw new Error(error?.message || 'Đăng nhập Supabase thất bại.');
      }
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
    logoutDemoTeacher();
  },

  // --------------------------------------------------------------------------
  // TEACHER WORKSPACE FETCH
  // --------------------------------------------------------------------------
  async fetchWorkspace(): Promise<WorkspaceSnapshot> {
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
      classData,
    ] = await Promise.all([
      sb.from('students').select('*').order('created_at', { ascending: true }),
      sb.from('score_checkpoints').select('*').order('recorded_at', { ascending: true }),
      sb.from('student_score_checkpoints').select('*').order('recorded_at', { ascending: false }),
      sb.from('assignment_folders').select('*').order('sort_order', { ascending: true }),
      sb.from('assignments').select('*').order('created_at', { ascending: false }),
      sb.from('questions').select('*').order('order_index', { ascending: true }),
      sb.from('submissions').select('*').order('submitted_at', { ascending: false }),
      sb.from('submission_answers').select('*'),
      sb.from('error_bank').select('*').order('created_at', { ascending: false }),
      sb.from('student_tag_attempts').select('*').order('attempted_at', { ascending: false }),
      sb.from('student_tag_mastery').select('*').order('updated_at', { ascending: false }),
      sb.from('vocab_cards').select('*').order('created_at', { ascending: false }),
      sb.from('vocab_library').select('*').order('updated_at', { ascending: false }),
      sb.from('vocab_game_sessions').select('*').order('played_at', { ascending: false }).limit(100),
      sb.from('reading_books').select('*').order('created_at', { ascending: false }),
      sb.from('reading_sections').select('*').order('sort_order', { ascending: true }),
      sb.from('reading_activities').select('*').order('sort_order', { ascending: true }),
      sb.from('reading_submissions').select('*').order('updated_at', { ascending: false }),
      classTrackService.fetchClassesAndMembers(),
    ]);

    const firstErr =
      studentsRes.error ||
      checkpointsRes.error ||
      assignmentsRes.error ||
      questionsRes.error ||
      submissionsRes.error ||
      answersRes.error ||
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
      students: (studentsRes.data ?? []) as StudentRecord[],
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
      assignments: ((assignmentsRes.data ?? []) as AssignmentRecord[]).map((a) => ({
        ...a,
        status: a.status ?? 'published',
      })),
      questions: ((questionsRes.data ?? []) as QuestionRecord[]).map(
        normalizeQuestionRow
      ),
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
      readingBooks: rBooksRes.error
        ? []
        : ((rBooksRes.data ?? []) as ReadingBookRecord[]).map((b) => ({
            ...b,
            assigned_student_ids: Array.isArray(b.assigned_student_ids)
              ? b.assigned_student_ids
              : [],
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
  // STUDENTS & CHECKPOINTS
  // --------------------------------------------------------------------------
  async upsertStudent(
    teacherId: string,
    student: Omit<StudentRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<StudentRecord> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      if (student.id) {
        let updated: StudentRecord | null = null;
        snap.students = snap.students.map((s) => {
          if (s.id === student.id) {
            updated = { ...s, ...student };
            return updated;
          }
          return s;
        });
        saveDemoSnapshot(snap);
        return updated!;
      }
      const created: StudentRecord = {
        id: makeId('stu'),
        name: student.name,
        pin_code: student.pin_code,
        current_listening: student.current_listening,
        current_reading: student.current_reading,
        target_score: student.target_score,
        created_at: new Date().toISOString(),
      };
      snap.students.push(created);
      saveDemoSnapshot(snap);
      return created;
    }

    const sb = getSupabaseClient()!;
    if (student.id) {
      const { data, error } = await sb
        .from('students')
        .update({
          name: student.name,
          pin_code: student.pin_code,
          current_listening: student.current_listening,
          current_reading: student.current_reading,
          target_score: student.target_score,
        })
        .eq('id', student.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as StudentRecord;
    }
    const { data, error } = await sb
      .from('students')
      .insert({ ...student, teacher_id: teacherId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as StudentRecord;
  },

  async addCheckpoint(
    teacherId: string,
    cp: Omit<ScoreCheckpointRecord, 'id'>
  ): Promise<ScoreCheckpointRecord> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const created: ScoreCheckpointRecord = { id: makeId('cp'), ...cp };
      snap.checkpoints.push(created);
      // Also update student's current L/R to latest checkpoint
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
  // ASSIGNMENTS & QUESTIONS
  // --------------------------------------------------------------------------
  async createAssignmentWithQuestions(
    teacherId: string,
    assignment: Omit<AssignmentRecord, 'id' | 'created_at'>,
    questions: DraftQuestionInput[]
  ): Promise<{ assignment: AssignmentRecord; questions: QuestionRecord[] }> {
    if (!useLiveSupabase()) {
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

    // Fallback khi Supabase chưa chạy migration RPC reset_assignment_data:
    // Xóa trực tiếp qua RLS của giáo viên (submission_answers tự cascade theo submissions)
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
  // ASSIGNMENT FOLDERS & QUESTION CHUNK HIGHLIGHTS
  // --------------------------------------------------------------------------
  async upsertAssignmentFolder(
    teacherId: string,
    folder: Omit<AssignmentFolderRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<AssignmentFolderRecord> {
    if (!useLiveSupabase()) {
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

  async updateQuestionChunks(
    questionId: string,
    chunks: QuestionChunkHighlight[]
  ): Promise<void> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      snap.questions = snap.questions.map((q) =>
        q.id === questionId ? { ...q, chunk_highlights: chunks } : q
      );
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('questions')
      .update({ chunk_highlights: chunks })
      .eq('id', questionId);
    if (error && !isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }
  },

  async updateQuestionAudioScript(
    questionId: string,
    audioScript: string | null,
    questionCode?: string | null
  ): Promise<{
    updatedCount: number;
    syncedQuestionIds: string[];
    canonicalCode: string | null;
    audioScript: string | null;
  }> {
    const clean = audioScript && audioScript.trim() ? audioScript.trim() : null;

    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const targetQ = snap.questions.find((q) => q.id === questionId);
      const codeObj = extractCanonicalQuestionCode(
        questionCode || targetQ?.source_label,
        targetQ?.question_text,
        targetQ?.audio_url
      );
      const targetCanonical = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
      const syncedIds = new Set<string>([questionId]);

      snap.questions = snap.questions.map((q) => {
        if (q.id === questionId) {
          return { ...q, audio_script: clean ?? '', audioScript: clean ?? '' };
        }
        if (targetCanonical) {
          const mateCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          if (mateCode && mateCode === targetCanonical) {
            syncedIds.add(q.id);
            return { ...q, audio_script: clean ?? '', audioScript: clean ?? '' };
          }
        }
        return q;
      });

      snap.errorBank = snap.errorBank.map((eb) => {
        if (eb.question_id && syncedIds.has(eb.question_id)) {
          return { ...eb, audio_script: clean };
        }
        if (targetCanonical) {
          const ebCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(eb.source_label, eb.question_text, eb.audio_url)
          )?.toLowerCase();
          if (ebCode && ebCode === targetCanonical) {
            return { ...eb, audio_script: clean };
          }
        }
        return eb;
      });

      saveDemoSnapshot(snap);
      return {
        updatedCount: syncedIds.size,
        syncedQuestionIds: Array.from(syncedIds),
        canonicalCode: targetCanonical,
        audioScript: clean,
      };
    }

    const sb = getSupabaseClient()!;
    const rpcRes = await sb.rpc('save_and_sync_question_audio_script', {
      p_question_id: questionId,
      p_audio_script: clean,
      p_question_code: questionCode ?? null,
    });

    if (!rpcRes.error && rpcRes.data) {
      const payload = rpcRes.data as {
        updated_count?: number;
        synced_question_ids?: string[];
        canonical_code?: string | null;
        audio_script?: string | null;
      };
      const syncedIds = Array.isArray(payload.synced_question_ids)
        ? payload.synced_question_ids
        : [questionId];
      return {
        updatedCount: Math.max(1, Number(payload.updated_count ?? syncedIds.length)),
        syncedQuestionIds: syncedIds,
        canonicalCode: payload.canonical_code ?? null,
        audioScript: payload.audio_script ?? clean,
      };
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    // Fallback khi DB chưa chạy migration 014: ép .select() để phát hiện lỗi 0-row do RLS
    const { data: updatedRows, error } = await sb
      .from('questions')
      .update({ audio_script: clean })
      .eq('id', questionId)
      .select('id, audio_script');
    if (error) {
      throw new Error(`Không thể lưu Audio Script vào Database: ${error.message}`);
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error(
        'Database chặn quyền cập nhật bảng questions (0 dòng được lưu do thiếu RLS FOR UPDATE). Vui lòng chạy migration 014_fix_audio_script_persistence_and_sync.sql trong Supabase SQL Editor.'
      );
    }

    // Đồng bộ chéo best-effort sang bản sao cùng mã câu & error_bank
    const syncedSet = new Set<string>([questionId]);
    if (questionCode) {
      const { data: qList } = await sb
        .from('questions')
        .select('id, source_label, question_text, audio_url');
      const targetNorm = questionCode.trim().toLowerCase();
      const extraIds = ((qList ?? []) as Array<{ id: string; source_label?: string; question_text?: string; audio_url?: string }>)
        .filter((q) => {
          if (q.id === questionId) return false;
          const lbl = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          return lbl === targetNorm;
        })
        .map((q) => q.id);
      if (extraIds.length > 0) {
        await sb
          .from('questions')
          .update({ audio_script: clean })
          .in('id', extraIds);
        extraIds.forEach((id) => syncedSet.add(id));
      }
    }

    const { error: ebErr } = await sb
      .from('error_bank')
      .update({ audio_script: clean })
      .in('question_id', Array.from(syncedSet));
    if (ebErr && !/audio_script|column/i.test(ebErr.message)) {
      console.warn('[dataService] error_bank audio_script sync skipped:', ebErr.message);
    }

    return {
      updatedCount: syncedSet.size,
      syncedQuestionIds: Array.from(syncedSet),
      canonicalCode: questionCode ?? null,
      audioScript: clean,
    };
  },

  async updateQuestionKeyAndRegrade(
    questionId: string,
    newCorrectOption: string,
    syncSameCode = true,
    options?: { isTextEntry?: boolean; acceptedAnswersInput?: string }
  ): Promise<{
    questionId: string;
    newCorrectOption: string;
    acceptedAnswers?: string[];
    canonicalCode: string | null;
    updatedQuestionIds: string[];
    updatedQuestions: number;
    regradedAnswers: number;
    updatedSubmissions: number;
    deletedFalseErrors: number;
    updatedErrorBank: number;
    removedErrorBankIds?: string[];
    usedFallback?: boolean;
  }> {
    const cleanId = String(questionId ?? '').trim();
    if (!cleanId) {
      throw new Error('Thiếu mã ID câu hỏi gốc (question_id) để cập nhật đáp án.');
    }

    const isTextEntry = Boolean(options?.isTextEntry);
    const parsedAccepted = (options?.acceptedAnswersInput ?? newCorrectOption)
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    const newOptUpper = String(newCorrectOption ?? '').trim().toUpperCase();
    const isMcqKey = !isTextEntry && ['A', 'B', 'C', 'D'].includes(newOptUpper);

    if (!isTextEntry && !isMcqKey) {
      throw new Error('Đáp án chuẩn mới không hợp lệ (chỉ chấp nhận A, B, C hoặc D).');
    }
    if (isTextEntry && parsedAccepted.length === 0) {
      throw new Error('Vui lòng nhập ít nhất 1 đáp án đúng cho câu điền từ.');
    }

    const effectiveKeyValue = isTextEntry ? parsedAccepted[0] : newOptUpper;
    const isStudentTextCorrect = (pickedRaw: string | null | undefined, textRaw?: string | null) => {
      const candidate = String(textRaw ?? pickedRaw ?? '').trim().toLowerCase();
      if (!candidate) return false;
      return parsedAccepted.some((acc) => acc.trim().toLowerCase() === candidate);
    };

    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const targetQ = snap.questions.find((q) => q.id === cleanId);
      if (!targetQ) {
        throw new Error('Không tìm thấy câu hỏi gốc trong đề để đổi đáp án.');
      }
      if (!isTextEntry && targetQ.part === 2 && newOptUpper === 'D') {
        throw new Error('Listening Part 2 chỉ có 3 lựa chọn A, B, C.');
      }

      const codeObj = extractCanonicalQuestionCode(
        targetQ.source_label,
        targetQ.question_text,
        targetQ.audio_url
      );
      const canonicalCode = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
      const targetIds = new Set<string>([cleanId]);

      if (syncSameCode && canonicalCode) {
        for (const q of snap.questions) {
          const mateCode = formatCanonicalCodeLabel(
            extractCanonicalQuestionCode(q.source_label, q.question_text, q.audio_url)
          )?.toLowerCase();
          if (mateCode && mateCode === canonicalCode) {
            targetIds.add(q.id);
          }
        }
      }

      let updatedQuestions = 0;
      snap.questions = snap.questions.map((q) => {
        if (!targetIds.has(q.id)) return q;
        updatedQuestions += 1;
        return isTextEntry
          ? {
              ...q,
              correct_option: effectiveKeyValue,
              accepted_answers: parsedAccepted,
            }
          : { ...q, correct_option: newOptUpper as AnswerOption };
      });

      let regradedAnswers = 0;
      const affectedSubIds = new Set<string>();
      snap.submissionAnswers = snap.submissionAnswers.map((sa) => {
        if (!targetIds.has(sa.question_id)) return sa;
        regradedAnswers += 1;
        affectedSubIds.add(sa.submission_id);
        const nowCorrect = isTextEntry
          ? isStudentTextCorrect(sa.selected_option, sa.text_answer)
          : String(sa.selected_option ?? '').trim().toUpperCase() === newOptUpper;
        return {
          ...sa,
          is_correct: nowCorrect,
        };
      });

      let updatedSubmissions = 0;
      if (affectedSubIds.size > 0) {
        const correctCountBySub = new Map<string, number>();
        for (const sa of snap.submissionAnswers) {
          if (affectedSubIds.has(sa.submission_id) && sa.is_correct) {
            correctCountBySub.set(
              sa.submission_id,
              (correctCountBySub.get(sa.submission_id) ?? 0) + 1
            );
          }
        }
        snap.submissions = snap.submissions.map((sub) => {
          if (!affectedSubIds.has(sub.id)) return sub;
          updatedSubmissions += 1;
          return {
            ...sub,
            score_correct: correctCountBySub.get(sub.id) ?? 0,
          };
        });
      }

      let deletedFalseErrors = 0;
      let updatedErrorBank = 0;
      const removedErrorBankIds: string[] = [];
      const nextErrorBank: ErrorBankRecord[] = [];
      for (const eb of snap.errorBank) {
        const matchesQuestion = eb.question_id ? targetIds.has(eb.question_id) : false;
        const ebCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(eb.source_label, eb.question_text, eb.audio_url)
        )?.toLowerCase();
        const matchesCode = Boolean(syncSameCode && canonicalCode && ebCode === canonicalCode);
        if (matchesQuestion || matchesCode) {
          const isMatched = isTextEntry
            ? isStudentTextCorrect(eb.last_selected_option ?? eb.selected_option)
            : String(eb.last_selected_option ?? eb.selected_option ?? '')
                .trim()
                .toUpperCase() === newOptUpper;
          if (isMatched && !eb.last_is_lucky_guess) {
            deletedFalseErrors += 1;
            removedErrorBankIds.push(eb.id);
            continue;
          }
          updatedErrorBank += 1;
          nextErrorBank.push({
            ...eb,
            correct_option: effectiveKeyValue,
            updated_at: new Date().toISOString(),
          });
        } else {
          nextErrorBank.push(eb);
        }
      }
      snap.errorBank = nextErrorBank;
      saveDemoSnapshot(snap);

      return {
        questionId: cleanId,
        newCorrectOption: effectiveKeyValue,
        acceptedAnswers: isTextEntry ? parsedAccepted : undefined,
        canonicalCode,
        updatedQuestionIds: Array.from(targetIds),
        updatedQuestions,
        regradedAnswers,
        updatedSubmissions,
        deletedFalseErrors,
        updatedErrorBank,
        removedErrorBankIds,
      };
    }

    const sb = getSupabaseClient()!;

    // Lớp 1: Thử RPC chuẩn update_question_key_and_regrade (khi là câu MCQ A/B/C/D)
    let rpcErrorMessage: string | null = null;
    if (isMcqKey) {
      const { data, error } = await sb.rpc('update_question_key_and_regrade', {
        p_question_id: cleanId,
        p_new_correct_option: newOptUpper,
        p_sync_same_code: syncSameCode,
      });

      if (!error && data) {
        const payload = data as {
          question_id?: string;
          new_correct_option?: string;
          canonical_code?: string | null;
          updated_question_ids?: string[];
          updated_questions?: number;
          regraded_answers?: number;
          updated_submissions?: number;
          deleted_false_errors?: number;
          updated_error_bank?: number;
        };

        return {
          questionId: payload.question_id ?? cleanId,
          newCorrectOption: (payload.new_correct_option ?? newOptUpper) as AnswerOption,
          canonicalCode: payload.canonical_code ?? null,
          updatedQuestionIds: Array.isArray(payload.updated_question_ids)
            ? payload.updated_question_ids
            : [cleanId],
          updatedQuestions: Number(payload.updated_questions ?? 1),
          regradedAnswers: Number(payload.regraded_answers ?? 0),
          updatedSubmissions: Number(payload.updated_submissions ?? 0),
          deletedFalseErrors: Number(payload.deleted_false_errors ?? 0),
          updatedErrorBank: Number(payload.updated_error_bank ?? 0),
          usedFallback: false,
        };
      }
      rpcErrorMessage = error?.message ?? 'RPC không trả kết quả';
    }

    // Lớp 2: Fallback trực tiếp bằng Supabase Client (xử lý khi RPC lỗi hoặc khi đổi đáp án Tự gõ / Điền khuyết)
    const { data: qRow, error: qFetchErr } = await sb
      .from('questions')
      .select('id, assignment_id, part, source_label, question_text, audio_url')
      .eq('id', cleanId)
      .maybeSingle();

    if (qFetchErr) {
      throw new Error(
        `Không thể đọc câu hỏi để đổi đáp án: ${qFetchErr.message}${rpcErrorMessage ? ` (RPC: ${rpcErrorMessage})` : ''}`
      );
    }
    if (!qRow) {
      throw new Error(
        `Không tìm thấy câu hỏi #${cleanId} trong bảng questions.${rpcErrorMessage ? ` (RPC: ${rpcErrorMessage})` : ''}`
      );
    }
    if (!isTextEntry && Number(qRow.part) === 2 && newOptUpper === 'D') {
      throw new Error('Listening Part 2 chỉ có 3 lựa chọn A, B, C.');
    }

    const codeObj = extractCanonicalQuestionCode(
      String(qRow.source_label ?? ''),
      String(qRow.question_text ?? ''),
      qRow.audio_url ? String(qRow.audio_url) : null
    );
    const canonicalCode = formatCanonicalCodeLabel(codeObj)?.toLowerCase() ?? null;
    const targetIds = new Set<string>([cleanId]);

    if (syncSameCode && canonicalCode) {
      const { data: candidateQs } = await sb
        .from('questions')
        .select('id, source_label, question_text, audio_url');
      for (const mate of candidateQs ?? []) {
        const mateCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(
            String(mate.source_label ?? ''),
            String(mate.question_text ?? ''),
            mate.audio_url ? String(mate.audio_url) : null
          )
        )?.toLowerCase();
        if (mateCode && mateCode === canonicalCode) {
          targetIds.add(String(mate.id));
        }
      }
    }

    const targetIdList = Array.from(targetIds);

    // 2a. Cập nhật questions
    const qPatch = isTextEntry
      ? {
          correct_option: effectiveKeyValue,
          accepted_answers: parsedAccepted,
        }
      : { correct_option: newOptUpper };

    const { error: qUpdErr } = await sb
      .from('questions')
      .update(qPatch)
      .in('id', targetIdList);
    if (qUpdErr) {
      throw new Error(
        `Không thể cập nhật đáp án trên bảng questions: ${qUpdErr.message}`
      );
    }

    // 2b. Chấm lại submission_answers của các câu hỏi đó
    const { data: affectedAnsRows, error: ansFetchErr } = await sb
      .from('submission_answers')
      .select('id, submission_id, question_id, selected_option, text_answer, is_correct')
      .in('question_id', targetIdList);
    if (ansFetchErr) {
      throw new Error(`Lỗi đọc submission_answers để chấm lại: ${ansFetchErr.message}`);
    }

    let regradedAnswers = 0;
    const affectedSubIds = new Set<string>();
    for (const ans of affectedAnsRows ?? []) {
      const shouldBeCorrect = isTextEntry
        ? isStudentTextCorrect(ans.selected_option, ans.text_answer)
        : String(ans.selected_option ?? '').trim().toUpperCase() === newOptUpper;
      affectedSubIds.add(String(ans.submission_id));
      if (Boolean(ans.is_correct) !== shouldBeCorrect) {
        const { error: ansUpdErr } = await sb
          .from('submission_answers')
          .update({ is_correct: shouldBeCorrect })
          .eq('id', ans.id);
        if (ansUpdErr) {
          throw new Error(`Lỗi chấm lại câu trả lời ${ans.id}: ${ansUpdErr.message}`);
        }
      }
      regradedAnswers += 1;
    }

    // 2c. Tính lại score_correct cho từng submission bị ảnh hưởng
    let updatedSubmissions = 0;
    for (const subId of affectedSubIds) {
      const { data: subAns, error: subAnsErr } = await sb
        .from('submission_answers')
        .select('is_correct')
        .eq('submission_id', subId);
      if (subAnsErr) {
        throw new Error(`Lỗi đọc đáp án bài nộp ${subId}: ${subAnsErr.message}`);
      }
      const nextScore = (subAns ?? []).filter((r) => Boolean(r.is_correct)).length;
      const { error: subUpdErr } = await sb
        .from('submissions')
        .update({ score_correct: nextScore })
        .eq('id', subId);
      if (subUpdErr) {
        throw new Error(`Lỗi cập nhật tổng điểm bài nộp ${subId}: ${subUpdErr.message}`);
      }
      updatedSubmissions += 1;
    }

    // 2d. Dọn các câu lỗi oan khỏi error_bank & cập nhật correct_option cho câu vẫn sai
    const { data: allEbRows, error: ebFetchErr } = await sb
      .from('error_bank')
      .select('id, question_id, source_label, question_text, audio_url, selected_option, last_selected_option, last_is_lucky_guess');
    if (ebFetchErr) {
      throw new Error(`Lỗi đọc Kho câu yếu khi chấm lại: ${ebFetchErr.message}`);
    }

    const removeIds: string[] = [];
    const updateIds: string[] = [];
    for (const eb of allEbRows ?? []) {
      const matchesQ = eb.question_id ? targetIds.has(String(eb.question_id)) : false;
      const ebCode = formatCanonicalCodeLabel(
        extractCanonicalQuestionCode(
          String(eb.source_label ?? ''),
          String(eb.question_text ?? ''),
          eb.audio_url ? String(eb.audio_url) : null
        )
      )?.toLowerCase();
      const matchesCode = Boolean(syncSameCode && canonicalCode && ebCode === canonicalCode);
      if (!matchesQ && !matchesCode) continue;

      const isMatched = isTextEntry
        ? isStudentTextCorrect(eb.last_selected_option ?? eb.selected_option)
        : String(eb.last_selected_option ?? eb.selected_option ?? '')
            .trim()
            .toUpperCase() === newOptUpper;

      if (isMatched && !eb.last_is_lucky_guess) {
        removeIds.push(String(eb.id));
      } else {
        updateIds.push(String(eb.id));
      }
    }

    if (removeIds.length > 0) {
      const { error: delErr } = await sb
        .from('error_bank')
        .delete()
        .in('id', removeIds);
      if (delErr) {
        throw new Error(`Lỗi xóa câu bị chấm oan khỏi Kho câu yếu: ${delErr.message}`);
      }
    }

    if (updateIds.length > 0) {
      const { error: ebUpdErr } = await sb
        .from('error_bank')
        .update({
          correct_option: effectiveKeyValue,
          updated_at: new Date().toISOString(),
        })
        .in('id', updateIds);
      if (ebUpdErr) {
        throw new Error(`Lỗi cập nhật đáp án trong Kho câu yếu: ${ebUpdErr.message}`);
      }
    }

    return {
      questionId: cleanId,
      newCorrectOption: effectiveKeyValue,
      acceptedAnswers: isTextEntry ? parsedAccepted : undefined,
      canonicalCode,
      updatedQuestionIds: targetIdList,
      updatedQuestions: targetIdList.length,
      regradedAnswers,
      updatedSubmissions,
      deletedFalseErrors: removeIds.length,
      updatedErrorBank: updateIds.length,
      removedErrorBankIds: removeIds,
      usedFallback: true,
    };
  },

  async updateQuestionAnswerKeyAndRegrade(
    questionId: string,
    newKey: string,
    syncSameCode = true,
    options?: { isTextEntry?: boolean; acceptedAnswersInput?: string }
  ) {
    return this.updateQuestionKeyAndRegrade(questionId, newKey, syncSameCode, options);
  },

  async bulkUpdateQuestionKeysAndRegrade(
    updates: Array<{
      questionId: string;
      newCorrectOption: AnswerOption;
      syncSameCode?: boolean;
    }>
  ): Promise<{
    updatedQuestionsCount: number;
    regradedAnswersTotal: number;
    deletedFalseErrorsTotal: number;
    updatedMap: Record<string, AnswerOption>;
  }> {
    let updatedQuestionsCount = 0;
    let regradedAnswersTotal = 0;
    let deletedFalseErrorsTotal = 0;
    const updatedMap: Record<string, AnswerOption> = {};

    for (const u of updates) {
      const res = await this.updateQuestionKeyAndRegrade(
        u.questionId,
        u.newCorrectOption,
        u.syncSameCode ?? true
      );
      updatedQuestionsCount += res.updatedQuestions;
      regradedAnswersTotal += res.regradedAnswers;
      deletedFalseErrorsTotal += res.deletedFalseErrors;
      for (const qid of res.updatedQuestionIds) {
        updatedMap[qid] = res.newCorrectOption as AnswerOption;
      }
    }

    return {
      updatedQuestionsCount,
      regradedAnswersTotal,
      deletedFalseErrorsTotal,
      updatedMap,
    };
  },

  async bulkSyncAudioScriptsByCode(
    entries: Array<{
      code: string;
      audio_script: string;
      question_id?: string | null;
    }>
  ): Promise<{
    updatedQuestions: number;
    updatedErrorBank: number;
    syncedByQuestionId: Record<string, string>;
  }> {
    const cleanEntries = entries
      .map((e) => ({
        code: (e.code ?? '').trim(),
        audio_script: (e.audio_script ?? '').trim(),
        question_id: e.question_id ?? null,
      }))
      .filter((e) => Boolean(e.audio_script) && (Boolean(e.code) || Boolean(e.question_id)));

    if (cleanEntries.length === 0) {
      return { updatedQuestions: 0, updatedErrorBank: 0, syncedByQuestionId: {} };
    }

    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const syncedByQuestionId: Record<string, string> = {};
      let updatedQuestions = 0;
      let updatedErrorBank = 0;

      for (const entry of cleanEntries) {
        const entryCode = formatCanonicalCodeLabel(
          extractCanonicalQuestionCode(entry.code, '', '')
        )?.toLowerCase();
        const entryQNum = entry.code.replace(/^q/i, '').replace(/^0+/, '').trim();

        snap.questions = snap.questions.map((q) => {
          const qCodeObj = extractCanonicalQuestionCode(
            q.source_label,
            q.question_text,
            q.audio_url
          );
          const qCanonical = formatCanonicalCodeLabel(qCodeObj)?.toLowerCase();
          const matched =
            (entry.question_id && q.id === entry.question_id) ||
            (entryCode && qCanonical === entryCode) ||
            (!entryCode && entryQNum && qCodeObj.qKey === entryQNum);
          if (!matched) return q;
          updatedQuestions += 1;
          syncedByQuestionId[q.id] = entry.audio_script;
          return {
            ...q,
            audio_script: entry.audio_script,
            audioScript: entry.audio_script,
          };
        });

        snap.errorBank = snap.errorBank.map((eb) => {
          const ebCodeObj = extractCanonicalQuestionCode(
            eb.source_label,
            eb.question_text,
            eb.audio_url
          );
          const ebCanonical = formatCanonicalCodeLabel(ebCodeObj)?.toLowerCase();
          const matched =
            (eb.question_id && Boolean(syncedByQuestionId[eb.question_id])) ||
            (entryCode && ebCanonical === entryCode) ||
            (!entryCode && entryQNum && ebCodeObj.qKey === entryQNum);
          if (!matched) return eb;
          updatedErrorBank += 1;
          return { ...eb, audio_script: entry.audio_script };
        });
      }

      saveDemoSnapshot(snap);
      return { updatedQuestions, updatedErrorBank, syncedByQuestionId };
    }

    const sb = getSupabaseClient()!;
    const rpcRes = await sb.rpc('bulk_sync_audio_scripts_by_code', {
      p_scripts: cleanEntries,
    });

    if (!rpcRes.error && rpcRes.data) {
      const payload = rpcRes.data as {
        updated_questions?: number;
        updated_error_bank?: number;
        synced_by_question_id?: Record<string, string>;
      };
      return {
        updatedQuestions: Number(payload.updated_questions ?? 0),
        updatedErrorBank: Number(payload.updated_error_bank ?? 0),
        syncedByQuestionId: payload.synced_by_question_id ?? {},
      };
    }

    if (rpcRes.error && !isMissingRpcError(rpcRes.error.message)) {
      throw new Error(rpcRes.error.message);
    }

    // Fallback từng câu khi chưa chạy migration 014
    const syncedByQuestionId: Record<string, string> = {};
    let updatedQuestions = 0;
    let updatedErrorBank = 0;
    for (const entry of cleanEntries) {
      if (!entry.question_id) continue;
      const res = await this.updateQuestionAudioScript(
        entry.question_id,
        entry.audio_script,
        entry.code
      );
      updatedQuestions += res.updatedCount;
      for (const qId of res.syncedQuestionIds) {
        syncedByQuestionId[qId] = entry.audio_script;
      }
      updatedErrorBank += res.syncedQuestionIds.length;
    }

    return { updatedQuestions, updatedErrorBank, syncedByQuestionId };
  },

  async updateQuestionAudioUrl(
    questionId: string | null | undefined,
    audioUrl: string | null,
    errorBankId?: string | null
  ): Promise<void> {
    const clean = audioUrl && audioUrl.trim() ? audioUrl.trim() : null;
    if (clean) {
      assertNoBase64MediaUrl(clean);
      if (clean.startsWith('tts://')) {
        throw new Error('Không dùng link tts:// giọng AI cho câu Listening. Hãy gắn link MP3 gốc (https://...).');
      }
    }
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      if (questionId) {
        snap.questions = snap.questions.map((q) =>
          q.id === questionId ? { ...q, audio_url: clean } : q
        );
      }
      snap.errorBank = snap.errorBank.map((eb) =>
        (questionId && eb.question_id === questionId) ||
        (errorBankId && eb.id === errorBankId)
          ? { ...eb, audio_url: clean }
          : eb
      );
      saveDemoSnapshot(snap);
      return;
    }

    const sb = getSupabaseClient()!;
    if (questionId) {
      const { error } = await sb
        .from('questions')
        .update({ audio_url: clean })
        .eq('id', questionId);
      if (error) {
        throw new Error(error.message);
      }
      await sb
        .from('error_bank')
        .update({ audio_url: clean })
        .eq('question_id', questionId);
    }
    if (errorBankId) {
      const { error: ebErr } = await sb
        .from('error_bank')
        .update({ audio_url: clean })
        .eq('id', errorBankId);
      if (ebErr && !/audio_url|column/i.test(ebErr.message)) {
        console.warn('[dataService] error_bank audio_url update skipped:', ebErr.message);
      }
    }
  },

  // --------------------------------------------------------------------------
  // ERROR BANK
  // --------------------------------------------------------------------------
  async addErrorBankItem(
    teacherId: string,
    item: Omit<ErrorBankRecord, 'id' | 'created_at'>
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const nowIso = new Date().toISOString();
      if (item.question_id) {
        const idx = snap.errorBank.findIndex(
          (eb) =>
            eb.student_id === item.student_id &&
            eb.question_id === item.question_id
        );
        if (idx >= 0) {
          const updated: ErrorBankRecord = {
            ...snap.errorBank[idx],
            ...item,
            id: snap.errorBank[idx].id,
            created_at: snap.errorBank[idx].created_at,
            updated_at: nowIso,
          };
          snap.errorBank[idx] = updated;
          saveDemoSnapshot(snap);
          return updated;
        }
      }
      const created: ErrorBankRecord = {
        ...item,
        id: makeId('eb'),
        created_at: nowIso,
        updated_at: nowIso,
      };
      snap.errorBank.unshift(created);
      saveDemoSnapshot(snap);
      return created;
    }
    const sb = getSupabaseClient()!;
    if (item.question_id) {
      const { data: upserted, error: upsertErr } = await sb
        .from('error_bank')
        .upsert(
          { ...item, teacher_id: teacherId, updated_at: new Date().toISOString() },
          { onConflict: 'student_id,question_id' }
        )
        .select()
        .single();
      if (!upsertErr && upserted) {
        return upserted as ErrorBankRecord;
      }
      // Graceful fallback if DB migration 009 is not yet applied
      if (upsertErr && !/unique|constraint|on conflict/i.test(upsertErr.message)) {
        throw new Error(upsertErr.message);
      }
    }
    const { data, error } = await sb
      .from('error_bank')
      .insert({ ...item, teacher_id: teacherId })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async updateErrorBankItem(
    id: string,
    patch: Partial<ErrorBankRecord>
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      let updated: ErrorBankRecord | null = null;
      snap.errorBank = snap.errorBank.map((eb) => {
        if (eb.id === id) {
          updated = { ...eb, ...patch };
          return updated;
        }
        return eb;
      });
      saveDemoSnapshot(snap);
      if (!updated) throw new Error('Không tìm thấy mục trong Error Bank.');
      return updated;
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('error_bank')
      .update(patch)
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async deleteErrorBankItem(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      snap.errorBank = snap.errorBank.filter((e) => e.id !== id);
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('error_bank').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async verifyErrorBankItem(
    id: string,
    verified = true
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      return demoVerifyErrorBankItem(id, verified);
    }
    const sb = getSupabaseClient()!;
    const nowIso = new Date().toISOString();
    const { data, error } = await sb
      .from('error_bank')
      .update({
        tag_verified: verified,
        verified_at: verified ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async updateErrorBankTags(
    id: string,
    payload: {
      error_tags: ErrorTag[];
      primary_tag?: ErrorTag | null;
      sub_skill?: string | null;
      teacher_note?: string;
    }
  ): Promise<ErrorBankRecord> {
    if (!useLiveSupabase()) {
      return demoUpdateErrorBankTags(id, payload);
    }
    const sb = getSupabaseClient()!;
    const nowIso = new Date().toISOString();
    const cleanTags = normalizeErrorTagList(payload.error_tags);
    const primary = payload.primary_tag
      ? normalizeLegacyTag(payload.primary_tag)
      : (cleanTags[0] ?? null);

    const updateBody: Record<string, unknown> = {
      error_tags: cleanTags,
      primary_tag: primary,
      tag_source: 'teacher',
      tag_verified: true,
      verified_at: nowIso,
      updated_at: nowIso,
    };
    if (payload.sub_skill !== undefined) updateBody.sub_skill = payload.sub_skill;
    if (payload.teacher_note !== undefined) updateBody.teacher_note = payload.teacher_note;

    let { data, error } = await sb
      .from('error_bank')
      .update(updateBody)
      .eq('id', id)
      .select()
      .single();
    if (error && isMissingColumnOrTableError(error.message)) {
      const retry = await sb
        .from('error_bank')
        .update({
          error_tags: cleanTags,
          ...(payload.teacher_note !== undefined
            ? { teacher_note: payload.teacher_note }
            : {}),
        })
        .eq('id', id)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return data as ErrorBankRecord;
  },

  async bulkVerifyErrorBankItems(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0;
    if (!useLiveSupabase()) {
      return demoBulkVerifyErrorBankItems(ids);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('verify_or_edit_error_tags', {
      p_ids: ids,
      p_mark_as_teacher_edit: false,
    });
    if (!error && typeof data === 'number') {
      return data;
    }
    // Fallback trực tiếp nếu chưa chạy migration RPC
    const nowIso = new Date().toISOString();
    const { error: updErr } = await sb
      .from('error_bank')
      .update({ tag_verified: true, verified_at: nowIso, updated_at: nowIso })
      .in('id', ids);
    if (updErr) throw new Error(updErr.message);
    return ids.length;
  },

  async backfillAutoTagsForStudent(studentId?: string): Promise<number> {
    if (!useLiveSupabase()) {
      return demoBackfillAutoTagsForStudent(studentId);
    }
    const sb = getSupabaseClient()!;
    let errQuery = sb.from('error_bank').select('*');
    if (studentId) errQuery = errQuery.eq('student_id', studentId);

    const [errRes, qRes, libRes] = await Promise.all([
      errQuery,
      sb.from('questions').select('*'),
      sb.from('vocab_library').select('word'),
    ]);
    if (errRes.error) throw new Error(errRes.error.message);

    const allQuestions = (qRes.data ?? []) as QuestionRecord[];
    const qById = new Map(allQuestions.map((q) => [q.id, q]));
    const knownVocabWords = (
      (libRes.data ?? []) as Array<{ word: string }>
    ).map((l) => l.word);

    const nowIso = new Date().toISOString();
    let updatedCount = 0;

    for (const eb of (errRes.data ?? []) as ErrorBankRecord[]) {
      const needsTag =
        (eb.error_tags ?? []).length === 0 || !eb.tag_verified;
      if (!needsTag) continue;

      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const groupMates = q
        ? allQuestions.filter(
            (m) =>
              m.assignment_id === q.assignment_id &&
              ((Boolean(q.group_id) && m.group_id === q.group_id) ||
                (Boolean(q.audio_url) && m.audio_url === q.audio_url))
          )
        : [];
      const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;
      const tagged = autoTagErrorQuestion({
        part: q?.part ?? eb.part,
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_script: q?.audio_script ?? eb.audio_script ?? null,
        audio_url: q?.audio_url ?? eb.audio_url ?? null,
        question_text: q?.question_text || eb.question_text,
        passage_text: q?.passage_text ?? eb.passage_text,
        options: q?.options ?? eb.options,
        correct_option: q?.correct_option ?? eb.correct_option,
        explanation: q?.explanation || eb.explanation,
        evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence,
        source_label: q?.source_label || eb.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: eb.last_selected_option ?? eb.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(eb.last_is_lucky_guess),
        time_spent_seconds: eb.last_time_spent_seconds ?? 0,
        knownVocabWords,
      });

      const updatePayload: Record<string, unknown> = {
        error_tags: tagged.error_tags,
        auto_tags: tagged.error_tags,
        primary_tag: tagged.primary_tag,
        auto_confidence: tagged.auto_confidence,
        auto_tag_reason: tagged.auto_tag_reason,
        diagnostic_evidence: tagged.diagnostic_evidence ?? null,
        sub_skill: tagged.sub_skill,
        tag_source: 'auto',
        tag_verified: false,
        updated_at: nowIso,
      };
      let { error: uErr } = await sb
        .from('error_bank')
        .update(updatePayload)
        .eq('id', eb.id);
      if (uErr && /diagnostic_evidence/i.test(uErr.message)) {
        const { diagnostic_evidence: _de, ...fallbackUpd } = updatePayload;
        const retry = await sb
          .from('error_bank')
          .update(fallbackUpd)
          .eq('id', eb.id);
        uErr = retry.error;
      }
      if (!uErr) updatedCount += 1;
    }

    return updatedCount;
  },

  async reanalyzeListeningErrorsFromScript(options?: {
    studentId?: string;
    includeLowConfidenceVerified?: boolean;
    forceUpgradeEngineV2?: boolean;
  }): Promise<number> {
    if (!useLiveSupabase()) {
      return demoReanalyzeListeningErrorsFromScript(options);
    }
    const sb = getSupabaseClient()!;
    let errQuery = sb.from('error_bank').select('*').lte('part', 4);
    if (options?.studentId) errQuery = errQuery.eq('student_id', options.studentId);

    const [errRes, qRes, libRes] = await Promise.all([
      errQuery,
      sb.from('questions').select('*'),
      sb.from('vocab_library').select('word'),
    ]);
    if (errRes.error) throw new Error(errRes.error.message);

    const allQuestions = (qRes.data ?? []) as QuestionRecord[];
    const lookup = buildWorkspaceQuestionLookup(allQuestions);
    const knownVocabWords = (
      (libRes.data ?? []) as Array<{ word: string }>
    ).map((l) => l.word);

    const nowIso = new Date().toISOString();
    let updatedCount = 0;

    for (const eb of (errRes.data ?? []) as ErrorBankRecord[]) {
      const q = eb.question_id ? lookup.byId.get(eb.question_id) : undefined;
      const part = q?.part ?? eb.part;
      if (part > 4) continue;

      const isLowConfOrV1 =
        !eb.diagnostic_evidence ||
        (eb.diagnostic_evidence.engine_version ?? 1) < 2 ||
        (eb.auto_confidence ?? 0) < 0.75;
      if (
        eb.tag_verified &&
        !options?.forceUpgradeEngineV2 &&
        !(options?.includeLowConfidenceVerified && isLowConfOrV1)
      ) {
        continue;
      }

      const crossResolved = resolveQuestionRealAudioAndScript(
        {
          id: eb.id,
          question_id: eb.question_id,
          part,
          source_label: q?.source_label || eb.source_label,
          question_text: q?.question_text || eb.question_text,
          audio_url: q?.audio_url ?? eb.audio_url ?? null,
          audio_script: q?.audio_script ?? eb.audio_script ?? null,
        },
        lookup
      );

      const effectiveAudioUrl =
        crossResolved.audioUrl ?? q?.audio_url ?? eb.audio_url ?? null;
      const effectiveAudioScript =
        q?.audio_script?.trim() ||
        crossResolved.inheritedScript ||
        eb.audio_script?.trim() ||
        null;

      const groupMates = q
        ? allQuestions.filter(
            (m) =>
              m.assignment_id === q.assignment_id &&
              ((Boolean(q.group_id) && m.group_id === q.group_id) ||
                (Boolean(q.audio_url) && m.audio_url === q.audio_url))
          )
        : [];
      const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;

      const tagged = autoTagErrorQuestion({
        part,
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_script: effectiveAudioScript,
        audio_url: effectiveAudioUrl,
        question_text: q?.question_text || eb.question_text,
        passage_text: q?.passage_text ?? eb.passage_text,
        options: q?.options ?? eb.options,
        correct_option: q?.correct_option ?? eb.correct_option,
        explanation: q?.explanation || eb.explanation,
        evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence,
        source_label: q?.source_label || eb.source_label,
        order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
        groupQuestions: groupMates,
        selected_option: eb.last_selected_option ?? eb.selected_option ?? null,
        is_correct: false,
        is_lucky_guess: Boolean(eb.last_is_lucky_guess),
        time_spent_seconds: eb.last_time_spent_seconds ?? 0,
        knownVocabWords,
      });

      const updatePayload: Record<string, unknown> = eb.tag_verified
        ? {
            ...(effectiveAudioScript ? { audio_script: effectiveAudioScript } : {}),
            ...(effectiveAudioUrl ? { audio_url: effectiveAudioUrl } : {}),
            auto_tags: tagged.error_tags,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            updated_at: nowIso,
          }
        : {
            ...(effectiveAudioScript ? { audio_script: effectiveAudioScript } : {}),
            ...(effectiveAudioUrl ? { audio_url: effectiveAudioUrl } : {}),
            error_tags: tagged.error_tags,
            auto_tags: tagged.error_tags,
            primary_tag: tagged.primary_tag,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            sub_skill: tagged.sub_skill,
            tag_source: 'auto',
            tag_verified: false,
            updated_at: nowIso,
          };

      let { error: uErr } = await sb
        .from('error_bank')
        .update(updatePayload)
        .eq('id', eb.id);
      if (uErr && /diagnostic_evidence|audio_script|audio_url/i.test(uErr.message)) {
        const {
          diagnostic_evidence: _de,
          audio_script: _as,
          audio_url: _au,
          ...fallbackUpd
        } = updatePayload;
        const retry = await sb
          .from('error_bank')
          .update(fallbackUpd)
          .eq('id', eb.id);
        uErr = retry.error;
      }
      if (!uErr) updatedCount += 1;
    }

    return updatedCount;
  },

  // --------------------------------------------------------------------------
  // VOCAB CARDS (SRS) & MASTER VOCAB LIBRARY
  // --------------------------------------------------------------------------
  async upsertVocabCard(
    teacherId: string,
    card: Omit<VocabCardRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<VocabCardRecord> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const libEntry = upsertDemoLibraryEntryInSnap(snap, {
        word: card.word,
        part_of_speech: card.part_of_speech,
        toeic_meaning: card.toeic_meaning,
        common_trap_meaning: card.common_trap_meaning,
        example_sentence: card.example_sentence,
        media_url: card.media_url ?? null,
        media_type: card.media_type ?? null,
        source_tag: card.source_label,
      });
      if (card.id) {
        let updated: VocabCardRecord | null = null;
        snap.vocabCards = snap.vocabCards.map((c) => {
          if (c.id === card.id) {
            updated = {
              ...c,
              ...card,
              library_id: libEntry?.id ?? card.library_id ?? c.library_id ?? null,
              status: card.status ?? 'approved',
              requested_by: card.requested_by ?? c.requested_by ?? 'teacher',
            };
            return updated;
          }
          return c;
        });
        saveDemoSnapshot(snap);
        return updated!;
      }
      const created: VocabCardRecord = {
        ...card,
        id: makeId('vc'),
        library_id: libEntry?.id ?? card.library_id ?? null,
        status: card.status ?? 'approved',
        requested_by: card.requested_by ?? 'teacher',
        created_at: new Date().toISOString(),
      };
      snap.vocabCards.unshift(created);
      saveDemoSnapshot(snap);
      return created;
    }

    const sb = getSupabaseClient()!;
    const libEntry = await syncWordToSupabaseLibrary({
      word: card.word,
      part_of_speech: card.part_of_speech,
      toeic_meaning: card.toeic_meaning,
      common_trap_meaning: card.common_trap_meaning,
      example_sentence: card.example_sentence,
      media_url: card.media_url ?? null,
      media_type: card.media_type ?? null,
      source_tag: card.source_label,
    });

    if (card.id) {
      const { id, ...rest } = card;
      const updatePayload = {
        ...rest,
        library_id: libEntry?.id ?? rest.library_id ?? null,
        status: rest.status ?? 'approved',
      };
      let { data, error } = await sb
        .from('vocab_cards')
        .update(updatePayload)
        .eq('id', id)
        .select()
        .single();
      if (
        error &&
        /(part_of_speech|media_url|media_type|library_id|status|requested_by|student_note)/i.test(
          error.message
        )
      ) {
        const {
          part_of_speech: _pos,
          media_url: _mu,
          media_type: _mt,
          library_id: _lid,
          status: _st,
          requested_by: _rb,
          student_note: _sn,
          ...fallbackRest
        } = updatePayload;
        const retry = await sb
          .from('vocab_cards')
          .update(fallbackRest)
          .eq('id', id)
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }
      if (error) throw new Error(error.message);
      return {
        ...(data as VocabCardRecord),
        status: (data as VocabCardRecord).status ?? 'approved',
      };
    }

    const insertPayload = {
      ...card,
      teacher_id: teacherId,
      library_id: libEntry?.id ?? card.library_id ?? null,
      status: card.status ?? 'approved',
      requested_by: card.requested_by ?? 'teacher',
    };
    let { data, error } = await sb
      .from('vocab_cards')
      .insert(insertPayload)
      .select()
      .single();
    if (
      error &&
      /(part_of_speech|media_url|media_type|library_id|status|requested_by|student_note)/i.test(
        error.message
      )
    ) {
      const {
        part_of_speech: _pos,
        media_url: _mu,
        media_type: _mt,
        library_id: _lid,
        status: _st,
        requested_by: _rb,
        student_note: _sn,
        ...fallbackInsert
      } = insertPayload;
      const retry = await sb
        .from('vocab_cards')
        .insert(fallbackInsert)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return {
      ...(data as VocabCardRecord),
      status: (data as VocabCardRecord).status ?? 'approved',
    };
  },

  async deleteVocabCard(id: string): Promise<void> {
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      snap.vocabCards = snap.vocabCards.filter((c) => c.id !== id);
      saveDemoSnapshot(snap);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('vocab_cards').delete().eq('id', id);
    if (error) throw new Error(error.message);
  },

  async bulkAddVocabCards(
    teacherId: string,
    studentId: string,
    cards: VocabBulkImportItem[],
    mode: VocabBulkImportMode
  ): Promise<VocabBulkImportResult> {
    const nowIso = new Date().toISOString();
    const cleanedCards = cards
      .map((c) => ({
        ...c,
        word: c.word.trim(),
        toeic_meaning: c.toeic_meaning.trim(),
        common_trap_meaning: c.common_trap_meaning.trim(),
        example_sentence: c.example_sentence.trim(),
      }))
      .filter((c) => c.word && c.toeic_meaning);

    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      const existingByLower = new Map<string, VocabCardRecord>();
      for (const c of snap.vocabCards) {
        if (c.student_id === studentId) {
          existingByLower.set(c.word.trim().toLowerCase(), c);
        }
      }

      let added = 0;
      let updated = 0;
      let skipped = 0;
      const resultCards: VocabCardRecord[] = [];
      const seenBatch = new Set<string>();

      for (const item of cleanedCards) {
        const key = item.word.toLowerCase();
        if (seenBatch.has(key)) {
          skipped += 1;
          continue;
        }
        seenBatch.add(key);

        const libEntry = upsertDemoLibraryEntryInSnap(snap, {
          word: item.word,
          part_of_speech: item.part_of_speech,
          toeic_meaning: item.toeic_meaning,
          common_trap_meaning: item.common_trap_meaning,
          example_sentence: item.example_sentence,
          media_url: item.media_url ?? null,
          media_type: item.media_type ?? null,
          source_tag: item.source_label,
        });

        const existing = existingByLower.get(key);
        if (existing) {
          if (mode === 'skip' && (existing.status ?? 'approved') === 'approved') {
            skipped += 1;
            continue;
          }
          const patched: VocabCardRecord = {
            ...existing,
            library_id: libEntry?.id ?? existing.library_id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? existing.part_of_speech ?? '',
            common_trap_meaning:
              item.common_trap_meaning || existing.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence || existing.example_sentence,
            media_url: item.media_url ?? existing.media_url ?? null,
            media_type: item.media_type ?? existing.media_type ?? null,
            source_label: item.source_label ?? existing.source_label,
            status: 'approved',
          };
          snap.vocabCards = snap.vocabCards.map((c) =>
            c.id === existing.id ? patched : c
          );
          existingByLower.set(key, patched);
          resultCards.push(patched);
          updated += 1;
        } else {
          const created: VocabCardRecord = {
            id: makeId('vc'),
            student_id: studentId,
            library_id: libEntry?.id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? '',
            common_trap_meaning: item.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence,
            media_url: item.media_url ?? null,
            media_type: item.media_type ?? null,
            source_label: item.source_label ?? 'Bulk Import',
            cohort: item.cohort ?? 'recent',
            next_review_at: nowIso,
            mastery_level: 0,
            status: 'approved',
            requested_by: 'teacher',
            created_at: nowIso,
          };
          snap.vocabCards.unshift(created);
          existingByLower.set(key, created);
          resultCards.push(created);
          added += 1;
        }
      }

      saveDemoSnapshot(snap);
      return { added, updated, skipped, cards: resultCards };
    }

    const sb = getSupabaseClient()!;
    const { data: existingRows, error: fetchErr } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('student_id', studentId);
    if (fetchErr) throw new Error(fetchErr.message);

    const existingByLower = new Map<string, VocabCardRecord>();
    for (const row of (existingRows ?? []) as VocabCardRecord[]) {
      existingByLower.set(row.word.trim().toLowerCase(), row);
    }

    const toInsert: Array<Record<string, unknown>> = [];
    const toUpdate: Array<{ id: string; patch: Record<string, unknown> }> = [];
    let skipped = 0;
    const seenBatch = new Set<string>();

    for (const item of cleanedCards) {
      const key = item.word.toLowerCase();
      if (seenBatch.has(key)) {
        skipped += 1;
        continue;
      }
      seenBatch.add(key);

      const libEntry = await syncWordToSupabaseLibrary({
        word: item.word,
        part_of_speech: item.part_of_speech,
        toeic_meaning: item.toeic_meaning,
        common_trap_meaning: item.common_trap_meaning,
        example_sentence: item.example_sentence,
        media_url: item.media_url ?? null,
        media_type: item.media_type ?? null,
        source_tag: item.source_label,
      });

      const existing = existingByLower.get(key);
      if (existing) {
        if (mode === 'skip' && (existing.status ?? 'approved') === 'approved') {
          skipped += 1;
          continue;
        }
        toUpdate.push({
          id: existing.id,
          patch: {
            library_id: libEntry?.id ?? existing.library_id ?? null,
            word: item.word,
            part_of_speech: item.part_of_speech ?? existing.part_of_speech ?? '',
            common_trap_meaning:
              item.common_trap_meaning || existing.common_trap_meaning,
            toeic_meaning: item.toeic_meaning,
            example_sentence: item.example_sentence || existing.example_sentence,
            media_url: item.media_url ?? existing.media_url ?? null,
            media_type: item.media_type ?? existing.media_type ?? null,
            source_label: item.source_label ?? existing.source_label,
            status: 'approved',
          },
        });
      } else {
        toInsert.push({
          teacher_id: teacherId,
          student_id: studentId,
          library_id: libEntry?.id ?? null,
          word: item.word,
          part_of_speech: item.part_of_speech ?? '',
          common_trap_meaning: item.common_trap_meaning,
          toeic_meaning: item.toeic_meaning,
          example_sentence: item.example_sentence,
          media_url: item.media_url ?? null,
          media_type: item.media_type ?? null,
          source_label: item.source_label ?? 'Bulk Import',
          cohort: item.cohort ?? 'recent',
          next_review_at: nowIso,
          mastery_level: 0,
          status: 'approved',
          requested_by: 'teacher',
        });
      }
    }

    const savedCards: VocabCardRecord[] = [];
    if (toInsert.length > 0) {
      let { data: inserted, error: insErr } = await sb
        .from('vocab_cards')
        .insert(toInsert)
        .select();
      if (
        insErr &&
        /(part_of_speech|media_url|media_type|library_id|status|requested_by)/i.test(
          insErr.message
        )
      ) {
        const fallbackRows = toInsert.map(
          ({
            part_of_speech: _pos,
            media_url: _mu,
            media_type: _mt,
            library_id: _lid,
            status: _st,
            requested_by: _rb,
            ...r
          }) => r
        );
        const retry = await sb.from('vocab_cards').insert(fallbackRows).select();
        inserted = retry.data;
        insErr = retry.error;
      }
      if (insErr) throw new Error(insErr.message);
      savedCards.push(...((inserted ?? []) as VocabCardRecord[]));
    }

    for (const upd of toUpdate) {
      let { data: updatedRow, error: updErr } = await sb
        .from('vocab_cards')
        .update(upd.patch)
        .eq('id', upd.id)
        .select()
        .single();
      if (
        updErr &&
        /(part_of_speech|media_url|media_type|library_id|status)/i.test(updErr.message)
      ) {
        const {
          part_of_speech: _pos,
          media_url: _mu,
          media_type: _mt,
          library_id: _lid,
          status: _st,
          ...fallbackPatch
        } = upd.patch;
        const retry = await sb
          .from('vocab_cards')
          .update(fallbackPatch)
          .eq('id', upd.id)
          .select()
          .single();
        updatedRow = retry.data;
        updErr = retry.error;
      }
      if (updErr) throw new Error(updErr.message);
      if (updatedRow) savedCards.push(updatedRow as VocabCardRecord);
    }

    return {
      added: toInsert.length,
      updated: toUpdate.length,
      skipped,
      cards: savedCards,
    };
  },

  async studentAddSharedVocabWord(params: {
    pin: string;
    studentId?: string | null;
    word: string;
    partOfSpeech?: string;
    toeicMeaning: string;
    commonTrapMeaning?: string;
    exampleSentence?: string;
    mediaUrl?: string | null;
    mediaType?: VocabMediaType | null;
    sourceLabel?: string;
  }): Promise<StudentVocabRequestResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoStudentAddSharedVocabWord({ ...params, pin: effectivePin });
    }

    const sb = getSupabaseClient()!;
    const cleanWord = params.word.trim();
    const cleanMeaning = params.toeicMeaning.trim();
    const normWord = cleanWord.toLowerCase();
    if (!normWord || !cleanMeaning) {
      throw new Error('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
    }

    // Tra cứu thông tin student (kèm teacher_id) từ session hoặc mã PIN
    let stuRow: { id: string; teacher_id: string; name: string } | null = null;
    if (params.studentId) {
      const { data } = await sb
        .from('students')
        .select('id, teacher_id, name')
        .eq('id', params.studentId)
        .maybeSingle();
      if (data) stuRow = data as { id: string; teacher_id: string; name: string };
    }
    if (!stuRow && effectivePin) {
      const { data } = await sb
        .from('students')
        .select('id, teacher_id, name')
        .ilike('pin_code', effectivePin)
        .limit(1)
        .maybeSingle();
      if (data) stuRow = data as { id: string; teacher_id: string; name: string };
    }
    if (!stuRow) {
      throw new Error('Không tìm thấy tài khoản học sinh để lưu từ vựng chung.');
    }

    const todayStr = getTodayDateString();
    const nowIso = new Date().toISOString();
    const sourceTag = params.sourceLabel?.trim() || `HS ${stuRow.name} đóng góp`;

    // 1. Kiểm tra trùng lặp trong Kho chung (cùng teacher_id)
    const { data: libMatchRaw } = await sb
      .from('vocab_library')
      .select('*')
      .eq('teacher_id', stuRow.teacher_id)
      .eq('word_normalized', normWord)
      .maybeSingle();

    const { data: existingStuCards } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('student_id', stuRow.id)
      .ilike('word', cleanWord)
      .limit(1);

    const existingStuCard =
      (existingStuCards?.[0] as VocabCardRecord | undefined) ?? null;
    const libMatch = (libMatchRaw as VocabLibraryRecord | null) ?? null;

    if (libMatch || (existingStuCard && (existingStuCard.status ?? 'approved') === 'approved')) {
      if (existingStuCard) {
        const { data: activated } = await sb
          .from('vocab_cards')
          .update({
            library_id: libMatch?.id ?? existingStuCard.library_id ?? null,
            status: 'approved',
            next_review_at: todayStr,
          })
          .eq('id', existingStuCard.id)
          .select()
          .single();
        const card = (activated as VocabCardRecord | null) ?? {
          ...existingStuCard,
          status: 'approved',
          next_review_at: todayStr,
        };
        return {
          outcome: 'already_shared',
          matched_library: true,
          message: `Từ '${card.word}' đã có sẵn trong Danh sách chung — Đã đưa ngay vào lượt ôn hôm nay của em!`,
          card,
        };
      }

      const cardPayload = {
        teacher_id: stuRow.teacher_id,
        student_id: stuRow.id,
        library_id: libMatch?.id ?? null,
        word: libMatch?.word ?? cleanWord,
        part_of_speech: libMatch?.part_of_speech ?? params.partOfSpeech?.trim() ?? '',
        common_trap_meaning:
          libMatch?.common_trap_meaning ?? params.commonTrapMeaning?.trim() ?? '',
        toeic_meaning: libMatch?.toeic_meaning ?? cleanMeaning,
        example_sentence:
          libMatch?.example_sentence ?? params.exampleSentence?.trim() ?? '',
        media_url: libMatch?.media_url ?? params.mediaUrl ?? null,
        media_type: libMatch?.media_type ?? params.mediaType ?? null,
        source_label: sourceTag,
        cohort: 'recent',
        status: 'approved',
        requested_by: 'student',
        is_shared: true,
        created_by_student_id: libMatch?.created_by_student_id ?? stuRow.id,
        contributor_name: libMatch?.contributor_name ?? stuRow.name,
        next_review_at: todayStr,
        mastery_level: 1,
      };
      let { data: insCard, error: insErr } = await sb
        .from('vocab_cards')
        .insert(cardPayload)
        .select()
        .single();
      if (insErr && isMissingColumnOrTableError(insErr.message)) {
        const {
          is_shared: _is,
          created_by_student_id: _cb,
          contributor_name: _cn,
          ...fallbackCard
        } = cardPayload;
        const retry = await sb
          .from('vocab_cards')
          .insert(fallbackCard)
          .select()
          .single();
        insCard = retry.data;
        insErr = retry.error;
      }
      if (insErr || !insCard) {
        throw new Error(insErr?.message || 'Không thể đưa từ vào lượt ôn hôm nay.');
      }
      const card = insCard as VocabCardRecord;
      return {
        outcome: 'already_shared',
        matched_library: true,
        message: `Từ '${card.word}' đã có sẵn trong Danh sách chung — Đã đưa ngay vào lượt ôn hôm nay của em!`,
        card,
      };
    }

    // 2. Từ mới hoàn toàn: ghi thẳng vào vocab_library & vocab_cards (KHÔNG qua pending)
    let createdLibId: string | null = null;
    const libPayload = {
      teacher_id: stuRow.teacher_id,
      word: cleanWord,
      word_normalized: normWord,
      part_of_speech: params.partOfSpeech?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      example_sentence: params.exampleSentence?.trim() ?? '',
      media_url: params.mediaUrl || null,
      media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
      is_shared: true,
      created_by_student_id: stuRow.id,
      contributor_name: stuRow.name,
      tags: [sourceTag],
      created_at: nowIso,
      updated_at: nowIso,
    };
    const libRes = await sb
      .from('vocab_library')
      .insert(libPayload)
      .select()
      .maybeSingle();
    if (!libRes.error && libRes.data) {
      createdLibId = (libRes.data as VocabLibraryRecord).id;
    } else if (libRes.error && isMissingColumnOrTableError(libRes.error.message)) {
      const {
        is_shared: _is,
        created_by_student_id: _cb,
        contributor_name: _cn,
        ...fallbackLib
      } = libPayload;
      const retryLib = await sb
        .from('vocab_library')
        .insert(fallbackLib)
        .select()
        .maybeSingle();
      if (!retryLib.error && retryLib.data) {
        createdLibId = (retryLib.data as VocabLibraryRecord).id;
      }
    }

    const cardPayload = {
      teacher_id: stuRow.teacher_id,
      student_id: stuRow.id,
      library_id: createdLibId,
      word: cleanWord,
      part_of_speech: params.partOfSpeech?.trim() ?? '',
      common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      example_sentence: params.exampleSentence?.trim() ?? '',
      media_url: params.mediaUrl || null,
      media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
      source_label: sourceTag,
      cohort: 'recent',
      status: 'approved',
      requested_by: 'student',
      is_shared: true,
      created_by_student_id: stuRow.id,
      contributor_name: stuRow.name,
      next_review_at: todayStr,
      mastery_level: 1,
    };

    let { data: newCard, error: cardErr } = await sb
      .from('vocab_cards')
      .insert(cardPayload)
      .select()
      .single();

    if (cardErr && isMissingColumnOrTableError(cardErr.message)) {
      const {
        is_shared: _is,
        created_by_student_id: _cb,
        contributor_name: _cn,
        ...fallbackCard
      } = cardPayload;
      const retry = await sb
        .from('vocab_cards')
        .insert(fallbackCard)
        .select()
        .single();
      newCard = retry.data;
      cardErr = retry.error;
    }

    if (cardErr || !newCard) {
      throw new Error(cardErr?.message || 'Không thể lưu từ mới vào Kho chung.');
    }

    // Đồng bộ best-effort sang các học sinh khác của cùng giáo viên để học chung ngay
    void sb
      .from('students')
      .select('id')
      .eq('teacher_id', stuRow.teacher_id)
      .neq('id', stuRow.id)
      .then(async ({ data: peerRows }) => {
        if (!peerRows || peerRows.length === 0) return;
        const peerInserts = peerRows.map((p) => ({
          ...cardPayload,
          student_id: (p as { id: string }).id,
        }));
        await sb.from('vocab_cards').insert(peerInserts).then(() => undefined);
      });

    return {
      outcome: 'added_shared',
      matched_library: false,
      message: `Đã lưu '${cleanWord}' trực tiếp vào Kho từ vựng chung! Em có thể ôn tập ngay không cần chờ duyệt.`,
      card: newCard as VocabCardRecord,
    };
  },

  async studentRequestVocabCard(params: {
    pin: string;
    word: string;
    exampleSentence?: string;
    studentNote?: string;
    sourceLabel?: string;
  }): Promise<StudentVocabRequestResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoStudentRequestVocabCard({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('student_add_vocab_card', {
      p_pin: effectivePin,
      p_word: params.word.trim(),
      p_example_sentence: params.exampleSentence?.trim() ?? '',
      p_student_note: params.studentNote?.trim() ?? '',
      p_source_label: params.sourceLabel?.trim() ?? 'Học sinh đề xuất',
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC student_add_vocab_card chưa được cài đặt trên Supabase. Vui lòng chạy lại file supabase/schema.sql trong SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    return data as StudentVocabRequestResult;
  },

  async approvePendingVocabCard(
    _teacherId: string,
    cardId: string,
    patch?: {
      word?: string;
      part_of_speech?: string;
      toeic_meaning?: string;
      common_trap_meaning?: string;
      example_sentence?: string;
      media_url?: string | null;
      media_type?: VocabCardRecord['media_type'];
    }
  ): Promise<{ card: VocabCardRecord; libraryItem: VocabLibraryRecord | null }> {
    if (!useLiveSupabase()) {
      return demoApprovePendingVocabCard(cardId, patch);
    }
    const sb = getSupabaseClient()!;
    const { data: currentRow, error: curErr } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('id', cardId)
      .single();
    if (curErr || !currentRow) {
      throw new Error(curErr?.message || 'Không tìm thấy thẻ từ đề xuất.');
    }
    const current = currentRow as VocabCardRecord;
    const finalWord = (patch?.word ?? current.word).trim();
    const finalMeaning = (patch?.toeic_meaning ?? current.toeic_meaning ?? '').trim();
    if (!finalWord || !finalMeaning) {
      throw new Error('Vui lòng nhập Nghĩa TOEIC chuẩn trước khi duyệt từ vựng này.');
    }
    const finalPos = (patch?.part_of_speech ?? current.part_of_speech ?? '').trim();
    const finalTrap = (patch?.common_trap_meaning ?? current.common_trap_meaning ?? '').trim();
    const finalEx = (patch?.example_sentence ?? current.example_sentence ?? '').trim();
    const finalMediaUrl =
      patch?.media_url !== undefined ? patch.media_url : (current.media_url ?? null);
    const finalMediaType =
      patch?.media_type !== undefined ? patch.media_type : (current.media_type ?? null);

    const libItem = await syncWordToSupabaseLibrary({
      word: finalWord,
      part_of_speech: finalPos,
      toeic_meaning: finalMeaning,
      common_trap_meaning: finalTrap,
      example_sentence: finalEx,
      media_url: finalMediaUrl,
      media_type: finalMediaType,
      source_tag: current.source_label,
    });

    const { data: updated, error: updErr } = await sb
      .from('vocab_cards')
      .update({
        library_id: libItem?.id ?? current.library_id ?? null,
        word: finalWord,
        part_of_speech: finalPos,
        toeic_meaning: finalMeaning,
        common_trap_meaning: finalTrap,
        example_sentence: finalEx,
        media_url: finalMediaUrl,
        media_type: finalMediaType,
        status: 'approved',
        mastery_level: 0,
        next_review_at: getTodayDateString(),
      })
      .eq('id', cardId)
      .select()
      .single();
    if (updErr || !updated) {
      throw new Error(updErr?.message || 'Không thể duyệt thẻ từ vựng.');
    }
    return {
      card: updated as VocabCardRecord,
      libraryItem: libItem,
    };
  },

  async bulkApproveMatchedPendingCards(
    _teacherId: string,
    studentId?: string | null
  ): Promise<{ approvedCount: number; cards: VocabCardRecord[] }> {
    if (!useLiveSupabase()) {
      return demoBulkApproveMatchedPendingCards(studentId);
    }
    const sb = getSupabaseClient()!;
    let pendingQuery = sb.from('vocab_cards').select('*').eq('status', 'pending');
    if (studentId) {
      pendingQuery = pendingQuery.eq('student_id', studentId);
    }
    const [pendingRes, libRes] = await Promise.all([
      pendingQuery,
      sb.from('vocab_library').select('*'),
    ]);
    if (pendingRes.error) throw new Error(pendingRes.error.message);

    const libByNorm = new Map<string, VocabLibraryRecord>();
    const libById = new Map<string, VocabLibraryRecord>();
    for (const l of (libRes.data ?? []) as VocabLibraryRecord[]) {
      libByNorm.set(l.word.trim().toLowerCase(), l);
      libById.set(l.id, l);
    }

    const today = getTodayDateString();
    const approvedCards: VocabCardRecord[] = [];
    for (const raw of (pendingRes.data ?? []) as VocabCardRecord[]) {
      const lib =
        (raw.library_id ? libById.get(raw.library_id) : undefined) ??
        libByNorm.get(raw.word.trim().toLowerCase());
      const meaning = (lib?.toeic_meaning || raw.toeic_meaning || '').trim();
      if (!lib || !meaning) continue;

      const { data: upd, error: uErr } = await sb
        .from('vocab_cards')
        .update({
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || raw.part_of_speech || '',
          toeic_meaning: meaning,
          common_trap_meaning: lib.common_trap_meaning || raw.common_trap_meaning || '',
          example_sentence: raw.example_sentence || lib.example_sentence || '',
          media_url: lib.media_url ?? raw.media_url ?? null,
          media_type: lib.media_type ?? raw.media_type ?? null,
          status: 'approved',
          mastery_level: 0,
          next_review_at: today,
        })
        .eq('id', raw.id)
        .select()
        .single();
      if (!uErr && upd) {
        approvedCards.push(upd as VocabCardRecord);
      }
    }
    return { approvedCount: approvedCards.length, cards: approvedCards };
  },

  async rejectPendingVocabCard(cardId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoRejectPendingVocabCard(cardId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('vocab_cards')
      .update({ status: 'rejected' })
      .eq('id', cardId);
    if (error) throw new Error(error.message);
  },

  async upsertVocabLibraryItem(
    item: {
      id?: string;
      word: string;
      part_of_speech?: string;
      toeic_meaning: string;
      common_trap_meaning?: string;
      example_sentence?: string;
      media_url?: string | null;
      media_type?: VocabLibraryRecord['media_type'];
      tags?: string[];
    },
    syncToStudents: boolean
  ): Promise<VocabLibraryRecord> {
    if (!useLiveSupabase()) {
      return demoUpsertVocabLibraryItem(item, syncToStudents);
    }
    const sb = getSupabaseClient()!;
    const cleanWord = item.word.trim();
    const cleanMeaning = item.toeic_meaning.trim();
    if (!cleanWord || !cleanMeaning) {
      throw new Error('Từ vựng và Nghĩa TOEIC không được để trống.');
    }
    const norm = cleanWord.toLowerCase();
    const nowIso = new Date().toISOString();

    let targetId = item.id;
    if (!targetId || targetId.startsWith('derived-')) {
      const { data: existing } = await sb
        .from('vocab_library')
        .select('id')
        .eq('word_normalized', norm)
        .maybeSingle();
      if (existing) targetId = (existing as { id: string }).id;
      else targetId = undefined;
    }

    const payload = {
      word: cleanWord,
      part_of_speech: item.part_of_speech?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning: item.common_trap_meaning?.trim() ?? '',
      example_sentence: item.example_sentence?.trim() ?? '',
      media_url: item.media_url ?? null,
      media_type: item.media_type ?? null,
      tags: item.tags ?? [],
      updated_at: nowIso,
    };

    let saved: VocabLibraryRecord;
    if (targetId) {
      const { data, error } = await sb
        .from('vocab_library')
        .update(payload)
        .eq('id', targetId)
        .select()
        .single();
      if (error) {
        if (isMissingColumnOrTableError(error.message)) {
          throw new Error(
            'Bảng vocab_library chưa được tạo trên Supabase. Vui lòng chạy file supabase/schema.sql trong SQL Editor.'
          );
        }
        throw new Error(error.message);
      }
      saved = data as VocabLibraryRecord;
    } else {
      const { data, error } = await sb
        .from('vocab_library')
        .insert(payload)
        .select()
        .single();
      if (error) {
        if (isMissingColumnOrTableError(error.message)) {
          throw new Error(
            'Bảng vocab_library chưa được tạo trên Supabase. Vui lòng chạy file supabase/schema.sql trong SQL Editor.'
          );
        }
        throw new Error(error.message);
      }
      saved = data as VocabLibraryRecord;
    }

    if (syncToStudents) {
      const cardPatch: Record<string, unknown> = {
        library_id: saved.id,
        word: saved.word,
        part_of_speech: saved.part_of_speech ?? '',
        toeic_meaning: saved.toeic_meaning,
        common_trap_meaning: saved.common_trap_meaning ?? '',
        media_url: saved.media_url ?? null,
        media_type: saved.media_type ?? null,
      };
      if (saved.example_sentence?.trim()) {
        cardPatch.example_sentence = saved.example_sentence.trim();
      }
      await sb.from('vocab_cards').update(cardPatch).eq('library_id', saved.id);
      await sb.from('vocab_cards').update(cardPatch).ilike('word', saved.word);
    }

    return saved;
  },

  async deleteVocabLibraryItem(libraryId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoDeleteVocabLibraryItem(libraryId);
      return;
    }
    if (libraryId.startsWith('derived-')) return;
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('vocab_library').delete().eq('id', libraryId);
    if (error) throw new Error(error.message);
  },

  async assignLibraryItemsToStudents(
    teacherId: string,
    libraryIds: string[],
    studentIds: string[]
  ): Promise<{ assigned: number; skipped: number; cards: VocabCardRecord[] }> {
    if (!useLiveSupabase()) {
      return demoAssignLibraryItemsToStudents(libraryIds, studentIds);
    }
    const sb = getSupabaseClient()!;
    const { data: libRows, error: libErr } = await sb
      .from('vocab_library')
      .select('*')
      .in('id', libraryIds);
    if (libErr) throw new Error(libErr.message);

    const { data: existingCards, error: exErr } = await sb
      .from('vocab_cards')
      .select('*')
      .in('student_id', studentIds);
    if (exErr) throw new Error(exErr.message);

    const existingMap = new Map<string, VocabCardRecord>();
    for (const c of (existingCards ?? []) as VocabCardRecord[]) {
      existingMap.set(`${c.student_id}::${c.word.trim().toLowerCase()}`, c);
    }

    const toInsert: Array<Record<string, unknown>> = [];
    const toUpgrade: Array<{ id: string; patch: Record<string, unknown> }> = [];
    let skipped = 0;
    const today = getTodayDateString();

    for (const stuId of studentIds) {
      for (const lib of (libRows ?? []) as VocabLibraryRecord[]) {
        const key = `${stuId}::${lib.word.trim().toLowerCase()}`;
        const existing = existingMap.get(key);
        if (existing) {
          if ((existing.status ?? 'approved') === 'approved') {
            skipped += 1;
            continue;
          }
          toUpgrade.push({
            id: existing.id,
            patch: {
              library_id: lib.id,
              word: lib.word,
              part_of_speech: lib.part_of_speech || existing.part_of_speech || '',
              toeic_meaning: lib.toeic_meaning,
              common_trap_meaning:
                lib.common_trap_meaning || existing.common_trap_meaning || '',
              example_sentence: existing.example_sentence || lib.example_sentence || '',
              media_url: lib.media_url ?? existing.media_url ?? null,
              media_type: lib.media_type ?? existing.media_type ?? null,
              status: 'approved',
              mastery_level: 0,
              next_review_at: today,
            },
          });
        } else {
          toInsert.push({
            teacher_id: teacherId,
            student_id: stuId,
            library_id: lib.id,
            word: lib.word,
            part_of_speech: lib.part_of_speech ?? '',
            toeic_meaning: lib.toeic_meaning,
            common_trap_meaning: lib.common_trap_meaning ?? '',
            example_sentence: lib.example_sentence ?? '',
            media_url: lib.media_url ?? null,
            media_type: lib.media_type ?? null,
            source_label: 'Kho từ vựng chung',
            cohort: 'recent',
            next_review_at: today,
            mastery_level: 0,
            status: 'approved',
            requested_by: 'teacher',
          });
        }
      }
    }

    const resultCards: VocabCardRecord[] = [];
    if (toInsert.length > 0) {
      const { data: inserted, error: insErr } = await sb
        .from('vocab_cards')
        .insert(toInsert)
        .select();
      if (insErr) throw new Error(insErr.message);
      resultCards.push(...((inserted ?? []) as VocabCardRecord[]));
    }
    for (const u of toUpgrade) {
      const { data: upd, error: uErr } = await sb
        .from('vocab_cards')
        .update(u.patch)
        .eq('id', u.id)
        .select()
        .single();
      if (!uErr && upd) resultCards.push(upd as VocabCardRecord);
    }

    return {
      assigned: toInsert.length + toUpgrade.length,
      skipped,
      cards: resultCards,
    };
  },

  // --------------------------------------------------------------------------
  // STUDENT PORTAL (NO LOGIN REQUIRED — CODE + 4-DIGIT PIN)
  // --------------------------------------------------------------------------
  async getAssignmentPublicInfo(code: string): Promise<StudentPublicExamInfo | null> {
    if (!useLiveSupabase()) {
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
      return demoStartStudentExam(code, effectivePin);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('start_student_exam', {
      p_code: code,
      p_pin: effectivePin,
    });
    if (error) throw new Error(error.message);
    const payload = data as StudentExamStartPayload;
    if (payload?.assignment?.id && payload.assignment.listening_mask_mode == null) {
      const { data: extra } = await sb
        .from('assignments')
        .select('listening_mask_mode, allow_student_toggle_mask')
        .eq('id', payload.assignment.id)
        .maybeSingle();
      if (extra) {
        const extraRec = extra as {
          listening_mask_mode?: AssignmentRecord['listening_mask_mode'];
          allow_student_toggle_mask?: boolean;
        };
        payload.assignment.listening_mask_mode =
          extraRec.listening_mask_mode ?? 'exam_standard';
        payload.assignment.allow_student_toggle_mask =
          extraRec.allow_student_toggle_mask ?? true;
      }
    }
    return payload;
  },

  async startTeacherPreview(code: string): Promise<StudentExamStartPayload> {
    if (!useLiveSupabase()) {
      return demoStartTeacherPreview(code);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('start_teacher_preview', {
      p_code: code,
    });
    if (!error) {
      const payload = data as StudentExamStartPayload;
      if (payload?.assignment?.id && payload.assignment.listening_mask_mode == null) {
        const { data: extra } = await sb
          .from('assignments')
          .select('listening_mask_mode, allow_student_toggle_mask')
          .eq('id', payload.assignment.id)
          .maybeSingle();
        if (extra) {
          const extraRec = extra as {
            listening_mask_mode?: AssignmentRecord['listening_mask_mode'];
            allow_student_toggle_mask?: boolean;
          };
          payload.assignment.listening_mask_mode =
            extraRec.listening_mask_mode ?? 'exam_standard';
          payload.assignment.allow_student_toggle_mask =
            extraRec.allow_student_toggle_mask ?? true;
        }
      }
      return payload;
    }

    if (!isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }

    // Fallback khi Supabase chưa chạy migration RPC start_teacher_preview
    const { data: assignRow, error: aErr } = await sb
      .from('assignments')
      .select('*')
      .ilike('code', code.trim())
      .limit(1)
      .single();
    if (aErr || !assignRow) {
      throw new Error(aErr?.message || `Không tìm thấy bài tập "${code}".`);
    }

    const { data: qRows, error: qErr } = await sb
      .from('questions')
      .select('*')
      .eq('assignment_id', assignRow.id)
      .order('order_index', { ascending: true });
    if (qErr) throw new Error(qErr.message);

    const assign = assignRow as AssignmentRecord;
    return {
      assignment: {
        id: assign.id,
        code: assign.code,
        title: assign.title,
        type: assign.type,
        status: assign.status ?? 'draft',
        time_limit_minutes: assign.time_limit_minutes,
        show_result_immediately: assign.show_result_immediately,
        max_audio_replays: assign.max_audio_replays ?? null,
      },
      student: { id: 'preview-teacher', name: 'Giáo viên (Kiểm tra thử)' },
      questions: (qRows ?? []) as QuestionRecord[],
    };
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
  }): Promise<StudentSubmissionResult> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoSubmitStudentExam({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const normalizedTagAttempts = (params.tagAttempts ?? []).map((t) => ({
      ...t,
      target_tags: t.tag_ids,
    }));
    let { data, error } = await sb.rpc('submit_student_exam', {
      p_code: params.code,
      p_pin: effectivePin,
      p_started_at: params.startedAt,
      p_total_seconds: params.totalSeconds,
      p_tab_switch_count: params.tabSwitchCount,
      p_time_log_by_part: params.timeLogByPart,
      p_answers: params.answers,
      p_auto_analysis: params.autoAnalysis ?? [],
      p_tag_attempts: normalizedTagAttempts,
    });
    if (error && isMissingRpcError(error.message)) {
      const retry = await sb.rpc('submit_student_exam', {
        p_code: params.code,
        p_pin: effectivePin,
        p_started_at: params.startedAt,
        p_total_seconds: params.totalSeconds,
        p_tab_switch_count: params.tabSwitchCount,
        p_time_log_by_part: params.timeLogByPart,
        p_answers: params.answers,
        p_auto_analysis: params.autoAnalysis ?? [],
      });
      data = retry.data;
      error = retry.error;
      if (error && isMissingRpcError(error.message)) {
        const retry2 = await sb.rpc('submit_student_exam', {
          p_code: params.code,
          p_pin: effectivePin,
          p_started_at: params.startedAt,
          p_total_seconds: params.totalSeconds,
          p_tab_switch_count: params.tabSwitchCount,
          p_time_log_by_part: params.timeLogByPart,
          p_answers: params.answers,
        });
        data = retry2.data;
        error = retry2.error;
      }
    }
    if (error) throw new Error(error.message);
    return data as StudentSubmissionResult;
  },

  async getStudentWeaknessProfile(
    pin: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentWeaknessProfilePayload> {
    const effectivePin = options?.isPreview ? pin : resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGetStudentWeaknessProfile(effectivePin, options);
    }
    const sb = getSupabaseClient()!;

    if (options?.isPreview) {
      // Giáo viên xem thử bằng quyền auth hiện tại (không cần PIN, không ghi DB)
      let stuQuery = sb
        .from('students')
        .select('id, name')
        .order('created_at', { ascending: true });
      if (options.studentId) stuQuery = stuQuery.eq('id', options.studentId);
      const { data: stuRow, error: sErr } = await stuQuery.limit(1).single();
      if (sErr || !stuRow) {
        throw new Error(sErr?.message || 'Không tìm thấy hồ sơ học sinh.');
      }

      const [ebRes, qRes, asgRes, subRes, saRes, vcRes, gsRes, cmRes] = await Promise.all([
        sb
          .from('error_bank')
          .select('*')
          .eq('student_id', stuRow.id)
          .in('status', ['new', 'reviewing', 'resolved', 'relapsed']),
        sb.from('questions').select('*'),
        sb.from('assignments').select('*'),
        sb
          .from('submissions')
          .select('*')
          .eq('student_id', stuRow.id)
          .order('submitted_at', { ascending: false }),
        sb.from('submission_answers').select('*'),
        sb
          .from('vocab_cards')
          .select('*')
          .eq('student_id', stuRow.id),
        sb
          .from('vocab_game_sessions')
          .select('*')
          .eq('student_id', stuRow.id)
          .order('played_at', { ascending: false })
          .limit(20),
        sb
          .from('class_members')
          .select('class_id')
          .eq('student_id', stuRow.id),
      ]);

      const questions = (qRes.data ?? []) as QuestionRecord[];
      const qById = new Map(questions.map((q) => [q.id, q]));
      const assigns = (asgRes.data ?? []) as AssignmentRecord[];
      const asgById = new Map(assigns.map((a) => [a.id, a]));
      const subs = (subRes.data ?? []) as SubmissionRecord[];
      const subAnswers = (saRes.data ?? []) as WorkspaceSnapshot['submissionAnswers'];
      const stuClassIds = new Set(
        ((cmRes.data ?? []) as Array<{ class_id: string }>).map((c) => c.class_id)
      );

      const errorItems: ErrorBankRecord[] = ((ebRes.data ?? []) as ErrorBankRecord[])
        .filter((eb) => {
          if (eb.student_id !== stuRow.id) return false;
          const q = eb.question_id ? qById.get(eb.question_id) : undefined;
          const a = q ? asgById.get(q.assignment_id) : undefined;
          return !a || (a.status ?? 'published') === 'published';
        })
        .map((eb) => {
          const q = eb.question_id ? qById.get(eb.question_id) : undefined;
          const a = q ? asgById.get(q.assignment_id) : undefined;
          return {
            ...eb,
            assignment_id: q?.assignment_id ?? eb.assignment_id ?? null,
            track: a?.track ?? eb.track ?? 'toeic',
            group_id: q?.group_id ?? null,
            audio_url: q?.audio_url ?? null,
            audio_script: q?.audio_script ?? eb.audio_script ?? null,
            passage_text: q?.passage_text ?? eb.passage_text ?? null,
            question_text: q?.question_text || eb.question_text,
            options: q?.options ?? eb.options,
            correct_option: q?.correct_option ?? eb.correct_option,
            explanation: q?.explanation || eb.explanation,
            evidence_sentence: q?.evidence_sentence ?? eb.evidence_sentence ?? null,
          };
        });

      const partStats = computePartStatsFromWorkspace(
        subs,
        subAnswers,
        questions,
        stuRow.id
      ).map((p) => ({ ...p, total_time_seconds: p.total_time_seconds ?? 0 }));

      const approvedVc = ((vcRes.data ?? []) as VocabCardRecord[]).filter(
        (c) => (c.status ?? 'approved') === 'approved'
      );
      const nowMs = Date.now();
      const dueCount = approvedVc.filter(
        (c) => new Date(c.next_review_at).getTime() <= nowMs
      ).length;

      const missedMap = new Map<string, number>();
      for (const gs of (gsRes.data ?? []) as VocabGameSessionRecord[]) {
        for (const w of gs.missed_words ?? []) {
          const clean = String(w ?? '').trim();
          if (clean) missedMap.set(clean, (missedMap.get(clean) ?? 0) + 1);
        }
      }
      const topMissed = Array.from(missedMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([w]) => w);

      const submittedIds = new Set(subs.map((s) => s.assignment_id));
      const pendingAssignments: StudentWeaknessPendingAssignment[] = assigns
        .filter((a) => {
          if ((a.status ?? 'published') !== 'published') return false;
          if (submittedIds.has(a.id)) return false;
          const directStu = a.student_id === stuRow.id;
          const inAssignedList = (a.assigned_student_ids ?? []).includes(stuRow.id);
          const inTargetClasses = (a.target_class_ids ?? []).some((cid) =>
            stuClassIds.has(cid)
          );
          const isOpenAll =
            !a.student_id &&
            (a.target_class_ids ?? []).length === 0 &&
            (a.assigned_student_ids ?? []).length === 0;
          return directStu || inAssignedList || inTargetClasses || isOpenAll;
        })
        .map((a) => {
          const aQs = questions.filter((q) => q.assignment_id === a.id);
          return {
            id: a.id,
            code: a.code,
            title: a.title,
            type: a.type,
            time_limit_minutes: a.time_limit_minutes,
            parts: Array.from(new Set(aQs.map((q) => q.part))).sort(
              (x, y) => x - y
            ) as ToeicPart[],
            question_count: aQs.length,
          };
        });

      return {
        student: { id: stuRow.id, name: stuRow.name },
        error_items: errorItems,
        part_stats: partStats,
        recent_time_logs: subs.slice(0, 5).map((s) => s.time_log_by_part ?? {}),
        vocab_summary: {
          due_count: dueCount,
          approved_total: approvedVc.length,
          top_missed_words: topMissed,
        },
        pending_assignments: pendingAssignments,
      };
    }

    const { data, error } = await sb.rpc('get_student_weakness_profile', {
      p_pin: effectivePin,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC get_student_weakness_profile chưa được cài trên Supabase. Vui lòng chạy lại supabase/schema.sql trong SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    return data as StudentWeaknessProfilePayload;
  },

  async syncStudentQuestionOutcomes(
    studentId: string,
    outcomes: QuestionOutcomeSyncItem[],
    masteryThresholdInput?: number
  ): Promise<SyncQuestionOutcomesResult> {
    const threshold = Math.max(
      1,
      Math.min(5, masteryThresholdInput ?? getErrorMasteryThreshold())
    );
    if (!studentId || outcomes.length === 0) {
      return { syncedCount: 0, newlyMasteredIds: [], reopenedIds: [] };
    }
    if (!useLiveSupabase()) {
      return demoSyncStudentQuestionOutcomes(studentId, outcomes, threshold);
    }

    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('sync_student_question_outcomes', {
      p_student_id: studentId,
      p_outcomes: outcomes,
      p_mastery_threshold: threshold,
    });
    if (error) {
      console.warn('[dataService.syncStudentQuestionOutcomes]', error.message);
      return { syncedCount: 0, newlyMasteredIds: [], reopenedIds: [] };
    }

    const parsed = (data ?? {}) as {
      synced_count?: number;
      newly_mastered_ids?: string[];
      reopened_ids?: string[];
    };
    return {
      syncedCount: Number(parsed.synced_count ?? 0),
      newlyMasteredIds: Array.isArray(parsed.newly_mastered_ids)
        ? parsed.newly_mastered_ids
        : [],
      reopenedIds: Array.isArray(parsed.reopened_ids) ? parsed.reopened_ids : [],
    };
  },

  async recordErrorReviewAttempt(
    pin: string,
    errorBankId: string,
    isCorrect: boolean,
    verifiedReason: boolean,
    options?: { isPreview?: boolean }
  ): Promise<ErrorReviewAttemptResult> {
    const effectivePin = options?.isPreview ? pin : resolveEffectiveStudentPin(pin);
    if (options?.isPreview) {
      // Tuyệt đối Zero-Write trong chế độ Xem thử
      return {
        error_id: errorBankId,
        status: !isCorrect ? 'reviewing' : verifiedReason ? 'resolved' : 'reviewing',
        consecutive_correct_count: isCorrect ? 1 : 0,
        review_pass_count: isCorrect ? 1 : 0,
        last_review_verified_reason: Boolean(isCorrect && verifiedReason),
      };
    }
    if (!useLiveSupabase()) {
      return demoRecordErrorReviewAttempt(
        effectivePin,
        errorBankId,
        isCorrect,
        verifiedReason
      );
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('record_error_review_attempt', {
      p_pin: effectivePin,
      p_error_bank_id: errorBankId,
      p_is_correct: isCorrect,
      p_verified_reason: verifiedReason,
      p_is_lucky_guess: false,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        // Fallback nếu DB chưa chạy migration_transfer_mastery.sql
        const legacy = await this.recordSelfPracticeAttempt(effectivePin, errorBankId, isCorrect);
        return {
          error_id: legacy.id,
          status: legacy.status === 'mastered' ? 'resolved' : legacy.status,
          consecutive_correct_count: legacy.consecutive_correct_count ?? 0,
          review_pass_count: legacy.self_practice_correct_count ?? 0,
          last_review_verified_reason: Boolean(isCorrect && verifiedReason),
        };
      }
      throw new Error(error.message);
    }
    return data as ErrorReviewAttemptResult;
  },

  async unlockErrorReviewEarly(errorBankId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoUnlockErrorReviewEarly(errorBankId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.rpc('unlock_error_review_early', {
      p_error_bank_id: errorBankId,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        const nowIso = new Date().toISOString();
        const { error: updErr } = await sb
          .from('error_bank')
          .update({ unlock_review_at: nowIso, updated_at: nowIso })
          .eq('id', errorBankId);
        if (updErr) throw new Error(updErr.message);
        return;
      }
      throw new Error(error.message);
    }
  },

  async recordSelfPracticeAttempt(
    pin: string,
    errorBankId: string,
    isCorrect: boolean
  ): Promise<{
    id: string;
    status: ErrorBankRecord['status'];
    self_practice_correct_count: number;
    consecutive_correct_count?: number;
  }> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoRecordSelfPracticeAttempt(effectivePin, errorBankId, isCorrect);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('record_self_practice_attempt', {
      p_pin: effectivePin,
      p_error_bank_id: errorBankId,
      p_is_correct: isCorrect,
    });
    if (error) throw new Error(error.message);
    return data as {
      id: string;
      status: ErrorBankRecord['status'];
      self_practice_correct_count: number;
      consecutive_correct_count?: number;
    };
  },

  async getStudentVocabDeck(
    pin: string,
    studentId?: string | null
  ): Promise<StudentVocabDeckPayload> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGetStudentVocabDeck(effectivePin, studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_student_vocab_deck', {
      p_pin: effectivePin,
      p_student_id: studentId ?? null,
    });
    if (error) throw new Error(error.message);
    return data as StudentVocabDeckPayload;
  },

  async gradeStudentVocabCard(
    cardId: string,
    pin: string,
    masteryLevel: number,
    nextReviewAt: string
  ): Promise<VocabCardRecord> {
    const effectivePin = resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGradeStudentVocabCard(cardId, effectivePin, masteryLevel, nextReviewAt);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('grade_student_vocab_card', {
      p_card_id: cardId,
      p_pin: effectivePin,
      p_mastery_level: masteryLevel,
      p_next_review_at: nextReviewAt,
    });
    if (error) throw new Error(error.message);
    return data as VocabCardRecord;
  },

  async getTeacherVocabPreview(
    studentId?: string | null
  ): Promise<StudentVocabDeckPayload> {
    if (!useLiveSupabase()) {
      return demoGetTeacherVocabPreview(studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_teacher_vocab_preview', {
      p_student_id: studentId ?? null,
    });
    if (!error) return data as StudentVocabDeckPayload;

    if (!isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }

    // Fallback query trực tiếp bằng quyền giáo viên đã đăng nhập
    let studentQuery = sb.from('students').select('id, name');
    if (studentId) {
      studentQuery = studentQuery.eq('id', studentId);
    }
    const { data: stuRow, error: sErr } = await studentQuery.limit(1).single();
    if (sErr || !stuRow) {
      throw new Error(sErr?.message || 'Không tìm thấy hồ sơ học sinh.');
    }
    const { data: cards, error: cErr } = await sb
      .from('vocab_cards')
      .select('*')
      .eq('student_id', stuRow.id)
      .order('next_review_at', { ascending: true });
    if (cErr) throw new Error(cErr.message);

    const allStuCards = ((cards ?? []) as VocabCardRecord[]).map((c) => ({
      ...c,
      status: c.status ?? 'approved',
    }));

    return {
      student: { id: stuRow.id, name: stuRow.name },
      cards: allStuCards.filter((c) => c.status === 'approved'),
      pending_cards: allStuCards.filter((c) => c.status === 'pending'),
    };
  },

  async gradeVocabCardAsTeacher(
    cardId: string,
    masteryLevel: number,
    nextReviewAt: string
  ): Promise<VocabCardRecord> {
    if (!useLiveSupabase()) {
      return demoGradeVocabCardAsTeacher(cardId, masteryLevel, nextReviewAt);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('vocab_cards')
      .update({
        mastery_level: Math.max(0, Math.min(5, masteryLevel)),
        next_review_at: nextReviewAt,
      })
      .eq('id', cardId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as VocabCardRecord;
  },

  async loginStudentHub(pin: string): Promise<StudentHubPayload> {
    const cleanPin = pin.trim();
    if (!cleanPin) {
      throw new Error('Vui lòng nhập mã PIN học sinh.');
    }
    if (!useLiveSupabase()) {
      return demoLoginStudentHub(cleanPin);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('login_student_hub', {
      p_pin: cleanPin,
    });
    if (error) {
      if (isMissingRpcError(error.message)) {
        throw new Error(
          'Hàm RPC login_student_hub chưa được cập nhật trên Supabase. Vui lòng chạy lại file supabase/schema.sql trong SQL Editor.'
        );
      }
      throw new Error(error.message);
    }
    const raw = data as StudentHubPayload;
    const rawCards = raw.vocab_cards ?? [];
    return {
      ...raw,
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

  async getTeacherStudentHubPreview(
    studentId?: string | null
  ): Promise<StudentHubPayload> {
    if (!useLiveSupabase()) {
      return demoGetTeacherStudentHubPreview(studentId);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('get_teacher_student_hub_preview', {
      p_student_id: studentId ?? null,
    });
    if (!error && data) {
      const raw = data as StudentHubPayload;
      const rawCards = raw.vocab_cards ?? [];
      return {
        ...raw,
        assignments: (raw.assignments ?? []).filter(
          (a) => (a.status ?? 'published') === 'published'
        ),
        vocab_cards: rawCards.filter((c) => (c.status ?? 'approved') === 'approved'),
        pending_vocab_cards:
          raw.pending_vocab_cards ?? rawCards.filter((c) => c.status === 'pending'),
        recent_game_sessions: (raw.recent_game_sessions ?? []).map((g) => ({
          ...g,
          accuracy: g.accuracy !== null && g.accuracy !== undefined ? Number(g.accuracy) : null,
          missed_words: Array.isArray(g.missed_words) ? g.missed_words : [],
        })),
      };
    }

    if (error && !isMissingRpcError(error.message)) {
      throw new Error(error.message);
    }

    // Fallback truy vấn trực tiếp bằng quyền giáo viên đã đăng nhập
    let stuQuery = sb
      .from('students')
      .select('id, name, current_listening, current_reading, target_score')
      .order('created_at', { ascending: true });
    if (studentId) {
      stuQuery = stuQuery.eq('id', studentId);
    }
    const { data: stuRow, error: sErr } = await stuQuery.limit(1).single();
    if (sErr || !stuRow) {
      throw new Error(sErr?.message || 'Không tìm thấy hồ sơ học sinh.');
    }

    const [asgRes, qRes, subRes, vcRes, gsRes] = await Promise.all([
      sb.from('assignments').select('*').order('created_at', { ascending: false }),
      sb.from('questions').select('id, assignment_id'),
      sb
        .from('submissions')
        .select('*')
        .eq('student_id', stuRow.id)
        .order('submitted_at', { ascending: false }),
      sb
        .from('vocab_cards')
        .select('*')
        .eq('student_id', stuRow.id)
        .order('next_review_at', { ascending: true }),
      sb
        .from('vocab_game_sessions')
        .select('*')
        .eq('student_id', stuRow.id)
        .order('played_at', { ascending: false })
        .limit(10),
    ]);

    const qCountMap = new Map<string, number>();
    for (const q of (qRes.data ?? []) as Array<{ id: string; assignment_id: string }>) {
      qCountMap.set(q.assignment_id, (qCountMap.get(q.assignment_id) ?? 0) + 1);
    }

    const subs = (subRes.data ?? []) as SubmissionRecord[];
    const assignments: StudentHubAssignmentItem[] = (
      (asgRes.data ?? []) as AssignmentRecord[]
    )
      .filter(
        (a) =>
          (a.status ?? 'published') === 'published' &&
          (!a.student_id || a.student_id === stuRow.id)
      )
      .map((a) => {
        const latestSub = subs.find((s) => s.assignment_id === a.id) ?? null;
        return {
          id: a.id,
          code: a.code,
          title: a.title,
          type: a.type,
          status: a.status ?? 'published',
          time_limit_minutes: a.time_limit_minutes,
          show_result_immediately: a.show_result_immediately,
          question_count: qCountMap.get(a.id) ?? 0,
          created_at: a.created_at,
          latest_submission: latestSub
            ? {
                id: latestSub.id,
                score_correct: latestSub.score_correct,
                score_total: latestSub.score_total,
                total_seconds: latestSub.total_seconds,
                submitted_at: latestSub.submitted_at,
                status: latestSub.status,
              }
            : null,
        };
      });

    const allVc = ((vcRes.data ?? []) as VocabCardRecord[]).map((c) => ({
      ...c,
      status: c.status ?? 'approved',
    }));

    return {
      student: stuRow,
      assignments,
      vocab_cards: allVc.filter((c) => c.status === 'approved'),
      pending_vocab_cards: allVc.filter((c) => c.status === 'pending'),
      recent_game_sessions: gsRes.error
        ? []
        : ((gsRes.data ?? []) as VocabGameSessionRecord[]).map((g) => ({
            ...g,
            accuracy: g.accuracy !== null && g.accuracy !== undefined ? Number(g.accuracy) : null,
            missed_words: Array.isArray(g.missed_words) ? g.missed_words : [],
          })),
    };
  },

  async saveVocabGameSession(params: {
    pin: string;
    gameType: VocabGameType;
    score: number;
    durationSeconds: number;
    accuracy: number | null;
    missedWords: string[];
  }): Promise<VocabGameSessionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoSaveVocabGameSession({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_vocab_game_session', {
      p_pin: effectivePin,
      p_game_type: params.gameType,
      p_score: Math.max(0, Math.round(params.score)),
      p_duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
      p_accuracy:
        params.accuracy === null || Number.isNaN(params.accuracy)
          ? null
          : Number(params.accuracy.toFixed(2)),
      p_missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    });
    if (error) throw new Error(error.message);
    const raw = data as VocabGameSessionRecord;
    return {
      ...raw,
      accuracy: raw.accuracy !== null && raw.accuracy !== undefined ? Number(raw.accuracy) : null,
      missed_words: Array.isArray(raw.missed_words) ? raw.missed_words : [],
    };
  },

  async persistOptimizedVocabMedia(
    cardId: string,
    mediaUrl: string,
    mediaType: VocabMediaType
  ): Promise<void> {
    if (!cardId || !mediaUrl.trim()) return;
    if (!useLiveSupabase()) {
      const snap = loadDemoSnapshot();
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === cardId
          ? { ...c, media_url: mediaUrl.trim(), media_type: mediaType }
          : c
      );
      saveDemoSnapshot(snap);
      return;
    }
    try {
      const sb = getSupabaseClient()!;
      await sb
        .from('vocab_cards')
        .update({ media_url: mediaUrl.trim(), media_type: mediaType })
        .eq('id', cardId);
    } catch {
      // Silent background optimization — ignore if viewer lacks teacher auth
    }
  },

  async resolveMediaUrl(
    url: string
  ): Promise<{ resolvedUrl: string; mediaType: VocabMediaType } | null> {
    const clean = url.trim();
    if (!clean || !/^https?:\/\//i.test(clean)) return null;

    // 1) Gọi Supabase Edge Function resolve-media-url nếu đang dùng Supabase
    if (useLiveSupabase()) {
      try {
        const sb = getSupabaseClient()!;
        const { data, error } = await sb.functions.invoke('resolve-media-url', {
          body: { url: clean },
        });
        if (!error && data && typeof (data as { resolvedUrl?: string }).resolvedUrl === 'string') {
          const d = data as { resolvedUrl: string; mediaType?: VocabMediaType };
          return {
            resolvedUrl: d.resolvedUrl,
            mediaType: d.mediaType ?? 'image',
          };
        }
      } catch {
        // Fallback sang client oEmbed bên dưới
      }
    }

    // 2) Fallback trực tiếp cho Tenor oEmbed (hỗ trợ cả Demo Mode hoặc khi chưa deploy Edge Function)
    if (/^https?:\/\/(?:www\.)?tenor\.com\//i.test(clean)) {
      try {
        const res = await fetch(
          `https://tenor.com/oembed?url=${encodeURIComponent(clean)}`
        );
        if (res.ok) {
          const data = (await res.json()) as {
            url?: string;
            thumbnail_url?: string;
          };
          const direct = data.url || data.thumbnail_url;
          if (direct) {
            return {
              resolvedUrl: direct,
              mediaType: /\.mp4/i.test(direct)
                ? 'video'
                : /\.gif/i.test(direct)
                  ? 'gif'
                  : 'image',
            };
          }
        }
      } catch {
        // ignore CORS/network errors
      }
    }

    return null;
  },

  // --------------------------------------------------------------------------
  // REALTIME SYNC FOR TEACHER INBOX
  // --------------------------------------------------------------------------
  subscribeToSubmissions(onUpdate: () => void): () => void {
    if (!useLiveSupabase()) {
      const onStorage = (e: StorageEvent) => {
        if (e.key === DEMO_STORE_KEY) onUpdate();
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

  // --------------------------------------------------------------------------
  // EXTENSIVE READING (STUDENT RPCs + TEACHER MANAGEMENT)
  // --------------------------------------------------------------------------
  async getStudentReadingBooks(
    pin: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentReadingBookSummary[]> {
    const effectivePin = options?.isPreview ? pin : resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGetStudentReadingBooks(
        effectivePin,
        options?.isPreview ? options.studentId ?? '__first__' : null
      );
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview) {
      // Giáo viên xem thử danh sách sách — kèm tiến độ thật của học sinh nếu có studentId
      const [booksRes, secRes, subRes] = await Promise.all([
        sb.from('reading_books').select('*').order('created_at', { ascending: false }),
        sb
          .from('reading_sections')
          .select('id, book_id, title, sort_order')
          .order('sort_order', { ascending: true }),
        options.studentId
          ? sb
              .from('reading_submissions')
              .select('*')
              .eq('student_id', options.studentId)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (booksRes.error) throw new Error(booksRes.error.message);
      const secList = (secRes.data ?? []) as Array<{
        id: string;
        book_id: string;
        title?: string;
        sort_order?: number;
      }>;
      const subsList = ((subRes.data ?? []) as ReadingSubmissionRecord[]);
      return ((booksRes.data ?? []) as ReadingBookRecord[]).map((b) => {
        const bSecs = secList
          .filter((s) => s.book_id === b.id)
          .sort((a, c) => (a.sort_order ?? 0) - (c.sort_order ?? 0));
        const bSubs = subsList.filter((s) => s.book_id === b.id);
        const completedSet = new Set(
          bSubs.filter((s) => isReadingSubmissionCompleted(s)).map((s) => s.section_id)
        );
        const nextIdxRaw = bSecs.findIndex((s) => !completedSet.has(s.id));
        const nextSec = nextIdxRaw >= 0 ? bSecs[nextIdxRaw] : null;
        const sectionTitlesById: Record<string, string> = {};
        bSecs.forEach((s) => {
          sectionTitlesById[s.id] = s.title ?? '';
        });
        const teacherNotesBySubId: NonNullable<
          StudentReadingBookSummary['teacher_notes_by_submission_id']
        > = {};
        bSubs.forEach((sub) => {
          teacherNotesBySubId[sub.id] = {
            section_id: sub.section_id,
            section_title: sectionTitlesById[sub.section_id] ?? '',
            teacher_feedback: sub.teacher_feedback ?? null,
            teacher_item_notes: (sub.teacher_item_notes ?? null) as Record<
              string,
              unknown
            > | null,
          };
        });
        const redoSubs = bSubs.filter((sub) => isSubmissionRedoPendingForStudent(sub));
        const redoTitles = redoSubs
          .map((rs) => sectionTitlesById[rs.section_id])
          .filter((t): t is string => Boolean(t));
        const latestAnyNote =
          redoSubs.find((rs) => rs.teacher_feedback?.trim())?.teacher_feedback ??
          bSubs
            .slice()
            .sort((a, c) =>
              (c.reviewed_at || c.updated_at).localeCompare(a.reviewed_at || a.updated_at)
            )
            .map((sub) =>
              extractReadingFeedbackPreview(
                sub.teacher_feedback,
                sub.teacher_item_notes as Record<string, unknown> | undefined
              )
            )
            .find(Boolean) ??
          null;
        return {
          book: {
            ...b,
            assigned_student_ids: Array.isArray(b.assigned_student_ids)
              ? b.assigned_student_ids
              : [],
          },
          total_sections: bSecs.length,
          completed_sections: bSecs.filter((s) => completedSet.has(s.id)).length,
          reviewed_sections: bSubs.filter((s) => s.status === 'reviewed').length,
          in_progress_sections: bSubs.filter(
            (s) => s.status === 'in_progress' && !completedSet.has(s.section_id)
          ).length,
          redo_sections: redoSubs.length,
          redo_section_titles: redoTitles,
          latest_teacher_note: latestAnyNote,
          next_section_index: nextIdxRaw >= 0 ? nextIdxRaw + 1 : null,
          next_section_title: nextSec?.title ?? null,
          section_titles_by_id: sectionTitlesById,
          teacher_notes_by_submission_id: teacherNotesBySubId,
          section_progress: bSubs.map((sub) => ({
            section_id: sub.section_id,
            status: sub.status,
            auto_score: sub.auto_score,
            auto_total: sub.auto_total,
            time_spent_seconds: sub.time_spent_seconds,
            submitted_at: sub.submitted_at,
            reviewed_at: sub.reviewed_at,
          })),
        };
      });
    }

    const [{ data, error }, directSubsRes] = await Promise.all([
      sb.rpc('get_student_reading_books', { p_pin: effectivePin }),
      options?.studentId
        ? sb
            .from('reading_submissions')
            .select('*')
            .eq('student_id', options.studentId)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (error) {
      if (isMissingRpcError(error.message)) {
        return [];
      }
      throw new Error(error.message);
    }
    const directSubsByBook = new Map<string, ReadingSubmissionRecord[]>();
    for (const sub of (directSubsRes.data ?? []) as ReadingSubmissionRecord[]) {
      const list = directSubsByBook.get(sub.book_id) ?? [];
      list.push(sub);
      directSubsByBook.set(sub.book_id, list);
    }

    const summaries = ((data ?? []) as StudentReadingBookSummary[]).map((s) => ({
      ...s,
      redo_sections: s.redo_sections ?? 0,
      redo_section_titles: s.redo_section_titles ?? [],
      latest_teacher_note: s.latest_teacher_note ?? null,
    }));

    const booksToInspect = summaries.filter((b) => b.total_sections > 0);
    if (booksToInspect.length === 0) {
      return summaries;
    }

    const detailResults = await Promise.allSettled(
      booksToInspect.map((b) =>
        sb.rpc('get_reading_book_detail', {
          p_pin: effectivePin,
          p_book_id: b.book.id,
        })
      )
    );

    const enrichedMap = new Map<
      string,
      Partial<StudentReadingBookSummary>
    >();
    booksToInspect.forEach((b, idx) => {
      const res = detailResults[idx];
      const detail =
        res.status === 'fulfilled' && !res.value.error && res.value.data
          ? (res.value.data as StudentReadingBookDetailPayload)
          : null;
      const sortedSecs = [...(detail?.sections ?? [])].sort(
        (a, c) => a.sort_order - c.sort_order
      );
      const mergedSubsMap = new Map<string, ReadingSubmissionRecord>();
      for (const s of detail?.submissions ?? []) {
        mergedSubsMap.set(s.id, s);
      }
      for (const s of directSubsByBook.get(b.book.id) ?? []) {
        if (!mergedSubsMap.has(s.id)) mergedSubsMap.set(s.id, s);
      }
      const bookSubs = Array.from(mergedSubsMap.values());

      const completedSet = new Set(
        bookSubs
          .filter((s) => isReadingSubmissionCompleted(s))
          .map((s) => s.section_id)
      );
      for (const sp of b.section_progress ?? []) {
        if (isReadingSubmissionCompleted(sp)) {
          completedSet.add(sp.section_id);
        }
      }

      const nextIdxRaw = sortedSecs.findIndex((s) => !completedSet.has(s.id));
      const nextSec = nextIdxRaw >= 0 ? sortedSecs[nextIdxRaw] : null;
      const sectionTitlesById: Record<string, string> = {};
      sortedSecs.forEach((s) => {
        sectionTitlesById[s.id] = s.title;
      });
      const teacherNotesBySubId: NonNullable<
        StudentReadingBookSummary['teacher_notes_by_submission_id']
      > = {};
      bookSubs.forEach((sub) => {
        teacherNotesBySubId[sub.id] = {
          section_id: sub.section_id,
          section_title: sectionTitlesById[sub.section_id] ?? '',
          teacher_feedback: sub.teacher_feedback ?? null,
          teacher_item_notes: (sub.teacher_item_notes ?? null) as Record<string, unknown> | null,
        };
      });

      const redoSubs = bookSubs.filter((sub) =>
        isSubmissionRedoPendingForStudent(sub)
      );
      const redoTitles = redoSubs
        .map((rs) => sortedSecs.find((s) => s.id === rs.section_id)?.title)
        .filter((t): t is string => Boolean(t));
      const latestNote =
        redoSubs.find((rs) => rs.teacher_feedback?.trim())?.teacher_feedback ??
        bookSubs
          .slice()
          .sort((a, c) =>
            (c.reviewed_at || c.updated_at).localeCompare(a.reviewed_at || a.updated_at)
          )
          .map((sub) =>
            extractReadingFeedbackPreview(
              sub.teacher_feedback,
              sub.teacher_item_notes as Record<string, unknown> | undefined
            )
          )
          .find(Boolean) ??
        b.latest_teacher_note ??
        null;

      const resolvedCompleted = Math.max(
        b.completed_sections ?? 0,
        sortedSecs.length > 0
          ? sortedSecs.filter((s) => completedSet.has(s.id)).length
          : completedSet.size
      );

      enrichedMap.set(b.book.id, {
        completed_sections: resolvedCompleted,
        reviewed_sections: Math.max(
          b.reviewed_sections ?? 0,
          bookSubs.filter((s) => s.status === 'reviewed').length
        ),
        next_section_index: nextIdxRaw >= 0 ? nextIdxRaw + 1 : null,
        next_section_title: nextSec?.title ?? null,
        section_titles_by_id: sectionTitlesById,
        teacher_notes_by_submission_id: teacherNotesBySubId,
        latest_teacher_note: latestNote,
        ...(redoSubs.length > 0
          ? {
              redo_sections: redoSubs.length,
              redo_section_titles: redoTitles,
            }
          : {}),
      });
    });

    return summaries.map((b) => {
      const info = enrichedMap.get(b.book.id);
      return info ? { ...b, ...info } : b;
    });
  },

  async getReadingBookDetail(
    pin: string,
    bookId: string,
    options?: { isPreview?: boolean; studentId?: string | null }
  ): Promise<StudentReadingBookDetailPayload> {
    const effectivePin = options?.isPreview ? pin : resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGetReadingBookDetail(effectivePin, bookId, {
        isTeacherPreview: options?.isPreview,
        studentId: options?.studentId,
      });
    }

    const sb = getSupabaseClient()!;
    if (options?.isPreview) {
      const [bookRes, secRes] = await Promise.all([
        sb.from('reading_books').select('*').eq('id', bookId).single(),
        sb
          .from('reading_sections')
          .select('*')
          .eq('book_id', bookId)
          .order('sort_order', { ascending: true }),
      ]);
      if (bookRes.error || !bookRes.data) {
        throw new Error(bookRes.error?.message || 'Không tìm thấy cuốn sách.');
      }
      const sections = (secRes.data ?? []) as ReadingSectionRecord[];
      const secIds = sections.map((s) => s.id);
      const actRes =
        secIds.length > 0
          ? await sb
              .from('reading_activities')
              .select('*')
              .in('section_id', secIds)
              .order('sort_order', { ascending: true })
          : { data: [], error: null };
      if (actRes.error) throw new Error(actRes.error.message);

      const activities = ((actRes.data ?? []) as ReadingActivityRecord[]).map((a) => ({
        ...a,
        has_answer_key:
          a.answer_key !== null &&
          a.answer_key !== undefined &&
          (Array.isArray(a.answer_key)
            ? a.answer_key.length > 0
            : Object.keys(a.answer_key).length > 0),
      }));

      return {
        book: bookRes.data as ReadingBookRecord,
        sections,
        activities,
        submissions: [],
      };
    }

    const { data, error } = await sb.rpc('get_reading_book_detail', {
      p_pin: effectivePin,
      p_book_id: bookId,
    });
    if (error) throw new Error(error.message);
    return data as StudentReadingBookDetailPayload;
  },

  async saveStudentReadingSection(params: {
    pin: string;
    bookId: string;
    sectionId: string;
    answers: Record<string, ReadingStudentActivityAnswer>;
    status: 'in_progress' | 'submitted';
    timeSpentSeconds: number;
  }): Promise<ReadingSubmissionRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoSaveStudentReadingSection({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('save_student_reading_section', {
      p_pin: effectivePin,
      p_book_id: params.bookId,
      p_section_id: params.sectionId,
      p_answers: params.answers,
      p_status: params.status,
      p_time_spent_seconds: Math.max(0, Math.round(params.timeSpentSeconds)),
    });
    if (error) throw new Error(error.message);
    const wrapped = data as { submission: ReadingSubmissionRecord };
    return wrapped.submission;
  },

  async addStudentVocabByPin(params: {
    pin: string;
    word: string;
    toeicMeaning: string;
    commonTrapMeaning?: string;
    partOfSpeech?: string;
    exampleSentence?: string;
    sourceLabel?: string;
  }): Promise<VocabCardRecord> {
    const effectivePin = resolveEffectiveStudentPin(params.pin);
    if (!useLiveSupabase()) {
      return demoAddStudentVocabByPin({ ...params, pin: effectivePin });
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb.rpc('add_student_vocab_by_pin', {
      p_pin: effectivePin,
      p_word: params.word.trim(),
      p_toeic_meaning: params.toeicMeaning.trim(),
      p_common_trap_meaning: params.commonTrapMeaning?.trim() ?? '',
      p_part_of_speech: params.partOfSpeech?.trim() ?? '',
      p_example_sentence: params.exampleSentence?.trim() ?? '',
      p_source_label: params.sourceLabel?.trim() ?? 'Extensive Reading',
    });
    if (error) throw new Error(error.message);
    return data as VocabCardRecord;
  },

  async seedEllisIslandBook(teacherId: string): Promise<{
    book: ReadingBookRecord;
    alreadyExisted: boolean;
  }> {
    if (!useLiveSupabase()) {
      const snapBefore = loadDemoSnapshot();
      const existed = (snapBefore.readingBooks ?? []).find(
        (b) => b.title.trim().toLowerCase() === 'ellis island'
      );
      if (existed) return { book: existed, alreadyExisted: true };
      const book = demoSeedEllisIslandBook();
      return { book, alreadyExisted: false };
    }

    const sb = getSupabaseClient()!;
    const { data: existingRows, error: checkErr } = await sb
      .from('reading_books')
      .select('*')
      .ilike('title', 'Ellis Island')
      .limit(1);

    if (checkErr) {
      throw new Error(
        `Không thể kiểm tra bảng reading_books (${checkErr.message}). Hãy chạy file supabase/schema.sql trong SQL Editor trước.`
      );
    }

    if (existingRows && existingRows.length > 0) {
      return {
        book: existingRows[0] as ReadingBookRecord,
        alreadyExisted: true,
      };
    }

    const seed = buildEllisIslandSeedBundle();
    const { data: insertedBook, error: bErr } = await sb
      .from('reading_books')
      .insert({
        teacher_id: teacherId,
        title: seed.book.title,
        level: seed.book.level,
        description: seed.book.description,
        cover_url: seed.book.cover_url,
        status: 'published',
        show_answers_after_submit: true,
        assigned_student_ids: [],
      })
      .select()
      .single();

    if (bErr || !insertedBook) {
      throw new Error(bErr?.message || 'Không thể tạo sách Ellis Island.');
    }

    const sectionIdMap = new Map<string, string>();
    for (const sec of seed.sections) {
      const { data: secRow, error: sErr } = await sb
        .from('reading_sections')
        .insert({
          book_id: insertedBook.id,
          category: sec.category,
          title: sec.title,
          sort_order: sec.sort_order,
          is_unlocked: sec.is_unlocked,
        })
        .select()
        .single();
      if (sErr || !secRow) {
        throw new Error(sErr?.message || `Lỗi tạo mục ${sec.title}.`);
      }
      sectionIdMap.set(sec.id, secRow.id as string);
    }

    const activityInserts = seed.activities.map((act) => ({
      section_id: sectionIdMap.get(act.section_id)!,
      sort_order: act.sort_order,
      title: act.title ?? null,
      instruction: act.instruction,
      activity_type: act.activity_type,
      grading_mode: act.grading_mode,
      payload: act.payload,
      answer_key: act.answer_key,
    }));

    const { error: aErr } = await sb.from('reading_activities').insert(activityInserts);
    if (aErr) throw new Error(aErr.message);

    return {
      book: insertedBook as ReadingBookRecord,
      alreadyExisted: false,
    };
  },

  async importReadingBookBulk(
    teacherId: string,
    draft: ParsedReadingBookDraft,
    targetBookId?: string | null
  ): Promise<{
    book: ReadingBookRecord;
    sectionsAdded: number;
    activitiesAdded: number;
  }> {
    if (!useLiveSupabase()) {
      return demoImportReadingBookBulk(draft, targetBookId);
    }

    const sb = getSupabaseClient()!;
    let createdNewBookId: string | null = null;
    let book: ReadingBookRecord;
    let baseSortOrder = 0;

    if (targetBookId) {
      const { data: existingBook, error: bErr } = await sb
        .from('reading_books')
        .select('*')
        .eq('id', targetBookId)
        .single();
      if (bErr || !existingBook) {
        throw new Error(bErr?.message || 'Không tìm thấy sách đích để nối thêm chương.');
      }
      book = existingBook as ReadingBookRecord;
      const { data: existingSecs, error: sErr } = await sb
        .from('reading_sections')
        .select('sort_order')
        .eq('book_id', book.id);
      if (sErr) throw new Error(sErr.message);
      baseSortOrder = ((existingSecs ?? []) as Array<{ sort_order: number }>).reduce(
        (max, s) => Math.max(max, s.sort_order ?? 0),
        0
      );
    } else {
      const { data: insertedBook, error: insErr } = await sb
        .from('reading_books')
        .insert({
          teacher_id: teacherId,
          title: draft.title.trim() || 'Sách Đọc mở rộng mới',
          level: draft.level.trim() || 'Graded Reader • A2 / B1',
          description: draft.description.trim() || null,
          cover_url: null,
          status: 'draft',
          show_answers_after_submit: true,
          assigned_student_ids: [],
        })
        .select()
        .single();
      if (insErr || !insertedBook) {
        throw new Error(insErr?.message || 'Không thể tạo bản ghi sách mới.');
      }
      book = insertedBook as ReadingBookRecord;
      createdNewBookId = book.id;
    }

    try {
      const sectionRows = draft.sections.map((sec, idx) => ({
        book_id: book.id,
        category: sec.category,
        title: sec.title.trim() || `Section ${baseSortOrder + idx + 1}`,
        sort_order: baseSortOrder + idx + 1,
        is_unlocked: sec.is_unlocked !== false,
      }));

      const { data: insertedSecs, error: secErr } = await sb
        .from('reading_sections')
        .insert(sectionRows)
        .select();
      if (secErr || !insertedSecs) {
        throw new Error(secErr?.message || 'Không thể lưu danh sách chương/mục.');
      }

      const sortedInsertedSecs = (insertedSecs as ReadingSectionRecord[]).sort(
        (a, b) => a.sort_order - b.sort_order
      );

      const activityRows: Array<Record<string, unknown>> = [];
      draft.sections.forEach((secDraft, sIdx) => {
        const dbSec = sortedInsertedSecs[sIdx];
        if (!dbSec) return;
        secDraft.activities.forEach((actDraft, aIdx) => {
          activityRows.push({
            section_id: dbSec.id,
            sort_order: aIdx + 1,
            title: actDraft.title.trim() || `Exercise ${aIdx + 1}`,
            instruction: actDraft.instruction.trim(),
            activity_type: actDraft.activity_type,
            grading_mode: actDraft.grading_mode,
            payload: actDraft.payload,
            answer_key: actDraft.answer_key ?? null,
          });
        });
      });

      if (activityRows.length > 0) {
        const { error: actErr } = await sb
          .from('reading_activities')
          .insert(activityRows);
        if (actErr) {
          throw new Error(actErr.message);
        }
      }

      return {
        book,
        sectionsAdded: sortedInsertedSecs.length,
        activitiesAdded: activityRows.length,
      };
    } catch (err) {
      // Cleanup rollback nếu tạo sách mới bị lỗi giữa chừng
      if (createdNewBookId) {
        await sb.from('reading_books').delete().eq('id', createdNewBookId);
      }
      throw err;
    }
  },

  async upsertReadingBook(
    teacherId: string,
    book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
  ): Promise<ReadingBookRecord> {
    if (!useLiveSupabase()) {
      return demoUpsertReadingBook(book);
    }
    const sb = getSupabaseClient()!;
    const payload = {
      teacher_id: teacherId,
      title: book.title.trim(),
      level: book.level ?? null,
      description: book.description ?? null,
      cover_url: book.cover_url ?? null,
      status: book.status,
      show_answers_after_submit: book.show_answers_after_submit ?? true,
      assigned_student_ids: book.assigned_student_ids ?? [],
    };
    if (book.id) {
      const { data, error } = await sb
        .from('reading_books')
        .update(payload)
        .eq('id', book.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReadingBookRecord;
    }
    const { data, error } = await sb
      .from('reading_books')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ReadingBookRecord;
  },

  async deleteReadingBook(bookId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoDeleteReadingBook(bookId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('reading_books').delete().eq('id', bookId);
    if (error) throw new Error(error.message);
  },

  async upsertReadingSection(
    section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
  ): Promise<ReadingSectionRecord> {
    if (!useLiveSupabase()) {
      return demoUpsertReadingSection(section);
    }
    const sb = getSupabaseClient()!;
    const payload = {
      book_id: section.book_id,
      category: section.category,
      title: section.title.trim(),
      sort_order: section.sort_order,
      is_unlocked: section.is_unlocked,
    };
    if (section.id) {
      const { data, error } = await sb
        .from('reading_sections')
        .update(payload)
        .eq('id', section.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data as ReadingSectionRecord;
    }
    const { data, error } = await sb
      .from('reading_sections')
      .insert(payload)
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as ReadingSectionRecord;
  },

  async deleteReadingSection(sectionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoDeleteReadingSection(sectionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb.from('reading_sections').delete().eq('id', sectionId);
    if (error) throw new Error(error.message);
  },

  async updateReadingActivityAnswerKey(
    activityId: string,
    answerKey: ReadingAnswerKey
  ): Promise<ReadingActivityRecord> {
    if (!useLiveSupabase()) {
      return demoUpdateReadingActivityAnswerKey(activityId, answerKey);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('reading_activities')
      .update({ answer_key: answerKey })
      .eq('id', activityId)
      .select()
      .single();
    if (error) throw new Error(error.message);

    // Tự động tính lại auto_score cho các bài nộp hiện có của section này
    const updatedAct = data as ReadingActivityRecord;
    const [secActsRes, subsRes] = await Promise.all([
      sb.from('reading_activities').select('*').eq('section_id', updatedAct.section_id),
      sb.from('reading_submissions').select('*').eq('section_id', updatedAct.section_id),
    ]);

    if (!secActsRes.error && !subsRes.error && subsRes.data && subsRes.data.length > 0) {
      const secActs = (secActsRes.data ?? []) as ReadingActivityRecord[];
      for (const sub of subsRes.data as ReadingSubmissionRecord[]) {
        const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
        await sb
          .from('reading_submissions')
          .update({
            auto_score: evalRes.autoScore,
            auto_total: evalRes.autoTotal,
          })
          .eq('id', sub.id);
      }
    }

    return updatedAct;
  },

  async reviewReadingSubmission(params: {
    submissionId: string;
    teacherFeedback: string;
    teacherItemNotes: ReadingTeacherItemNotesMap;
  }): Promise<ReadingSubmissionRecord> {
    const nowIso = new Date().toISOString();
    setLocalReviewedAt('reading', params.submissionId, nowIso);
    if (!useLiveSupabase()) {
      return demoReviewReadingSubmission(params);
    }
    const sb = getSupabaseClient()!;
    const { data, error } = await sb
      .from('reading_submissions')
      .update({
        status: 'reviewed',
        teacher_feedback: params.teacherFeedback.trim() || null,
        teacher_item_notes: params.teacherItemNotes,
        reviewed_at: nowIso,
        teacher_reviewed_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', params.submissionId)
      .select()
      .single();
    if (error && /teacher_reviewed_at/i.test(error.message)) {
      const { data: fallbackData, error: fallbackErr } = await sb
        .from('reading_submissions')
        .update({
          status: 'reviewed',
          teacher_feedback: params.teacherFeedback.trim() || null,
          teacher_item_notes: params.teacherItemNotes,
          reviewed_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', params.submissionId)
        .select()
        .single();
      if (fallbackErr) throw new Error(fallbackErr.message);
      return fallbackData as ReadingSubmissionRecord;
    }
    if (error) throw new Error(error.message);
    return data as ReadingSubmissionRecord;
  },

  async resetReadingSubmission(studentId: string, sectionId: string): Promise<void> {
    if (!useLiveSupabase()) {
      demoResetReadingSubmission(studentId, sectionId);
      return;
    }
    const sb = getSupabaseClient()!;
    const { error } = await sb
      .from('reading_submissions')
      .delete()
      .eq('student_id', studentId)
      .eq('section_id', sectionId);
    if (error) throw new Error(error.message);
  },

  // --------------------------------------------------------------------------
  // ONE-CLICK CLOUD DEMO SEED FOR NEW SUPABASE TEACHER ACCOUNT
  // --------------------------------------------------------------------------
  async seedInitialCloudData(teacherId: string): Promise<void> {
    if (!useLiveSupabase()) return;
    const sb = getSupabaseClient()!;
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

    const existingHw = await this.getAssignmentPublicInfo('HW-460');
    const hwCode = existingHw ? `HW-${Math.floor(100 + Math.random() * 899)}` : 'HW-460';
    const existingDrill = await this.getAssignmentPublicInfo('DRILL-P5');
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

    // Seed 1 sample submission + submission_answers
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
      return demoGetTeacherStudentProgress(studentId);
    }
    const ws = workspaceHint ?? (await this.fetchWorkspace());
    const summary = buildStudentProgressSummaryFromWorkspace(ws, studentId);
    return summary ? calculateStudentProgress(summary) : null;
  },

  async getStudentProgressByPin(
    pin: string,
    options?: { studentId?: string | null; isPreview?: boolean }
  ): Promise<ProgressCalculationResult | null> {
    const trimmedPin = options?.isPreview ? pin.trim() : resolveEffectiveStudentPin(pin);
    if (!useLiveSupabase()) {
      return demoGetStudentProgressByPin(trimmedPin, options?.studentId);
    }

    const sb = getSupabaseClient()!;

    // Preview mode vẫn giữ nguyên Zero-Write — chỉ đọc qua RPC (hoặc fallback từ workspace của giáo viên)
    if (trimmedPin) {
      const { data, error } = await sb.rpc('get_student_progress_summary', {
        p_pin: trimmedPin,
      });

      if (!error && data) {
        return calculateStudentProgress(data as StudentProgressSummary);
      }
    }

    if (options?.isPreview && options.studentId) {
      try {
        const ws = await this.fetchWorkspace();
        const summary = buildStudentProgressSummaryFromWorkspace(ws, options.studentId);
        return summary ? calculateStudentProgress(summary) : null;
      } catch {
        return null;
      }
    }

    return null;
  },

  async updateStudentRoadmapConfig(
    studentId: string,
    config: StudentRoadmapConfigInput
  ): Promise<void> {
    if (!useLiveSupabase()) {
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
