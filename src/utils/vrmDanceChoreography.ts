import * as THREE from 'three';
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
} from '@pixiv/three-vrm';
import type { AuditionDanceState } from './vocabAuditionEngine';

export type AuditionAvatarId = 'vita' | 'shibu' | 'victoria';

export interface AuditionAvatarPreset {
  id: AuditionAvatarId;
  name: string;
  subtitle: string;
  modelUrl: string;
  themeColor: string;
}

export const AUDITION_AVATAR_PRESETS: readonly AuditionAvatarPreset[] = [
  {
    id: 'vita',
    name: 'Vita',
    subtitle: 'Nữ · Pastel Street Idol (CC0)',
    modelUrl: '/models/audition/vita.vrm',
    themeColor: '#ec4899',
  },
  {
    id: 'shibu',
    name: 'Shibu',
    subtitle: 'Nam · Cool Street Dancer (CC0)',
    modelUrl: '/models/audition/shibu.vrm',
    themeColor: '#22d3ee',
  },
  {
    id: 'victoria',
    name: 'Victoria',
    subtitle: 'Nữ · Neon Pop Star (CC0)',
    modelUrl: '/models/audition/victoria.vrm',
    themeColor: '#a855f7',
  },
];

export function pickRivalAvatarPreset(
  playerAvatarId: AuditionAvatarId
): AuditionAvatarPreset {
  return (
    AUDITION_AVATAR_PRESETS.find((p) => p.id !== playerAvatarId) ??
    AUDITION_AVATAR_PRESETS[0]
  );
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
  alpha: number
): void {
  const node = vrm.humanoid?.getNormalizedBoneNode(boneName);
  if (!node) return;
  const tx = target.x ?? 0;
  const ty = target.y ?? 0;
  const tz = target.z ?? 0;
  node.rotation.x = THREE.MathUtils.lerp(node.rotation.x, tx, alpha);
  node.rotation.y = THREE.MathUtils.lerp(node.rotation.y, ty, alpha);
  node.rotation.z = THREE.MathUtils.lerp(node.rotation.z, tz, alpha);
}

/**
 * Applies smooth, beat-synchronized Audition / K-Pop idol choreography to a VRM humanoid rig
 * using normalized bones (facing +Z after rotateVRM0) with damped interpolation.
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
  const alpha = Math.min(1, Math.max(0.05, dt * 11));
  const t = beatFloat * Math.PI + phaseOffset;
  const halfT = beatFloat * Math.PI * 0.5 + phaseOffset;
  const doubleT = beatFloat * Math.PI * 2 + phaseOffset;
  const pulse = Math.abs(Math.sin(t));

  const hipsNode = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Hips);

  // Articulated shoulders, upper chest, wrists & ankles for polished K-Pop silhouettes
  const shoulderGroove = Math.sin(t) * 0.08;
  dampBoneRotation(vrm, VRMHumanBoneName.UpperChest, { x: Math.sin(t) * 0.05, y: Math.sin(halfT) * 0.14 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftShoulder, { y: 0.06, z: -0.05 + shoulderGroove }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightShoulder, { y: -0.06, z: 0.05 - shoulderGroove }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftHand, { x: -0.08, y: 0.1, z: -0.14 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightHand, { x: -0.08, y: -0.1, z: 0.14 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftFoot, { x: 0.06 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightFoot, { x: 0.06 }, alpha);

  if (state === 'miss') {
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - 0.14, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, 0, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, 0.14, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, Math.sin(t * 1.4) * 0.1, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, 0, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.24, y: 0, z: 0 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: 0.18, y: 0, z: 0 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.UpperChest, { x: 0.1, y: 0, z: 0 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: 0.22, y: Math.sin(doubleT) * 0.12 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: 0.18, y: Math.sin(doubleT) * 0.15 }, alpha);

    // Arms hanging slightly forward in cute slump
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: 0.22, y: 0.1, z: -1.18 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: 0.22, y: -0.1, z: 1.18 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: 0.55 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: -0.55 }, alpha);

    // Bent knees
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.35, z: 0.04 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.35, z: -0.04 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.65 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.65 }, alpha);
    return;
  }

  // 4-phrase K-Pop choreography rotation every 4 beats so idols vary their signature dance moves
  const phrase = Math.floor(Math.max(0, beatFloat) / 4) % 4;
  const hairFlipHead = phrase === 3 ? Math.sin(t) * 0.24 : 0;

  if (state === 'perfect') {
    // Iconic Audition Star Jump & Idol Victory Pose (cycles across 2 signature star poses)
    const jumpArc = Math.pow(pulse, 0.65) * 0.28;
    const starFlip = phrase % 2 === 1 ? -1 : 1;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY + jumpArc - 0.04, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, starFlip * Math.sin(halfT) * 0.09, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, starFlip * Math.sin(halfT) * 0.38, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, starFlip * Math.sin(halfT) * 0.1, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, -0.04, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: -0.06, y: -starFlip * Math.sin(halfT) * 0.18, z: Math.cos(halfT) * 0.08 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: -0.05, y: starFlip * Math.sin(halfT) * 0.22 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: -0.08 + Math.sin(t) * 0.06, y: hairFlipHead * 0.5, z: 0.14 * Math.cos(halfT) }, alpha);

    // High idol cheer arm + stylish bent hip/peace arm
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.35, y: 0.25, z: 0.68 + Math.sin(t) * 0.16 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: 0.45 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: 0.15, y: -0.25, z: 0.85 - Math.cos(t) * 0.22 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: -1.45 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftHand, { x: -0.15, z: 0.24 }, alpha);

    // Dynamic airborne knee kick
    const kick = Math.max(0, Math.sin(t)) * 0.44;
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.28 - kick, z: 0.08 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.55 + kick * 0.9 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftFoot, { x: 0.26 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.18, z: -0.08 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.35 }, alpha);
    return;
  }

  if (state === 'fever') {
    // High-energy Audition Fever Club Choreography (rotates chest pop, double wave, footwork & spin)
    const leap = Math.pow(Math.abs(Math.sin(t)), 0.72) * 0.22;
    const sway = Math.sin(halfT);
    const waveBoost = phrase === 1 ? 0.25 : phrase === 2 ? -0.2 : 0;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY + leap - 0.06, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, sway * 0.17, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, Math.sin(halfT) * 0.54, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, sway * 0.14, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, Math.sin(doubleT) * 0.08, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: Math.cos(t) * 0.12, y: -sway * 0.24, z: -sway * 0.12 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.14 + waveBoost * 0.2, y: sway * 0.28 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: Math.sin(t) * 0.08 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: -0.05 + Math.sin(t) * 0.1, y: sway * 0.18 + hairFlipHead * 0.5, z: -sway * 0.12 }, alpha);

    // Alternating rhythmic club arms pumping up & across
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.45 + Math.sin(t) * 0.38, y: 0.25, z: 0.15 + Math.cos(t) * 0.48 + waveBoost }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: 0.85 + Math.sin(t) * 0.45 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.45 - Math.sin(t) * 0.38, y: -0.25, z: -0.15 + Math.cos(t) * 0.48 - waveBoost }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: -0.85 + Math.sin(t) * 0.45 }, alpha);

    // Alternating knee-high bounce
    const leftLift = Math.max(0, Math.sin(t)) * 0.56;
    const rightLift = Math.max(0, -Math.sin(t)) * 0.56;
    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.18 - leftLift, z: 0.07 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.3 + leftLift * 1.1 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.18 - rightLift, z: -0.07 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.3 + rightLift * 1.1 }, alpha);
    return;
  }

  if (state === 'great') {
    // Energetic K-Pop Two-Step Side Bounce & Cross-Arm Groove
    const dip = pulse * 0.1;
    const sway = Math.sin(halfT);
    const armPattern = phrase >= 2 ? 0.32 : 0;
    if (hipsNode) {
      hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - dip, alpha);
      hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, sway * 0.14, alpha);
      hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, sway * 0.3, alpha);
      hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, sway * 0.11, alpha);
      hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, 0.03, alpha);
    }
    dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.04, y: -sway * 0.16, z: -sway * 0.08 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.08, y: sway * 0.2 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: Math.sin(t) * 0.09, y: -sway * 0.14 + hairFlipHead * 0.4, z: sway * 0.08 }, alpha);

    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: -0.25 + Math.cos(t) * 0.32, y: 0.3, z: -0.42 + Math.sin(t) * 0.45 + armPattern }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: 1.15 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: -0.25 - Math.cos(t) * 0.32, y: -0.3, z: 0.42 + Math.sin(t) * 0.45 - armPattern }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: -1.15 }, alpha);

    dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.22 - pulse * 0.22, z: 0.05 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.36 + pulse * 0.36 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.15 - (1 - pulse) * 0.18, z: -0.05 }, alpha);
    dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.28 + (1 - pulse) * 0.3 }, alpha);
    return;
  }

  // Default: 'idle' / 'groove' — Stylish Audition Standby Rhythm Sway (rotates shoulder bounce & wave every 4 beats)
  const dip = pulse * 0.075;
  const sway = Math.sin(halfT);
  const armAccent = phrase === 1 ? 0.18 : phrase === 2 ? -0.16 : 0;
  if (hipsNode) {
    hipsNode.position.y = THREE.MathUtils.lerp(hipsNode.position.y, initialHipsY - dip, alpha);
    hipsNode.position.x = THREE.MathUtils.lerp(hipsNode.position.x, sway * 0.085, alpha);
    hipsNode.rotation.y = THREE.MathUtils.lerp(hipsNode.rotation.y, sway * 0.18, alpha);
    hipsNode.rotation.z = THREE.MathUtils.lerp(hipsNode.rotation.z, sway * 0.075, alpha);
    hipsNode.rotation.x = THREE.MathUtils.lerp(hipsNode.rotation.x, 0.02, alpha);
  }
  dampBoneRotation(vrm, VRMHumanBoneName.Spine, { x: 0.03, y: -sway * 0.12, z: -sway * 0.05 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.Chest, { x: Math.sin(t) * 0.05, y: sway * 0.14 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.Neck, { x: Math.sin(t) * 0.04 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.Head, { x: Math.sin(t) * 0.06, y: -sway * 0.12 + hairFlipHead * 0.45, z: sway * 0.065 }, alpha);

  // Relaxed bent elbows swinging casually with the beat (never stiff T-pose!)
  dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperArm, { x: 0.12 + Math.sin(t) * 0.16 + armAccent, y: 0.15, z: -1.04 + Math.cos(halfT) * 0.16 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerArm, { y: 0.76 + Math.sin(t) * 0.24 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightUpperArm, { x: 0.12 - Math.sin(t) * 0.16 - armAccent, y: -0.15, z: 1.04 + Math.cos(halfT) * 0.16 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightLowerArm, { y: -0.76 + Math.sin(t) * 0.24 }, alpha);

  dampBoneRotation(vrm, VRMHumanBoneName.LeftUpperLeg, { x: -0.14 - pulse * 0.13, z: 0.035 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.LeftLowerLeg, { x: 0.22 + pulse * 0.25 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightUpperLeg, { x: -0.14 - pulse * 0.13, z: -0.035 }, alpha);
  dampBoneRotation(vrm, VRMHumanBoneName.RightLowerLeg, { x: 0.22 + pulse * 0.25 }, alpha);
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
