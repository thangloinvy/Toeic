import { VocabCardRecord } from '../types';

export type SrsGrade = 'forgot' | 'vague' | 'solid';

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateIso: string, days: number): string {
  const clean = dateIso.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDateVi(iso: string): string {
  if (!iso) return '';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function isRecentVocab(card: VocabCardRecord): boolean {
  return card.cohort === 'recent' || card.mastery_level <= 1;
}

export function buildOralQuizDeck(cards: VocabCardRecord[], maxCount = 8): VocabCardRecord[] {
  if (cards.length === 0) return [];
  const today = getTodayDateString();

  const sortByDue = (arr: VocabCardRecord[]) =>
    arr.toSorted((a, b) => {
      const aDue = a.next_review_at.slice(0, 10) <= today ? 0 : 1;
      const bDue = b.next_review_at.slice(0, 10) <= today ? 0 : 1;
      if (aDue !== bDue) return aDue - bDue;
      return a.next_review_at.localeCompare(b.next_review_at);
    });

  const recentPool = sortByDue(cards.filter((c) => isRecentVocab(c)));
  const olderPool = sortByDue(cards.filter((c) => !isRecentVocab(c)));

  const half = Math.max(1, Math.floor(maxCount / 2));
  const pickedRecent = recentPool.slice(0, half);
  const pickedOlder = olderPool.slice(0, maxCount - pickedRecent.length);

  const selectedIds = new Set([...pickedRecent, ...pickedOlder].map((c) => c.id));
  const combined = [...pickedRecent, ...pickedOlder];

  if (combined.length < Math.min(maxCount, cards.length)) {
    for (const c of sortByDue(cards)) {
      if (!selectedIds.has(c.id)) {
        combined.push(c);
        selectedIds.add(c.id);
      }
      if (combined.length >= maxCount) break;
    }
  }

  const rList = combined.filter((c) => isRecentVocab(c));
  const oList = combined.filter((c) => !isRecentVocab(c));
  const out: VocabCardRecord[] = [];
  const len = Math.max(rList.length, oList.length);
  for (let i = 0; i < len; i++) {
    if (i < rList.length) out.push(rList[i]);
    if (i < oList.length) out.push(oList[i]);
  }
  return out;
}

const STARTER_STABILITY_DAYS = [1, 3, 7, 15, 30];
const MAX_STABILITY_DAYS = 365;

function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function daysBetweenIsoDates(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const toMs = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Adaptive FSRS-Lite memory scheduler:
 * - Preserves `mastery_level` in `1..5` (100% compatible with DB constraints & UI badges)
 * - Uncaps mature retention intervals up to 365 days via `stability_days` & `difficulty_score`
 * - Fixes the legacy level-5 `'vague'` bug by decaying both mastery_level and stability_days
 */
export function gradeVocabCard(card: VocabCardRecord, grade: SrsGrade): VocabCardRecord {
  const today = getTodayDateString();
  const prevLevel = clampNum(Math.round(card.mastery_level || 1), 1, 5);
  const prevStability =
    typeof card.stability_days === 'number' && Number.isFinite(card.stability_days) && card.stability_days > 0
      ? card.stability_days
      : (STARTER_STABILITY_DAYS[prevLevel - 1] ?? 1);
  const prevDifficulty =
    typeof card.difficulty_score === 'number' && Number.isFinite(card.difficulty_score)
      ? clampNum(card.difficulty_score, 1, 10)
      : 5.0;
  const prevLapses = Math.max(0, Number(card.lapse_count ?? 0) || 0);

  let nextLevel = prevLevel;
  let nextStability = prevStability;
  let nextDifficulty = prevDifficulty;
  let nextLapses = prevLapses;
  let nextCohort = card.cohort;

  if (grade === 'forgot') {
    nextLevel = 1;
    nextStability = 1;
    nextDifficulty = Number(clampNum(prevDifficulty + 1.2, 1, 10).toFixed(2));
    nextLapses = prevLapses + 1;
    nextCohort = 'recent';
  } else if (grade === 'vague') {
    nextLevel = prevLevel >= 2 ? prevLevel - 1 : 1;
    nextDifficulty = Number(clampNum(prevDifficulty + 0.45, 1, 10).toFixed(2));
    nextStability = Number(clampNum(Math.round(prevStability * 0.45), 2, 12).toFixed(2));
    if (nextLevel <= 1) nextCohort = 'recent';
  } else {
    nextLevel = Math.min(5, prevLevel + 1);
    nextDifficulty = Number(clampNum(prevDifficulty - 0.35, 1, 10).toFixed(2));
    if (nextLevel >= 2) nextCohort = 'older';

    if (prevLevel < 5 && prevStability < 30) {
      const baseDays = STARTER_STABILITY_DAYS[nextLevel - 1] ?? 30;
      const difficultyFactor = 1.15 - (nextDifficulty - 1) * 0.03; // ~0.88x..1.15x
      nextStability = Number(clampNum(Math.round(baseDays * difficultyFactor), baseDays >= 7 ? baseDays - 1 : baseDays, MAX_STABILITY_DAYS).toFixed(2));
    } else {
      // Mature FSRS expansion: 30d -> ~65d -> ~140d -> ~270d -> 365d
      const overdueDays = card.next_review_at ? Math.max(0, daysBetweenIsoDates(card.next_review_at, today)) : 0;
      const overdueBonus = overdueDays > 0 ? Math.min(0.35, (overdueDays / Math.max(1, prevStability)) * 0.25) : 0;
      const growthMultiplier = clampNum(2.35 - (nextDifficulty - 1) * 0.11 + overdueBonus, 1.35, 2.55);
      nextStability = Number(
        clampNum(Math.round(Math.max(30, prevStability) * growthMultiplier), 30, MAX_STABILITY_DAYS).toFixed(2)
      );
    }
  }

  const intervalDays = Math.max(1, Math.round(nextStability));

  return {
    ...card,
    mastery_level: nextLevel,
    stability_days: nextStability,
    difficulty_score: nextDifficulty,
    lapse_count: nextLapses,
    cohort: nextCohort,
    next_review_at: addDaysIso(today, intervalDays),
    last_reviewed_at: new Date().toISOString(),
  };
}

/**
 * Feeds Vocab Arcade accuracy back into FSRS scheduling:
 * - Missed words pull next_review_at forward to tomorrow and raise difficulty.
 * - Clean hits on due/near-due cards grant a gentle +20% stability boost.
 */
export function applyArcadeRecallSignal(
  card: VocabCardRecord,
  hitCount: number,
  missCount: number
): VocabCardRecord {
  const today = getTodayDateString();
  const prevStability =
    typeof card.stability_days === 'number' && card.stability_days > 0
      ? card.stability_days
      : (STARTER_STABILITY_DAYS[clampNum(card.mastery_level || 1, 1, 5) - 1] ?? 1);
  const prevDifficulty =
    typeof card.difficulty_score === 'number'
      ? clampNum(card.difficulty_score, 1, 10)
      : 5.0;

  if (missCount > 0) {
    const nextStability = Number(clampNum(Math.round(prevStability * 0.5), 1, 7).toFixed(2));
    return {
      ...card,
      mastery_level: Math.max(1, card.mastery_level - 1),
      stability_days: nextStability,
      difficulty_score: Number(clampNum(prevDifficulty + 0.6, 1, 10).toFixed(2)),
      lapse_count: Math.max(0, Number(card.lapse_count ?? 0) || 0) + 1,
      next_review_at: addDaysIso(today, Math.max(1, Math.round(nextStability))),
    };
  }

  if (hitCount > 0) {
    const daysUntilDue = daysBetweenIsoDates(today, card.next_review_at || today);
    if (daysUntilDue <= 1) {
      const boosted = Number(clampNum(Math.round(prevStability * 1.2 + 1), 2, MAX_STABILITY_DAYS).toFixed(2));
      return {
        ...card,
        stability_days: boosted,
        difficulty_score: Number(clampNum(prevDifficulty - 0.15, 1, 10).toFixed(2)),
        next_review_at: addDaysIso(today, Math.round(boosted)),
      };
    }
  }

  return card;
}
