import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {
  AuditionDanceState,
  AuditionGrade,
  AuditionGraphicsQuality,
} from '../../../utils/vocabAuditionEngine';

interface Audition3DStageProps {
  quality: AuditionGraphicsQuality;
  accentHex: string;
  secondaryHex: string;
  playerName: string;
  rivalName?: string | null;
  playerDanceState: AuditionDanceState;
  rivalDanceState?: AuditionDanceState;
  isFever: boolean;
  combo: number;
  getBeatFloat: () => number;
  getBeatPulse: () => number;
  hitBurstNonce: number;
  lastGrade: AuditionGrade | null;
  customAvatarUrl?: string | null;
  onCustomAvatarStatus?: (msg: string, isError?: boolean) => void;
}

interface DancerRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  wingsGroup: THREE.Group;
  haloMesh: THREE.Mesh;
}

function createStylizedDancerRig(params: {
  primaryColor: string;
  trimColor: string;
  skinColor?: string;
  hairColor?: string;
}): DancerRig {
  const {
    primaryColor,
    trimColor,
    skinColor = '#fde2cc',
    hairColor = '#1e1b4b',
  } = params;

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.88;
  root.add(hips);

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.55,
    metalness: 0.05,
  });
  const outfitMat = new THREE.MeshStandardMaterial({
    color: primaryColor,
    roughness: 0.35,
    metalness: 0.3,
    emissive: primaryColor,
    emissiveIntensity: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    roughness: 0.2,
    metalness: 0.45,
    emissive: trimColor,
    emissiveIntensity: 0.75,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#18181b',
    roughness: 0.45,
    metalness: 0.25,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.45,
    metalness: 0.2,
  });

  // Ground neon halo ring under dancer's feet
  const haloMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.54, 32),
    new THREE.MeshBasicMaterial({
      color: trimColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    })
  );
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.y = 0.015;
  root.add(haloMesh);

  // Pelvis / Shorts
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.26), darkMat);
  hips.add(pelvis);

  // Torso
  const torso = new THREE.Group();
  torso.position.y = 0.12;
  hips.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.26), outfitMat);
  chest.position.y = 0.24;
  chest.castShadow = true;
  torso.add(chest);

  const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.27), trimMat);
  chestStripe.position.y = 0.26;
  torso.add(chestStripe);

  // Glowing Holographic Wings (unfold during combo >= 3 or Fever)
  const wingsGroup = new THREE.Group();
  wingsGroup.position.set(0, 0.34, -0.15);
  const wingGeo = new THREE.PlaneGeometry(0.68, 0.85);
  const wingMat = new THREE.MeshBasicMaterial({
    color: trimColor,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const leftWing = new THREE.Mesh(wingGeo, wingMat);
  leftWing.position.set(-0.36, 0.1, -0.05);
  leftWing.rotation.y = 0.35;
  leftWing.rotation.z = 0.22;
  const rightWing = new THREE.Mesh(wingGeo, wingMat);
  rightWing.position.set(0.36, 0.1, -0.05);
  rightWing.rotation.y = -0.35;
  rightWing.rotation.z = -0.22;
  wingsGroup.add(leftWing, rightWing);
  wingsGroup.scale.setScalar(0.01);
  torso.add(wingsGroup);

  // Head + Stylized Hair + Audition Neon Headphones
  const head = new THREE.Group();
  head.position.y = 0.56;
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), skinMat);
  cranium.position.y = 0.2;
  cranium.castShadow = true;
  head.add(cranium);

  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.255, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hairCrown.position.y = 0.22;
  hairCrown.rotation.x = -0.18;
  head.add(hairCrown);

  // Stylized anime visor / eyes
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.06), trimMat);
  visor.position.set(0, 0.21, 0.21);
  head.add(visor);

  // Neon headphones
  const earGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.05, 16);
  const leftEar = new THREE.Mesh(earGeo, trimMat);
  leftEar.rotation.z = Math.PI / 2;
  leftEar.position.set(-0.25, 0.21, 0);
  const rightEar = new THREE.Mesh(earGeo, trimMat);
  rightEar.rotation.z = Math.PI / 2;
  rightEar.position.set(0.25, 0.21, 0);
  const headband = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.025, 8, 24, Math.PI), trimMat);
  headband.position.y = 0.22;
  head.add(leftEar, rightEar, headband);

  // Arms
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.3, 0.45, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.36, 6, 12), skinMat);
    upper.position.y = -0.22;
    upper.castShadow = true;
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 12), trimMat);
    glove.position.y = -0.45;
    shoulder.add(upper, glove);
    torso.add(shoulder);
    return shoulder;
  };
  const leftShoulder = buildArm(-1);
  const rightShoulder = buildArm(1);

  // Legs + Neon Sneakers
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.125, -0.05, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 6, 12), darkMat);
    leg.position.y = -0.34;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.13, 0.28), trimMat);
    shoe.position.set(0, -0.72, 0.05);
    hip.add(leg, shoe);
    hips.add(hip);
    return hip;
  };
  const leftHip = buildLeg(-1);
  const rightHip = buildLeg(1);

  return {
    root,
    hips,
    torso,
    head,
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
    wingsGroup,
    haloMesh,
  };
}

function animateDancerRig(
  rig: DancerRig,
  state: AuditionDanceState,
  beatFloat: number,
  phaseOffset: number,
  combo: number,
  isFever: boolean
): void {
  const t = beatFloat * Math.PI + phaseOffset;
  const bounce = Math.abs(Math.sin(t));

  if (state === 'miss') {
    rig.hips.position.y = 0.72;
    rig.torso.rotation.x = 0.32;
    rig.torso.rotation.z = Math.sin(t * 2) * 0.08;
    rig.head.rotation.x = 0.28;
    rig.leftShoulder.rotation.z = 0.35;
    rig.rightShoulder.rotation.z = -0.35;
    rig.leftShoulder.rotation.x = -0.4;
    rig.rightShoulder.rotation.x = -0.4;
    rig.leftHip.rotation.x = 0.25;
    rig.rightHip.rotation.x = -0.2;
    rig.root.rotation.y *= 0.85;
  } else if (state === 'perfect' || state === 'fever') {
    const jump = Math.pow(bounce, 0.7) * (isFever || state === 'fever' ? 0.42 : 0.28);
    rig.hips.position.y = 0.88 + jump;
    rig.root.rotation.y = Math.sin(beatFloat * Math.PI * 0.5 + phaseOffset) * 0.45;
    rig.torso.rotation.x = Math.sin(t) * 0.14;
    rig.torso.rotation.z = Math.cos(t * 0.5) * 0.16;
    rig.head.rotation.x = Math.sin(t * 2) * 0.12;
    rig.leftShoulder.rotation.z = 2.1 + Math.sin(t) * 0.45;
    rig.rightShoulder.rotation.z = -2.1 - Math.cos(t) * 0.45;
    rig.leftShoulder.rotation.x = Math.sin(t * 1.5) * 0.55;
    rig.rightShoulder.rotation.x = Math.cos(t * 1.5) * 0.55;
    rig.leftHip.rotation.x = Math.sin(t) * 0.55;
    rig.rightHip.rotation.x = -Math.sin(t) * 0.55;
  } else if (state === 'great') {
    rig.hips.position.y = 0.88 + bounce * 0.18;
    rig.root.rotation.y = Math.sin(t * 0.5) * 0.25;
    rig.torso.rotation.x = 0.05;
    rig.torso.rotation.z = Math.sin(t * 0.5) * 0.14;
    rig.head.rotation.x = Math.sin(t) * 0.1;
    rig.leftShoulder.rotation.z = 1.2 + Math.sin(t) * 0.6;
    rig.rightShoulder.rotation.z = -1.2 + Math.sin(t) * 0.6;
    rig.leftShoulder.rotation.x = Math.cos(t) * 0.35;
    rig.rightShoulder.rotation.x = -Math.cos(t) * 0.35;
    rig.leftHip.rotation.x = Math.sin(t) * 0.38;
    rig.rightHip.rotation.x = -Math.sin(t) * 0.38;
  } else {
    // idle / groove
    rig.hips.position.y = 0.88 + bounce * 0.11;
    rig.root.rotation.y = Math.sin(t * 0.35) * 0.12;
    rig.torso.rotation.x = Math.sin(t) * 0.05;
    rig.torso.rotation.z = Math.sin(t * 0.5) * 0.09;
    rig.head.rotation.x = Math.sin(t) * 0.08;
    rig.leftShoulder.rotation.z = 0.35 + Math.sin(t * 0.5) * 0.35;
    rig.rightShoulder.rotation.z = -0.35 - Math.cos(t * 0.5) * 0.35;
    rig.leftShoulder.rotation.x = Math.sin(t) * 0.22;
    rig.rightShoulder.rotation.x = -Math.sin(t) * 0.22;
    rig.leftHip.rotation.x = Math.sin(t * 0.5) * 0.22;
    rig.rightHip.rotation.x = -Math.sin(t * 0.5) * 0.22;
  }

  const targetWingScale = isFever || combo >= 3 ? 1 + bounce * 0.15 : 0.01;
  rig.wingsGroup.scale.lerp(
    new THREE.Vector3(targetWingScale, targetWingScale, targetWingScale),
    0.12
  );
  rig.haloMesh.scale.setScalar(1 + bounce * 0.12);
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
    rivalName,
    playerDanceState,
    rivalDanceState = 'groove',
    isFever,
    combo,
    getBeatFloat,
    getBeatPulse,
    hitBurstNonce,
    customAvatarUrl,
    onCustomAvatarStatus,
  } = props;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Refs synced every React render so Three.js animation loop reads fresh values without re-creating scene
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

  const avatarSlotRef = useRef<{
    scene: THREE.Scene | null;
    proceduralRig: DancerRig | null;
    customRoot: THREE.Object3D | null;
    mixer: THREE.AnimationMixer | null;
  }>({
    scene: null,
    proceduralRig: null,
    customRoot: null,
    mixer: null,
  });

  // Trigger custom avatar reload after scene re-creation when stage settings change
  const [sceneGeneration, setSceneGeneration] = useState(0);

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
    const height = Math.max(220, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.25));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = quality === 'high';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070b1d');
    scene.fog = new THREE.FogExp2('#070b1d', 0.052);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(0, 2.35, rivalName ? 5.6 : 4.8);

    // Stage lighting
    scene.add(new THREE.AmbientLight('#818cf8', 0.65));
    const keyLight = new THREE.DirectionalLight('#ffffff', 1.6);
    keyLight.position.set(3, 6, 4);
    keyLight.castShadow = quality === 'high';
    scene.add(keyLight);

    const accentPoint = new THREE.PointLight(accentHex, 4.5, 16);
    accentPoint.position.set(-2.6, 3.2, 1.5);
    scene.add(accentPoint);

    const secondaryPoint = new THREE.PointLight(secondaryHex, 4.5, 16);
    secondaryPoint.position.set(2.6, 3.2, 1.5);
    scene.add(secondaryPoint);

    // Dancefloor & Neon Grid Ring
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0b1129',
      roughness: 0.25,
      metalness: 0.72,
    });
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.2, 48), floorMat);
    floor.position.y = -0.1;
    floor.receiveShadow = true;
    scene.add(floor);

    const stageRingMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.65,
    });
    const stageRing = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.035, 10, 64), stageRingMat);
    stageRing.rotation.x = Math.PI / 2;
    stageRing.position.y = 0.01;
    scene.add(stageRing);

    const grid = new THREE.GridHelper(14, 18, accentHex, '#1e293b');
    grid.position.y = 0.005;
    scene.add(grid);

    // 16-bar 3D Neon Equalizer Backdrop
    const eqBars: THREE.Mesh[] = [];
    const eqGroup = new THREE.Group();
    eqGroup.position.set(0, 0, -4.1);
    for (let i = 0; i < 16; i++) {
      const barColor = i % 2 === 0 ? accentHex : secondaryHex;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 1, 0.18),
        new THREE.MeshStandardMaterial({
          color: barColor,
          emissive: barColor,
          emissiveIntensity: 1.15,
          roughness: 0.2,
        })
      );
      bar.position.set((i - 7.5) * 0.48, 0.5, 0);
      eqBars.push(bar);
      eqGroup.add(bar);
    }
    scene.add(eqGroup);

    // Volumetric Sweeping Spotlight Cones
    const beamGeo = new THREE.CylinderGeometry(0.12, 1.45, 7, 20, 1, true);
    const beamLeftMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: quality === 'high' ? 0.14 : 0.08,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamRightMat = new THREE.MeshBasicMaterial({
      color: secondaryHex,
      transparent: true,
      opacity: quality === 'high' ? 0.14 : 0.08,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamLeft = new THREE.Mesh(beamGeo, beamLeftMat);
    beamLeft.position.set(-2.1, 3.3, -0.4);
    const beamRight = new THREE.Mesh(beamGeo, beamRightMat);
    beamRight.position.set(2.1, 3.3, -0.4);
    scene.add(beamLeft, beamRight);

    // Floating Star Particles
    const particleCount = quality === 'high' ? 140 : 60;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.5) * 10;
      pPositions[i * 3 + 1] = 0.3 + Math.random() * 4.5;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 7;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: '#ffffff',
        size: 0.055,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(particles);

    // Burst shockwave ring on PERFECT / GREAT
    const burstMat = new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.65, 32), burstMat);
    burstRing.rotation.x = -Math.PI / 2;
    burstRing.position.y = 0.03;
    scene.add(burstRing);

    // Stylized Audition Dancers
    const playerRig = createStylizedDancerRig({
      primaryColor: accentHex,
      trimColor: '#fde047',
      hairColor: '#312e81',
    });
    playerRig.root.position.set(rivalName ? -1.15 : 0, 0, 0.25);
    scene.add(playerRig.root);

    let rivalRig: DancerRig | null = null;
    if (rivalName) {
      rivalRig = createStylizedDancerRig({
        primaryColor: secondaryHex,
        trimColor: '#38bdf8',
        hairColor: '#be185d',
      });
      rivalRig.root.position.set(1.15, 0, -0.15);
      scene.add(rivalRig.root);
    }

    avatarSlotRef.current = {
      scene,
      proceduralRig: playerRig,
      customRoot: null,
      mixer: null,
    };
    setSceneGeneration((g) => g + 1);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(320, container.clientWidth);
      const h = Math.max(220, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastClockMs = performance.now();

    const renderFrame = (nowMs: number) => {
      const dt = Math.min(0.05, (nowMs - lastClockMs) / 1000);
      lastClockMs = nowMs;

      const snap = liveRef.current;
      const beat = snap.getBeatFloat();
      const pulse = snap.getBeatPulse();

      // Equalizer & Lights react to BPM pulse
      stageRing.scale.setScalar(1 + pulse * 0.08);
      stageRingMat.opacity = 0.45 + pulse * 0.4;
      accentPoint.intensity = 3.5 + pulse * (snap.isFever ? 6.5 : 3.2);
      secondaryPoint.intensity = 3.5 + (1 - pulse) * 3.0;

      for (let i = 0; i < eqBars.length; i++) {
        const wave = Math.abs(Math.sin(beat * 1.4 + i * 0.55));
        const scaleY = 0.8 + wave * (snap.isFever ? 3.2 : 2.1) + pulse * 0.9;
        eqBars[i].scale.y = scaleY;
        eqBars[i].position.y = scaleY / 2;
      }

      beamLeft.rotation.z = Math.sin(beat * 0.6) * 0.28;
      beamRight.rotation.z = -Math.sin(beat * 0.6 + 1.1) * 0.28;
      particles.rotation.y += dt * (snap.isFever ? 0.35 : 0.14);

      // Hit shockwave burst decay
      if (burstRef.current > 0.01) {
        burstRef.current *= 0.88;
        const spread = 1 + (1 - burstRef.current) * 3.2;
        burstRing.scale.setScalar(spread);
        burstRing.position.x = playerRig.root.position.x;
        burstRing.position.z = playerRig.root.position.z;
        burstMat.opacity = burstRef.current * 0.85;
      } else {
        burstMat.opacity = 0;
      }

      // Animate dancers
      animateDancerRig(
        playerRig,
        snap.playerDanceState,
        beat,
        0,
        snap.combo,
        snap.isFever
      );
      if (rivalRig) {
        animateDancerRig(
          rivalRig,
          snap.rivalDanceState,
          beat,
          Math.PI * 0.35,
          2,
          false
        );
      }

      if (avatarSlotRef.current.customRoot) {
        if (avatarSlotRef.current.mixer) {
          avatarSlotRef.current.mixer.update(dt * (snap.isFever ? 1.2 : 1));
        } else {
          avatarSlotRef.current.customRoot.position.y = pulse * 0.08;
        }
      }

      // Smooth Audition cinematic camera sweep
      const baseZ = rivalName ? 5.65 : 4.85;
      const feverZoom = snap.isFever || snap.playerDanceState === 'perfect' ? -0.55 : 0;
      camera.position.x = Math.sin(beat * 0.22) * 0.85;
      camera.position.y = 2.15 + Math.cos(beat * 0.18) * 0.18;
      camera.position.z += (baseZ + feverZoom - camera.position.z) * 0.06;
      camera.lookAt(0, 1.15, 0);

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      avatarSlotRef.current.mixer?.stopAllAction();
      avatarSlotRef.current = { scene: null, proceduralRig: null, customRoot: null, mixer: null };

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

  // Load drop-in VRoid Studio / Adobe Mixamo .glb avatar after scene mounts or updates
  useEffect(() => {
    if (quality === 'lite_2d') return;
    const slot = avatarSlotRef.current;
    if (!slot.scene || !slot.proceduralRig) return;

    if (slot.customRoot) {
      slot.scene.remove(slot.customRoot);
      slot.customRoot = null;
      slot.mixer?.stopAllAction();
      slot.mixer = null;
    }

    if (!customAvatarUrl) {
      slot.proceduralRig.root.visible = true;
      return;
    }

    let cancelled = false;
    const loader = new GLTFLoader();
    loader.load(
      customAvatarUrl,
      (gltf) => {
        if (cancelled || !slot.scene || !slot.proceduralRig) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const height = Math.max(0.1, box.max.y - box.min.y);
        const scale = 1.85 / height;
        model.scale.setScalar(scale);

        const scaledBox = new THREE.Box3().setFromObject(model);
        model.position.set(
          slot.proceduralRig.root.position.x,
          -scaledBox.min.y,
          slot.proceduralRig.root.position.z
        );
        model.traverse((node) => {
          if ((node as THREE.Mesh).isMesh) {
            (node as THREE.Mesh).castShadow = true;
          }
        });

        slot.scene.add(model);
        slot.customRoot = model;
        slot.proceduralRig.root.visible = false;

        if (gltf.animations && gltf.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(model);
          mixer.clipAction(gltf.animations[0]).play();
          slot.mixer = mixer;
          onCustomAvatarStatus?.(
            `Đã nạp nhân vật 3D kèm ${gltf.animations.length} điệu nhảy từ file .glb!`,
            false
          );
        } else {
          onCustomAvatarStatus?.(
            'Đã nạp nhân vật 3D (.glb tĩnh) — tự đồng bộ nhún nhảy theo nhịp nhạc.',
            false
          );
        }
      },
      undefined,
      () => {
        if (!cancelled && slot.proceduralRig) {
          slot.proceduralRig.root.visible = true;
          onCustomAvatarStatus?.(
            'Không đọc được file .glb này. Hãy xuất chuẩn GLB nhị phân từ Blender / VRoid / Mixamo.',
            true
          );
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [quality, customAvatarUrl, onCustomAvatarStatus, sceneGeneration]);

  if (quality === 'lite_2d' || webglFailed) {
    return <LiteNeonStage2D {...props} />;
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden rounded-2xl bg-[#070b1d] border border-white/15"
      aria-label="Sân khấu Audition 3D"
    />
  );
};
