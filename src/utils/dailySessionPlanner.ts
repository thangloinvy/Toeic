import type { Challenge, StudyBudget } from './coaching';
import type {
  ErrorBankRecord,
  ErrorRedoTaskRecord,
  ListeningRedoItem,
  ListeningRedoWithSubmission,
  SpeedReadingAttemptRecord,
  SpeedReadingTaskRecord,
  StudentStructureClinicItem,
  VocabCardRecord,
} from '../types';
import { getAttemptDateKey, getSpacingLockState } from './transferMasteryEngine';
import type { ResolvedCardDirection, VocabStudyDirection } from './vocabStudy';

export const DAILY_STAGE1_MAX_VOCAB = 10;
export const DAILY_STAGE2_MAX_ERRORS = 5;
export const DAILY_STAGE3_MAX_LISTENING_ITEMS = 2;

export const DAILY_GUIDED_SESSION_STORAGE_PREFIX = 'toeic_daily_guided_session_v1';

export type DailyGuidedStageId = 'vocab_warmup' | 'error_lock' | 'reflex_boost';
export type DailyGuidedStageStatus = 'pending' | 'completed' | 'skipped';

interface DailySelection {
  budget: StudyBudget;
  level: Challenge;
  cards: string[];
  reverse: string[];
  errors: string[];
  redo?: string;
  reflex: string[];
}

export interface DailySessionPersistedProgress {
  selection?: DailySelection;
  studentId: string;
  dateKey: string;
  completedVocabCardIds: string[];
  completedErrorIds: string[];
  completedStage2TaskIds: string[];
  completedStage3Ids: string[];
  vocabReviewedCount: number;
  vocabActiveRecallCount: number;
  errorsLockedCount: number;
  reflexCompletedCount: number;
  startedAtIso?: string | null;
  finishedAtIso?: string | null;
  updatedAtIso: string;
}

export interface DailyPlannedVocabItem {
  card: VocabCardRecord;
  plannedDirection: ResolvedCardDirection;
  isLaggingActiveRecall: boolean;
}

export type DailyStage2Payload =
  | {
      mode: 'error_bank';
      items: ErrorBankRecord[];
    }
  | {
      mode: 'error_redo';
      task: ErrorRedoTaskRecord;
    }
  | {
      mode: 'none';
    };

export type DailyStage3Payload =
  | {
      mode: 'listening_redo';
      record: ListeningRedoWithSubmission;
      targetItems: ListeningRedoItem[];
      targetQuestionIds: string[];
    }
  | {
      mode: 'structure_clinic';
      clinic: StudentStructureClinicItem;
    }
  | {
      mode: 'speed_reading';
      task: SpeedReadingTaskRecord;
    }
  | {
      mode: 'reading_redo';
      bookId: string;
      title: string;
      nextSectionTitle?: string | null;
    }
  | {
      mode: 'video_worksheet';
      assignmentId: string;
      title: string;
    }
  | {
      mode: 'writing_rewrite';
      taskId: string;
      title: string;
    }
  | {
      mode: 'speaking_redo';
      taskId: string;
      title: string;
    }
  | {
      mode: 'none';
    };

export interface DailyGuidedStageSummary {
  id: DailyGuidedStageId;
  stageNumber: 1 | 2 | 3;
  title: string;
  shortLabel: string;
  description: string;
  durationLabel: string;
  estimatedMinutes: number;
  remainingCount: number;
  completedTodayCount: number;
  skipped: boolean;
  status: DailyGuidedStageStatus;
}

export interface DailyGuidedSessionPlan {
  budget: StudyBudget;
  level: Challenge;
  studentId: string;
  dateKey: string;
  generatedAtIso: string;
  stage1: DailyGuidedStageSummary & {
    items: DailyPlannedVocabItem[];
    totalDueCount: number;
    activeRecallCount: number;
  };
  stage2: DailyGuidedStageSummary & {
    payload: DailyStage2Payload;
    eligibleUnlockedErrorCount: number;
    lockedUnder24hErrorCount: number;
  };
  stage3: DailyGuidedStageSummary & {
    payload: DailyStage3Payload;
  };
  stages: [
    DailyGuidedStageSummary,
    DailyGuidedStageSummary,
    DailyGuidedStageSummary,
  ];
  activeStages: DailyGuidedStageSummary[];
  estimatedTotalMinutes: number;
  completedTodayTotal: number;
  remainingTodayTotal: number;
  isAllClearToday: boolean;
  hasCompletedSessionToday: boolean;
  persisted: DailySessionPersistedProgress;
}

// A completed practice attempt counts even if the learner did not master the rule yet.
export function dailyCompletedCounts(progress: DailySessionPersistedProgress) {
  const vocab = progress.completedVocabCardIds.length;
  const errors = progress.completedErrorIds.filter(id => !id.startsWith('redo-task:')).length
    + progress.completedStage2TaskIds.length;
  const reflex = Math.max(progress.reflexCompletedCount, progress.completedStage3Ids.length);
  return { vocab, errors, reflex, total: vocab + errors + reflex };
}

function getStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    // ignore unavailable storage
  }
  return null;
}

export function getDailySessionStorageKey(studentId: string, dateKey: string): string {
  return `${DAILY_GUIDED_SESSION_STORAGE_PREFIX}:${studentId}:${dateKey}`;
}

export function createEmptyDailySessionProgress(
  studentId: string,
  dateKey: string,
  nowIso: string = new Date().toISOString()
): DailySessionPersistedProgress {
  return {
    studentId,
    dateKey,
    completedVocabCardIds: [],
    completedErrorIds: [],
    completedStage2TaskIds: [],
    completedStage3Ids: [],
    vocabReviewedCount: 0,
    vocabActiveRecallCount: 0,
    errorsLockedCount: 0,
    reflexCompletedCount: 0,
    startedAtIso: null,
    finishedAtIso: null,
    updatedAtIso: nowIso,
  };
}

function uniqStrings(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(values.map((v) => String(v ?? '').trim()).filter(Boolean))
  );
}

const unsavedSessions = new Map<string, DailySessionPersistedProgress>();

export function loadDailySessionProgress(
  studentId: string,
  dateKey: string = getAttemptDateKey()
): DailySessionPersistedProgress {
  const empty = createEmptyDailySessionProgress(studentId, dateKey);
  if (!studentId) return empty;
  const local = unsavedSessions.get(getDailySessionStorageKey(studentId, dateKey));
  if (local) return local;
  const storage = getStorageSafe();
  if (!storage) return empty;
  try {
    const raw = storage.getItem(getDailySessionStorageKey(studentId, dateKey));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<DailySessionPersistedProgress>;
    return {
      studentId,
      dateKey,
      selection: parsed.selection && [5,10,15].includes(parsed.selection.budget) ? {
        budget: parsed.selection.budget,
        level: parsed.selection.level,
        cards: uniqStrings(parsed.selection.cards),
        reverse: uniqStrings(parsed.selection.reverse),
        errors: uniqStrings(parsed.selection.errors),
        redo: parsed.selection.redo,
        reflex: uniqStrings(parsed.selection.reflex),
      } : undefined,
      completedVocabCardIds: uniqStrings(parsed.completedVocabCardIds),
      completedErrorIds: uniqStrings(parsed.completedErrorIds),
      completedStage2TaskIds: uniqStrings(parsed.completedStage2TaskIds),
      completedStage3Ids: uniqStrings(parsed.completedStage3Ids),
      vocabReviewedCount: Math.max(0, Number(parsed.vocabReviewedCount ?? 0) || 0),
      vocabActiveRecallCount: Math.max(0, Number(parsed.vocabActiveRecallCount ?? 0) || 0),
      errorsLockedCount: Math.max(0, Number(parsed.errorsLockedCount ?? 0) || 0),
      reflexCompletedCount: Math.max(0, Number(parsed.reflexCompletedCount ?? 0) || 0),
      startedAtIso: parsed.startedAtIso ?? null,
      finishedAtIso: parsed.finishedAtIso ?? null,
      updatedAtIso: parsed.updatedAtIso ?? empty.updatedAtIso,
    };
  } catch {
    return empty;
  }
}

export function saveDailySessionProgress(
  progress: DailySessionPersistedProgress
): DailySessionPersistedProgress {
  if (!progress.studentId) return progress;
  const storage = getStorageSafe();
  const key = getDailySessionStorageKey(progress.studentId, progress.dateKey);
  unsavedSessions.set(key, progress);
  if (!storage) return progress;
  try {
    storage.setItem(key, JSON.stringify(progress));
    unsavedSessions.delete(key);
  } catch {
    // Keep this tab's plan fixed even while the device is out of space.
  }
  return progress;
}

// Freeze IDs only on Start. A refresh must not silently add work.
export function startDailySession(plan: DailyGuidedSessionPlan) {
  if (plan.persisted.selection || !plan.remainingTodayTotal) return;
  const second = plan.stage2.payload;
  const third = plan.stage3.payload;
  const selection: DailySelection = {
    budget: plan.budget, level: plan.level,
    cards: plan.stage1.items.map(v => v.card.id),
    reverse: plan.stage1.items.filter(v => v.plannedDirection === 'vi_media_to_en').map(v => v.card.id),
    errors: second.mode === 'error_bank' ? second.items.map(e => e.id) : [],
    redo: second.mode === 'error_redo' ? second.task.id : undefined,
    reflex: third.mode === 'listening_redo'
      ? third.targetQuestionIds.map(id => 'lr:' + third.record.task.id + ':' + id)
      : third.mode === 'structure_clinic' ? ['clinic:' + third.clinic.id]
      : third.mode === 'speed_reading' ? ['speed:' + third.task.id] : [],
  };
  saveDailySessionProgress({ ...plan.persisted, selection, startedAtIso: new Date().toISOString() });
}

export function recordDailySessionItemDone(
  studentId: string,
  dateKey: string,
  update: {
    vocabCardId?: string;
    vocabDirection?: ResolvedCardDirection;
    errorBankId?: string;
    errorLockedResolved?: boolean;
    stage2TaskId?: string;
    stage3ItemIds?: string[];
    reflexCountDelta?: number;
    markStarted?: boolean;
  },
  nowIso: string = new Date().toISOString()
): DailySessionPersistedProgress {
  const current = loadDailySessionProgress(studentId, dateKey);
  const next: DailySessionPersistedProgress = {
    ...current,
    startedAtIso: current.startedAtIso ?? (update.markStarted !== false ? nowIso : null),
    updatedAtIso: nowIso,
  };

  if (update.vocabCardId) {
    const alreadyDone = current.completedVocabCardIds.includes(update.vocabCardId);
    next.completedVocabCardIds = Array.from(
      new Set([...current.completedVocabCardIds, update.vocabCardId])
    );
    if (!alreadyDone) {
      next.vocabReviewedCount += 1;
      if (update.vocabDirection === 'vi_media_to_en') {
        next.vocabActiveRecallCount += 1;
      }
    }
  }

  if (update.errorBankId) {
    const alreadyDone = current.completedErrorIds.includes(update.errorBankId);
    next.completedErrorIds = Array.from(
      new Set([...current.completedErrorIds, update.errorBankId])
    );
    if (!alreadyDone && update.errorLockedResolved) {
      next.errorsLockedCount += 1;
    }
  }

  if (update.stage2TaskId) {
    next.completedStage2TaskIds = Array.from(
      new Set([...current.completedStage2TaskIds, update.stage2TaskId])
    );
  }

  if (update.stage3ItemIds && update.stage3ItemIds.length > 0) {
    const prevSet = new Set(current.completedStage3Ids);
    const newlyAdded = update.stage3ItemIds.filter((id) => Boolean(id) && !prevSet.has(id));
    next.completedStage3Ids = Array.from(
      new Set([...current.completedStage3Ids, ...update.stage3ItemIds.filter(Boolean)])
    );
    const delta =
      typeof update.reflexCountDelta === 'number' ? update.reflexCountDelta : newlyAdded.length;
    if (delta > 0) {
      next.reflexCompletedCount += delta;
    }
  } else if (typeof update.reflexCountDelta === 'number' && update.reflexCountDelta > 0) {
    next.reflexCompletedCount += update.reflexCountDelta;
  }

  return saveDailySessionProgress(next);
}

export function markDailySessionFinished(
  studentId: string,
  dateKey: string,
  nowIso: string = new Date().toISOString()
): DailySessionPersistedProgress {
  const current = loadDailySessionProgress(studentId, dateKey);
  return saveDailySessionProgress({
    ...current,
    startedAtIso: current.startedAtIso ?? nowIso,
    finishedAtIso: nowIso,
    updatedAtIso: nowIso,
  });
}

function isLaggingActiveRecallCard(card: VocabCardRecord): boolean {
  const eCor = Math.max(0, Number(card.en_to_vi_correct ?? 0) || 0);
  const vCor = Math.max(0, Number(card.vi_to_en_correct ?? 0) || 0);
  const vWrg = Math.max(0, Number(card.vi_to_en_wrong ?? 0) || 0);
  return (vWrg > 0 && vWrg >= vCor) || (eCor >= 1 && vCor === 0);
}

function pickPlannedDirectionForCard(
  card: VocabCardRecord,
  indexInQueue: number,
  preferredDirection?: VocabStudyDirection | null
): ResolvedCardDirection {
  if (preferredDirection === 'vi_media_to_en') {
    return 'vi_media_to_en';
  }
  const lagging = isLaggingActiveRecallCard(card);
  if (lagging) {
    return 'vi_media_to_en';
  }
  const familiar = card.mastery_level >= 1 || (card.en_to_vi_correct ?? 0) >= 1;
  if (preferredDirection === 'en_to_vi') {
    // Khuyến khích xen kẽ tối thiểu ~40% chiều chủ động cho các thẻ đã quen
    return familiar && indexInQueue % 2 === 1 ? 'vi_media_to_en' : 'en_to_vi';
  }
  // Mặc định (mixed hoặc chưa chọn): ưu tiên xen kẽ chủ động VI -> EN (~70%)
  if (!familiar && indexInQueue === 0) {
    return 'en_to_vi';
  }
  return familiar || indexInQueue % 3 !== 0 ? 'vi_media_to_en' : 'en_to_vi';
}

function compareNullableIsoAsc(a?: string | null, b?: string | null): number {
  const ta = a ? new Date(a).getTime() : Number.POSITIVE_INFINITY;
  const tb = b ? new Date(b).getTime() : Number.POSITIVE_INFINITY;
  const safeA = Number.isFinite(ta) ? ta : Number.POSITIVE_INFINITY;
  const safeB = Number.isFinite(tb) ? tb : Number.POSITIVE_INFINITY;
  return safeA - safeB;
}

export interface BuildDailyGuidedSessionInput {
  budget?: StudyBudget;
  level?: Challenge;
  studentId: string;
  vocabCards?: readonly VocabCardRecord[];
  errorItems?: readonly ErrorBankRecord[];
  errorRedos?: readonly ErrorRedoTaskRecord[];
  listeningRedos?: readonly ListeningRedoWithSubmission[];
  structureClinics?: readonly StudentStructureClinicItem[];
  speedTasks?: readonly SpeedReadingTaskRecord[];
  speedAttempts?: readonly SpeedReadingAttemptRecord[];
  readingBooks?: ReadonlyArray<{
    book: { id: string; title: string };
    total_sections: number;
    completed_sections: number;
    redo_sections?: number;
    next_section_title?: string | null;
  }>;
  videoWorksheets?: ReadonlyArray<{
    assignment: { id: string; title: string };
    submission: { id: string } | null;
  }>;
  writingTasks?: ReadonlyArray<{
    id: string;
    title: string;
    submission?: { workflow_status?: string | null } | null;
  }>;
  speakingTasks?: ReadonlyArray<{
    id: string;
    title: string;
    submission?: { workflow_status?: string | null } | null;
  }>;
  preferredVocabDirection?: VocabStudyDirection | null;
  persistedProgress?: DailySessionPersistedProgress | null;
  nowMs?: number;
}

/**
 * Tổng hợp tự động "Phiên học 15 phút Hôm nay" chống ngộp cho 1 học sinh:
 * - Chặng 1 (3–4 phút): ≤ 10 thẻ Flashcard SRS đến hạn (ưu tiên xen kẽ chiều chủ động VI → EN)
 * - Chặng 2 (5–7 phút): ≤ 5 câu Error Bank đã qua khóa 24h (hoặc 1 gói Error Redo ngắn)
 * - Chặng 3 (3–4 phút): ≤ 2 câu Listening Redo hoặc 1 bài Structure Clinic / Speed Reading ngắn
 * Tự động bỏ qua các chặng rỗng và trả trạng thái hoàn thành xuất sắc khi hết nhiệm vụ hôm nay.
 */
export function buildDailyGuidedSessionPlan(
  input: BuildDailyGuidedSessionInput
): DailyGuidedSessionPlan {
  const nowMs = typeof input.nowMs === 'number' && Number.isFinite(input.nowMs)
    ? input.nowMs
    : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const dateKey = getAttemptDateKey(nowIso);
  const persisted =
    input.persistedProgress ?? loadDailySessionProgress(input.studentId, dateKey);

  const pinned = persisted.selection;
  const budget = pinned?.budget ?? input.budget ?? 15;
  const level = pinned?.level ?? input.level ?? 'standard';
  const maxCards = budget === 5 ? 4 : budget === 10 ? 5 : DAILY_STAGE1_MAX_VOCAB;
  const maxErrors = budget === 5 ? 2 : budget === 10 ? 3 : DAILY_STAGE2_MAX_ERRORS;
  const doneVocabSet = new Set(persisted.completedVocabCardIds);
  const doneErrorSet = new Set(persisted.completedErrorIds);
  const doneStage2TaskSet = new Set(persisted.completedStage2TaskIds);
  const doneStage3Set = new Set(persisted.completedStage3Ids);

  // --------------------------------------------------------------------------
  // CHẶNG 1: KHỞI ĐỘNG TỪ VỰNG (≤ 10 thẻ SRS đến hạn, ưu tiên VI -> EN)
  // --------------------------------------------------------------------------
  const ownApprovedCards = (input.vocabCards ?? []).filter(
    (c) =>
      c.student_id === input.studentId &&
      (c.status ?? 'approved') === 'approved'
  );
  const dueCardsAll = ownApprovedCards.filter((c) => {
    const dueMs = new Date(c.next_review_at).getTime();
    return Number.isFinite(dueMs) ? dueMs <= nowMs : true;
  });

  const duePendingCards = dueCardsAll
    .filter((c) => !doneVocabSet.has(c.id))
    .sort((a, b) => {
      const aLag = isLaggingActiveRecallCard(a) ? 0 : 1;
      const bLag = isLaggingActiveRecallCard(b) ? 0 : 1;
      if (aLag !== bLag) return aLag - bLag;
      if (a.mastery_level !== b.mastery_level) {
        return a.mastery_level - b.mastery_level;
      }
      return compareNullableIsoAsc(a.next_review_at, b.next_review_at);
    });

  const pickedVocab = pinned
    ? pinned.cards.flatMap(id => ownApprovedCards.filter(c => c.id === id && !doneVocabSet.has(id)))
    : duePendingCards.slice(0, Math.max(0, maxCards - doneVocabSet.size));
  const plannedVocabItems: DailyPlannedVocabItem[] = pickedVocab.map((card, idx) => ({
    card,
    plannedDirection: pinned ? (pinned.reverse.includes(card.id) ? 'vi_media_to_en' : 'en_to_vi')
      : level === 'stretch' ? 'vi_media_to_en'
      : level === 'guided' && card.mastery_level < 1 ? 'en_to_vi' : pickPlannedDirectionForCard(
      card,
      idx,
      input.preferredVocabDirection
    ),
    isLaggingActiveRecall: isLaggingActiveRecallCard(card),
  }));

  const stage1Remaining = plannedVocabItems.length;
  const completed = dailyCompletedCounts(persisted);
  const stage1CompletedCount = completed.vocab;
  const stage1Minutes =
    stage1Remaining === 0
      ? 0
      : Math.max(2, Math.min(4, Math.ceil((stage1Remaining * 22) / 60)));

  const stage1Summary: DailyGuidedStageSummary = {
    id: 'vocab_warmup',
    stageNumber: 1,
    title: 'Khởi động Từ vựng',
    shortLabel: 'Từ vựng SRS',
    description:
      stage1Remaining > 0
        ? `Ôn nhanh ${stage1Remaining} thẻ đến hạn (trộn chiều chủ động Việt → Anh).`
        : stage1CompletedCount > 0
          ? `Đã ôn xong ${stage1CompletedCount} thẻ hôm nay.`
          : 'Không có thẻ từ vựng đến hạn hôm nay.',
    durationLabel: stage1Minutes > 0 ? `~${stage1Minutes} phút` : '0 phút',
    estimatedMinutes: stage1Minutes,
    remainingCount: stage1Remaining,
    completedTodayCount: stage1CompletedCount,
    skipped: stage1Remaining === 0,
    status:
      stage1Remaining > 0
        ? 'pending'
        : stage1CompletedCount > 0
          ? 'completed'
          : 'skipped',
  };

  // --------------------------------------------------------------------------
  // CHẶNG 2: KHÓA LỖI CŨ (≤ 5 câu Error Bank qua khóa 24h hoặc 1 Targeted Redo)
  // --------------------------------------------------------------------------
  const ownUnmasteredErrors = (input.errorItems ?? []).filter(
    (eb) =>
      eb.student_id === input.studentId &&
      (eb.status === 'new' || eb.status === 'reviewing' || eb.status === 'relapsed')
  );

  let lockedUnder24hErrorCount = 0;
  const unlockedErrors: ErrorBankRecord[] = [];
  for (const eb of ownUnmasteredErrors) {
    if (doneErrorSet.has(eb.id)) continue;
    if (getSpacingLockState(eb, nowMs).locked) {
      lockedUnder24hErrorCount += 1;
    } else {
      unlockedErrors.push(eb);
    }
  }

  unlockedErrors.sort((a, b) => {
    const aRelapsed = a.status === 'relapsed' ? 0 : 1;
    const bRelapsed = b.status === 'relapsed' ? 0 : 1;
    if (aRelapsed !== bRelapsed) return aRelapsed - bRelapsed;
    const wrongDiff = (b.wrong_count ?? 1) - (a.wrong_count ?? 1);
    if (wrongDiff !== 0) return wrongDiff;
    const aLucky = a.last_is_lucky_guess ? 0 : 1;
    const bLucky = b.last_is_lucky_guess ? 0 : 1;
    if (aLucky !== bLucky) return aLucky - bLucky;
    return compareNullableIsoAsc(a.created_at, b.created_at);
  });

  const pickedErrorBank = pinned
    ? pinned.errors.flatMap(id => unlockedErrors.filter(e => e.id === id))
    : unlockedErrors.slice(0, Math.max(0, maxErrors - doneErrorSet.size));

  let stage2Payload: DailyStage2Payload = { mode: 'none' };
  let stage2Remaining = 0;

  if (pickedErrorBank.length > 0) {
    stage2Payload = { mode: 'error_bank', items: pickedErrorBank };
    stage2Remaining = pickedErrorBank.length;
  } else {
    const pendingErrorRedos = (input.errorRedos ?? [])
      .filter(
        (er) =>
          er.student_id === input.studentId &&
          er.workflow_status !== 'completed' &&
          (pinned ? pinned.redo === er.id : (er.items?.length ?? 0) <= maxErrors && !doneErrorSet.size && !doneStage2TaskSet.size) &&
          (er.items?.length ?? 0) > 0 &&
          !doneStage2TaskSet.has(er.id)
      )
      .sort((a, b) => {
        const lenA = a.items?.length ?? 99;
        const lenB = b.items?.length ?? 99;
        const aShort = lenA <= 8 ? 0 : 1;
        const bShort = lenB <= 8 ? 0 : 1;
        if (aShort !== bShort) return aShort - bShort;
        const dueCmp = compareNullableIsoAsc(a.due_at, b.due_at);
        if (dueCmp !== 0) return dueCmp;
        return lenA - lenB;
      });

    if (pendingErrorRedos[0]) {
      stage2Payload = { mode: 'error_redo', task: pendingErrorRedos[0] };
      stage2Remaining = 1;
    }
  }

  const stage2CompletedCount = completed.errors;
  const stage2Minutes =
    stage2Remaining === 0
      ? 0
      : Math.max(2, Math.min(7, Math.ceil((stage2Payload.mode === 'error_redo' ? stage2Payload.task.items.length : stage2Remaining) * 1.4)));

  const stage2Summary: DailyGuidedStageSummary = {
    id: 'error_lock',
    stageNumber: 2,
    title: 'Khóa Lỗi Cũ',
    shortLabel: 'Khóa câu yếu',
    description:
      stage2Payload.mode === 'error_bank'
        ? `Xử lý ${stage2Payload.items.length} câu yếu đã mở khóa 24h để chốt quy tắc & lên Resolved.`
        : stage2Payload.mode === 'error_redo'
          ? `Làm lại gói câu yếu "${stage2Payload.task.title}" (${stage2Payload.task.items.length} câu).`
          : lockedUnder24hErrorCount > 0
            ? `${lockedUnder24hErrorCount} câu yếu đang trong nhịp giãn cách 24h — tạm bỏ qua.`
            : 'Không có câu yếu cần khóa thêm hôm nay.',
    durationLabel: stage2Minutes > 0 ? `~${stage2Minutes} phút` : '0 phút',
    estimatedMinutes: stage2Minutes,
    remainingCount: stage2Remaining,
    completedTodayCount: stage2CompletedCount,
    skipped: stage2Remaining === 0,
    status:
      stage2Remaining > 0
        ? 'pending'
        : stage2CompletedCount > 0
          ? 'completed'
          : 'skipped',
  };

  // --------------------------------------------------------------------------
  // CHẶNG 3: PHẢN XẠ NGHE / CẤU TRÚC (≤ 2 câu Listening Redo hoặc 1 bài Clinic/Đọc nhanh)
  // --------------------------------------------------------------------------
  let stage3Payload: DailyStage3Payload = { mode: 'none' };
  let stage3Remaining = 0;

  const canBoost = (key: string) => !doneStage3Set.has(key) && (pinned
    ? pinned.reflex.includes(key)
    : !doneStage3Set.size && budget - stage1Minutes - stage2Minutes >= 4);
  const pendingListeningRedos = (input.listeningRedos ?? [])
    .filter(
      (lr) =>
        lr.task?.student_id === input.studentId &&
        lr.task.workflow_status !== 'completed'
    )
    .sort((a, b) => compareNullableIsoAsc(a.task?.due_at, b.task?.due_at));

  for (const lr of pendingListeningRedos) {
    const progressMap = lr.submission?.item_progress ?? {};
    const pendingItems = (lr.task.items ?? []).filter((item) => {
      const p = progressMap[item.question_id];
      const alreadyPassed = Boolean(p?.step1_passed && p?.step2_passed);
      const itemKey = `lr:${lr.task.id}:${item.question_id}`;
      return !alreadyPassed && canBoost(itemKey);
    });
    if (pendingItems.length > 0) {
      const targetItems = pendingItems.slice(0, DAILY_STAGE3_MAX_LISTENING_ITEMS);
      stage3Payload = {
        mode: 'listening_redo',
        record: lr,
        targetItems,
        targetQuestionIds: targetItems.map((it) => it.question_id),
      };
      stage3Remaining = targetItems.length;
      break;
    }
  }

  if (stage3Payload.mode === 'none') {
    const pendingClinics = (input.structureClinics ?? [])
      .filter((sc) => {
        if (sc.status !== 'published') return false;
        const wf = sc.submission?.workflow_status ?? 'not_started';
        if (wf !== 'not_started' && wf !== 'needs_redo') return false;
        return canBoost(`clinic:${sc.id}`);
      })
      .sort((a, b) => {
        const aRedo = a.submission?.workflow_status === 'needs_redo' ? 0 : 1;
        const bRedo = b.submission?.workflow_status === 'needs_redo' ? 0 : 1;
        if (aRedo !== bRedo) return aRedo - bRedo;
        return compareNullableIsoAsc(a.due_at, b.due_at);
      });

    if (pendingClinics[0]) {
      stage3Payload = { mode: 'structure_clinic', clinic: pendingClinics[0] };
      stage3Remaining = 1;
    }
  }

  if (stage3Payload.mode === 'none') {
    const completedSpeedTaskIds = new Set(
      (input.speedAttempts ?? [])
        .filter((a) => a.student_id === input.studentId)
        .map((a) => a.task_id)
    );
    const pendingSpeedTasks = (input.speedTasks ?? [])
      .filter(
        (sr) =>
          sr.status === 'published' &&
          !completedSpeedTaskIds.has(sr.id) &&
          canBoost(`speed:${sr.id}`)
      )
      .sort((a, b) => {
        const dueCmp = compareNullableIsoAsc(a.due_at, b.due_at);
        if (dueCmp !== 0) return dueCmp;
        return (a.word_count ?? 250) - (b.word_count ?? 250);
      });

    if (pendingSpeedTasks[0]) {
      stage3Payload = { mode: 'speed_reading', task: pendingSpeedTasks[0] };
      stage3Remaining = 1;
    }
  }

  // Extended 8-module fallback priority: Reading redo/next -> Video Worksheet -> Writing Rewrite -> Speaking Redo
  if (stage3Payload.mode === 'none') {
    const pendingReading = (input.readingBooks ?? [])
      .filter((rb) => {
        const hasWork = (rb.redo_sections ?? 0) > 0 || rb.completed_sections < rb.total_sections;
        return hasWork && canBoost(`reading:${rb.book.id}`);
      })
      .sort((a, b) => (b.redo_sections ?? 0) - (a.redo_sections ?? 0))[0];
    if (pendingReading) {
      stage3Payload = {
        mode: 'reading_redo',
        bookId: pendingReading.book.id,
        title: pendingReading.book.title,
        nextSectionTitle: pendingReading.next_section_title ?? null,
      };
      stage3Remaining = 1;
    }
  }

  if (stage3Payload.mode === 'none') {
    const pendingVideo = (input.videoWorksheets ?? []).find(
      (vw) => !vw.submission && canBoost(`video:${vw.assignment.id}`)
    );
    if (pendingVideo) {
      stage3Payload = {
        mode: 'video_worksheet',
        assignmentId: pendingVideo.assignment.id,
        title: pendingVideo.assignment.title,
      };
      stage3Remaining = 1;
    }
  }

  if (stage3Payload.mode === 'none') {
    const pendingWriting = (input.writingTasks ?? []).find(
      (wt) =>
        (wt.submission?.workflow_status === 'needs_redo' ||
          !wt.submission ||
          wt.submission.workflow_status === 'not_started') &&
        canBoost(`writing:${wt.id}`)
    );
    if (pendingWriting) {
      stage3Payload = {
        mode: 'writing_rewrite',
        taskId: pendingWriting.id,
        title: pendingWriting.title,
      };
      stage3Remaining = 1;
    }
  }

  if (stage3Payload.mode === 'none') {
    const pendingSpeaking = (input.speakingTasks ?? []).find(
      (sp) =>
        (sp.submission?.workflow_status === 'needs_redo' ||
          !sp.submission ||
          sp.submission.workflow_status === 'not_started') &&
        canBoost(`speaking:${sp.id}`)
    );
    if (pendingSpeaking) {
      stage3Payload = {
        mode: 'speaking_redo',
        taskId: pendingSpeaking.id,
        title: pendingSpeaking.title,
      };
      stage3Remaining = 1;
    }
  }

  const stage3CompletedCount = completed.reflex;
  const stage3Minutes = stage3Remaining === 0 ? 0 : 4;

  const stage3Summary: DailyGuidedStageSummary = {
    id: 'reflex_boost',
    stageNumber: 3,
    title: 'Phản xạ & Kỹ năng 8 Phân hệ',
    shortLabel: 'Phản xạ ngắn',
    description:
      stage3Payload.mode === 'listening_redo'
        ? `Nghe chép & chọn lại ${stage3Payload.targetItems.length} câu trọng điểm trong "${stage3Payload.record.task.title}".`
        : stage3Payload.mode === 'structure_clinic'
          ? `Thực hành 1 phiếu Cấu trúc trọng tâm: "${stage3Payload.clinic.target_structure || stage3Payload.clinic.title}".`
          : stage3Payload.mode === 'speed_reading'
            ? `Luyện 1 bài Đọc nhanh phản xạ: "${stage3Payload.task.title}".`
            : stage3Payload.mode === 'reading_redo'
              ? `Đọc mở rộng: "${stage3Payload.title}"${stage3Payload.nextSectionTitle ? ` · ${stage3Payload.nextSectionTitle}` : ''}.`
              : stage3Payload.mode === 'video_worksheet'
                ? `Hoàn thành Video Worksheet: "${stage3Payload.title}".`
                : stage3Payload.mode === 'writing_rewrite'
                  ? `Viết / sửa bài Writing: "${stage3Payload.title}".`
                  : stage3Payload.mode === 'speaking_redo'
                    ? `Luyện nói Speaking: "${stage3Payload.title}".`
                    : stage3CompletedCount > 0
                      ? 'Đã hoàn thành chặng Phản xạ hôm nay.'
                      : 'Chưa có bài kỹ năng tồn đọng hôm nay.',
    durationLabel: stage3Minutes > 0 ? `~${stage3Minutes} phút` : '0 phút',
    estimatedMinutes: stage3Minutes,
    remainingCount: stage3Remaining,
    completedTodayCount: stage3CompletedCount,
    skipped: stage3Remaining === 0,
    status:
      stage3Remaining > 0
        ? 'pending'
        : stage3CompletedCount > 0
          ? 'completed'
          : 'skipped',
  };

  const stages: [
    DailyGuidedStageSummary,
    DailyGuidedStageSummary,
    DailyGuidedStageSummary,
  ] = [stage1Summary, stage2Summary, stage3Summary];

  const activeStages = stages.filter((s) => !s.skipped);
  const rawTotalMinutes = activeStages.reduce((sum, s) => sum + s.estimatedMinutes, 0);
  const estimatedTotalMinutes =
    activeStages.length === 0 ? 0 : Math.max(2, rawTotalMinutes);

  const completedTodayTotal =
    stage1CompletedCount + stage2CompletedCount + stage3CompletedCount;
  const remainingTodayTotal = stage1Remaining + stage2Remaining + stage3Remaining;
  const isAllClearToday = activeStages.length === 0;
  const hasCompletedSessionToday =
    isAllClearToday && completedTodayTotal > 0;

  return {
    studentId: input.studentId,
    dateKey,
    generatedAtIso: nowIso,
    level, budget,
    stage1: {
      ...stage1Summary,
      items: plannedVocabItems,
      totalDueCount: duePendingCards.length,
      activeRecallCount: plannedVocabItems.filter(
        (i) => i.plannedDirection === 'vi_media_to_en'
      ).length,
    },
    stage2: {
      ...stage2Summary,
      payload: stage2Payload,
      eligibleUnlockedErrorCount: unlockedErrors.length,
      lockedUnder24hErrorCount,
    },
    stage3: {
      ...stage3Summary,
      payload: stage3Payload,
    },
    stages,
    activeStages,
    estimatedTotalMinutes,
    completedTodayTotal,
    remainingTodayTotal,
    isAllClearToday,
    hasCompletedSessionToday,
    persisted,
  };
}
