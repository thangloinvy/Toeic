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
    [...arr].sort((a, b) => {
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

export function gradeVocabCard(card: VocabCardRecord, grade: SrsGrade): VocabCardRecord {
  const today = getTodayDateString();
  const intervals = [1, 3, 7, 14, 30];

  let nextLevel = card.mastery_level;
  let days = 1;
  let nextCohort = card.cohort;

  if (grade === 'forgot') {
    nextLevel = 1;
    days = 1;
    nextCohort = 'recent';
  } else if (grade === 'vague') {
    nextLevel = Math.max(1, card.mastery_level);
    days = 3;
  } else {
    nextLevel = Math.min(5, card.mastery_level + 1);
    days = intervals[nextLevel - 1] ?? 14;
    if (nextLevel >= 2) nextCohort = 'older';
  }

  return {
    ...card,
    mastery_level: nextLevel,
    cohort: nextCohort,
    next_review_at: addDaysIso(today, days),
  };
}
