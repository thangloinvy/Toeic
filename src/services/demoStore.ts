import { firstMissingCorrection } from '../utils/trueFalse';
import { examDelivery, migrateDemoDelivery, studentWave } from '../utils/studentDelivery';
import { canAccessDemoWorksheet, isWorksheetBook } from '../utils/classWorksheet';
import type { WorksheetTarget } from '../utils/classWorksheet';
import { DEMO_TEACHER_ACCOUNT, INITIAL_DEMO_SNAPSHOT } from '../data/demoSeed';
import {
  buildDay02DemoBundle,
  DAY02_FOLDER_NAME,
} from '../data/day02HuySeed';
import { buildEllisIslandSeedBundle } from '../data/ellisIslandSeed';
import { ParsedReadingBookDraft } from '../utils/readingBulkParser';
import { calculateReadingWpm } from '../utils/readingWpmHelper';
import {
  ErrorMasteryThreshold,
  getErrorMasteryThreshold,
  setErrorMasteryThreshold,
} from '../utils/errorMasteryConfig';
import { VocabStudyDirection, saveStudyDirection } from '../utils/vocabStudy';
import {
  DEMO_TEST_MIN_ARCADE_WORDS,
  buildDemoTestArcadeCards,
  isDemoUnlockPin,
} from '../utils/vocabGames';
import {
  DAILY_GAME_STAR_CAP,
  DAILY_SRS_STAR_CAP,
  MIN_STAR_ACCURACY_PCT,
  STREAK_DAILY_THRESHOLD_STARS,
  VOCAB_STAR_RETRO_CAP,
  VOCAB_STAR_STARTER_GIFT,
  computeAuditionMatchCoinReward,
  computeStreakMilestoneBonus,
  computeVocabArcadeGameStarReward,
  computeVocabSrsStarReward,
  getAuditionShopItemById,
  getVietnamDateKey,
  type AuditionEquippedAccessoriesMap,
  type AuditionPromptRecallMode,
  type StudentAuditionShopState,
  type VocabArcadeNonAuditionGame,
  type VocabSrsGradeChoice,
  type VocabStarAwardResult,
} from '../utils/auditionShopCatalog';
import { extractReadingFeedbackPreview } from './modules/feedbackReceiptService';
import { maskMultiSelectPayloadForPreSubmit } from '../utils/multiSelectRemediationEngine';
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
  AnswerOption,
  AuditionAvatarAssetRecord,
  AuditionChunkErrorStat,
  AuditionChunkStatKind,
  AuditionDanceClipRecord,
  AuditionSessionSummary,
  AuditionSongRecord,
  AuditionWordAttemptPayload,
  AuditionWordAttemptRecord,
  AuditionWordHistoryStat,
  AssignmentRecord,
  AutoTagAnalysisSubmitItem,
  DEFAULT_ENABLED_MODES,
  DEFAULT_PACER_CONFIG,
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ErrorReviewAttemptResult,
  ErrorTag,
  ErrorTagId,
  isManualReadingGradingMode,
  ProgressCalculationResult,
  QuestionRecord,
  ReadingActivityPayload,
  ReadingActivityRecord,
  ReadingActivityType,
  ReadingAnswerKey,
  ReadingBookRecord,
  ReadingGradingMode,
  ReadingManualEvaluationEntry,
  ReadingPossibleAnswersRef,
  MultiSelectPayload,
  ShortAnswerPayload,
  ReadingSectionCategory,
  ReadingSectionRecord,
  ReadingStudentActivityAnswer,
  ReadingSubmissionGradingStatus,
  ReadingSubmissionRecord,
  ReadingTeacherItemNotesMap,
  ResetTestStudentResult,
  SpeedReadingAttemptContext,
  SpeedReadingAttemptRecord,
  SpeedReadingComprehensionReviewItem,
  SpeedReadingScanReviewItem,
  SpeedReadingScanSubmissionItem,
  SpeedReadingTaskRecord,
  StudentAnswerSubmitItem,
  StudentAuditionAssetsPayload,
  StudentAuditionHistoryPayload,
  StudentExamStartPayload,
  StudentHubAssignmentItem,
  StudentHubPayload,
  StudentPublicExamInfo,
  StudentReadingBookDetailPayload,
  StudentReadingBookSummary,
  StudentRecord,
  StudentRoadmapConfigInput,
  StudentScoreCheckpointRecord,
  StudentSpeedReadingHubPayload,
  StudentSubmissionResult,
  StudentTagAttemptRecord,
  StudentVocabDeckPayload,
  StudentVocabRequestResult,
  StudentWeaknessPendingAssignment,
  StudentWeaknessProfilePayload,
  SubmissionAnswerRecord,
  SubmissionRecord,
  TagAttemptSubmitItem,
  TargetedRedoItemPayload,
  TargetedRedoStudentAnswerEntry,
  TeacherProfile,
  TeacherAuditionAnalyticsPayload,
  TimeLogByPartSeconds,
  ToeicPart,
  VocabCardDirectionalTelemetryInput,
  VocabCardRecord,
  VocabGameSessionRecord,
  VocabGameType,
  VocabLibraryRecord,
  WorkspaceSnapshot,
  isTestStudentAccount,
  normalizeStudentRecord,
} from '../types';
import { calculateWpm, countEnglishWords } from '../utils/speedReadingEngine';
import { normalizeListeningMaskMode } from '../utils/listeningMaskPolicy';
import {
  buildStudentProgressSummaryFromWorkspace,
  calculateStudentProgress,
} from '../utils/progressEngine';
import { autoTagErrorQuestion, classifyQuestionTargetTags } from '../utils/errorAutoTagger';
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
      fresh.students = fresh.students.map(normalizeStudentRecord);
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
      fallback.students = fallback.students.map(normalizeStudentRecord);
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
    return migrateDemoDelivery(hydrateDay02ForSnapshot({
      students: parsed.students.map(normalizeStudentRecord),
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
      paraphraseMappings: Array.isArray(parsed.paraphraseMappings) ? parsed.paraphraseMappings : [],
      vocabCards: hydrated.vocabCards,
      vocabLibrary: hydrated.vocabLibrary,
      vocabGameSessions: Array.isArray(parsed.vocabGameSessions)
        ? parsed.vocabGameSessions
        : structuredClone(INITIAL_DEMO_SNAPSHOT.vocabGameSessions ?? []),
      auditionWordAttempts: Array.isArray(parsed.auditionWordAttempts)
        ? parsed.auditionWordAttempts
        : [],
      auditionSongs: Array.isArray(parsed.auditionSongs)
        ? parsed.auditionSongs
        : [],
      auditionShopWallets:
        parsed.auditionShopWallets &&
        typeof parsed.auditionShopWallets === 'object' &&
        !Array.isArray(parsed.auditionShopWallets)
          ? parsed.auditionShopWallets
          : {},
      contentDistributions: Array.isArray(parsed.contentDistributions) ? parsed.contentDistributions : [],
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
      readingRevisions: parsed.readingRevisions ?? [],
      readingSubmissions: Array.isArray(parsed.readingSubmissions)
        ? parsed.readingSubmissions
        : [],
      classes: Array.isArray(parsed.classes)
        ? parsed.classes
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classes ?? []),
      classMembers: Array.isArray(parsed.classMembers)
        ? parsed.classMembers
        : structuredClone(INITIAL_DEMO_SNAPSHOT.classMembers ?? []),
    }));
  } catch {
    const fallback = structuredClone(INITIAL_DEMO_SNAPSHOT);
    fallback.students = fallback.students.map(normalizeStudentRecord);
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
  fresh.students = fresh.students.map(normalizeStudentRecord);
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

function demoExamResult(
  snap: WorkspaceSnapshot, assign: AssignmentRecord, student: StudentRecord,
  assignQuestions: QuestionRecord[], existingSub: SubmissionRecord
): StudentSubmissionResult {
  const existingAnsByQ = new Map(
    snap.submissionAnswers
      .filter((sa) => sa.submission_id === existingSub.id)
      .map((sa) => [sa.question_id, sa])
  );
  const replayReviewItems: StudentSubmissionResult['review_items'] = assign.show_result_immediately
    ? assignQuestions.map((q) => {
        const sa = existingAnsByQ.get(q.id);
        const selected = sa?.selected_option ?? null;
        const isCorrect = Boolean(sa?.is_correct);
        const isLucky = Boolean(sa?.is_lucky_guess);
        const latestErr =
          !isCorrect || !selected || isLucky
            ? snap.errorBank.find((eb) => eb.student_id === student.id && eb.question_id === q.id)
            : undefined;
        return {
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
          text_answer: sa?.text_answer ?? null,
          multi_selected_options: sa?.multi_selected_options ?? null,
          correct_option: q.correct_option,
          accepted_answers: q.accepted_answers,
          question_format: q.question_format,
          word_limit_rule: q.word_limit_rule ?? null,
          shared_options_pool: q.shared_options_pool ?? null,
          is_correct: isCorrect,
          is_lucky_guess: isLucky,
          explanation: q.explanation,
          evidence_sentence: q.evidence_sentence ?? null,
          primary_tag: latestErr?.primary_tag ?? null,
          auto_tag_reason: latestErr?.auto_tag_reason ?? null,
          diagnostic_evidence: latestErr?.diagnostic_evidence ?? null,
        };
      })
    : [];
  return {
    submission_id: existingSub.id,
    assignment_title: assign.title,
    student_name: student.name,
    score_correct: existingSub.score_correct,
    score_total: existingSub.score_total,
    scaled_score: existingSub.scaled_score,
    score_scale_type: existingSub.score_scale_type,
    section_breakdown: existingSub.section_breakdown,
    total_seconds: existingSub.total_seconds,
    show_result_immediately: assign.show_result_immediately,
    idempotent_replay: true,
    review_items: replayReviewItems,
  };
}

export function demoStartStudentExam(
  code: string,
  pin: string
): StudentExamStartPayload {
  const snap = loadDemoSnapshot();
  const base = snap.assignments.find(
    (a) => a.code.toLowerCase() === code.trim().toLowerCase()
  );
  if (!base) {
    throw new Error(`Không tìm thấy mã bài tập "${code}".`);
  }

  const cleanPin = pin.trim().toUpperCase();
  const pinStudent = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!pinStudent) {
    throw new Error('Mã PIN 4 số không chính xác. (Gợi ý Demo: 4601)');
  }

  const isTestStu = isTestStudentAccount(pinStudent);
  const delivery = examDelivery(snap, base, pinStudent.id);
  const { assignment: assign } = delivery;
  if (!isTestStu) {
    if ((assign.status ?? 'published') !== 'published') throw new Error('ASSIGNMENT_NOT_PUBLISHED');
    if (!delivery.assigned && !delivery.openLink) {
      throw new Error('ASSIGNMENT_NOT_ASSIGNED: Bạn không nằm trong danh sách được giao bài này.');
    }
    if (!delivery.previous) delivery.checkAttempt();
  }
  const student = pinStudent;
  const blocked = !isTestStu ? delivery.attemptBlock : null;

  const orderedQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);
  const previous = delivery.previous && (blocked || assign.show_result_immediately)
    ? demoExamResult(snap, assign, student, orderedQuestions, delivery.previous) : null;
  const questions = blocked ? [] : orderedQuestions
    .map(
      ({
        correct_option: _c,
        accepted_answers: _aa,
        explanation: _e,
        evidence_sentence: _ev,
        audio_script: _as,
        ...rest
      }) => rest
    );

  return {
    assignment: {
      id: assign.id,
      code: assign.code,
      title: assign.title,
      type: assign.type,
      status: assign.status ?? 'published',
      folder_id: assign.folder_id ?? null,
      due_at: assign.due_at,
      closes_at: assign.closes_at,
      allow_pause: assign.allow_pause,
      time_limit_minutes: assign.time_limit_minutes,
      show_result_immediately: assign.show_result_immediately,
      max_audio_replays: assign.max_audio_replays ?? null,
      pre_read_seconds: assign.pre_read_seconds ?? null,
      listening_mask_mode: assign.listening_mask_mode ?? 'exam_standard',
      allow_student_toggle_mask: assign.allow_student_toggle_mask ?? true,
    },
    student: {
      id: student.id,
      name: student.name,
      is_test_student: isTestStu,
      isTestStudent: isTestStu,
    },
    previous_result: previous,
    attempt_block: blocked,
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
  clientAttemptId?: string | null;
  nowIsoOverride?: string;
}): StudentSubmissionResult {
  const snap = loadDemoSnapshot();
  const base = snap.assignments.find(
    (a) => a.code.toLowerCase() === params.code.trim().toLowerCase()
  );
  if (!base) throw new Error('Không tìm thấy bài tập.');

  const cleanPin = params.pin.trim().toUpperCase();
  const pinStudent = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!pinStudent) throw new Error('Mã PIN không hợp lệ.');
  const isTestStu = isTestStudentAccount(pinStudent);
  const delivery = examDelivery(snap, base, pinStudent.id);
  const { assignment: assign } = delivery;
  if (!isTestStu) {
    if ((assign.status ?? 'published') !== 'published') throw new Error('ASSIGNMENT_NOT_PUBLISHED');
    if (!delivery.assigned && !delivery.openLink) {
      throw new Error('ASSIGNMENT_NOT_ASSIGNED: Bạn không nằm trong danh sách được giao bài này.');
    }
  }
  const student = pinStudent;

  const assignQuestions = snap.questions
    .filter((q) => q.assignment_id === assign.id)
    .sort((a, b) => a.order_index - b.order_index);

  const normalizedAttemptId = params.clientAttemptId?.trim() || null;
  if (normalizedAttemptId) {
    const existingSub = snap.submissions.find(
      (s) =>
        s.student_id === student.id &&
        s.assignment_id === assign.id &&
        s.client_attempt_id === normalizedAttemptId
    );
    if (existingSub) {
      return demoExamResult(snap, assign, student, assignQuestions, existingSub);
    }
  }

  if (!isTestStu) delivery.checkAttempt();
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
    distribution_id: delivery.wave?.id,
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
    ...(normalizedAttemptId ? { client_attempt_id: normalizedAttemptId } : {}),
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
    idempotent_replay: false,
    review_items: assign.show_result_immediately ? reviewItems : [],
  };
}

export function exportDemoSnapshotJson(): string {
  return JSON.stringify(loadDemoSnapshot(), null, 2);
}

export function importDemoSnapshotJson(raw: string): WorkspaceSnapshot {
  const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
  if (!parsed || !Array.isArray(parsed.students) || !Array.isArray(parsed.assignments)) {
    throw new Error('File JSON không đúng cấu trúc dữ liệu của Fluency Coach.');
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
    paraphraseMappings: Array.isArray(parsed.paraphraseMappings) ? parsed.paraphraseMappings : [],
    vocabCards: Array.isArray(parsed.vocabCards) ? parsed.vocabCards : [],
    vocabGameSessions: Array.isArray(parsed.vocabGameSessions) ? parsed.vocabGameSessions : [],
    auditionWordAttempts: Array.isArray(parsed.auditionWordAttempts)
      ? parsed.auditionWordAttempts
      : [],
    auditionSongs: Array.isArray(parsed.auditionSongs) ? parsed.auditionSongs : [],
    auditionShopWallets:
      parsed.auditionShopWallets &&
      typeof parsed.auditionShopWallets === 'object' &&
      !Array.isArray(parsed.auditionShopWallets)
        ? parsed.auditionShopWallets
        : {},
    contentDistributions: Array.isArray(parsed.contentDistributions) ? parsed.contentDistributions : [],
    readingBooks: Array.isArray(parsed.readingBooks) ? parsed.readingBooks : [],
    readingSections: Array.isArray(parsed.readingSections) ? parsed.readingSections : [],
    readingActivities: Array.isArray(parsed.readingActivities) ? parsed.readingActivities : [],
    readingRevisions: parsed.readingRevisions ?? [],
    readingSubmissions: Array.isArray(parsed.readingSubmissions) ? parsed.readingSubmissions : [],
    classes: Array.isArray(parsed.classes) ? parsed.classes : [],
    classMembers: Array.isArray(parsed.classMembers) ? parsed.classMembers : [],
  };
  migrateDemoDelivery(normalized);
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
      .filter((s) => s.student_id === student.id && !s.distribution_id)
      .map((s) => s.assignment_id)
  );

  const isTestStu = isTestStudentAccount(student);
  const publishedAssignments: StudentHubAssignmentItem[] = snap.assignments
    .flatMap((base) => {
      if ((base.status ?? 'published') !== 'published') return [];
      const delivery = examDelivery(snap, base, student.id);
      return isTestStu || delivery.assigned || (!delivery.waveOnly && submittedAssignIds.has(base.id))
        ? [delivery.assignment] : [];
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((a) => {
      const qCount = snap.questions.filter((q) => q.assignment_id === a.id).length;
      const latestSub =
        snap.submissions
          .filter((s) => s.assignment_id === a.id && s.student_id === student.id)
          .sort((x, y) => Date.parse(y.submitted_at) - Date.parse(x.submitted_at))[0] ?? null;

      return {
        id: a.id,
        code: a.code,
        title: a.title,
        type: a.type,
        status: a.status ?? 'published',
        track: a.track ?? 'toeic',
        module_type: a.module_type ?? 'standard_exam',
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
      is_demo_account: isTestStu,
      is_test_student: isTestStu,
      isTestStudent: isTestStu,
    },
    classes,
    assignments: publishedAssignments,
    vocab_cards: vocabCards,
    pending_vocab_cards: pendingVocabCards,
    recent_game_sessions: recentSessions,
  };
}

function ensureDemoPin5678Student(snap: WorkspaceSnapshot): StudentRecord {
  const nowIso = new Date().toISOString();
  let changed = false;
  const found = snap.students.find((s) => s.pin_code.trim().toUpperCase() === '5678');
  let resolvedStudent: StudentRecord;

  if (!found) {
    resolvedStudent = {
      id: 'stu-demo-5678',
      name: 'Học sinh Demo (5678)',
      pin_code: '5678',
      current_listening: 300,
      current_reading: 260,
      target_score: 650,
      active_tracks: ['toeic'],
      track_targets: { toeic: { current_l: 300, current_r: 260, target: 650 } },
      baseline_scores: { toeic: 560 },
      current_scores: { toeic: 560 },
      is_demo_account: true,
      is_test_student: true,
      isTestStudent: true,
      created_at: nowIso,
    };
    snap.students = [...snap.students, resolvedStudent];
    changed = true;
  } else if (!found.is_demo_account || !found.is_test_student || !found.isTestStudent) {
    resolvedStudent = {
      ...found,
      is_demo_account: true,
      is_test_student: true,
      isTestStudent: true,
    };
    snap.students = snap.students.map((s) =>
      s.id === resolvedStudent.id ? resolvedStudent : s
    );
    changed = true;
  } else {
    resolvedStudent = found;
  }

  const existingWords = new Set(
    snap.vocabCards
      .filter(
        (c) => c.student_id === resolvedStudent.id && (c.status ?? 'approved') === 'approved'
      )
      .map((c) => c.word.trim().toLowerCase())
      .filter(Boolean)
  );

  if (existingWords.size < DEMO_TEST_MIN_ARCADE_WORDS) {
    const starterCards = buildDemoTestArcadeCards(resolvedStudent.id, nowIso).filter(
      (seed) => !existingWords.has(seed.word.trim().toLowerCase())
    );
    if (starterCards.length > 0) {
      snap.vocabCards = [...snap.vocabCards, ...starterCards];
      changed = true;
    }
  }

  if (changed) {
    saveDemoSnapshot(snap);
  }
  return resolvedStudent;
}

export function demoLoginStudentHub(pin: string): StudentHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (!cleanPin) {
    throw new Error('Vui lòng nhập mã PIN học sinh.');
  }
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN không chính xác. (Gợi ý Demo: 4601)');
  }
  return buildDemoStudentHubPayload(snap, student.id);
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
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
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

export function demoSaveAuditionSessionAnalytics(params: {
  pin: string;
  score: number;
  durationSeconds: number;
  accuracy: number | null;
  missedWords: string[];
  isCompleted: boolean;
  summary: AuditionSessionSummary;
  wordResults: AuditionWordAttemptPayload[];
}): VocabGameSessionRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = params.pin.trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }
  const nowIso = new Date().toISOString();
  const record: VocabGameSessionRecord = {
    id: makeId('vgs'),
    student_id: student.id,
    student_name: student.name,
    game_type: 'audition',
    score: Math.max(0, Math.round(params.score)),
    duration_seconds: Math.max(0, Math.round(params.durationSeconds)),
    accuracy:
      params.accuracy === null || Number.isNaN(params.accuracy)
        ? null
        : Number(params.accuracy.toFixed(2)),
    missed_words: Array.from(new Set(params.missedWords.filter(Boolean))),
    is_completed: params.isCompleted,
    audition_summary: params.summary,
    played_at: nowIso,
  };

  const attemptRows: AuditionWordAttemptRecord[] = (params.wordResults ?? [])
    .filter((w) => w.word.trim().length > 0)
    .map((w) => ({
      ...w,
      id: makeId('awa'),
      teacher_id: DEMO_TEACHER_ACCOUNT.id,
      student_id: student.id,
      session_id: record.id,
      word: w.word.trim(),
      word_key: w.word.trim().toLowerCase(),
      created_at: nowIso,
    }));

  snap.vocabGameSessions = [record, ...(snap.vocabGameSessions ?? [])];
  snap.auditionWordAttempts = [...attemptRows, ...(snap.auditionWordAttempts ?? [])].slice(0, 600);
  saveDemoSnapshot(snap);
  return record;
}

function aggregateDemoWordStats(
  attempts: AuditionWordAttemptRecord[],
  studentNameById?: Map<string, string>,
  includeStudentMeta = false
): AuditionWordHistoryStat[] {
  const byKey = new Map<
    string,
    {
      student_id: string;
      student_name?: string;
      word_key: string;
      word: string;
      total_attempts: number;
      clean_hits: number;
      miss_count: number;
      bad_count: number;
      wrong_key_count: number;
      wrong_keys: Set<string>;
      timingSum: number;
      timingCount: number;
      last_bucket: AuditionWordHistoryStat['last_bucket'];
      last_played_at: string;
    }
  >();

  const sorted = [...attempts].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );

  for (const row of sorted) {
    const mapKey = includeStudentMeta ? `${row.student_id}::${row.word_key}` : row.word_key;
    let cur = byKey.get(mapKey);
    if (!cur) {
      cur = {
        student_id: row.student_id,
        student_name: studentNameById?.get(row.student_id),
        word_key: row.word_key,
        word: row.word,
        total_attempts: 0,
        clean_hits: 0,
        miss_count: 0,
        bad_count: 0,
        wrong_key_count: 0,
        wrong_keys: new Set<string>(),
        timingSum: 0,
        timingCount: 0,
        last_bucket: row.mastery_bucket,
        last_played_at: row.created_at,
      };
      byKey.set(mapKey, cur);
    }
    cur.total_attempts += row.attempts_count || 1;
    cur.clean_hits += (row.perfect_count || 0) + (row.great_count || 0) + (row.cool_count || 0);
    cur.miss_count += row.miss_count || 0;
    cur.bad_count += row.bad_count || 0;
    cur.wrong_key_count += row.wrong_key_count || 0;
    for (const wk of row.wrong_keys ?? []) {
      if (wk) cur.wrong_keys.add(wk);
    }
    if (typeof row.avg_timing_offset_ms === 'number' && Number.isFinite(row.avg_timing_offset_ms)) {
      cur.timingSum += row.avg_timing_offset_ms;
      cur.timingCount += 1;
    }
  }

  return Array.from(byKey.values())
    .map((item) => ({
      word_key: item.word_key,
      word: item.word,
      total_attempts: item.total_attempts,
      clean_hits: item.clean_hits,
      miss_count: item.miss_count,
      bad_count: item.bad_count,
      wrong_key_count: item.wrong_key_count,
      wrong_keys: Array.from(item.wrong_keys),
      avg_timing_offset_ms:
        item.timingCount > 0 ? Math.round(item.timingSum / item.timingCount) : null,
      last_bucket: item.last_bucket,
      last_played_at: item.last_played_at,
      ...(includeStudentMeta
        ? { student_id: item.student_id, student_name: item.student_name }
        : {}),
    }))
    .sort(
      (a, b) =>
        b.miss_count * 4 +
        b.bad_count * 2 +
        b.wrong_key_count -
        (a.miss_count * 4 + a.bad_count * 2 + a.wrong_key_count)
    );
}

export function demoGetStudentAuditionHistory(
  pin?: string | null,
  limit = 20
): StudentAuditionHistoryPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;
  if (!student) return { sessions: [], word_stats: [] };

  const sessions = (snap.vocabGameSessions ?? [])
    .filter((s) => s.student_id === student.id && s.game_type === 'audition')
    .sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''))
    .slice(0, limit);

  const attempts = (snap.auditionWordAttempts ?? []).filter(
    (a) => a.student_id === student.id
  );

  return {
    sessions,
    word_stats: aggregateDemoWordStats(attempts),
  };
}

export function demoGetTeacherStudentAuditionAnalytics(
  studentId?: string | null,
  limit = 30
): TeacherAuditionAnalyticsPayload {
  const snap = loadDemoSnapshot();
  const nameById = new Map(snap.students.map((s) => [s.id, s.name]));
  const sessions = (snap.vocabGameSessions ?? [])
    .filter(
      (s) =>
        s.game_type === 'audition' &&
        (!studentId || s.student_id === studentId)
    )
    .sort((a, b) => (b.played_at || '').localeCompare(a.played_at || ''))
    .slice(0, limit)
    .map((s) => ({
      ...s,
      student_name: s.student_name ?? nameById.get(s.student_id) ?? 'Học sinh',
    }));

  const attempts = (snap.auditionWordAttempts ?? []).filter(
    (a) => !studentId || a.student_id === studentId
  );

  const weak_words = aggregateDemoWordStats(attempts, nameById, true).slice(0, 40);

  const chunkMap = new Map<AuditionChunkStatKind, { attempts: number; errors: number }>();
  for (const row of attempts) {
    for (const [kind, stat] of Object.entries(row.chunk_errors ?? {})) {
      const k = kind as AuditionChunkStatKind;
      if (!stat) continue;
      const cur = chunkMap.get(k) ?? { attempts: 0, errors: 0 };
      cur.attempts += stat.attempts || 0;
      cur.errors += stat.errors || 0;
      chunkMap.set(k, cur);
    }
  }
  const chunk_stats: AuditionChunkErrorStat[] = Array.from(chunkMap.entries())
    .map(([kind, st]) => ({ kind, attempts: st.attempts, errors: st.errors }))
    .sort((a, b) => b.errors - a.errors || b.attempts - a.attempts);

  return { sessions, weak_words, chunk_stats };
}

export function demoListTeacherAuditionSongs(): AuditionSongRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionSongs ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionSong(
  song: Omit<AuditionSongRecord, 'id' | 'created_at' | 'teacher_id'> & { id?: string }
): AuditionSongRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionSongs ?? [])];
  const nowIso = new Date().toISOString();
  if (song.id) {
    let updated: AuditionSongRecord | null = null;
    snap.auditionSongs = list.map((item) => {
      if (item.id === song.id) {
        updated = { ...item, ...song };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionSongRecord = {
    ...song,
    id: makeId('audsong'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionSongs = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionSong(songId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionSongs = (snap.auditionSongs ?? []).filter((s) => s.id !== songId);
  saveDemoSnapshot(snap);
}

export function demoListStudentAuditionSongs(pin?: string | null): AuditionSongRecord[] {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;
  return (snap.auditionSongs ?? [])
    .filter((s) => {
      if (s.is_active === false) return false;
      const targets = s.target_student_ids ?? [];
      if (targets.length === 0) return true;
      return student ? targets.includes(student.id) : true;
    })
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export function demoListTeacherAuditionAvatars(): AuditionAvatarAssetRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionAvatars ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionAvatar(
  avatar: Omit<AuditionAvatarAssetRecord, 'id' | 'created_at' | 'teacher_id'> & {
    id?: string;
    model_url: string;
  }
): AuditionAvatarAssetRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionAvatars ?? [])];
  const nowIso = new Date().toISOString();
  if (avatar.id) {
    let updated: AuditionAvatarAssetRecord | null = null;
    snap.auditionAvatars = list.map((item) => {
      if (item.id === avatar.id) {
        updated = { ...item, ...avatar };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionAvatarAssetRecord = {
    ...avatar,
    id: makeId('audav'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionAvatars = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionAvatar(avatarId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionAvatars = (snap.auditionAvatars ?? []).filter((a) => a.id !== avatarId);
  saveDemoSnapshot(snap);
}

export function demoListTeacherAuditionDanceClips(): AuditionDanceClipRecord[] {
  const snap = loadDemoSnapshot();
  return [...(snap.auditionDanceClips ?? [])].sort((a, b) =>
    (b.created_at || '').localeCompare(a.created_at || '')
  );
}

export function demoUpsertAuditionDanceClip(
  clip: Omit<AuditionDanceClipRecord, 'id' | 'created_at' | 'teacher_id'> & { id?: string }
): AuditionDanceClipRecord {
  const snap = loadDemoSnapshot();
  const list = [...(snap.auditionDanceClips ?? [])];
  const nowIso = new Date().toISOString();
  if (clip.id) {
    let updated: AuditionDanceClipRecord | null = null;
    snap.auditionDanceClips = list.map((item) => {
      if (item.id === clip.id) {
        updated = { ...item, ...clip };
        return updated;
      }
      return item;
    });
    if (updated) {
      saveDemoSnapshot(snap);
      return updated;
    }
  }
  const created: AuditionDanceClipRecord = {
    ...clip,
    id: makeId('auddc'),
    teacher_id: DEMO_TEACHER_ACCOUNT.id,
    created_at: nowIso,
  };
  snap.auditionDanceClips = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoDeleteAuditionDanceClip(clipId: string): void {
  const snap = loadDemoSnapshot();
  snap.auditionDanceClips = (snap.auditionDanceClips ?? []).filter((c) => c.id !== clipId);
  saveDemoSnapshot(snap);
}

export function demoGetStudentAuditionAssets(pin?: string | null): StudentAuditionAssetsPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : null;

  const avatars = (snap.auditionAvatars ?? [])
    .filter((av) => av.is_active !== false)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    .map((av) => {
      const unlocked =
        av.tier === 'basic' ||
        (student ? (av.unlocked_student_ids ?? []).includes(student.id) : false);
      return {
        ...av,
        is_unlocked: unlocked,
        model_url: unlocked ? av.model_url : null,
      };
    });

  const dance_clips = (snap.auditionDanceClips ?? [])
    .filter((dc) => dc.is_active !== false)
    .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  return { avatars, dance_clips };
}

function getDemoShopWalletKey(snap: WorkspaceSnapshot, pin: string): string {
  const cleanPin = String(pin ?? '').trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = cleanPin
    ? snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin)
    : snap.students[0];
  return student?.id ?? (cleanPin || 'demo-default');
}

interface DemoStoredWallet {
  coinsBalance: number;
  lifetimeCoinsEarned: number;
  ownedItemIds: string[];
  equippedAvatarId: string | null;
  equippedAccessories: AuditionEquippedAccessoriesMap;
  dailyCapDate: string;
  dailySrsEarned: number;
  dailyGameEarned: number;
  dailySrsCardIds: string[];
  studyStreakDays: number;
  lastStreakDate: string;
}

function toPublicShopState(w: DemoStoredWallet): StudentAuditionShopState {
  return {
    coinsBalance: w.coinsBalance,
    lifetimeCoinsEarned: w.lifetimeCoinsEarned,
    ownedItemIds: [...w.ownedItemIds],
    equippedAvatarId: w.equippedAvatarId ?? null,
    equippedAccessories: { ...(w.equippedAccessories ?? {}) },
    dailyCapDate: w.dailyCapDate,
    dailySrsEarned: w.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: w.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: w.studyStreakDays,
  };
}

function ensureDemoShopWallet(
  snap: WorkspaceSnapshot,
  walletKey: string
): DemoStoredWallet {
  if (!snap.auditionShopWallets) {
    snap.auditionShopWallets = {};
  }
  const today = getVietnamDateKey();
  const existing = snap.auditionShopWallets[walletKey];
  if (existing) {
    const rolled: DemoStoredWallet = {
      coinsBalance: existing.coinsBalance,
      lifetimeCoinsEarned: existing.lifetimeCoinsEarned,
      ownedItemIds: [...existing.ownedItemIds],
      equippedAvatarId: existing.equippedAvatarId ?? null,
      equippedAccessories: { ...(existing.equippedAccessories ?? {}) },
      dailyCapDate: existing.dailyCapDate || today,
      dailySrsEarned: existing.dailyCapDate === today ? (existing.dailySrsEarned ?? 0) : 0,
      dailyGameEarned: existing.dailyCapDate === today ? (existing.dailyGameEarned ?? 0) : 0,
      dailySrsCardIds:
        existing.dailyCapDate === today ? [...(existing.dailySrsCardIds ?? [])] : [],
      studyStreakDays: existing.studyStreakDays ?? 0,
      lastStreakDate: existing.lastStreakDate ?? '',
    };
    if (existing.dailyCapDate !== today) {
      snap.auditionShopWallets[walletKey] = rolled;
      saveDemoSnapshot(snap);
    }
    return rolled;
  }
  const starterTotal = VOCAB_STAR_STARTER_GIFT + VOCAB_STAR_RETRO_CAP; // 190 ★ (cannot buy cheapest 350 ★ item)
  const created: DemoStoredWallet = {
    coinsBalance: starterTotal,
    lifetimeCoinsEarned: starterTotal,
    ownedItemIds: [],
    equippedAvatarId: null,
    equippedAccessories: {},
    dailyCapDate: today,
    dailySrsEarned: 0,
    dailyGameEarned: 0,
    dailySrsCardIds: [],
    studyStreakDays: 0,
    lastStreakDate: '',
  };
  snap.auditionShopWallets[walletKey] = created;
  saveDemoSnapshot(snap);
  return created;
}

function maybeApplyDemoStreak(wallet: DemoStoredWallet): number {
  const today = getVietnamDateKey();
  if (wallet.lastStreakDate === today) return 0;
  if (wallet.dailySrsEarned + wallet.dailyGameEarned < STREAK_DAILY_THRESHOLD_STARS) {
    return 0;
  }
  const yesterday = getVietnamDateKey(new Date(Date.now() - 86_400_000));
  const nextStreak =
    wallet.lastStreakDate === yesterday ? (wallet.studyStreakDays || 0) + 1 : 1;
  const bonus = computeStreakMilestoneBonus(nextStreak);
  wallet.studyStreakDays = nextStreak;
  wallet.lastStreakDate = today;
  wallet.coinsBalance += bonus;
  wallet.lifetimeCoinsEarned += bonus;
  return bonus;
}

export function demoGetStudentAuditionShopState(pin: string): StudentAuditionShopState {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  return toPublicShopState(ensureDemoShopWallet(snap, key));
}

export function demoPurchaseAuditionShopItem(
  itemId: string,
  pin: string
): { wallet: StudentAuditionShopState; pricePaid: number; alreadyOwned?: boolean } {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);

  const builtIn = getAuditionShopItemById(itemId);
  const teacherAvatar = !builtIn
    ? (snap.auditionAvatars ?? []).find((a) => a.id === itemId && a.is_active !== false && a.tier === 'shop_premium')
    : undefined;
  const price = builtIn?.priceCoins ?? teacherAvatar?.price_coins ?? null;
  if (price === null) {
    throw new Error('Vật phẩm không tồn tại hoặc chưa mở bán.');
  }

  if (wallet.ownedItemIds.includes(itemId)) {
    return { wallet: toPublicShopState(wallet), pricePaid: 0, alreadyOwned: true };
  }
  if (wallet.coinsBalance < price) {
    throw new Error(
      `Không đủ Sao Từ Vựng để mua vật phẩm này (cần ${price} ★, hiện có ${wallet.coinsBalance} ★).`
    );
  }

  wallet.coinsBalance -= price;
  wallet.ownedItemIds = [...wallet.ownedItemIds, itemId];
  snap.auditionShopWallets![key] = wallet;

  if (teacherAvatar) {
    snap.auditionAvatars = (snap.auditionAvatars ?? []).map((a) =>
      a.id === teacherAvatar.id
        ? {
            ...a,
            unlocked_student_ids: Array.from(new Set([...(a.unlocked_student_ids ?? []), key])),
          }
        : a
    );
  }
  saveDemoSnapshot(snap);
  return {
    wallet: toPublicShopState(wallet),
    pricePaid: price,
    alreadyOwned: false,
  };
}

export function demoEquipAuditionShopItems(
  params: {
    equippedAvatarId: string | null;
    equippedAccessories: AuditionEquippedAccessoriesMap;
  },
  pin: string
): StudentAuditionShopState {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const owned = new Set(wallet.ownedItemIds);
  const cleanAccessories: AuditionEquippedAccessoriesMap = {};

  for (const slot of ['head', 'back', 'hand', 'aura'] as const) {
    const id = params.equippedAccessories[slot];
    if (id) {
      if (!owned.has(id)) {
        throw new Error(`Bạn chưa sở hữu vật phẩm ${id}.`);
      }
      cleanAccessories[slot] = id;
    }
  }

  wallet.equippedAvatarId = params.equippedAvatarId || null;
  wallet.equippedAccessories = cleanAccessories;
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);
  return toPublicShopState(wallet);
}

export function demoAwardAuditionMatchCoins(
  params: {
    score: number;
    accuracy: number;
    isCompleted: boolean;
    beatRival: boolean;
    maxCombo: number;
    promptMode?: AuditionPromptRecallMode;
  },
  pin: string
): VocabStarAwardResult & { coinsAwarded: number } {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const remaining = Math.max(0, DAILY_GAME_STAR_CAP - wallet.dailyGameEarned);
  const reward = computeAuditionMatchCoinReward({
    ...params,
    dailyGameEarned: wallet.dailyGameEarned,
  });

  let reason: string | null = null;
  let cappedOut = false;
  if (!params.isCompleted) reason = 'incomplete';
  else if (params.accuracy < MIN_STAR_ACCURACY_PCT) reason = 'low_accuracy';
  else if (remaining <= 0) {
    reason = 'daily_cap';
    cappedOut = true;
  } else if (reward >= remaining) {
    cappedOut = true;
    reason = 'daily_cap';
  }

  let streakBonus = 0;
  if (reward > 0) {
    wallet.coinsBalance += reward;
    wallet.lifetimeCoinsEarned += reward;
    wallet.dailyGameEarned += reward;
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    coinsAwarded: reward,
    awarded: reward,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut,
    reason,
  };
}

export function demoAwardVocabSrsStars(
  params: {
    cardId: string;
    gradeChoice: VocabSrsGradeChoice;
    typedCorrect?: boolean;
  },
  pin: string
): VocabStarAwardResult {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);
  const alreadyRewarded = wallet.dailySrsCardIds.includes(params.cardId);

  const calc = computeVocabSrsStarReward({
    gradeChoice: params.gradeChoice,
    typedCorrect: params.typedCorrect,
    alreadyRewardedToday: alreadyRewarded,
    dailySrsEarned: wallet.dailySrsEarned,
  });

  let streakBonus = 0;
  if (calc.awarded > 0) {
    wallet.coinsBalance += calc.awarded;
    wallet.lifetimeCoinsEarned += calc.awarded;
    wallet.dailySrsEarned += calc.awarded;
    wallet.dailySrsCardIds = [...wallet.dailySrsCardIds, params.cardId];
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    awarded: calc.awarded,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut: calc.cappedOut,
    reason: calc.reason ?? null,
  };
}

export function demoAwardVocabGameStars(
  params: {
    gameType: VocabArcadeNonAuditionGame;
    accuracy: number | null;
    durationSeconds: number;
    sourceMode?: 'due_or_weak' | 'all';
  },
  pin: string
): VocabStarAwardResult {
  const snap = loadDemoSnapshot();
  const key = getDemoShopWalletKey(snap, pin);
  const wallet = ensureDemoShopWallet(snap, key);

  const calc = computeVocabArcadeGameStarReward({
    ...params,
    dailyGameEarned: wallet.dailyGameEarned,
  });

  let streakBonus = 0;
  if (calc.awarded > 0) {
    wallet.coinsBalance += calc.awarded;
    wallet.lifetimeCoinsEarned += calc.awarded;
    wallet.dailyGameEarned += calc.awarded;
    streakBonus = maybeApplyDemoStreak(wallet);
  }
  snap.auditionShopWallets![key] = wallet;
  saveDemoSnapshot(snap);

  return {
    awarded: calc.awarded,
    streakBonus,
    coinsBalance: wallet.coinsBalance,
    lifetimeCoinsEarned: wallet.lifetimeCoinsEarned,
    dailySrsEarned: wallet.dailySrsEarned,
    dailySrsCap: DAILY_SRS_STAR_CAP,
    dailyGameEarned: wallet.dailyGameEarned,
    dailyGameCap: DAILY_GAME_STAR_CAP,
    studyStreakDays: wallet.studyStreakDays,
    cappedOut: calc.cappedOut,
    reason: calc.reason ?? null,
  };
}

export function demoGetStudentVocabDeck(
  pin: string,
  studentId?: string | null
): StudentVocabDeckPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  if (isDemoUnlockPin(cleanPin)) {
    ensureDemoPin5678Student(snap);
  }
  const student = studentId
    ? snap.students.find((s) => s.id === studentId && s.pin_code.trim().toUpperCase() === cleanPin)
    : snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);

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
  nextReviewAt: string,
  telemetry?: VocabCardDirectionalTelemetryInput
): VocabCardRecord {
  const snap = loadDemoSnapshot();
  const cleanPin = pin.trim().toUpperCase();
  const card = snap.vocabCards.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy thẻ từ vựng.');
  const student = snap.students.find(
    (s) => s.id === card.student_id && s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!student) throw new Error('Mã PIN không hợp lệ.');

  const clampedMastery = Math.max(0, Math.min(5, masteryLevel));
  const dir: 'en_to_vi' | 'vi_to_en' =
    telemetry?.direction === 'vi_to_en' || telemetry?.direction === 'vi_media_to_en'
      ? 'vi_to_en'
      : 'en_to_vi';
  const isCorrect =
    typeof telemetry?.isCorrect === 'boolean'
      ? telemetry.isCorrect
      : telemetry?.gradeChoice === 'good' || telemetry?.gradeChoice === 'easy'
        ? true
        : telemetry?.gradeChoice === 'forgot' || telemetry?.gradeChoice === 'hard'
          ? false
          : clampedMastery >= 2;

  const updated: VocabCardRecord = {
    ...card,
    mastery_level: clampedMastery,
    next_review_at: nextReviewAt,
    en_to_vi_correct:
      (card.en_to_vi_correct ?? 0) + (dir === 'en_to_vi' && isCorrect ? 1 : 0),
    en_to_vi_wrong:
      (card.en_to_vi_wrong ?? 0) + (dir === 'en_to_vi' && !isCorrect ? 1 : 0),
    vi_to_en_correct:
      (card.vi_to_en_correct ?? 0) + (dir === 'vi_to_en' && isCorrect ? 1 : 0),
    vi_to_en_wrong:
      (card.vi_to_en_wrong ?? 0) + (dir === 'vi_to_en' && !isCorrect ? 1 : 0),
    last_review_direction: dir,
    last_reviewed_at: new Date().toISOString(),
  };
  snap.vocabCards = snap.vocabCards.map((c) => (c.id === cardId ? updated : c));
  saveDemoSnapshot(snap);
  return updated;
}

export function demoFetchTeacherPedagogySettings(): {
  mastery_streak_threshold: ErrorMasteryThreshold;
} {
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoSaveTeacherPedagogySettings(
  threshold: ErrorMasteryThreshold
): { mastery_streak_threshold: ErrorMasteryThreshold } {
  setErrorMasteryThreshold(threshold);
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoFetchStudentPedagogySettings(): {
  mastery_streak_threshold: ErrorMasteryThreshold;
} {
  return {
    mastery_streak_threshold: getErrorMasteryThreshold(),
  };
}

export function demoSaveStudentVocabStudyDirection(direction: VocabStudyDirection): void {
  saveStudyDirection(direction);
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

export function demoGetStudentReadingBooks(pin: string): StudentReadingBookSummary[] {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
  );

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const isTestStu = Boolean(student.is_test_student || student.is_demo_account);
  const allSubs = (snap.readingSubmissions ?? []).filter((sub) => sub.student_id === student.id);
  const submittedBookIds = new Set(allSubs.map((sub) => sub.book_id));
  const books = (snap.readingBooks ?? []).filter(
    (b) =>
      b.status === 'published' &&
      (isWorksheetBook(b) || b.wave_only || studentWave(snap, 'reading', b.id, student.id).managed
        ? canAccessDemoWorksheet(snap, b, student.id)
        : isTestStu || isBookAssignedToStudent(b, student.id, submittedBookIds))
  );
  const allSections = snap.readingSections ?? [];

  return books.map((book) => {
    const bSections = allSections
      .filter((s) => s.book_id === book.id && (!isWorksheetBook(book) || s.is_unlocked !== false))
      .sort((a, b) => a.sort_order - b.sort_order);
    const visibleIds = new Set(bSections.map(s => s.id));
    const bSubs = allSubs.filter((sub) => visibleIds.has(sub.section_id));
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
        .toSorted((a, b) =>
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
      book: { ...book, assigned_student_ids: [student.id] },
      due_at: studentWave(snap, 'reading', book.id, student.id).wave?.due_at,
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
        grading_status: sub.grading_status,
        auto_score: sub.auto_score,
        auto_total: sub.auto_total,
        time_spent_seconds: sub.time_spent_seconds,
        reading_duration_seconds: sub.reading_duration_seconds ?? 0,
        reading_wpm: sub.reading_wpm ?? 0,
        submitted_at: sub.submitted_at,
        reviewed_at: sub.reviewed_at,
      })),
    };
  });
}

export function demoGetReadingBookDetail(
  pin: string,
  bookId: string
): StudentReadingBookDetailPayload {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === pin.trim().toUpperCase()
  );

  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = (snap.readingBooks ?? []).find((b) => b.id === bookId);
  if (!book || book.status !== 'published' ||
      ((isWorksheetBook(book) || book.wave_only || studentWave(snap, 'reading', book.id, student.id).managed) && !canAccessDemoWorksheet(snap, book, student.id))) {
    throw new Error('Không tìm thấy cuốn sách hoặc sách chưa được mở.');
  }

  const sections = (snap.readingSections ?? [])
    .filter((s) => s.book_id === book.id)
    .sort((a, b) => a.sort_order - b.sort_order);

  const sectionIds = new Set(sections.map((s) => s.id));
  const submissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id === book.id && sub.student_id === student.id
  );

  const submittedSecIds = new Set(
    submissions
      .filter((sub) => sub.status === 'submitted' || sub.status === 'reviewed')
      .map((sub) => sub.section_id)
  );
  const reviewedSecIds = new Set(
    submissions
      .filter(
        (sub) =>
          sub.status === 'reviewed' || sub.grading_status === 'teacher_graded'
      )
      .map((sub) => sub.section_id)
  );

  const rawActivities = (snap.readingActivities ?? [])
    .filter((a) => sectionIds.has(a.section_id))
    .sort((a, b) => a.sort_order - b.sort_order);

  const activities: ReadingActivityRecord[] = rawActivities.map((act) => {
    const isManual = isManualReadingGradingMode(act.grading_mode);
    const hasKey =
      !isManual &&
      act.answer_key !== null &&
      act.answer_key !== undefined &&
      (Array.isArray(act.answer_key)
        ? act.answer_key.length > 0
        : Object.keys(act.answer_key).length > 0);
    const isSecSubmitted = submittedSecIds.has(act.section_id);
    const isSecReviewed = reviewedSecIds.has(act.section_id);
    const canRevealKey =
      !isManual && (book.show_answers_after_submit ?? true) && isSecSubmitted;
    const canRevealManualRef =
      isSecSubmitted &&
      (Boolean(act.allow_student_reference) || isSecReviewed);
    const maskedPayload =
      act.activity_type === 'multi_select' && !canRevealKey
        ? maskMultiSelectPayloadForPreSubmit(act.payload as MultiSelectPayload)
        : isWorksheetBook(book) && act.activity_type === 'short_answer' &&
          !(isSecSubmitted && isSecReviewed && (book.show_answers_after_submit ?? true))
          ? { ...act.payload, questions: (act.payload as ShortAnswerPayload).questions?.map(
              ({ sample_answer: _sample, ...question }) => question
            ) }
          : act.payload;

    return {
      ...act,
      payload: maskedPayload,
      has_answer_key: hasKey,
      answer_key: canRevealKey ? act.answer_key : null,
      item_explanations: canRevealKey ? act.item_explanations ?? {} : {},
      possible_answers: canRevealManualRef ? act.possible_answers ?? null : null,
      teacher_reference: canRevealManualRef ? act.teacher_reference ?? null : null,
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
  expectedVersion?: string | null;
  pin: string;
  bookId: string;
  sectionId: string;
  answers: Record<string, ReadingStudentActivityAnswer>;
  status: 'in_progress' | 'submitted';
  timeSpentSeconds: number;
  readingDurationSeconds?: number;
  readingWpm?: number;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === params.pin.trim().toUpperCase()
  );
  if (!student) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const book = snap.readingBooks?.find(b => b.id === params.bookId);
  if (book && (isWorksheetBook(book) || book.wave_only || studentWave(snap, 'reading', book.id, student.id).managed) && !canAccessDemoWorksheet(snap, book, student.id)) {
    throw new Error('Phiếu này chưa được giao cho bạn.');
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
  if (params.status === 'submitted' && firstMissingCorrection(secActivities, params.answers)) {
    throw new Error('Em cần viết lại các câu đã chọn False trước khi nộp bài.');
  }
  const evalRes = evaluateReadingSection(secActivities, params.answers);

  const existingList = snap.readingSubmissions ?? [];
  const existing = existingList.find(
    (sub) => sub.student_id === student.id && sub.section_id === params.sectionId
  );

  const version = existing && (existing.status !== 'in_progress' || existing.submitted_at)
    ? existing.updated_at ?? existing.submitted_at ?? null : null;
  if (params.status === 'submitted' && params.expectedVersion !== undefined && params.expectedVersion !== version) {
    throw new Error('Bài đã thay đổi ở phiên khác. Hãy tải lại và kiểm tra trước khi nộp.');
  }
  if (params.status === 'in_progress' && existing && (
    existing.status !== 'in_progress' || existing.submitted_at || existing.teacher_reviewed_at ||
    existing.reviewed_at || existing.grading_status === 'teacher_graded'
  )) {
    throw new Error('Bài đã được nộp. Bản nháp này chưa được lưu lên máy chủ.');
  }

  const incomingDuration = Math.max(0, Math.round(params.readingDurationSeconds ?? 0));
  const computedWpm =
    (section.word_count ?? 0) > 0 && incomingDuration >= 5
      ? calculateReadingWpm(section.word_count ?? 0, incomingDuration)
      : Math.min(1200, Math.max(0, Math.round(params.readingWpm ?? 0)));
  const resolvedDuration =
    incomingDuration > 0 ? incomingDuration : existing?.reading_duration_seconds ?? 0;
  const resolvedWpm =
    incomingDuration > 0 && computedWpm > 0
      ? computedWpm
      : computedWpm > 0 && (existing?.reading_wpm ?? 0) === 0
        ? computedWpm
        : existing?.reading_wpm ?? 0;

  const nowIso = new Date(Math.max(Date.now(), (Date.parse(version ?? '') || 0) + 1)).toISOString();
  const nextGradingStatus: ReadingSubmissionGradingStatus =
    evalRes.hasManualReviewItems ? 'pending_review' : 'auto_graded';
  const existingRedoRequired = Boolean(
    existing?.teacher_item_notes &&
      typeof existing.teacher_item_notes === 'object' &&
      (existing.teacher_item_notes as Record<string, unknown>).__meta_workflow &&
      ((existing.teacher_item_notes as Record<string, { redo_required?: boolean }>).__meta_workflow?.redo_required === true)
  );
  // Adding evidence to an existing answer is not a new graded attempt.
  const serialize = (value: unknown) =>
    JSON.stringify(value, (_, field) => field && typeof field === 'object' && !Array.isArray(field)
      ? Object.fromEntries(Object.entries(field).sort(([a], [b]) => a.localeCompare(b))) : field);
  const gradedAnswers = (values: ReadingSubmissionRecord['answers']) =>
    serialize(Object.fromEntries(Object.entries(values).filter(([key]) => !key.startsWith('__ms_remediation__'))));
  const revised = existing && params.status === 'submitted' &&
    (existing.status !== 'in_progress' || existing.submitted_at) &&
    (gradedAnswers(existing.answers) !== gradedAnswers(params.answers) ||
      (existing.status === 'reviewed' && existingRedoRequired));
  const retainedNotes: ReadingSubmissionRecord['teacher_item_notes'] = {};
  const retainedGrades: NonNullable<ReadingSubmissionRecord['manual_evaluations']> = {};
  if (revised) {
    snap.readingRevisions = [...(snap.readingRevisions ?? []), existing];
    if (existingRedoRequired) retainedNotes.__meta_workflow = existing.teacher_item_notes.__meta_workflow;
    for (const [id, answer] of Object.entries(params.answers)) {
      if (id.startsWith('__') || serialize(answer) !== serialize(existing.answers[id])) continue;
      const grade = existing.manual_evaluations?.[id];
      if (grade) retainedGrades[id] = grade;
      for (const [key, note] of Object.entries(existing.teacher_item_notes ?? {})) {
        if (key === id || key === '__graded_ex__' + id || key.startsWith('__q__' + id + '__')) retainedNotes[key] = note;
      }
    }
  }
  const preserveReviewed = existing && !revised &&
    (existing.status === 'reviewed' || existing.grading_status === 'teacher_graded');
  const saved: ReadingSubmissionRecord = existing
    ? {
        ...existing,
        ...(revised ? {
          reviewed_at: null, teacher_reviewed_at: null,
          teacher_feedback: null, manual_evaluations: retainedGrades, teacher_item_notes: retainedNotes,
        } : {}),
        answers: params.answers,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        status: preserveReviewed ? existing.status : params.status,
        grading_status: preserveReviewed
          ? existing.grading_status ?? 'teacher_graded'
          : params.status === 'submitted'
            ? existingRedoRequired ? 'pending_review' : nextGradingStatus
            : existing.grading_status ?? 'auto_graded',
        time_spent_seconds: Math.max(existing.time_spent_seconds ?? 0, params.timeSpentSeconds),
        reading_duration_seconds: resolvedDuration,
        reading_wpm: resolvedWpm,
        submitted_at:
          !preserveReviewed && params.status === 'submitted'
            ? nowIso
            : existing.submitted_at,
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
        grading_status: nextGradingStatus,
        manual_evaluations: {},
        time_spent_seconds: Math.max(0, params.timeSpentSeconds),
        reading_duration_seconds: resolvedDuration,
        reading_wpm: resolvedWpm,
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

export function demoBulkApproveMatchedPendingCards(studentId?: string | null,cardIds?: readonly string[]): {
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
    if (cardIds && !cardIds.includes(c.id)) return c;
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
  targetBookId?: string | null,
  options?: {
    mergeMode?: 'append' | 'replace';
    worksheet?: WorksheetTarget;
    contentKind?: 'reading_book' | 'worksheet';
  }
): {
  book: ReadingBookRecord;
  sectionsAdded: number;
  activitiesAdded: number;
  firstSectionId: string | null;
} {
  const snap = loadDemoSnapshot();
  const books = snap.readingBooks ?? [];
  let sections = snap.readingSections ?? [];
  let activities = snap.readingActivities ?? [];
  let submissions = snap.readingSubmissions ?? [];

  let book: ReadingBookRecord;
  let baseSortOrder = 0;

  if (targetBookId) {
    const existing = books.find((b) => b.id === targetBookId);
    if (!existing) {
      throw new Error('Không tìm thấy cuốn sách đích để thêm chương mới.');
    }
    book = existing;
    if (options?.mergeMode === 'replace') {
      const removedSecIds = new Set(
        sections.filter((s) => s.book_id === existing.id).map((s) => s.id)
      );
      sections = sections.filter((s) => s.book_id !== existing.id);
      activities = activities.filter((a) => !removedSecIds.has(a.section_id));
      submissions = submissions.filter((sub) => !removedSecIds.has(sub.section_id));
      baseSortOrder = 0;
    } else {
      const existingBookSecs = sections.filter((s) => s.book_id === existing.id);
      baseSortOrder = existingBookSecs.reduce(
        (max, s) => Math.max(max, s.sort_order),
        0
      );
    }
  } else {
    const isWorksheetDraft = options?.contentKind === 'worksheet' || Boolean(options?.worksheet);
    book = {
      id: makeId('rb'),
      title: draft.title.trim() || (isWorksheetDraft ? 'Phiếu bài tập mới' : 'Sách Đọc mở rộng mới'),
      level: draft.level.trim() || (isWorksheetDraft ? null : 'Graded Reader • A2 / B1'),
      description: draft.description.trim() || null,
      cover_url: draft.cover_url?.trim() || null,
      status: 'draft',
      show_answers_after_submit: true,
      worksheet_class_id: options?.worksheet?.classId,
      content_kind: options?.contentKind ?? (options?.worksheet ? 'worksheet' : 'reading_book'),
      assigned_student_ids: options?.worksheet?.studentIds ?? [],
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
      content_markdown: secDraft.content_markdown ?? null,
      word_count: secDraft.word_count ?? 0,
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
        item_explanations: actDraft.item_explanations ?? {},
      });
    });
  });

  snap.readingSections = [...sections, ...newSections];
  snap.readingActivities = [...activities, ...newActivities];
  snap.readingSubmissions = submissions;
  saveDemoSnapshot(snap);

  return {
    book,
    sectionsAdded: newSections.length,
    activitiesAdded: newActivities.length,
    firstSectionId: newSections[0]?.id ?? null,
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
    author: book.author?.trim() || null,
    level: book.level ?? null,
    description: book.description ?? null,
    cover_url: book.cover_url ?? null,
    story_scene_url: book.story_scene_url?.trim() || null,
    story_scene_layers: book.story_scene_layers ?? null,
    audio_url: book.audio_url ?? null,
    status: book.status,
    show_answers_after_submit: book.show_answers_after_submit ?? true,
    assigned_student_ids: book.assigned_student_ids ?? [],
    created_at: new Date().toISOString(),
  };
  snap.readingBooks = [created, ...list];
  saveDemoSnapshot(snap);
  return created;
}

export function demoUpdateReadingBookAssignedStudents(
  bookId: string,
  assignedStudentIds: string[]
): ReadingBookRecord {
  const snap = loadDemoSnapshot();
  const cleanIds = Array.from(
    new Set(assignedStudentIds.map((id) => id.trim()).filter(Boolean))
  );
  const list = snap.readingBooks ?? [];
  const prev = list.find((b) => b.id === bookId);
  if (!prev) {
    throw new Error('Không tìm thấy sách đọc mở rộng trong dữ liệu demo.');
  }
  const updated: ReadingBookRecord = {
    ...prev,
    assigned_student_ids: cleanIds,
  };
  snap.readingBooks = list.map((b) => (b.id === bookId ? updated : b));
  saveDemoSnapshot(snap);
  return updated;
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
  const maxSort = list
    .filter((s) => s.book_id === section.book_id)
    .reduce((mx, s) => Math.max(mx, s.sort_order), 0);
  const created: ReadingSectionRecord = {
    id: section.id || makeId('rs'),
    book_id: section.book_id,
    category: section.category,
    title: section.title.trim(),
    sort_order:
      section.sort_order && section.sort_order > 0 ? section.sort_order : maxSort + 1,
    is_unlocked: section.is_unlocked,
    content_markdown: section.content_markdown ?? null,
    word_count: section.word_count ?? 0,
    audio_url: section.audio_url ?? null,
    audio_start_sec: section.audio_start_sec ?? null,
    audio_end_sec: section.audio_end_sec ?? null,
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

export function demoDeleteAllBookSections(bookId: string): void {
  const snap = loadDemoSnapshot();
  const removedSecIds = new Set(
    (snap.readingSections ?? []).filter((s) => s.book_id === bookId).map((s) => s.id)
  );
  snap.readingSections = (snap.readingSections ?? []).filter(
    (s) => s.book_id !== bookId
  );
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !removedSecIds.has(a.section_id)
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (sub) => sub.book_id !== bookId && !removedSecIds.has(sub.section_id)
  );
  saveDemoSnapshot(snap);
}

export function demoReorderReadingSections(
  bookId: string,
  orderedSectionIds: string[]
): void {
  const snap = loadDemoSnapshot();
  const orderMap = new Map(orderedSectionIds.map((id, idx) => [id, idx + 1]));
  snap.readingSections = (snap.readingSections ?? []).map((sec) => {
    if (sec.book_id !== bookId) return sec;
    const nextOrder = orderMap.get(sec.id);
    return nextOrder !== undefined ? { ...sec, sort_order: nextOrder } : sec;
  });
  saveDemoSnapshot(snap);
}

export function demoSafeDeleteReadingSections(
  bookId: string,
  candidateSectionIds: string[]
): { deletedCount: number; skippedProtectedCount: number; remainingCount: number } {
  const snap = loadDemoSnapshot();
  const subs = snap.readingSubmissions ?? [];
  const protectedIds = new Set(
    subs.filter((s) => s.book_id === bookId).map((s) => s.section_id)
  );
  const candidateSet = new Set(candidateSectionIds);
  const safeDeleteSet = new Set<string>();
  let skippedProtectedCount = 0;

  for (const id of candidateSet) {
    if (protectedIds.has(id)) {
      skippedProtectedCount += 1;
    } else {
      safeDeleteSet.add(id);
    }
  }

  let deletedCount = 0;
  const remainingSections = (snap.readingSections ?? [])
    .filter((s) => {
      if (s.book_id === bookId && safeDeleteSet.has(s.id)) {
        deletedCount += 1;
        return false;
      }
      return true;
    })
    .sort((a, b) => a.sort_order - b.sort_order);

  let seq = 1;
  snap.readingSections = remainingSections.map((s) =>
    s.book_id === bookId ? { ...s, sort_order: seq++ } : s
  );
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => !safeDeleteSet.has(a.section_id)
  );
  saveDemoSnapshot(snap);

  return {
    deletedCount,
    skippedProtectedCount,
    remainingCount: (snap.readingSections ?? []).filter((s) => s.book_id === bookId)
      .length,
  };
}

export function demoSafeMoveReadingSectionsToNewBook(
  sourceBookId: string,
  candidateSectionIds: string[],
  newBookTitle: string
): { newBook: ReadingBookRecord; movedCount: number; skippedProtectedCount: number } {
  const snap = loadDemoSnapshot();
  const subs = snap.readingSubmissions ?? [];
  const protectedIds = new Set(
    subs.filter((s) => s.book_id === sourceBookId).map((s) => s.section_id)
  );

  const uniqueCandidates = Array.from(new Set(candidateSectionIds));
  const safeSet = new Set<string>();
  let skippedProtectedCount = 0;
  for (const id of uniqueCandidates) {
    if (protectedIds.has(id)) {
      skippedProtectedCount += 1;
    } else {
      safeSet.add(id);
    }
  }

  const targetSecs = (snap.readingSections ?? [])
    .filter((s) => s.book_id === sourceBookId && safeSet.has(s.id))
    .sort((a, b) => a.sort_order - b.sort_order);

  if (targetSecs.length === 0) {
    throw new Error('Không có mục nào chưa có bài làm để tách sang sách mới.');
  }

  const newBook: ReadingBookRecord = {
    id: `rb-${Date.now().toString(36)}`,
    title: newBookTitle.trim() || 'Sách tách từ bản nhập nhầm',
    level: 'Graded Reader • A2 / B1',
    description: null,
    cover_url: null,
    status: 'draft',
    show_answers_after_submit: true,
    assigned_student_ids: [],
    created_at: new Date().toISOString(),
  };

  let movedOrder = 1;
  let sourceOrder = 1;
  snap.readingSections = (snap.readingSections ?? [])
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((sec) => {
      if (sec.book_id !== sourceBookId) return sec;
      if (safeSet.has(sec.id)) {
        return { ...sec, book_id: newBook.id, sort_order: movedOrder++ };
      }
      return { ...sec, sort_order: sourceOrder++ };
    });

  snap.readingBooks = [...(snap.readingBooks ?? []), newBook];
  saveDemoSnapshot(snap);

  return {
    newBook,
    movedCount: targetSecs.length,
    skippedProtectedCount,
  };
}

export function demoUpsertReadingActivity(
  activity: Omit<ReadingActivityRecord, 'id'> & { id?: string }
): ReadingActivityRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingActivities ?? [];
  let saved: ReadingActivityRecord;

  if (activity.id && list.some((a) => a.id === activity.id)) {
    const prev = list.find((a) => a.id === activity.id)!;
    saved = {
      ...prev,
      ...activity,
      id: prev.id,
    };
    snap.readingActivities = list.map((a) => (a.id === prev.id ? saved : a));
  } else {
    const nextSort =
      activity.sort_order ??
      list
        .filter((a) => a.section_id === activity.section_id)
        .reduce((mx, a) => Math.max(mx, a.sort_order), 0) + 1;
    saved = {
      id: activity.id || makeId('ra'),
      section_id: activity.section_id,
      sort_order: nextSort,
      title: activity.title ?? null,
      instruction: activity.instruction.trim() || 'Answer the questions below.',
      activity_type: activity.activity_type,
      grading_mode: activity.grading_mode,
      payload: activity.payload,
      answer_key: activity.answer_key ?? null,
      item_explanations: activity.item_explanations ?? {},
      possible_answers: activity.possible_answers ?? null,
      teacher_reference: activity.teacher_reference ?? null,
      allow_student_reference: Boolean(activity.allow_student_reference),
    };
    snap.readingActivities = [...list, saved];
  }

  const secActivities = snap.readingActivities.filter(
    (a) => a.section_id === saved.section_id
  );
  snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
    if (sub.section_id !== saved.section_id) return sub;
    const evalRes = evaluateReadingSection(secActivities, sub.answers);
    return {
      ...sub,
      auto_score: evalRes.autoScore,
      auto_total: evalRes.autoTotal,
    };
  });

  saveDemoSnapshot(snap);
  return saved;
}

export function demoDeleteReadingActivity(activityId: string): void {
  const snap = loadDemoSnapshot();
  const target = (snap.readingActivities ?? []).find((a) => a.id === activityId);
  snap.readingActivities = (snap.readingActivities ?? []).filter(
    (a) => a.id !== activityId
  );

  if (target) {
    const secActivities = snap.readingActivities.filter(
      (a) => a.section_id === target.section_id
    );
    snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
      if (sub.section_id !== target.section_id) return sub;
      const evalRes = evaluateReadingSection(secActivities, sub.answers);
      return {
        ...sub,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
      };
    });
  }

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

export function demoBulkApplyReadingAnswerKeys(params: {
  bookId: string;
  items: Array<{
    action: 'update_existing' | 'scaffold_new' | 'skip';
    target_section_id?: string | null;
    target_activity_id?: string | null;
    new_section_title?: string;
    new_section_category?: ReadingSectionCategory;
    title?: string | null;
    instruction?: string;
    activity_type?: ReadingActivityType;
    grading_mode: ReadingGradingMode;
    payload?: ReadingActivityPayload;
    answer_key?: ReadingAnswerKey;
    item_explanations?: Record<string, string>;
    possible_answers?: ReadingPossibleAnswersRef | null;
    teacher_reference?: string | null;
    allow_student_reference?: boolean;
  }>;
  regradeAuto?: boolean;
}): {
  updated_count: number;
  created_sections_count: number;
  created_activities_count: number;
  regraded_submissions_count: number;
} {
  const snap = loadDemoSnapshot();
  const sections = [...(snap.readingSections ?? [])];
  const activities = [...(snap.readingActivities ?? [])];
  const touchedSectionIds = new Set<string>();
  let updatedCount = 0;
  let createdSectionsCount = 0;
  let createdActivitiesCount = 0;

  for (const item of params.items) {
    if (item.action === 'skip') continue;

    if (item.action === 'update_existing' && item.target_activity_id) {
      const idx = activities.findIndex((a) => a.id === item.target_activity_id);
      if (idx >= 0) {
        const cur = activities[idx];
        activities[idx] = {
          ...cur,
          grading_mode: item.grading_mode,
          answer_key: item.answer_key !== undefined ? item.answer_key : cur.answer_key,
          item_explanations:
            item.item_explanations !== undefined
              ? item.item_explanations
              : cur.item_explanations,
          possible_answers:
            item.possible_answers !== undefined
              ? item.possible_answers
              : cur.possible_answers,
          teacher_reference:
            item.teacher_reference !== undefined
              ? item.teacher_reference
              : cur.teacher_reference,
          allow_student_reference:
            item.allow_student_reference !== undefined
              ? item.allow_student_reference
              : cur.allow_student_reference,
        };
        updatedCount += 1;
        touchedSectionIds.add(cur.section_id);
      }
      continue;
    }

    if (item.action === 'scaffold_new') {
      let targetSectionId = item.target_section_id ?? null;
      if (!targetSectionId || !sections.some((s) => s.id === targetSectionId)) {
        const wantedTitle = (item.new_section_title || 'Chapter Check').trim();
        const existingSec = sections.find(
          (s) =>
            s.book_id === params.bookId &&
            s.title.trim().toLowerCase() === wantedTitle.toLowerCase()
        );
        if (existingSec) {
          targetSectionId = existingSec.id;
        } else {
          const maxSort = sections
            .filter((s) => s.book_id === params.bookId)
            .reduce((mx, s) => Math.max(mx, s.sort_order), 0);
          const createdSec: ReadingSectionRecord = {
            id: makeId('rsec'),
            book_id: params.bookId,
            category: item.new_section_category ?? 'chapter_check',
            title: wantedTitle,
            sort_order: maxSort + 1,
            is_unlocked: true,
          };
          sections.push(createdSec);
          targetSectionId = createdSec.id;
          createdSectionsCount += 1;
        }
      }

      const maxActSort = activities
        .filter((a) => a.section_id === targetSectionId)
        .reduce((mx, a) => Math.max(mx, a.sort_order), 0);
      activities.push({
        id: makeId('ract'),
        section_id: targetSectionId,
        sort_order: maxActSort + 1,
        title: item.title ?? null,
        instruction: item.instruction?.trim() || 'Answer the questions below.',
        activity_type: item.activity_type ?? 'short_answer',
        grading_mode: item.grading_mode,
        payload: item.payload ?? { questions: [] },
        answer_key: item.answer_key ?? null,
        item_explanations: item.item_explanations ?? {},
        possible_answers: item.possible_answers ?? null,
        teacher_reference: item.teacher_reference ?? null,
        allow_student_reference: Boolean(item.allow_student_reference),
      });
      createdActivitiesCount += 1;
      touchedSectionIds.add(targetSectionId);
    }
  }

  snap.readingSections = sections;
  snap.readingActivities = activities;

  let regradedCount = 0;
  if ((params.regradeAuto ?? true) && touchedSectionIds.size > 0) {
    snap.readingSubmissions = (snap.readingSubmissions ?? []).map((sub) => {
      if (
        sub.book_id !== params.bookId ||
        !touchedSectionIds.has(sub.section_id) ||
        (sub.status !== 'submitted' && sub.status !== 'reviewed')
      ) {
        return sub;
      }
      const secActs = activities.filter((a) => a.section_id === sub.section_id);
      const evalRes = evaluateReadingSection(secActs, sub.answers ?? {});
      regradedCount += 1;
      return {
        ...sub,
        auto_score: evalRes.autoScore,
        auto_total: evalRes.autoTotal,
        grading_status:
          sub.grading_status === 'teacher_graded'
            ? 'teacher_graded'
            : evalRes.hasManualReviewItems
              ? 'pending_review'
              : 'auto_graded',
      };
    });
  }

  saveDemoSnapshot(snap);
  return {
    updated_count: updatedCount,
    created_sections_count: createdSectionsCount,
    created_activities_count: createdActivitiesCount,
    regraded_submissions_count: regradedCount,
  };
}

export function demoReviewReadingSubmission(params: {
  submissionId: string;
  teacherFeedback: string;
  teacherItemNotes: ReadingTeacherItemNotesMap;
  manualEvaluations?: Record<string, ReadingManualEvaluationEntry>;
  gradingStatus?: ReadingSubmissionGradingStatus;
  redoRequired?: boolean;
}): ReadingSubmissionRecord {
  const snap = loadDemoSnapshot();
  const list = snap.readingSubmissions ?? [];
  const target = list.find((s) => s.id === params.submissionId);
  if (!target) throw new Error('Không tìm thấy bài nộp của học sinh.');
  const nowIso = new Date().toISOString();
  const isDraftSave = params.gradingStatus === 'pending_review';
  const updated: ReadingSubmissionRecord = {
    ...target,
    status: isDraftSave
      ? target.status === 'reviewed'
        ? 'reviewed'
        : 'submitted'
      : 'reviewed',
    grading_status: params.gradingStatus ?? 'teacher_graded',
    manual_evaluations: params.manualEvaluations ?? target.manual_evaluations ?? {},
    teacher_feedback: params.teacherFeedback.trim() || null,
    teacher_item_notes: params.teacherItemNotes,
    reviewed_at: isDraftSave ? (target.reviewed_at ?? null) : nowIso,
    teacher_reviewed_at: isDraftSave ? (target.teacher_reviewed_at ?? null) : nowIso,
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
  studentId?: string | null
): StudentWeaknessProfilePayload {
  const snap = loadDemoSnapshot();
  const student =
    (studentId ? snap.students.find((s) => s.id === studentId) : undefined) ??
    snap.students.find(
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
  options?: {
    nowIsoOverride?: string;
    selectedOption?: string | null;
  }
): ErrorReviewAttemptResult {
  const snap = loadDemoSnapshot();
  const nowIso = options?.nowIsoOverride || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  const targetItem = snap.errorBank.find((e) => e.id === errorBankId);
  if (!targetItem) {
    throw new Error('Không tìm thấy câu yếu thuộc tài khoản của em.');
  }

  const cleanPin = pin.trim().toUpperCase();
  const student = snap.students.find(
    (s) => s.pin_code.trim().toUpperCase() === cleanPin
  );
  if (!student || targetItem.student_id !== student.id) {
    throw new Error('Mã PIN học sinh không chính xác.');
  }

  const lockState = getSpacingLockState(targetItem, nowMs);
  if (lockState.locked) {
    throw new Error(
      `Câu yếu này đang trong thời gian giãn cách ≥ 24 giờ (${lockState.countdownLabel}) để chống học vẹt.`
    );
  }

  const effectiveCorrect =
    options?.selectedOption !== undefined
      ? Boolean(
          options.selectedOption &&
            targetItem.correct_option &&
            options.selectedOption.trim().toUpperCase() ===
              targetItem.correct_option.trim().toUpperCase()
        )
      : isCorrect;

  const nextConsecutive = effectiveCorrect
    ? (targetItem.consecutive_correct_count ?? 0) + 1
    : 0;
  const nextPassCount = effectiveCorrect
    ? (targetItem.review_pass_count ?? 0) + 1
    : (targetItem.review_pass_count ?? 0);
  const lock24hIso = new Date(nowMs + SPACING_LOCK_MS).toISOString();

  // Tầng 1: Đúng + xác nhận lý do -> `resolved` (TUYỆT ĐỐI không tự phong `mastered`)
  let nextStatus: ErrorBankRecord['status'] = targetItem.status;
  if (!effectiveCorrect) {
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
    unlock_review_at: !effectiveCorrect
      ? lock24hIso
      : (targetItem.unlock_review_at ?? nowIso),
    resolved_at: nextStatus === 'resolved' ? nowIso : (targetItem.resolved_at ?? null),
    last_review_verified_reason: Boolean(effectiveCorrect && verifiedReason),
  };

  snap.errorBank = snap.errorBank.map((e) => {
    if (e.id !== errorBankId) return e;
    return {
      ...e,
      self_practice_correct_count: effectiveCorrect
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

// ============================================================================
// Demo Store Implementations: Speed Reading Lab & Targeted Error Redo
// ============================================================================

const SAMPLE_SPEED_PASSAGE = `Urban vertical farming has evolved from an experimental concept into a practical solution for crowded cities. By stacking crops indoors under precision LED lighting, modern farms use up to 95 percent less water than traditional open fields. Moreover, growing leafy greens inside vacant warehouses cuts transportation distances from thousands of kilometers to just a few city blocks.

Critics still point out that high electricity costs limit which crops are profitable. For instance, wheat and rice require too much energy per calorie to grow indoors. However, engineers are rapidly pairing vertical farms with solar microgrids and waste heat from nearby data centers. In Singapore, a rooftop facility already supplies fresh herbs to forty local supermarkets year-round, proving that clean urban agriculture can scale efficiently when energy and logistics align.`;

export const DEMO_SPEED_READING_TASKS: SpeedReadingTaskRecord[] = [
  {
    id: 'sample-sr-1',
    title: 'Urban Vertical Farming & Sustainable Cities',
    topic: 'Environment & Urban Innovation',
    cefr_level: 'B2',
    track: 'ielts',
    status: 'published',
    passage_text: SAMPLE_SPEED_PASSAGE,
    word_count: countEnglishWords(SAMPLE_SPEED_PASSAGE),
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

export interface SubmitSpeedReadingAttemptParams {
  pinCode: string;
  task: SpeedReadingTaskRecord;
  studentId: string;
  attemptContext: SpeedReadingAttemptContext;
  pacerMaxWpm?: number | null;
  readingSeconds?: number | null;
  quizAnswers?: Record<string, 'A' | 'B' | 'C' | 'D'>;
  scanAnswers?: SpeedReadingScanSubmissionItem[];
  comprehensionCorrect?: number;
  comprehensionTotal?: number;
  scanCorrect?: number;
  scanTotal?: number;
  scanAvgSeconds?: number;
  tabSwitchCount: number;
}

export function gradeSpeedReadingLocally(params: SubmitSpeedReadingAttemptParams): {
  comprehensionCorrect: number;
  comprehensionTotal: number;
  comprehensionPct: number;
  scanCorrect: number;
  scanTotal: number;
  scanAvgSeconds: number;
  comprehensionReview: SpeedReadingComprehensionReviewItem[];
  scanReview: SpeedReadingScanReviewItem[];
} {
  const { task, quizAnswers, scanAnswers } = params;
  const timedEnabled = task.enabled_modes?.timed_wpm ?? true;
  const scanEnabled = task.enabled_modes?.skim_scan ?? true;

  const comprehensionReview: SpeedReadingComprehensionReviewItem[] = [];
  let comprehensionCorrect = 0;
  const compQs = timedEnabled ? task.comprehension_questions : [];
  compQs.forEach((q) => {
    const picked = quizAnswers?.[q.id] ?? null;
    const expected = String(q.correct_option ?? '').trim().toUpperCase();
    const isOk = Boolean(picked && expected && picked.trim().toUpperCase() === expected);
    if (isOk) comprehensionCorrect += 1;
    comprehensionReview.push({
      id: q.id,
      question: q.question,
      options: q.options,
      correct_option: expected,
      explanation: q.explanation,
      selected_option: picked,
      is_correct: isOk,
    });
  });

  const comprehensionTotal = compQs.length;
  const hasAnyQuizInput = Boolean(quizAnswers && Object.keys(quizAnswers).length > 0);
  const finalCompCorrect =
    hasAnyQuizInput || compQs.every((q) => Boolean(q.correct_option))
      ? comprehensionCorrect
      : (params.comprehensionCorrect ?? 0);
  const comprehensionPct =
    comprehensionTotal > 0
      ? Math.round((finalCompCorrect / comprehensionTotal) * 1000) / 10
      : 0;

  const scanReview: SpeedReadingScanReviewItem[] = [];
  let scanCorrect = 0;
  let sumReaction = 0;
  let timedScanCnt = 0;
  const scanItems = scanEnabled ? task.scan_items : [];
  scanItems.forEach((si, idx) => {
    const sub =
      scanAnswers?.find((a) => a.id === si.id) ?? scanAnswers?.[idx] ?? null;
    const pickedIdx =
      sub && typeof sub.picked_sentence_index === 'number'
        ? sub.picked_sentence_index
        : null;
    const targetIdx =
      typeof si.target_sentence_index === 'number' ? si.target_sentence_index : -1;
    const isOk = pickedIdx !== null && targetIdx >= 0 && pickedIdx === targetIdx;
    if (isOk) scanCorrect += 1;
    if (sub && Number.isFinite(sub.reaction_sec)) {
      sumReaction += Math.max(0, sub.reaction_sec);
      timedScanCnt += 1;
    }
    scanReview.push({
      id: si.id,
      prompt: si.prompt,
      target_sentence_index: targetIdx,
      time_limit_seconds: si.time_limit_seconds,
      explanation: si.explanation,
      picked_sentence_index: pickedIdx,
      is_correct: isOk,
    });
  });

  const scanTotal = scanItems.length;
  const hasAnyScanInput = Boolean(scanAnswers && scanAnswers.length > 0);
  const finalScanCorrect =
    hasAnyScanInput || scanItems.every((si) => typeof si.target_sentence_index === 'number')
      ? scanCorrect
      : (params.scanCorrect ?? 0);
  const scanAvgSeconds =
    timedScanCnt > 0
      ? Number((sumReaction / timedScanCnt).toFixed(2))
      : Number((params.scanAvgSeconds ?? 0).toFixed(2));

  return {
    comprehensionCorrect: finalCompCorrect,
    comprehensionTotal,
    comprehensionPct,
    scanCorrect: finalScanCorrect,
    scanTotal,
    scanAvgSeconds,
    comprehensionReview,
    scanReview,
  };
}

export function demoGetStudentSpeedReadingHub(
  pinCode: string,
  options?: { studentId?: string | null }
): StudentSpeedReadingHubPayload {
  const snap = loadDemoSnapshot();
  const cleanPin = pinCode.trim().toUpperCase();
  const stu =
    (options?.studentId
      ? snap.students.find((s) => s.id === options.studentId)
      : undefined) ??
    snap.students.find((s) => s.pin_code.trim().toUpperCase() === cleanPin);
  const stuId = stu?.id ?? options?.studentId ?? '';
  const isTestStu = Boolean(stu?.is_test_student || stu?.is_demo_account);
  const clsSet = new Set(
    (snap.classMembers ?? [])
      .filter((cm) => cm.student_id === stuId)
      .map((cm) => cm.class_id)
  );
  const assigned = DEMO_SPEED_READING_TASKS.filter(
    (t) =>
      t.status === 'published' &&
      (isTestStu ||
        (t.assigned_student_ids ?? []).includes(stuId) ||
        (t.target_class_ids ?? []).some((cid) => clsSet.has(cid)))
  );
  return {
    student: {
      id: stuId || 'demo-student',
      name: stu?.name ?? 'Học sinh Demo',
      is_demo_account: stu?.is_demo_account ?? true,
      is_test_student: stu?.is_test_student,
    },
    assigned_tasks: assigned,
    self_practice_tasks: assigned,
    attempts: [],
  };
}

export function demoSubmitSpeedReadingAttempt(
  params: SubmitSpeedReadingAttemptParams
): SpeedReadingAttemptRecord {
  const readingSec =
    typeof params.readingSeconds === 'number' && params.readingSeconds > 0
      ? Number(params.readingSeconds.toFixed(2))
      : null;
  const { wpm, isSuspicious } =
    readingSec !== null
      ? calculateWpm(params.task.word_count, readingSec)
      : { wpm: null as number | null, isSuspicious: false };
  const graded = gradeSpeedReadingLocally(params);
  return {
    id: `demo-sr-att-${Date.now()}`,
    task_id: params.task.id,
    student_id: params.studentId,
    attempt_context: params.attemptContext,
    pacer_max_wpm: params.pacerMaxWpm ?? null,
    reading_seconds: readingSec,
    wpm_score: wpm,
    is_suspicious_wpm: isSuspicious,
    comprehension_correct: graded.comprehensionCorrect,
    comprehension_total: graded.comprehensionTotal,
    comprehension_pct: graded.comprehensionPct,
    scan_correct: graded.scanCorrect,
    scan_total: graded.scanTotal,
    scan_avg_seconds: graded.scanAvgSeconds,
    tab_switch_count: params.tabSwitchCount,
    created_at: new Date().toISOString(),
    task_title: params.task.title,
    comprehension_review: graded.comprehensionReview,
    scan_review: graded.scanReview,
  };
}

export const DEMO_ERROR_REDO_KEY = 'toeic_cbt_error_redo_demo_v1';

export function normalizeDemoErrorRedoTaskRow(raw: Record<string, unknown>): ErrorRedoTaskRecord {
  return {
    id: String(raw.id ?? ''),
    teacher_id: raw.teacher_id ? String(raw.teacher_id) : null,
    student_id: String(raw.student_id ?? ''),
    title: String(raw.title ?? 'Làm lại câu sai chọn lọc'),
    track: (raw.track as ErrorRedoTaskRecord['track']) ?? 'toeic',
    teacher_note: raw.teacher_note ? String(raw.teacher_note) : null,
    due_at: raw.due_at ? String(raw.due_at) : null,
    shuffle_options: raw.shuffle_options !== false,
    require_evidence: Boolean(raw.require_evidence),
    listening_mask_mode: normalizeListeningMaskMode(
      typeof raw.listening_mask_mode === 'string' ? raw.listening_mask_mode : 'exam_standard'
    ),
    allow_student_toggle_mask: raw.allow_student_toggle_mask !== false,
    items: Array.isArray(raw.items) ? (raw.items as ErrorRedoTaskRecord['items']) : [],
    student_answers:
      raw.student_answers &&
      typeof raw.student_answers === 'object' &&
      !Array.isArray(raw.student_answers)
        ? (raw.student_answers as Record<string, TargetedRedoStudentAnswerEntry>)
        : {},
    score_correct: Number(raw.score_correct ?? 0),
    score_total: Number(raw.score_total ?? (Array.isArray(raw.items) ? raw.items.length : 0)),
    workflow_status:
      (raw.workflow_status as ErrorRedoTaskRecord['workflow_status']) ?? 'assigned',
    completed_at: raw.completed_at ? String(raw.completed_at) : null,
    teacher_reviewed_at: raw.teacher_reviewed_at ? String(raw.teacher_reviewed_at) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: raw.updated_at ? String(raw.updated_at) : undefined,
  };
}

export function loadDemoErrorRedoTasks(): ErrorRedoTaskRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DEMO_ERROR_REDO_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((row) => normalizeDemoErrorRedoTaskRow(row as Record<string, unknown>))
      : [];
  } catch {
    return [];
  }
}

export function saveDemoErrorRedoTasks(tasks: ErrorRedoTaskRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEMO_ERROR_REDO_KEY, JSON.stringify(tasks));
  } catch {
    // ignore storage limits
  }
}

export function gradeTargetedRedoItemsLocally(
  items: TargetedRedoItemPayload[],
  rawAnswers: Record<string, TargetedRedoStudentAnswerEntry>
): {
  verifiedAnswers: Record<string, TargetedRedoStudentAnswerEntry>;
  scoreCorrect: number;
  scoreTotal: number;
} {
  const verifiedAnswers: Record<string, TargetedRedoStudentAnswerEntry> = {};
  let scoreCorrect = 0;

  items.forEach((item, idx) => {
    const itemKey = item.error_bank_id || item.question_id || `item-${idx}`;
    const raw =
      rawAnswers[itemKey] ??
      (item.error_bank_id ? rawAnswers[item.error_bank_id] : undefined) ??
      (item.question_id ? rawAnswers[item.question_id] : undefined);

    const disp = (raw?.selected_display_letter ?? null) as AnswerOption | null;
    const d2o = raw?.option_mapping ?? raw?.display_to_original;
    let selectedOrig = '';

    if (d2o && disp && d2o[disp]) {
      const vals = Object.values(d2o).map((v) => String(v ?? '').trim().toUpperCase());
      const isBijection = vals.length > 0 && new Set(vals).size === vals.length;
      if (isBijection) {
        selectedOrig = String(d2o[disp] ?? '').trim().toUpperCase();
      }
    } else if (raw?.selected_original_key || disp) {
      selectedOrig = String(raw?.selected_original_key ?? disp ?? '')
        .trim()
        .toUpperCase();
    }

    const expected = String(item.correct_option ?? '').trim().toUpperCase();
    let isOk = false;
    if (
      item.question_format === 'gap_fill' ||
      item.question_format === 'short_answer'
    ) {
      const stuText = String(raw?.text_answer ?? selectedOrig).trim().toLowerCase();
      const accepted = [
        ...(item.accepted_answers ?? []),
        ...(expected ? [expected] : []),
      ].map((x) => x.trim().toLowerCase());
      isOk = Boolean(stuText && accepted.includes(stuText));
    } else {
      isOk = Boolean(selectedOrig && expected && selectedOrig === expected);
    }

    if (isOk) scoreCorrect += 1;
    verifiedAnswers[itemKey] = {
      error_bank_id: item.error_bank_id,
      question_id: item.question_id,
      selected_display_letter: disp,
      selected_original_key: selectedOrig || null,
      text_answer: raw?.text_answer ?? null,
      evidence_quote: raw?.evidence_quote ?? null,
      display_to_original: d2o,
      option_mapping: d2o,
      shuffled_entries: raw?.shuffled_entries,
      is_correct: isOk,
    };
  });

  return {
    verifiedAnswers,
    scoreCorrect,
    scoreTotal: items.length,
  };
}

function creditDemoErrorBankFromRedo(
  studentId: string,
  answers: Record<string, TargetedRedoStudentAnswerEntry>
): string[] {
  const resolvedIds: string[] = [];
  try {
    const snap = loadDemoSnapshot();
    const nowIso = new Date().toISOString();
    const ansByEbId = new Map<string, TargetedRedoStudentAnswerEntry>();
    for (const [k, entry] of Object.entries(answers)) {
      ansByEbId.set(entry.error_bank_id || k, entry);
    }

    const threshold = getErrorMasteryThreshold();
    let changed = false;
    const nextErrorBank = snap.errorBank.map((eb) => {
      if (eb.student_id !== studentId) return eb;
      const ans = ansByEbId.get(eb.id);
      if (!ans) return eb;

      changed = true;
      if (ans.is_correct) {
        const nextConsec = (eb.consecutive_correct_count ?? 0) + 1;
        const nextStatus =
          eb.status === 'mastered'
            ? ('mastered' as const)
            : nextConsec >= threshold
              ? ('resolved' as const)
              : ('reviewing' as const);
        if (nextStatus === 'resolved' || nextStatus === 'mastered') {
          resolvedIds.push(eb.id);
        }
        return {
          ...eb,
          consecutive_correct_count: nextConsec,
          self_practice_correct_count: (eb.self_practice_correct_count ?? 0) + 1,
          review_pass_count: (eb.review_pass_count ?? 0) + 1,
          mastery_threshold: threshold,
          resolved_at:
            nextStatus === 'resolved' || nextStatus === 'mastered'
              ? (eb.resolved_at ?? nowIso)
              : (eb.resolved_at ?? null),
          status: nextStatus,
          updated_at: nowIso,
        };
      }

      return {
        ...eb,
        consecutive_correct_count: 0,
        status:
          eb.status === 'mastered' || eb.status === 'resolved'
            ? ('relapsed' as const)
            : eb.status,
        updated_at: nowIso,
      };
    });

    if (changed) {
      saveDemoSnapshot({ ...snap, errorBank: nextErrorBank });
    }
  } catch {
    // ignore demo sync error
  }
  return resolvedIds;
}

export function demoFetchStudentErrorRedoTasks(studentId: string): ErrorRedoTaskRecord[] {
  return loadDemoErrorRedoTasks()
    .filter((t) => t.student_id === studentId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function demoSubmitStudentErrorRedoTask(params: {
  taskId: string;
  studentId: string;
  answers: Record<string, TargetedRedoStudentAnswerEntry>;
}): {
  task: ErrorRedoTaskRecord;
  upgradedCount: number;
  masteredErrorBankIds: string[];
} {
  const { taskId, studentId, answers } = params;
  const nowIso = new Date().toISOString();
  const existing = loadDemoErrorRedoTasks();
  let updatedTask: ErrorRedoTaskRecord | null = null;
  let verifiedForBank: Record<string, TargetedRedoStudentAnswerEntry> = answers;

  const next = existing.map((t) => {
    if (t.id !== taskId || t.student_id !== studentId) return t;
    const graded = gradeTargetedRedoItemsLocally(t.items, answers);
    verifiedForBank = graded.verifiedAnswers;
    updatedTask = {
      ...t,
      student_answers: graded.verifiedAnswers,
      score_correct: graded.scoreCorrect,
      score_total: graded.scoreTotal,
      workflow_status: 'completed',
      completed_at: t.completed_at ?? nowIso,
      updated_at: nowIso,
    };
    return updatedTask;
  });

  if (!updatedTask) {
    throw new Error('Không tìm thấy phiếu làm lại câu yếu để nộp.');
  }
  saveDemoErrorRedoTasks(next);
  const masteredIds = creditDemoErrorBankFromRedo(studentId, verifiedForBank);
  const upgradedCount = Object.values(verifiedForBank).filter((a) => a.is_correct).length;
  return {
    task: updatedTask,
    upgradedCount,
    masteredErrorBankIds: masteredIds,
  };
}

export function generateUniqueSixDigitPin(existingPins: ReadonlySet<string>): string {
  const normalizedExisting = new Set(
    Array.from(existingPins).map((p) => p.trim().toUpperCase())
  );
  for (let i = 0; i < 600; i++) {
    const candidate = String(Math.floor(100000 + Math.random() * 900000));
    if (!normalizedExisting.has(candidate)) {
      return candidate;
    }
  }
  return String(Date.now()).slice(-6).padStart(6, '9');
}

export function demoCreateQuickTestStudent(options?: { name?: string }): StudentRecord {
  const snap = loadDemoSnapshot();
  const usedPins = new Set(snap.students.map((s) => s.pin_code.trim().toUpperCase()));
  const pin = generateUniqueSixDigitPin(usedPins);
  const created = normalizeStudentRecord<StudentRecord>({
    id: makeId('stu-test'),
    name: options?.name?.trim() || 'Học sinh Kiểm thử',
    pin_code: pin,
    current_listening: 0,
    current_reading: 0,
    target_score: 650,
    active_tracks: ['toeic', 'ielts', 'thptqg', 'communication'],
    track_targets: {
      toeic: { target: 650 },
      ielts: { target_overall: 6.5 },
      thptqg: { target_score: 8.5 },
    },
    baseline_scores: {},
    current_scores: {},
    is_demo_account: true,
    is_test_student: true,
    isTestStudent: true,
    created_at: new Date().toISOString(),
  });
  // Intentionally NOT added to snap.classMembers so real class rosters stay clean
  snap.students = [...snap.students, created];
  saveDemoSnapshot(snap);
  return created;
}

export function demoResetTestStudentData(studentId: string): ResetTestStudentResult {
  if (!studentId) {
    throw new Error('INVALID_STUDENT_ID: Thiếu student_id cần reset.');
  }
  const snap = loadDemoSnapshot();
  const student = snap.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('INVALID_STUDENT_ID: Không tìm thấy tài khoản học sinh.');
  }
  if (!isTestStudentAccount(student)) {
    throw new Error(
      'FORBIDDEN_RESET_REAL_STUDENT: Chỉ được phép xóa dữ liệu của Tài khoản Học sinh Test (isTestStudent = true).'
    );
  }

  const stuSubIds = new Set(
    snap.submissions.filter((s) => s.student_id === studentId).map((s) => s.id)
  );
  const prevSubAns = snap.submissionAnswers.length;
  snap.submissionAnswers = snap.submissionAnswers.filter(
    (sa) => !stuSubIds.has(sa.submission_id)
  );
  const delSubAns = prevSubAns - snap.submissionAnswers.length;

  const prevSubs = snap.submissions.length;
  snap.submissions = snap.submissions.filter((s) => s.student_id !== studentId);
  const delSubs = prevSubs - snap.submissions.length;

  const prevEb = snap.errorBank.length;
  snap.errorBank = snap.errorBank.filter((e) => e.student_id !== studentId);
  const delEb = prevEb - snap.errorBank.length;

  const prevTagAtt = (snap.studentTagAttempts ?? []).length;
  snap.studentTagAttempts = (snap.studentTagAttempts ?? []).filter(
    (t) => t.student_id !== studentId
  );
  const delTagAtt = prevTagAtt - snap.studentTagAttempts.length;

  const prevTagMas = (snap.studentTagMastery ?? []).length;
  snap.studentTagMastery = (snap.studentTagMastery ?? []).filter(
    (t) => t.student_id !== studentId
  );
  const delTagMas = prevTagMas - snap.studentTagMastery.length;

  const prevReading = (snap.readingSubmissions ?? []).length;
  snap.readingSubmissions = (snap.readingSubmissions ?? []).filter(
    (r) => r.student_id !== studentId
  );
  const delReading = prevReading - snap.readingSubmissions.length;

  const prevGames = (snap.vocabGameSessions ?? []).length;
  snap.vocabGameSessions = (snap.vocabGameSessions ?? []).filter(
    (g) => g.student_id !== studentId
  );
  const delGames = prevGames - snap.vocabGameSessions.length;

  snap.checkpoints = snap.checkpoints.filter((c) => c.student_id !== studentId);
  snap.studentScoreCheckpoints = (snap.studentScoreCheckpoints ?? []).filter(
    (c) => c.student_id !== studentId
  );

  // Clean vocab cards generated during testing, reset remaining assigned cards
  const nowIso = new Date().toISOString();
  const prevVocab = snap.vocabCards.length;
  snap.vocabCards = snap.vocabCards
    .filter((c) => {
      const createdByTest = c.created_by_student_id === studentId;
      const isStudentSelfCard =
        c.student_id === studentId &&
        (c.requested_by === 'student' || (c.source_label ?? '').startsWith('Speaking:'));
      return !createdByTest && !isStudentSelfCard;
    })
    .map((c) =>
      c.student_id === studentId
        ? { ...c, mastery_level: 1, next_review_at: nowIso }
        : c
    );
  const delVocab = prevVocab - snap.vocabCards.length;

  if (Array.isArray(snap.vocabLibrary)) {
    snap.vocabLibrary = snap.vocabLibrary.filter(
      (l) => l.created_by_student_id !== studentId
    );
  }

  saveDemoSnapshot(snap);

  // Clean auxiliary demo localStorage queues for this student without touching student_sessions
  let auxDeleted = 0;
  if (typeof localStorage !== 'undefined') {
    const cleanArrayKey = (key: string, pred: (row: Record<string, unknown>) => boolean) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return;
        const kept = parsed.filter((item) => !pred(item as Record<string, unknown>));
        auxDeleted += parsed.length - kept.length;
        localStorage.setItem(key, JSON.stringify(kept));
      } catch {
        // ignore storage parse error
      }
    };
    cleanArrayKey(DEMO_ERROR_REDO_KEY, (r) => r.student_id === studentId);
    cleanArrayKey('toeic_cbt_listening_redo_demo_v1', (r) => {
      const task = r.task as Record<string, unknown> | undefined;
      return r.student_id === studentId || task?.student_id === studentId;
    });
    cleanArrayKey(
      'toeic_cbt_feedback_notifications_demo_v1',
      (r) => r.student_id === studentId
    );
    cleanArrayKey(
      'toeic_cbt_question_issue_reports_demo_v1',
      (r) => r.student_id === studentId
    );
  }

  const totalDeleted =
    delSubAns +
    delSubs +
    delEb +
    delTagAtt +
    delTagMas +
    delReading +
    delGames +
    delVocab +
    auxDeleted;

  return {
    student_id: studentId,
    total_deleted: totalDeleted,
    deleted_submissions: delSubs,
    deleted_submission_answers: delSubAns,
    deleted_error_bank: delEb,
    deleted_games: delGames,
    deleted_reading: delReading,
    deleted_vocab_cards: delVocab,
  };
}
