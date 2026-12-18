import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';
import greetArt from './mascot-sun-streak-greet.webp';
import retryArt from './mascot-sun-encourage-retry.webp';

type Point = [number, number];
type Pose = 'greet' | 'retry';
type FacePart = {
  name: 'left-eye' | 'right-eye' | 'smile';
  center: Point;
  donor: Point;
  size: Point;
};
type PoseArt = {
  url: string;
  marker: string;
  wrist: Point;
  hand: Point[];
  angles: Array<[number, number]>;
  face: FacePart[];
};

const poses: Record<Pose, PoseArt> = {
  greet: {
    url: greetArt, marker: 'sun-streak-greet',
    // Rooted near the elbow/cuff, so the mitten leads and the sleeve follows.
    wrist: [199, 198],
    hand: [[189, 198], [195, 185], [203, 176], [198, 164], [200, 150], [212, 141], [224, 137],
      [232, 143], [248, 138], [257, 145], [255, 170], [239, 188], [227, 204], [209, 220], [190, 216]],
    angles: [[0, 0], [8, 1.8], [20, -11], [32, 6], [43, -4], [54, 2], [66, 0], [71, 0]],
    face: [
      { name: 'left-eye', center: [106, 122], donor: [107, 139], size: [11, 13] },
      { name: 'right-eye', center: [162, 122], donor: [164, 138], size: [11, 13] },
      { name: 'smile', center: [135, 137], donor: [136, 115], size: [16, 8] },
    ],
  },
  retry: {
    url: retryArt, marker: 'sun-encourage-retry',
    wrist: [198, 199],
    hand: [[187, 206], [194, 190], [204, 175], [202, 160], [212, 143], [230, 138],
      [249, 144], [248, 178], [230, 205], [214, 218], [196, 218]],
    // A single quiet lift with a short hold, not a repeated punching action.
    angles: [[0, 0], [12, 2], [29, -10], [39, -9], [55, -1], [67, 0], [71, 0]],
    face: [
      { name: 'left-eye', center: [111, 125], donor: [116, 141], size: [15, 9] },
      { name: 'right-eye', center: [173, 111], donor: [173, 127], size: [13, 9] },
      { name: 'smile', center: [147, 138], donor: [143, 117], size: [17, 15] },
    ],
  },
};

const point = (...k: number[]) => ({ a: 0, k });
const scalar = (k: number) => ({ a: 0, k });
const pointShape = (points: Point[]) => ({
  a: 0,
  k: { v: points, i: points.map(() => [0, 0]), o: points.map(() => [0, 0]), c: true },
});

const ball = ([x, y]: Point, [rx, ry]: Point) => {
  const bx = rx * .55228475;
  const by = ry * .55228475;
  return { a: 0, k: {
    v: [[x + rx, y], [x, y + ry], [x - rx, y], [x, y - ry]],
    i: [[0, -by], [bx, 0], [0, by], [-bx, 0]],
    o: [[0, by], [-bx, 0], [0, -by], [bx, 0]], c: true,
  } };
};
const eased = (values: Array<[number, number[]]>) => ({
  a: 1,
  k: values.map(([t, s]) => ({ t, s, i: { x: [.42], y: [1] }, o: { x: [.27], y: [0] } })),
});

function animationFor(art: PoseArt) {
  const [x, y] = art.wrist;
  const imageLayer = (ind: number, nm: string) => ({
    ty: 2, ind, refId: 'sun-art', nm, ln: art.marker + '-' + ind, ip: 0, op: 72, st: 0, sr: 1, hasMask: true,
  });
  const mask = (mode: 'a' | 's', points: Point[]) => ({
    inv: false, mode, pt: pointShape(points), o: scalar(100), x: scalar(0),
  });
  const angles = art.angles.map(([t, rotation]) => ({
    t, s: [rotation], i: { x: [0.42], y: [1] }, o: { x: [0.27], y: [0] },
  }));
  // Reuse a tiny matching felt patch under each moving feature, rather than
  // distorting the whole face or introducing extra image downloads.
  const facialLayers = art.face.flatMap(({ name, center, donor, size }, idx) => {
    const smile = name === 'smile';
    const isGreeting = art.marker === 'sun-streak-greet';
    // A smile leads the wave; the blink is brief and lands on the release.
    const active = smile ? (isGreeting ? [5, 12, 22, 57, 65] : [10, 16, 32, 55, 64])
      : (isGreeting ? [30, 33, 37, 42, 44]
        : name === 'left-eye' ? [14, 19, 29, 42, 49] : [16, 21, 31, 44, 51]);
    const [start, fade, peak, rest, end] = active;
    const [cx, cy] = center;
    const smilingEye = !smile && !isGreeting;
    // Keep the original drawn crescents: the cheek lift only raises, curls,
    // and releases them, never substituting an open-eye frame.
    const rotate = smile && !isGreeting ? -3 : smilingEye ? (name === 'left-eye' ? -4 : 4) : 0;
    const lift = smile ? 1.1 : smilingEye ? 3.3 : 0;
    const cover: Point = smilingEye && name === 'left-eye' ? [size[0] + 2.4, size[1] + 1.8] : size;
    const scale = smile
      ? (isGreeting ? [114, 130, 100] : [109, 110, 100])
      : (isGreeting ? [104, 11, 100] : [108, 74, 100]);
    const opacity = eased([[0, [0]], [start, [0]], [fade, [100]], [rest, [100]], [end, [0]], [71, [0]]]);
    const activeScale = eased([[0, [100, 100, 100]], [fade, [100, 100, 100]], [peak, scale],
      [rest, [100, 100, 100]], [71, [100, 100, 100]]]);
    const layer = imageLayer(3 + idx * 2, name);
    const patch = mask('a', []);
    return [
      {
        ...layer,
        ln: art.marker + '-' + name,
        masksProperties: [{ ...patch, pt: ball(center, size) }],
        ks: { a: point(cx, cy, 0), p: eased([[0, [cx, cy, 0]], [fade, [cx, cy, 0]], [peak, [cx + (smile || smilingEye ? 0 : 1), cy - lift, 0]],
          [rest, [cx, cy, 0]], [71, [cx, cy, 0]]]), r: eased([[0, [0]], [fade, [0]], [peak, [rotate]],
          [rest, [0]], [71, [0]]]), s: activeScale, o: opacity },
      },
      {
        ...imageLayer(4 + idx * 2, name + ' background'),
        masksProperties: [{ ...patch, pt: ball(donor, cover) }],
        ks: { a: point(...donor, 0), p: point(cx, cy, 0), r: scalar(0), s: point(100, 100, 100), o: opacity },
      },
    ];
  });
  return {
    v: '5.13.0', fr: 30, ip: 0, op: 72, w: 280, h: 280, nm: art.marker,
    assets: [{ id: 'sun-art', w: 280, h: 280, u: '', p: art.url, e: 1 }],
    layers: [
      ...facialLayers,
      {
        ...imageLayer(1, 'Animated hand'),
        masksProperties: [mask('a', art.hand)],
        ks: { a: point(x, y, 0), p: point(x, y, 0), r: { a: 1, k: angles }, s: point(100, 100, 100), o: scalar(100) },
      },
      {
        ...imageLayer(2, 'Stationary face and body'),
        masksProperties: [
          mask('a', [[0, 0], [280, 0], [280, 280], [0, 280]]),
          mask('s', art.hand.map(([u, v]) => {
            // Keep a small fixed hinge where the rotating sleeve meets the body.
            const cuffOverlap = Math.hypot(u - x, v - y) < 30 ? .72 : .97;
            return [x + (u - x) * cuffOverlap, y + (v - y) * cuffOverlap];
          })),
        ],
        ks: { a: point(0, 0, 0), p: point(0, 0, 0), r: scalar(0), s: point(100, 100, 100), o: scalar(100) },
      },
    ],
  };
}

export function SunCoachMascot({ pose, className, still = false }: {
  pose: Pose;
  className: string;
  still?: boolean;
}) {
  const art = poses[pose];
  const target = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const element = target.current;
    if (!element || still) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    let stopped = false;
    let played = false;
    let animation: AnimationItem | undefined;
    const stop = () => {
      stopped = true;
      element.removeAttribute('data-lottie-ready');
      animation?.destroy();
      animation = undefined;
    };
    const onChange = () => { if (motion.matches) stop(); };
    motion.addEventListener('change', onChange);
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || stopped) return;
      observer.disconnect();
      const image = new Image();
      image.src = art.url;
      void Promise.all([import('lottie-web/build/player/lottie_light'), image.decode()])
        .then(([{ default: player }]) => {
          if (stopped || motion.matches) return;
          animation = player.loadAnimation({
            container: element, renderer: 'svg', animationData: animationFor(art), loop: false, autoplay: false,
          });
          animation.addEventListener('DOMLoaded', () => {
            if (stopped || played || motion.matches) return;
            played = true;
            animation?.goToAndPlay(0, true);
          });
          animation.addEventListener('drawnFrame', () => {
            if (!stopped && played) element.dataset.lottieReady = 'true';
          });
          animation.addEventListener('complete', stop);
          animation.addEventListener('data_failed', stop);
        }).catch(stop);
    }, { threshold: .35 });
    observer.observe(element);
    return () => { observer.disconnect(); stop(); motion.removeEventListener('change', onChange); };
  }, [art, still]);

  return (
    <span data-testid={`mascot-${art.marker}`} aria-hidden="true"
      className={`group/sun-pose pointer-events-none relative block shrink-0 ${className}`}>
      <img src={art.url} width={280} height={280} alt="" decoding="async" draggable={false}
        className="absolute inset-0 size-full object-contain group-has-[[data-lottie-ready]]/sun-pose:invisible motion-reduce:!visible" />
      {!still && <span ref={target} className="absolute inset-0 overflow-hidden motion-reduce:hidden" />}
    </span>
  );
}
