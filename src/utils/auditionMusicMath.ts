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

export interface AutoBeatGridResult {
  bpm: number;
  firstBeatSec: number;
  previewStartSec: number;
  durationSec: number;
  /** 0..1 rhythmic periodicity confidence. */
  confidence: number;
  method: 'auto' | 'fallback';
}

function percentile(values: Float32Array, p: number, maxSamples = 500): number {
  const n = values.length;
  if (n === 0) return 0;
  const stride = Math.max(1, Math.floor(n / maxSamples));
  const sample: number[] = [];
  for (let i = 0; i < n; i += stride) {
    const v = values[i];
    if (Number.isFinite(v)) sample.push(v);
  }
  if (sample.length === 0) return 0;
  sample.sort((a, b) => a - b);
  const idx = Math.min(sample.length - 1, Math.max(0, Math.floor((sample.length - 1) * p)));
  return sample[idx];
}

/**
 * Pure PCM automatic beat-grid, Beat-1 phase, and chorus preview detector.
 * Zero DOM/WebAudio dependencies so it runs identically in browsers and Node tests.
 */
export function detectAuditionBeatGridFromPcm(
  samples: Float32Array,
  sampleRate: number,
  options?: { minBpm?: number; maxBpm?: number }
): AutoBeatGridResult {
  const fallback: AutoBeatGridResult = {
    bpm: 112,
    firstBeatSec: 0,
    previewStartSec: 0,
    durationSec: 0,
    confidence: 0,
    method: 'fallback',
  };

  if (!samples || samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate < 8000) {
    return fallback;
  }

  const durationSec = samples.length / sampleRate;
  if (!Number.isFinite(durationSec) || durationSec < 2) {
    return {
      ...fallback,
      durationSec: Math.round(Math.max(0, durationSec || 0) * 100) / 100,
    };
  }

  const minBpm = options?.minBpm ?? 65;
  const maxBpm = options?.maxBpm ?? 185;
  const hopSamples = Math.max(1, Math.round(sampleRate / 100));
  const hopRate = sampleRate / hopSamples;
  const scanLen = Math.min(samples.length, Math.floor(sampleRate * 240));
  const numFrames = Math.floor(scanLen / hopSamples);
  if (numFrames < 60) {
    return {
      ...fallback,
      durationSec: Math.round(durationSec * 100) / 100,
    };
  }

  // 1-pole low-pass filter (fc = 180 Hz) emphasizes kick/bass transients
  const rc = 1 / (2 * Math.PI * 180);
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);

  const combinedE = new Float32Array(numFrames);
  const frameRms = new Float32Array(numFrames);
  let lp = 0;
  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSamples;
    const end = start + hopSamples;
    let lowSum = 0;
    let fullSum = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      lp += alpha * (s - lp);
      lowSum += lp * lp;
      fullSum += s * s;
    }
    const lowE = lowSum / hopSamples;
    const fullE = fullSum / hopSamples;
    combinedE[f] = 0.72 * lowE + 0.28 * fullE;
    frameRms[f] = Math.sqrt(fullE);
  }

  const p90Rms = percentile(frameRms, 0.9);
  const p90CombinedE = percentile(combinedE, 0.9);
  if (p90Rms < 0.001 || p90CombinedE < 1e-8) {
    return {
      ...fallback,
      durationSec: Math.round(durationSec * 100) / 100,
    };
  }

  // Locate first active audio frame to skip leading silence
  const rmsThreshold = p90Rms * 0.1;
  let audioStartFrame = 0;
  for (let f = 0; f < numFrames; f++) {
    if (frameRms[f] >= rmsThreshold) {
      audioStartFrame = f;
      break;
    }
  }
  const audioStartSec = audioStartFrame / hopRate;

  // Adaptive onset strength (log energy difference minus local moving mean)
  const rawOnset = new Float32Array(numFrames);
  let prevLogE = Math.log1p(12 * (combinedE[0] / p90CombinedE));
  for (let f = 1; f < numFrames; f++) {
    const logE = Math.log1p(12 * (combinedE[f] / p90CombinedE));
    rawOnset[f] = Math.max(0, logE - prevLogE);
    prevLogE = logE;
  }

  const prefixOnset = new Float64Array(numFrames + 1);
  for (let f = 0; f < numFrames; f++) {
    prefixOnset[f + 1] = prefixOnset[f] + rawOnset[f];
  }

  const flux = new Float32Array(numFrames);
  const halfWin = 18;
  for (let f = 0; f < numFrames; f++) {
    const lo = Math.max(0, f - halfWin);
    const hi = Math.min(numFrames, f + halfWin + 1);
    const localMean = (prefixOnset[hi] - prefixOnset[lo]) / Math.max(1, hi - lo);
    flux[f] = Math.max(0, rawOnset[f] - localMean * 1.05);
  }

  // Select main groove analysis window
  const winStart =
    durationSec <= 95
      ? audioStartFrame
      : Math.max(audioStartFrame, Math.round(durationSec * 0.1 * hopRate));
  const maxWinFrames = Math.round(80 * hopRate);
  const winEnd = Math.min(numFrames, winStart + maxWinFrames);
  const winLen = winEnd - winStart;

  const minLag = Math.max(16, Math.floor((60 / maxBpm) * hopRate));
  const maxLag = Math.min(Math.floor((winLen - 1) / 3), Math.ceil((60 / minBpm) * hopRate));
  if (winLen < 120 || maxLag <= minLag) {
    return {
      ...fallback,
      firstBeatSec: Math.round(Math.min(Math.max(0, audioStartSec), Math.max(0, durationSec - 1)) * 1000) / 1000,
      previewStartSec: Math.round(Math.min(Math.max(0, audioStartSec), Math.max(0, durationSec - 1)) * 100) / 100,
      durationSec: Math.round(durationSec * 100) / 100,
    };
  }

  // Normalized autocorrelation over flux
  const maxNeededLag = Math.min(winLen - 1, maxLag * 3 + 2);
  const ac = new Float64Array(maxNeededLag + 1);
  for (let lag = 1; lag <= maxNeededLag; lag++) {
    let sum = 0;
    const count = winLen - lag;
    for (let i = 0; i < count; i++) {
      sum += flux[winStart + i] * flux[winStart + i + lag];
    }
    ac[lag] = count > 0 ? sum / count : 0;
  }

  const scores = new Float64Array(maxLag + 2);
  const combs = new Float64Array(maxLag + 2);
  let bestLag = minLag;
  let peakScore = -1;
  let sumScore = 0;
  let countScore = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpmCand = (60 * hopRate) / lag;
    const prior = 0.78 + 0.22 * Math.exp(-0.5 * Math.pow((bpmCand - 118) / 38, 2));
    const r2 = lag * 2 <= maxNeededLag ? ac[lag * 2] : 0;
    const r3 = lag * 3 <= maxNeededLag ? ac[lag * 3] : 0;
    const rHalf = Math.round(lag / 2);
    const rH = rHalf >= 1 && rHalf <= maxNeededLag ? ac[rHalf] : 0;
    const comb = ac[lag] + 0.55 * r2 + 0.3 * r3 + 0.22 * rH;
    combs[lag] = comb;
    const s = comb * prior;
    scores[lag] = s;
    sumScore += s;
    countScore++;
    if (s > peakScore) {
      peakScore = s;
      bestLag = lag;
    }
  }

  // Octave sanity checks (avoid half-time / double-time locking)
  const rawBestBpm = (60 * hopRate) / bestLag;
  if (rawBestBpm < 78) {
    const halfLag = Math.round(bestLag / 2);
    if (halfLag >= minLag && halfLag <= maxLag && ac[halfLag] >= 0.72 * ac[bestLag]) {
      bestLag = halfLag;
      peakScore = scores[bestLag];
    }
  } else if (rawBestBpm > 168) {
    const doubleLag = bestLag * 2;
    if (doubleLag >= minLag && doubleLag <= maxLag && ac[doubleLag] >= 0.85 * ac[bestLag]) {
      bestLag = doubleLag;
      peakScore = scores[bestLag];
    }
  }

  const meanScore = countScore > 0 ? sumScore / countScore : 0;
  const confidence = Math.max(0, Math.min(1, (peakScore / Math.max(1e-9, meanScore) - 1.05) / 2.2));
  if (!Number.isFinite(confidence) || confidence < 0.08 || peakScore <= 1e-9) {
    const safeFirst = Math.round(Math.min(Math.max(0, audioStartSec), Math.max(0, durationSec - 1)) * 1000) / 1000;
    return {
      ...fallback,
      firstBeatSec: safeFirst,
      previewStartSec: Math.round(safeFirst * 100) / 100,
      durationSec: Math.round(durationSec * 100) / 100,
    };
  }

  // Parabolic sub-frame refinement on UNBIASED comb (prior must not skew exact BPM)
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const left = combs[bestLag - 1];
    const center = combs[bestLag];
    const right = combs[bestLag + 1];
    const denom = left - 2 * center + right;
    if (Math.abs(denom) > 1e-12) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / denom));
      refinedLag = bestLag + delta;
    }
  }

  const coarseBpm =
    Math.round(Math.max(minBpm, Math.min(maxBpm, (60 * hopRate) / refinedLag)) * 100) / 100;

  // Extract strong local onset peaks with parabolic sub-frame timestamps for joint tempo+phase locking
  let sumFlux = 0;
  for (let f = winStart; f < winEnd; f++) sumFlux += flux[f];
  const meanFlux = winLen > 0 ? sumFlux / winLen : 0;
  const peakThresh = meanFlux * 1.4;
  const minPeakGapFrames = Math.max(4, Math.round(0.42 * (60 / coarseBpm) * hopRate));
  const onsetPeaks: Array<{ t: number; w: number; f: number }> = [];
  for (let f = Math.max(1, winStart); f < Math.min(numFrames - 1, winEnd); f++) {
    const c = flux[f];
    if (c <= peakThresh) continue;
    if (c < flux[f - 1] || c < flux[f + 1]) continue;
    const prev = flux[f - 1];
    const next = flux[f + 1];
    const denom = prev - 2 * c + next;
    const delta =
      Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (prev - next)) / denom)) : 0;
    const t = (f + delta - 0.5) / hopRate;
    const last = onsetPeaks[onsetPeaks.length - 1];
    if (last && f - last.f < minPeakGapFrames) {
      if (c > last.w) {
        onsetPeaks[onsetPeaks.length - 1] = { t, w: c, f };
      }
    } else {
      onsetPeaks.push({ t, w: c, f });
    }
  }

  let totalPeakWeight = 0;
  for (let i = 0; i < onsetPeaks.length; i++) totalPeakWeight += onsetPeaks[i].w;

  const evalCircularPhaseLock = (candBpm: number) => {
    const T = 60 / candBpm;
    const twoPiOverT = (Math.PI * 2) / T;
    let sumC = 0;
    let sumS = 0;
    for (let i = 0; i < onsetPeaks.length; i++) {
      const p = onsetPeaks[i];
      const ang = p.t * twoPiOverT;
      sumC += p.w * Math.cos(ang);
      sumS += p.w * Math.sin(ang);
    }
    const score = totalPeakWeight > 0 ? Math.hypot(sumC, sumS) / totalPeakWeight : 0;
    const angle = Math.atan2(sumS, sumC);
    const phaseSec = ((((angle < 0 ? angle + Math.PI * 2 : angle) / (Math.PI * 2)) * T) % T + T) % T;
    return { bpm: candBpm, score, phaseSec };
  };

  let bpm = coarseBpm;
  let basePhaseSec = 0;
  let lockedByCircular = false;

  if (onsetPeaks.length >= 6 && totalPeakWeight > 0) {
    const lo1 = Math.max(minBpm, coarseBpm - 2.0);
    const hi1 = Math.min(maxBpm, coarseBpm + 2.0);
    let bestStage1 = evalCircularPhaseLock(coarseBpm);
    for (let cand = lo1; cand <= hi1 + 1e-6; cand += 0.05) {
      const res = evalCircularPhaseLock(cand);
      if (res.score > bestStage1.score) bestStage1 = res;
    }
    const lo2 = Math.max(minBpm, bestStage1.bpm - 0.08);
    const hi2 = Math.min(maxBpm, bestStage1.bpm + 0.08);
    let bestFine = bestStage1;
    for (let cand = lo2; cand <= hi2 + 1e-6; cand += 0.005) {
      const res = evalCircularPhaseLock(cand);
      if (res.score > bestFine.score) bestFine = res;
    }
    if (bestFine.score >= 0.25) {
      bpm = Math.round(Math.max(minBpm, Math.min(maxBpm, bestFine.bpm)) * 100) / 100;
      basePhaseSec = bestFine.phaseSec;
      lockedByCircular = true;
    }
  }

  const beatDur = 60 / bpm;
  if (!lockedByCircular) {
    const intervalFrames = beatDur * hopRate;
    // Beat-1 phase alignment fallback via triangular-weighted onset comb sweep
    const steps = Math.max(24, Math.round(intervalFrames * 2));
    let bestPhi = 0;
    let bestPhaseScore = -1;
    for (let s = 0; s < steps; s++) {
      const phi = (s / steps) * intervalFrames;
      let phaseScore = 0;
      for (let pos = winStart + phi; pos < winEnd; pos += intervalFrames) {
        const idx = Math.round(pos);
        if (idx < 0 || idx >= numFrames) continue;
        const prev = idx > 0 ? flux[idx - 1] : 0;
        const next = idx + 1 < numFrames ? flux[idx + 1] : 0;
        phaseScore += 0.5 * prev + flux[idx] + 0.5 * next;
      }
      if (phaseScore > bestPhaseScore) {
        bestPhaseScore = phaseScore;
        bestPhi = phi;
      }
    }
    basePhaseSec = ((((winStart + bestPhi - 0.5) / hopRate) % beatDur) + beatDur) % beatDur;
  }

  const nBeats =
    audioStartSec > basePhaseSec + 0.04
      ? Math.ceil((audioStartSec - 0.04 - basePhaseSec) / beatDur)
      : 0;
  const firstBeatSec =
    Math.round(
      Math.max(0, Math.min(Math.max(0, durationSec - 1), basePhaseSec + nBeats * beatDur)) * 1000
    ) / 1000;

  // Automatic chorus preview start: loudest 8-second window snapped to a 4/4 bar
  let previewStartSec = firstBeatSec;
  if (durationSec >= 40) {
    const prefixRms = new Float64Array(numFrames + 1);
    for (let f = 0; f < numFrames; f++) {
      prefixRms[f + 1] = prefixRms[f] + frameRms[f];
    }
    const chorusWinFrames = Math.max(1, Math.round(8 * hopRate));
    const searchStart = Math.max(audioStartFrame, Math.round(durationSec * 0.18 * hopRate));
    const searchEnd = Math.min(numFrames - chorusWinFrames, Math.round(durationSec * 0.72 * hopRate));
    let bestChorusFrame = searchStart;
    let bestChorusEnergy = -1;
    for (let f = searchStart; f <= searchEnd; f += 10) {
      const e = prefixRms[f + chorusWinFrames] - prefixRms[f];
      if (e > bestChorusEnergy) {
        bestChorusEnergy = e;
        bestChorusFrame = f;
      }
    }
    const bestChorusSec = bestChorusFrame / hopRate;
    const barDur = beatDur * 4;
    const bars = Math.max(0, Math.round((bestChorusSec - firstBeatSec) / barDur));
    previewStartSec =
      Math.round(
        Math.max(0, Math.min(Math.max(0, durationSec - 8), firstBeatSec + bars * barDur)) * 100
      ) / 100;
  }

  return {
    bpm,
    firstBeatSec,
    previewStartSec,
    durationSec: Math.round(durationSec * 100) / 100,
    confidence: Math.round(confidence * 100) / 100,
    method: 'auto',
  };
}
