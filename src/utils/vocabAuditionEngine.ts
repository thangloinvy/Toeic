import { checkTypedVocabAnswer } from './vocabStudy';

export type AuditionTrackId = 'neon_chill' | 'seoul_pop' | 'cyber_synth' | 'fever_club';
export type AuditionPromptMode = 'full_visible' | 'warmup_hint' | 'battle_recall';
export type AuditionPaceMode = 'relaxed' | 'normal' | 'fast';
export type AuditionBattleMode = 'solo' | 'rival_rookie' | 'rival_dancer' | 'rival_idol';
export type AuditionGraphicsQuality = 'high' | 'medium' | 'lite_2d';
export type AuditionGrade = 'PERFECT' | 'GREAT' | 'COOL' | 'BAD' | 'MISS';
export type AuditionDanceState = 'idle' | 'groove' | 'great' | 'perfect' | 'fever' | 'miss';

export interface AuditionTrackSpec {
  id: AuditionTrackId;
  title: string;
  vibe: string;
  bpm: number;
  difficultyLabel: string;
  accentHex: string;
  secondaryHex: string;
  chordRootsHz: readonly number[];
  bassLineHz: readonly number[];
}

export const AUDITION_SWEET_SPOT = 0.78;

export const AUDITION_TRACKS: readonly AuditionTrackSpec[] = [
  {
    id: 'neon_chill',
    title: 'Midnight Study Groove',
    vibe: 'Lo-Fi Synth Bounce',
    bpm: 80,
    difficultyLabel: 'Rất dễ · 80 BPM',
    accentHex: '#22d3ee',
    secondaryHex: '#6366f1',
    chordRootsHz: [261.63, 220.0, 174.61, 196.0], // C4 Am F G
    bassLineHz: [65.41, 65.41, 55.0, 55.0, 43.65, 43.65, 49.0, 55.0],
  },
  {
    id: 'seoul_pop',
    title: 'Seoul Starlight Pop',
    vibe: 'K-Pop Dance Floor',
    bpm: 92,
    difficultyLabel: 'Dễ · 92 BPM',
    accentHex: '#ec4899',
    secondaryHex: '#8b5cf6',
    chordRootsHz: [293.66, 220.0, 246.94, 196.0], // D4 A Bm G
    bassLineHz: [73.42, 73.42, 55.0, 65.41, 61.74, 61.74, 49.0, 61.74],
  },
  {
    id: 'cyber_synth',
    title: 'CyberNeon Overdrive',
    vibe: 'Synthwave 80s Electro',
    bpm: 106,
    difficultyLabel: 'Vừa · 106 BPM',
    accentHex: '#d946ef',
    secondaryHex: '#06b6d4',
    chordRootsHz: [220.0, 174.61, 261.63, 196.0], // Am F C G
    bassLineHz: [55.0, 55.0, 43.65, 43.65, 65.41, 65.41, 49.0, 55.0],
  },
  {
    id: 'fever_club',
    title: 'Audition Club Fever',
    vibe: 'High-Tempo Club House',
    bpm: 120,
    difficultyLabel: 'Nhanh · 120 BPM',
    accentHex: '#f59e0b',
    secondaryHex: '#f43f5e',
    chordRootsHz: [329.63, 261.63, 293.66, 246.94], // Em C D Bm
    bassLineHz: [82.41, 82.41, 65.41, 65.41, 73.42, 73.42, 61.74, 73.42],
  },
];

export const AUDITION_RIVAL_PROFILES: Record<
  Exclude<AuditionBattleMode, 'solo'>,
  { name: string; title: string; perfectProb: number; greatProb: number; coolProb: number }
> = {
  rival_rookie: {
    name: 'Minji (Tân binh)',
    title: 'Tân binh · Thích hợp khởi động',
    perfectProb: 0.25,
    greatProb: 0.42,
    coolProb: 0.23,
  },
  rival_dancer: {
    name: 'Kai (Vũ công)',
    title: 'Vũ công · Phản xạ chuẩn',
    perfectProb: 0.46,
    greatProb: 0.36,
    coolProb: 0.14,
  },
  rival_idol: {
    name: 'Sora (Thần tượng)',
    title: 'Thần tượng · Thử thách cao thủ',
    perfectProb: 0.68,
    greatProb: 0.24,
    coolProb: 0.06,
  },
};

export interface TurnBeatBudget {
  measures: number;
  totalBeats: number;
  isFinishMove: boolean;
  durationSec: number;
}

/**
 * Computes generous Audition bar budget based on word length, BPM, and chosen pace mode
 * so students can type comfortably without feeling rushed.
 */
export function computeTurnBeatBudget(
  word: string,
  bpm: number,
  pace: AuditionPaceMode = 'normal'
): TurnBeatBudget {
  const clean = String(word ?? '').trim();
  const safeBpm = Math.max(60, Math.min(180, Number(bpm) || 92));
  const hasSpaces = /\s/.test(clean);
  const len = clean.length;

  let measures: number;
  if (len >= 11 || hasSpaces) {
    measures = 4;
  } else if (len >= 6) {
    measures = 3;
  } else {
    measures = 2;
  }

  if (pace === 'relaxed') {
    measures += 1;
  } else if (pace === 'fast') {
    measures = Math.max(1, measures - 1);
  }

  if (safeBpm >= 115 && pace !== 'fast') {
    measures += 1;
  }

  const totalBeats = measures * 4;
  const isFinishMove = len >= 11 || hasSpaces;
  const durationSec = (totalBeats * 60) / safeBpm;
  return { measures, totalBeats, isFinishMove, durationSec };
}

export interface AuditionTimingResult {
  grade: AuditionGrade;
  points: number;
  nextCombo: number;
  nextPerfectChain: number;
  danceState: AuditionDanceState;
}

/**
 * Evaluates both spelling accuracy and Audition beat-bar hit timing against AUDITION_SWEET_SPOT (0.78).
 */
export function gradeAuditionTiming(params: {
  beatProgress: number;
  typedCorrect: boolean;
  combo: number;
  perfectChain?: number;
  isFinishMove: boolean;
  isFever: boolean;
}): AuditionTimingResult {
  const { beatProgress, typedCorrect, combo, isFinishMove, isFever } = params;
  const perfectChain = Math.max(0, params.perfectChain ?? 0);

  if (!typedCorrect) {
    return {
      grade: 'MISS',
      points: 0,
      nextCombo: 0,
      nextPerfectChain: 0,
      danceState: 'miss',
    };
  }

  const clamped = Math.max(0, Math.min(1.2, beatProgress));
  const delta = Math.abs(clamped - AUDITION_SWEET_SPOT);

  let grade: AuditionGrade;
  let basePoints = 0;
  let nextCombo = combo;
  let nextPerfectChain = 0;
  let danceState: AuditionDanceState = 'groove';

  if (delta <= 0.07) {
    grade = 'PERFECT';
    basePoints = 1000 + combo * 200 + perfectChain * 150;
    nextCombo = combo + 1;
    nextPerfectChain = perfectChain + 1;
    danceState = isFever || nextCombo >= 4 ? 'fever' : 'perfect';
  } else if (delta <= 0.14) {
    grade = 'GREAT';
    basePoints = 700 + combo * 100;
    nextCombo = combo + 1;
    nextPerfectChain = 0;
    danceState = isFever || nextCombo >= 4 ? 'fever' : 'great';
  } else if (delta <= 0.22) {
    grade = 'COOL';
    basePoints = 450 + combo * 50;
    nextCombo = combo + 1;
    nextPerfectChain = 0;
    danceState = 'groove';
  } else if (delta <= 0.3) {
    grade = 'BAD';
    basePoints = 200;
    nextCombo = 0;
    nextPerfectChain = 0;
    danceState = 'groove';
  } else {
    return {
      grade: 'MISS',
      points: 0,
      nextCombo: 0,
      nextPerfectChain: 0,
      danceState: 'miss',
    };
  }

  const finishMult = isFinishMove ? 2 : 1;
  const feverMult = isFever ? 1.5 : 1;
  const points = Math.round(basePoints * finishMult * feverMult);

  return {
    grade,
    points,
    nextCombo,
    nextPerfectChain,
    danceState,
  };
}

/**
 * Determines whether pressing Space should immediately strike the Audition beat orb.
 * Single words trigger beat immediately; multi-word phrases let Space type normally until
 * the typed string already matches the full phrase.
 */
export function shouldSpaceTriggerBeat(typedValue: string, targetWord: string): boolean {
  const cleanTarget = String(targetWord ?? '').trim();
  if (!cleanTarget) return true;
  if (!/\s/.test(cleanTarget)) return true;
  return checkTypedVocabAnswer(typedValue, cleanTarget);
}

export interface AuditionCharSlot {
  char: string;
  typedChar: string | null;
  status: 'correct' | 'wrong' | 'pending' | 'space';
  hintChar: string | null;
  isNextCursor: boolean;
}

/**
 * Generates visual character slots for the Beat Deck.
 * - 'full_visible': displays 100% of letters clearly so learners read and type along to the beat.
 * - 'warmup_hint': reveals first/last letters + partial chars to scaffold spelling recall.
 * - 'battle_recall': masks every letter completely for strict Active Recall.
 */
export function buildAuditionCharSlots(
  targetWord: string,
  typedValue: string,
  promptMode: AuditionPromptMode
): AuditionCharSlot[] {
  const chars = Array.from(String(targetWord ?? '').trim());
  const typedChars = Array.from(String(typedValue ?? ''));

  return chars.map((ch, idx) => {
    const isNextCursor = idx === typedChars.length;
    if (ch === ' ') {
      const typed = typedChars[idx] ?? null;
      return {
        char: ' ',
        typedChar: typed,
        status: typed === null ? 'space' : typed === ' ' ? 'correct' : 'wrong',
        hintChar: ' ',
        isNextCursor,
      };
    }

    const typed = typedChars[idx] ?? null;
    const isBoundary = idx === 0 || idx === chars.length - 1 || chars[idx - 1] === ' ';
    const isScaffold =
      promptMode === 'full_visible' ||
      (promptMode === 'warmup_hint' && (isBoundary || idx % 4 === 0));
    const hintChar = isScaffold ? ch : null;

    if (typed === null) {
      return {
        char: ch,
        typedChar: null,
        status: 'pending',
        hintChar,
        isNextCursor,
      };
    }

    const isMatch = typed.toLowerCase() === ch.toLowerCase();
    return {
      char: ch,
      typedChar: typed,
      status: isMatch ? 'correct' : 'wrong',
      hintChar,
      isNextCursor,
    };
  });
}

/**
 * Simulates a 1v1 Rival Bot dancer's turn score & animation state.
 */
export function simulateRivalBotTurn(
  mode: Exclude<AuditionBattleMode, 'solo'>,
  turnIndex: number,
  isFinishMove: boolean,
  randomFn: () => number = Math.random
): { grade: AuditionGrade; points: number; danceState: AuditionDanceState } {
  const profile = AUDITION_RIVAL_PROFILES[mode];
  const roll = randomFn();
  const comboFactor = Math.min(6, Math.floor(turnIndex / 2));

  let grade: AuditionGrade;
  let basePts: number;
  let danceState: AuditionDanceState;

  if (roll < profile.perfectProb) {
    grade = 'PERFECT';
    basePts = 1000 + comboFactor * 180;
    danceState = comboFactor >= 4 ? 'fever' : 'perfect';
  } else if (roll < profile.perfectProb + profile.greatProb) {
    grade = 'GREAT';
    basePts = 700 + comboFactor * 90;
    danceState = 'great';
  } else if (roll < profile.perfectProb + profile.greatProb + profile.coolProb) {
    grade = 'COOL';
    basePts = 450;
    danceState = 'groove';
  } else {
    grade = 'MISS';
    basePts = 0;
    danceState = 'miss';
  }

  return {
    grade,
    points: Math.round(basePts * (isFinishMove ? 2 : 1)),
    danceState,
  };
}

/**
 * Zero-dependency Web Audio API beat synthesizer synchronized strictly to AudioContext.currentTime.
 * Generates 808 kick, snare, hi-hat, bassline, and chord stabs with zero external MP3 copyright risk.
 */
export class AuditionBeatAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private track: AuditionTrackSpec = AUDITION_TRACKS[0];
  private schedulerId: number | null = null;
  private isPlaying = false;
  private muted = false;
  private offsetMs = 0;

  private startAudioTime = 0;
  private pausedBeatFloat = 0;
  private nextNoteBeat = 0;

  private getBeatDurationSec(): number {
    return 60 / Math.max(60, this.track.bpm);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  public start(track: AuditionTrackSpec, offsetMs = 0): void {
    this.stop();
    this.track = track;
    this.offsetMs = offsetMs;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    this.pausedBeatFloat = 0;
    this.nextNoteBeat = 0;

    if (!ctx) return;
    this.startAudioTime = ctx.currentTime + 0.05;
    this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.pausedBeatFloat = this.getCurrentBeatFloat();
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  public resume(): void {
    if (this.isPlaying) return;
    const ctx = this.ensureContext();
    this.isPlaying = true;
    if (ctx) {
      this.startAudioTime = ctx.currentTime - this.pausedBeatFloat * this.getBeatDurationSec();
      this.nextNoteBeat = Math.ceil(this.pausedBeatFloat * 2) / 2;
      this.schedulerId = window.setInterval(() => this.schedulerTick(), 25);
    }
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  public setOffsetMs(offsetMs: number): void {
    this.offsetMs = Math.max(-250, Math.min(250, offsetMs));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.02);
    }
  }

  public getCurrentBeatFloat(): number {
    if (!this.isPlaying || !this.ctx) {
      return this.pausedBeatFloat;
    }
    const elapsedSec = Math.max(
      0,
      this.ctx.currentTime - this.startAudioTime - this.offsetMs / 1000
    );
    return elapsedSec / this.getBeatDurationSec();
  }

  public getBeatPulse(): number {
    const beat = this.getCurrentBeatFloat();
    const frac = beat - Math.floor(beat);
    return Math.max(0, 1 - frac * 2.2);
  }

  public playHitSfx(grade: AuditionGrade): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    if (grade === 'MISS') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.22);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
      return;
    }

    const freqs =
      grade === 'PERFECT'
        ? [523.25, 659.25, 1046.5]
        : grade === 'GREAT'
          ? [440, 659.25]
          : grade === 'COOL'
            ? [392, 523.25]
            : [293.66];

    freqs.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = grade === 'PERFECT' ? 'triangle' : 'sine';
      const t = now + idx * 0.032;
      osc.frequency.setValueAtTime(hz, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  public playKeyTick(isCorrect: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isCorrect ? 880 : 210, now);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.ctx || !this.masterGain) return;
    const lookAheadSec = 0.12;
    const beatDur = this.getBeatDurationSec();
    const currentBeat = (this.ctx.currentTime - this.startAudioTime) / beatDur;

    while (this.nextNoteBeat <= currentBeat + lookAheadSec / beatDur) {
      const audioTime = this.startAudioTime + this.nextNoteBeat * beatDur;
      if (audioTime >= this.ctx.currentTime - 0.02) {
        this.scheduleEighthStep(Math.round(this.nextNoteBeat * 2), audioTime);
      }
      this.nextNoteBeat += 0.5;
    }
  }

  private scheduleEighthStep(stepIdx: number, time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const subInBar = ((stepIdx % 8) + 8) % 8; // 8 eighth-notes per 4/4 measure
    const barIdx = Math.floor(stepIdx / 8);

    // Kick on beats 1 & 3 (steps 0, 4) plus upbeat kick on fast club track
    if (subInBar === 0 || subInBar === 4 || (this.track.bpm >= 120 && subInBar === 6)) {
      this.triggerKick(time);
    }
    // Snare on beats 2 & 4 (steps 2, 6)
    if (subInBar === 2 || subInBar === 6) {
      this.triggerSnare(time);
    }
    // Hi-hat on offbeats / eighths
    if (subInBar % 2 === 1 || this.track.bpm >= 105) {
      this.triggerHat(time, subInBar % 2 === 1 ? 0.09 : 0.04);
    }
    // Groove synth bass
    const bassFreq = this.track.bassLineHz[subInBar % this.track.bassLineHz.length];
    this.triggerBass(time, bassFreq);

    // Warm chord stab on beat 1 of each bar
    if (subInBar === 0) {
      const rootHz = this.track.chordRootsHz[barIdx % this.track.chordRootsHz.length];
      this.triggerChord(time, rootHz);
    }
  }

  private triggerKick(time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
    gain.gain.setValueAtTime(0.65, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private triggerSnare(time: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, time);
    osc.frequency.exponentialRampToValueAtTime(95, time + 0.09);
    gain.gain.setValueAtTime(0.24, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.13);
  }

  private triggerHat(time: number, vol: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(6400, time);
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.04);
  }

  private triggerBass(time: number, freq: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    gain.gain.setValueAtTime(0.14, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private triggerChord(time: number, rootHz: number): void {
    if (!this.ctx || !this.masterGain) return;
    [rootHz, rootHz * 1.25, rootHz * 1.5].forEach((hz) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, time);
      gain.gain.setValueAtTime(0.065, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(time);
      osc.stop(time + 0.46);
    });
  }
}
