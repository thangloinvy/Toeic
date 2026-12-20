export type MicInputLevel = 'silent' | 'good' | 'loud';

export const SPEAKING_MIC_LEVEL_LABELS: Record<MicInputLevel, string> = {
  silent: 'Im lặng',
  good: 'Âm lượng tốt',
  loud: 'Hơi lớn',
};

const MIN_BAR = 0.06;

/**
 * Downsample time-domain PCM bytes (0..255, center 128) from an AnalyserNode
 * into normalized RMS waveform bar heights in [0.06, 1].
 */
export function computeWaveformBars(
  timeDomainData: ArrayLike<number>,
  barCount = 28
): number[] {
  const safeCount = Math.max(1, Math.floor(barCount));
  const len = timeDomainData.length;
  if (len === 0) return Array.from({ length: safeCount }, () => MIN_BAR);

  const bucketSize = len / safeCount;
  const bars: number[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const start = Math.floor(i * bucketSize);
    const end = Math.max(start + 1, Math.min(len, Math.floor((i + 1) * bucketSize)));
    let sumSq = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      const sample = (timeDomainData[j] - 128) / 128;
      sumSq += sample * sample;
      count += 1;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    // Scale speech RMS (~0.02..0.45) comfortably onto [0.06, 1]
    const normalized = Math.max(MIN_BAR, Math.min(1, Number((rms * 2.4).toFixed(3))));
    bars.push(normalized);
  }
  return bars;
}

export function classifyMicInputLevel(bars: readonly number[]): MicInputLevel {
  if (bars.length === 0) return 'silent';
  let peak = 0;
  let sum = 0;
  for (const b of bars) {
    if (b > peak) peak = b;
    sum += b;
  }
  const avg = sum / bars.length;
  if (peak < 0.14 && avg < 0.09) return 'silent';
  if (peak >= 0.88 && avg >= 0.58) return 'loud';
  return 'good';
}

export function pickSupportedAudioMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (t: string) => MediaRecorder.isTypeSupported(t)
      : null);
  if (!checker) return null;

  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  for (const candidate of candidates) {
    try {
      if (checker(candidate)) return candidate;
    } catch {
      // ignore unsupported query errors
    }
  }
  return null;
}

export function audioExtensionForMime(mimeType: string | null | undefined): string {
  const lower = String(mimeType ?? '').toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  return 'webm';
}

export function formatRecordingClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}
