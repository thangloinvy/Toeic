import { AUDITION_MODELS_RELEASE_BASE } from './auditionModelSource';
import * as THREE from 'three';
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
} from '@pixiv/three-vrm';
import type { AuditionDanceState } from './vocabAuditionEngine';

export type AuditionAvatarId = 'shibu' | 'shibu_casual' | 'vita' | 'victoria';

export type AuditionPresetTier = 'basic' | 'shop_premium';

export interface AuditionAvatarOutfitTint {
  clothHex?: string;
  hairHex?: string;
}

export interface AuditionAvatarPreset {
  id: AuditionAvatarId;
  name: string;
  subtitle: string;
  modelUrl: string;
  themeColor: string;
  tier: AuditionPresetTier;
  priceCoins: number;
  previewImageUrl: string;
  shopTab: 'characters' | 'outfits';
  outfitTint?: AuditionAvatarOutfitTint;
}

export { AUDITION_MODELS_RELEASE_BASE };

export const AUDITION_AVATAR_PRESETS: readonly AuditionAvatarPreset[] = [
  {
    id: 'shibu',
    name: 'Shibu · Áo trắng',
    subtitle: 'Đồ cơ bản mặc định · Miễn phí (CC0)',
    modelUrl: `${AUDITION_MODELS_RELEASE_BASE}/shibu.vrm`,
    themeColor: '#38bdf8',
    tier: 'basic',
    priceCoins: 0,
    previewImageUrl: '/icons/audition-shop/shibu.webp',
    shopTab: 'characters',
  },
  {
    id: 'shibu_casual',
    name: 'Shibu · Xám Xanh',
    subtitle: 'Đồ cơ bản thường ngày · Miễn phí (CC0)',
    modelUrl: `${AUDITION_MODELS_RELEASE_BASE}/shibu.vrm`,
    themeColor: '#94a3b8',
    tier: 'basic',
    priceCoins: 0,
    previewImageUrl: '/icons/audition-shop/shibu_casual.webp',
    shopTab: 'outfits',
    outfitTint: {
      clothHex: '#9cb3c9',
      hairHex: '#8e9aaf',
    },
  },
  {
    id: 'vita',
    name: 'Vita · Cyber Idol',
    subtitle: 'Đồ đẹp VIP · Mở bán tại Shop (CC0)',
    modelUrl: `${AUDITION_MODELS_RELEASE_BASE}/vita.vrm`,
    themeColor: '#ec4899',
    tier: 'shop_premium',
    priceCoins: 2000,
    previewImageUrl: '/icons/audition-shop/avatar_vita.webp',
    shopTab: 'characters',
  },
  {
    id: 'victoria',
    name: 'Victoria · Pop Star',
    subtitle: 'Đồ đẹp VIP · Mở bán tại Shop (CC0)',
    modelUrl: `${AUDITION_MODELS_RELEASE_BASE}/victoria.vrm`,
    themeColor: '#a855f7',
    tier: 'shop_premium',
    priceCoins: 2400,
    previewImageUrl: '/icons/audition-shop/avatar_victoria.webp',
    shopTab: 'characters',
  },
];

export type AuditionRivalModeId = 'rival_rookie' | 'rival_dancer' | 'rival_idol';

const RIVAL_OUTFIT_BY_MODE: Readonly<
  Record<AuditionRivalModeId, { themeColor: string; outfitTint: AuditionAvatarOutfitTint }>
> = {
  rival_rookie: {
    themeColor: '#34d399',
    outfitTint: {
      clothHex: '#6ee7b7',
      hairHex: '#99f6e4',
    },
  },
  rival_dancer: {
    themeColor: '#38bdf8',
    outfitTint: {
      clothHex: '#60a5fa',
      hairHex: '#cbd5e1',
    },
  },
  rival_idol: {
    themeColor: '#f472b6',
    outfitTint: {
      clothHex: '#f472b6',
      hairHex: '#fde68a',
    },
  },
};

export function pickRivalAvatarPreset(
  playerAvatarId: string,
  rivalMode?: AuditionRivalModeId | null
): AuditionAvatarPreset {
  const basicPool = AUDITION_AVATAR_PRESETS.filter((p) => p.tier === 'basic');
  const base =
    basicPool.find((p) => p.id !== playerAvatarId) ??
    basicPool[0] ??
    AUDITION_AVATAR_PRESETS[0];
  if (!rivalMode) return base;
  const style = RIVAL_OUTFIT_BY_MODE[rivalMode];
  if (!style) return base;
  return {
    ...base,
    themeColor: style.themeColor,
    outfitTint: style.outfitTint,
  };
}

/**
 * Returns local normalized bone axis multiplier for VRM 0.0 (-1) vs VRM 1.0 (+1)
 * after VRMUtils.rotateVRM0 rotates vrm.scene by 180deg around Y.
 */
export function getVrmLocalAxisSign(metaVersion?: string): -1 | 1 {
  return metaVersion === '0' ? -1 : 1;
}

interface EulerTarget {
  x?: number;
  y?: number;
  z?: number;
}

function dampBoneRotation(
  vrm: VRM,
  boneName: VRMHumanBoneName,
  target: EulerTarget,
  alpha: number,
  axisSign: -1 | 1
): void {
  const node = vrm.humanoid?.getNormalizedBoneNode(boneName);
  if (!node) return;
  const tx = axisSign * (target.x ?? 0);
  const ty = target.y ?? 0;
  const tz = axisSign * (target.z ?? 0);
  node.rotation.x = THREE.MathUtils.lerp(node.rotation.x, tx, alpha);
  node.rotation.y = THREE.MathUtils.lerp(node.rotation.y, ty, alpha);
  node.rotation.z = THREE.MathUtils.lerp(node.rotation.z, tz, alpha);
}

/**
 * Applies smooth, beat-synchronized Audition / K-Pop idol choreography to a VRM humanoid rig
 * using normalized bones (canonical VRM 1.0 space mapped safely to VRM 0.0 when needed).
 */
export function applyVrmAuditionDance(params: {
  vrm: VRM;
  initialHipsY: number;
  state: AuditionDanceState;
  beatFloat: number;
  dt: number;
  phaseOffset?: number;
}): void {
  const { vrm, initialHipsY, state, beatFloat, dt, phaseOffset = 0 } = params;
  const dir = getVrmLocalAxisSign(vrm.meta?.metaVersion);
  const alpha = Math.min(1, Math.max(0.05, dt * 11));
  const t = beatFloat * Math.PI + phaseOffset;
  const halfT = beatFloat * Math.PI * 0.5 + phaseOffset;
  const doubleT = beatFloat * Math.PI * 2 + phaseOffset;
  const pulse = Math.abs(Math.sin(t));

  const hipsNode = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Hips);

  // Articulated shoulders, upper chest, wrists & ankles for polished K-Pop silhouettes
  const shoulderGroove = Math.sin(t) * 0.08;
  dampBoneRotation(vrm, VRMHumanBoneName.UpperChest, { x: Math.sin(t) * 0.05, y: Math.sin(halfT) * 0.14 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftShoulder, { y: 0.06, z: -0.05 + shoulderGroove }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightShoulder, { y: -0.06, z: 0.05 - shoulderGroove }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftHand, { x: -0.08, y: 0.1, z: -0.14 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightHand, { x: -0.08, y: -0.1, z: 0.14 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftFoot, { x: 0.06 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightFoot, { x: 0.06 }, alpha, dir);

  if (state === 'miss') {
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - 0.14, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, 0, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, dir * 0.14, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, Math.sin(t * 1.4) * 0.1, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, 0, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.24, y: 0, z: 0 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: 0.18, y: 0, z: 0 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.UpperChest, { x: 0.1, y: 0, z: 0 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: 0.22, y: Math.sin(doubleT) * 0.12 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: 0.18, y: Math.sin(doubleT) * 0.15 }, alpha, dir);

    // Arms hanging slightly forward in cute slump (LeftLowerArm y < 0 bends elbow forward)
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.22, y: -0.1, z: -1.18 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.22, y: 0.1, z: 1.18 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: -0.55 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: 0.55 }, alpha, dir);

    // Bent knees forward naturally
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.35, z: 0.04 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.35, z: -0.04 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.65 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.65 }, alpha, dir);
    return;
  }

  // 4-phrase K-Pop choreography rotation every 4 beats so idols vary their signature dance moves
  const phrase = Math.floor(Math.max(0, beatFloat) / 4) % 4;
  const hairFlipHead = phrase === 3 ? Math.sin(t) * 0.24 : 0;

  if (state === 'perfect') {
    // Iconic Audition Star Jump & Idol Victory Pose (cycles across 2 signature star poses)
    const jumpArc = Math.pow(pulse, 0.65) * 0.26;
    const starFlip = phrase % 2 === 1 ? -1 : 1;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY + jumpArc - 0.04, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, dir * starFlip * Math.sin(halfT) * 0.09, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, starFlip * Math.sin(halfT) * 0.38, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, dir * starFlip * Math.sin(halfT) * 0.1, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, dir * -0.04, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: -0.06, y: -starFlip * Math.sin(halfT) * 0.18, z: Math.cos(halfT) * 0.08 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: -0.05, y: starFlip * Math.sin(halfT) * 0.22 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: -0.08 + Math.sin(t) * 0.06, y: hairFlipHead * 0.5, z: 0.14 * Math.cos(halfT) }, alpha, dir);

    // High idol cheer arm + stylish bent hip/peace arm
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.35, y: -0.2, z: 0.58 + Math.sin(t) * 0.16 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: -0.45 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: 0.12, y: 0.2, z: 0.85 - Math.cos(t) * 0.22 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: 1.35 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftHand, { x: -0.15, z: 0.24 }, alpha, dir);

    // Dynamic airborne knee kick
    const kick = Math.max(0, Math.sin(t)) * 0.44;
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.28 - kick, z: 0.08 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.55 + kick * 0.9 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftFoot, { x: 0.26 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.18, z: -0.08 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.35 }, alpha, dir);
    return;
  }

  if (state === 'fever') {
    // High-energy Audition Fever Club Choreography
    const leap = Math.pow(Math.abs(Math.sin(t)), 0.72) * 0.2;
    const sway = Math.sin(halfT);
    const waveBoost = phrase === 1 ? 0.25 : phrase === 2 ? -0.2 : 0;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY + leap - 0.06, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, dir * sway * 0.17, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, Math.sin(halfT) * 0.54, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, dir * sway * 0.14, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, dir * Math.sin(doubleT) * 0.08, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: Math.cos(t) * 0.12, y: -sway * 0.24, z: -sway * 0.12 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.14 + waveBoost * 0.2, y: sway * 0.28 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: Math.sin(t) * 0.08 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: -0.05 + Math.sin(t) * 0.1, y: sway * 0.18 + hairFlipHead * 0.5, z: -sway * 0.12 }, alpha, dir);

    // Alternating rhythmic club arms pumping up & across (elbows bent forward)
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.45 + Math.sin(t) * 0.32, y: -0.22, z: -0.2 + Math.cos(t) * 0.42 + waveBoost }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: -0.88 - Math.abs(Math.sin(t)) * 0.36 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.45 - Math.sin(t) * 0.32, y: 0.22, z: 0.2 + Math.cos(t) * 0.42 - waveBoost }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: 0.88 + Math.abs(Math.cos(t)) * 0.36 }, alpha, dir);

    // Alternating knee-high bounce
    const leftLift = Math.max(0, Math.sin(t)) * 0.56;
    const rightLift = Math.max(0, -Math.sin(t)) * 0.56;
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.18 - leftLift, z: 0.07 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.3 + leftLift * 1.1 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.18 - rightLift, z: -0.07 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.3 + rightLift * 1.1 }, alpha, dir);
    return;
  }

  if (state === 'great') {
    // Energetic K-Pop Two-Step Side Bounce & Cross-Arm Groove
    const dip = pulse * 0.1;
    const sway = Math.sin(halfT);
    const armPattern = phrase >= 2 ? 0.32 : 0;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - dip, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, dir * sway * 0.14, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, sway * 0.3, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, dir * sway * 0.11, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, dir * 0.03, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.04, y: -sway * 0.16, z: -sway * 0.08 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.08, y: sway * 0.2 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: Math.sin(t) * 0.09, y: -sway * 0.14 + hairFlipHead * 0.4, z: sway * 0.08 }, alpha, dir);

    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.25 + Math.cos(t) * 0.28, y: -0.24, z: -0.42 + Math.sin(t) * 0.4 + armPattern }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: -1.12 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.25 - Math.cos(t) * 0.28, y: 0.24, z: 0.42 + Math.sin(t) * 0.4 - armPattern }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: 1.12 }, alpha, dir);

    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.22 - pulse * 0.22, z: 0.05 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.36 + pulse * 0.36 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.15 - (1 - pulse) * 0.18, z: -0.05 }, alpha, dir);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.28 + (1 - pulse) * 0.3 }, alpha, dir);
    return;
  }

  // Default: 'idle' / 'groove' — Stylish Audition Standby Rhythm Sway
  const dip = pulse * 0.075;
  const sway = Math.sin(halfT);
  const armAccent = phrase === 1 ? 0.18 : phrase === 2 ? -0.16 : 0;
  if (hipsNode) {
    hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - dip, alpha);
    hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, dir * sway * 0.085, alpha);
    hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, sway * 0.18, alpha);
    hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, dir * sway * 0.075, alpha);
    hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, dir * 0.02, alpha);
  }
  dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.03, y: -sway * 0.12, z: -sway * 0.05 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.05, y: sway * 0.14 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: Math.sin(t) * 0.04 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: Math.sin(t) * 0.06, y: -sway * 0.12 + hairFlipHead * 0.45, z: sway * 0.065 }, alpha, dir);

  // Relaxed bent elbows swinging casually forward with the beat
  dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.14 + Math.sin(t) * 0.16 + armAccent, y: -0.15, z: -1.04 + Math.cos(halfT) * 0.16 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: -0.78 - Math.abs(Math.sin(t)) * 0.24 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.14 - Math.sin(t) * 0.16 - armAccent, y: 0.15, z: 1.04 + Math.cos(halfT) * 0.16 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: 0.78 + Math.abs(Math.cos(t)) * 0.24 }, alpha, dir);

  dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.14 - pulse * 0.13, z: 0.035 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.22 + pulse * 0.25 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.14 - pulse * 0.13, z: -0.035 }, alpha, dir);
  dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.22 + pulse * 0.25 }, alpha, dir);
}

/**
 * Updates VRM facial blendshapes (natural blinking, playful winks, idol smiles & cheering mouth)
 * and keeps eye contact directed smoothly toward the stage camera.
 */
export function applyVrmAuditionExpressions(params: {
  vrm: VRM;
  state: AuditionDanceState;
  timeSec: number;
  beatFloat: number;
}): void {
  const manager = params.vrm.expressionManager;
  if (!manager) return;

  // Natural eye blink every ~3.2s
  const blinkCycle = params.timeSec % 3.2;
  const blinkWeight = blinkCycle < 0.14 ? Math.sin((blinkCycle / 0.14) * Math.PI) : 0;

  let happy = 0.28;
  let sad = 0;
  let aa = 0;
  let oh = 0;
  let winkLeft = 0;

  if (params.state === 'miss') {
    happy = 0;
    sad = 0.85;
  } else if (params.state === 'perfect' || params.state === 'fever') {
    happy = 0.92;
    aa = Math.max(0, Math.sin(params.beatFloat * Math.PI)) * 0.26;
    oh = Math.max(0, Math.cos(params.beatFloat * Math.PI)) * 0.14;
    // Playful idol wink on alternating 4-beat accents
    const winkWindow = params.beatFloat % 8;
    if (winkWindow > 0.2 && winkWindow < 0.85) {
      winkLeft = Math.sin(((winkWindow - 0.2) / 0.65) * Math.PI) * 0.9;
    }
  } else if (params.state === 'great') {
    happy = 0.65;
    aa = Math.max(0, Math.sin(params.beatFloat * Math.PI)) * 0.12;
  }

  manager.setValue(VRMExpressionPresetName.Blink, blinkWeight);
  manager.setValue(VRMExpressionPresetName.BlinkLeft, Math.max(blinkWeight, winkLeft));
  manager.setValue(VRMExpressionPresetName.BlinkRight, blinkWeight);
  manager.setValue(VRMExpressionPresetName.Happy, happy);
  manager.setValue(VRMExpressionPresetName.Sad, sad);
  manager.setValue(VRMExpressionPresetName.Aa, aa);
  manager.setValue(VRMExpressionPresetName.Oh, oh);
}

/**
 * Points VRM LookAt eye rig smoothly toward the camera target object when available.
 */
export function applyVrmCameraLookAt(
  vrm: VRM,
  cameraTarget: THREE.Object3D | null
): void {
  if (!vrm.lookAt || !cameraTarget) return;
  vrm.lookAt.target = cameraTarget;
}
