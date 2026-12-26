import * as THREE from 'three';
import { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import {
  VRMAnimation,
  VRMAnimationLoaderPlugin,
  VRMLookAtQuaternionProxy,
  createVRMAnimationClip,
} from '@pixiv/three-vrm-animation';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fetchAssetBuffer } from './auditionAssetCache';
import type { AuditionDanceState } from './vocabAuditionEngine';

/**
 * Official Mixamo skeleton -> VRM Humanoid bone name map (covers all 52 core & finger bones).
 */
export const MIXAMO_VRM_RIG_MAP: Readonly<Record<string, VRMHumanBoneName>> = {
  mixamorigHips: VRMHumanBoneName.Hips,
  mixamorigSpine: VRMHumanBoneName.Spine,
  mixamorigSpine1: VRMHumanBoneName.Chest,
  mixamorigSpine2: VRMHumanBoneName.UpperChest,
  mixamorigNeck: VRMHumanBoneName.Neck,
  mixamorigHead: VRMHumanBoneName.Head,
  mixamorigLeftShoulder: VRMHumanBoneName.LeftShoulder,
  mixamorigLeftArm: VRMHumanBoneName.LeftUpperArm,
  mixamorigLeftForeArm: VRMHumanBoneName.LeftLowerArm,
  mixamorigLeftHand: VRMHumanBoneName.LeftHand,
  mixamorigLeftHandThumb1: VRMHumanBoneName.LeftThumbMetacarpal,
  mixamorigLeftHandThumb2: VRMHumanBoneName.LeftThumbProximal,
  mixamorigLeftHandThumb3: VRMHumanBoneName.LeftThumbDistal,
  mixamorigLeftHandIndex1: VRMHumanBoneName.LeftIndexProximal,
  mixamorigLeftHandIndex2: VRMHumanBoneName.LeftIndexIntermediate,
  mixamorigLeftHandIndex3: VRMHumanBoneName.LeftIndexDistal,
  mixamorigLeftHandMiddle1: VRMHumanBoneName.LeftMiddleProximal,
  mixamorigLeftHandMiddle2: VRMHumanBoneName.LeftMiddleIntermediate,
  mixamorigLeftHandMiddle3: VRMHumanBoneName.LeftMiddleDistal,
  mixamorigLeftHandRing1: VRMHumanBoneName.LeftRingProximal,
  mixamorigLeftHandRing2: VRMHumanBoneName.LeftRingIntermediate,
  mixamorigLeftHandRing3: VRMHumanBoneName.LeftRingDistal,
  mixamorigLeftHandPinky1: VRMHumanBoneName.LeftLittleProximal,
  mixamorigLeftHandPinky2: VRMHumanBoneName.LeftLittleIntermediate,
  mixamorigLeftHandPinky3: VRMHumanBoneName.LeftLittleDistal,
  mixamorigRightShoulder: VRMHumanBoneName.RightShoulder,
  mixamorigRightArm: VRMHumanBoneName.RightUpperArm,
  mixamorigRightForeArm: VRMHumanBoneName.RightLowerArm,
  mixamorigRightHand: VRMHumanBoneName.RightHand,
  mixamorigRightHandThumb1: VRMHumanBoneName.RightThumbMetacarpal,
  mixamorigRightHandThumb2: VRMHumanBoneName.RightThumbProximal,
  mixamorigRightHandThumb3: VRMHumanBoneName.RightThumbDistal,
  mixamorigRightHandIndex1: VRMHumanBoneName.RightIndexProximal,
  mixamorigRightHandIndex2: VRMHumanBoneName.RightIndexIntermediate,
  mixamorigRightHandIndex3: VRMHumanBoneName.RightIndexDistal,
  mixamorigRightHandMiddle1: VRMHumanBoneName.RightMiddleProximal,
  mixamorigRightHandMiddle2: VRMHumanBoneName.RightMiddleIntermediate,
  mixamorigRightHandMiddle3: VRMHumanBoneName.RightMiddleDistal,
  mixamorigRightHandRing1: VRMHumanBoneName.RightRingProximal,
  mixamorigRightHandRing2: VRMHumanBoneName.RightRingIntermediate,
  mixamorigRightHandRing3: VRMHumanBoneName.RightRingDistal,
  mixamorigRightHandPinky1: VRMHumanBoneName.RightLittleProximal,
  mixamorigRightHandPinky2: VRMHumanBoneName.RightLittleIntermediate,
  mixamorigRightHandPinky3: VRMHumanBoneName.RightLittleDistal,
  mixamorigLeftUpLeg: VRMHumanBoneName.LeftUpperLeg,
  mixamorigLeftLeg: VRMHumanBoneName.LeftLowerLeg,
  mixamorigLeftFoot: VRMHumanBoneName.LeftFoot,
  mixamorigLeftToeBase: VRMHumanBoneName.LeftToes,
  mixamorigRightUpLeg: VRMHumanBoneName.RightUpperLeg,
  mixamorigRightLeg: VRMHumanBoneName.RightLowerLeg,
  mixamorigRightFoot: VRMHumanBoneName.RightFoot,
  mixamorigRightToeBase: VRMHumanBoneName.RightToes,
};

/**
 * Normalizes Mixamo bone names across Blender / Unity / FBX exports (e.g. `mixamorig1:Hips`, `Armature|mixamorigHips`).
 */
export function normalizeMixamoBoneName(rawName: string): string {
  const withoutPipe = rawName.split('|').pop() ?? rawName;
  const colonIdx = withoutPipe.lastIndexOf(':');
  const tail = colonIdx >= 0 ? withoutPipe.slice(colonIdx + 1) : withoutPipe;
  const cleaned = tail.trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('mixamorig')) {
    return cleaned;
  }
  const stripped = cleaned.replace(/^Armature_?/i, '');
  return `mixamorig${stripped.charAt(0).toUpperCase()}${stripped.slice(1)}`;
}

/**
 * Infers which Audition dance slot a user-uploaded or manifest .fbx/.vrma filename belongs to.
 */
export function inferAuditionDanceSlotFromFilename(
  filename: string
): AuditionDanceState | null {
  const stem = filename
    .trim()
    .toLowerCase()
    .replace(/\.(fbx|vrma)$/i, '');
  if (!stem) return null;
  if (/(miss|defeat|fail|sad|stumble|no_loop)/.test(stem)) return 'miss';
  if (/(fever|fire|party|samba|uprock|breakdance|85_03|cheer)/.test(stem)) return 'fever';
  if (/(perfect|finish|freeze|flair|spin|star|win|60_15)/.test(stem)) return 'perfect';
  if (/(great|house|jazz|pop|lock|salsa|kpop|61_12)/.test(stem)) return 'great';
  if (/(idle|stand|wait|bounce)/.test(stem)) return 'idle';
  if (/(groove|hiphop|hip_hop|hip-hop|dance|wave|disco|charleston)/.test(stem)) return 'groove';
  return null;
}

/**
 * Computes hips position scale between VRM local rest hips height (meters) and source animation hips height (e.g. cm in Mixamo FBX).
 */
export function computeMixamoHipsScale(
  vrmHipsHeight: number,
  motionHipsHeight: number
): number {
  if (
    !Number.isFinite(vrmHipsHeight) ||
    !Number.isFinite(motionHipsHeight) ||
    vrmHipsHeight <= 0.001 ||
    motionHipsHeight <= 0.001
  ) {
    return 1;
  }
  const rawRatio = vrmHipsHeight / motionHipsHeight;
  return Math.min(5, Math.max(0.001, rawRatio));
}

/**
 * Re-centers root motion horizontally onto the stage spotlight and clamps runaway X/Z drift
 * while preserving natural vertical bounce and preventing extreme floor sinking.
 */
export function stabilizeDanceClipRootMotion(
  clip: THREE.AnimationClip,
  hipsNodeName: string,
  options?: { maxHorizontalRadius?: number; minHipsY?: number }
): THREE.AnimationClip {
  if (!hipsNodeName) return clip;
  const maxR = options?.maxHorizontalRadius ?? 0.32;
  const minY = options?.minHipsY ?? 0.35;
  const targetTrackName = `${hipsNodeName}.position`;

  const posTrack = clip.tracks.find(
    (track) =>
      track instanceof THREE.VectorKeyframeTrack &&
      track.name === targetTrackName
  ) as THREE.VectorKeyframeTrack | undefined;

  if (!posTrack || posTrack.values.length < 3) {
    return clip;
  }

  const originX = posTrack.values[0];
  const originZ = posTrack.values[2];

  for (let i = 0; i < posTrack.values.length; i += 3) {
    let dx = posTrack.values[i] - originX;
    let dz = posTrack.values[i + 2] - originZ;
    const dist = Math.hypot(dx, dz);
    if (dist > maxR && dist > 1e-6) {
      const k = maxR / dist;
      dx *= k;
      dz *= k;
    }
    posTrack.values[i] = dx;
    posTrack.values[i + 1] = Math.max(minY, posTrack.values[i + 1]);
    posTrack.values[i + 2] = dz;
  }

  return clip;
}

/**
 * Eliminates loop seam snaps and quaternion hemisphere flips (360° detours) on MoCap dance clips
 * by ensuring consecutive dot(q[i-1], q[i]) >= 0 and appending a smooth C1 cosine bridge
 * from the clip's end pose back to its start pose.
 */
export function makeDanceClipLoopSeamless(
  clip: THREE.AnimationClip
): THREE.AnimationClip {
  const origDuration = clip.duration;
  if (!Number.isFinite(origDuration) || origDuration < 0.6) {
    return clip;
  }

  const bridgeSteps = 6;
  const bridgeSec = Math.min(0.42, origDuration * 0.14);
  const qPrev = new THREE.Quaternion();
  const qCurr = new THREE.Quaternion();
  const qStart = new THREE.Quaternion();
  const qEnd = new THREE.Quaternion();
  const qInterp = new THREE.Quaternion();

  for (const track of clip.tracks) {
    const times = track.times;
    const values = track.values;
    const count = times.length;
    if (count < 2) continue;

    if (track instanceof THREE.QuaternionKeyframeTrack) {
      // Pass 1: enforce shortest-arc quaternion hemisphere continuity
      for (let i = 1; i < count; i++) {
        const pOff = (i - 1) * 4;
        const cOff = i * 4;
        const dot =
          values[pOff] * values[cOff] +
          values[pOff + 1] * values[cOff + 1] +
          values[pOff + 2] * values[cOff + 2] +
          values[pOff + 3] * values[cOff + 3];
        if (dot < 0) {
          values[cOff] = -values[cOff];
          values[cOff + 1] = -values[cOff + 1];
          values[cOff + 2] = -values[cOff + 2];
          values[cOff + 3] = -values[cOff + 3];
        }
      }

      // Pass 2: C1 cosine bridge from end -> start
      const eOff = (count - 1) * 4;
      qStart.fromArray(values, 0);
      qEnd.fromArray(values, eOff);
      // Ensure shortest path to start pose
      if (qEnd.dot(qStart) < 0) {
        qStart.set(-qStart.x, -qStart.y, -qStart.z, -qStart.w);
      }

      const newTimes = new Float32Array(count + bridgeSteps);
      newTimes.set(times, 0);
      const newValues = new Float32Array(values.length + bridgeSteps * 4);
      newValues.set(values, 0);

      qPrev.copy(qEnd);
      for (let k = 1; k <= bridgeSteps; k++) {
        const u = 0.5 - 0.5 * Math.cos(Math.PI * (k / bridgeSteps));
        qInterp.copy(qEnd).slerp(qStart, u);
        if (qPrev.dot(qInterp) < 0) {
          qInterp.set(-qInterp.x, -qInterp.y, -qInterp.z, -qInterp.w);
        }
        qCurr.copy(qInterp);
        newTimes[count - 1 + k] = origDuration + (bridgeSec * k) / bridgeSteps;
        qCurr.toArray(newValues, (count - 1 + k) * 4);
        qPrev.copy(qCurr);
      }
      track.times = newTimes;
      track.values = newValues;
    } else if (
      track instanceof THREE.VectorKeyframeTrack ||
      track instanceof THREE.NumberKeyframeTrack
    ) {
      const stride = track.getValueSize();
      if (stride <= 0 || values.length < stride * count) continue;

      const newTimes = new Float32Array(count + bridgeSteps);
      newTimes.set(times, 0);
      const newValues = new Float32Array(values.length + bridgeSteps * stride);
      newValues.set(values, 0);

      const eOff = (count - 1) * stride;
      for (let k = 1; k <= bridgeSteps; k++) {
        const u = 0.5 - 0.5 * Math.cos(Math.PI * (k / bridgeSteps));
        newTimes[count - 1 + k] = origDuration + (bridgeSec * k) / bridgeSteps;
        const dstOff = (count - 1 + k) * stride;
        for (let s = 0; s < stride; s++) {
          const startVal = values[s];
          const endVal = values[eOff + s];
          newValues[dstOff + s] = endVal + (startVal - endVal) * u;
        }
      }
      track.times = newTimes;
      track.values = newValues;
    }
  }

  clip.resetDuration();
  return clip;
}

function findMixamoBoneNode(asset: THREE.Group, targetCanonical: string): THREE.Object3D | null {
  const exact = asset.getObjectByName(targetCanonical);
  if (exact) return exact;
  let found: THREE.Object3D | null = null;
  asset.traverse((obj) => {
    if (!found && normalizeMixamoBoneName(obj.name) === targetCanonical) {
      found = obj;
    }
  });
  return found;
}

/**
 * Retargets a Mixamo FBX AnimationClip onto a VRM Humanoid rig following Pixiv's @pixiv/three-vrm math.
 */
export function retargetMixamoClipToVrm(
  asset: THREE.Group,
  vrm: VRM,
  clipName: string
): THREE.AnimationClip | null {
  const sourceClip =
    THREE.AnimationClip.findByName(asset.animations, 'mixamo.com') ??
    asset.animations[0];
  if (!sourceClip || !vrm.humanoid) return null;

  asset.updateMatrixWorld(true);
  vrm.scene.updateMatrixWorld(true);

  const motionHipsNode = findMixamoBoneNode(asset, 'mixamorigHips');
  const motionHipsHeight = motionHipsNode ? Math.abs(motionHipsNode.position.y) : 1;
  const vrmHipsNode = vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.Hips);
  const restHipsY = vrm.humanoid.normalizedRestPose?.hips?.position?.[1];
  const localHipsY =
    typeof restHipsY === 'number' && restHipsY > 0.1
      ? restHipsY
      : vrmHipsNode && Math.abs(vrmHipsNode.position.y) > 0.1
        ? Math.abs(vrmHipsNode.position.y)
        : 0.92;
  const hipsPositionScale = computeMixamoHipsScale(localHipsY, motionHipsHeight);

  const isVrm0 = vrm.meta?.metaVersion === '0';
  const restRotationInverse = new THREE.Quaternion();
  const parentRestWorldRotation = new THREE.Quaternion();
  const qTemp = new THREE.Quaternion();

  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of sourceClip.tracks) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const rawBoneName = track.name.slice(0, dotIdx);
    const propertyName = track.name.slice(dotIdx + 1);
    const canonicalMixamoBone = normalizeMixamoBoneName(rawBoneName);
    const vrmBoneName = MIXAMO_VRM_RIG_MAP[canonicalMixamoBone];
    if (!vrmBoneName) continue;

    const vrmNode = vrm.humanoid.getNormalizedBoneNode(vrmBoneName);
    const mixamoRigNode = findMixamoBoneNode(asset, canonicalMixamoBone);
    if (!vrmNode || !vrmNode.name || !mixamoRigNode) continue;

    if (track instanceof THREE.QuaternionKeyframeTrack && propertyName === 'quaternion') {
      mixamoRigNode.getWorldQuaternion(restRotationInverse).invert();
      if (mixamoRigNode.parent) {
        mixamoRigNode.parent.getWorldQuaternion(parentRestWorldRotation);
      } else {
        parentRestWorldRotation.identity();
      }

      const values = Float32Array.from(track.values);
      for (let i = 0; i < values.length; i += 4) {
        qTemp.fromArray(values, i);
        qTemp
          .premultiply(parentRestWorldRotation)
          .multiply(restRotationInverse);
        qTemp.toArray(values, i);
      }

      const mappedValues = isVrm0
        ? Array.from(values, (v, idx) => (idx % 2 === 0 ? -v : v))
        : Array.from(values);

      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${vrmNode.name}.quaternion`,
          Array.from(track.times),
          mappedValues
        )
      );
    } else if (
      track instanceof THREE.VectorKeyframeTrack &&
      propertyName === 'position' &&
      vrmBoneName === VRMHumanBoneName.Hips
    ) {
      const scaled = Array.from(track.values, (v, idx) => {
        const flipped = isVrm0 && idx % 3 !== 1 ? -v : v;
        return flipped * hipsPositionScale;
      });
      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${vrmNode.name}.position`,
          Array.from(track.times),
          scaled
        )
      );
    }
  }

  if (tracks.length === 0) return null;
  const rawClip = new THREE.AnimationClip(clipName, sourceClip.duration, tracks);
  const hipsNodeName = vrmHipsNode?.name ?? '';
  return makeDanceClipLoopSeamless(stabilizeDanceClipRootMotion(rawClip, hipsNodeName));
}

function isGlbMagicHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 4) return false;
  const bytes = new Uint8Array(buffer, 0, 4);
  return bytes[0] === 0x67 && bytes[1] === 0x6c && bytes[2] === 0x54 && bytes[3] === 0x46;
}

function ensureLookAtQuaternionProxy(vrm: VRM): void {
  if (!vrm.lookAt) return;
  const existing = vrm.scene.children.find(
    (obj) => obj instanceof VRMLookAtQuaternionProxy
  );
  if (existing) {
    if (!existing.name) {
      existing.name = 'VRMLookAtQuaternionProxy';
    }
    return;
  }
  const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
  proxy.name = 'VRMLookAtQuaternionProxy';
  vrm.scene.add(proxy);
}

type ParsedClipSource =
  | { kind: 'vrma'; animation: VRMAnimation }
  | { kind: 'fbx'; asset: THREE.Group };

/**
 * Parsed (VRMA / FBX) animation sources are VRM-independent, so each URL is downloaded + parsed once
 * and then retargeted cheaply onto every dancer (player, rival, re-loads after outfit/quality changes).
 */
const clipSourceCache = new Map<string, Promise<ParsedClipSource | null>>();

async function parseClipSource(url: string): Promise<ParsedClipSource | null> {
  const buffer = await fetchAssetBuffer(url, { sizeHint: 120 * 1024 });
  if (buffer.byteLength < 64) return null;

  // Guard against HTML error pages served with 200 status
  const headText = new TextDecoder('utf-8', { fatal: false })
    .decode(buffer.slice(0, 64))
    .trimStart();
  if (headText.startsWith('<!') || headText.toLowerCase().startsWith('<html')) {
    return null;
  }

  if (isGlbMagicHeader(buffer)) {
    const gltfLoader = new GLTFLoader();
    gltfLoader.register((parser) => new VRMAnimationLoaderPlugin(parser));
    const gltf = await gltfLoader.parseAsync(buffer.slice(0), url);
    const vrmAnimations = gltf.userData?.vrmAnimations as VRMAnimation[] | undefined;
    const animation = vrmAnimations?.[0];
    return animation ? { kind: 'vrma', animation } : null;
  }

  const fbxLoader = new FBXLoader();
  const asset = fbxLoader.parse(buffer.slice(0), url);
  return { kind: 'fbx', asset };
}

export function loadAuditionClipSource(url: string): Promise<ParsedClipSource | null> {
  let pending = clipSourceCache.get(url);
  if (!pending) {
    pending = parseClipSource(url).catch(() => null);
    clipSourceCache.set(url, pending);
    void pending.then((result) => {
      if (!result && clipSourceCache.get(url) === pending) {
        clipSourceCache.delete(url);
      }
    });
  }
  return pending;
}

/** Downloads + parses a clip ahead of time (no VRM needed) so the first dance is instant. */
export async function warmAuditionClip(url: string): Promise<void> {
  await loadAuditionClipSource(url);
}

export function clearAuditionClipCache(): void {
  clipSourceCache.clear();
  manifestCache.clear();
}

/**
 * Strips dead standing/waiting lead-in and cool-down tail frames from MoCap dance clips
 * using total quaternion angular velocity so every dance starts immediately in motion
 * and never pauses waiting between transitions.
 */
export function trimDeadMotionFromDanceClip(
  clip: THREE.AnimationClip
): THREE.AnimationClip {
  const origDuration = clip.duration;
  if (!Number.isFinite(origDuration) || origDuration < 2.6) {
    return clip;
  }

  const quatTracks = clip.tracks.filter(
    (t): t is THREE.QuaternionKeyframeTrack => t instanceof THREE.QuaternionKeyframeTrack
  );
  if (quatTracks.length === 0) {
    return clip;
  }

  const binSec = 0.25;
  const binCount = Math.max(1, Math.ceil(origDuration / binSec));
  const energy = new Float64Array(binCount);

  for (const track of quatTracks) {
    const times = track.times;
    const values = track.values;
    for (let i = 1; i < times.length; i++) {
      const binIdx = Math.min(binCount - 1, Math.max(0, Math.floor(times[i] / binSec)));
      const pOff = (i - 1) * 4;
      const cOff = i * 4;
      const dot = Math.min(
        1,
        Math.abs(
          values[pOff] * values[cOff] +
            values[pOff + 1] * values[cOff + 1] +
            values[pOff + 2] * values[cOff + 2] +
            values[pOff + 3] * values[cOff + 3]
        )
      );
      energy[binIdx] += Math.acos(dot) * 2;
    }
  }

  let peak = 0;
  for (let i = 0; i < binCount; i++) {
    if (energy[i] > peak) peak = energy[i];
  }
  if (peak < 0.2) {
    return clip;
  }

  const threshold = Math.max(peak * 0.25, quatTracks.length >= 6 ? 3.5 : 0.1);
  let firstBin = 0;
  while (firstBin < binCount && energy[firstBin] < threshold) firstBin++;
  let lastBin = binCount - 1;
  while (lastBin > firstBin && energy[lastBin] < threshold) lastBin--;

  const trimStartSec = firstBin * binSec;
  const trimEndSec = Math.min(origDuration, (lastBin + 1) * binSec);
  const keptDuration = trimEndSec - trimStartSec;

  const hasMeaningfulHead = trimStartSec >= 0.4;
  const hasMeaningfulTail = origDuration - trimEndSec >= 0.5;
  if ((!hasMeaningfulHead && !hasMeaningfulTail) || keptDuration < 2.0) {
    return clip;
  }

  const actualStart = hasMeaningfulHead ? trimStartSec : 0;
  const actualEnd = hasMeaningfulTail ? trimEndSec : origDuration;

  const trimmedTracks: THREE.KeyframeTrack[] = [];
  for (const track of clip.tracks) {
    const times = track.times;
    const values = track.values;
    const stride = track.getValueSize();
    if (stride <= 0 || times.length < 2) {
      trimmedTracks.push(track);
      continue;
    }
    const newTimes: number[] = [];
    const newValues: number[] = [];
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t < actualStart - 1e-4 || t > actualEnd + 1e-4) continue;
      newTimes.push(Math.max(0, t - actualStart));
      const off = i * stride;
      for (let s = 0; s < stride; s++) {
        newValues.push(values[off + s]);
      }
    }
    if (newTimes.length < 2) continue;
    newTimes[0] = 0;
    if (track instanceof THREE.QuaternionKeyframeTrack) {
      trimmedTracks.push(new THREE.QuaternionKeyframeTrack(track.name, newTimes, newValues));
    } else if (track instanceof THREE.VectorKeyframeTrack) {
      trimmedTracks.push(new THREE.VectorKeyframeTrack(track.name, newTimes, newValues));
    } else if (track instanceof THREE.NumberKeyframeTrack) {
      trimmedTracks.push(new THREE.NumberKeyframeTrack(track.name, newTimes, newValues));
    } else {
      trimmedTracks.push(track);
    }
  }

  if (trimmedTracks.length === 0) return clip;
  const out = new THREE.AnimationClip(clip.name, actualEnd - actualStart, trimmedTracks);
  out.resetDuration();
  return out;
}

/**
 * Loads an official .vrma VRM Animation (glTF binary) OR a Mixamo .fbx clip (cached + parsed once),
 * retargets it onto the target VRM humanoid rig, trims dead standing lead-in/tail frames for dance
 * slots, and stabilizes horizontal root drift.
 */
export async function loadAuditionDanceClipForVrm(
  url: string,
  vrm: VRM,
  clipName: string,
  options?: { trimDeadEnds?: boolean }
): Promise<THREE.AnimationClip | null> {
  try {
    const source = await loadAuditionClipSource(url);
    if (!source) return null;

    const shouldTrim = options?.trimDeadEnds !== false;

    if (source.kind === 'vrma') {
      ensureLookAtQuaternionProxy(vrm);
      const vrmaClip = createVRMAnimationClip(source.animation, vrm);
      vrmaClip.name = clipName;
      const hipsNodeName =
        vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Hips)?.name ?? '';
      const stabilized = stabilizeDanceClipRootMotion(vrmaClip, hipsNodeName);
      const ready = shouldTrim ? trimDeadMotionFromDanceClip(stabilized) : stabilized;
      return makeDanceClipLoopSeamless(ready);
    }

    const retargeted = retargetMixamoClipToVrm(source.asset, vrm, clipName);
    if (!retargeted) return null;
    return shouldTrim ? trimDeadMotionFromDanceClip(retargeted) : retargeted;
  } catch {
    return null;
  }
}

/**
 * Backwards-compatible alias for loadAuditionDanceClipForVrm.
 */
export async function loadMixamoClipForVrm(
  url: string,
  vrm: VRM,
  clipName: string
): Promise<THREE.AnimationClip | null> {
  return loadAuditionDanceClipForVrm(url, vrm, clipName);
}

const VALID_DANCE_SLOTS: ReadonlySet<AuditionDanceState> = new Set([
  'idle',
  'groove',
  'great',
  'perfect',
  'fever',
  'miss',
]);

export interface AuditionAnimationManifestPack {
  clips: Partial<Record<AuditionDanceState, string>>;
  variants: Partial<Record<AuditionDanceState, string[]>>;
}

const MANIFEST_TTL_MS = 5 * 60 * 1000;
const manifestCache = new Map<
  string,
  { ts: number; promise: Promise<AuditionAnimationManifestPack> }
>();

function normalizeManifestClipUrl(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith('/') || trimmed.startsWith('blob:') || trimmed.startsWith('http')
    ? trimmed
    : `/models/audition/animations/${trimmed.replace(/^\.\//, '')}`;
}

/**
 * Reads `/models/audition/animations/manifest.json` cleanly, returning both
 * primary `clips` and optional multi-clip `variants` per dance slot.
 * Memoized for 5 minutes so lobby -> game -> rematch never re-fetches it.
 */
export function fetchAuditionAnimationManifestPack(
  manifestUrl = '/models/audition/animations/manifest.json'
): Promise<AuditionAnimationManifestPack> {
  const cached = manifestCache.get(manifestUrl);
  if (cached && Date.now() - cached.ts < MANIFEST_TTL_MS) {
    return cached.promise;
  }
  const promise = readAuditionAnimationManifestPack(manifestUrl);
  manifestCache.set(manifestUrl, { ts: Date.now(), promise });
  void promise.then((result) => {
    if (
      Object.keys(result.clips).length === 0 &&
      Object.keys(result.variants).length === 0 &&
      manifestCache.get(manifestUrl)?.promise === promise
    ) {
      manifestCache.delete(manifestUrl);
    }
  });
  return promise;
}

/**
 * Backwards-compatible helper returning only primary `clips` from `manifest.json`.
 */
export function fetchAuditionAnimationManifest(
  manifestUrl = '/models/audition/animations/manifest.json'
): Promise<Partial<Record<AuditionDanceState, string>>> {
  return fetchAuditionAnimationManifestPack(manifestUrl).then((pack) => pack.clips);
}

async function readAuditionAnimationManifestPack(
  manifestUrl: string
): Promise<AuditionAnimationManifestPack> {
  try {
    const res = await fetch(manifestUrl, { cache: 'no-cache' });
    if (!res.ok) return { clips: {}, variants: {} };
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/html')) return { clips: {}, variants: {} };
    const parsed = (await res.json()) as {
      clips?: Record<string, unknown>;
      variants?: Record<string, unknown>;
    } | null;

    const clips: Partial<Record<AuditionDanceState, string>> = {};
    if (parsed?.clips && typeof parsed.clips === 'object') {
      for (const [key, val] of Object.entries(parsed.clips)) {
        if (!VALID_DANCE_SLOTS.has(key as AuditionDanceState)) continue;
        if (typeof val !== 'string' || !val.trim()) continue;
        clips[key as AuditionDanceState] = normalizeManifestClipUrl(val);
      }
    }

    const variants: Partial<Record<AuditionDanceState, string[]>> = {};
    if (parsed?.variants && typeof parsed.variants === 'object') {
      for (const [key, val] of Object.entries(parsed.variants)) {
        if (!VALID_DANCE_SLOTS.has(key as AuditionDanceState)) continue;
        if (!Array.isArray(val)) continue;
        const normalized = val
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map(normalizeManifestClipUrl);
        if (normalized.length > 0) {
          variants[key as AuditionDanceState] = Array.from(new Set(normalized));
        }
      }
    }

    return { clips, variants };
  } catch {
    return { clips: {}, variants: {} };
  }
}
