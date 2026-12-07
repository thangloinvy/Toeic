import { DEMO_TEACHER_ACCOUNT, INITIAL_DEMO_SNAPSHOT } from '../data/demoSeed';
import {
  buildDay02DemoBundle,
  DAY02_FOLDER_NAME,
} from '../data/day02HuySeed';
import { buildEllisIslandSeedBundle } from '../data/ellisIslandSeed';
import { ParsedReadingBookDraft } from '../utils/readingBulkParser';
import { extractReadingFeedbackPreview } from './modules/feedbackReceiptService';
import { isReadingSubmissionCompleted } from '../utils/readingProgressHelper';
import {
  buildWorkspaceQuestionLookup,
  resolveQuestionRealAudioAndScript,
} from '../utils/questionAudioResolver';
import {
  normalizeErrorTagList,
  normalizeLegacyTag,
} from '../constants/errorTaxonomy';
import {
  AddStudentScoreCheckpointInput,
  AssignmentRecord,
  AutoTagAnalysisSubmitItem,
  ErrorBankRecord,
  ErrorReviewAttemptResult,
  ErrorTag,
  ErrorTagId,
  ProgressCalculationResult,
  QuestionRecord,
  ReadingActivityRecord,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  StudentAnswerSubmitItem,
  StudentExamStartPayload,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentPublicExamInfo,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  StudentRecord,
  StudentRoadmapConfigInput,
  StudentScoreCheckpointRecord,
  StudentSubmissionResult,
  StudentTagAttemptRecord,
  StudentVocabDeckPayload,
  StudentVocabRequestResult,
  StudentWeaknessPendingAssignment,
  StudentWeaknessProfilePayload,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TagAttemptSubmitItem,
  TeacherProfile,
  TimeLogByPartSeconds,
  ToeicPart,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
  VocabLibraryRecord,
  WorkspaceSnapshot,
} from '../types';
import {
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../utils/progressEngine';
import { autoTagErrorQuestion, classifyQuestionTargetTags } from '../utils/errorAutoTagger';
import { getErrorMasteryThreshold } from '../utils/errorMasteryConfig';
import {
  SPACING_LOCK_MS,
  computeInterleavedMap,
  evaluateCbtThreshold,
  getAttemptDateKey,
  getSpacingLockState,
  recomputeAllStudentTagMastery,
} from '../utils/transferMasteryEngine';
import { evaluateReadingSection } from '../utils/readingEngine';
import { isSubmissionRedoPendingForStudent } from '../utils/readingFeedbackCodec';
import { computePartStatsFromWorkspace } from '../utils/recommendationEngine';
import { getTodayDateString } from '../utils/srs';

export interface QuestionOutcomeSyncItem {
  question_id?: string | null;
  error_bank_id?: string | null;
  assignment_id?: string | null;
  part?: ToeicPart;
  source_label?: string;
  question_text?: string;
  passage_text?: string | null;
  audio_script?: string | null;
  audio_url?: string | null;
  group_id?: string | null;
  options?: Record<string, string>;
  correct_option?: string;
  selected_option?: string | null;
  explanation?: string;
  evidence_sentence?: string | null;
  is_correct: boolean;
  is_lucky_guess?: boolean;
  error_tags?: ErrorTag[];
  primary_tag?: ErrorTag | null;
  auto_tags?: ErrorTag[];
  auto_confidence?: number;
  auto_tag_reason?: string | null;
  diagnostic_evidence?: ErrorBankRecord['diagnostic_evidence'];
  sub_skill?: string | null;
}

export interface SyncQuestionOutcomesResult {
  syncedCount: number;
  newlyMasteredIds: string[];
  reopenedIds: string[];
}

export const DEMO_STORE_KEY = 'toeic_cbt_platform_demo_v1';
const DEMO_AUTH_KEY = 'toeic_cbt_demo_auth_v1';

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeWordKey(word: string): string {
  return word.trim().toLowerCase();
}

function hydrateDemoVocabAndLibrary(
  rawCards: VocabCardRecord[],
  rawLibrary?: VocabLibraryRecord[]
): { vocabCards: VocabCardRecord[]; vocabLibrary: VocabLibraryRecord[] } {
  const nowIso = new Date().toISOString();
  const libByNorm = new Map<string, VocabLibraryRecord>();

  for (const item of rawLibrary ?? []) {
    if (!item?.word?.trim()) continue;
    const norm = normalizeWordKey(item.word);
    if (!libByNorm.has(norm)) {
      libByNorm.set(norm, {
        ...item,
        word: item.word.trim(),
        word_normalized: norm,
        tags: Array.isArray(item.tags) ? item.tags : [],
        created_at: item.created_at || nowIso,
        updated_at: item.updated_at || item.created_at || nowIso,
      });
    }
  }

  const hydratedCards: VocabCardRecord[] = rawCards.map((c) => {
    const status = c.status ?? 'approved';
    const requestedBy = c.requested_by ?? 'teacher';
    const norm = normalizeWordKey(c.word || '');
    let matchedLib = norm ? libByNorm.get(norm) : undefined;

    if (!matchedLib && status === 'approved' && norm && c.toeic_meaning?.trim()) {
      matchedLib = {
        id: makeId('vlib'),
        word: c.word.trim(),
        word_normalized: norm,
        part_of_speech: c.part_of_speech ?? '',
        toeic_meaning: c.toeic_meaning.trim(),
        common_trap_meaning: c.common_trap_meaning ?? '',
        example_sentence: c.example_sentence ?? '',
        media_url: c.media_url ?? null,
        media_type: c.media_type ?? null,
        tags: c.source_label?.trim() ? [c.source_label.trim()] : [],
        created_at: c.created_at || nowIso,
        updated_at: c.created_at || nowIso,
      };
      libByNorm.set(norm, matchedLib);
    }

    return {
      ...c,
      status,
      requested_by: requestedBy,
      library_id: c.library_id ?? matchedLib?.id ?? null,
      student_note: c.student_note ?? null,
    };
  });

  const vocabLibrary = Array.from(libByNorm.values()).sort((a, b) =>
    (b.updated_at || '').localeCompare(a.updated_at || '')
  );

  return { vocabCards: hydratedCards, vocabLibrary };
}

export function upsertDemoLibraryEntryInSnap(
  snap: WorkspaceSnapshot,
  entry: {
    word: string;
    part_of_speech?: string;
    toeic_meaning: string;
    common_trap_meaning?: string;
    example_sentence?: string;
    media_url?: string | null;
    media_type?: VocabLibraryRecord['media_type'];
    source_tag?: string;
  }
): VocabLibraryRecord | null {
  const cleanWord = entry.word.trim();
  const cleanMeaning = entry.toeic_meaning.trim();
  if (!cleanWord || !cleanMeaning) return null;

  const norm = normalizeWordKey(cleanWord);
  const nowIso = new Date().toISOString();
  const list = snap.vocabLibrary ?? [];
  const existing = list.find((l) => normalizeWordKey(l.word) === norm);

  if (existing) {
    const nextTags = new Set(existing.tags ?? []);
    if (entry.source_tag?.trim()) nextTags.add(entry.source_tag.trim());
    const updated: VocabLibraryRecord = {
      ...existing,
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: entry.part_of_speech?.trim() || existing.part_of_speech || '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning:
        entry.common_trap_meaning?.trim() || existing.common_trap_meaning || '',
      example_sentence:
        entry.example_sentence?.trim() || existing.example_sentence || '',
      media_url: entry.media_url ?? existing.media_url ?? null,
      media_type: entry.media_type ?? existing.media_type ?? null,
      tags: Array.from(nextTags),
      updated_at: nowIso,
    };
    snap.vocabLibrary = list.map((l) => (l.id === existing.id ? updated : l));
    return updated;
  }

  const created: VocabLibraryRecord = {
    id: makeId('vlib'),
    word: cleanWord,
    word_normalized: norm,
    part_of_speech: entry.part_of_speech?.trim() || '',
    toeic_meaning: cleanMeaning,
    common_trap_meaning: entry.common_trap_meaning?.trim() || '',
    example_sentence: entry.example_sentence?.trim() || '',
    media_url: entry.media_url ?? null,
    media_type: entry.media_type ?? null,
    tags: entry.source_tag?.trim() ? [entry.source_tag.trim()] : [],
    created_at: nowIso,
    updated_at: nowIso,
  };
  snap.vocabLibrary = [created, ...list];
  return created;
}

function hydrateDemoErrorBank(rawErrors: ErrorBankRecord[]): ErrorBankRecord[] {
  return rawErrors.map((e) => {
    const normalizedTags = normalizeErrorTagList(e.error_tags ?? [], e.part);
    const hasExistingTags = normalizedTags.length > 0;
    const tagSource = e.tag_source ?? (hasExistingTags ? 'teacher' : 'auto');
    const tagVerified = e.tag_verified ?? (hasExistingTags && tagSource === 'teacher');
    const primaryTag = e.primary_tag
      ? normalizeLegacyTag(e.primary_tag, e.part)
      : (normalizedTags[0] ?? null);

    return {
      ...e,
      error_tags: normalizedTags,
      primary_tag: primaryTag,
      auto_tags: Array.isArray(e.auto_tags) ? e.auto_tags : [],
      tag_source: tagSource,
      tag_verified: tagVerified,
      auto_confidence: typeof e.auto_confidence === 'number' ? e.auto_confidence : 0,
      auto_tag_reason: e.auto_tag_reason ?? null,
      sub_skill: e.sub_skill ?? null,
      last_selected_option: e.last_selected_option ?? e.selected_option ?? null,
      last_time_spent_seconds: e.last_time_spent_seconds ?? 0,
      last_is_lucky_guess: e.last_is_lucky_guess ?? false,
      wrong_count: e.wrong_count ?? 1,
      self_practice_correct_count: e.self_practice_correct_count ?? 0,
      verified_at: e.verified_at ?? (tagVerified ? e.created_at : null),
      updated_at: e.updated_at ?? e.created_at,
    };
  });
}

function hydrateDay02ForSnapshot(snap: WorkspaceSnapshot): WorkspaceSnapshot {
  const huyStudent = snap.students.find((s) =>
    s.name.trim().toLowerCase().includes('huy')
  );
  const huyId = huyStudent?.id ?? 'stu-02';
  const bundle = buildDay02DemoBundle(huyId);

  const folders = [...(snap.folders ?? [])];
  let day02Folder = folders.find(
    (f) => f.name.trim().toLowerCase() === DAY02_FOLDER_NAME.toLowerCase()
  );
  if (!day02Folder) {
    day02Folder = bundle.folder;
    folders.push(day02Folder);
  }

  const assignments = [...(snap.assignments ?? [])];
  const questions = [...(snap.questions ?? [])];
  const existingCodes = new Set(
    assignments.map((a) => a.code.trim().toUpperCase())
  );

  for (const pkg of bundle.assignments) {
    const codeUpper = pkg.code.trim().toUpperCase();
    if (!existingCodes.has(codeUpper)) {
      assignments.push({ ...pkg, folder_id: day02Folder.id });
      const existingQIds = new Set(questions.map((q) => q.id));
      for (const q of bundle.questions.filter((item) => item.assignment_id === pkg.id)) {
        if (!existingQIds.has(q.id)) {
          questions.push(q);
        }
      }
    }
  }

  const vocabLibrary = [...(snap.vocabLibrary ?? [])];
  const libByNorm = new Map(
    vocabLibrary.map((v) => [v.word_normalized || v.word.trim().toLowerCase(), v])
  );
  for (const lv of bundle.vocabLibrary) {
    const normKey = lv.word_normalized || lv.word.trim().toLowerCase();
    if (!libByNorm.has(normKey)) {
      vocabLibrary.push(lv);
      libByNorm.set(normKey, lv);
    }
  }

  const vocabCards = [...(snap.vocabCards ?? [])];
  const huyWordSet = new Set(
    vocabCards
      .filter((c) => c.student_id === huyId)
      .map((c) => c.word.trim().toLowerCase())
  );
  for (const vc of bundle.vocabCards) {
    const norm = vc.word.trim().toLowerCase();
    if (!huyWordSet.has(norm)) {
      const lib = libByNorm.get(norm);
      vocabCards.push({
        ...vc,
        library_id: lib?.id ?? vc.library_id,
      });
      huyWordSet.add(norm);
    }
  }

  const readingSections = (snap.readingSections ?? []).map((sec) => {
    const titleLower = sec.title.trim().toLowerCase();
    if (titleLower === 'chapter 1' || titleLower === 'chapter 2') {
      return { ...sec, is_unlocked: true };
    }
    return sec;
  });

  return {
    ...snap,
    folders,
    assignments,
    questions,
    vocabLibrary,
    vocabCards,
    readingSections,
  };
}

export function loadDemoSnapshot(): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_STORE_KEY);
    if (!raw) {
      const fresh = structuredClone(INITIAL_DEMO_SNAPSHOT);
      const hydrated = hydrateDemoVocabAndLibrary(fresh.vocabCards, fresh.vocabLibrary);
      fresh.vocabCards = hydrated.vocabCards;
      fresh.vocabLibrary = hydrated.vocabLibrary;
      fresh.errorBank = hydrateDemoErrorBank(fresh.errorBank);
      saveDemoSnapshot(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
      const fallback = structuredClone(INITIAL_DEMO_SNAPSHOT);
      const hydrated = hydrateDemoVocabAndLibrary(fallback.vocabCards, fallback.vocabLibrary);
      fallback.vocabCards = hydrated.vocabCards;
      fallback.vocabLibrary = hydrated.vocabLibrary;
      fallback.errorBank = hydrateDemoErrorBank(fallback.errorBank);
      return fallback;
    }
    const hydrated = hydrateDemoVocabAndLibrary(
      Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
      Array.isArray(parsed.vocabLibrary) ? parsed.vocabLibrary : undefined
    );
    return hydrateDay02ForSnapshot({
      students: parsed.students,
      checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
      studentScoreCheckpoints: Array.isArray(parsed.studentScoreCheckpoints)
        ? parsed.studentScoreCheckpoints
        : structuredClone(INITIAL_DEMO_SNAPSHOT.studentScoreCheckpoints ?? []),
      folders: Array.isArray(parsed.folders)
        ? parsed.folders
        : structuredClone(INITIAL_DEMO_SNAPSHOT.folders),
      assignments: parsed.assignments.map((a) => ({
        ...a,
        status: a.status ?? 'published',
      })),
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
      submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
      errorBank: hydrateDemoErrorBank(
        Array.isArray(parsed.errorBank) ? parsed.errorBank : []
      ),
      studentTagAttempts: Array.isArray(parsed.studentTagAttempts)
        ? parsed.studentTagAttempts
        : [],
      studentTagMastery: Array.isArray(parsed.studentTagMastery)
        ? parsed.studentTagMastery
        : [],
      vocabCards: hydrated.vocabCards,
      vocabLibrary: hydrated.vocabLibrary,
      vocabGameSessions: Array.isArray(parsed.vocabGameSessions)
        ? parsed.vocabGameSessions
        : structuredClone(INITIAL_DEMO_SNAPSHOT.vocabGameSessions ?? []),
      readingBooks:
        Array.isArray(parsed.readingBooks) && parsed.readingBooks.length > 0
          ? parsed.readingBooks
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingBooks ?? []),
      readingSections:
        Array.isArray(parsed.readingSections) && parsed.readingSections.length > 0
          ? parsed.readingSections
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingSections ?? []),
      readingActivities:
        Array.isArray(parsed.readingActivities) && parsed.readingActivities.length > 0
          ? parsed.readingActivities
          : structuredClone(INITIAL_DEMO_SNAPSHOT.readingActivities ?? []),
      readingSubmissions: Array.isArray(parsed.readingSubmissions)
        ? parsed.readingSubmissions
        : [],
      classes: Array.isArray(parsed.classes)
        ? parsed.classes
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classes ?? []),
      classMembers: Array.isArray(parsed.classMembers)
        ? parsed.classMembers
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classMembers ?? []),
    });
  } catch {
    const fallback = structuredClone(INITIAL_DEMO_SNAPSHOT);
    const hydrated = hydrateDemoVocabAndLibrary(fallback.vocabCards, fallback.vocabLibrary);
    fallback.vocabCards = hydrated.vocabCards;
    fallback.vocabLibrary = hydrated.vocabLibrary;
    return fallback;
  }
}

export function saveDemoSnapshot(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage limits
  }
}

export function resetDemoSnapshot(): WorkspaceSnapshot {
  const fresh = structuredClone(INITIAL_DEMO_SNAPSHOT);
  const hydrated = hydrateDemoVocabAndLibrary(fresh.vocabCards, fresh.vocabLibrary);
  fresh.vocabCards = hydrated.vocabCards;
  fresh.vocabLibrary = hydrated.vocabLibrary;
  fresh.errorBank = hydrateDemoErrorBank(fresh.errorBank);
  saveDemoSnapshot(fresh);
  return fresh;
}

export function getDemoTeacherSession(): TeacherProfile | null {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TeacherProfile;
  } catch {
    return null;
  }
}

export function loginDemoTeacher(email: string, password: string): TeacherProfile {
  const e = email.trim().toLowerCase();
  if (
    e === DEMO_TEACHER_ACCOUNT.email.toLowerCase() &&
    password === DEMO_TEACHER_ACCOUNT.password
  ) {
    const profile: TeacherProfile = {
      id: DEMO_TEACHER_ACCOUNT.id,
      email: DEMO_TEACHER_ACCOUNT.email,
      name: DEMO_TEACHER_ACCOUNT.name,
      mode: 'demo',
    };
    localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify(profile));
    return profile;
  }
  throw new Error(
    `Tài khoản Demo mặc định: ${DEMO_TEACHER_ACCOUNT.email} / ${DEMO_TEACHER_ACCOUNT.password}`
  );
}

export function logoutDemoTeacher(): void {
  try {
    localStorage.removeItem(DEMO_AUTH_KEY);
  } catch {
    // ignore
  }
}

export function demoGetAssignmentPublicInfo(code: string): StudentPublicExamInfo | null {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) return null;
  const student = assign.student_id
    ? snap.students.find((s) => s.id === assign.student_id)
    : null;
  const qCount = snap.questions.filter((q) => q.assignment_id === assign.id).length;

  return {
    id: assign.id,
    code: assign.code,
    title: assign.title,
    type: assign.type,
    status: assign.status ?? 'published',
    time_limit_minutes: assign.time_limit_minutes,
    show_result_immediately: assign.show_result_immediately,
    student_name: student?.name ?? null,
    question_count: qCount,
  };
}

export function demoStartStudentExam(
  code: string,
  pin: string
): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  if ((assign.status ?? 'published') !== 'published') {
    throw new Error('ASSIGNMENT_NOT_PUBLISHED');
  }

  const cleanPin = pin.trim();
  const student = assign.student_id
    ? snap.students.find(
        (s) => s.id === assign.student_id && s.pin_code === cleanPin
      )
    : snap.students.find((s) => s.pin_code === cleanPin);

  if (!student) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index)
    .map(({ correct_option: _c, explanation: _e, evidence_sentence: _ev, ...rest }) => rest);

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'published',
      folder_id: assign.folder_id ?? null,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
      listening_mask_mode: assign.listening_mask_mode ?? 'exam_standard',
      allow_student_toggle_mask: assign.allow_student_toggle_mask ?? true,
    },
    student: { id: student.id, name: student.name },
    questions,
  };
}

export function demoStartTeacherPreview(code: string): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!assign) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  const questions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'draft',
      folder_id: assign.folder_id ?? null,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
      listening_mask_mode: assign.listening_mask_mode ?? 'exam_standard',
      allow_student_toggle_mask: assign.allow_student_toggle_mask ?? true,
    },
    student: { id: 'preview-teacher', name: 'Giáo viên (Kiểm tra thử)' },
    questions,
  };
}

export function demoResetAssignmentData(assignmentId: string): {
  deleted_submissions: number;
  deleted_error_bank: number;
} {
  const snap = loadDemoSnapshot();
  const qIds = new Set(
    snap.questions.filter((q) => q.assignment_id === assignmentId).map((q) => q.id)
  );
  const subIds = new Set(
    snap.submissions.filter((s) => s.assignment_id === assignmentId).map((s) => s.id)
  );

  const prevErrorCount = snap.errorBank.length;
  snap.errorBank = snap.errorBank.filter((eb) => !eb.question_id || !qIds.has(eb.question_id));
  const deletedErrors = prevErrorCount - snap.errorBank.length;

  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => !subIds.has(sa.submission_id)
  );
  const prevSubCount = snap.submissions.length;
  snap.submissions = snap.submissions.filter((s) => s.assignment_id !== assignmentId);
  const deletedSubs = prevSubCount - snap.submissions.length;

  saveDemoSnapshot(snap);
  return {
    deleted_submissions: deletedSubs,
    deleted_error_bank: deletedErrors,
  };
}

export function demoDeleteSingleSubmission(submissionId: string): void {
  const snap = loadDemoSnapshot();
  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => sa.submission_id !== submissionId
  );
  snap.submissions = snap.submissions.filter((s) => s.id !== submissionId);
  saveDemoSnapshot(snap);
}

export function demoSubmitStudentExam(params: {
  code: string;
  pin: string;
  startedAt: string;
  totalSeconds: number;
  tabSwitchCount: number;
  timeLogByPart: TimeLogByPartSeconds;
  answers: StudentAnswerSubmitItem[];
  autoAnalysis?: AutoTagAnalysisSubmitItem[];
  tagAttempts?: TagAttemptSubmitItem[];
  nowIsoOverride?: string;
}): StudentSubmissionResult {
  const snap = loadDemoSnapshot();
  const assign = snap.assignments.find(
    (a) => a.code.toLowerCase() === params.code.trim().toLowerCase()
  );
  if (!assign) throw new Error('Không tìm thấy bài tập.');

  const cleanPin = params.pin.trim();
  const student = assign.student_id
    ? snap.students.find(
        (s) => s.id === assign.student_id && s.pin_code === cleanPin
      )
    : snap.students.find((s) => s.pin_code === cleanPin);
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const assignQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  const ansMap = new Map(params.answers.map((a) => [a.question_id, a]));
  const anaMap = new Map((params.autoAnalysis ?? []).map((a) => [a.question_id, a]));
  const tagAttMap = new Map((params.tagAttempts ?? []).map((t) => [t.question_id, t]));
  const knownVocabWords = (snap.vocabLibrary ?? []).map((l) => l.word);
  const subId = makeId('sub');
  const nowIso = params.nowIsoOverride || new Date().toISOString();
  const lock24hIso = new Date(new Date(nowIso).getTime() + SPACING_LOCK_MS).toISOString();
  const attemptDateKey = getAttemptDateKey(nowIso);

  const studentSubIds = new Set(
    snap.submissions.filter((s) => s.student_id === student.id).map((s) => s.id)
  );
  const previouslyAnsweredQIds = new Set(
    snap.submissionAnswers
      .filter((sa) => studentSubIds.has(sa.submission_id))
      .map((sa) => sa.question_id)
  );
  const isGuidedReadingRedoGlobal = (assign.code ?? '').toUpperCase().startsWith('REDO-R-');
  const isRemediationRedoGlobal =
    assign.type === 'weakness_drill' || isGuidedReadingRedoGlobal;

  const autoTargetTagsByQ = new Map<string, ErrorTagId[]>();
  const interleaveInputs: Array<{
    question_id: string;
    part?: number;
    target_tags?: ErrorTagId[];
  }> = [];
  for (const q of assignQuestions) {
    const groupMates = assignQuestions.filter(
      (m) =>
        (Boolean(q.group_id) && m.group_id === q.group_id) ||
        (Boolean(q.audio_url) && m.audio_url === q.audio_url)
    );
    const tTags = classifyQuestionTargetTags(q, groupMates);
    autoTargetTagsByQ.set(q.id, tTags);
    interleaveInputs.push({ question_id: q.id, part: q.part, target_tags: tTags });
  }
  const interleavedMap = computeInterleavedMap(interleaveInputs);
  const newTagAttemptRows: StudentTagAttemptRecord[] = [];

  let scoreCorrect = 0;
  const newSubAnswers: SubmissionAnswerRecord[] = [];
  const reviewItems: StudentSubmissionResult['review_items'] = [];

  for (const q of assignQuestions) {
    const input = ansMap.get(q.id);
    const selected = input?.selected_option ?? null;
    const initial = input?.initial_option ?? selected;
    const isCorrect = Boolean(selected) && selected === q.correct_option;
    const isLucky = Boolean(input?.is_lucky_guess);
    const timeSpent = Math.max(0, input?.time_spent_seconds ?? 0);
    const changes = Math.max(0, input?.answer_change_count ?? 0);
    const replays = Math.max(0, input?.audio_replay_count ?? 0);

    if (isCorrect) scoreCorrect += 1;

    newSubAnswers.push({
      id: makeId('sa'),
      submission_id: subId,
      question_id: q.id,
      selected_option: selected,
      initial_option: initial,
      is_correct: isCorrect,
      is_lucky_guess: isLucky,
      time_spent_seconds: timeSpent,
      answer_change_count: changes,
      audio_replay_count: replays,
    });

    // Auto-sync error_bank strictly keyed by (student_id, question_id), with Reading Redo fallback matching source/stem
    const isGuidedReadingRedo = (assign.code ?? '').toUpperCase().startsWith('REDO-R-');
    const isRemediationRedo = assign.type === 'weakness_drill' || isGuidedReadingRedo;
    let existingErrIdx = snap.errorBank.findIndex(
      (eb) => eb.student_id === student.id && eb.question_id === q.id
    );
    if (existingErrIdx === -1 && isRemediationRedo) {
      const normText = (q.question_text ?? '').trim().toLowerCase().slice(0, 80);
      existingErrIdx = snap.errorBank.findIndex(
        (eb) =>
          eb.student_id === student.id &&
          eb.status !== 'mastered' &&
          ((Boolean(q.source_label) &&
            eb.source_label === q.source_label &&
            eb.part === q.part) ||
            (normText.length >= 12 &&
              (eb.question_text ?? '').trim().toLowerCase().slice(0, 80) === normText))
      );
    }

    if (!isCorrect || !selected || isLucky) {
      const providedAna = anaMap.get(q.id);
      const groupMates = assignQuestions.filter(
        (m) =>
          (Boolean(q.group_id) && m.group_id === q.group_id) ||
          (Boolean(q.audio_url) && m.audio_url === q.audio_url)
      );
      const orderInGroup = groupMates.findIndex((m) => m.id === q.id);
      const tagged = providedAna
        ? providedAna
        : autoTagErrorQuestion({
            part: q.part,
            group_id: q.group_id ?? null,
            audio_script: q.audio_script ?? null,
            audio_url: q.audio_url ?? null,
            question_text: q.question_text,
            passage_text: q.passage_text,
            options: q.options,
            correct_option: q.correct_option,
            explanation: q.explanation,
            evidence_sentence: q.evidence_sentence,
            source_label: q.source_label,
            order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
            groupQuestions: groupMates,
            selected_option: selected,
            initial_option: initial,
            is_correct: isCorrect,
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            answer_change_count: changes,
            audio_replay_count: replays,
            knownVocabWords,
          });

      if (existingErrIdx === -1) {
        const newErr: ErrorBankRecord = {
          id: makeId('eb'),
          student_id: student.id,
          question_id: q.id,
          source_label: q.source_label,
          part: q.part,
          question_text: q.question_text,
          passage_text: q.passage_text ?? null,
          audio_script: q.audio_script ?? null,
          audio_url: q.audio_url ?? null,
          group_id: q.group_id ?? null,
          options: q.options,
          correct_option: q.correct_option,
          selected_option: selected,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          error_tags: tagged.error_tags,
          primary_tag: tagged.primary_tag,
          auto_tags: tagged.error_tags,
          tag_source: 'auto',
          tag_verified: false,
          auto_confidence: tagged.auto_confidence,
          auto_tag_reason: tagged.auto_tag_reason,
          diagnostic_evidence: tagged.diagnostic_evidence ?? null,
          sub_skill: tagged.sub_skill,
          last_selected_option: selected,
          last_time_spent_seconds: timeSpent,
          last_is_lucky_guess: isLucky,
          wrong_count: 1,
          self_practice_correct_count: 0,
          verified_at: null,
          updated_at: nowIso,
          teacher_note:
            isLucky && isCorrect
              ? 'Học sinh tự tích Khoanh đại — đã tự động gắn nhãn.'
              : '',
          status: 'new',
          consecutive_correct_count: 0,
          unlock_review_at: lock24hIso,
          resolved_at: null,
          review_pass_count: 0,
          last_review_verified_reason: false,
          visual_chunks: [],
          created_at: nowIso,
        };
        snap.errorBank.unshift(newErr);
      } else {
        const cur = snap.errorBank[existingErrIdx];
        if (cur.tag_verified) {
          // Bảo toàn tuyệt đối nhãn GV đã duyệt; chỉ hợp nhất thêm nhãn hành vi mới phát sinh
          const mergedTags = [...cur.error_tags];
          for (const t of tagged.error_tags) {
            if (t.startsWith('beh_') && !mergedTags.includes(t)) {
              mergedTags.push(t);
            }
          }
          snap.errorBank[existingErrIdx] = {
            ...cur,
            audio_script: q.audio_script ?? cur.audio_script ?? null,
            selected_option: selected,
            last_selected_option: selected,
            last_time_spent_seconds: timeSpent,
            last_is_lucky_guess: isLucky,
            wrong_count: (cur.wrong_count ?? 1) + 1,
            consecutive_correct_count: 0,
            mastered_at: null,
            unlock_review_at: lock24hIso,
            status: cur.status === 'mastered' ? 'relapsed' : cur.status,
            error_tags: mergedTags,
            auto_tags: tagged.error_tags,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? cur.diagnostic_evidence ?? null,
            updated_at: nowIso,
          };
        } else {
          snap.errorBank[existingErrIdx] = {
            ...cur,
            audio_script: q.audio_script ?? cur.audio_script ?? null,
            selected_option: selected,
            last_selected_option: selected,
            last_time_spent_seconds: timeSpent,
            last_is_lucky_guess: isLucky,
            wrong_count: (cur.wrong_count ?? 1) + 1,
            consecutive_correct_count: 0,
            mastered_at: null,
            unlock_review_at: lock24hIso,
            status: cur.status === 'mastered' ? 'relapsed' : cur.status,
            error_tags: tagged.error_tags,
            auto_tags: tagged.error_tags,
            primary_tag: tagged.primary_tag,
            auto_confidence: tagged.auto_confidence,
            auto_tag_reason: tagged.auto_tag_reason,
            diagnostic_evidence: tagged.diagnostic_evidence ?? null,
            sub_skill: tagged.sub_skill,
            updated_at: nowIso,
          };
        }
      }
    } else if (existingErrIdx !== -1) {
      const cur = snap.errorBank[existingErrIdx];
      if (cur.status === 'new' || cur.status === 'reviewing' || cur.status === 'relapsed') {
        const threshold = getErrorMasteryThreshold();
        const nextCount = (cur.consecutive_correct_count ?? 0) + 1;
        // Làm đúng lại câu cũ trong Error Bank chỉ nâng tối đa lên `resolved` (Tầng 1) —
        // tuyệt đối không tự phong `mastered` từ câu cũ.
        const nextStatus: ErrorBankRecord['status'] =
          isGuidedReadingRedo || nextCount >= 1 ? 'resolved' : 'reviewing';
        snap.errorBank[existingErrIdx] = {
          ...cur,
          last_selected_option: selected,
          last_time_spent_seconds: timeSpent,
          last_is_lucky_guess: false,
          consecutive_correct_count: nextCount,
          mastery_threshold: threshold,
          resolved_at: nextStatus === 'resolved' ? nowIso : cur.resolved_at ?? null,
          review_pass_count: (cur.review_pass_count ?? 0) + 1,
          last_review_verified_reason: true,
          status: nextStatus,
          updated_at: nowIso,
        };
      }
    }

    // Ghi nhận lượt đánh giá theo kỹ năng (cả ĐÚNG & SAI) phục vụ Transfer-Verified Mastery
    const providedTagAtt = tagAttMap.get(q.id);
    const resolvedTags =
      providedTagAtt && providedTagAtt.tag_ids.length > 0
        ? providedTagAtt.tag_ids
        : (autoTargetTagsByQ.get(q.id) ?? []);
    const isUnseen =
      providedTagAtt?.is_unseen ??
      (!isRemediationRedoGlobal && !previouslyAnsweredQIds.has(q.id) && existingErrIdx === -1);
    const isInterleaved =
      providedTagAtt?.is_interleaved ?? (interleavedMap.get(q.id) ?? false);
    const cbtRes =
      providedTagAtt !== undefined
        ? { passed: providedTagAtt.cbt_passed }
        : evaluateCbtThreshold({
            part: q.part,
            is_correct: isCorrect,
            is_lucky_guess: isLucky,
            time_spent_seconds: timeSpent,
            audio_replay_count: replays,
          });
    for (const tagId of resolvedTags) {
      newTagAttemptRows.push({
        id: makeId('ta'),
        student_id: student.id,
        tag_id: tagId,
        question_id: q.id,
        assignment_id: assign.id,
        submission_id: subId,
        is_correct: isCorrect,
        is_lucky_guess: isLucky,
        time_spent_seconds: timeSpent,
        audio_replay_count: replays,
        is_unseen: isUnseen,
        is_interleaved: isInterleaved,
        cbt_passed: cbtRes.passed,
        attempt_date: attemptDateKey,
        created_at: nowIso,
      });
    }

    if (assign.show_result_immediately) {
      const latestErr = snap.errorBank.find(
        (eb) => eb.student_id === student.id && eb.question_id === q.id
      );
      reviewItems.push({
        question_id: q.id,
        order_index: q.order_index,
        part: q.part,
        group_id: q.group_id ?? null,
        source_label: q.source_label,
        audio_url: q.audio_url ?? null,
        audio_script: q.audio_script ?? null,
        passage_text: q.passage_text ?? null,
        question_text: q.question_text,
        options: q.options,
        selected_option: selected,
        correct_option: q.correct_option,
        is_correct: isCorrect,
        is_lucky_guess: isLucky,
        explanation: q.explanation,
        evidence_sentence: q.evidence_sentence ?? null,
        primary_tag: !isCorrect || !selected || isLucky ? (latestErr?.primary_tag ?? null) : null,
        auto_tag_reason: !isCorrect || !selected || isLucky ? (latestErr?.auto_tag_reason ?? null) : null,
        diagnostic_evidence: !isCorrect || !selected || isLucky ? (latestErr?.diagnostic_evidence ?? null) : null,
      });
    }
  }

  const newSubmission: SubmissionRecord = {
    id: subId,
    assignment_id: assign.id,
    student_id: student.id,
    started_at: params.startedAt || nowIso,
    submitted_at: nowIso,
    total_seconds: Math.max(0, params.totalSeconds),
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    tab_switch_count: Math.max(0, params.tabSwitchCount),
    time_log_by_part: params.timeLogByPart,
    status: 'submitted',
  };

  snap.submissions.unshift(newSubmission);
  snap.submissionAnswers.push(...newSubAnswers);
  snap.studentTagAttempts = [...(snap.studentTagAttempts ?? []), ...newTagAttemptRows];

  const recomputed = recomputeAllStudentTagMastery(
    student.id,
    snap.studentTagAttempts,
    snap.errorBank,
    snap.studentTagMastery ?? [],
    nowIso
  );
  snap.errorBank = recomputed.updatedErrorBank;
  snap.studentTagMastery = [
    ...(snap.studentTagMastery ?? []).filter((m) => m.student_id !== student.id),
    ...recomputed.tagMasteries,
  ];
  saveDemoSnapshot(snap);

  return {
    submission_id: subId,
    assignment_title: assign.title,
    student_name: student.name,
    score_correct: scoreCorrect,
    score_total: assignQuestions.length,
    total_seconds: params.totalSeconds,
    show_result_immediately: assign.show_result_immediately,
    review_items: reviewItems,
  };
}

export function exportDemoSnapshotJson(): string {
  return JSON.stringify(loadDemoSnapshot(), null, 2);
}

export function importDemoSnapshotJson(raw: string): WorkspaceSnapshot {
  const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
  if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
    throw new Error('File JSON không đúng cấu trúc dữ liệu của TOEIC 1-1 Coach.');
  }
  const normalized: WorkspaceSnapshot = {
    students: parsed.students,
    checkpoints: Array.isArray(parsed.checkpoints) ? parsed.checkpoints : [],
    folders: Array.isArray(parsed.folders) ? parsed.folders : [],
    assignments: parsed.assignments,
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
    submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    submissionAnswers: Array.isArray(parsed.submissionAnswers) ? parsed.submissionAnswers : [],
    errorBank: Array.isArray(parsed.errorBank) ? parsed.errorBank : [],
    vocabCards: Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
    vocabGameSessions: Array.isArray(parsed.vocabGameSessions) ? parsed.vocabGameSessions : [],
    readingBooks: Array.isArray(parsed.readingBooks) ? parsed.readingBooks : [],
    readingSections: Array.isArray(parsed.readingSections) ? parsed.readingSections : [],
    readingActivities: Array.isArray(parsed.readingActivities) ? parsed.readingActivities : [],
    readingSubmissions: Array.isArray(parsed.readingSubmissions) ? parsed.readingSubmissions : [],
    classes: Array.isArray(parsed.classes) ? parsed.classes : [],
    classMembers: Array.isArray(parsed.classMembers) ? parsed.classMembers : [],
  };
  saveDemoSnapshot(normalized);
  return normalized;
}

function buildDemoStudentHubPayload(
  snap: WorkspaceSnapshot,
  studentId: string
): StudentHubPayload {
  const student = snap.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }

  const studentClassIds = new Set(
    (snap.classMembers ?? [])
      .filter((cm) => cm.student_id === student.id)
      .map((cm) => cm.class_id)
  );
  const classes = (snap.classes ?? [])
    .filter((c) => !c.is_archived && studentClassIds.has(c.id))
    .map((c) => ({
      id: c.id,
      name: c.name,
      primary_track: c.primary_track,
      color: c.color,
    }));

  const submittedAssignIds = new Set(
    snap.submissions
      .filter((s) => s.student_id === student.id)
      .map((s) => s.assignment_id)
  );

  const publishedAssignments: StudentHubAssignmentItem[] = snap.assignments
    .filter((a) => {
      if ((a.status ?? 'published') !== 'published') return false;
      const isDirectStudent = a.student_id === student.id;
      const isInStudentList = (a.assigned_student_ids ?? []).includes(student.id);
      const isInStudentClass = (a.target_class_ids ?? []).some((cid) =>
        studentClassIds.has(cid)
      );
      const hasSubmitted = submittedAssignIds.has(a.id);
      return isDirectStudent || isInStudentList || isInStudentClass || hasSubmitted;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const qCount = snap.questions.filter((q) => q.assignment_id === a.id).length;
      const latestSub =
        snap.submissions
          .filter((s) => s.assignment_id === a.id && s.student_id === student.id)
          .sort((x, y) => y.submitted_at.localeCompare(x.submitted_at))[0] ?? null;

      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        status: a.status ?? 'published',
        track: a.track ?? 'toeic',
        due_at: a.due_at ?? null,
        time_limit_minutes: a.time_limit_minutes,
        show_result_immediately: a.show_result_immediately,
        question_count: qCount,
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

  const vocabCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved')
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  const pendingVocabCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && c.status === 'pending')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  const recentSessions = (snap.vocabGameSessions ?? [])
    .filter((g) => g.student_id === student.id)
    .sort((a, b) => b.played_at.localeCompare(a.played_at))
    .slice(0, 10);

  return {
    student: {
      id: student.id,
      name: student.name,
      current_listening: student.current_listening,
      current_reading: student.current_reading,
      target_score: student.target_score,
      active_tracks: student.active_tracks,
      track_targets: student.track_targets,
      baseline_scores: student.baseline_scores,
      current_scores: student.current_scores,
      is_demo_account: student.is_demo_account,
    },
    classes,
    assignments: publishedAssignments,
    vocab_cards: vocabCards,
    pending_vocab_cards: pendingVocabCards,
    recent_game_sessions: recentSessions,
  };
}

export function demoLoginStudentHub(pin: string): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) {
    throw new Error('Vui lòng nhập mã PIN học sinh.');
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN không chính xác. (Gợi ý Demo: 4601)');
  }
  return buildDemoStudentHubPayload(snap, student.id);
}

export function demoGetTeacherStudentHubPreview(studentId?: string | null): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const target = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students[0];
  if (!target) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }
  return buildDemoStudentHubPayload(snap, target.id);
}

export function demoSaveVocabGameSession(params: {
  pin: string;
  gameType: VocabGameType;
  score: number;
  durationSeconds: number;
  accuracy: number | null;
  missedWords: string[];
}): VocabGameSessionRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }
  const record: VocabGameSessionRecord = {
    id: makeId('vgs'),
    student_id: student.id,
    game_type: params.gameType,
    score: Math.max(0, Math.round(params.score)),
    duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
    accuracy:
      params.accuracy === null || Number.isNaN(params.accuracy)
        ? null
        : Number(params.accuracy.toFixed(2)),
    missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    played_at: new Date().toISOString(),
  };
  snap.vocabGameSessions = [record, ...(snap.vocabGameSessions ?? [])];
  saveDemoSnapshot(snap);
  return record;
}

export function demoGetStudentVocabDeck(
  pin: string,
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId && s.pin_code === cleanPin)
    : snap.students.find((s) => s.pin_code === cleanPin);

  if (!student) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const cards = snap.vocabCards
    .filter((c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved')
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));

  const pendingCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && c.status === 'pending')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return {
    student: { id: student.id, name: student.name },
    cards,
    pending_cards: pendingCards,
  };
}

export function demoGetTeacherVocabPreview(
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students[0];
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh.');
  }
  const cards = snap.vocabCards
    .filter((c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved')
    .sort((a, b) => a.next_review_at.localeCompare(b.next_review_at));
  const pendingCards = snap.vocabCards
    .filter((c) => c.student_id === student.id && c.status === 'pending')
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return {
    student: { id: student.id, name: student.name },
    cards,
    pending_cards: pendingCards,
  };
}

export function demoGradeVocabCardAsTeacher(
  cardId: string,
  masteryLevel: number,
  nextReviewAt: string
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const updated: VocabCardRecord = {
    ...card,
    mastery_level: Math.max(0, Math.min(5, masteryLevel)),
    next_review_at: nextReviewAt,
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoGradeStudentVocabCard(
  cardId: string,
  pin: string,
  masteryLevel: number,
  nextReviewAt: string
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const student = snap.students.find(
    (s) => s.id === card.student_id && s.pin_code === cleanPin
  );
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const updated: VocabCardRecord = {
    ...card,
    mastery_level: Math.max(0, Math.min(5, masteryLevel)),
    next_review_at: nextReviewAt,
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

// ============================================================================
// EXTENSIVE READING — DEMO SANDBOX STORE
// ============================================================================

function isBookAssignedToStudent(
  book: ReadingBookRecord,
  studentId: string,
  submittedBookIds?: ReadonlySet<string>
): boolean {
  const assigned = book.assigned_student_ids ?? [];
  return assigned.includes(studentId) || Boolean(submittedBookIds?.has(book.id));
}

export function demoGetStudentReadingBooks(
  pin: string,
  previewStudentId?: string | null
): StudentReadingBookSummary[] {
  const snap = loadDemoSnapshot();
  const student = previewStudentId
    ? snap.students.find((s) => s.id === previewStudentId) ?? snap.students[0]
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase());

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const allSubs = (snap.readingSubmissions ?? []).filter((sub) => sub.student_id === student.id);
  const submittedBookIds = new Set(allSubs.map((sub) => sub.book_id));
  const books = (snap.readingBooks ?? []).filter(
    (b) => b.status === 'published' && isBookAssignedToStudent(b, student.id, submittedBookIds)
  );
  const allSections = snap.readingSections ?? [];

  return books.map((book) => {
    const bSections = allSections
      .filter((s) => s.book_id === book.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const bSubs = allSubs.filter((sub) => sub.book_id === book.id);
    const completedSet = new Set(
      bSubs
        .filter((sub) => isReadingSubmissionCompleted(sub))
        .map((sub) => sub.section_id)
    );
    const nextIdxRaw = bSections.findIndex((s) => !completedSet.has(s.id));
    const nextSec = nextIdxRaw >= 0 ? bSections[nextIdxRaw] : null;
    const sectionTitlesById: Record<string, string> = {};
    bSections.forEach((s) => {
      sectionTitlesById[s.id] = s.title;
    });
    const teacherNotesBySubId: NonNullable<
      StudentReadingBookSummary['teacher_notes_by_submission_id']
    > = {};
    bSubs.forEach((sub) => {
      teacherNotesBySubId[sub.id] = {
        section_id: sub.section_id,
        section_title: sectionTitlesById[sub.section_id] ?? '',
        teacher_feedback: sub.teacher_feedback ?? null,
        teacher_item_notes: (sub.teacher_item_notes ?? null) as Record<string, unknown> | null,
      };
    });
    const redoSubs = bSubs.filter((sub) => isSubmissionRedoPendingForStudent(sub));
    const redoTitles = redoSubs
      .map((rs) => bSections.find((s) => s.id === rs.section_id)?.title)
      .filter((t): t is string => Boolean(t));
    const latestRedoNote =
      redoSubs.find((rs) => rs.teacher_feedback?.trim())?.teacher_feedback ?? null;
    const latestAnyNote =
      latestRedoNote ||
      bSubs
        .slice()
        .sort((a, b) =>
          (b.reviewed_at || b.updated_at).localeCompare(a.reviewed_at || a.updated_at)
        )
        .map((sub) =>
          extractReadingFeedbackPreview(
            sub.teacher_feedback,
            sub.teacher_item_notes as Record<string, unknown> | undefined
          )
        )
        .find(Boolean) ||
      null;
    const completedCount = bSections.filter((s) => completedSet.has(s.id)).length;
    return {
      book,
      total_sections: bSections.length,
      completed_sections: completedCount,
      reviewed_sections: bSubs.filter((sub) => sub.status === 'reviewed').length,
      in_progress_sections: bSubs.filter(
        (sub) => sub.status === 'in_progress' && !completedSet.has(sub.section_id)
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

export function demoGetReadingBookDetail(
  pin: string,
  bookId: string,
  options?: { isTeacherPreview?: boolean; studentId?: string | null }
): StudentReadingBookDetailPayload {
  const snap = loadDemoSnapshot();
  const isPreview = Boolean(options?.isTeacherPreview);

  const student = isPreview
    ? snap.students.find((s) => s.id === options?.studentId) ?? snap.students[0]
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase());

  if (!student && !isPreview) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = (snap.readingBooks ?? []).find((b) => b.id === bookId);
  if (!book || (!isPreview && book.status !== 'published')) {
    throw new Error('Không tìm thấy cuốn sách hoặc sách chưa được mở.');
  }

  const sections = (snap.readingSections ?? [])
    .filter((s) => s.book_id === book.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const sectionIds = new Set(sections.map((s) => s.id));
  const submissions = isPreview
    ? []
    : (snap.readingSubmissions ?? []).filter(
        (sub) => sub.book_id === book.id && student && sub.student_id === student.id
      );

  const submittedSecIds = new Set(
    submissions
      .filter((sub) => sub.status === 'submitted' || sub.status === 'reviewed')
      .map((sub) => sub.section_id)
  );

  const rawActivities = (snap.readingActivities ?? [])
    .filter((a) => sectionIds.has(a.section_id))
    .sort((a, b) => a.sort_order - b.sort_order);

  const activities: ReadingActivityRecord[] = rawActivities.map((act) => {
    const hasKey =
      act.answer_key !== null &&
      act.answer_key !== undefined &&
      (Array.isArray(act.answer_key)
        ? act.answer_key.length > 0
        : Object.keys(act.answer_key).length > 0);
    const canRevealKey =
      isPreview ||
      ((book.show_answers_after_submit ?? true) && submittedSecIds.has(act.section_id));

    return {
      ...act,
      has_answer_key: hasKey,
      answer_key: canRevealKey ? act.answer_key : null,
    };
  });

  return {
    book,
    sections,
    activities,
    submissions,
  };
}

export function demoSaveStudentReadingSection(params: {
  pin: string;
  bookId: string;
  sectionId: string;
  answers: Record<string, ReadingStudentActivityAnswer>;
  status: 'in_progress' | 'submitted';
  timeSpentSeconds: number;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const section = (snap.readingSections ?? []).find(
    (s) => s.id === params.sectionId && s.book_id === params.bookId
  );
  if (!section) {
    throw new Error('Không tìm thấy mục đọc hiểu.');
  }
  if (!section.is_unlocked) {
    throw new Error('Mục này đang được giáo viên khóa tạm thời.');
  }

  const secActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id === params.sectionId
  );
  const evalRes = evaluateReadingSection(secActivities, params.answers);

  const existingList = snap.readingSubmissions ?? [];
  const existing = existingList.find(
    (sub) => sub.student_id === student.id && sub.section_id === params.sectionId
  );

  const nowIso = new Date().toISOString();
  const saved: ReadingSubmissionRecord = existing
    ? {
        ...existing,
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: params.status,
        time_spent_seconds: Math.max(existing.time_spent_seconds ?? 0, params.timeSpentSeconds),
        submitted_at:
          params.status === 'submitted' ? nowIso : existing.submitted_at,
        updated_at: nowIso,
      }
    : {
        id: makeId('rsub'),
        student_id: student.id,
        book_id: params.bookId,
        section_id: params.sectionId,
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: params.status,
        time_spent_seconds: Math.max(0, params.timeSpentSeconds),
        teacher_feedback: null,
        teacher_item_notes: {},
        submitted_at: params.status === 'submitted' ? nowIso : null,
        reviewed_at: null,
        updated_at: nowIso,
      };

  snap.readingSubmissions = existing
    ? existingList.map((s) => (s.id === existing.id ? saved : s))
    : [saved, ...existingList];

  saveDemoSnapshot(snap);
  return saved;
}

export function demoStudentRequestVocabCard(params: {
  pin: string;
  word: string;
  exampleSentence?: string;
  studentNote?: string;
  sourceLabel?: string;
}): StudentVocabRequestResult {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const cleanWord = params.word.trim();
  const normWord = normalizeWordKey(cleanWord);
  if (!normWord) {
    throw new Error('Vui lòng chọn từ hoặc cụm từ hợp lệ.');
  }

  const existing = snap.vocabCards.find(
    (c) => c.student_id === student.id && normalizeWordKey(c.word) === normWord
  );

  if (existing && (existing.status ?? 'approved') === 'approved') {
    return {
      outcome: 'already_approved',
      message: 'Từ này đã có trong bộ từ vựng của em',
      matched_library: Boolean(existing.library_id),
      card: existing,
    };
  }

  if (existing && existing.status === 'pending') {
    const updated: VocabCardRecord = {
      ...existing,
      example_sentence: params.exampleSentence?.trim() || existing.example_sentence,
      student_note: params.studentNote?.trim() || existing.student_note || null,
    };
    snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? updated : c));
    saveDemoSnapshot(snap);
    return {
      outcome: 'already_pending',
      message: 'Từ này em đã gửi đề xuất, đang chờ giáo viên duyệt',
      matched_library: Boolean(updated.library_id),
      card: updated,
    };
  }

  const libMatch = (snap.vocabLibrary ?? []).find(
    (l) => normalizeWordKey(l.word) === normWord
  );

  if (existing && existing.status === 'rejected') {
    const reopened: VocabCardRecord = {
      ...existing,
      word: libMatch?.word ?? cleanWord,
      library_id: libMatch?.id ?? null,
      part_of_speech: libMatch?.part_of_speech ?? existing.part_of_speech ?? '',
      toeic_meaning: libMatch?.toeic_meaning ?? existing.toeic_meaning ?? '',
      common_trap_meaning:
        libMatch?.common_trap_meaning ?? existing.common_trap_meaning ?? '',
      example_sentence:
        params.exampleSentence?.trim() ||
        libMatch?.example_sentence ||
        existing.example_sentence ||
        '',
      media_url: libMatch?.media_url ?? existing.media_url ?? null,
      media_type: libMatch?.media_type ?? existing.media_type ?? null,
      source_label: params.sourceLabel?.trim() || 'Học sinh đề xuất',
      status: 'pending',
      requested_by: 'student',
      student_note: params.studentNote?.trim() || null,
      created_at: new Date().toISOString(),
    };
    snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? reopened : c));
    saveDemoSnapshot(snap);
    return {
      outcome: 'created_pending',
      message: `Đã gửi đề xuất từ '${reopened.word}' — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.`,
      matched_library: Boolean(libMatch),
      card: reopened,
    };
  }

  const created: VocabCardRecord = {
    id: makeId('vc'),
    student_id: student.id,
    library_id: libMatch?.id ?? null,
    word: libMatch?.word ?? cleanWord,
    part_of_speech: libMatch?.part_of_speech || undefined,
    common_trap_meaning: libMatch?.common_trap_meaning ?? '',
    toeic_meaning: libMatch?.toeic_meaning ?? '',
    example_sentence:
      params.exampleSentence?.trim() || libMatch?.example_sentence || '',
    media_url: libMatch?.media_url ?? null,
    media_type: libMatch?.media_type ?? null,
    source_label: params.sourceLabel?.trim() || 'Học sinh đề xuất',
    cohort: 'recent',
    next_review_at: getTodayDateString(),
    mastery_level: 0,
    status: 'pending',
    requested_by: 'student',
    student_note: params.studentNote?.trim() || null,
    created_at: new Date().toISOString(),
  };
  snap.vocabCards = [created, ...snap.vocabCards];
  saveDemoSnapshot(snap);
  return {
    outcome: 'created_pending',
    message: `Đã gửi đề xuất từ '${created.word}' — Từ sẽ xuất hiện trong bộ học sau khi giáo viên duyệt.`,
    matched_library: Boolean(libMatch),
    card: created,
  };
}

export function demoStudentAddSharedVocabWord(params: {
  pin: string;
  studentId?: string | null;
  word: string;
  partOfSpeech?: string;
  toeicMeaning: string;
  commonTrapMeaning?: string;
  exampleSentence?: string;
  mediaUrl?: string | null;
  mediaType?: VocabCardRecord['media_type'];
  sourceLabel?: string;
}): StudentVocabRequestResult {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  const student =
    (params.studentId
      ? snap.students.find((s) => s.id === params.studentId)
      : undefined) ??
    snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Không tìm thấy hồ sơ học sinh cho phiên đăng nhập hiện tại.');
  }

  const cleanWord = params.word.trim();
  const cleanMeaning = params.toeicMeaning.trim();
  const normWord = normalizeWordKey(cleanWord);
  if (!normWord || !cleanMeaning) {
    throw new Error('Vui lòng nhập đầy đủ Từ tiếng Anh và Nghĩa tiếng Việt.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = getTodayDateString();
  const sourceTag = params.sourceLabel?.trim() || `HS ${student.name} đóng góp`;

  const libMatch = (snap.vocabLibrary ?? []).find(
    (l) => normalizeWordKey(l.word) === normWord
  );
  const existingStudentCard = snap.vocabCards.find(
    (c) => c.student_id === student.id && normalizeWordKey(c.word) === normWord
  );

  // Kiểm tra trùng lặp: Nếu đã có trong Kho chung hoặc thẻ của học sinh -> Không tạo bản ghi trùng, đưa thẳng vào lượt ôn hôm nay!
  if (libMatch || (existingStudentCard && (existingStudentCard.status ?? 'approved') === 'approved')) {
    const resolvedLib =
      libMatch ??
      upsertDemoLibraryEntryInSnap(snap, {
        word: existingStudentCard!.word,
        part_of_speech: existingStudentCard!.part_of_speech,
        toeic_meaning: existingStudentCard!.toeic_meaning,
        common_trap_meaning: existingStudentCard!.common_trap_meaning,
        example_sentence: existingStudentCard!.example_sentence,
        media_url: existingStudentCard!.media_url ?? null,
        media_type: existingStudentCard!.media_type ?? null,
        source_tag: sourceTag,
      });

    let activatedCard: VocabCardRecord;
    if (existingStudentCard) {
      activatedCard = {
        ...existingStudentCard,
        library_id: resolvedLib?.id ?? existingStudentCard.library_id ?? null,
        status: 'approved',
        is_shared: true,
        toeic_meaning: existingStudentCard.toeic_meaning || resolvedLib?.toeic_meaning || cleanMeaning,
        example_sentence:
          existingStudentCard.example_sentence ||
          params.exampleSentence?.trim() ||
          resolvedLib?.example_sentence ||
          '',
        media_url: existingStudentCard.media_url ?? params.mediaUrl ?? resolvedLib?.media_url ?? null,
        media_type:
          existingStudentCard.media_type ?? params.mediaType ?? resolvedLib?.media_type ?? null,
        next_review_at: todayStr,
      };
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === existingStudentCard.id ? activatedCard : c
      );
    } else {
      activatedCard = {
        id: makeId('vc'),
        student_id: student.id,
        library_id: resolvedLib?.id ?? null,
        word: resolvedLib?.word ?? cleanWord,
        part_of_speech: resolvedLib?.part_of_speech || params.partOfSpeech?.trim() || undefined,
        common_trap_meaning: resolvedLib?.common_trap_meaning ?? params.commonTrapMeaning?.trim() ?? '',
        toeic_meaning: resolvedLib?.toeic_meaning ?? cleanMeaning,
        example_sentence: resolvedLib?.example_sentence ?? params.exampleSentence?.trim() ?? '',
        media_url: resolvedLib?.media_url ?? params.mediaUrl ?? null,
        media_type: resolvedLib?.media_type ?? params.mediaType ?? null,
        source_label: sourceTag,
        cohort: 'recent',
        status: 'approved',
        requested_by: 'student',
        is_shared: true,
        created_by_student_id: resolvedLib?.created_by_student_id ?? student.id,
        contributor_name: resolvedLib?.contributor_name ?? student.name,
        next_review_at: todayStr,
        mastery_level: 1,
        created_at: nowIso,
      };
      snap.vocabCards = [activatedCard, ...snap.vocabCards];
    }

    saveDemoSnapshot(snap);
    return {
      outcome: 'already_shared',
      matched_library: true,
      message: `Từ '${activatedCard.word}' đã có sẵn trong Danh sách chung — Đã đưa ngay vào lượt ôn hôm nay của em!`,
      card: activatedCard,
    };
  }

  // Từ hoàn toàn mới: Ghi trực tiếp vào Danh sách chung + thẻ SRS của HS (kích hoạt ngay, KHÔNG qua chờ duyệt)
  const newLibItem: VocabLibraryRecord = {
    id: makeId('vlib'),
    word: cleanWord,
    word_normalized: normWord,
    part_of_speech: params.partOfSpeech?.trim() || null,
    toeic_meaning: cleanMeaning,
    common_trap_meaning: params.commonTrapMeaning?.trim() || null,
    example_sentence: params.exampleSentence?.trim() || null,
    media_url: params.mediaUrl || null,
    media_type: params.mediaUrl ? (params.mediaType ?? 'image') : null,
    is_shared: true,
    created_by_student_id: student.id,
    contributor_name: student.name,
    tags: [sourceTag],
    created_at: nowIso,
    updated_at: nowIso,
  };
  snap.vocabLibrary = [newLibItem, ...(snap.vocabLibrary ?? [])];

  // Kích hoạt ngay cho chính học sinh đóng góp & chia sẻ cho các bạn cùng hệ thống học ngay trong SRS
  const targetStudents = snap.students.length > 0 ? snap.students : [student];
  let ownCard: VocabCardRecord | null = null;
  for (const s of targetStudents) {
    const existingForPeer = snap.vocabCards.find(
      (c) => c.student_id === s.id && normalizeWordKey(c.word) === normWord
    );
    if (existingForPeer && (existingForPeer.status ?? 'approved') === 'approved') {
      if (s.id === student.id) ownCard = existingForPeer;
      continue;
    }
    const cardRow: VocabCardRecord = {
      id: existingForPeer?.id ?? makeId('vc'),
      student_id: s.id,
      library_id: newLibItem.id,
      word: cleanWord,
      part_of_speech: params.partOfSpeech?.trim() || undefined,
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
      created_by_student_id: student.id,
      contributor_name: student.name,
      next_review_at: todayStr,
      mastery_level: 1,
      created_at: nowIso,
    };
    if (existingForPeer) {
      snap.vocabCards = snap.vocabCards.map((c) =>
        c.id === existingForPeer.id ? cardRow : c
      );
    } else {
      snap.vocabCards = [cardRow, ...snap.vocabCards];
    }
    if (s.id === student.id) ownCard = cardRow;
  }

  saveDemoSnapshot(snap);
  const finalCard = ownCard!;
  return {
    outcome: 'added_shared',
    matched_library: false,
    message: `Đã lưu '${cleanWord}' trực tiếp vào Kho từ vựng chung! Em có thể ôn tập ngay không cần chờ duyệt.`,
    card: finalCard,
  };
}

export function demoAddStudentVocabByPin(params: {
  pin: string;
  word: string;
  toeicMeaning?: string;
  commonTrapMeaning?: string;
  partOfSpeech?: string;
  exampleSentence?: string;
  sourceLabel?: string;
  studentNote?: string;
}): VocabCardRecord {
  const res = demoStudentRequestVocabCard({
    pin: params.pin,
    word: params.word,
    exampleSentence: params.exampleSentence,
    studentNote: params.studentNote,
    sourceLabel: params.sourceLabel,
  });
  return res.card;
}

export function demoApprovePendingVocabCard(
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
): { card: VocabCardRecord; libraryItem: VocabLibraryRecord } {
  const snap = loadDemoSnapshot();
  const target = snap.vocabCards.find((c) => c.id === cardId);
  if (!target) {
    throw new Error('Không tìm thấy thẻ từ đề xuất.');
  }

  const finalWord = (patch?.word ?? target.word).trim();
  const finalMeaning = (patch?.toeic_meaning ?? target.toeic_meaning ?? '').trim();
  if (!finalWord || !finalMeaning) {
    throw new Error('Vui lòng nhập Nghĩa TOEIC chuẩn trước khi duyệt từ vựng này.');
  }

  const finalPos = (patch?.part_of_speech ?? target.part_of_speech ?? '').trim();
  const finalTrap = (patch?.common_trap_meaning ?? target.common_trap_meaning ?? '').trim();
  const finalEx = (patch?.example_sentence ?? target.example_sentence ?? '').trim();
  const finalMediaUrl =
    patch?.media_url !== undefined ? patch.media_url : (target.media_url ?? null);
  const finalMediaType =
    patch?.media_type !== undefined ? patch.media_type : (target.media_type ?? null);

  const libItem = upsertDemoLibraryEntryInSnap(snap, {
    word: finalWord,
    part_of_speech: finalPos,
    toeic_meaning: finalMeaning,
    common_trap_meaning: finalTrap,
    example_sentence: finalEx,
    media_url: finalMediaUrl,
    media_type: finalMediaType,
    source_tag: target.source_label,
  });

  const approvedCard: VocabCardRecord = {
    ...target,
    library_id: libItem?.id ?? target.library_id ?? null,
    word: finalWord,
    part_of_speech: finalPos || undefined,
    toeic_meaning: finalMeaning,
    common_trap_meaning: finalTrap,
    example_sentence: finalEx,
    media_url: finalMediaUrl,
    media_type: finalMediaType,
    status: 'approved',
    mastery_level: 0,
    next_review_at: getTodayDateString(),
  };

  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? approvedCard : c));
  saveDemoSnapshot(snap);
  return { card: approvedCard, libraryItem: libItem! };
}

export function demoBulkApproveMatchedPendingCards(studentId?: string | null): {
  approvedCount: number;
  cards: VocabCardRecord[];
} {
  const snap = loadDemoSnapshot();
  const libByNorm = new Map<string, VocabLibraryRecord>();
  for (const l of snap.vocabLibrary ?? []) {
    libByNorm.set(normalizeWordKey(l.word), l);
  }

  const approvedList: VocabCardRecord[] = [];
  const today = getTodayDateString();

  snap.vocabCards = snap.vocabCards.map((c) => {
    if (c.status !== 'pending') return c;
    if (studentId && c.student_id !== studentId) return c;

    const lib =
      (c.library_id ? (snap.vocabLibrary ?? []).find((l) => l.id === c.library_id) : undefined) ??
      libByNorm.get(normalizeWordKey(c.word));

    const meaning = (lib?.toeic_meaning || c.toeic_meaning || '').trim();
    if (!lib || !meaning) return c;

    const approved: VocabCardRecord = {
      ...c,
      library_id: lib.id,
      word: lib.word,
      part_of_speech: lib.part_of_speech || c.part_of_speech,
      toeic_meaning: meaning,
      common_trap_meaning: lib.common_trap_meaning || c.common_trap_meaning || '',
      example_sentence: c.example_sentence || lib.example_sentence || '',
      media_url: lib.media_url ?? c.media_url ?? null,
      media_type: lib.media_type ?? c.media_type ?? null,
      status: 'approved',
      mastery_level: 0,
      next_review_at: today,
    };
    approvedList.push(approved);
    return approved;
  });

  if (approvedList.length > 0) {
    saveDemoSnapshot(snap);
  }
  return { approvedCount: approvedList.length, cards: approvedList };
}

export function demoRejectPendingVocabCard(cardId: string): void {
  const snap = loadDemoSnapshot();
  snap.vocabCards = snap.vocabCards.map((c) =>
    c.id === cardId ? { ...c, status: 'rejected' } : c
  );
  saveDemoSnapshot(snap);
}

export function demoUpsertVocabLibraryItem(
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
): VocabLibraryRecord {
  const snap = loadDemoSnapshot();
  const cleanWord = item.word.trim();
  const cleanMeaning = item.toeic_meaning.trim();
  if (!cleanWord || !cleanMeaning) {
    throw new Error('Từ vựng và Nghĩa TOEIC không được để trống.');
  }
  const norm = normalizeWordKey(cleanWord);
  const nowIso = new Date().toISOString();
  const list = snap.vocabLibrary ?? [];

  const duplicate = list.find(
    (l) => normalizeWordKey(l.word) === norm && l.id !== item.id
  );
  const targetId = item.id ?? duplicate?.id;

  let saved: VocabLibraryRecord;
  if (targetId) {
    const prev = list.find((l) => l.id === targetId);
    saved = {
      id: targetId,
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: item.part_of_speech?.trim() ?? prev?.part_of_speech ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning:
        item.common_trap_meaning?.trim() ?? prev?.common_trap_meaning ?? '',
      example_sentence:
        item.example_sentence?.trim() ?? prev?.example_sentence ?? '',
      media_url: item.media_url !== undefined ? item.media_url : (prev?.media_url ?? null),
      media_type: item.media_type !== undefined ? item.media_type : (prev?.media_type ?? null),
      tags: item.tags ?? prev?.tags ?? [],
      created_at: prev?.created_at ?? nowIso,
      updated_at: nowIso,
    };
    snap.vocabLibrary = list.map((l) => (l.id === targetId ? saved : l));
  } else {
    saved = {
      id: makeId('vlib'),
      word: cleanWord,
      word_normalized: norm,
      part_of_speech: item.part_of_speech?.trim() ?? '',
      toeic_meaning: cleanMeaning,
      common_trap_meaning: item.common_trap_meaning?.trim() ?? '',
      example_sentence: item.example_sentence?.trim() ?? '',
      media_url: item.media_url ?? null,
      media_type: item.media_type ?? null,
      tags: item.tags ?? [],
      created_at: nowIso,
      updated_at: nowIso,
    };
    snap.vocabLibrary = [saved, ...list];
  }

  if (syncToStudents) {
    snap.vocabCards = snap.vocabCards.map((c) => {
      if (c.library_id === saved.id || normalizeWordKey(c.word) === norm) {
        return {
          ...c,
          library_id: saved.id,
          word: saved.word,
          part_of_speech: saved.part_of_speech || c.part_of_speech,
          toeic_meaning: saved.toeic_meaning,
          common_trap_meaning: saved.common_trap_meaning ?? c.common_trap_meaning,
          example_sentence: saved.example_sentence || c.example_sentence,
          media_url: saved.media_url ?? null,
          media_type: saved.media_type ?? null,
        };
      }
      return c;
    });
  }

  saveDemoSnapshot(snap);
  return saved;
}

export function demoDeleteVocabLibraryItem(libraryId: string): void {
  const snap = loadDemoSnapshot();
  snap.vocabLibrary = (snap.vocabLibrary ?? []).filter((l) => l.id !== libraryId);
  snap.vocabCards = snap.vocabCards.map((c) =>
    c.library_id === libraryId ? { ...c, library_id: null } : c
  );
  saveDemoSnapshot(snap);
}

export function demoAssignLibraryItemsToStudents(
  libraryIds: string[],
  studentIds: string[]
): { assigned: number; skipped: number; cards: VocabCardRecord[] } {
  const snap = loadDemoSnapshot();
  const libMap = new Map<string, VocabLibraryRecord>();
  for (const l of snap.vocabLibrary ?? []) {
    libMap.set(l.id, l);
  }

  let assigned = 0;
  let skipped = 0;
  const createdOrActivated: VocabCardRecord[] = [];
  const today = getTodayDateString();
  const nowIso = new Date().toISOString();

  for (const stuId of studentIds) {
    for (const libId of libraryIds) {
      const lib = libMap.get(libId);
      if (!lib) continue;
      const norm = normalizeWordKey(lib.word);
      const existing = snap.vocabCards.find(
        (c) => c.student_id === stuId && normalizeWordKey(c.word) === norm
      );

      if (existing) {
        if ((existing.status ?? 'approved') === 'approved') {
          skipped += 1;
          continue;
        }
        const upgraded: VocabCardRecord = {
          ...existing,
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || existing.part_of_speech,
          toeic_meaning: lib.toeic_meaning,
          common_trap_meaning: lib.common_trap_meaning || existing.common_trap_meaning || '',
          example_sentence: existing.example_sentence || lib.example_sentence || '',
          media_url: lib.media_url ?? existing.media_url ?? null,
          media_type: lib.media_type ?? existing.media_type ?? null,
          status: 'approved',
          mastery_level: 0,
          next_review_at: today,
        };
        snap.vocabCards = snap.vocabCards.map((c) => (c.id === existing.id ? upgraded : c));
        createdOrActivated.push(upgraded);
        assigned += 1;
      } else {
        const created: VocabCardRecord = {
          id: makeId('vc'),
          student_id: stuId,
          library_id: lib.id,
          word: lib.word,
          part_of_speech: lib.part_of_speech || undefined,
          toeic_meaning: lib.toeic_meaning,
          common_trap_meaning: lib.common_trap_meaning || '',
          example_sentence: lib.example_sentence || '',
          media_url: lib.media_url ?? null,
          media_type: lib.media_type ?? null,
          source_label: 'Kho từ vựng chung',
          cohort: 'recent',
          next_review_at: today,
          mastery_level: 0,
          status: 'approved',
          requested_by: 'teacher',
          created_at: nowIso,
        };
        snap.vocabCards = [created, ...snap.vocabCards];
        createdOrActivated.push(created);
        assigned += 1;
      }
    }
  }

  if (assigned > 0) {
    saveDemoSnapshot(snap);
  }
  return { assigned, skipped, cards: createdOrActivated };
}

export function demoSeedEllisIslandBook(): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const existing = (snap.readingBooks ?? []).find(
    (b) => b.title.trim().toLowerCase() === 'ellis island'
  );
  if (existing) return existing;

  const seed = buildEllisIslandSeedBundle();
  snap.readingBooks = [seed.book, ...(snap.readingBooks ?? [])];
  snap.readingSections = [...(snap.readingSections ?? []), ...seed.sections];
  snap.readingActivities = [...(snap.readingActivities ?? []), ...seed.activities];
  saveDemoSnapshot(snap);
  return seed.book;
}

export function demoImportReadingBookBulk(
  draft: ParsedReadingBookDraft,
  targetBookId?: string | null
): {
  book: ReadingBookRecord;
  sectionsAdded: number;
  activitiesAdded: number;
} {
  const snap = loadDemoSnapshot();
  const books = snap.readingBooks ?? [];
  const sections = snap.readingSections ?? [];
  const activities = snap.readingActivities ?? [];

  let book: ReadingBookRecord;
  let baseSortOrder = 0;

  if (targetBookId) {
    const existing = books.find((b) => b.id === targetBookId);
    if (!existing) {
      throw new Error('Không tìm thấy cuốn sách đích để thêm chương mới.');
    }
    book = existing;
    const existingBookSecs = sections.filter((s) => s.book_id === existing.id);
    baseSortOrder = existingBookSecs.reduce(
      (max, s) => Math.max(max, s.sort_order),
      0
    );
  } else {
    book = {
      id: makeId('rb'),
      title: draft.title.trim() || 'Sách Đọc mở rộng mới',
      level: draft.level.trim() || 'Graded Reader • A2 / B1',
      description: draft.description.trim() || null,
      cover_url: null,
      status: 'draft',
      show_answers_after_submit: true,
      assigned_student_ids: [],
      created_at: new Date().toISOString(),
    };
    snap.readingBooks = [book, ...books];
  }

  const newSections: ReadingSectionRecord[] = [];
  const newActivities: ReadingActivityRecord[] = [];

  draft.sections.forEach((secDraft, sIdx) => {
    const secId = makeId('rs');
    newSections.push({
      id: secId,
      book_id: book.id,
      category: secDraft.category,
      title: secDraft.title.trim() || `Section ${baseSortOrder + sIdx + 1}`,
      sort_order: baseSortOrder + sIdx + 1,
      is_unlocked: secDraft.is_unlocked !== false,
    });

    secDraft.activities.forEach((actDraft, aIdx) => {
      newActivities.push({
        id: makeId('ra'),
        section_id: secId,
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

  snap.readingSections = [...sections, ...newSections];
  snap.readingActivities = [...activities, ...newActivities];
  saveDemoSnapshot(snap);

  return {
    book,
    sectionsAdded: newSections.length,
    activitiesAdded: newActivities.length,
  };
}

export function demoUpsertReadingBook(
  book: Omit<ReadingBookRecord, 'id' | 'created_at'> & { id?: string }
): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingBooks ?? [];
  if (book.id) {
    const prev = list.find((b) => b.id === book.id);
    if (prev) {
      const updated: ReadingBookRecord = { ...prev, ...book, id: prev.id };
      snap.readingBooks = list.map((b) => (b.id === prev.id ? updated : b));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: ReadingBookRecord = {
    id: book.id || makeId('rb'),
    title: book.title.trim(),
    level: book.level ?? null,
    description: book.description ?? null,
    cover_url: book.cover_url ?? null,
    status: book.status,
    show_answers_after_submit: book.show_answers_after_submit ?? true,
    assigned_student_ids: book.assigned_student_ids ?? [],
    created_at: new Date().toISOString(),
  };
  snap.readingBooks = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteReadingBook(bookId: string): void {
  const snap = loadDemoSnapshot();
  const secIds = new Set(
    (snap.readingSections ?? []).filter((s) => s.book_id === bookId).map((s) => s.id)
  );
  snap.readingBooks = (snap.readingBooks ?? []).filter((b) => b.id !== bookId);
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.book_id !== bookId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !secIds.has(a.section_id)
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id !== bookId
  );
  saveDemoSnapshot(snap);
}

export function demoUpsertReadingSection(
  section: Omit<ReadingSectionRecord, 'id'> & { id?: string }
): ReadingSectionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSections ?? [];
  if (section.id) {
    const prev = list.find((s) => s.id === section.id);
    if (prev) {
      const updated: ReadingSectionRecord = { ...prev, ...section, id: prev.id };
      snap.readingSections = list.map((s) => (s.id === prev.id ? updated : s));
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: ReadingSectionRecord = {
    id: section.id || makeId('rs'),
    book_id: section.book_id,
    category: section.category,
    title: section.title.trim(),
    sort_order: section.sort_order,
    is_unlocked: section.is_unlocked,
  };
  snap.readingSections = [...list, created];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteReadingSection(sectionId: string): void {
  const snap = loadDemoSnapshot();
  snap.readingSections = (snap.readingSections ?? []).filter((s) => s.id !== sectionId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => a.section_id !== sectionId
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.section_id !== sectionId
  );
  saveDemoSnapshot(snap);
}

export function demoUpdateReadingActivityAnswerKey(
  activityId: string,
  answerKey: ReadingAnswerKey
): ReadingActivityRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingActivities ?? [];
  const target = list.find((a) => a.id === activityId);
  if (!target) throw new Error('Không tìm thấy bài tập.');
  const updated: ReadingActivityRecord = { ...target, answer_key: answerKey };
  snap.readingActivities = list.map((a) => (a.id === activityId ? updated : a));

  // Đồng bộ chấm lại tự động các bài nộp hiện có của section này!
  const secActivities = snap.readingActivities.filter(
    (a) => a.section_id === updated.section_id
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
    if (sub.section_id !== updated.section_id) return sub;
    const evalRes = evaluateReadingSection(secActivities, sub.answers);
    return {
      ...sub,
      auto_score: evalRes.autoScore,
      auto_total: evalRes.autoTotal,
    };
  });

  saveDemoSnapshot(snap);
  return updated;
}

export function demoReviewReadingSubmission(params: {
  submissionId: string;
  teacherFeedback: string;
  teacherItemNotes: ReadingTeacherItemNotesMap;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSubmissions ?? [];
  const target = list.find((s) => s.id === params.submissionId);
  if (!target) throw new Error('Không tìm thấy bài nộp của học sinh.');
  const nowIso = new Date().toISOString();
  const updated: ReadingSubmissionRecord = {
    ...target,
    status: 'reviewed',
    teacher_feedback: params.teacherFeedback.trim() || null,
    teacher_item_notes: params.teacherItemNotes,
    reviewed_at: nowIso,
    teacher_reviewed_at: nowIso,
    updated_at: nowIso,
  };
  snap.readingSubmissions = list.map((s) => (s.id === params.submissionId ? updated : s));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoResetReadingSubmission(
  studentId: string,
  sectionId: string
): void {
  const snap = loadDemoSnapshot();
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => !(sub.student_id === studentId && sub.section_id === sectionId)
  );
  saveDemoSnapshot(snap);
}

// ============================================================================
// AUTO-TAGGING, VERIFICATION & STUDENT WEAKNESS PROFILE — DEMO SANDBOX
// ============================================================================

export function demoVerifyErrorBankItem(
  id: string,
  verified = true
): ErrorBankRecord {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id === id) {
      updated = {
        ...e,
        tag_verified: verified,
        verified_at: verified ? nowIso : null,
        updated_at: nowIso,
      };
      return updated;
    }
    return e;
  });
  if (!updated) throw new Error('Không tìm thấy câu hỏi trong Kho Câu yếu.');
  saveDemoSnapshot(snap);
  return updated;
}

export function demoUpdateErrorBankTags(
  id: string,
  payload: {
    error_tags: ErrorTag[];
    primary_tag?: ErrorTag | null;
    sub_skill?: string | null;
    teacher_note?: string;
  }
): ErrorBankRecord {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id === id) {
      const cleanTags = normalizeErrorTagList(payload.error_tags, e.part);
      const primary = payload.primary_tag
        ? normalizeLegacyTag(payload.primary_tag, e.part)
        : (cleanTags[0] ?? null);
      updated = {
        ...e,
        error_tags: cleanTags,
        primary_tag: primary,
        sub_skill:
          payload.sub_skill !== undefined ? payload.sub_skill : e.sub_skill,
        teacher_note:
          payload.teacher_note !== undefined
            ? payload.teacher_note
            : e.teacher_note,
        tag_source: 'teacher',
        tag_verified: true,
        verified_at: nowIso,
        updated_at: nowIso,
      };
      return updated;
    }
    return e;
  });
  if (!updated) throw new Error('Không tìm thấy câu hỏi trong Kho Câu yếu.');
  saveDemoSnapshot(snap);
  return updated;
}

export function demoBulkVerifyErrorBankItems(ids: string[]): number {
  if (ids.length === 0) return 0;
  const snap = loadDemoSnapshot();
  const idSet = new Set(ids);
  const nowIso = new Date().toISOString();
  let count = 0;
  snap.errorBank = snap.errorBank.map((e) => {
    if (idSet.has(e.id)) {
      count += 1;
      return {
        ...e,
        tag_verified: true,
        verified_at: nowIso,
        updated_at: nowIso,
      };
    }
    return e;
  });
  saveDemoSnapshot(snap);
  return count;
}

export function demoBackfillAutoTagsForStudent(studentId?: string): number {
  const snap = loadDemoSnapshot();
  const qById = new Map(snap.questions.map((q) => [q.id, q]));
  const knownVocabWords = (snap.vocabLibrary ?? []).map((l) => l.word);
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  snap.errorBank = snap.errorBank.map((e) => {
    if (studentId && e.student_id !== studentId) return e;
    const needsTag =
      (e.error_tags ?? []).length === 0 || !e.tag_verified;
    if (!needsTag) return e;

    const q = e.question_id ? qById.get(e.question_id) : undefined;
    const groupMates = q
      ? snap.questions.filter(
          (m) =>
            m.assignment_id === q.assignment_id &&
            ((Boolean(q.group_id) && m.group_id === q.group_id) ||
              (Boolean(q.audio_url) && m.audio_url === q.audio_url))
        )
      : [];
    const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;
    const tagged = autoTagErrorQuestion({
      part: q?.part ?? e.part,
      group_id: q?.group_id ?? e.group_id ?? null,
      audio_script: q?.audio_script ?? e.audio_script ?? null,
      audio_url: q?.audio_url ?? e.audio_url ?? null,
      question_text: q?.question_text || e.question_text,
      passage_text: q?.passage_text ?? e.passage_text,
      options: q?.options ?? e.options,
      correct_option: q?.correct_option ?? e.correct_option,
      explanation: q?.explanation || e.explanation,
      evidence_sentence: q?.evidence_sentence ?? e.evidence_sentence,
      source_label: q?.source_label || e.source_label,
      order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
      groupQuestions: groupMates,
      selected_option: e.last_selected_option ?? e.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(e.last_is_lucky_guess),
      time_spent_seconds: e.last_time_spent_seconds ?? 0,
      knownVocabWords,
    });
    updatedCount += 1;
    return {
      ...e,
      audio_script: q?.audio_script ?? e.audio_script ?? null,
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
  });

  if (updatedCount > 0) saveDemoSnapshot(snap);
  return updatedCount;
}

export function demoReanalyzeListeningErrorsFromScript(options?: {
  studentId?: string;
  includeLowConfidenceVerified?: boolean;
  forceUpgradeEngineV2?: boolean;
}): number {
  const snap = loadDemoSnapshot();
  const lookup = buildWorkspaceQuestionLookup(snap.questions);
  const knownVocabWords = (snap.vocabLibrary ?? []).map((v) => v.word);
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  snap.errorBank = snap.errorBank.map((e) => {
    if (options?.studentId && e.student_id !== options.studentId) return e;
    const q = e.question_id ? lookup.byId.get(e.question_id) : undefined;
    const part = q?.part ?? e.part;
    if (part > 4) return e;

    const isLowConfOrV1 =
      !e.diagnostic_evidence ||
      (e.diagnostic_evidence.engine_version ?? 1) < 2 ||
      (e.auto_confidence ?? 0) < 0.75;
    if (
      e.tag_verified &&
      !options?.forceUpgradeEngineV2 &&
      !(options?.includeLowConfidenceVerified && isLowConfOrV1)
    ) {
      return e;
    }

    const crossResolved = resolveQuestionRealAudioAndScript(
      {
        id: e.id,
        question_id: e.question_id,
        part,
        source_label: q?.source_label || e.source_label,
        question_text: q?.question_text || e.question_text,
        audio_url: q?.audio_url ?? e.audio_url ?? null,
        audio_script: q?.audio_script ?? e.audio_script ?? null,
      },
      lookup
    );

    const effectiveAudioUrl = crossResolved.audioUrl ?? q?.audio_url ?? e.audio_url ?? null;
    const effectiveAudioScript =
      q?.audio_script?.trim() ||
      crossResolved.inheritedScript ||
      e.audio_script?.trim() ||
      null;

    const groupMates = q
      ? snap.questions.filter(
          (m) =>
            m.assignment_id === q.assignment_id &&
            ((Boolean(q.group_id) && m.group_id === q.group_id) ||
              (Boolean(q.audio_url) && m.audio_url === q.audio_url))
        )
      : [];
    const orderInGroup = q ? groupMates.findIndex((m) => m.id === q.id) : -1;

    const tagged = autoTagErrorQuestion({
      part,
      group_id: q?.group_id ?? e.group_id ?? null,
      audio_script: effectiveAudioScript,
      audio_url: effectiveAudioUrl,
      question_text: q?.question_text || e.question_text,
      passage_text: q?.passage_text ?? e.passage_text,
      options: q?.options ?? e.options,
      correct_option: q?.correct_option ?? e.correct_option,
      explanation: q?.explanation || e.explanation,
      evidence_sentence: q?.evidence_sentence ?? e.evidence_sentence,
      source_label: q?.source_label || e.source_label,
      order_in_group: orderInGroup >= 0 ? orderInGroup : undefined,
      groupQuestions: groupMates,
      selected_option: e.last_selected_option ?? e.selected_option ?? null,
      is_correct: false,
      is_lucky_guess: Boolean(e.last_is_lucky_guess),
      time_spent_seconds: e.last_time_spent_seconds ?? 0,
      knownVocabWords,
    });
    updatedCount += 1;

    if (e.tag_verified) {
      return {
        ...e,
        audio_url: effectiveAudioUrl,
        audio_script: effectiveAudioScript,
        auto_tags: tagged.error_tags,
        auto_confidence: tagged.auto_confidence,
        auto_tag_reason: tagged.auto_tag_reason,
        diagnostic_evidence: tagged.diagnostic_evidence ?? null,
        updated_at: nowIso,
      };
    }

    return {
      ...e,
      audio_url: effectiveAudioUrl,
      audio_script: effectiveAudioScript,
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
  });

  if (updatedCount > 0) saveDemoSnapshot(snap);
  return updatedCount;
}

export function demoGetStudentWeaknessProfile(
  pin: string,
  options?: { isPreview?: boolean; studentId?: string | null }
): StudentWeaknessProfilePayload {
  const snap = loadDemoSnapshot();
  const isPreview = Boolean(options?.isPreview);
  const student = isPreview
    ? (snap.students.find((s) => s.id === options?.studentId) ?? snap.students[0])
    : snap.students.find(
        (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
      );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const qById = new Map(snap.questions.map((q) => [q.id, q]));
  const assignById = new Map(snap.assignments.map((a) => [a.id, a]));

  const errorItems: ErrorBankRecord[] = snap.errorBank
    .filter((eb) => {
      if (eb.student_id !== student.id || eb.status === 'mastered') return false;
      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const asg = q ? assignById.get(q.assignment_id) : undefined;
      if (asg && (asg.status ?? 'published') !== 'published') return false;
      return true;
    })
    .map((eb) => {
      const q = eb.question_id ? qById.get(eb.question_id) : undefined;
      const asg = q ? assignById.get(q.assignment_id) : undefined;
      return {
        ...eb,
        assignment_id: q?.assignment_id ?? eb.assignment_id ?? null,
        track: asg?.track ?? eb.track ?? 'toeic',
        group_id: q?.group_id ?? eb.group_id ?? null,
        audio_url: q?.audio_url ?? eb.audio_url ?? null,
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
    snap.submissions,
    snap.submissionAnswers,
    snap.questions,
    student.id
  ).map((p) => ({
    ...p,
    total_time_seconds: p.total_time_seconds ?? 0,
  }));

  const studentSubs = snap.submissions
    .filter((s) => s.student_id === student.id)
    .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));

  const recentTimeLogs = studentSubs.slice(0, 5).map((s) => s.time_log_by_part ?? {});

  const nowMs = Date.now();
  const approvedVocab = snap.vocabCards.filter(
    (c) => c.student_id === student.id && (c.status ?? 'approved') === 'approved'
  );
  const dueVocabCount = approvedVocab.filter(
    (c) => new Date(c.next_review_at).getTime() <= nowMs
  ).length;

  const missedCountMap = new Map<string, number>();
  for (const gs of snap.vocabGameSessions ?? []) {
    if (gs.student_id !== student.id) continue;
    for (const w of gs.missed_words ?? []) {
      const clean = w.trim();
      if (!clean) continue;
      missedCountMap.set(clean, (missedCountMap.get(clean) ?? 0) + 1);
    }
  }
  const topMissedWords = Array.from(missedCountMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([w]) => w);

  const submittedAssignIds = new Set(studentSubs.map((s) => s.assignment_id));
  const pendingAssignments: StudentWeaknessPendingAssignment[] = snap.assignments
    .filter(
      (a) =>
        (a.status ?? 'published') === 'published' &&
        (!a.student_id || a.student_id === student.id) &&
        !submittedAssignIds.has(a.id)
    )
    .map((a) => {
      const aQs = snap.questions.filter((q) => q.assignment_id === a.id);
      const parts = Array.from(new Set(aQs.map((q) => q.part))).sort(
        (x, y) => x - y
      ) as ToeicPart[];
      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        time_limit_minutes: a.time_limit_minutes,
        parts,
        question_count: aQs.length,
      };
    });

  return {
    student: { id: student.id, name: student.name },
    error_items: errorItems,
    part_stats: partStats,
    recent_time_logs: recentTimeLogs,
    vocab_summary: {
      due_count: dueVocabCount,
      approved_total: approvedVocab.length,
      top_missed_words: topMissedWords,
    },
    pending_assignments: pendingAssignments,
  };
}

export function demoRecordErrorReviewAttempt(
  pin: string,
  errorBankId: string,
  isCorrect: boolean,
  verifiedReason: boolean,
  options?: { isPreview?: boolean; nowIsoOverride?: string }
): ErrorReviewAttemptResult {
  const snap = loadDemoSnapshot();
  const nowIso = options?.nowIsoOverride || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  const targetItem = snap.errorBank.find((e) => e.id === errorBankId);
  if (!targetItem) {
    throw new Error('Không tìm thấy câu yếu thuộc tài khoản của em.');
  }

  if (!options?.isPreview) {
    const cleanPin = pin.trim().toUpperCase();
    const student = snap.students.find(
      (s) => s.pin_code.trim().toUpperCase() === cleanPin
    );
    if (!student || targetItem.student_id !== student.id) {
      throw new Error('Mã PIN học sinh không chính xác.');
    }
  }

  const lockState = getSpacingLockState(targetItem, nowMs);
  if (lockState.locked) {
    throw new Error(
      `Câu yếu này đang trong thời gian giãn cách ≥ 24 giờ (${lockState.countdownLabel}) để chống học vẹt.`
    );
  }

  const nextConsecutive = isCorrect ? (targetItem.consecutive_correct_count ?? 0) + 1 : 0;
  const nextPassCount = isCorrect
    ? (targetItem.review_pass_count ?? 0) + 1
    : (targetItem.review_pass_count ?? 0);
  const lock24hIso = new Date(nowMs + SPACING_LOCK_MS).toISOString();

  // Tầng 1: Đúng + xác nhận lý do -> `resolved` (TUYỆT ĐỐI không tự phong `mastered`)
  let nextStatus: ErrorBankRecord['status'] = targetItem.status;
  if (!isCorrect) {
    nextStatus = targetItem.status === 'mastered' ? 'relapsed' : 'reviewing';
  } else if (verifiedReason) {
    nextStatus = 'resolved';
  } else if (targetItem.status === 'new' || targetItem.status === 'relapsed') {
    nextStatus = 'reviewing';
  }

  const result: ErrorReviewAttemptResult = {
    error_id: targetItem.id,
    status: nextStatus,
    consecutive_correct_count: nextConsecutive,
    review_pass_count: nextPassCount,
    unlock_review_at: !isCorrect ? lock24hIso : (targetItem.unlock_review_at ?? nowIso),
    resolved_at: nextStatus === 'resolved' ? nowIso : (targetItem.resolved_at ?? null),
    last_review_verified_reason: Boolean(isCorrect && verifiedReason),
  };

  if (options?.isPreview) {
    // Zero-Write invariant trong chế độ Xem thử
    return result;
  }

  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id !== errorBankId) return e;
    return {
      ...e,
      self_practice_correct_count: isCorrect
        ? (e.self_practice_correct_count ?? 0) + 1
        : (e.self_practice_correct_count ?? 0),
      consecutive_correct_count: nextConsecutive,
      review_pass_count: nextPassCount,
      unlock_review_at: result.unlock_review_at,
      resolved_at: result.resolved_at,
      last_review_verified_reason: result.last_review_verified_reason,
      mastered_at: nextStatus === 'mastered' ? e.mastered_at ?? nowIso : null,
      status: nextStatus,
      updated_at: nowIso,
    };
  });

  const recomputed = recomputeAllStudentTagMastery(
    targetItem.student_id,
    snap.studentTagAttempts ?? [],
    snap.errorBank,
    snap.studentTagMastery ?? [],
    nowIso
  );
  snap.errorBank = recomputed.updatedErrorBank;
  snap.studentTagMastery = [
    ...(snap.studentTagMastery ?? []).filter((m) => m.student_id !== targetItem.student_id),
    ...recomputed.tagMasteries,
  ];
  saveDemoSnapshot(snap);
  return result;
}

export function demoUnlockErrorReviewEarly(errorBankId: string): ErrorBankRecord | null {
  const snap = loadDemoSnapshot();
  const nowIso = new Date().toISOString();
  let updated: ErrorBankRecord | null = null;
  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id !== errorBankId) return e;
    updated = {
      ...e,
      unlock_review_at: nowIso,
      updated_at: nowIso,
    };
    return updated;
  });
  if (updated) {
    saveDemoSnapshot(snap);
  }
  return updated;
}

export function demoRecordSelfPracticeAttempt(
  pin: string,
  errorBankId: string,
  isCorrect: boolean
): {
  id: string;
  status: ErrorBankRecord['status'];
  self_practice_correct_count: number;
  consecutive_correct_count: number;
} {
  const res = demoRecordErrorReviewAttempt(pin, errorBankId, isCorrect, isCorrect);
  const snap = loadDemoSnapshot();
  const updated = snap.errorBank.find((e) => e.id === errorBankId);
  return {
    id: res.error_id,
    status: res.status,
    self_practice_correct_count: updated?.self_practice_correct_count ?? (isCorrect ? 1 : 0),
    consecutive_correct_count: res.consecutive_correct_count,
  };
}

export function demoSyncStudentQuestionOutcomes(
  studentId: string,
  outcomes: QuestionOutcomeSyncItem[],
  masteryThresholdInput?: number
): SyncQuestionOutcomesResult {
  const snap = loadDemoSnapshot();
  const threshold = Math.max(
    1,
    Math.min(5, masteryThresholdInput ?? getErrorMasteryThreshold())
  );
  const nowIso = new Date().toISOString();
  let syncedCount = 0;
  const newlyMasteredIds: string[] = [];
  const reopenedIds: string[] = [];

  for (const item of outcomes) {
    const existingIdx = snap.errorBank.findIndex(
      (eb) =>
        eb.student_id === studentId &&
        ((item.error_bank_id && eb.id === item.error_bank_id) ||
          (item.question_id && eb.question_id === item.question_id))
    );

    const isLucky = Boolean(item.is_lucky_guess);
    if (!item.is_correct || isLucky) {
      const linkedQ = item.question_id
        ? snap.questions.find((q) => q.id === item.question_id)
        : undefined;
      const tagged =
        item.error_tags && item.error_tags.length > 0
          ? {
              error_tags: item.error_tags,
              primary_tag: item.primary_tag ?? item.error_tags[0] ?? null,
              sub_skill: item.sub_skill ?? '',
              auto_confidence: item.auto_confidence ?? 0.8,
              auto_tag_reason: item.auto_tag_reason ?? '',
              diagnostic_evidence: item.diagnostic_evidence ?? null,
            }
          : autoTagErrorQuestion({
              part: item.part ?? linkedQ?.part ?? 5,
              group_id: item.group_id ?? linkedQ?.group_id ?? null,
              audio_script: item.audio_script ?? linkedQ?.audio_script ?? null,
              audio_url: item.audio_url ?? linkedQ?.audio_url ?? null,
              question_text: item.question_text ?? linkedQ?.question_text ?? '',
              passage_text: item.passage_text ?? linkedQ?.passage_text ?? null,
              options: item.options ?? linkedQ?.options ?? {},
              correct_option: item.correct_option ?? linkedQ?.correct_option ?? 'A',
              explanation: item.explanation ?? linkedQ?.explanation ?? '',
              evidence_sentence: item.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
              source_label: item.source_label ?? linkedQ?.source_label ?? 'Bài tập',
              selected_option: item.selected_option ?? null,
              is_correct: item.is_correct,
              is_lucky_guess: isLucky,
            });

      if (existingIdx === -1) {
        const created: ErrorBankRecord = {
          id: makeId('eb'),
          student_id: studentId,
          question_id: item.question_id ?? null,
          assignment_id: item.assignment_id ?? linkedQ?.assignment_id ?? null,
          source_label: item.source_label ?? linkedQ?.source_label ?? 'Bài tập',
          part: item.part ?? linkedQ?.part ?? 5,
          question_text: item.question_text ?? linkedQ?.question_text ?? '',
          passage_text: item.passage_text ?? linkedQ?.passage_text ?? null,
          audio_script: item.audio_script ?? linkedQ?.audio_script ?? null,
          audio_url: item.audio_url ?? linkedQ?.audio_url ?? null,
          group_id: item.group_id ?? linkedQ?.group_id ?? null,
          options: (item.options ?? linkedQ?.options ?? {}) as ErrorBankRecord['options'],
          correct_option: item.correct_option ?? linkedQ?.correct_option ?? 'A',
          selected_option: item.selected_option ?? null,
          explanation: item.explanation ?? linkedQ?.explanation ?? '',
          evidence_sentence: item.evidence_sentence ?? linkedQ?.evidence_sentence ?? null,
          error_tags: tagged.error_tags,
          primary_tag: tagged.primary_tag,
          auto_tags: tagged.error_tags,
          tag_source: 'auto',
          tag_verified: false,
          auto_confidence: tagged.auto_confidence,
          auto_tag_reason: tagged.auto_tag_reason,
          diagnostic_evidence: tagged.diagnostic_evidence ?? null,
          sub_skill: tagged.sub_skill,
          last_selected_option: item.selected_option ?? null,
          last_is_lucky_guess: isLucky,
          wrong_count: 1,
          self_practice_correct_count: 0,
          consecutive_correct_count: 0,
          mastery_threshold: threshold,
          mastered_at: null,
          teacher_note:
            isLucky && item.is_correct
              ? 'Học sinh tự tích Khoanh đại — đã tự động đưa vào Kho câu yếu.'
              : '',
          status: 'new',
          visual_chunks: [],
          created_at: nowIso,
          updated_at: nowIso,
        };
        snap.errorBank.unshift(created);
      } else {
        const cur = snap.errorBank[existingIdx];
        if (cur.status === 'mastered') {
          reopenedIds.push(cur.id);
        }
        const lock24hIso = new Date(new Date(nowIso).getTime() + SPACING_LOCK_MS).toISOString();
        snap.errorBank[existingIdx] = {
          ...cur,
          selected_option: item.selected_option ?? cur.selected_option,
          last_selected_option: item.selected_option ?? cur.last_selected_option,
          last_is_lucky_guess: isLucky,
          wrong_count: (cur.wrong_count ?? 1) + 1,
          consecutive_correct_count: 0,
          mastered_at: null,
          unlock_review_at: lock24hIso,
          status: cur.status === 'mastered' ? 'relapsed' : cur.status,
          updated_at: nowIso,
        };
      }
      syncedCount += 1;
    } else if (existingIdx !== -1) {
      const cur = snap.errorBank[existingIdx];
      if (cur.status !== 'mastered') {
        const nextConsec = (cur.consecutive_correct_count ?? 0) + 1;
        // Làm đúng lại câu cũ chỉ nâng tối đa lên 'resolved' (Tầng 1), không tự phong 'mastered'
        const nextStatus: ErrorBankRecord['status'] = 'resolved';
        snap.errorBank[existingIdx] = {
          ...cur,
          consecutive_correct_count: nextConsec,
          self_practice_correct_count: (cur.self_practice_correct_count ?? 0) + 1,
          mastery_threshold: threshold,
          resolved_at: cur.resolved_at ?? nowIso,
          review_pass_count: (cur.review_pass_count ?? 0) + 1,
          last_review_verified_reason: true,
          status: nextStatus,
          last_selected_option: item.selected_option ?? cur.last_selected_option,
          last_is_lucky_guess: false,
          updated_at: nowIso,
        };
        syncedCount += 1;
      }
    }
  }

  if (syncedCount > 0) {
    saveDemoSnapshot(snap);
  }
  return { syncedCount, newlyMasteredIds, reopenedIds };
}

export function demoGetTeacherStudentProgress(
  studentId: string
): ProgressCalculationResult | null {
  const snap = loadDemoSnapshot();
  const summary = buildStudentProgressSummaryFromWorkspace(snap, studentId);
  return summary ? calculateStudentProgress(summary) : null;
}

export function demoGetStudentProgressByPin(
  pin: string,
  studentId?: string | null
): ProgressCalculationResult | null {
  const snap = loadDemoSnapshot();
  const normalizedPin = pin.trim().toUpperCase();
  const student = studentId
    ? snap.students.find((s) => s.id === studentId)
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === normalizedPin);
  if (!student) return null;
  const summary = buildStudentProgressSummaryFromWorkspace(snap, student.id);
  return summary ? calculateStudentProgress(summary) : null;
}

export function demoUpdateStudentRoadmapConfig(
  studentId: string,
  config: StudentRoadmapConfigInput
): StudentRecord | null {
  const snap = loadDemoSnapshot();
  let updated: StudentRecord | null = null;
  snap.students = snap.students.map((s) => {
    if (s.id !== studentId) return s;
    const nextTarget = config.target_score ?? s.target_score;
    updated = {
      ...s,
      ...config,
      target_score: nextTarget,
      buffer_target_score:
        config.buffer_target_score !== undefined
          ? config.buffer_target_score
          : s.buffer_target_score ?? nextTarget + 50,
    };
    return updated;
  });
  if (updated) {
    saveDemoSnapshot(snap);
  }
  return updated;
}

export function demoAddScoreCheckpoint(
  studentId: string,
  payload: AddStudentScoreCheckpointInput
): StudentScoreCheckpointRecord {
  const snap = loadDemoSnapshot();
  const listening = Math.max(5, Math.min(495, Math.round(payload.listening_score)));
  const reading = Math.max(5, Math.min(495, Math.round(payload.reading_score)));
  const total = listening + reading;
  const record: StudentScoreCheckpointRecord = {
    id: makeId('scp'),
    student_id: studentId,
    checkpoint_type: payload.checkpoint_type,
    session_number: payload.session_number ?? null,
    title: payload.title.trim() || 'Kiểm tra chốt mốc',
    listening_score: listening,
    reading_score: reading,
    total_score: total,
    lucky_guess_rate:
      payload.lucky_guess_rate === undefined || payload.lucky_guess_rate === null
        ? null
        : Number(payload.lucky_guess_rate),
    is_official_full_test: Boolean(
      payload.is_official_full_test || payload.checkpoint_type === 'full_test'
    ),
    note: payload.note ?? null,
    recorded_at: payload.recorded_at || new Date().toISOString(),
  };

  snap.studentScoreCheckpoints = [record, ...(snap.studentScoreCheckpoints ?? [])];
  if (payload.sync_current_score || payload.completed_sessions !== undefined) {
    snap.students = snap.students.map((s) => {
      if (s.id !== studentId) return s;
      return {
        ...s,
        ...(payload.sync_current_score
          ? { current_listening: listening, current_reading: reading }
          : {}),
        ...(payload.completed_sessions !== undefined
          ? { completed_sessions: Math.max(0, Math.round(payload.completed_sessions)) }
          : {}),
      };
    });
  }
  saveDemoSnapshot(snap);
  return record;
}

export function demoDeleteScoreCheckpoint(checkpointId: string): void {
  const snap = loadDemoSnapshot();
  const targetCp = (snap.studentScoreCheckpoints ?? []).find((cp) => cp.id === checkpointId);
  snap.studentScoreCheckpoints = (snap.studentScoreCheckpoints ?? []).filter(
    (cp) => cp.id !== checkpointId
  );
  // Đồng bộ xóa luôn nếu trùng id legacy checkpoint
  snap.checkpoints = (snap.checkpoints ?? []).filter((cp) => cp.id !== checkpointId);

  if (targetCp) {
    const remaining = (snap.studentScoreCheckpoints ?? [])
      .filter((cp) => cp.student_id === targetCp.student_id)
      .sort((a, b) => (b.recorded_at || '').localeCompare(a.recorded_at || ''));
    const fallback = remaining[0];
    if (fallback) {
      snap.students = snap.students.map((s) =>
        s.id === targetCp.student_id
          ? {
              ...s,
              current_listening: fallback.listening_score,
              current_reading: fallback.reading_score,
            }
          : s
      );
    }
  }
  saveDemoSnapshot(snap);
}

export type { AssignmentRecord, QuestionRecord };
