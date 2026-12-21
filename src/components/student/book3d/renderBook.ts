import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sceneForTitle } from './policy';
import harbor from './harbor.glb?url';
import forest from './forest.glb?url';
import mountains from './mountains.glb?url';

const models = { harbor, forest, mountains };
const { PI, sin, cos } = Math;
function ease(t: number, start: number, end: number) {
  const x = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return x * x * (3 - 2 * x);
}

function coverArt(title: string, image: HTMLImageElement | null) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#102e3a';
  ctx.fillRect(0, 0, 768, 1024);
  if (image) {
    const scale = Math.min(768 / image.naturalWidth, 1024 / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.drawImage(image, (768 - w) / 2, (1024 - h) / 2, w, h);
  } else {
    ctx.strokeStyle = ctx.fillStyle = '#ffda79';
    ctx.strokeRect(30, 30, 708, 964);
    ctx.lineWidth = 4;
    ctx.strokeRect(40, 40, 688, 944);
    ctx.textAlign = 'center';
    ctx.font = '26px "Be Vietnam Pro", sans-serif';
    ctx.fillText('F L U E N C Y   C O A C H', 384, 155);
    ctx.font = '600 72px "Lora Variable", serif';
    const lines: string[] = [];
    for (const word of title.split(/\s+/)) {
      const next = lines.length ? lines[lines.length - 1] + ' ' + word : word;
      if (!lines.length || ctx.measureText(next).width > 610) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    lines.slice(0, 5).forEach((line, i) => ctx.fillText(line, 384,
      500 + (i - (Math.min(lines.length, 5) - 1) / 2) * 92, 620));
    ctx.fillText('✦', 384, 880);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function binding(scene: T.Scene, image: T.Texture) {
  const leather = new T.MeshLambertMaterial({ color: '#102e3a' });
  const gold = new T.MeshLambertMaterial({ color: '#ffda79' });
  const red = new T.MeshLambertMaterial({ color: '#b52745' });
  const cream = new T.MeshLambertMaterial({ color: '#fff8e9' });
  const box = (parent: T.Object3D, material: T.Material, w: number, h: number, d: number,
    x: number, y: number, z = 0, segments = 1) => {
    const obj = new T.Mesh(new T.BoxGeometry(w, h, d, segments), material);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  };
  const lid = new T.Group();
  scene.add(lid);
  box(lid, leather, 3.64, .12, 4.8, 1.8, 0);
  box(lid, gold, 3.59, .014, 4.76, 1.8, -.06);
  const cover = new T.Mesh(new T.PlaneGeometry(3.55, 4.72), new T.MeshBasicMaterial({ map: image }));
  cover.rotation.x = -PI / 2;
  cover.position.set(1.8, .065, 0);
  lid.add(cover);
  box(scene, leather, 3.64, .12, 4.8, 1.8, -.435);
  box(scene, gold, 3.59, .014, 4.76, 1.8, -.375);
  const spine = box(scene, leather, .1, .87, 4.78, 0, 0);
  const ribbon = box(scene, red, .2, .018, 1.05, 0, .066, 1.82);
  const tail = box(scene, red, .2, .018, .79, 0, -.14, 2.66);
  tail.rotation.x = .55;

  // The lower block stays on the table. Eight thin leaves fan out around
  // independent hinges. Curvature goes to zero at both edges of each leaf.
  box(scene, cream, 3.48, .326, 4.61, 1.755, -.201);
  for (let i = 0; i < 5; i++) box(scene, gold, 3.48, .008, 4.616, 1.755, -.344 + i * .059);
  const pages = Array.from({ length: 9 }, (_, i) => {
    const page = box(scene, i % 2 ? cream : new T.MeshLambertMaterial({ color: '#f3e7c9' }),
      3.48, .038, 4.61, 0, 0, 0, 20);
    page.geometry.translate(1.755, 0, 0);
    const attr = page.geometry.getAttribute('position');
    const initial = attr.array.slice();
    return (t: number) => {
      const a = i === 0 ? 0 : PI * ease(t, .05 + (8 - i) * .027, .51 + (8 - i) * .024);
      const height = i * .042 - .017;
      page.position.set(-height * sin(a), height * cos(a), 0);
      page.rotation.z = a;
      for (let j = 0; j < attr.count; j++) {
        const u = (initial[j * 3] - .015) / 3.48;
        const bend = sin(PI * u);
        attr.setY(j, initial[j * 3 + 1] + bend * ((i ? -.069 : .069) * ease(t, .38, .74) - .23 * sin(a)));
      }
      attr.needsUpdate = true;
      page.geometry.computeVertexNormals();
    };
  });
  return (t: number) => {
    const open = ease(t, 0, .49);
    lid.rotation.z = PI * open;
    lid.position.set(-.435 * sin(lid.rotation.z), .435 * cos(lid.rotation.z), 0);
    spine.scale.set(1 + 3 * open, 1 - .53 * open, 1);
    spine.position.set(-.16 * sin(lid.rotation.z), -.24 * open, 0);
    ribbon.visible = tail.visible = t > .67;
    for (const update of pages) update(t);
  };
}

function release(root: T.Object3D) {
  const materials = new Set<T.Material>();
  root.traverse(child => {
    if (child instanceof T.Mesh) {
      child.geometry.dispose();
      for (const m of [child.material].flat()) materials.add(m);
    }
  });
  materials.forEach(m => {
    if (m instanceof T.MeshBasicMaterial) m.map?.dispose();
    m.dispose();
  });
}

async function readCover(url: string, signal: AbortSignal) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.src = url;
  const abort = () => img.removeAttribute('src');
  signal.addEventListener('abort', abort, { once: true });
  try {
    await img.decode();
    return img;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

// The animation is decorative. On any network, GPU or decoding failure the
// caller leaves the original, immediately usable StoryScene in place.
export async function openBook(host: HTMLElement, title: string, cover: string | null,
  canvas: HTMLCanvasElement, context: WebGL2RenderingContext, signal: AbortSignal, hybrid: boolean) {
  const [bytes, image] = await Promise.all([
    hybrid ? null : fetch(models[sceneForTitle(title)], { signal }).then(response => {
      if (!response.ok) throw Error('Missing popup');
      return response.arrayBuffer();
    }),
    // Some external covers allow <img> but refuse WebGL textures. Keep the title legible.
    cover ? readCover(cover, signal).catch(() => null) : null,
  ]);
  signal.throwIfAborted();
  // In hybrid mode the teacher’s layers take the place of the Blender cutouts.
  const cutouts = bytes ? (await new GLTFLoader().parseAsync(bytes, '')).scene : new T.Group();
  const scene = new T.Scene();
  scene.add(cutouts);
  let renderer: T.WebGLRenderer | undefined;

  try {
    signal.throwIfAborted();
    renderer = new T.WebGLRenderer({ canvas, context, alpha: true });
    const width = Math.min(1024, Math.round(host.clientWidth * Math.min(devicePixelRatio, 1.6)));
    renderer.setSize(width, Math.round(width * 9 / 16), false);
    const cam = new T.PerspectiveCamera(32, 16 / 9, .1, 50);
    const key = new T.DirectionalLight(0xffda79, 2.2);
    key.position.set(-4, 8, 4);
    scene.add(new T.HemisphereLight(0xfff4d6, 0x193e4b, 1.35), key);
    const texture = coverArt(title, image);
    const turn = binding(scene, texture);
    // Painted paper uses Blender vertex colors directly, without a metallic PBR response.
    const paper = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
    cutouts.traverse(child => {
      if (child instanceof T.Mesh) {
        child.material.dispose();
        child.material = paper;
      }
    });
    const ground = new T.Mesh(new T.PlaneGeometry(6.0, 3.35),
      new T.MeshBasicMaterial({ color: sceneForTitle(title) === 'forest' ? '#4e6c38' : '#103744' }));
    ground.rotation.x = -PI / 2;
    ground.position.set(0, .094, .1);
    scene.add(ground);

    const halo = document.createElement('canvas');
    halo.width = halo.height = 160;
    const ctx = halo.getContext('2d')!;
    const glow = ctx.createRadialGradient(80, 80, 0, 80, 80, 80);
    glow.addColorStop(0, 'rgba(255,218,121,.58)');
    glow.addColorStop(.78, 'rgba(255,218,121,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 160, 160);
    const moon = cutouts.getObjectByName('Moon');
    if (moon) {
      const glowMap = new T.CanvasTexture(halo);
      glowMap.colorSpace = T.SRGBColorSpace;
      const light = new T.Mesh(new T.PlaneGeometry(3.35, 3.35),
        new T.MeshBasicMaterial({ map: glowMap, transparent: true, depthWrite: false }));
      light.position.set(-.74, 1.98, -.05);
      moon.add(light);
    }
    const boards = cutouts.children.map(board => {
      const z = board.position.z;
      const delay = (z + 1.5) * .041;
      return (t: number) => {
        const fraction = ease(t, .63 + delay, .855 + delay);
        board.visible = fraction > .003;
        board.scale.y = .24 + .76 * fraction;
        board.rotation.x = (z < 0 ? 1 : -1) * (1 - fraction) * PI * .47;
      };
    });
    cutouts.position.y = .099;
    const paint = (t: number) => {
      if (context.isContextLost()) throw Error('Lost graphics context');
      turn(t);
      ground.visible = !hybrid && t > .67;
      ground.scale.x = ease(t, .67, .82);
      boards.forEach(update => update(t));
      const up = ease(t, .42, 1);
      const angle = .92 - .39 * up;
      // Dolly in only after the cover has cleared the frame. Keep the hybrid
      // hand-off aligned with the independently authored paper layers.
      const settle = hybrid ? 0 : ease(t, .78, 1);
      const distance = 11.6 + 2.2 * sin(t * PI) + .35 * up - .95 * settle;
      const y = .02 + .78 * ease(t, .53, .97) + 1.04 * sin(ease(t, .04, .76) * PI) - .24 * settle;
      const x = 1.8 * (1 - ease(t, .03, .53)) - .15 * settle;
      const yaw = -.16 + .28 * ease(t, 0, 1);
      cam.position.set(x + distance * cos(angle) * sin(yaw), y + distance * sin(angle),
        distance * cos(angle) * cos(yaw));
      cam.lookAt(x, y, 0);
      renderer!.render(scene, cam);
    };
    paint(0);
    host.replaceChildren(canvas);
    host.dataset.phase = 'opening';
    await animate(paint, signal);
    signal.throwIfAborted();
    // Copy in the same frame before the WebGL drawing buffer is invalidated.
    paint(1);
    const poster = document.createElement('canvas');
    poster.width = canvas.width;
    poster.height = canvas.height;
    poster.getContext('2d')!.drawImage(canvas, 0, 0);
    return poster;
  } finally {
    release(scene);
    renderer?.dispose();
  }
}

function animate(paint: (t: number) => void, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let id = 0;
    const start = performance.now();
    const abort = () => { cancelAnimationFrame(id); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    const frame = (now: number) => {
      try {
        const t = Math.max(0, (now - start - 170) / 2000);
        if (t < 1) {
          paint(t);
          id = requestAnimationFrame(frame);
          return;
        }
        resolve();
      } catch (error) {
        reject(error);
      }
      signal.removeEventListener('abort', abort);
    };
    id = requestAnimationFrame(frame);
  });
}
