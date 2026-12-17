/**
 * Pure helpers for Audition music sync (no DOM / WebAudio) so they are unit-testable.
 */

export interface TapTempoResult {
  bpm: number;
  intervalSec: number;
  /** Seconds (song time) of beat 1 estimated from the tap phase. */
  firstBeatSec: number;
  taps: number;
  /** 0..1 — how steady the teacher's taps were (1 = metronome-perfect). */
  confidence: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Estimates BPM + beat-grid phase from taps expressed in SONG time (audio.currentTime), not wall clock,
 * so seeking/pausing/latency of the tapping hand never skews the grid.
 * Needs >= 4 taps. Outlier intervals (missed / double taps) are rejected via the median.
 */
export function estimateBeatGridFromTaps(
  songTimesSec: number[],
  options?: { minBpm?: number; maxBpm?: number }
): TapTempoResult | null {
  const minBpm = options?.minBpm ?? 60;
  const maxBpm = options?.maxBpm ?? 200;
  const taps = songTimesSec.filter((t) => Number.isFinite(t) && t >= 0).sort((a, b) => a - b);
  if (taps.length < 4) return null;

  const rawIntervals: number[] = [];
  for (let i = 1; i < taps.length; i++) {
    rawIntervals.push(taps[i] - taps[i - 1]);
  }
  const med = median(rawIntervals);
  if (!(med > 0)) return null;

  // Assign every tap to a beat index (missed taps leave gaps, double taps are dropped), then fit a
  // straight line time = t0 + index * interval by least squares. Far less noisy than averaging gaps.
  const points: Array<{ idx: number; t: number }> = [{ idx: 0, t: taps[0] }];
  for (let i = 1; i < taps.length; i++) {
    const last = points[points.length - 1];
    const ratio = (taps[i] - last.t) / med;
    if (ratio < 0.6) continue;
    const beats = Math.max(1, Math.round(ratio));
    if (Math.abs(ratio - beats) > 0.4) continue;
    points.push({ idx: last.idx + beats, t: taps[i] });
  }
  if (points.length < 4) return null;

  const n = points.length;
  const meanIdx = points.reduce((a, p) => a + p.idx, 0) / n;
  const meanT = points.reduce((a, p) => a + p.t, 0) / n;
  let num = 0;
  let den = 0;
  for (const pt of points) {
    num += (pt.idx - meanIdx) * (pt.t - meanT);
    den += (pt.idx - meanIdx) * (pt.idx - meanIdx);
  }
  if (!(den > 0)) return null;
  const intervalSec = num / den;
  if (!(intervalSec > 0)) return null;
  const cleaned = points.slice(1).map((pt, i) => (pt.t - points[i].t) / (pt.idx - points[i].idx));
  const rawBpm = 60 / intervalSec;
  // 2 decimals: whole-number BPM would drift ~0.3 beat per minute on songs like 120.5 BPM
  const bpm = Math.round(Math.max(minBpm, Math.min(maxBpm, rawBpm)) * 100) / 100;
  const gridInterval = 60 / bpm;

  // Circular mean of tap phases => beat-grid origin that is robust to jitter
  let sumCos = 0;
  let sumSin = 0;
  for (const t of taps) {
    const angle = ((t % gridInterval) / gridInterval) * Math.PI * 2;
    sumCos += Math.cos(angle);
    sumSin += Math.sin(angle);
  }
  const meanAngle = Math.atan2(sumSin, sumCos);
  const normalized = (meanAngle < 0 ? meanAngle + Math.PI * 2 : meanAngle) / (Math.PI * 2);
  const firstBeatSec = normalized * gridInterval;
  const resultant = Math.sqrt(sumCos * sumCos + sumSin * sumSin) / taps.length;

  const variance =
    cleaned.reduce((acc, v) => acc + (v - intervalSec) * (v - intervalSec), 0) / cleaned.length;
  const jitter = Math.sqrt(variance) / intervalSec;
  const confidence = Math.max(0, Math.min(1, resultant * (1 - Math.min(1, jitter * 4))));

  return {
    bpm,
    intervalSec: gridInterval,
    firstBeatSec,
    taps: taps.length,
    confidence,
  };
}

export interface AuditionLoopRegion {
  loopStartSec: number;
  loopEndSec: number;
  loopLengthSec: number;
  bars: number;
  /** true when the loop length is a whole number of 4/4 bars so the beat grid never shifts on wrap. */
  gridContinuous: boolean;
}

/**
 * Loop on whole bars starting at the first beat so the beat grid stays phase-locked forever,
 * even if the song is shorter than the practice session.
 */
export function computeAuditionLoopRegion(
  durationSec: number,
  firstBeatSec: number,
  bpm: number
): AuditionLoopRegion {
  const duration = Math.max(0.1, Number.isFinite(durationSec) ? durationSec : 0.1);
  const first = Math.max(0, Math.min(firstBeatSec, duration - 0.05));
  const beatDur = 60 / Math.max(58, bpm);
  const barDur = beatDur * 4;
  const bars = Math.floor((duration - first) / barDur);
  if (bars >= 1) {
    const loopLengthSec = bars * barDur;
    return {
      loopStartSec: first,
      loopEndSec: first + loopLengthSec,
      loopLengthSec,
      bars,
      gridContinuous: true,
    };
  }
  return {
    loopStartSec: first,
    loopEndSec: duration,
    loopLengthSec: Math.max(0.05, duration - first),
    bars: 0,
    gridContinuous: false,
  };
}

/** Maps a continuous (non-wrapping) song timeline position into the looped audio position. */
export function wrapSongTimeToLoop(songTimeSec: number, region: AuditionLoopRegion): number {
  if (songTimeSec < region.loopEndSec) return Math.max(0, songTimeSec);
  const over = songTimeSec - region.loopStartSec;
  return region.loopStartSec + (over % region.loopLengthSec);
}

/** Sound level matching so loud / quiet teacher uploads feel the same to students. */
export function computeNormalizeGain(
  rms: number,
  options?: { target?: number; minGain?: number; maxGain?: number }
): number {
  const target = options?.target ?? 0.14;
  const minGain = options?.minGain ?? 0.55;
  const maxGain = options?.maxGain ?? 1.8;
  if (!(rms > 0.0005)) return 1;
  return Math.max(minGain, Math.min(maxGain, target / rms));
}

/** RMS over an interleaved decimated sample of each channel (cheap on multi-minute songs). */
export function measureRms(channels: Float32Array[], stride = 48): number {
  let sum = 0;
  let count = 0;
  for (const data of channels) {
    for (let i = 0; i < data.length; i += stride) {
      const v = data[i];
      sum += v * v;
      count++;
    }
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

/** Min/max peaks per bin for waveform drawing. */
export function computeWaveformPeaks(data: Float32Array, bins: number): Float32Array {
  const safeBins = Math.max(1, Math.floor(bins));
  const peaks = new Float32Array(safeBins);
  if (data.length === 0) return peaks;
  const step = data.length / safeBins;
  for (let b = 0; b < safeBins; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(data.length, Math.floor((b + 1) * step));
    let peak = 0;
    const sub = Math.max(1, Math.floor((end - start) / 24));
    for (let i = start; i < end; i += sub) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
    peaks[b] = peak;
  }
  return peaks;
}

/**
 * Beat float given a continuous song timeline.
 * `latencySec` = audio output latency so the visuals line up with what the player actually HEARS.
 */
export function computeBeatFloat(params: {
  songTimeSec: number;
  firstBeatSec: number;
  userOffsetSec: number;
  latencySec: number;
  bpm: number;
}): number {
  const beatDur = 60 / Math.max(58, params.bpm);
  const heard = params.songTimeSec - Math.max(0, params.latencySec);
  return Math.max(0, (heard - params.firstBeatSec - params.userOffsetSec) / beatDur);
}

/** Music volume multiplier while a vocabulary word is being spoken. */
export const AUDITION_DUCK_LEVEL = 0.42;

export const AUDITION_MIN_SONG_SEC = 90;
export const AUDITION_SYNTH_TARGET_SEC = 120;
export const AUDITION_SYNTH_OUTRO_BARS = 2;
export const AUDITION_BUFFER_OUTRO_SEC = 2.6;
export const AUDITION_FINISH_MOVE_RATIO = 0.15;
export const AUDITION_REPEAT_COOLDOWN_TURNS = 3;
export const AUDITION_PAUSE_MAX_SEC = 60;

export interface AuditionSongDurationPlan {
  isTeacherTrack: boolean;
  bpm: number;
  firstBeatSec: number;
  effectiveEndSec: number;
  activeDurationSec: number;
  outroSec: number;
  totalDurationSec: number;
  shouldLoop: boolean;
  loopRegion: AuditionLoopRegion | null;
  mainBars: number | null;
  outroBars: number | null;
}

/**
 * Computes how long a song should run before entering its outro:
 * - Synth tracks run a finite ~2-minute groove plus a 2-bar musical outro.
 * - Teacher MP3 tracks play from firstBeatSec through playEndSec (or end of file).
 * - Short tracks (< 90s) loop seamlessly on whole bars to reach at least 90 seconds.
 */
export function computeEffectiveSongDurationSec(params: {
  isTeacherTrack: boolean;
  bpm: number;
  firstBeatSec?: number;
  decodedDurationSec?: number | null;
  playEndSec?: number | null;
}): AuditionSongDurationPlan {
  const safeBpm = Math.max(58, Math.min(200, Number(params.bpm) || 92));
  const beatDur = 60 / safeBpm;
  const barDur = beatDur * 4;

  if (!params.isTeacherTrack) {
    const mainBars = Math.max(24, Math.round(AUDITION_SYNTH_TARGET_SEC / barDur));
    const outroBars = AUDITION_SYNTH_OUTRO_BARS;
    const activeDurationSec = mainBars * barDur;
    const outroSec = outroBars * barDur;
    return {
      isTeacherTrack: false,
      bpm: safeBpm,
      firstBeatSec: 0,
      effectiveEndSec: activeDurationSec + outroSec,
      activeDurationSec,
      outroSec,
      totalDurationSec: activeDurationSec + outroSec,
      shouldLoop: false,
      loopRegion: null,
      mainBars,
      outroBars,
    };
  }

  const decoded =
    params.decodedDurationSec != null &&
    Number.isFinite(params.decodedDurationSec) &&
    params.decodedDurationSec > 0
      ? params.decodedDurationSec
      : null;

  const customEnd =
    params.playEndSec != null &&
    Number.isFinite(params.playEndSec) &&
    params.playEndSec >= 30
      ? params.playEndSec
      : null;

  if (decoded !== null) {
    const rawEnd = customEnd !== null ? Math.min(customEnd, decoded) : decoded;
    const firstBeat = Math.max(0, Math.min(params.firstBeatSec ?? 0, Math.max(0, rawEnd - 1)));
    const playableSec = Math.max(8, rawEnd - firstBeat);
    const loopRegion = computeAuditionLoopRegion(rawEnd, firstBeat, safeBpm);

    if (playableSec < AUDITION_MIN_SONG_SEC) {
      const unitLen = Math.max(barDur, loopRegion.loopLengthSec);
      const loops = Math.max(1, Math.ceil(AUDITION_MIN_SONG_SEC / unitLen));
      const activeDurationSec = loops * unitLen;
      const outroSec = AUDITION_BUFFER_OUTRO_SEC;
      return {
        isTeacherTrack: true,
        bpm: safeBpm,
        firstBeatSec: firstBeat,
        effectiveEndSec: rawEnd,
        activeDurationSec,
        outroSec,
        totalDurationSec: activeDurationSec + outroSec,
        shouldLoop: true,
        loopRegion,
        mainBars: null,
        outroBars: null,
      };
    }

    const outroSec = AUDITION_BUFFER_OUTRO_SEC;
    return {
      isTeacherTrack: true,
      bpm: safeBpm,
      firstBeatSec: firstBeat,
      effectiveEndSec: rawEnd,
      activeDurationSec: playableSec,
      outroSec,
      totalDurationSec: playableSec + outroSec,
      shouldLoop: false,
      loopRegion,
      mainBars: null,
      outroBars: null,
    };
  }

  // Fallback when audio is streamed without prior decode
  const fallbackEnd = customEnd !== null ? Math.max(AUDITION_MIN_SONG_SEC, customEnd) : 150;
  const firstBeat = Math.max(0, Math.min(params.firstBeatSec ?? 0, Math.max(0, fallbackEnd - 10)));
  const activeDurationSec = Math.max(AUDITION_MIN_SONG_SEC, fallbackEnd - firstBeat);
  const outroSec = AUDITION_BUFFER_OUTRO_SEC;
  return {
    isTeacherTrack: true,
    bpm: safeBpm,
    firstBeatSec: firstBeat,
    effectiveEndSec: fallbackEnd,
    activeDurationSec,
    outroSec,
    totalDurationSec: activeDurationSec + outroSec,
    shouldLoop: false,
    loopRegion: null,
    mainBars: null,
    outroBars: null,
  };
}

export function formatAuditionDurationClock(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
