import * as THREE from 'three';
import { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type {
  AuditionDanceState,
  AuditionGraphicsQuality,
} from './vocabAuditionEngine';

export type AuditionHandTrailStyleId = 'starlight_white';

export interface AuditionHandTrailColorPreset {
  id: AuditionHandTrailStyleId;
  label: string;
  coreHex: string;
  midHex: string;
  tailHex: string;
  sparkleHex: string;
}

export const AUDITION_HAND_TRAIL_PRESETS: Record<
  AuditionHandTrailStyleId,
  AuditionHandTrailColorPreset
> = {
  starlight_white: {
    id: 'starlight_white',
    label: 'Bạch kim lấp lánh (Mặc định)',
    coreHex: '#ffffff',
    midHex: '#e8f4ff',
    tailHex: '#bae6fd',
    sparkleHex: '#ffffff',
  },
};

export interface HandTrailVisualState {
  opacity: number;
  widthScale: number;
  sparkleRate: number;
  coreScale: number;
  glowBoost: number;
}

export function computeHandTrailVisualState(
  state: AuditionDanceState,
  isFever: boolean,
  combo: number
): HandTrailVisualState {
  if (state === 'miss') {
    return {
      opacity: 0.2,
      widthScale: 0.55,
      sparkleRate: 0,
      coreScale: 0.09,
      glowBoost: 0.65,
    };
  }
  if (state === 'fever' || isFever || combo >= 4) {
    return {
      opacity: 1.0,
      widthScale: 1.55,
      sparkleRate: 1.55,
      coreScale: 0.23,
      glowBoost: 1.24,
    };
  }
  if (state === 'perfect') {
    return {
      opacity: 0.98,
      widthScale: 1.35,
      sparkleRate: 1.1,
      coreScale: 0.19,
      glowBoost: 1.14,
    };
  }
  if (state === 'great') {
    return {
      opacity: 0.9,
      widthScale: 1.15,
      sparkleRate: 0.72,
      coreScale: 0.16,
      glowBoost: 1.04,
    };
  }
  return {
    opacity: 0.84,
    widthScale: 1.0,
    sparkleRate: 0.5,
    coreScale: 0.14,
    glowBoost: 0.96,
  };
}

export interface HandAnchorNodes {
  leftWrist: THREE.Object3D | null;
  leftPalm: THREE.Object3D | null;
  rightWrist: THREE.Object3D | null;
  rightPalm: THREE.Object3D | null;
}

export function resolveVrmHandAnchorNodes(
  vrm: VRM | null,
  root: THREE.Object3D
): HandAnchorNodes {
  if (vrm?.humanoid) {
    const leftWrist =
      vrm.humanoid.getRawBoneNode(VRMHumanBoneName.LeftHand) ??
      vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftHand);
    const leftPalm =
      vrm.humanoid.getRawBoneNode(VRMHumanBoneName.LeftMiddleProximal) ??
      vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftMiddleProximal);
    const rightWrist =
      vrm.humanoid.getRawBoneNode(VRMHumanBoneName.RightHand) ??
      vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightHand);
    const rightPalm =
      vrm.humanoid.getRawBoneNode(VRMHumanBoneName.RightMiddleProximal) ??
      vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightMiddleProximal);
    if (leftWrist || rightWrist) {
      return { leftWrist, leftPalm, rightWrist, rightPalm };
    }
  }

  let leftWrist: THREE.Object3D | null = null;
  let rightWrist: THREE.Object3D | null = null;
  root.traverse((obj) => {
    const name = obj.name || '';
    if (!leftWrist && /left.*hand|hand[._-]?l\b|l_hand/i.test(name)) {
      leftWrist = obj;
    } else if (!rightWrist && /right.*hand|hand[._-]?r\b|r_hand/i.test(name)) {
      rightWrist = obj;
    }
  });

  return {
    leftWrist,
    leftPalm: null,
    rightWrist,
    rightPalm: null,
  };
}

function createHandRibbonTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 64, 64);
  const vGrad = ctx.createLinearGradient(0, 0, 0, 64);
  vGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
  vGrad.addColorStop(0.2, 'rgba(224, 242, 254, 0.35)');
  vGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.92)');
  vGrad.addColorStop(0.5, 'rgba(255, 255, 255, 1.0)');
  vGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.92)');
  vGrad.addColorStop(0.8, 'rgba(224, 242, 254, 0.35)');
  vGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, 64, 64);

  // Silky longitudinal light streaks along the ribbon
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillRect(0, 29, 64, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

class SingleHandRibbon {
  public readonly mesh: THREE.Mesh;
  private readonly maxPoints: number;
  private readonly history: THREE.Vector3[];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private initialized = false;
  private sampleAccum = 0;

  // Scratch vectors to avoid per-frame allocations
  private readonly prevPos = new THREE.Vector3();
  private readonly nextPos = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly toCam = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly ptColor = new THREE.Color();

  constructor(
    maxPoints: number,
    ribbonTexture: THREE.Texture | null,
    private readonly coreColor: THREE.Color,
    private readonly midColor: THREE.Color,
    private readonly tailColor: THREE.Color
  ) {
    this.maxPoints = Math.max(8, maxPoints);
    this.history = Array.from({ length: this.maxPoints }, () => new THREE.Vector3());

    const vertCount = this.maxPoints * 2;
    this.positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    this.colors = new Float32Array(vertCount * 3);

    for (let i = 0; i < this.maxPoints; i++) {
      const u = i / (this.maxPoints - 1);
      uvs[i * 4 + 0] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
    }

    const indices: number[] = [];
    for (let i = 0; i < this.maxPoints - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = (i + 1) * 2;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setIndex(indices);

    this.material = new THREE.MeshBasicMaterial({
      map: ribbonTexture ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
  }

  public update(
    headWorldPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    dt: number,
    visual: HandTrailVisualState
  ): void {
    if (!this.initialized) {
      for (let i = 0; i < this.maxPoints; i++) {
        this.history[i].copy(headWorldPos);
      }
      this.initialized = true;
    } else {
      // Gentle upward silky shimmer drift on trailing tail points
      for (let i = 1; i < this.maxPoints; i++) {
        const ageRatio = i / (this.maxPoints - 1);
        this.history[i].y += dt * 0.14 * ageRatio;
      }

      this.sampleAccum += dt;
      const stepInterval = 1 / 45;
      if (this.sampleAccum >= stepInterval) {
        const steps = Math.min(3, Math.floor(this.sampleAccum / stepInterval));
        this.sampleAccum -= steps * stepInterval;
        for (let s = 0; s < steps; s++) {
          for (let i = this.maxPoints - 1; i > 0; i--) {
            this.history[i].copy(this.history[i - 1]);
          }
          this.history[0].copy(headWorldPos);
        }
      } else {
        this.history[0].copy(headWorldPos);
      }
    }

    const baseHalfWidth = 0.052 * visual.widthScale;

    for (let i = 0; i < this.maxPoints; i++) {
      const curr = this.history[i];
      const u = i / (this.maxPoints - 1);

      if (i === 0) {
        this.prevPos.copy(curr);
        this.nextPos.copy(this.history[1]);
      } else if (i === this.maxPoints - 1) {
        this.prevPos.copy(this.history[i - 1]);
        this.nextPos.copy(curr);
      } else {
        this.prevPos.copy(this.history[i - 1]);
        this.nextPos.copy(this.history[i + 1]);
      }

      this.tangent.subVectors(this.nextPos, this.prevPos);
      if (this.tangent.lengthSq() < 1e-8) {
        this.tangent.set(0, 1, 0);
      } else {
        this.tangent.normalize();
      }

      this.toCam.subVectors(cameraPos, curr).normalize();
      this.side.crossVectors(this.tangent, this.toCam);
      if (this.side.lengthSq() < 1e-6) {
        this.side.set(1, 0, 0);
      } else {
        this.side.normalize();
      }

      // Smooth Audition silk ribbon taper: rounded head -> broad luminous ribbon arc -> wispy tail tip
      const headRound = Math.min(1, u * 8 + 0.36);
      const tailTaper = Math.pow(1 - u, 0.85);
      const halfWidth = baseHalfWidth * headRound * tailTaper;

      const offset = i * 6;
      this.positions[offset + 0] = curr.x - this.side.x * halfWidth;
      this.positions[offset + 1] = curr.y - this.side.y * halfWidth;
      this.positions[offset + 2] = curr.z - this.side.z * halfWidth;
      this.positions[offset + 3] = curr.x + this.side.x * halfWidth;
      this.positions[offset + 4] = curr.y + this.side.y * halfWidth;
      this.positions[offset + 5] = curr.z + this.side.z * halfWidth;

      if (u < 0.45) {
        this.ptColor.copy(this.coreColor).lerp(this.midColor, u / 0.45);
      } else {
        this.ptColor.copy(this.midColor).lerp(this.tailColor, (u - 0.45) / 0.55);
      }

      const intensity = Math.pow(1 - u, 1.05) * visual.opacity * visual.glowBoost;
      const r = this.ptColor.r * intensity;
      const g = this.ptColor.g * intensity;
      const b = this.ptColor.b * intensity;

      this.colors[offset + 0] = r;
      this.colors[offset + 1] = g;
      this.colors[offset + 2] = b;
      this.colors[offset + 3] = r;
      this.colors[offset + 4] = g;
      this.colors[offset + 5] = b;
    }

    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

interface SparkleParticleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  phase: number;
}

class HandSparkleField {
  public readonly points: THREE.Points;
  private readonly count: number;
  private readonly slots: SparkleParticleSlot[];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.PointsMaterial;
  private spawnCursor = 0;
  private spawnAccum = 0;
  private handToggle = false;
  private readonly sparkleColor: THREE.Color;

  constructor(
    count: number,
    sparkleTexture: THREE.Texture | null,
    sparkleHex: string
  ) {
    this.count = Math.max(8, count);
    this.sparkleColor = new THREE.Color(sparkleHex);
    this.slots = Array.from({ length: this.count }, () => ({
      active: false,
      age: 0,
      maxAge: 0.75,
      pos: new THREE.Vector3(0, -10, 0),
      vel: new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
    }));

    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3 + 1] = -10;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    this.material = new THREE.PointsMaterial({
      map: sparkleTexture ?? undefined,
      size: 0.115,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.95,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 15;
  }

  public update(
    leftPos: THREE.Vector3,
    rightPos: THREE.Vector3,
    leftSpeed: number,
    rightSpeed: number,
    dt: number,
    visual: HandTrailVisualState
  ): void {
    const ratePerSec = 26 * visual.sparkleRate;
    if (ratePerSec > 0.1) {
      this.spawnAccum += dt * ratePerSec;
      const toSpawn = Math.min(4, Math.floor(this.spawnAccum));
      this.spawnAccum -= toSpawn;
      for (let i = 0; i < toSpawn; i++) {
        this.handToggle = !this.handToggle;
        const origin = this.handToggle ? leftPos : rightPos;
        const spd = this.handToggle ? leftSpeed : rightSpeed;
        const slot = this.slots[this.spawnCursor];
        this.spawnCursor = (this.spawnCursor + 1) % this.count;
        slot.active = true;
        slot.age = 0;
        slot.maxAge = 0.48 + Math.random() * 0.42;
        const spread = 0.045 + Math.min(0.05, spd * 0.015);
        slot.pos.set(
          origin.x + (Math.random() - 0.5) * spread,
          origin.y + (Math.random() - 0.5) * spread,
          origin.z + (Math.random() - 0.5) * spread
        );
        slot.vel.set(
          (Math.random() - 0.5) * 0.24,
          0.16 + Math.random() * 0.28,
          (Math.random() - 0.5) * 0.24
        );
      }
    }

    for (let i = 0; i < this.count; i++) {
      const slot = this.slots[i];
      const idx = i * 3;
      if (!slot.active) {
        this.positions[idx + 1] = -10;
        this.colors[idx + 0] = 0;
        this.colors[idx + 1] = 0;
        this.colors[idx + 2] = 0;
        continue;
      }

      slot.age += dt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        this.positions[idx + 1] = -10;
        this.colors[idx + 0] = 0;
        this.colors[idx + 1] = 0;
        this.colors[idx + 2] = 0;
        continue;
      }

      slot.pos.addScaledVector(slot.vel, dt);
      slot.vel.multiplyScalar(0.96);

      const lifeT = slot.age / slot.maxAge;
      const fade = Math.sin(lifeT * Math.PI);
      const twinkle = 0.6 + 0.4 * Math.sin(slot.age * 24 + slot.phase);
      const lum = Math.max(0, fade * twinkle * visual.opacity * visual.glowBoost);

      this.positions[idx + 0] = slot.pos.x;
      this.positions[idx + 1] = slot.pos.y;
      this.positions[idx + 2] = slot.pos.z;
      this.colors[idx + 0] = this.sparkleColor.r * lum;
      this.colors[idx + 1] = this.sparkleColor.g * lum;
      this.colors[idx + 2] = this.sparkleColor.b * lum;
    }

    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export interface AuditionHandTrailRig {
  group: THREE.Group;
  update: (params: {
    dt: number;
    camera: THREE.Camera;
    state: AuditionDanceState;
    isFever: boolean;
    combo: number;
    beatPulse: number;
  }) => void;
  dispose: (scene: THREE.Scene | null) => void;
}

export function createAuditionHandTrailRig(params: {
  vrm: VRM | null;
  root: THREE.Object3D;
  quality: AuditionGraphicsQuality;
  sparkleTexture: THREE.CanvasTexture | null;
  styleId?: AuditionHandTrailStyleId;
}): AuditionHandTrailRig | null {
  const { vrm, root, quality, sparkleTexture, styleId = 'starlight_white' } = params;
  if (quality === 'lite_2d') return null;

  const anchors = resolveVrmHandAnchorNodes(vrm, root);
  if (!anchors.leftWrist && !anchors.rightWrist) {
    return null;
  }

  const preset =
    AUDITION_HAND_TRAIL_PRESETS[styleId] ?? AUDITION_HAND_TRAIL_PRESETS.starlight_white;
  const coreColor = new THREE.Color(preset.coreHex);
  const midColor = new THREE.Color(preset.midHex);
  const tailColor = new THREE.Color(preset.tailHex);

  const ribbonTexture = createHandRibbonTexture();
  const maxPoints = quality === 'high' ? 32 : 22;

  const group = new THREE.Group();
  group.name = 'audition_player_hand_trails';

  const leftRibbon = anchors.leftWrist
    ? new SingleHandRibbon(maxPoints, ribbonTexture, coreColor, midColor, tailColor)
    : null;
  const rightRibbon = anchors.rightWrist
    ? new SingleHandRibbon(maxPoints, ribbonTexture, coreColor, midColor, tailColor)
    : null;

  if (leftRibbon) group.add(leftRibbon.mesh);
  if (rightRibbon) group.add(rightRibbon.mesh);

  const createWristCoreSprite = () => {
    const mat = new THREE.SpriteMaterial({
      map: sparkleTexture ?? ribbonTexture ?? undefined,
      color: preset.coreHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.renderOrder = 16;
    sprite.scale.setScalar(0.18);
    return sprite;
  };

  const leftSprite = anchors.leftWrist ? createWristCoreSprite() : null;
  const rightSprite = anchors.rightWrist ? createWristCoreSprite() : null;
  if (leftSprite) group.add(leftSprite);
  if (rightSprite) group.add(rightSprite);

  const sparkles =
    quality === 'high'
      ? new HandSparkleField(48, sparkleTexture ?? ribbonTexture, preset.sparkleHex)
      : null;
  if (sparkles) group.add(sparkles.points);

  const currentVisual: HandTrailVisualState = {
    opacity: 0.8,
    widthScale: 1.0,
    sparkleRate: 0.45,
    coreScale: 0.18,
    glowBoost: 0.95,
  };

  const leftWorld = new THREE.Vector3();
  const rightWorld = new THREE.Vector3();
  const palmWorld = new THREE.Vector3();
  const prevLeftWorld = new THREE.Vector3();
  const prevRightWorld = new THREE.Vector3();
  const camWorld = new THREE.Vector3();
  let hasPrevSample = false;

  const sampleAnchorWorld = (
    wrist: THREE.Object3D | null,
    palm: THREE.Object3D | null,
    out: THREE.Vector3
  ): boolean => {
    if (!wrist) return false;
    wrist.getWorldPosition(out);
    if (palm) {
      palm.getWorldPosition(palmWorld);
      out.lerp(palmWorld, 0.45);
    }
    return true;
  };

  return {
    group,
    update({ dt, camera, state, isFever, combo, beatPulse }) {
      const target = computeHandTrailVisualState(state, isFever, combo);
      const alpha = Math.min(1, Math.max(0.05, dt * 7));
      currentVisual.opacity = THREE.MathUtils.lerp(currentVisual.opacity, target.opacity, alpha);
      currentVisual.widthScale = THREE.MathUtils.lerp(currentVisual.widthScale, target.widthScale, alpha);
      currentVisual.sparkleRate = THREE.MathUtils.lerp(currentVisual.sparkleRate, target.sparkleRate, alpha);
      currentVisual.coreScale = THREE.MathUtils.lerp(currentVisual.coreScale, target.coreScale, alpha);
      currentVisual.glowBoost = THREE.MathUtils.lerp(currentVisual.glowBoost, target.glowBoost, alpha);

      camera.getWorldPosition(camWorld);

      const hasLeft = sampleAnchorWorld(anchors.leftWrist, anchors.leftPalm, leftWorld);
      const hasRight = sampleAnchorWorld(anchors.rightWrist, anchors.rightPalm, rightWorld);

      let leftSpeed = 0;
      let rightSpeed = 0;
      if (hasPrevSample && dt > 0.0001) {
        if (hasLeft) leftSpeed = leftWorld.distanceTo(prevLeftWorld) / dt;
        if (hasRight) rightSpeed = rightWorld.distanceTo(prevRightWorld) / dt;
      }

      if (hasLeft && leftRibbon) {
        leftRibbon.update(leftWorld, camWorld, dt, currentVisual);
      }
      if (hasRight && rightRibbon) {
        rightRibbon.update(rightWorld, camWorld, dt, currentVisual);
      }

      const spriteScale = currentVisual.coreScale * (1 + beatPulse * 0.24);
      if (hasLeft && leftSprite) {
        leftSprite.position.copy(leftWorld);
        leftSprite.scale.setScalar(spriteScale);
        leftSprite.material.opacity = Math.min(1, currentVisual.opacity * 0.92);
      }
      if (hasRight && rightSprite) {
        rightSprite.position.copy(rightWorld);
        rightSprite.scale.setScalar(spriteScale);
        rightSprite.material.opacity = Math.min(1, currentVisual.opacity * 0.92);
      }

      if (sparkles) {
        const fallbackOrigin = hasLeft ? leftWorld : rightWorld;
        sparkles.update(
          hasLeft ? leftWorld : fallbackOrigin,
          hasRight ? rightWorld : fallbackOrigin,
          leftSpeed,
          rightSpeed,
          dt,
          currentVisual
        );
      }

      if (hasLeft) prevLeftWorld.copy(leftWorld);
      if (hasRight) prevRightWorld.copy(rightWorld);
      hasPrevSample = true;
    },
    dispose(scene) {
      if (scene) {
        scene.remove(group);
      }
      leftRibbon?.dispose();
      rightRibbon?.dispose();
      leftSprite?.material.dispose();
      rightSprite?.material.dispose();
      sparkles?.dispose();
      ribbonTexture?.dispose();
    },
  };
}
