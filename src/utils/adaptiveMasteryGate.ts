import type {
  ClinicConceptPoolQuestion,
  ConceptGateMistakeLogItem,
  ConceptGateTelemetry,
} from '../types';

export interface ConstructMasteryStatus {
  construct_id: string;
  construct_label_vi: string;
  requiredStreak: 1 | 2;
  currentStreak: number;
  everFailed: boolean;
  mastered: boolean;
}

export interface DisplayedGateOption {
  originalIndex: number;
  text: string;
}

export interface MasteryGateState {
  constructOrder: string[];
  constructStatus: Record<string, ConstructMasteryStatus>;
  currentQuestionId: string | null;
  displayOptions: DisplayedGateOption[];
  phase: 'answering' | 'wrong_locked' | 'correct_feedback' | 'all_mastered';
  lastChosenOriginalIndex: number | null;
  lastDiagnosticFeedbackVi: string | null;
  reflectionLockSeconds: number;
  requiresTheoryReview: boolean;
  theoryReviewLockSeconds: number;
  theoryHintSection: 'core_meaning' | 'formulas' | 'xray_mistakes';
  usedQuestionIdsByConstruct: Record<string, string[]>;
  totalAttempts: number;
  totalMistakes: number;
  mistakesLog: ConceptGateMistakeLogItem[];
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function shuffleOptionIndices(
  optionCount: number,
  seedKey: string
): number[] {
  const indices = Array.from({ length: optionCount }, (_, i) => i);
  let h = hashSeed(seedKey) || 1;
  for (let i = indices.length - 1; i > 0; i--) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const j = Math.abs(h) % (i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices;
}

function buildDisplayedOptions(
  question: ClinicConceptPoolQuestion,
  seedKey: string
): DisplayedGateOption[] {
  const order = shuffleOptionIndices(question.options.length, seedKey);
  return order.map((originalIndex) => ({
    originalIndex,
    text: question.options[originalIndex] ?? '',
  }));
}

function pickNextQuestionForConstruct(
  pool: readonly ClinicConceptPoolQuestion[],
  constructId: string,
  usedIds: readonly string[],
  excludeQuestionId: string | null
): ClinicConceptPoolQuestion | null {
  const candidates = pool.filter((q) => q.construct_id === constructId);
  if (candidates.length === 0) return null;

  const usedSet = new Set(usedIds);
  const unseen = candidates.filter(
    (q) => !usedSet.has(q.id) && q.id !== excludeQuestionId
  );
  if (unseen.length > 0) return unseen[0];

  const nonRepeating = candidates.filter((q) => q.id !== excludeQuestionId);
  if (nonRepeating.length > 0) return nonRepeating[0];

  return candidates[0];
}

export function initMasteryGateState(
  pool: readonly ClinicConceptPoolQuestion[],
  seedKey: string = 'clinic-gate'
): MasteryGateState {
  const constructOrder: string[] = [];
  const constructStatus: Record<string, ConstructMasteryStatus> = {};

  for (const q of pool) {
    if (!constructStatus[q.construct_id]) {
      constructOrder.push(q.construct_id);
      constructStatus[q.construct_id] = {
        construct_id: q.construct_id,
        construct_label_vi: q.construct_label_vi,
        requiredStreak: 1,
        currentStreak: 0,
        everFailed: false,
        mastered: false,
      };
    }
  }

  if (constructOrder.length === 0) {
    return {
      constructOrder: [],
      constructStatus: {},
      currentQuestionId: null,
      displayOptions: [],
      phase: 'all_mastered',
      lastChosenOriginalIndex: null,
      lastDiagnosticFeedbackVi: null,
      reflectionLockSeconds: 0,
      requiresTheoryReview: false,
      theoryReviewLockSeconds: 0,
      theoryHintSection: 'xray_mistakes',
      usedQuestionIdsByConstruct: {},
      totalAttempts: 0,
      totalMistakes: 0,
      mistakesLog: [],
    };
  }

  const firstConstruct = constructOrder[0];
  const firstQ = pickNextQuestionForConstruct(pool, firstConstruct, [], null);
  return {
    constructOrder,
    constructStatus,
    currentQuestionId: firstQ?.id ?? null,
    displayOptions: firstQ
      ? buildDisplayedOptions(firstQ, `${seedKey}:${firstQ.id}:0`)
      : [],
    phase: firstQ ? 'answering' : 'all_mastered',
    lastChosenOriginalIndex: null,
    lastDiagnosticFeedbackVi: null,
    reflectionLockSeconds: 0,
    requiresTheoryReview: false,
    theoryReviewLockSeconds: 0,
    theoryHintSection: firstQ?.theory_section_hint ?? 'xray_mistakes',
    usedQuestionIdsByConstruct: firstQ
      ? { [firstConstruct]: [firstQ.id] }
      : {},
    totalAttempts: 0,
    totalMistakes: 0,
    mistakesLog: [],
  };
}

/**
 * Evaluates a student's option choice on the current question.
 * - When `phase !== 'answering'`, clicks are strictly ignored (no guessing remaining options!).
 * - When WRONG: NEVER returns the right answer; returns ONLY the distractor feedback for
 *   the chosen wrong option, sets `requiredStreak = 2`, `reflectionLockSeconds = 8`, and
 *   triggers `requiresTheoryReview = true` (`theoryReviewLockSeconds = 15`) on every 3rd error.
 */
export function submitMasteryGateAnswer(
  state: MasteryGateState,
  pool: readonly ClinicConceptPoolQuestion[],
  chosenOriginalIndex: number,
  nowIso: string = new Date().toISOString()
): MasteryGateState {
  if (state.phase !== 'answering' || !state.currentQuestionId) {
    return state;
  }

  const question = pool.find((q) => q.id === state.currentQuestionId);
  if (!question) return state;

  const isCorrect = chosenOriginalIndex === question.correct_index;
  const totalAttempts = state.totalAttempts + 1;
  const curConstruct = state.constructStatus[question.construct_id];
  if (!curConstruct) return state;

  if (isCorrect) {
    const nextStreak = curConstruct.currentStreak + 1;
    const nowMastered = nextStreak >= curConstruct.requiredStreak;
    const nextConstructStatus: Record<string, ConstructMasteryStatus> = {
      ...state.constructStatus,
      [question.construct_id]: {
        ...curConstruct,
        currentStreak: nextStreak,
        mastered: nowMastered,
      },
    };
    const allMastered = state.constructOrder.every(
      (cid) => nextConstructStatus[cid]?.mastered
    );

    const feedback =
      question.option_feedback_vi[chosenOriginalIndex] ||
      'Chính xác! Em đã phân tích đúng bản chất ngữ pháp – ngữ nghĩa của tình huống này.';

    return {
      ...state,
      constructStatus: nextConstructStatus,
      phase: allMastered ? 'all_mastered' : 'correct_feedback',
      lastChosenOriginalIndex: chosenOriginalIndex,
      lastDiagnosticFeedbackVi: feedback,
      reflectionLockSeconds: 0,
      requiresTheoryReview: false,
      theoryReviewLockSeconds: 0,
      totalAttempts,
    };
  }

  // WRONG CHOICE -> LOCK QUESTION IMMEDIATELY, NEVER REVEAL CORRECT ANSWER
  const totalMistakes = state.totalMistakes + 1;
  const triggerTheoryLock = totalMistakes % 3 === 0;
  const distractorFeedback =
    question.option_feedback_vi[chosenOriginalIndex] ||
    'Phương án này vi phạm quy tắc trọng tâm của cấu trúc. Em đọc kỹ lại bảng Công thức và Soi lỗi X-Ray nhé.';

  const nextConstructStatus: Record<string, ConstructMasteryStatus> = {
    ...state.constructStatus,
    [question.construct_id]: {
      ...curConstruct,
      everFailed: true,
      currentStreak: 0,
      requiredStreak: 2,
      mastered: false,
    },
  };

  const logEntry: ConceptGateMistakeLogItem = {
    question_id: question.id,
    construct_id: question.construct_id,
    chosen_option_text: question.options[chosenOriginalIndex] ?? '',
    diagnostic_vi: distractorFeedback,
    timestamp: nowIso,
  };

  return {
    ...state,
    constructStatus: nextConstructStatus,
    phase: 'wrong_locked',
    lastChosenOriginalIndex: chosenOriginalIndex,
    lastDiagnosticFeedbackVi: distractorFeedback,
    reflectionLockSeconds: 8,
    requiresTheoryReview: triggerTheoryLock,
    theoryReviewLockSeconds: triggerTheoryLock ? 15 : 0,
    theoryHintSection: question.theory_section_hint ?? 'xray_mistakes',
    totalAttempts,
    totalMistakes,
    mistakesLog: [...state.mistakesLog, logEntry],
  };
}

/**
 * Advances to a brand-new question (never repeating the just-missed question immediately)
 * with freshly randomized A/B/C/D order.
 */
export function advanceMasteryGateQuestion(
  state: MasteryGateState,
  pool: readonly ClinicConceptPoolQuestion[],
  seedKey: string = 'clinic-gate'
): MasteryGateState {
  if (state.phase === 'all_mastered') return state;

  const allMastered = state.constructOrder.every(
    (cid) => state.constructStatus[cid]?.mastered
  );
  if (allMastered) {
    return { ...state, phase: 'all_mastered' };
  }

  const currentQuestion = pool.find((q) => q.id === state.currentQuestionId) ?? null;

  // Prefer keeping the current construct if it just missed OR hasn't reached its streak yet,
  // otherwise advance to the next unmastered construct in order.
  let targetConstructId: string | null = null;
  if (
    currentQuestion &&
    !state.constructStatus[currentQuestion.construct_id]?.mastered &&
    (state.phase === 'wrong_locked' ||
      (state.constructStatus[currentQuestion.construct_id]?.currentStreak ?? 0) > 0)
  ) {
    targetConstructId = currentQuestion.construct_id;
  } else {
    targetConstructId =
      state.constructOrder.find((cid) => !state.constructStatus[cid]?.mastered) ?? null;
  }

  if (!targetConstructId) {
    return { ...state, phase: 'all_mastered' };
  }

  const usedIds = state.usedQuestionIdsByConstruct[targetConstructId] ?? [];
  const nextQ = pickNextQuestionForConstruct(
    pool,
    targetConstructId,
    usedIds,
    state.currentQuestionId
  );

  if (!nextQ) {
    return { ...state, phase: 'all_mastered' };
  }

  const nextUsedForConstruct = usedIds.includes(nextQ.id)
    ? [...usedIds]
    : [...usedIds, nextQ.id];

  return {
    ...state,
    currentQuestionId: nextQ.id,
    displayOptions: buildDisplayedOptions(
      nextQ,
      `${seedKey}:${nextQ.id}:${state.totalAttempts}`
    ),
    phase: 'answering',
    lastChosenOriginalIndex: null,
    lastDiagnosticFeedbackVi: null,
    reflectionLockSeconds: 0,
    requiresTheoryReview: false,
    theoryReviewLockSeconds: 0,
    theoryHintSection: nextQ.theory_section_hint ?? 'xray_mistakes',
    usedQuestionIdsByConstruct: {
      ...state.usedQuestionIdsByConstruct,
      [targetConstructId]: nextUsedForConstruct,
    },
  };
}

export function isMasteryGateComplete(state: MasteryGateState): boolean {
  return (
    state.phase === 'all_mastered' ||
    (state.constructOrder.length > 0 &&
      state.constructOrder.every((cid) => state.constructStatus[cid]?.mastered))
  );
}

export function toConceptGateTelemetry(state: MasteryGateState): ConceptGateTelemetry {
  const failed_constructs = state.constructOrder.filter(
    (cid) => state.constructStatus[cid]?.everFailed
  );
  const mastered_constructs = state.constructOrder.filter(
    (cid) => state.constructStatus[cid]?.mastered
  );
  return {
    total_attempts: state.totalAttempts,
    total_mistakes: state.totalMistakes,
    failed_constructs,
    mastered_constructs,
    mistakes_log: state.mistakesLog,
  };
}
