import type {
  ReadingActivityRecord,
  TrueFalseItem,
  TrueFalsePayload,
} from '../types/reading';
import { resolveTrueFalseItemReview } from './readingEngine';

export const LISTENING_TF_SPEED_OPTIONS = [0.85, 1, 1.15] as const;
export type ListeningTfSpeed = (typeof LISTENING_TF_SPEED_OPTIONS)[number];

export interface SpeakerTrueFalseItemEntry {
  item: TrueFalseItem;
  /** 0-based index in the full activity item list */
  globalIndex: number;
  /** 1-based display number */
  numberLabel: string;
}

export interface SpeakerTrueFalseGroup {
  key: string;
  speaker: string | null;
  entries: SpeakerTrueFalseItemEntry[];
  /** Human range like "1–2" or "3" */
  rangeLabel: string;
}

export interface TrueFalseAnsweredProgress {
  answered: number;
  total: number;
  complete: boolean;
  percent: number;
}

export interface TrueFalseReviewScoreSummary {
  correct: number;
  wrong: number;
  unanswered: number;
  unconfigured: number;
  total: number;
  hasKey: boolean;
}

export function formatClockSec(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatSpeedLabel(rate: number): string {
  if (rate === 1) return '1.0x';
  return `${rate}x`;
}

export function hasEvidenceWindow(item: Pick<TrueFalseItem, 'evidenceStartSec' | 'evidenceEndSec'>): boolean {
  const start = item.evidenceStartSec;
  const end = item.evidenceEndSec;
  return (
    typeof start === 'number' &&
    typeof end === 'number' &&
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    start >= 0 &&
    end > start
  );
}

export function isListeningTrueFalseActivity(
  activity: Pick<ReadingActivityRecord, 'activity_type' | 'payload'>
): boolean {
  if (activity.activity_type !== 'true_false') return false;
  const payload = activity.payload as (TrueFalsePayload & {
    audio_url?: string | null;
    audio_max_plays?: number | null;
  }) | null;
  if (!payload) return false;
  if (typeof payload.audio_url === 'string' && payload.audio_url.trim().length > 0) return true;
  if (payload.require_false_reason === true) return true;
  if (typeof payload.audio_max_plays === 'number' && payload.audio_max_plays > 0) return true;
  return (payload.items ?? []).some(
    (item) =>
      Boolean(item?.speaker?.trim()) ||
      hasEvidenceWindow(item ?? {}) ||
      Boolean(item?.transcript?.trim())
  );
}

export function groupTrueFalseItemsBySpeaker(
  items: readonly TrueFalseItem[],
  labelMap?: ReadonlyMap<string, string>
): { hasSpeakerGroups: boolean; groups: SpeakerTrueFalseGroup[] } {
  const normalizedEntries: SpeakerTrueFalseItemEntry[] = items.map((item, globalIndex) => ({
    item,
    globalIndex,
    numberLabel: labelMap?.get(item.id) ?? String(globalIndex + 1),
  }));

  const hasSpeakerGroups = normalizedEntries.some(
    (entry) => Boolean(entry.item.speaker?.trim())
  );

  if (!hasSpeakerGroups) {
    return {
      hasSpeakerGroups: false,
      groups:
        normalizedEntries.length === 0
          ? []
          : [
              {
                key: 'all',
                speaker: null,
                entries: normalizedEntries,
                rangeLabel:
                  normalizedEntries.length === 1
                    ? normalizedEntries[0].numberLabel
                    : `${normalizedEntries[0].numberLabel}–${normalizedEntries[normalizedEntries.length - 1].numberLabel}`,
              },
            ],
    };
  }

  const groups: SpeakerTrueFalseGroup[] = [];
  for (const entry of normalizedEntries) {
    const cleanSpeaker = entry.item.speaker?.trim() || null;
    const prev = groups[groups.length - 1];
    const prevNorm = prev?.speaker?.toLowerCase() ?? null;
    const curNorm = cleanSpeaker?.toLowerCase() ?? null;
    if (prev && prevNorm === curNorm) {
      prev.entries.push(entry);
    } else {
      groups.push({
        key: `group-${groups.length}-${curNorm ?? 'general'}`,
        speaker: cleanSpeaker,
        entries: [entry],
        rangeLabel: entry.numberLabel,
      });
    }
  }

  for (const group of groups) {
    const first = group.entries[0]?.numberLabel ?? '';
    const last = group.entries[group.entries.length - 1]?.numberLabel ?? '';
    group.rangeLabel = group.entries.length <= 1 ? first : `${first}–${last}`;
  }

  return { hasSpeakerGroups: true, groups };
}

export function countTrueFalseAnswered(
  items: readonly TrueFalseItem[],
  answers: Record<string, boolean> | null | undefined
): TrueFalseAnsweredProgress {
  const total = items.length;
  if (total === 0) return { answered: 0, total: 0, complete: false, percent: 0 };
  const safeAnswers = answers && typeof answers === 'object' ? answers : {};
  let answered = 0;
  for (const item of items) {
    if (typeof safeAnswers[item.id] === 'boolean') answered += 1;
  }
  return {
    answered,
    total,
    complete: answered === total,
    percent: Math.round((answered / total) * 100),
  };
}

export function computeTrueFalseReviewScore(
  items: readonly TrueFalseItem[],
  answers: Record<string, boolean> | null | undefined,
  answerKey: Record<string, boolean> | null | undefined
): TrueFalseReviewScoreSummary {
  const safeAnswers = answers && typeof answers === 'object' ? answers : {};
  const safeKey = answerKey && typeof answerKey === 'object' ? answerKey : {};
  let correct = 0;
  let wrong = 0;
  let unanswered = 0;
  let unconfigured = 0;

  for (const item of items) {
    const r = resolveTrueFalseItemReview(safeAnswers[item.id], safeKey[item.id]);
    if (r.status === 'correct') correct += 1;
    else if (r.status === 'wrong') wrong += 1;
    else if (r.status === 'unanswered') unanswered += 1;
    else unconfigured += 1;
  }

  return {
    correct,
    wrong,
    unanswered,
    unconfigured,
    total: items.length,
    hasKey: correct + wrong + unanswered > 0,
  };
}

export function nextKeyboardTrueFalseIndex(
  currentIndex: number,
  key: string,
  total: number
): number | null {
  if (total <= 0) return null;
  if (key === 'ArrowDown') {
    if (currentIndex < 0) return 0;
    return Math.min(total - 1, currentIndex + 1);
  }
  if (key === 'ArrowUp') {
    if (currentIndex < 0) return total - 1;
    return Math.max(0, currentIndex - 1);
  }
  return null;
}

export function shouldRevealTranscriptAfterEvidencePlay(playCount: number): boolean {
  return Number.isFinite(playCount) && playCount >= 2;
}

export function normalizeTrueFalseReasonsMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function validateAudioMaxPlays(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(99, Math.floor(num));
}

export function parseOptionalSecond(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 10) / 10;
}

export function sanitizeTrueFalseItem(item: TrueFalseItem): TrueFalseItem {
  const speaker = typeof item.speaker === 'string' && item.speaker.trim() ? item.speaker.trim() : null;
  const transcript =
    typeof item.transcript === 'string' && item.transcript.trim() ? item.transcript.trim() : null;
  const start = parseOptionalSecond(item.evidenceStartSec);
  const rawEnd = parseOptionalSecond(item.evidenceEndSec);
  const end = start !== null && rawEnd !== null && rawEnd > start ? rawEnd : null;

  const cleaned: TrueFalseItem = {
    id: item.id,
    text: item.text,
  };
  if (speaker) cleaned.speaker = speaker;
  if (start !== null && end !== null) {
    cleaned.evidenceStartSec = start;
    cleaned.evidenceEndSec = end;
  }
  if (transcript) cleaned.transcript = transcript;
  return cleaned;
}

export function getListenCountStorageKey(activityId: string, studentId?: string | null): string {
  return `toeic:ltf-plays:${studentId?.trim() || 'anon'}:${activityId}`;
}

export function readStoredListenCount(activityId: string, studentId?: string | null): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(getListenCountStorageKey(activityId, studentId));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function writeStoredListenCount(
  activityId: string,
  count: number,
  studentId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getListenCountStorageKey(activityId, studentId),
      String(Math.max(0, Math.floor(count)))
    );
  } catch {
    // ignore storage errors
  }
}
