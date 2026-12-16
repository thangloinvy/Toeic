import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  VRM,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from '@pixiv/three-vrm';
import type {
  AuditionDanceState,
  AuditionGrade,
  AuditionGraphicsQuality,
} from '../../../utils/vocabAuditionEngine';
import {
  applyVrmAuditionDance,
  applyVrmAuditionExpressions,
} from '../../../utils/vrmDanceChoreography';

interface Audition3DStageProps {
  quality: AuditionGraphicsQuality;
  accentHex: string;
  secondaryHex: string;
  playerName: string;
  playerAvatarUrl: string;
  rivalName?: string | null;
  rivalAvatarUrl?: string | null;
  playerDanceState: AuditionDanceState;
  rivalDanceState?: AuditionDanceState;
  isFever: boolean;
  combo: number;
  getBeatFloat: () => number;
  getBeatPulse: () => number;
  hitBurstNonce: number;
  lastGrade: AuditionGrade | null;
  isCustomUpload?: boolean;
  onCustomAvatarStatus?: (msg: string, isError?: boolean) => void;
}

interface LoadedDancerActor {
  vrm: VRM | null;
  root: THREE.Object3D;
  initialHipsY: number;
  mixer: THREE.AnimationMixer | null;
  wingsGroup: THREE.Group;
  haloMesh: THREE.Mesh;
}

function createHaloAndWings(trimColor: string): {
  wingsGroup: THREE.Group;
  haloMesh: THREE.Mesh;
} {
  const haloMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.56, 36),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    })
  );
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.015;

  // Stylized multi-feather luminous holographic Audition wings
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(0, 0.14, -0.14);

  const featherMat = new THREE.MeshBasicMaterial({
    color: trimColor,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const buildWingSide = (side: -1 | 1) => {
    const sideGroup = new THREE.Group();
    const layers = [
      { w: 0.56, h: 0.18, x: 0.34, y: 0.24, rz: 0.42 },
      { w: 0.48, h: 0.15, x: 0.3, y: 0.08, rz: 0.2 },
      { w: 0.36, h: 0.12, x: 0.24, y: -0.06, rz: -0.04 },
    ];
    for (const l of layers) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.h), featherMat);
      mesh.position.set(side * l.x, l.y, -0.02);
      mesh.rotation.y = side * -0.32;
      mesh.rotation.z = side * l.rz;
      sideGroup.add(mesh);
    }
    return sideGroup;
  };

  wingsGroup.add(buildWingSide(-1), buildWingSide(1));
  wingsGroup.scale.setScalar(0.01);

  return { wingsGroup, haloMesh };
}

function createVrmLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  return loader;
}

function disposeLoadedActor(
  scene: THREE.Scene | null,
  actor: LoadedDancerActor | null
): void {
  if (!actor) return;
  actor.mixer?.stopAllAction();
  if (scene) {
    scene.remove(actor.root);
    scene.remove(actor.haloMesh);
  }
  actor.haloMesh.geometry.dispose();
  (actor.haloMesh.material as THREE.Material).dispose();
  actor.wingsGroup.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
    const m = (obj as THREE.Mesh).material;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else if (m) m.dispose();
  });
  if (actor.vrm) {
    VRMUtils.deepDispose(actor.vrm.scene);
  }
}

async function loadDancerActorIntoScene(params: {
  url: string;
  xPos: number;
  zPos: number;
  trimColor: string;
  castShadow: boolean;
}): Promise<LoadedDancerActor> {
  const { url, xPos, zPos, trimColor, castShadow } = params;
  const loader = createVrmLoader();

  const gltf = await loader.loadAsync(url);
  const vrm = (gltf.userData?.vrm as VRM | undefined) ?? null;

  const { wingsGroup, haloMesh } = createHaloAndWings(trimColor);
  haloMesh.position.x = xPos;
  haloMesh.position.z = zPos;

  if (vrm) {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.frustumCulled = false;
        (obj as THREE.Mesh).castShadow = castShadow;
      }
    });

    const box = new THREE.Box3().setFromObject(vrm.scene);
    const rawHeight = Math.max(0.2, box.max.y - box.min.y);
    const scale = 1.65 / rawHeight;
    vrm.scene.scale.setScalar(scale);

    vrm.scene.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(vrm.scene);
    vrm.scene.position.set(xPos, -scaledBox.min.y, zPos);

    const hipsNode = vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Hips);
    const initialHipsY = hipsNode ? hipsNode.position.y : 0.92;

    // Attach holographic Audition wings to UpperChest/Chest so they dance with the idol
    const attachBone =
      vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.UpperChest) ??
      vrm.humanoid?.getNormalizedBoneNode(VRMHumanBoneName.Chest) ??
      vrm.scene;
    attachBone.add(wingsGroup);

    return {
      vrm,
      root: vrm.scene,
      initialHipsY,
      mixer: null,
      wingsGroup,
      haloMesh,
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
  const box = new THREE.Box3().setFromObject(model);
  const rawHeight = Math.max(0.2, box.max.y - box.min.y);
  model.scale.setScalar(1.65 / rawHeight);
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  model.position.set(xPos, -scaledBox.min.y, zPos);
  model.add(wingsGroup);

  let mixer: THREE.AnimationMixer | null = null;
  if (gltf.animations && gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(model);
    mixer.clipAction(gltf.animations[0]).play();
  }

  return {
    vrm: null,
    root: model,
    initialHipsY: 0,
    mixer,
    wingsGroup,
    haloMesh,
  };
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
}) => {
  return (
    <div className="relative w-full h-full overflow-hidden rounded-2xl bg-gradient-to-b from-[#080d22] via-[#13123a] to-[#0b1024] border border-white/10 flex flex-col justify-between p-4">
      <div
        className="absolute inset-0 opacity-30 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 50% 65%, ${accentHex}44, transparent 60%), radial-gradient(circle at 20% 25%, ${secondaryHex}33, transparent 45%)`,
        }}
      />
      <div className="relative z-10 flex items-end justify-center gap-1 h-16 mt-6">
        {Array.from({ length: 16 }).map((_, idx) => {
          const pct = 35 + ((idx * 19 + combo * 11) % 60);
          return (
            <div
              key={idx}
              className="w-2.5 rounded-t-md transition-all duration-150"
              style={{
                height: `${pct}%`,
                background: idx % 2 === 0 ? accentHex : secondaryHex,
                opacity: isFever ? 0.9 : 0.55,
              }}
            />
          );
        })}
      </div>

      <div className="relative z-10 flex items-end justify-center gap-12 pb-3">
        <div className="flex flex-col items-center gap-1.5">
          <div
            className={`w-16 h-24 rounded-2xl border-2 flex items-center justify-center text-2xl font-black transition-transform duration-150 ${
              playerDanceState === 'miss'
                ? 'translate-y-2 rotate-6 opacity-60'
                : playerDanceState === 'perfect' || playerDanceState === 'fever'
                  ? '-translate-y-3 scale-110'
                  : '-translate-y-1'
            }`}
            style={{
              borderColor: accentHex,
              background: `${accentHex}26`,
              color: '#fff',
              boxShadow: `0 0 28px ${accentHex}66`,
            }}
          >
            ♪
          </div>
          <span className="px-2 py-0.5 rounded-full bg-black/60 border border-white/15 text-[11px] font-bold text-white">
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
                borderColor: secondaryHex,
                background: `${secondaryHex}26`,
                color: '#fff',
                boxShadow: `0 0 28px ${secondaryHex}66`,
              }}
            >
              ★
            </div>
            <span className="px-2 py-0.5 rounded-full bg-black/60 border border-white/15 text-[11px] font-bold text-white">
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
    rivalName,
    rivalAvatarUrl,
    playerDanceState,
    rivalDanceState = 'groove',
    isFever,
    combo,
    getBeatFloat,
    getBeatPulse,
    hitBurstNonce,
    isCustomUpload = false,
    onCustomAvatarStatus,
  } = props;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [sceneGeneration, setSceneGeneration] = useState(0);

  const liveRef = useRef({
    playerDanceState,
    rivalDanceState,
    isFever,
    combo,
    getBeatFloat,
    getBeatPulse,
  });
  liveRef.current = {
    playerDanceState,
    rivalDanceState,
    isFever,
    combo,
    getBeatFloat,
    getBeatPulse,
  };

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
  }>({
    scene: null,
    playerActor: null,
    rivalActor: null,
  });

  // 1. Mount & manage Three.js Audition Club Stage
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.3));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = quality === 'high';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090d24');
    scene.fog = new THREE.FogExp2('#090d24', 0.048);

    const hasRival = Boolean(rivalName);
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    camera.position.set(0, 1.38, hasRival ? 3.65 : 2.95);

    // Bright Anime Idol Key + Hemisphere Fill + Neon Rim Stage Lighting
    scene.add(new THREE.HemisphereLight('#f0f9ff', '#312e81', 1.25));
    const frontKey = new THREE.DirectionalLight('#ffffff', 1.95);
    frontKey.position.set(1.3, 3.3, 4.8);
    frontKey.castShadow = quality === 'high';
    scene.add(frontKey);

    const rimLeft = new THREE.PointLight(accentHex, 4.2, 15);
    rimLeft.position.set(-2.3, 2.5, -1.6);
    scene.add(rimLeft);

    const rimRight = new THREE.PointLight(secondaryHex, 4.2, 15);
    rimRight.position.set(2.3, 2.5, -1.6);
    scene.add(rimRight);

    // Glossy Audition Dancefloor + Stage Ring
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 7.6, 0.2, 48),
      new THREE.MeshStandardMaterial({
        color: '#0e1535',
        roughness: 0.22,
        metalness: 0.72,
      })
    );
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);

    const stageRingMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.72,
    });
    const stageRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.032, 10, 64), stageRingMat);
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = 0.01;
    scene.add(stageRing);

    const grid = new THREE.GridHelper(14, 20, accentHex, '#1e293b');
    grid.position.y = 0.005;
    scene.add(grid);

    // 16-bar 3D Neon LED Equalizer Wall
    const eqBars: THREE.Mesh[] = [];
    const eqGroup = new THREE.Group();
    eqGroup.position.set(0, 0, -4.0);
    for (let i = 0; i < 16; i++) {
      const barColor = i % 2 === 0 ? accentHex : secondaryHex;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 1, 0.16),
        new THREE.MeshStandardMaterial({
          color: barColor,
          emissive: barColor,
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      );
      bar.position.set((i - 7.5) * 0.5, 0.5, 0);
      eqBars.push(bar);
      eqGroup.add(bar);
    }
    scene.add(eqGroup);

    // Volumetric Sweeping Spotlight Cones
    const beamGeo = new THREE.CylinderGeometry(0.12, 1.45, 7, 20, 1, true);
    const buildBeam = (color: string, x: number) => {
      const mesh = new THREE.Mesh(
        beamGeo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: quality === 'high' ? 0.12 : 0.07,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      mesh.position.set(x, 3.4, -0.5);
      return mesh;
    };
    const beamLeft = buildBeam(accentHex, -1.9);
    const beamRight = buildBeam(secondaryHex, 1.9);
    scene.add(beamLeft, beamRight);

    // Floating Stage Sparkles
    const particleCount = quality === 'high' ? 140 : 60;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 9;
      pPositions[i * 3 + 1] = 0.25 + Math.random() * 4.2;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 6.5;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: '#ffffff',
        size: 0.05,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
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
    const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.6, 32), burstMat);
    burstRing.rotation.x = -Math.PI / 2;
    burstRing.position.y = 0.03;
    scene.add(burstRing);

    stageRef.current = {
      scene,
      playerActor: null,
      rivalActor: null,
    };
    setSceneGeneration((g) => g + 1);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastMs = performance.now();
    let elapsedTotal = 0;

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      elapsedTotal += dt;

      const snap = liveRef.current;
      const beat = snap.getBeatFloat();
      const pulse = snap.getBeatPulse();

      stageRing.scale.setScalar(1 + pulse * 0.07);
      stageRingMat.opacity = 0.48 + pulse * 0.4;
      rimLeft.intensity = 3.2 + pulse * (snap.isFever ? 6.0 : 3.0);
      rimRight.intensity = 3.2 + (1 - pulse) * 3.0;

      for (let i = 0; i < eqBars.length; i++) {
        const wave = Math.abs(Math.sin(beat * 1.4 + i * 0.55));
        const scaleY = 0.8 + wave * (snap.isFever ? 3.2 : 2.1) + pulse * 0.9;
        eqBars[i].scale.y = scaleY;
        eqBars[i].position.y = scaleY / 2;
      }

      beamLeft.rotation.z = Math.sin(beat * 0.6) * 0.25;
      beamRight.rotation.z = -Math.sin(beat * 0.6 + 1.1) * 0.25;
      particles.rotation.y += dt * (snap.isFever ? 0.32 : 0.12);

      const playerActor = stageRef.current.playerActor;
      if (burstRef.current > 0.01) {
        burstRef.current *= 0.88;
        const spread = 1 + (1 - burstRef.current) * 3.0;
        burstRing.scale.setScalar(spread);
        burstRing.position.x = playerActor ? playerActor.root.position.x : 0;
        burstRing.position.z = playerActor ? playerActor.root.position.z : 0;
        burstMat.opacity = burstRef.current * 0.85;
      } else {
        burstMat.opacity = 0;
      }

      const wingTarget = snap.isFever || snap.combo >= 3 ? 1 + pulse * 0.14 : 0.01;
      const updateActor = (
        actor: LoadedDancerActor | null,
        state: AuditionDanceState,
        phaseOffset: number
      ) => {
        if (!actor) return;
        actor.wingsGroup.scale.lerp(
          new THREE.Vector3(wingTarget, wingTarget, wingTarget),
          0.12
        );
        actor.haloMesh.scale.setScalar(1 + pulse * 0.12);

        if (actor.vrm) {
          applyVrmAuditionDance({
            vrm: actor.vrm,
            initialHipsY: actor.initialHipsY,
            state,
            beatFloat: beat,
            dt,
            phaseOffset,
          });
          applyVrmAuditionExpressions({
            vrm: actor.vrm,
            state,
            timeSec: elapsedTotal + phaseOffset,
            beatFloat: beat,
          });
          actor.vrm.update(dt);
        } else if (actor.mixer) {
          actor.mixer.update(dt * (snap.isFever ? 1.18 : 1));
        } else {
          actor.root.position.y = pulse * 0.07;
        }
      };

      updateActor(stageRef.current.playerActor, snap.playerDanceState, 0);
      updateActor(stageRef.current.rivalActor, snap.rivalDanceState, Math.PI * 0.35);

      // Cinematic Audition Hero Framing Camera
      const baseZ = hasRival ? 3.7 : 2.98;
      const feverZoom = snap.isFever || snap.playerDanceState === 'perfect' ? -0.38 : 0;
      camera.position.x = Math.sin(beat * 0.2) * 0.48;
      camera.position.y = 1.34 + Math.cos(beat * 0.16) * 0.08;
      camera.position.z += (baseZ + feverZoom - camera.position.z) * 0.06;
      camera.lookAt(0, 0.94, 0);

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      disposeLoadedActor(scene, stageRef.current.playerActor);
      disposeLoadedActor(scene, stageRef.current.rivalActor);
      stageRef.current = { scene: null, playerActor: null, rivalActor: null };

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [quality, accentHex, secondaryHex, rivalName]);

  // 2. Load real VRM anime idols (built-in CC0 Vita/Shibu/Victoria or user-uploaded .vrm/.glb)
  useEffect(() => {
    if (quality === 'lite_2d') return;
    const scene = stageRef.current.scene;
    if (!scene) return;

    let cancelled = false;
    setLoadingModels(true);

    const hasRival = Boolean(rivalName && rivalAvatarUrl);
    const playerX = hasRival ? -0.68 : 0;
    const playerZ = hasRival ? 0.18 : 0.15;

    Promise.all([
      loadDancerActorIntoScene({
        url: playerAvatarUrl,
        xPos: playerX,
        zPos: playerZ,
        trimColor: '#fde047',
        castShadow: quality === 'high',
      }),
      hasRival && rivalAvatarUrl
        ? loadDancerActorIntoScene({
            url: rivalAvatarUrl,
            xPos: 0.68,
            zPos: -0.14,
            trimColor: '#38bdf8',
            castShadow: quality === 'high',
          }).catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([nextPlayer, nextRival]) => {
        if (cancelled) {
          disposeLoadedActor(null, nextPlayer);
          disposeLoadedActor(null, nextRival);
          return;
        }
        disposeLoadedActor(scene, stageRef.current.playerActor);
        disposeLoadedActor(scene, stageRef.current.rivalActor);

        scene.add(nextPlayer.root, nextPlayer.haloMesh);
        if (nextRival) {
          scene.add(nextRival.root, nextRival.haloMesh);
        }
        stageRef.current.playerActor = nextPlayer;
        stageRef.current.rivalActor = nextRival;
        setLoadingModels(false);

        if (isCustomUpload) {
          onCustomAvatarStatus?.(
            nextPlayer.vrm
              ? 'Đã nạp thành công nhân vật Anime VRM (hỗ trợ biểu cảm & SpringBone tóc/váy)!'
              : nextPlayer.mixer
                ? 'Đã nạp nhân vật 3D (.glb) kèm chuyển động sẵn có!'
                : 'Đã nạp nhân vật 3D (.glb tĩnh) lên sân khấu.',
            false
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setLoadingModels(false);
        if (isCustomUpload) {
          onCustomAvatarStatus?.(
            'Không đọc được file .vrm/.glb này. Hãy thử lại bằng file VRM/GLB hợp lệ.',
            true
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    quality,
    playerAvatarUrl,
    rivalName,
    rivalAvatarUrl,
    isCustomUpload,
    onCustomAvatarStatus,
    sceneGeneration,
  ]);

  if (quality === 'lite_2d' || webglFailed) {
    return <LiteNeonStage2D {...props} />;
  }

  return (
    <div className="relative w-full h-full overflow-hidden rounded-2xl bg-[#090d24] border border-white/15">
      <div
        ref={containerRef}
        className="w-full h-full"
        aria-label="Sân khấu Audition 3D"
      />
      {loadingModels ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#090d24]/60 backdrop-blur-xs">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-950/90 border border-cyan-400/40 px-4 py-2 text-xs font-bold text-cyan-200 shadow-lg">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-cyan-300 border-t-transparent animate-spin" />
            <span>Đang gọi vũ công Anime 3D lên sân khấu...</span>
          </div>
        </div>
      ) : null}
    </div>
  );
};
