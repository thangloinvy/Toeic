import { fetchAssetBuffer } from './auditionAssetCache';
import {
  detectAuditionBeatGridFromPcm,
  type AutoBeatGridResult,
} from './auditionMusicMath';

export const DEFAULT_AUTO_BEAT_FALLBACK: AutoBeatGridResult = {
  bpm: 112,
  firstBeatSec: 0,
  previewStartSec: 0,
  durationSec: 0,
  confidence: 0,
  method: 'fallback',
};

/**
 * Analyzes an already-decoded Web AudioBuffer to detect BPM, Beat-1 phase, and chorus preview start.
 */
export function analyzeAuditionAudioBuffer(buffer: AudioBuffer): AutoBeatGridResult {
  if (!buffer || buffer.length === 0) return DEFAULT_AUTO_BEAT_FALLBACK;
  let mono: Float32Array;
  if (buffer.numberOfChannels > 1) {
    const ch0 = buffer.getChannelData(0);
    const ch1 = buffer.getChannelData(1);
    mono = new Float32Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      mono[i] = 0.5 * (ch0[i] + ch1[i]);
    }
  } else {
    mono = buffer.getChannelData(0);
  }
  return detectAuditionBeatGridFromPcm(mono, buffer.sampleRate);
}

/**
 * Decodes raw audio bytes via a temporary AudioContext and runs automatic beat detection.
 * Never throws; returns DEFAULT_AUTO_BEAT_FALLBACK on unsupported/corrupt/blocked audio.
 */
export async function analyzeAuditionAudioArrayBuffer(
  bytes: ArrayBuffer
): Promise<AutoBeatGridResult> {
  if (typeof window === 'undefined' || !bytes || bytes.byteLength < 64) {
    return DEFAULT_AUTO_BEAT_FALLBACK;
  }
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return DEFAULT_AUTO_BEAT_FALLBACK;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtor();
    const decoded = await ctx.decodeAudioData(bytes.slice(0));
    return analyzeAuditionAudioBuffer(decoded);
  } catch {
    return DEFAULT_AUTO_BEAT_FALLBACK;
  } finally {
    if (ctx) void ctx.close().catch(() => undefined);
  }
}

/** Analyzes a local File selected by the teacher in parallel with uploading. */
export async function analyzeAuditionAudioFile(file: File): Promise<AutoBeatGridResult> {
  try {
    const bytes = await file.arrayBuffer();
    return await analyzeAuditionAudioArrayBuffer(bytes);
  } catch {
    return DEFAULT_AUTO_BEAT_FALLBACK;
  }
}

/** Fetches (via the shared CORS-safe cache) and analyzes a remote song URL. */
export async function analyzeAuditionAudioUrl(url: string): Promise<AutoBeatGridResult> {
  const trimmed = url.trim();
  if (!trimmed) return DEFAULT_AUTO_BEAT_FALLBACK;
  try {
    const bytes = await fetchAssetBuffer(trimmed, { sizeHint: 4 * 1024 * 1024 });
    return await analyzeAuditionAudioArrayBuffer(bytes);
  } catch {
    return DEFAULT_AUTO_BEAT_FALLBACK;
  }
}
