import type { AuditionDanceState } from './vocabAuditionEngine';

export type AuditionSongArcPhase =
  | 'intro'
  | 'verse'
  | 'buildup'
  | 'chorus'
  | 'finish_move'
  | 'outro';

export type AuditionSpotlightOwner = 'player' | 'rival' | 'both';

export type AuditionLookAtTargetMode = 'camera' | 'partner';

export interface AuditionDancerPoseTarget {
  x: number;
  z: number;
  yawOffset: number;
  lookAt: AuditionLookAtTargetMode;
  haloBoost: number;
}

export interface AuditionCameraTargetPlan {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
}

export interface AuditionChoreographyMovePlan {
  arcPhase: AuditionSongArcPhase;
  playerSlot: AuditionDanceState;
  playerVariantIdx: number;
  rivalSlot: AuditionDanceState;
  rivalVariantIdx: number;
  unisonSync: boolean;
  crossFadeSec: number;
  moveStepKey: number;
}

export interface AuditionStageFormationPlan {
  arcPhase: AuditionSongArcPhase;
  spotlightOwner: AuditionSpotlightOwner;
  player: AuditionDancerPoseTarget;
  rival: AuditionDancerPoseTarget;
  camera: AuditionCameraTargetPlan;
  leftBeamOpacity: number;
  rightBeamOpacity: number;
  leftBeamTargetX: number;
  rightBeamTargetX: number;
}

export interface AuditionDuelGaugeState {
  playerPct: number;
  rivalPct: number;
  leader: 'player' | 'rival' | 'tie';
  leadMargin: number;
}

/**
 * Classifies the current moment of the song into a dramatic choreography arc phase.
 */
export function resolveSongArcPhase(params: {
  songProgress: number;
  isIntro: boolean;
  isOutro: boolean;
  isFinishMove: boolean;
  isFever: boolean;
  combo: number;
}): AuditionSongArcPhase {
  if (params.isOutro) return 'outro';
  if (params.isIntro) return 'intro';

  const progress = Number.isFinite(params.songProgress)
    ? Math.max(0, Math.min(1, params.songProgress))
    : 0;

  if (params.isFinishMove || progress >= 0.85) return 'finish_move';
  if (
    params.isFever ||
    (progress >= 0.34 && progress < 0.58) ||
    (progress >= 0.68 && progress < 0.85)
  ) {
    return 'chorus';
  }
  if (progress >= 0.26 && progress < 0.34) return 'buildup';
  return 'verse';
}

function escalateSlotForArc(params: {
  baseState: AuditionDanceState;
  arcPhase: AuditionSongArcPhase;
  beatFloat: number;
  combo: number;
  isFever: boolean;
}): AuditionDanceState {
  const { baseState, arcPhase, beatFloat, combo, isFever } = params;
  if (baseState === 'miss') return 'miss';

  if (arcPhase === 'intro') {
    return beatFloat < 3.5 ? 'idle' : 'groove';
  }
  if (arcPhase === 'outro') {
    return combo >= 3 ? 'fever' : 'perfect';
  }
  if (arcPhase === 'finish_move') {
    if (baseState === 'great') return 'perfect';
    if (baseState === 'perfect') return 'fever';
    return baseState;
  }
  if (arcPhase === 'chorus') {
    if (baseState === 'groove' && combo >= 2) return 'great';
    if (baseState === 'perfect' && (isFever || combo >= 5)) return 'fever';
    return baseState;
  }
  return baseState;
}

function pickVariantIndex(params: {
  slot: AuditionDanceState;
  arcPhase: AuditionSongArcPhase;
  turnNumber: number;
  moveStepKey: number;
  variantCount: number;
}): number {
  const count = Math.max(1, Math.floor(params.variantCount));
  if (count <= 1) return 0;

  if (
    params.arcPhase === 'finish_move' &&
    count >= 3 &&
    (params.slot === 'fever' || params.slot === 'perfect')
  ) {
    // Favor acrobatic showcase variants (index 1 & 2) during Finish Move
    return Math.abs(Math.floor(params.turnNumber)) % 2 === 0 ? 1 : 2;
  }

  return Math.abs(Math.floor(params.moveStepKey)) % count;
}

/**
 * Selects exact dance slot + variant index for player and rival across song arcs,
 * ensuring consecutive identical grades (e.g. PERFECT/FEVER streaks) still rotate moves.
 */
export function resolveChoreographyMovePlan(params: {
  arcPhase: AuditionSongArcPhase;
  playerState: AuditionDanceState;
  rivalState: AuditionDanceState;
  turnNumber: number;
  beatFloat: number;
  combo: number;
  isFever: boolean;
  hasRival: boolean;
  playerVariantCounts: Partial<Record<AuditionDanceState, number>>;
  rivalVariantCounts: Partial<Record<AuditionDanceState, number>>;
}): AuditionChoreographyMovePlan {
  const safeBeat = Number.isFinite(params.beatFloat) ? Math.max(0, params.beatFloat) : 0;
  const safeTurn = Number.isFinite(params.turnNumber) ? Math.max(0, Math.floor(params.turnNumber)) : 0;
  const phraseIndex = Math.floor(safeBeat / 8);
  const moveStepKey = safeTurn * 2 + Math.floor(phraseIndex / 2);

  const playerSlot = escalateSlotForArc({
    baseState: params.playerState,
    arcPhase: params.arcPhase,
    beatFloat: safeBeat,
    combo: params.combo,
    isFever: params.isFever,
  });

  const rawRivalSlot = escalateSlotForArc({
    baseState: params.rivalState,
    arcPhase: params.arcPhase,
    beatFloat: safeBeat,
    combo: params.combo,
    isFever: params.isFever,
  });

  const playerCount = Math.max(1, params.playerVariantCounts[playerSlot] ?? 1);
  const playerVariantIdx = pickVariantIndex({
    slot: playerSlot,
    arcPhase: params.arcPhase,
    turnNumber: safeTurn,
    moveStepKey,
    variantCount: playerCount,
  });

  const unisonSync =
    params.hasRival &&
    params.playerState !== 'miss' &&
    params.rivalState !== 'miss' &&
    (params.arcPhase === 'outro' ||
      (params.arcPhase === 'chorus' && (params.isFever || params.combo >= 3)));

  let rivalSlot: AuditionDanceState = rawRivalSlot;
  let rivalVariantIdx = 0;

  if (unisonSync) {
    rivalSlot = playerSlot;
    const rivalCount = Math.max(1, params.rivalVariantCounts[rivalSlot] ?? 1);
    rivalVariantIdx = playerVariantIdx % rivalCount;
  } else {
    const rivalCount = Math.max(1, params.rivalVariantCounts[rivalSlot] ?? 1);
    rivalVariantIdx = pickVariantIndex({
      slot: rivalSlot,
      arcPhase: params.arcPhase,
      turnNumber: safeTurn + 1,
      moveStepKey: moveStepKey + 1,
      variantCount: rivalCount,
    });
    if (rivalSlot === playerSlot && rivalCount > 1 && rivalVariantIdx === playerVariantIdx) {
      rivalVariantIdx = (playerVariantIdx + 1) % rivalCount;
    }
  }

  const crossFadeSec =
    playerSlot === 'miss' || rivalSlot === 'miss'
      ? 0.32
      : params.arcPhase === 'intro' || params.arcPhase === 'outro'
        ? 0.56
        : params.arcPhase === 'finish_move' || params.isFever
          ? 0.42
          : 0.48;

  return {
    arcPhase: params.arcPhase,
    playerSlot,
    playerVariantIdx,
    rivalSlot,
    rivalVariantIdx,
    unisonSync,
    crossFadeSec,
    moveStepKey,
  };
}

function getDancePowerRank(state: AuditionDanceState): number {
  if (state === 'fever') return 4;
  if (state === 'perfect') return 3;
  if (state === 'great') return 2;
  if (state === 'groove' || state === 'idle') return 1;
  return 0;
}

function resolveSpotlightOwner(params: {
  arcPhase: AuditionSongArcPhase;
  hasRival: boolean;
  unisonSync: boolean;
  playerState: AuditionDanceState;
  rivalState: AuditionDanceState;
  playerScore: number;
  rivalScore: number;
}): AuditionSpotlightOwner {
  if (!params.hasRival) return 'player';
  if (params.arcPhase === 'intro' || params.arcPhase === 'outro' || params.unisonSync) {
    return 'both';
  }

  const playerMissed = params.playerState === 'miss';
  const rivalMissed = params.rivalState === 'miss';
  if (playerMissed && !rivalMissed) return 'rival';
  if (rivalMissed && !playerMissed) return 'player';

  const playerRank = getDancePowerRank(params.playerState);
  const rivalRank = getDancePowerRank(params.rivalState);
  if (playerRank >= 3 && playerRank > rivalRank) return 'player';
  if (rivalRank >= 3 && rivalRank > playerRank) return 'rival';

  if (params.playerScore > params.rivalScore) return 'player';
  if (params.rivalScore > params.playerScore) return 'rival';
  return 'both';
}

/**
 * Computes stage positions, facing yaw offsets, look-at mode, lighting beams,
 * and smooth camera target for solo or duel choreography.
 */
export function computeStageFormationPlan(params: {
  arcPhase: AuditionSongArcPhase;
  hasRival: boolean;
  unisonSync: boolean;
  playerState: AuditionDanceState;
  rivalState: AuditionDanceState;
  playerScore: number;
  rivalScore: number;
  isFever: boolean;
  beatFloat: number;
  introProgress?: number;
  isPlayingHud: boolean;
  hasBottomDockOverlay?: boolean;
  viewportAspect?: number;
  reducedMotion: boolean;
}): AuditionStageFormationPlan {
  const {
    arcPhase,
    hasRival,
    unisonSync,
    playerState,
    rivalState,
    playerScore,
    rivalScore,
    isFever,
    beatFloat,
    introProgress = 0,
    isPlayingHud,
    hasBottomDockOverlay = false,
    viewportAspect = 1.5,
    reducedMotion,
  } = params;

  const spotlightOwner = resolveSpotlightOwner({
    arcPhase,
    hasRival,
    unisonSync,
    playerState,
    rivalState,
    playerScore,
    rivalScore,
  });

  let player: AuditionDancerPoseTarget;
  let rival: AuditionDancerPoseTarget;

  if (!hasRival) {
    const soloZ =
      arcPhase === 'intro'
        ? 0.05
        : arcPhase === 'finish_move'
          ? 0.42
          : arcPhase === 'chorus' || isFever
            ? 0.32
            : 0.15;
    player = {
      x: 0,
      z: soloZ,
      yawOffset: 0,
      lookAt: 'camera',
      haloBoost: isFever || arcPhase === 'finish_move' ? 1.35 : 1.0,
    };
    rival = {
      x: 0.68,
      z: -0.14,
      yawOffset: 0,
      lookAt: 'camera',
      haloBoost: 1.0,
    };
  } else if (arcPhase === 'intro') {
    const introLook = introProgress < 0.55 ? 'partner' : 'camera';
    player = { x: -0.64, z: 0.08, yawOffset: 0.34, lookAt: introLook, haloBoost: 1.0 };
    rival = { x: 0.64, z: 0.08, yawOffset: -0.34, lookAt: introLook, haloBoost: 1.0 };
  } else if (arcPhase === 'chorus' && unisonSync) {
    player = { x: -0.44, z: 0.34, yawOffset: 0.04, lookAt: 'camera', haloBoost: isFever ? 1.32 : 1.18 };
    rival = { x: 0.44, z: 0.34, yawOffset: -0.04, lookAt: 'camera', haloBoost: isFever ? 1.32 : 1.18 };
  } else if (arcPhase === 'finish_move') {
    if (spotlightOwner === 'player') {
      player = { x: -0.34, z: 0.48, yawOffset: 0.14, lookAt: 'camera', haloBoost: 1.4 };
      rival = { x: 0.62, z: -0.06, yawOffset: -0.38, lookAt: 'partner', haloBoost: 0.8 };
    } else if (spotlightOwner === 'rival') {
      player = { x: -0.62, z: -0.06, yawOffset: 0.38, lookAt: 'partner', haloBoost: 0.8 };
      rival = { x: 0.34, z: 0.48, yawOffset: -0.14, lookAt: 'camera', haloBoost: 1.4 };
    } else {
      player = { x: -0.46, z: 0.36, yawOffset: 0.24, lookAt: 'camera', haloBoost: 1.28 };
      rival = { x: 0.46, z: 0.36, yawOffset: -0.24, lookAt: 'camera', haloBoost: 1.28 };
    }
  } else if (arcPhase === 'outro') {
    player = { x: -0.46, z: 0.24, yawOffset: 0.18, lookAt: 'camera', haloBoost: 1.25 };
    rival = { x: 0.46, z: 0.24, yawOffset: -0.18, lookAt: 'camera', haloBoost: 1.25 };
  } else if (spotlightOwner === 'player') {
    player = { x: -0.38, z: 0.42, yawOffset: 0.06, lookAt: 'camera', haloBoost: 1.35 };
    rival = { x: 0.74, z: -0.26, yawOffset: -0.3, lookAt: 'partner', haloBoost: 0.75 };
  } else if (spotlightOwner === 'rival') {
    player = { x: -0.72, z: -0.2, yawOffset: 0.28, lookAt: 'partner', haloBoost: 0.75 };
    rival = { x: 0.38, z: 0.4, yawOffset: -0.06, lookAt: 'camera', haloBoost: 1.35 };
  } else {
    player = { x: -0.62, z: 0.16, yawOffset: 0.1, lookAt: 'camera', haloBoost: 1.0 };
    rival = { x: 0.62, z: 0.12, yawOffset: -0.1, lookAt: 'camera', haloBoost: 1.0 };
  }

  const m = reducedMotion ? 0.25 : 1;
  const safeBeat = Number.isFinite(beatFloat) ? Math.max(0, beatFloat) : 0;
  const lookY = hasBottomDockOverlay ? 0.74 : 0.9;
  const aspectPullBack = Math.max(
    0,
    (1.18 - (Number.isFinite(viewportAspect) ? Math.max(0.45, viewportAspect) : 1.5)) * 1.35
  );
  const baseZ =
    (hasRival ? (isPlayingHud ? 3.45 : 3.25) : isPlayingHud ? 2.75 : 2.55) +
    aspectPullBack;
  const zoomDelta =
    arcPhase === 'finish_move'
      ? -0.36 * m
      : isFever || (arcPhase === 'chorus' && unisonSync)
        ? -0.28 * m
        : playerState === 'perfect' && spotlightOwner === 'player'
          ? -0.16 * m
          : 0;

  const leaderBiasX = !hasRival
    ? 0
    : spotlightOwner === 'player'
      ? -0.14
      : spotlightOwner === 'rival'
        ? 0.14
        : 0;
  const sweepAmplitude = (hasRival ? 0.32 : 0.44) * m;
  const swayX = Math.sin(safeBeat * 0.2) * sweepAmplitude;
  const swayY = Math.cos(safeBeat * 0.16) * 0.06 * m;

  const camera: AuditionCameraTargetPlan = {
    posX: leaderBiasX * 1.45 * m + swayX,
    posY: (isPlayingHud ? 1.18 : 1.22) + swayY,
    posZ: baseZ + zoomDelta,
    lookX: leaderBiasX * m,
    lookY,
    lookZ: 0,
  };

  let leftBeamOpacity = 0.042;
  let rightBeamOpacity = 0.042;
  let leftBeamTargetX = player.x;
  let rightBeamTargetX = hasRival ? rival.x : player.x;

  if (spotlightOwner === 'player' && hasRival) {
    leftBeamOpacity = 0.072;
    rightBeamOpacity = 0.022;
    leftBeamTargetX = player.x;
    rightBeamTargetX = rival.x;
  } else if (spotlightOwner === 'rival' && hasRival) {
    leftBeamOpacity = 0.022;
    rightBeamOpacity = 0.072;
    leftBeamTargetX = player.x;
    rightBeamTargetX = rival.x;
  } else if (isFever || arcPhase === 'finish_move' || unisonSync) {
    leftBeamOpacity = 0.068;
    rightBeamOpacity = 0.068;
    leftBeamTargetX = hasRival ? player.x * 0.85 : -0.22;
    rightBeamTargetX = hasRival ? rival.x * 0.85 : 0.22;
  }

  return {
    arcPhase,
    spotlightOwner,
    player,
    rival,
    camera,
    leftBeamOpacity,
    rightBeamOpacity,
    leftBeamTargetX,
    rightBeamTargetX,
  };
}

/**
 * Computes the VS Tug-of-War dual-color score gauge percentages clamped to [12, 88].
 */
export function computeAuditionDuelGauge(
  playerScore: number,
  rivalScore: number
): AuditionDuelGaugeState {
  const p = Math.max(0, Number.isFinite(playerScore) ? playerScore : 0);
  const r = Math.max(0, Number.isFinite(rivalScore) ? rivalScore : 0);
  const leadMargin = Math.abs(p - r);

  if (p === 0 && r === 0) {
    return { playerPct: 50, rivalPct: 50, leader: 'tie', leadMargin: 0 };
  }

  const total = p + r;
  const rawPlayerPct = (p / total) * 100;
  const playerPct = Math.round(Math.max(12, Math.min(88, rawPlayerPct)));
  const rivalPct = 100 - playerPct;
  const leader = p > r ? 'player' : r > p ? 'rival' : 'tie';

  return { playerPct, rivalPct, leader, leadMargin };
}
