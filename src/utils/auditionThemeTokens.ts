import type { AuditionGrade } from './vocabAuditionEngine';

/**
 * Canonical design tokens for Vocab Audition 3D — futuristic Midnight Navy music stage
 * aligned with Fluency Coach brand identity (Electric Violet bridges with Indigo #4F46E5).
 */
export const AUDITION_THEME = {
  bg: '#080B18',
  surface: '#0F1429',
  surfaceElevated: '#151C38',
  primary: '#7357FF',
  primaryDeep: '#5B3DF5',
  targetKey: '#30E6FF',
  perfect: '#FFD166',
  error: '#FF5277',
  playerIdentity: '#30E6FF',
  rivalIdentity: '#FF6B9D',
} as const;

export const AUDITION_DANCER_IDENTITY = {
  player: {
    hex: '#30E6FF',
    haloHex: '#30E6FF',
    label: 'Bạn',
  },
  rival: {
    hex: '#FF6B9D',
    haloHex: '#FF6B9D',
    label: 'Đối thủ',
  },
} as const;

export type AuditionInputFocusState = 'typing' | 'wait_yellow' | 'hit_space' | 'idle';

export interface AuditionReducedMotionProfile {
  freezeCharacterDance: boolean;
  enableParticlesSpin: boolean;
  enableHandTrails: boolean;
  enableBurstRing: boolean;
  enableEqAnimation: boolean;
  preserveBeatBarSignal: boolean;
}

/**
 * Resolves which visual subsystems stay active under reduced motion.
 * Character dance & background effects freeze; the beat bar rhythm signal stays intact.
 */
export function resolveAuditionMotionProfile(
  reducedMotion: boolean
): AuditionReducedMotionProfile {
  return {
    freezeCharacterDance: reducedMotion,
    enableParticlesSpin: !reducedMotion,
    enableHandTrails: !reducedMotion,
    enableBurstRing: !reducedMotion,
    enableEqAnimation: !reducedMotion,
    preserveBeatBarSignal: true,
  };
}

export interface AuditionStageLightingProfile {
  /** Multiplier applied to raw beatPulse (0..1) so stage breathes gently while typing. */
  pulseScale: number;
  /** Clamped effective beat pulse after focus attenuation. */
  effectivePulse: number;
  /** Scale factor for back LED equalizer bar animation height. */
  eqScaleFactor: number;
  /** Multiplier applied to volumetric spotlight beam opacity. */
  beamOpacityScale: number;
  /** Multiplier applied to stage rim light intensity. */
  rimIntensityScale: number;
  /** Baseline opacity for the stage floor neon ring. */
  ringOpacityBase: number;
  /** Target UnrealBloomPass strength (restrained during active typing). */
  bloomStrength: number;
  /** Burst ring color matched to the most recent timing/spelling outcome. */
  burstColorHex: string;
}

/**
 * Computes beat-reactive stage lighting that intentionally calms peripheral motion
 * while the student is typing target letters, builds softly while waiting for the
 * golden sweet spot, and opens up for celebratory reactions on Space / Lobby / Outro.
 */
export function computeStageLightingProfile(params: {
  beatPulse: number;
  stageEnergy: number;
  isFever: boolean;
  isPlayingHud: boolean;
  inputFocusState: AuditionInputFocusState;
  lastGrade: AuditionGrade | null;
  hitBurst: number;
  reducedMotion?: boolean;
}): AuditionStageLightingProfile {
  const rawPulse = Number.isFinite(params.beatPulse) ? Math.max(0, params.beatPulse) : 0;
  const energy = Number.isFinite(params.stageEnergy) ? Math.max(0.5, params.stageEnergy) : 1;
  const burst = Number.isFinite(params.hitBurst) ? Math.max(0, params.hitBurst) : 0;

  const burstColorHex =
    params.lastGrade === 'PERFECT'
      ? AUDITION_THEME.perfect
      : params.lastGrade === 'GREAT' || params.lastGrade === 'COOL'
        ? AUDITION_THEME.targetKey
        : params.lastGrade === 'MISS'
          ? AUDITION_THEME.error
          : AUDITION_THEME.primary;

  if (params.reducedMotion) {
    return {
      pulseScale: 0.08,
      effectivePulse: Math.min(0.12, rawPulse * 0.08),
      eqScaleFactor: 0.25,
      beamOpacityScale: 0.3,
      rimIntensityScale: 0.75,
      ringOpacityBase: 0.22,
      bloomStrength: 0,
      burstColorHex,
    };
  }

  let pulseScale: number;
  let eqScaleFactor: number;
  let beamOpacityScale: number;
  let rimIntensityScale: number;
  let ringOpacityBase: number;
  let bloomStrength: number;

  if (params.isPlayingHud && params.inputFocusState === 'typing') {
    pulseScale = 0.38;
    eqScaleFactor = 0.55;
    beamOpacityScale = 0.52;
    rimIntensityScale = 0.68;
    ringOpacityBase = 0.26;
    bloomStrength = params.isFever ? 0.13 : 0.09;
  } else if (params.isPlayingHud && params.inputFocusState === 'wait_yellow') {
    pulseScale = 0.72;
    eqScaleFactor = 0.78;
    beamOpacityScale = 0.78;
    rimIntensityScale = 0.85;
    ringOpacityBase = 0.36;
    bloomStrength = params.isFever ? 0.19 : 0.15;
  } else {
    pulseScale = burst > 0.1 ? 1.15 : 1.0;
    eqScaleFactor = 1.0;
    beamOpacityScale = 1.0;
    rimIntensityScale = 1.0;
    ringOpacityBase = 0.42;
    bloomStrength = params.isFever
      ? 0.26
      : params.lastGrade === 'PERFECT' || burst > 0.2
        ? 0.22
        : 0.15 + Math.min(0.08, Math.max(0, energy - 1) * 0.06);
  }

  const effectivePulse = Math.max(0, Math.min(1.25, rawPulse * pulseScale));

  return {
    pulseScale,
    effectivePulse,
    eqScaleFactor,
    beamOpacityScale,
    rimIntensityScale,
    ringOpacityBase,
    bloomStrength,
    burstColorHex,
  };
}
