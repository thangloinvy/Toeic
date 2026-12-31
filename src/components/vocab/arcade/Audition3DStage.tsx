import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  VRM,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from '@pixiv/three-vrm';
import {
  AUDITION_SPEED_PROFILES,
  type AuditionDanceState,
  type AuditionGrade,
  type AuditionGraphicsQuality,
  type AuditionPaceMode,
} from '../../../utils/vocabAuditionEngine';
import {
  applyVrmAuditionDance,
  applyVrmAuditionExpressions,
  applyVrmCameraLookAt,
  type AuditionAvatarOutfitTint,
} from '../../../utils/vrmDanceChoreography';
import {
  fetchAuditionAnimationManifestPack,
  loadAuditionDanceClipForVrm,
} from '../../../utils/mixamoVrmRetarget';
import {
  AUDITION_DEFAULT_VRM_SIZE_HINT,
  fetchAssetBuffer,
} from '../../../utils/auditionAssetCache';
import {
  createAuditionHandTrailRig,
  type AuditionHandTrailRig,
} from '../../../utils/auditionHandTrailVfx';
import {
  computeShopShowcaseCameraPlan,
  computeStageFormationPlan,
  resolveChoreographyMovePlan,
  resolveSongArcPhase,
  stepEnergyTierSmoothly,
  type AuditionDancerPoseTarget,
} from '../../../utils/auditionChoreographyDirector';
import type {
  AuditionShopCameraFocus,
  AuditionShopItem,
} from '../../../utils/auditionShopCatalog';
import {
  AUDITION_DANCER_IDENTITY,
  AUDITION_THEME,
  computeStageLightingProfile,
  resolveAuditionMotionProfile,
  type AuditionInputFocusState,
} from '../../../utils/auditionThemeTokens';

interface Audition3DStageProps {
  quality: AuditionGraphicsQuality;
  accentHex: string;
  secondaryHex: string;
  playerName: string;
  playerAvatarUrl: string;
  playerOutfitTint?: AuditionAvatarOutfitTint | null;
  playerAccessories?: readonly AuditionShopItem[];
  rivalName?: string | null;
  rivalAvatarUrl?: string | null;
  rivalOutfitTint?: AuditionAvatarOutfitTint | null;
  playerDanceState: AuditionDanceState;
  rivalDanceState?: AuditionDanceState;
  isFever: boolean;
  combo: number;
  bpm?: number;
  paceMode?: AuditionPaceMode;
  songProgress?: number;
  turnNumber?: number;
  isIntro?: boolean;
  introProgress?: number;
  isOutro?: boolean;
  isFinishMove?: boolean;
  playerScore?: number;
  rivalScore?: number;
  isPlayingHud?: boolean;
  inputFocusState?: AuditionInputFocusState;
  getBeatFloat: () => number;
  getBeatPulse: () => number;
  hitBurstNonce: number;
  lastGrade: AuditionGrade | null;
  isFullscreen?: boolean;
  reducedMotion?: boolean;
  /** When true, keeps the 3D character dancing even if reduced motion calms background VFX. */
  allowDanceOverride?: boolean;
  customDanceClips?: Partial<Record<AuditionDanceState, string>>;
  onMixamoStatusChange?: (loadedSlots: AuditionDanceState[]) => void;
  /** Interactive 3D Dressing Room mode: centers player on turntable, enables drag-rotate/wheel-zoom & slot close-up. */
  shopShowcaseMode?: boolean;
  shopCameraFocus?: AuditionShopCameraFocus;
  shopOrbitYaw?: number;
  shopZoomFactor?: number;
  onShopOrbitDelta?: (delta: { yawDelta?: number; zoomDelta?: number }) => void;
  /** Emits a real 3D portrait snapshot when a custom avatar renders on the turntable. */
  onAvatarPreviewSnapshot?: (modelUrl: string, dataUrl: string) => void;
  /** When false the WebGL loop idles (stage kept alive but hidden, e.g. on the summary screen). */
  active?: boolean;
}

const MIN_CLIP_HOLD_SEC = 6.0;
const SHORT_CLIP_SEC = 3.0;
const PHRASE_END_WINDOW_SEC = 1.25;

interface LoadedDancerActor {
  /** Identity of the inputs this actor was built from (url + outfit tint + quality + clips). */
  key: string;
  vrm: VRM | null;
  root: THREE.Object3D;
  /** Baseline Y rotation captured right after VRMUtils.rotateVRM0 (Math.PI for VRM 0.0, 0 for VRM 1.0/GLB). */
  baseRotationY: number;
  /** Scene-attached target object fed into vrm.lookAt so dancers smoothly switch camera vs partner eye contact. */
  lookAtTarget: THREE.Object3D;
  initialHipsY: number;
  mixer: THREE.AnimationMixer | null;
  vrmMixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AuditionDanceState, THREE.AnimationAction>>;
  actionVariants: Partial<Record<AuditionDanceState, THREE.AnimationAction[]>>;
  variantCounts: Partial<Record<AuditionDanceState, number>>;
  allActions: THREE.AnimationAction[];
  variantCursors: Partial<Record<AuditionDanceState, number>>;
  activeAction: THREE.AnimationAction | null;
  activeActionState: AuditionDanceState | null;
  activeVariantKey: string | null;
  activeUnisonMode: boolean;
  lastTransitionAtSec: number;
  hasAppliedPose: boolean;
  attachedAccessoryGroups: Map<string, { group: THREE.Group; baseY: number; slot: string }>;
  haloMesh: THREE.Mesh;
  contactShadowMesh: THREE.Mesh;
  handTrails: AuditionHandTrailRig | null;
}

function createSoftSparkleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.65, 'rgba(224,231,255,0.28)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  // Crisp 4-point idol star glint at center
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(32, 32, 22, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(32, 32, 2.2, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.34)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  return new THREE.CanvasTexture(canvas);
}

function createFloorHaloAndShadow(
  trimColor: string,
  shadowTexture: THREE.CanvasTexture | null
): {
  haloMesh: THREE.Mesh;
  contactShadowMesh: THREE.Mesh;
} {
  const haloMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.44, 0.54, 48),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    })
  );
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.018;

  const innerDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 36),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
  );
  innerDisc.position.z = -0.001;
  haloMesh.add(innerDisc);

  const contactShadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.46, 28),
    new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  contactShadowMesh.rotation.x = -Math.PI / 2;
  contactShadowMesh.position.y = 0.012;

  return { haloMesh, contactShadowMesh };
}

function applyBasicOutfitTint(
  root: THREE.Object3D,
  tint?: AuditionAvatarOutfitTint | null
): void {
  if (!tint || (!tint.clothHex && !tint.hairHex)) return;
  const clothColor = tint.clothHex ? new THREE.Color(tint.clothHex) : null;
  const hairColor = tint.hairHex ? new THREE.Color(tint.hairHex) : null;
  const visited = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const rawMat = (obj as THREE.Mesh).material;
    const mats = Array.isArray(rawMat) ? rawMat : [rawMat];
    for (const mat of mats) {
      if (!mat || visited.has(mat)) continue;
      visited.add(mat);
      const name = mat.name || '';
      let targetTint: THREE.Color | null = null;
      if (/_CLOTH/i.test(name) && clothColor) {
        targetTint = clothColor;
      } else if (/_HAIR/i.test(name) && hairColor) {
        targetTint = hairColor;
      }
      if (!targetTint) continue;
      const colorMat = mat as THREE.Material & {
        color?: THREE.Color;
        shadeColorFactor?: THREE.Color;
        needsUpdate: boolean;
      };
      if (colorMat.color instanceof THREE.Color) {
        colorMat.color.multiply(targetTint);
      }
      if (colorMat.shadeColorFactor instanceof THREE.Color) {
        colorMat.shadeColorFactor.multiply(targetTint);
      }
      colorMat.needsUpdate = true;
    }
  });
}

function createVrmLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  return loader;
}

function disposeObjectSubtree(root: THREE.Object3D): void {
  root.parent?.remove(root);
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  });
}

function disposeAccessoryGroups(
  map: Map<string, { group: THREE.Group; baseY: number; slot: string }>
): void {
  map.forEach(({ group }) => disposeObjectSubtree(group));
  map.clear();
}

const accessorySceneCache = new Map<string, Promise<THREE.Group | null>>();

function loadShopAccessoryTemplate(url: string): Promise<THREE.Group | null> {
  let pending = accessorySceneCache.get(url);
  if (!pending) {
    pending = (async () => {
      const buffer = await fetchAssetBuffer(url, { sizeHint: 40 * 1024 });
      if (buffer.byteLength < 64) return null;
      const loader = new GLTFLoader();
      const gltf = await loader.parseAsync(buffer.slice(0), '');
      return gltf.scene;
    })().catch(() => null);
    accessorySceneCache.set(url, pending);
    void pending.then((res) => {
      if (!res && accessorySceneCache.get(url) === pending) {
        accessorySceneCache.delete(url);
      }
    });
  }
  return pending;
}

function resolveShopBoneNode(
  vrm: VRM,
  boneKey: 'head' | 'upperChest' | 'rightHand'
): THREE.Object3D | null {
  const boneMap = {
    head: VRMHumanBoneName.Head,
    upperChest: VRMHumanBoneName.UpperChest,
    rightHand: VRMHumanBoneName.RightHand,
  } as const;
  return (
    vrm.humanoid?.getNormalizedBoneNode(boneMap[boneKey]) ??
    (boneKey === 'upperChest'
      ? vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Chest)
      : null) ??
    null
  );
}

function disposeLoadedActor(
  scene: THREE.Scene | null,
  actor: LoadedDancerActor | null
): void {
  if (!actor) return;
  actor.mixer?.stopAllAction();
  actor.vrmMixer?.stopAllAction();
  actor.mixer?.uncacheRoot(actor.root);
  actor.vrmMixer?.uncacheRoot(actor.root);
  const uncachedClips = new Set<THREE.AnimationClip>();
  for (const action of Object.values(actor.actions)) {
    if (action) uncachedClips.add(action.getClip());
  }
  for (const list of Object.values(actor.actionVariants)) {
    if (!list) continue;
    for (const action of list) uncachedClips.add(action.getClip());
  }
  uncachedClips.forEach((clip) => actor.vrmMixer?.uncacheClip(clip));
  disposeAccessoryGroups(actor.attachedAccessoryGroups);
  actor.handTrails?.dispose(scene);
  if (scene) {
    scene.remove(actor.root);
    scene.remove(actor.haloMesh);
    scene.remove(actor.contactShadowMesh);
    scene.remove(actor.lookAtTarget);
  }
  actor.haloMesh.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  });
  actor.contactShadowMesh.geometry.dispose();
  (actor.contactShadowMesh.material as THREE.Material).dispose();
  if (actor.vrm) {
    VRMUtils.deepDispose(actor.vrm.scene);
  } else {
    actor.root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  }
}

const PLAYER_SPOT_SOLO = { x: 0, z: 0.15 } as const;
const PLAYER_SPOT_DUEL = { x: -0.68, z: 0.18 } as const;
const RIVAL_SPOT = { x: 0.68, z: -0.14 } as const;

function placeActor(actor: LoadedDancerActor, x: number, z: number): void {
  actor.root.position.x = x;
  actor.root.position.z = z;
  actor.haloMesh.position.x = x;
  actor.haloMesh.position.z = z;
  actor.contactShadowMesh.position.x = x;
  actor.contactShadowMesh.position.z = z;
}

function attachActorToScene(scene: THREE.Scene, actor: LoadedDancerActor): void {
  if (actor.root.parent !== scene) scene.add(actor.root);
  if (actor.haloMesh.parent !== scene) scene.add(actor.haloMesh);
  if (actor.contactShadowMesh.parent !== scene) scene.add(actor.contactShadowMesh);
  if (actor.lookAtTarget.parent !== scene) scene.add(actor.lookAtTarget);
  if (actor.handTrails && actor.handTrails.group.parent !== scene) {
    scene.add(actor.handTrails.group);
  }
}

const yieldToMain = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

function filterUnoverriddenVariants(
  variants: Partial<Record<AuditionDanceState, string[]>>,
  customClips?: Partial<Record<AuditionDanceState, string>>
): Partial<Record<AuditionDanceState, string[]>> {
  const out: Partial<Record<AuditionDanceState, string[]>> = {};
  for (const [slot, urls] of Object.entries(variants)) {
    if (customClips?.[slot as AuditionDanceState]) continue;
    if (Array.isArray(urls) && urls.length > 0) {
      out[slot as AuditionDanceState] = urls;
    }
  }
  return out;
}

async function attachMixamoClipsToVrm(
  vrm: VRM,
  clipUrls: Partial<Record<AuditionDanceState, string>>,
  variantUrls?: Partial<Record<AuditionDanceState, string[]>>
): Promise<{
  vrmMixer: THREE.AnimationMixer | null;
  actions: Partial<Record<AuditionDanceState, THREE.AnimationAction>>;
  actionVariants: Partial<Record<AuditionDanceState, THREE.AnimationAction[]>>;
}> {
  const entries = Object.entries(clipUrls).filter(
    (entry): entry is [AuditionDanceState, string] =>
      typeof entry[1] === 'string' && entry[1].trim().length > 0
  );
  const variantEntries: Array<{ slot: AuditionDanceState; url: string; idx: number }> = [];
  if (variantUrls) {
    for (const [slot, urls] of Object.entries(variantUrls)) {
      if (!Array.isArray(urls)) continue;
      urls.forEach((url, idx) => {
        if (typeof url === 'string' && url.trim().length > 0) {
          variantEntries.push({ slot: slot as AuditionDanceState, url, idx });
        }
      });
    }
  }
  if (entries.length === 0 && variantEntries.length === 0) {
    return { vrmMixer: null, actions: {}, actionVariants: {} };
  }

  const [primaryResults, variantResults] = await Promise.all([
    Promise.all(
      entries.map(async ([slot, url]) => {
        const clip = await loadAuditionDanceClipForVrm(url, vrm, `audition_${slot}`, {
          trimDeadEnds: slot !== 'idle' && slot !== 'miss',
        });
        return { slot, clip };
      })
    ),
    Promise.all(
      variantEntries.map(async ({ slot, url, idx }) => {
        const clip = await loadAuditionDanceClipForVrm(url, vrm, `audition_${slot}_v${idx + 1}`, {
          trimDeadEnds: slot !== 'idle' && slot !== 'miss',
        });
        return { slot, clip };
      })
    ),
  ]);

  const validPrimary = primaryResults.filter(
    (item): item is { slot: AuditionDanceState; clip: THREE.AnimationClip } =>
      Boolean(item.clip)
  );
  const validVariants = variantResults.filter(
    (item): item is { slot: AuditionDanceState; clip: THREE.AnimationClip } =>
      Boolean(item.clip)
  );
  if (validPrimary.length === 0 && validVariants.length === 0) {
    return { vrmMixer: null, actions: {}, actionVariants: {} };
  }

  const vrmMixer = new THREE.AnimationMixer(vrm.scene);
  const actions: Partial<Record<AuditionDanceState, THREE.AnimationAction>> = {};
  const actionVariants: Partial<Record<AuditionDanceState, THREE.AnimationAction[]>> = {};

  for (const { slot, clip } of validPrimary) {
    const action = vrmMixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    actions[slot] = action;
    actionVariants[slot] = [action];
  }
  for (const { slot, clip } of validVariants) {
    const action = vrmMixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    if (!actions[slot]) {
      actions[slot] = action;
    }
    const list = actionVariants[slot] ?? [];
    list.push(action);
    actionVariants[slot] = list;
  }
  return { vrmMixer, actions, actionVariants };
}

async function loadDancerActorIntoScene(params: {
  url: string;
  actorKey: string;
  xPos: number;
  zPos: number;
  trimColor: string;
  castShadow: boolean;
  shadowTexture: THREE.CanvasTexture | null;
  clipUrls: Partial<Record<AuditionDanceState, string>>;
  variantUrls?: Partial<Record<AuditionDanceState, string[]>>;
  initialVariantCursorOffset?: number;
  outfitTint?: AuditionAvatarOutfitTint | null;
  enableHandTrails: boolean;
  quality: AuditionGraphicsQuality;
  sparkleTexture: THREE.CanvasTexture | null;
  /** 0..1 overall progress for THIS dancer (download ~70%, parse ~15%, clips/rig ~15%). */
  onProgress?: (fraction: number) => void;
}): Promise<LoadedDancerActor> {
  const {
    url,
    actorKey,
    xPos,
    zPos,
    trimColor,
    castShadow,
    shadowTexture,
    clipUrls,
    variantUrls,
    initialVariantCursorOffset = 0,
    outfitTint,
    enableHandTrails,
    quality,
    sparkleTexture,
    onProgress,
  } = params;
  const loader = createVrmLoader();

  // Bytes come from the shared cache (one network request per file, progress streamed)
  const buffer = await fetchAssetBuffer(url, {
    sizeHint: AUDITION_DEFAULT_VRM_SIZE_HINT,
    onProgress: (p) => onProgress?.(p.fraction * 0.7),
  });
  onProgress?.(0.72);
  await yieldToMain();
  const gltf = await loader.parseAsync(buffer.slice(0), '');
  onProgress?.(0.86);
  await yieldToMain();
  const vrm = (gltf.userData?.vrm as VRM | undefined) ?? null;

  const { haloMesh, contactShadowMesh } =
    createFloorHaloAndShadow(trimColor, shadowTexture);
  haloMesh.position.x = xPos;
  haloMesh.position.z = zPos;
  contactShadowMesh.position.x = xPos;
  contactShadowMesh.position.z = zPos;

  const lookAtTarget = new THREE.Object3D();
  lookAtTarget.position.set(0, 1.24, 3.25);

  if (vrm) {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    const baseRotationY = vrm.scene.rotation.y;

    vrm.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.frustumCulled = false;
        (obj as THREE.Mesh).castShadow = castShadow;
      }
    });
    applyBasicOutfitTint(vrm.scene, outfitTint);

    const box = new THREE.Box3().setFromObject(vrm.scene);
    const rawHeight = Math.max(0.2, box.max.y - box.min.y);
    const scale = 1.65 / rawHeight;
    vrm.scene.scale.setScalar(scale);

    vrm.scene.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(vrm.scene);
    vrm.scene.position.set(xPos, -scaledBox.min.y, zPos);

    const hipsNode = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Hips);
    const initialHipsY = hipsNode ? hipsNode.position.y : 0.92;

    const { vrmMixer, actions, actionVariants } = await attachMixamoClipsToVrm(
      vrm,
      clipUrls,
      variantUrls
    );
    const variantCursors: Partial<Record<AuditionDanceState, number>> = {};
    if (initialVariantCursorOffset !== 0) {
      for (const slot of Object.keys(actionVariants) as AuditionDanceState[]) {
        variantCursors[slot] = initialVariantCursorOffset - 1;
      }
    }
    onProgress?.(0.98);
    const handTrails = enableHandTrails
      ? createAuditionHandTrailRig({
          vrm,
          root: vrm.scene,
          quality,
          sparkleTexture,
          styleId: 'starlight_white',
        })
      : null;

    onProgress?.(1);
    const variantCounts = resolveVariantCounts(actionVariants);
    const allActionSet = new Set<THREE.AnimationAction>();
    Object.values(actions).forEach((a) => {
      if (a) allActionSet.add(a);
    });
    Object.values(actionVariants).forEach((list) => {
      list?.forEach((a) => allActionSet.add(a));
    });
    return {
      key: actorKey,
      vrm,
      root: vrm.scene,
      baseRotationY,
      lookAtTarget,
      initialHipsY,
      mixer: null,
      vrmMixer,
      actions,
      actionVariants,
      variantCounts,
      allActions: Array.from(allActionSet),
      variantCursors,
      activeAction: null,
      activeActionState: null,
      activeVariantKey: null,
      activeUnisonMode: false,
      lastTransitionAtSec: -10,
      hasAppliedPose: false,
      attachedAccessoryGroups: new Map(),
      haloMesh,
      contactShadowMesh,
      handTrails,
    };
  }

  // Fallback for standard Mixamo/Blender .glb models
  const model = gltf.scene;
  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.frustumCulled = false;
      (obj as THREE.Mesh).castShadow = castShadow;
    }
  });
  applyBasicOutfitTint(model, outfitTint);
  const box = new THREE.Box3().setFromObject(model);
  const rawHeight = Math.max(0.2, box.max.y - box.min.y);
  model.scale.setScalar(1.65 / rawHeight);
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.set(xPos, -scaledBox.min.y, zPos);

  let mixer: THREE.AnimationMixer | null = null;
  if (gltf.animations && gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(gltf.animations[0]).play();
  }

  const handTrails = enableHandTrails
    ? createAuditionHandTrailRig({
        vrm: null,
        root: model,
        quality,
        sparkleTexture,
        styleId: 'starlight_white',
      })
    : null;

  onProgress?.(1);
  return {
    key: actorKey,
    vrm: null,
    root: model,
    baseRotationY: model.rotation.y,
    lookAtTarget,
    initialHipsY: 0,
    mixer,
    vrmMixer: null,
    actions: {},
    actionVariants: {},
    variantCounts: {},
    allActions: [],
    variantCursors: {},
    activeAction: null,
    activeActionState: null,
    activeVariantKey: null,
    activeUnisonMode: false,
    lastTransitionAtSec: -10,
    hasAppliedPose: false,
    attachedAccessoryGroups: new Map(),
    haloMesh,
    contactShadowMesh,
    handTrails,
  };
}

function resolveVariantCounts(
  actionVariants: Partial<Record<AuditionDanceState, THREE.AnimationAction[]>>
): Partial<Record<AuditionDanceState, number>> {
  const counts: Partial<Record<AuditionDanceState, number>> = {};
  for (const [slot, list] of Object.entries(actionVariants)) {
    if (Array.isArray(list) && list.length > 0) {
      counts[slot as AuditionDanceState] = list.length;
    }
  }
  return counts;
}

function pickPreferredDanceCandidate(
  actor: LoadedDancerActor,
  slot: AuditionDanceState,
  variantIdx: number,
  avoidAction?: THREE.AnimationAction | null
): { slot: AuditionDanceState; action: THREE.AnimationAction; key: string } | null {
  const variantList = actor.actionVariants[slot];
  if (variantList && variantList.length > 0) {
    const prefersLong = slot !== 'miss' && slot !== 'idle';
    const pool = prefersLong
      ? variantList
          .map((action, idx) => ({ action, idx }))
          .filter(({ action }) => action.getClip().duration >= SHORT_CLIP_SEC)
      : variantList.map((action, idx) => ({ action, idx }));
    const usable =
      pool.length > 0 ? pool : variantList.map((action, idx) => ({ action, idx }));
    const withoutAvoid =
      avoidAction && usable.length > 1
        ? usable.filter((item) => item.action !== avoidAction)
        : usable;
    const finalPool = withoutAvoid.length > 0 ? withoutAvoid : usable;
    const chosen = finalPool[Math.abs(Math.floor(variantIdx)) % finalPool.length];
    return {
      slot,
      action: chosen.action,
      key: `${slot}:${chosen.idx}`,
    };
  }

  const fallback = actor.actions[slot];
  if (fallback) {
    return { slot, action: fallback, key: `${slot}:0` };
  }
  return null;
}

function resolveMixamoActionForState(
  actions: Partial<Record<AuditionDanceState, THREE.AnimationAction>>,
  desired: AuditionDanceState
): { slot: AuditionDanceState; action: THREE.AnimationAction } | null {
  if (actions[desired]) {
    return { slot: desired, action: actions[desired]! };
  }
  if (desired === 'miss') return null;
  if (desired === 'fever' && actions.perfect) {
    return { slot: 'perfect', action: actions.perfect };
  }
  if ((desired === 'perfect' || desired === 'great') && actions.groove) {
    return { slot: 'groove', action: actions.groove };
  }
  if (actions.groove) {
    return { slot: 'groove', action: actions.groove };
  }
  const firstEntry = Object.entries(actions).find(
    (pair): pair is [AuditionDanceState, THREE.AnimationAction] => Boolean(pair[1])
  );
  return firstEntry ? { slot: firstEntry[0], action: firstEntry[1] } : null;
}

const LiteNeonStage2D: React.FC<Audition3DStageProps> = ({
  accentHex,
  secondaryHex,
  playerName,
  rivalName,
  playerDanceState,
  rivalDanceState = 'groove',
  isFever,
  combo,
  inputFocusState = 'idle',
  isPlayingHud = false,
  isFullscreen = false,
}) => {
  const isTypingCalm = isPlayingHud && inputFocusState === 'typing';
  const playerColor = AUDITION_DANCER_IDENTITY.player.hex;
  const rivalColor = AUDITION_DANCER_IDENTITY.rival.hex;
  return (
    <div
      className={`pointer-events-none relative w-full h-full overflow-hidden bg-[#080B18] flex flex-col justify-between p-4 ${
        isFullscreen ? 'rounded-none border-0' : 'rounded-2xl border border-white/[0.08]'
      }`}
    >
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${
          isTypingCalm ? 'opacity-15' : 'opacity-28'
        }`}
        style={{
          background: `radial-gradient(circle at 38% 68%, ${AUDITION_THEME.primary}44, transparent 58%), radial-gradient(circle at 75% 28%, ${secondaryHex}28, transparent 48%)`,
        }}
      />
      <div className="relative z-10 flex items-end justify-center gap-1 h-16 mt-6">
        {Array.from({ length: 16 }).map((_, idx) => {
          const pct = (isTypingCalm ? 22 : 35) + ((idx * 19 + combo * 11) % (isTypingCalm ? 34 : 60));
          return (
            <div
              key={idx}
              className="w-2.5 rounded-t-md transition-all duration-150"
              style={{
                height: `${pct}%`,
                background: idx % 2 === 0 ? accentHex : secondaryHex,
                opacity: isTypingCalm ? 0.28 : isFever ? 0.85 : 0.52,
              }}
            />
          );
        })}
      </div>

      <div className="relative z-10 flex items-end justify-center gap-12 pb-3">
        <div className="flex flex-col items-center gap-1.5">
          <div
            className={`relative w-16 h-24 rounded-2xl border-2 flex items-center justify-center text-2xl font-black transition-transform duration-150 ${
              playerDanceState === 'miss'
                ? 'translate-y-2 rotate-6 opacity-60'
                : playerDanceState === 'perfect' || playerDanceState === 'fever'
                  ? '-translate-y-3 scale-110'
                  : '-translate-y-1'
            }`}
            style={{
              borderColor: playerColor,
              background: `${playerColor}1F`,
              color: '#fff',
              boxShadow: isTypingCalm
                ? `0 0 10px ${playerColor}28`
                : playerDanceState === 'miss'
                  ? `0 0 14px ${AUDITION_THEME.error}44`
                  : `0 0 22px ${playerColor}55`,
            }}
          >
            {playerDanceState !== 'miss' ? (
              <>
                <span
                  aria-hidden="true"
                  className="absolute -left-3 top-3 text-xs text-white/90"
                >
                  ✦
                </span>
                <span
                  aria-hidden="true"
                  className="absolute -right-3 top-4 text-xs text-white/90"
                >
                  ✦
                </span>
              </>
            ) : null}
            ♪
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#080B18]/80 border border-white/[0.08] text-[11px] font-bold text-white">
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: playerColor }} />
            {playerName}
          </span>
        </div>

        {rivalName ? (
          <div className="flex flex-col items-center gap-1.5">
            <div
              className={`w-16 h-24 rounded-2xl border-2 flex items-center justify-center text-2xl font-black transition-transform duration-150 ${
                rivalDanceState === 'miss'
                  ? 'translate-y-2 -rotate-6 opacity-60'
                  : rivalDanceState === 'perfect' || rivalDanceState === 'fever'
                    ? '-translate-y-3 scale-110'
                    : '-translate-y-1'
              }`}
              style={{
                borderColor: rivalColor,
                background: `${rivalColor}1F`,
                color: '#fff',
                boxShadow: isTypingCalm ? `0 0 10px ${rivalColor}28` : `0 0 22px ${rivalColor}55`,
              }}
            >
              ★
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#080B18]/80 border border-white/[0.08] text-[11px] font-bold text-white">
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: rivalColor }} />
              {rivalName}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const Audition3DStage: React.FC<Audition3DStageProps> = (props) => {
  const {
    quality,
    accentHex,
    secondaryHex,
    playerAvatarUrl,
    playerOutfitTint,
    playerAccessories = [],
    rivalName,
    rivalAvatarUrl,
    rivalOutfitTint,
    playerDanceState,
    rivalDanceState = 'groove',
    isFever,
    combo,
    bpm = 92,
    paceMode = 'normal',
    songProgress = 0,
    turnNumber = 1,
    isIntro = false,
    introProgress = 0,
    isOutro = false,
    isFinishMove = false,
    playerScore = 0,
    rivalScore = 0,
    isPlayingHud = false,
    inputFocusState = 'idle',
    lastGrade = null,
    getBeatFloat,
    getBeatPulse,
    hitBurstNonce,
    isFullscreen = false,
    reducedMotion = false,
    allowDanceOverride = false,
    customDanceClips,
    onMixamoStatusChange,
    shopShowcaseMode = false,
    shopCameraFocus = 'full',
    shopOrbitYaw = 0,
    shopZoomFactor = 1,
    onShopOrbitDelta,
    onAvatarPreviewSnapshot,
    active = true,
  } = props;

  const playerTintKey = `${playerOutfitTint?.clothHex ?? ''}|${playerOutfitTint?.hairHex ?? ''}`;
  const rivalTintKey = `${rivalOutfitTint?.clothHex ?? ''}|${rivalOutfitTint?.hairHex ?? ''}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{
    player: number | null;
    rival: number | null;
  }>({ player: null, rival: null });
  const [loadingOverlayVisible, setLoadingOverlayVisible] = useState(false);
  const [sceneGeneration, setSceneGeneration] = useState(0);
  const themeApplyRef = useRef<((accent: string, secondary: string) => void) | null>(null);

  const liveRef = useRef({
    playerDanceState,
    rivalDanceState,
    isFever,
    combo,
    bpm,
    paceMode,
    songProgress,
    turnNumber,
    isIntro,
    introProgress,
    isOutro,
    isFinishMove,
    playerScore,
    rivalScore,
    isPlayingHud,
    inputFocusState,
    lastGrade,
    getBeatFloat,
    getBeatPulse,
    hasRival: Boolean(rivalName),
    shopShowcaseMode,
    shopCameraFocus,
    shopOrbitYaw,
    shopZoomFactor,
    isFullscreen,
    reducedMotion,
    allowDanceOverride,
    active,
  });
  liveRef.current = {
    playerDanceState,
    rivalDanceState,
    isFever,
    combo,
    bpm,
    paceMode,
    songProgress,
    turnNumber,
    isIntro,
    introProgress,
    isOutro,
    isFinishMove,
    playerScore,
    rivalScore,
    isPlayingHud,
    inputFocusState,
    lastGrade,
    getBeatFloat,
    getBeatPulse,
    hasRival: Boolean(rivalName),
    shopShowcaseMode,
    shopCameraFocus,
    shopOrbitYaw,
    shopZoomFactor,
    isFullscreen,
    reducedMotion,
    allowDanceOverride,
    active,
  };

  const callbacksRef = useRef({
    onMixamoStatusChange,
    onShopOrbitDelta,
    onAvatarPreviewSnapshot,
  });
  callbacksRef.current = {
    onMixamoStatusChange,
    onShopOrbitDelta,
    onAvatarPreviewSnapshot,
  };
  const capturedSnapshotsRef = useRef<Set<string>>(new Set());
  const snapshotSettleRef = useRef<{ url: string; frames: number } | null>(null);

  const burstRef = useRef(0);
  useEffect(() => {
    if (hitBurstNonce > 0) {
      burstRef.current = 1;
    }
  }, [hitBurstNonce]);

  const stageRef = useRef<{
    scene: THREE.Scene | null;
    playerActor: LoadedDancerActor | null;
    rivalActor: LoadedDancerActor | null;
    shadowTexture: THREE.CanvasTexture | null;
    sparkleTexture: THREE.CanvasTexture | null;
  }>({
    scene: null,
    playerActor: null,
    rivalActor: null,
    shadowTexture: null,
    sparkleTexture: null,
  });

  // 1. Mount & manage Three.js Audition Club Stage with Studio IBL, 3-Point Lighting, Bloom & Reflector
  useEffect(() => {
    if (quality === 'lite_2d') return;
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality === 'high',
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    setWebglFailed(false);
    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.35));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality === 'high';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(AUDITION_THEME.bg);
    scene.fog = new THREE.FogExp2(AUDITION_THEME.bg, 0.044);

    // Studio IBL environment calibrated so MToon skin & outfits stay vibrant without glare
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = quality === 'high' ? 0.28 : 0.22;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 60);
    camera.position.set(0, 1.22, liveRef.current.hasRival ? 3.85 : 3.45);

    // 3-Point Idol Beauty Lighting calibrated for crisp anime faces & clean rim separation
    scene.add(new THREE.HemisphereLight('#f1f5f9', '#1e1b4b', 0.62));

    const beautyKey = new THREE.DirectionalLight('#fffaf2', 1.15);
    beautyKey.position.set(1.5, 3.4, 4.6);
    if (quality === 'high') {
      beautyKey.castShadow = true;
      beautyKey.shadow.mapSize.set(1024, 1024);
      beautyKey.shadow.bias = -0.0004;
      beautyKey.shadow.radius = 2.8;
    }
    scene.add(beautyKey);

    const fillLight = new THREE.DirectionalLight('#dbeafe', 0.45);
    fillLight.position.set(-2.3, 2.2, 3.5);
    scene.add(fillLight);

    // Soft warm frontal Idol Face Light without overexposing MToon skin
    const idolFaceLight = new THREE.PointLight('#fffbeb', 0.42, 4.8);
    idolFaceLight.position.set(0, 1.72, 2.25);
    scene.add(idolFaceLight);

    const rimLeft = new THREE.PointLight(accentHex, 1.6, 15);
    rimLeft.position.set(-2.2, 2.45, -1.65);
    scene.add(rimLeft);

    const rimRight = new THREE.PointLight(secondaryHex, 1.6, 15);
    rimRight.position.set(2.2, 2.45, -1.65);
    scene.add(rimRight);

    // Glossy Audition Dancefloor (+ dark mirror Reflector in High tier)
    let reflector: Reflector | null = null;
    if (quality === 'high') {
      reflector = new Reflector(new THREE.CircleGeometry(6.8, 48), {
        color: '#0E132B',
        textureWidth: 512,
        textureHeight: 512,
        clipBias: 0.003,
      });
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.y = 0.001;
      scene.add(reflector);
    }

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.2, 48),
      new THREE.MeshStandardMaterial({
        color: '#0B1024',
        roughness: 0.18,
        metalness: 0.78,
        transparent: quality === 'high',
        opacity: quality === 'high' ? 0.74 : 1,
      })
    );
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);

    const stageRingMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.8,
    });
    const stageRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.032, 12, 64), stageRingMat);
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = 0.012;
    scene.add(stageRing);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: 0.45,
    });
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.02, 10, 64), outerRingMat);
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.01;
    scene.add(outerRing);

    const grid = new THREE.GridHelper(14, 22, AUDITION_THEME.primary, '#161D3A');
    grid.position.y = 0.006;
    scene.add(grid);

    // 16-bar 3D Neon LED Equalizer Wall recessed further back with controlled glow
    const eqBars: THREE.Mesh[] = [];
    const eqGroup = new THREE.Group();
    eqGroup.position.set(0, 0, -5.8);
    for (let i = 0; i < 16; i++) {
      const barColor = i % 2 === 0 ? accentHex : secondaryHex;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 1, 0.16),
        new THREE.MeshStandardMaterial({
          color: barColor,
          emissive: barColor,
          emissiveIntensity: 0.48,
          roughness: 0.35,
        })
      );
      bar.position.set((i - 7.5) * 0.5, 0.5, 0);
      eqBars.push(bar);
      eqGroup.add(bar);
    }
    scene.add(eqGroup);

    // Volumetric Sweeping Spotlight Cones
    const beamGeo = new THREE.CylinderGeometry(0.12, 1.55, 7.2, 20, 1, true);
    const buildBeam = (color: string, x: number) => {
      const mesh = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: quality === 'high' ? 0.042 : 0.03,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.position.set(x, 3.45, -0.5);
      return mesh;
    };
    const beamLeft = buildBeam(accentHex, -1.9);
    const beamRight = buildBeam(secondaryHex, 1.9);
    scene.add(beamLeft, beamRight);

    // Live theme recolor: switching songs only tints existing objects (no scene / dancer rebuild)
    let themeAccent = accentHex;
    let themeSecondary = secondaryHex;
    const gridColors = grid.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    themeApplyRef.current = (accent: string, secondary: string) => {
      if (accent === themeAccent && secondary === themeSecondary) return;
      if (gridColors) {
        const prev = new THREE.Color(themeAccent);
        const next = new THREE.Color(accent);
        for (let i = 0; i < gridColors.count; i++) {
          if (
            Math.abs(gridColors.getX(i) - prev.r) < 1e-4 &&
            Math.abs(gridColors.getY(i) - prev.g) < 1e-4 &&
            Math.abs(gridColors.getZ(i) - prev.b) < 1e-4
          ) {
            gridColors.setXYZ(i, next.r, next.g, next.b);
          }
        }
        gridColors.needsUpdate = true;
      }
      rimLeft.color.set(accent);
      rimRight.color.set(secondary);
      stageRingMat.color.set(accent);
      outerRingMat.color.set(secondary);
      eqBars.forEach((bar, i) => {
        const c = i % 2 === 0 ? accent : secondary;
        const mat = bar.material as THREE.MeshStandardMaterial;
        mat.color.set(c);
        mat.emissive.set(c);
      });
      (beamLeft.material as THREE.MeshBasicMaterial).color.set(accent);
      (beamRight.material as THREE.MeshBasicMaterial).color.set(secondary);
      themeAccent = accent;
      themeSecondary = secondary;
    };

    // Soft Glowing Star Sparkle Particles
    const sparkleTexture = createSoftSparkleTexture();
    const shadowTexture = createContactShadowTexture();
    const particleCount = quality === 'high' ? 150 : 65;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 8.8;
      pPositions[i * 3 + 1] = 0.25 + Math.random() * 4.2;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 6.2;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: '#ffffff',
        map: sparkleTexture,
        size: quality === 'high' ? 0.16 : 0.12,
        transparent: true,
        opacity: 0.78,
        alphaTest: 0.01,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    scene.add(particles);

    // Hit burst ring at player's feet
    const burstMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.62, 36), burstMat);
    burstRing.rotation.x = -Math.PI / 2;
    burstRing.position.y = 0.032;
    scene.add(burstRing);

    // High-tier Post-Processing Pipeline (high threshold 0.96 so faces & outfits stay sharp and glare-free)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (quality === 'high') {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.18,
        0.35,
        0.96
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    stageRef.current = {
      scene,
      playerActor: null,
      rivalActor: null,
      shadowTexture,
      sparkleTexture,
    };
    setSceneGeneration((g) => g + 1);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer?.setSize(w, h);
      bloomPass?.resolution.set(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastMs = performance.now();
    let elapsedTotal = 0;
    const motionMql =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let osReducedMotion = Boolean(motionMql?.matches);
    const onMotionPrefChange = (ev: MediaQueryListEvent) => {
      osReducedMotion = ev.matches;
    };
    motionMql?.addEventListener?.('change', onMotionPrefChange);
    const camTargetPos = new THREE.Vector3(0, 1.22, liveRef.current.hasRival ? 3.85 : 3.45);
    const camLookTarget = new THREE.Vector3(0, 0.9, 0);
    const desiredLookPos = new THREE.Vector3();
    const boneWorldPos = new THREE.Vector3();
    const rimLeftTargetColor = new THREE.Color(accentHex);
    const rimRightTargetColor = new THREE.Color(secondaryHex);
    let eqScaleSmooth = 1;
    let beamScaleSmooth = 1;
    let rimScaleSmooth = 1;
    let ringOpacityBaseSmooth = 0.42;

    const renderFrame = (nowMs: number) => {
      if (!liveRef.current.active) {
        // Stage kept alive but hidden (summary screen): idle without touching the GPU
        lastMs = nowMs;
        rafId = window.requestAnimationFrame(renderFrame);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsedTotal += dt;

      const snap = liveRef.current;
      const effectiveReducedMotion = Boolean(osReducedMotion || snap.reducedMotion);
      const motionProfile = resolveAuditionMotionProfile(effectiveReducedMotion);
      const shouldFreezeDance = motionProfile.freezeCharacterDance && !snap.allowDanceOverride;
      const beat = snap.getBeatFloat();
      const pulse = snap.getBeatPulse();
      const speedProfile =
        AUDITION_SPEED_PROFILES[snap.paceMode] ?? AUDITION_SPEED_PROFILES.normal;
      const animTimeScale = Math.min(
        1.28,
        Math.max(0.78, (snap.bpm / 100) * speedProfile.danceTimeScale)
      );
      const stageEnergy = speedProfile.stageEnergy;

      const playerActor = stageRef.current.playerActor;
      const rivalActor = stageRef.current.rivalActor;
      const hasLiveRival = Boolean(snap.hasRival && rivalActor);

      const arcPhase = resolveSongArcPhase({
        songProgress: snap.songProgress,
        isIntro: snap.isIntro,
        isOutro: snap.isOutro,
        isFinishMove: snap.isFinishMove,
        isFever: snap.isFever,
        combo: snap.combo,
      });
      const movePlan = resolveChoreographyMovePlan({
        arcPhase,
        playerState: snap.playerDanceState,
        rivalState: snap.rivalDanceState,
        turnNumber: snap.turnNumber,
        beatFloat: beat,
        combo: snap.combo,
        isFever: snap.isFever,
        hasRival: hasLiveRival,
        playerVariantCounts: playerActor?.variantCounts ?? {},
        rivalVariantCounts: rivalActor?.variantCounts ?? {},
      });
      const formation = computeStageFormationPlan({
        arcPhase,
        hasRival: hasLiveRival,
        unisonSync: movePlan.unisonSync,
        playerState: snap.playerDanceState,
        rivalState: snap.rivalDanceState,
        playerScore: snap.playerScore,
        rivalScore: snap.rivalScore,
        isFever: snap.isFever,
        beatFloat: beat,
        introProgress: snap.introProgress,
        isPlayingHud: snap.isPlayingHud,
        hasBottomDockOverlay: false,
        viewportAspect: camera.aspect,
        reducedMotion: effectiveReducedMotion,
      });

      const smoothFactor = 1 - Math.exp(-dt * 4.5);
      const lightingSmooth = 1 - Math.exp(-dt * 5.0);
      const beamLeftMat = beamLeft.material as THREE.MeshBasicMaterial;
      const beamRightMat = beamRight.material as THREE.MeshBasicMaterial;

      const lighting = computeStageLightingProfile({
        beatPulse: pulse,
        stageEnergy,
        isFever: snap.isFever,
        isPlayingHud: snap.isPlayingHud,
        inputFocusState: snap.inputFocusState,
        lastGrade: snap.lastGrade,
        hitBurst: burstRef.current,
        reducedMotion: effectiveReducedMotion,
      });
      eqScaleSmooth = THREE.MathUtils.lerp(eqScaleSmooth, lighting.eqScaleFactor, lightingSmooth);
      beamScaleSmooth = THREE.MathUtils.lerp(beamScaleSmooth, lighting.beamOpacityScale, lightingSmooth);
      rimScaleSmooth = THREE.MathUtils.lerp(rimScaleSmooth, lighting.rimIntensityScale, lightingSmooth);
      ringOpacityBaseSmooth = THREE.MathUtils.lerp(
        ringOpacityBaseSmooth,
        lighting.ringOpacityBase,
        lightingSmooth
      );
      const effPulse = lighting.effectivePulse;

      if (hasLiveRival) {
        rimLeftTargetColor.set(AUDITION_DANCER_IDENTITY.player.hex);
        rimRightTargetColor.set(AUDITION_DANCER_IDENTITY.rival.hex);
      } else {
        rimLeftTargetColor.set(AUDITION_THEME.primary);
        rimRightTargetColor.set(themeAccent || AUDITION_THEME.targetKey);
      }
      rimLeft.color.lerp(rimLeftTargetColor, lightingSmooth);
      rimRight.color.lerp(rimRightTargetColor, lightingSmooth);

      if (effectiveReducedMotion) {
        stageRing.scale.setScalar(1);
        stageRingMat.opacity = lighting.ringOpacityBase;
        outerRing.scale.setScalar(1);
      } else {
        stageRing.scale.setScalar(1 + effPulse * 0.065 * stageEnergy);
        stageRingMat.opacity = Math.min(0.9, ringOpacityBaseSmooth + effPulse * 0.34 * stageEnergy);
        outerRing.scale.setScalar(1 + (1 - effPulse) * 0.032 * stageEnergy);
      }
      rimLeft.intensity =
        (1.1 +
          effPulse * (snap.isFever ? 1.5 : 0.9) * stageEnergy +
          (formation.spotlightOwner === 'player' ? 0.42 : 0)) *
        rimScaleSmooth;
      rimRight.intensity =
        (1.1 +
          (1 - effPulse) * 0.85 * stageEnergy +
          (formation.spotlightOwner === 'rival' ? 0.42 : 0)) *
        rimScaleSmooth;

      // Gentle face-light tracking toward the active spotlight center
      const spotlightCenterX =
        formation.spotlightOwner === 'player'
          ? formation.player.x * 0.55
          : formation.spotlightOwner === 'rival'
            ? formation.rival.x * 0.55
            : 0;
      idolFaceLight.position.x = THREE.MathUtils.lerp(
        idolFaceLight.position.x,
        spotlightCenterX,
        smoothFactor
      );

      if (bloomPass) {
        bloomPass.strength = effectiveReducedMotion
          ? 0
          : THREE.MathUtils.lerp(bloomPass.strength, lighting.bloomStrength, 0.08);
      }

      if (!motionProfile.enableEqAnimation) {
        for (let i = 0; i < eqBars.length; i++) {
          eqBars[i].scale.y = 0.35;
          eqBars[i].position.y = 0.175;
        }
      } else {
        for (let i = 0; i < eqBars.length; i++) {
          const wave = Math.abs(Math.sin(beat * 1.4 + i * 0.55));
          const scaleY =
            (0.28 +
              wave * (snap.isFever ? 1.45 : 1.05) * Math.min(1.3, stageEnergy * 0.85) +
              effPulse * 0.34) *
            eqScaleSmooth;
          eqBars[i].scale.y = scaleY;
          eqBars[i].position.y = scaleY / 2;
        }
      }

      const beamSwayScale = effectiveReducedMotion ? 0 : 1;
      const beamLeftAngle = THREE.MathUtils.clamp(
        Math.atan2(formation.leftBeamTargetX - beamLeft.position.x, 3.45) * 0.55 +
          Math.sin(beat * 0.45 * stageEnergy) * 0.08 * beamSwayScale,
        -0.42,
        0.42
      );
      const beamRightAngle = THREE.MathUtils.clamp(
        Math.atan2(formation.rightBeamTargetX - beamRight.position.x, 3.45) * 0.55 -
          Math.sin(beat * 0.45 * stageEnergy + 1.1) * 0.08 * beamSwayScale,
        -0.42,
        0.42
      );
      beamLeft.rotation.z = THREE.MathUtils.lerp(beamLeft.rotation.z, beamLeftAngle, smoothFactor);
      beamRight.rotation.z = THREE.MathUtils.lerp(beamRight.rotation.z, beamRightAngle, smoothFactor);
      beamLeftMat.opacity = THREE.MathUtils.lerp(
        beamLeftMat.opacity,
        formation.leftBeamOpacity * (quality === 'high' ? 1 : 0.72) * beamScaleSmooth,
        smoothFactor
      );
      beamRightMat.opacity = THREE.MathUtils.lerp(
        beamRightMat.opacity,
        formation.rightBeamOpacity * (quality === 'high' ? 1 : 0.72) * beamScaleSmooth,
        smoothFactor
      );
      if (motionProfile.enableParticlesSpin) {
        particles.rotation.y += dt * (snap.isFever ? 0.32 : 0.12) * stageEnergy * eqScaleSmooth;
      }

      if (!motionProfile.enableBurstRing) {
        burstRef.current = 0;
        burstMat.opacity = 0;
      } else if (burstRef.current > 0.01) {
        burstRef.current *= 0.88;
        const spread = 1 + (1 - burstRef.current) * 3.1;
        burstRing.scale.setScalar(spread);
        burstRing.position.x = playerActor ? playerActor.root.position.x : 0;
        burstRing.position.z = playerActor ? playerActor.root.position.z : 0;
        burstMat.color.set(lighting.burstColorHex);
        burstMat.opacity = burstRef.current * 0.85;
      } else {
        burstMat.opacity = 0;
      }

      const updateActor = (params: {
        actor: LoadedDancerActor | null;
        partner: LoadedDancerActor | null;
        isRival: boolean;
        desiredSlot: AuditionDanceState;
        variantIdx: number;
        pose: AuditionDancerPoseTarget;
        phaseOffset: number;
      }) => {
        const { actor, partner, isRival, desiredSlot, variantIdx, pose, phaseOffset } = params;
        if (!actor) return;

        // Smooth stage glide + VRM 0.0-safe facing yaw offset
        actor.root.position.x = THREE.MathUtils.lerp(actor.root.position.x, pose.x, smoothFactor);
        actor.root.position.z = THREE.MathUtils.lerp(actor.root.position.z, pose.z, smoothFactor);
        actor.root.rotation.y = THREE.MathUtils.lerp(
          actor.root.rotation.y,
          actor.baseRotationY + pose.yawOffset,
          smoothFactor
        );
        actor.haloMesh.position.x = actor.root.position.x;
        actor.haloMesh.position.z = actor.root.position.z;
        actor.contactShadowMesh.position.x = actor.root.position.x;
        actor.contactShadowMesh.position.z = actor.root.position.z;
        actor.haloMesh.scale.setScalar((1 + pulse * 0.12) * THREE.MathUtils.lerp(0.88, 1.18, Math.min(1, Math.max(0, (pose.haloBoost - 0.75) / 0.65))));
        const haloMat = actor.haloMesh.material as THREE.MeshBasicMaterial;
        haloMat.opacity = THREE.MathUtils.lerp(
          haloMat.opacity,
          Math.min(0.95, 0.55 * pose.haloBoost + pulse * 0.18),
          smoothFactor
        );

        // Smooth eye-contact target switching between camera and partner
        if (pose.lookAt === 'partner' && partner) {
          desiredLookPos.set(partner.root.position.x, 1.46, partner.root.position.z);
        } else {
          desiredLookPos.copy(camera.position);
        }
        actor.lookAtTarget.position.lerp(desiredLookPos, smoothFactor);

        if (actor.vrm) {
          const needsInitialPose = !actor.hasAppliedPose;
          const resolvedMixamo =
            actor.vrmMixer && Object.keys(actor.actions).length > 0
              ? resolveMixamoActionForState(actor.actions, desiredSlot)
              : null;

          if (resolvedMixamo && actor.vrmMixer) {
            const enteringMiss =
              resolvedMixamo.slot === 'miss' && actor.activeActionState !== 'miss';
            const recoveringFromMiss =
              actor.activeActionState === 'miss' && resolvedMixamo.slot !== 'miss';
            const currentDur = actor.activeAction
              ? Math.max(0.05, actor.activeAction.getClip().duration)
              : 0;
            const currentTime = actor.activeAction
              ? actor.activeAction.time % currentDur
              : 0;
            const remainingSec = currentDur - currentTime;
            const holdElapsed = elapsedTotal - actor.lastTransitionAtSec;
            const isShortCurrentClip = currentDur < SHORT_CLIP_SEC;
            const isCurrentClipEnding =
              actor.activeAction !== null &&
              (isShortCurrentClip
                ? currentTime >= Math.min(currentDur * 0.72, currentDur - 0.25)
                : remainingSec <= PHRASE_END_WINDOW_SEC);

            const isPlayingContinuous =
              snap.isPlayingHud &&
              actor.activeAction !== null &&
              !enteringMiss &&
              !recoveringFromMiss &&
              resolvedMixamo.slot !== 'idle';

            const canAdvancePlayingClip =
              isPlayingContinuous &&
              isCurrentClipEnding &&
              (isShortCurrentClip || holdElapsed >= MIN_CLIP_HOLD_SEC);

            // Logical energy-ladder progression (±1 tier per phrase, never abrupt jumps)
            let targetSlot: AuditionDanceState = resolvedMixamo.slot;
            if (snap.isPlayingHud && !enteringMiss && targetSlot !== 'idle') {
              if (isRival && movePlan.duoMode === 'unison' && playerActor?.activeActionState && playerActor.activeActionState !== 'miss') {
                targetSlot = playerActor.activeActionState;
              } else if (isRival && movePlan.duoMode === 'call_response' && formation.spotlightOwner === 'player' && targetSlot !== 'miss') {
                // Partner grooves supportively while spotlight leader takes the peak move
                targetSlot = playerActor?.activeActionState === 'fever' ? 'great' : 'groove';
              } else if (isRival && movePlan.duoMode === 'mirror' && playerActor?.activeActionState && playerActor.activeActionState !== 'miss') {
                // Mirror partner stays in the same energy family as the player
                targetSlot = playerActor.activeActionState;
              } else if (canAdvancePlayingClip || recoveringFromMiss) {
                targetSlot = stepEnergyTierSmoothly(actor.activeActionState, resolvedMixamo.slot);
              } else if (actor.activeActionState && actor.activeActionState !== 'idle') {
                targetSlot = actor.activeActionState;
              }
            }

            // In unison mode, rival matches the player's EXACT clip when available
            let preferred: { slot: AuditionDanceState; action: THREE.AnimationAction; key: string } | null = null;
            if (
              snap.isPlayingHud &&
              isRival &&
              movePlan.duoMode === 'unison' &&
              !enteringMiss &&
              playerActor?.activeAction &&
              playerActor.activeActionState &&
              playerActor.activeActionState !== 'miss'
            ) {
              const targetClipName = playerActor.activeAction.getClip().name;
              const matchedAction = actor.allActions.find(
                (a) => a.getClip().name === targetClipName
              );
              if (matchedAction) {
                preferred = {
                  slot: playerActor.activeActionState,
                  action: matchedAction,
                  key: playerActor.activeVariantKey ?? `${playerActor.activeActionState}:0`,
                };
              }
            }
            if (!preferred) {
              const avoidForMirror =
                snap.isPlayingHud && isRival && movePlan.duoMode === 'mirror'
                  ? playerActor?.activeAction ?? null
                  : canAdvancePlayingClip
                    ? actor.activeAction
                    : null;
              preferred = pickPreferredDanceCandidate(
                actor,
                targetSlot,
                canAdvancePlayingClip ? variantIdx + 1 : variantIdx,
                avoidForMirror
              );
            }
            const nextAction = preferred?.action ?? resolvedMixamo.action;
            const nextVariantKey = preferred?.key ?? `${targetSlot}:0`;
            const rivalNeedsUnisonJoin =
              snap.isPlayingHud &&
              isRival &&
              movePlan.duoMode === 'unison' &&
              !enteringMiss &&
              Boolean(playerActor?.activeAction) &&
              actor.activeAction?.getClip().name !== playerActor?.activeAction?.getClip().name &&
              (isCurrentClipEnding || holdElapsed >= 3.2);

            const shouldSwitch =
              actor.activeAction === null ||
              (snap.isPlayingHud
                ? enteringMiss ||
                  recoveringFromMiss ||
                  (actor.activeActionState === 'idle' && resolvedMixamo.slot !== 'idle') ||
                  rivalNeedsUnisonJoin ||
                  (canAdvancePlayingClip && nextAction !== actor.activeAction)
                : actor.activeVariantKey !== nextVariantKey);

            let switchedThisFrame = false;
            if (shouldSwitch) {
              switchedThisFrame = true;
              const prevAction = actor.activeAction;
              const fadeSec = enteringMiss
                ? 0.3
                : recoveringFromMiss
                  ? 0.55
                  : snap.isPlayingHud
                    ? 0.85
                    : Math.max(0.55, movePlan.crossFadeSec);

              // Let any stray running background actions finish fading gracefully
              for (let i = 0; i < actor.allActions.length; i++) {
                const bg = actor.allActions[i];
                if (bg !== prevAction && bg !== nextAction && bg.isRunning()) {
                  if (shouldFreezeDance) bg.stop();
                  else bg.fadeOut(0.45);
                }
              }

              const clipDur = Math.max(0.05, nextAction.getClip().duration);
              const defaultEntryTime = 0;
              if (shouldFreezeDance) {
                if (prevAction && prevAction !== nextAction) {
                  prevAction.stop();
                }
                nextAction.reset();
                if (phaseOffset > 0 && clipDur > 0.2) {
                  nextAction.time = (clipDur * 0.25) % clipDur;
                }
                nextAction.setEffectiveTimeScale(1);
                nextAction.setEffectiveWeight(1);
                nextAction.play();
              } else if (prevAction && prevAction !== nextAction) {
                nextAction.reset();
                nextAction.enabled = true;
                nextAction.setEffectiveTimeScale(1);
                if (
                  isRival &&
                  movePlan.unisonSync &&
                  playerActor?.activeAction &&
                  playerActor.activeAction.getClip().name === nextAction.getClip().name
                ) {
                  nextAction.time =
                    (playerActor.activeAction.time + fadeSec * animTimeScale) %
                    clipDur;
                } else if (phaseOffset > 0 && clipDur > 0.2 && !snap.isPlayingHud) {
                  nextAction.time = (clipDur * 0.25) % clipDur;
                } else {
                  nextAction.time = defaultEntryTime;
                }
                // Zero-pop cross-fade without warping clip playback speeds
                nextAction.play();
                prevAction.crossFadeTo(nextAction, fadeSec, false);
              } else if (!prevAction) {
                nextAction.reset();
                if (
                  isRival &&
                  movePlan.unisonSync &&
                  playerActor?.activeAction &&
                  playerActor.activeAction.getClip().name === nextAction.getClip().name
                ) {
                  nextAction.time = playerActor.activeAction.time % clipDur;
                } else if (phaseOffset > 0 && clipDur > 0.2) {
                  nextAction.time = (clipDur * 0.25) % clipDur;
                } else {
                  nextAction.time = defaultEntryTime;
                }
                nextAction.setEffectiveTimeScale(1);
                nextAction.setEffectiveWeight(1);
                nextAction.play();
              }

              actor.activeAction = nextAction;
              actor.activeActionState = preferred?.slot ?? targetSlot;
              actor.activeVariantKey = nextVariantKey;
              actor.lastTransitionAtSec = elapsedTotal;
            }

            // ZERO-TELEPORT UNISON LOCK: gently adjust timeScale only when sharing the same clip
            if (isRival && actor.activeAction) {
              if (
                movePlan.unisonSync &&
                playerActor?.activeAction &&
                playerActor.activeAction.getClip().name === actor.activeAction.getClip().name
              ) {
                const clipDur = Math.max(0.1, actor.activeAction.getClip().duration);
                const pTime = playerActor.activeAction.time % clipDur;
                const rTime = actor.activeAction.time % clipDur;
                let delta = pTime - rTime;
                if (delta > clipDur / 2) delta -= clipDur;
                if (delta < -clipDur / 2) delta += clipDur;
                const targetScale =
                  Math.abs(delta) < 0.05
                    ? 1
                    : THREE.MathUtils.clamp(1 + delta * 0.28, 0.94, 1.06);
                actor.activeAction.setEffectiveTimeScale(
                  THREE.MathUtils.lerp(actor.activeAction.getEffectiveTimeScale(), targetScale, 0.06)
                );
                actor.activeUnisonMode = true;
              } else {
                actor.activeAction.setEffectiveTimeScale(
                  THREE.MathUtils.lerp(actor.activeAction.getEffectiveTimeScale(), 1, 0.08)
                );
                actor.activeUnisonMode = false;
              }
            }
            if (!shouldFreezeDance) {
              actor.vrmMixer.update(dt * animTimeScale);
              actor.hasAppliedPose = true;
            } else if (switchedThisFrame || !actor.hasAppliedPose) {
              // Ensure reduced-motion dancers always evaluate a real keyframe pose instead of T-pose
              actor.vrmMixer.update(0);
              actor.hasAppliedPose = true;
            }
          } else {
            if (actor.activeAction) {
              actor.activeAction.fadeOut(0.2);
              actor.activeAction = null;
              actor.activeActionState = null;
              actor.activeVariantKey = null;
              actor.activeUnisonMode = false;
            } else if (actor.activeActionState && actor.actions[actor.activeActionState]) {
              actor.actions[actor.activeActionState]?.fadeOut(0.2);
              actor.activeActionState = null;
              actor.activeVariantKey = null;
              actor.activeUnisonMode = false;
            }
            if (!shouldFreezeDance) {
              applyVrmAuditionDance({
                vrm: actor.vrm,
                initialHipsY: actor.initialHipsY,
                state: desiredSlot,
                beatFloat: beat * speedProfile.danceTimeScale,
                dt: Math.min(0.08, dt * animTimeScale),
                phaseOffset: movePlan.unisonSync ? 0 : phaseOffset,
              });
              actor.hasAppliedPose = true;
            } else if (!actor.hasAppliedPose) {
              applyVrmAuditionDance({
                vrm: actor.vrm,
                initialHipsY: actor.initialHipsY,
                state: desiredSlot,
                beatFloat: 0,
                dt: 1,
                phaseOffset: movePlan.unisonSync ? 0 : phaseOffset,
              });
              actor.hasAppliedPose = true;
            }
          }

          if (!shouldFreezeDance || needsInitialPose) {
            applyVrmAuditionExpressions({
              vrm: actor.vrm,
              state: desiredSlot,
              timeSec: elapsedTotal + (movePlan.unisonSync ? 0 : phaseOffset),
              beatFloat: beat,
            });
          }
          applyVrmCameraLookAt(actor.vrm, actor.lookAtTarget);
          actor.vrm.update(shouldFreezeDance ? 0 : dt);

          // Subtle hover/spin for aura accessories (paused in reduced motion)
          actor.attachedAccessoryGroups.forEach((entry) => {
            if (entry.slot === 'aura') {
              if (shouldFreezeDance) {
                entry.group.position.y = entry.baseY;
              } else {
                entry.group.position.y = entry.baseY + Math.sin(elapsedTotal * 2.4) * 0.018;
                entry.group.rotation.y += dt * 0.9;
              }
            }
          });
          if (actor.handTrails) {
            actor.handTrails.group.visible = motionProfile.enableHandTrails;
            if (motionProfile.enableHandTrails) {
              actor.handTrails.update({
                dt,
                camera,
                state: desiredSlot,
                isFever: snap.isFever,
                combo: snap.combo,
                beatPulse: pulse,
              });
            }
          }
        } else if (actor.mixer) {
          if (!shouldFreezeDance) {
            actor.mixer.update(dt * animTimeScale * (snap.isFever ? 1.15 : 1));
            actor.hasAppliedPose = true;
          } else if (!actor.hasAppliedPose) {
            actor.mixer.update(0);
            actor.hasAppliedPose = true;
          }
          if (actor.handTrails) {
            actor.handTrails.group.visible = motionProfile.enableHandTrails;
            if (motionProfile.enableHandTrails) {
              actor.handTrails.update({
                dt,
                camera,
                state: desiredSlot,
                isFever: snap.isFever,
                combo: snap.combo,
                beatPulse: pulse,
              });
            }
          }
        } else {
          actor.root.position.y = shouldFreezeDance ? 0 : pulse * 0.07;
        }
      };

      const isShopMode = Boolean(snap.shopShowcaseMode && !snap.isPlayingHud);
      const effectivePlayerPose: AuditionDancerPoseTarget = isShopMode
        ? { x: 0, z: 0, yawOffset: 0, lookAt: 'camera', haloBoost: 1.08 }
        : formation.player;

      updateActor({
        actor: playerActor,
        partner: rivalActor,
        isRival: false,
        desiredSlot: movePlan.playerSlot,
        variantIdx: movePlan.playerVariantIdx,
        pose: effectivePlayerPose,
        phaseOffset: 0,
      });
      updateActor({
        actor: rivalActor,
        partner: playerActor,
        isRival: true,
        desiredSlot: movePlan.rivalSlot,
        variantIdx: movePlan.rivalVariantIdx,
        pose: formation.rival,
        phaseOffset: Math.PI * 0.35,
      });

      if (isShopMode) {
        let targetOverride: { x: number; y: number; z: number } | null = null;
        if (playerActor?.vrm && snap.shopCameraFocus !== 'full') {
          const boneKey =
            snap.shopCameraFocus === 'back'
              ? 'upperChest'
              : snap.shopCameraFocus === 'hand'
                ? 'rightHand'
                : 'head';
          const boneNode = resolveShopBoneNode(playerActor.vrm, boneKey);
          if (boneNode) {
            boneNode.getWorldPosition(boneWorldPos);
            if (snap.shopCameraFocus === 'head') {
              targetOverride = {
                x: THREE.MathUtils.clamp(boneWorldPos.x, -0.25, 0.25),
                y: THREE.MathUtils.clamp(boneWorldPos.y + 0.06, 1.25, 1.7),
                z: THREE.MathUtils.clamp(boneWorldPos.z, -0.2, 0.2),
              };
            } else if (snap.shopCameraFocus === 'aura') {
              targetOverride = {
                x: THREE.MathUtils.clamp(boneWorldPos.x, -0.25, 0.25),
                y: THREE.MathUtils.clamp(boneWorldPos.y + 0.18, 1.38, 1.85),
                z: THREE.MathUtils.clamp(boneWorldPos.z, -0.2, 0.2),
              };
            } else if (snap.shopCameraFocus === 'back') {
              targetOverride = {
                x: THREE.MathUtils.clamp(boneWorldPos.x, -0.25, 0.25),
                y: THREE.MathUtils.clamp(boneWorldPos.y + 0.02, 0.95, 1.45),
                z: THREE.MathUtils.clamp(boneWorldPos.z, -0.25, 0.2),
              };
            } else {
              targetOverride = {
                x: THREE.MathUtils.clamp(boneWorldPos.x, -0.45, 0.45),
                y: THREE.MathUtils.clamp(boneWorldPos.y, 0.75, 1.45),
                z: THREE.MathUtils.clamp(boneWorldPos.z, -0.3, 0.4),
              };
            }
          }
        }
        const showcaseCam = computeShopShowcaseCameraPlan({
          focus: snap.shopCameraFocus,
          yawOffset: snap.shopOrbitYaw,
          zoomFactor: snap.shopZoomFactor,
          viewportAspect: camera.aspect,
          targetOverride,
        });
        camTargetPos.set(showcaseCam.camera.posX, showcaseCam.camera.posY, showcaseCam.camera.posZ);
        camera.position.lerp(camTargetPos, 0.14);
        desiredLookPos.set(showcaseCam.camera.lookX, showcaseCam.camera.lookY, showcaseCam.camera.lookZ);
        camLookTarget.lerp(desiredLookPos, 0.14);
        camera.lookAt(camLookTarget);
        idolFaceLight.position.lerp(
          desiredLookPos.set(
            showcaseCam.camera.lookX,
            showcaseCam.camera.lookY + 0.15,
            showcaseCam.camera.lookZ + 1.4
          ),
          0.12
        );
      } else {
        // Smooth Dynamic Stage Camera following spotlight owner & song arc framing
        camTargetPos.set(formation.camera.posX, formation.camera.posY, formation.camera.posZ);
        camera.position.lerp(camTargetPos, 0.06);
        desiredLookPos.set(formation.camera.lookX, formation.camera.lookY, formation.camera.lookZ);
        camLookTarget.lerp(desiredLookPos, 0.06);
        camera.lookAt(camLookTarget);
      }

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Capture a real 3D portrait snapshot once for custom avatars in Dressing Room
      if (
        isShopMode &&
        playerActor &&
        playerActor.hasAppliedPose &&
        callbacksRef.current.onAvatarPreviewSnapshot
      ) {
        const rawUrl = playerActor.key.split('|')[0] ?? '';
        if (rawUrl && !capturedSnapshotsRef.current.has(rawUrl)) {
          const tracker = snapshotSettleRef.current;
          if (!tracker || tracker.url !== rawUrl) {
            snapshotSettleRef.current = { url: rawUrl, frames: 1 };
          } else if (tracker.frames < 12) {
            tracker.frames += 1;
          } else {
            capturedSnapshotsRef.current.add(rawUrl);
            try {
              const srcCanvas = renderer.domElement;
              const size = Math.min(srcCanvas.width, srcCanvas.height);
              if (size >= 64) {
                const snapCanvas = document.createElement('canvas');
                snapCanvas.width = 256;
                snapCanvas.height = 256;
                const ctx = snapCanvas.getContext('2d');
                if (ctx) {
                  const sx = Math.max(0, (srcCanvas.width - size) / 2);
                  const sy = Math.max(0, (srcCanvas.height - size) * 0.25);
                  ctx.drawImage(srcCanvas, sx, sy, size, size, 0, 0, 256, 256);
                  const dataUrl = snapCanvas.toDataURL('image/webp', 0.84);
                  if (dataUrl.startsWith('data:image/')) {
                    callbacksRef.current.onAvatarPreviewSnapshot(rawUrl, dataUrl);
                  }
                }
              }
            } catch {
              // Ignore snapshot failures on restricted WebGL contexts
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      motionMql?.removeEventListener?.('change', onMotionPrefChange);
      themeApplyRef.current = null;
      disposeLoadedActor(scene, stageRef.current.playerActor);
      disposeLoadedActor(scene, stageRef.current.rivalActor);
      stageRef.current = {
        scene: null,
        playerActor: null,
        rivalActor: null,
        shadowTexture: null,
        sparkleTexture: null,
      };

      sparkleTexture?.dispose();
      shadowTexture?.dispose();
      reflector?.dispose();
      composer?.dispose();
      envRT.dispose();
      pmremGenerator.dispose();

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      // Release the GPU context immediately (browsers cap live WebGL contexts at ~16)
      renderer.forceContextLoss();
      container.innerHTML = '';
    };
    // Accent / secondary colors are applied live by themeApplyRef; rival presence by liveRef.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

  // 2. Load VRM idols + dance clips PER DANCER (player / rival load independently, are cached,
  //    and are only reloaded when their own model / outfit / quality / clips change)
  const clipsKey = JSON.stringify(customDanceClips ?? {});
  const hasRivalActor = Boolean(rivalName && rivalAvatarUrl);

  const setRoleProgress = React.useCallback((role: 'player' | 'rival', percent: number | null) => {
    setLoadProgress((prev) => (prev[role] === percent ? prev : { ...prev, [role]: percent }));
  }, []);

  // 2a. Player dancer
  useEffect(() => {
    if (quality === 'lite_2d' || sceneGeneration === 0) {
      setRoleProgress('player', null);
      return;
    }
    const scene = stageRef.current.scene;
    if (!scene) return;

    const key = `${playerAvatarUrl}|${playerTintKey}|${quality}|${clipsKey}`;
    const existing = stageRef.current.playerActor;
    if (existing && existing.key === key) {
      attachActorToScene(scene, existing);
      setRoleProgress('player', null);
      return;
    }

    let cancelled = false;
    setRoleProgress('player', 0);

    void (async () => {
      const manifestPack = await fetchAuditionAnimationManifestPack();
      const mergedClips: Partial<Record<AuditionDanceState, string>> = {
        ...manifestPack.clips,
        ...(customDanceClips ?? {}),
      };
      const variantUrls = filterUnoverriddenVariants(
        manifestPack.variants,
        customDanceClips
      );
      const spot = liveRef.current.hasRival ? PLAYER_SPOT_DUEL : PLAYER_SPOT_SOLO;
      const actor = await loadDancerActorIntoScene({
        url: playerAvatarUrl,
        actorKey: key,
        xPos: spot.x,
        zPos: spot.z,
        trimColor: AUDITION_DANCER_IDENTITY.player.haloHex,
        castShadow: quality === 'high',
        shadowTexture: stageRef.current.shadowTexture,
        clipUrls: mergedClips,
        variantUrls,
        initialVariantCursorOffset: 0,
        outfitTint: playerOutfitTint,
        enableHandTrails: true,
        quality,
        sparkleTexture: stageRef.current.sparkleTexture,
        onProgress: (fraction) => {
          if (!cancelled) setRoleProgress('player', Math.round(fraction * 100));
        },
      });
      if (cancelled || stageRef.current.scene !== scene) {
        disposeLoadedActor(null, actor);
        return;
      }
      disposeLoadedActor(scene, stageRef.current.playerActor);
      attachActorToScene(scene, actor);
      stageRef.current.playerActor = actor;
      setRoleProgress('player', null);
      callbacksRef.current.onMixamoStatusChange?.(
        Object.keys(actor.actions) as AuditionDanceState[]
      );
    })().catch(() => {
      if (!cancelled) setRoleProgress('player', null);
    });

    return () => {
      cancelled = true;
    };
    // customDanceClips is represented by clipsKey; tint objects by their *TintKey strings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, playerAvatarUrl, playerTintKey, clipsKey, sceneGeneration, setRoleProgress]);

  // 2b. Rival dancer (optional)
  useEffect(() => {
    if (quality === 'lite_2d' || sceneGeneration === 0) {
      setRoleProgress('rival', null);
      return;
    }
    const scene = stageRef.current.scene;
    if (!scene) return;

    if (!hasRivalActor || !rivalAvatarUrl) {
      if (stageRef.current.rivalActor) {
        disposeLoadedActor(scene, stageRef.current.rivalActor);
        stageRef.current.rivalActor = null;
      }
      setRoleProgress('rival', null);
      return;
    }

    const key = `${rivalAvatarUrl}|${rivalTintKey}|${quality}|${clipsKey}`;
    const existing = stageRef.current.rivalActor;
    if (existing && existing.key === key) {
      attachActorToScene(scene, existing);
      setRoleProgress('rival', null);
      return;
    }

    let cancelled = false;
    setRoleProgress('rival', 0);

    void (async () => {
      const manifestPack = await fetchAuditionAnimationManifestPack();
      const mergedClips: Partial<Record<AuditionDanceState, string>> = {
        ...manifestPack.clips,
        ...(customDanceClips ?? {}),
      };
      const variantUrls = filterUnoverriddenVariants(
        manifestPack.variants,
        customDanceClips
      );
      const actor = await loadDancerActorIntoScene({
        url: rivalAvatarUrl,
        actorKey: key,
        xPos: RIVAL_SPOT.x,
        zPos: RIVAL_SPOT.z,
        trimColor: AUDITION_DANCER_IDENTITY.rival.haloHex,
        castShadow: quality === 'high',
        shadowTexture: stageRef.current.shadowTexture,
        clipUrls: mergedClips,
        variantUrls,
        initialVariantCursorOffset: 1,
        outfitTint: rivalOutfitTint,
        enableHandTrails: false,
        quality,
        sparkleTexture: null,
        onProgress: (fraction) => {
          if (!cancelled) setRoleProgress('rival', Math.round(fraction * 100));
        },
      });
      if (cancelled || stageRef.current.scene !== scene) {
        disposeLoadedActor(null, actor);
        return;
      }
      disposeLoadedActor(scene, stageRef.current.rivalActor);
      attachActorToScene(scene, actor);
      stageRef.current.rivalActor = actor;
      setRoleProgress('rival', null);
    })().catch(() => {
      if (!cancelled) setRoleProgress('rival', null);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    quality,
    hasRivalActor,
    rivalAvatarUrl,
    rivalTintKey,
    clipsKey,
    sceneGeneration,
    setRoleProgress,
  ]);

  // 2c. Re-spot the player when a rival joins / leaves (no reload needed)
  useEffect(() => {
    const player = stageRef.current.playerActor;
    if (!player) return;
    const spot = hasRivalActor ? PLAYER_SPOT_DUEL : PLAYER_SPOT_SOLO;
    placeActor(player, spot.x, spot.z);
  }, [hasRivalActor, sceneGeneration, loadProgress.player]);

  // 2d. Live theme colors (song change must NOT rebuild the whole WebGL scene or reload dancers)
  useEffect(() => {
    themeApplyRef.current?.(accentHex, secondaryHex);
  }, [accentHex, secondaryHex, sceneGeneration]);

  // 2e. Hot-swap .glb shop accessories on player VRM bones WITHOUT reloading the avatar
  const playerAccessoriesKey = playerAccessories.map((a) => a.id).sort().join('|');
  useEffect(() => {
    const actor = stageRef.current.playerActor;
    if (!actor || !actor.vrm || quality === 'lite_2d' || sceneGeneration === 0) return;

    const desiredIds = new Set(playerAccessories.map((a) => a.id));
    actor.attachedAccessoryGroups.forEach((entry, id) => {
      if (!desiredIds.has(id)) {
        disposeObjectSubtree(entry.group);
        actor.attachedAccessoryGroups.delete(id);
      }
    });

    let cancelled = false;
    const vrm = actor.vrm;
    const isVrm0 = vrm.meta?.metaVersion === '0';

    void (async () => {
      for (const item of playerAccessories) {
        if (!item.placement || !item.accessorySlot) continue;
        if (actor.attachedAccessoryGroups.has(item.id)) continue;
        const boneNode = resolveShopBoneNode(vrm, item.placement.bone);
        if (!boneNode) continue;

        const template = await loadShopAccessoryTemplate(item.assetUrl);
        if (!template || cancelled || stageRef.current.playerActor !== actor) continue;
        if (actor.attachedAccessoryGroups.has(item.id)) continue;

        const wrapper = new THREE.Group();
        wrapper.name = `shop_accessory_${item.id}`;
        const cloned = template.clone(true);
        wrapper.add(cloned);

        const [ox, oy, oz] = item.placement.position;
        const baseY = oy;
        wrapper.position.set(isVrm0 ? -ox : ox, oy, isVrm0 ? -oz : oz);
        const [rx, ry, rz] = item.placement.rotation ?? [0, 0, 0];
        wrapper.rotation.set(
          isVrm0 ? -rx : rx,
          ry + (isVrm0 ? Math.PI : 0),
          isVrm0 ? -rz : rz
        );
        wrapper.scale.setScalar(item.placement.scale);

        boneNode.add(wrapper);
        actor.attachedAccessoryGroups.set(item.id, {
          group: wrapper,
          baseY,
          slot: item.accessorySlot,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
    // playerAccessoriesKey encodes the active accessory set stably
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerAccessoriesKey, sceneGeneration, loadProgress.player, quality]);

  const activeProgressValues = [loadProgress.player, loadProgress.rival].filter(
    (v): v is number => v !== null
  );
  const isLoadingModels = activeProgressValues.length > 0;
  const overallPercent = isLoadingModels
    ? Math.min(
        99,
        Math.round(
          activeProgressValues.reduce((sum, v) => sum + v, 0) / activeProgressValues.length
        )
      )
    : 100;

  // Only reveal the loading card if loading is not instant (cached models stay flicker-free)
  useEffect(() => {
    if (!isLoadingModels) {
      setLoadingOverlayVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setLoadingOverlayVisible(true), 160);
    return () => window.clearTimeout(timer);
  }, [isLoadingModels]);

  // Interactive 3D turntable drag-rotate & wheel-zoom listeners in Shop Dressing Room mode
  useEffect(() => {
    if (!shopShowcaseMode || quality === 'lite_2d') return;
    const container = containerRef.current;
    if (!container) return;

    let dragging = false;
    let lastX = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      dragging = true;
      lastX = e.clientX;
      try {
        container.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors on synthetic events
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      if (Math.abs(dx) > 0) {
        callbacksRef.current.onShopOrbitDelta?.({ yawDelta: -dx * 0.01 });
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      try {
        if (container.hasPointerCapture(e.pointerId)) {
          container.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) > 0) {
        callbacksRef.current.onShopOrbitDelta?.({
          zoomDelta: Math.sign(e.deltaY) * 0.09,
        });
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', onPointerUp);
    container.addEventListener('pointercancel', onPointerUp);
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('wheel', onWheel);
    };
  }, [shopShowcaseMode, quality]);

  if (quality === 'lite_2d' || webglFailed) {
    return <LiteNeonStage2D {...props} />;
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#080B18] ${
        isFullscreen ? 'rounded-none border-0' : 'rounded-2xl border border-white/[0.08]'
      } ${shopShowcaseMode ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
    >
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Sân khấu Audition 3D"
      />
      {rivalName && !shopShowcaseMode ? (
        <div className="pointer-events-none absolute bottom-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#080B18]/75 backdrop-blur-sm border border-white/[0.08] px-2.5 py-1 text-[10.5px] font-bold text-white/95 max-w-[44%] truncate">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: AUDITION_DANCER_IDENTITY.player.hex }}
            />
            <span className="truncate">{props.playerName}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#080B18]/75 backdrop-blur-sm border border-white/[0.08] px-2.5 py-1 text-[10.5px] font-bold text-white/95 max-w-[44%] truncate">
            <span className="truncate">{rivalName}</span>
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: AUDITION_DANCER_IDENTITY.rival.hex }}
            />
          </span>
        </div>
      ) : null}
      {loadingOverlayVisible && isLoadingModels ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#080B18]/65 backdrop-blur-xs">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={overallPercent}
            aria-label="Tiến độ tải nhân vật 3D"
            className="w-[min(86%,300px)] rounded-2xl bg-[#0F1429]/95 border border-white/[0.12] px-4 py-3 shadow-lg space-y-2"
          >
            <div className="flex items-center justify-between gap-3 text-xs font-bold text-slate-100">
              <span className="inline-flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full border-2 border-[#30E6FF] border-t-transparent animate-spin" />
                Đang gọi vũ công 3D lên sân khấu...
              </span>
              <span className="audition-num text-[#30E6FF]">{overallPercent}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#7357FF] to-[#30E6FF] transition-[width] duration-200"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
            <div className="text-[10px] font-semibold text-slate-400">
              {overallPercent < 72
                ? 'Đang tải mô hình nhân vật (lần sau sẽ mở ngay từ bộ nhớ đệm)'
                : overallPercent < 90
                  ? 'Đang dựng nhân vật & bộ xương...'
                  : 'Đang nạp điệu nhảy...'}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
