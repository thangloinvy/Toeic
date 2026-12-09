import type { ReadingSectionCategory } from '../types/reading';

export interface ChapterAudioSegment {
  sectionId: string;
  title: string;
  wordCount: number;
  startSec: number;
  endSec: number;
  included: boolean;
}

export function formatAudioTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const rem = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function parseAudioTimestamp(raw: string): number | null {
  const clean = String(raw ?? '').trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) {
    const val = Number(clean);
    return Number.isFinite(val) && val >= 0 ? Math.floor(val) : null;
  }
  const parts = clean.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) {
    return Math.floor(parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return Math.floor(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return null;
}

export function computeProportionalChapterSegments(
  sections: Array<{
    id: string;
    title: string;
    word_count?: number | null;
    content_markdown?: string | null;
    category: ReadingSectionCategory;
    audio_start_sec?: number | null;
    audio_end_sec?: number | null;
  }>,
  totalDurationSec: number
): ChapterAudioSegment[] {
  const totalSec = Math.max(0, Math.round(Number(totalDurationSec) || 0));
  if (sections.length === 0) return [];

  const withFlags = sections.map((sec) => {
    const words = Math.max(0, Number(sec.word_count ?? 0) || 0);
    const hasStory = Boolean(sec.content_markdown?.trim()) || words > 0;
    const isStoryOrPre =
      sec.category === 'pre_reading' ||
      sec.category === 'chapter_check' ||
      sec.category === 'vocabulary' ||
      hasStory;
    const included = hasStory && isStoryOrPre;
    return {
      sectionId: sec.id,
      title: sec.title,
      wordCount: words > 0 ? words : hasStory ? 50 : 0,
      included,
    };
  });

  const active = withFlags.filter((s) => s.included);
  if (active.length === 0 || totalSec <= 0) {
    return withFlags.map((s) => ({ ...s, startSec: 0, endSec: 0 }));
  }

  const totalWords = active.reduce((sum, s) => sum + Math.max(1, s.wordCount), 0);
  const minSlice = totalSec >= active.length * 10 ? 10 : Math.max(1, Math.floor(totalSec / active.length));

  // First compute exact floating slices, then round monotonically to cover [0, totalSec]
  let cursor = 0;
  const allocated = new Map<string, { startSec: number; endSec: number }>();

  active.forEach((item, idx) => {
    const startSec = cursor;
    let endSec: number;
    if (idx === active.length - 1) {
      endSec = totalSec;
    } else {
      const remainingItems = active.length - 1 - idx;
      const maxAllowedEnd = totalSec - remainingItems * minSlice;
      const proportional = Math.round(
        (Math.max(1, item.wordCount) / totalWords) * totalSec
      );
      endSec = Math.min(maxAllowedEnd, Math.max(startSec + minSlice, startSec + proportional));
    }
    allocated.set(item.sectionId, { startSec, endSec });
    cursor = endSec;
  });

  return withFlags.map((s) => {
    const range = allocated.get(s.sectionId);
    return {
      ...s,
      startSec: range?.startSec ?? 0,
      endSec: range?.endSec ?? 0,
    };
  });
}

export function snapSegmentsToNearestSilence(
  segments: ChapterAudioSegment[],
  silenceMidpointsSec: number[],
  maxSnapWindowSec = 12
): ChapterAudioSegment[] {
  if (silenceMidpointsSec.length === 0 || segments.length === 0) return segments;
  const sortedSilences = [...silenceMidpointsSec]
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (sortedSilences.length === 0) return segments;

  const result = segments.map((s) => ({ ...s }));
  const includedIndices = result
    .map((s, idx) => (s.included ? idx : -1))
    .filter((idx) => idx >= 0);

  for (let k = 0; k < includedIndices.length - 1; k++) {
    const curIdx = includedIndices[k];
    const nextIdx = includedIndices[k + 1];
    const boundary = result[curIdx].endSec;

    let bestMid: number | null = null;
    let bestDist = maxSnapWindowSec + 0.001;
    for (const mid of sortedSilences) {
      const dist = Math.abs(mid - boundary);
      if (dist <= maxSnapWindowSec && dist < bestDist) {
        bestDist = dist;
        bestMid = Math.round(mid);
      }
    }

    if (
      bestMid !== null &&
      bestMid > result[curIdx].startSec + 4 &&
      bestMid < result[nextIdx].endSec - 4
    ) {
      result[curIdx].endSec = bestMid;
      result[nextIdx].startSec = bestMid;
    }
  }

  return result;
}

export async function detectAudioSilenceMidpointsBestEffort(
  audioUrl: string
): Promise<number[]> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return [];
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return [];

  try {
    const res = await fetch(audioUrl, { mode: 'cors' });
    if (!res.ok) return [];
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 80 * 1024 * 1024) return [];

    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(buf);
      const data = decoded.getChannelData(0);
      const sr = decoded.sampleRate || 44100;
      const stepSamples = Math.max(1, Math.floor(sr * 0.25)); // 250ms windows
      const midpoints: number[] = [];

      let silenceStartIdx: number | null = null;
      const minGapWindows = 3; // >= 0.75s silence

      for (let w = 0; w * stepSamples < data.length; w++) {
        const start = w * stepSamples;
        const end = Math.min(data.length, start + stepSamples);
        let sqSum = 0;
        const sampleStride = Math.max(1, Math.floor((end - start) / 120));
        let count = 0;
        for (let i = start; i < end; i += sampleStride) {
          const v = data[i];
          sqSum += v * v;
          count += 1;
        }
        const rms = count > 0 ? Math.sqrt(sqSum / count) : 0;
        if (rms < 0.015) {
          if (silenceStartIdx === null) silenceStartIdx = w;
        } else {
          if (silenceStartIdx !== null && w - silenceStartIdx >= minGapWindows) {
            const midSec = ((silenceStartIdx + w) / 2) * 0.25;
            midpoints.push(Number(midSec.toFixed(1)));
          }
          silenceStartIdx = null;
        }
      }

      return midpoints;
    } finally {
      await ctx.close().catch(() => undefined);
    }
  } catch {
    return [];
  }
}
