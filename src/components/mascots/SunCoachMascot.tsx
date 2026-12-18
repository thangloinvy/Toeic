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
    wrist: [216, 177],
    hand: [[197, 164], [200, 150], [212, 141], [224, 137], [232, 143], [248, 138], [257, 145], [255, 170], [239, 188], [221, 184], [208, 177]],
    angles: [[0, 0], [7, -8], [14, 5], [21, -5], [27, 3], [35, 0]],
    face: [
      { name: 'left-eye', center: [106, 122], donor: [107, 139], size: [11, 13] },
      { name: 'right-eye', center: [162, 122], donor: [164, 138], size: [11, 13] },
      { name: 'smile', center: [135, 137], donor: [136, 115], size: [16, 8] },
    ],
  },
  retry: {
    url: retryArt, marker: 'sun-encourage-retry',
    wrist: [220, 179],
    hand: [[202, 160], [212, 143], [230, 138], [249, 144], [248, 178], [226, 186], [208, 176]],
    angles: [[0, 0], [10, -7], [18, 4], [26, 0], [35, 0]],
    face: [
      { name: 'left-eye', center: [111, 125], donor: [119, 139], size: [15, 9] },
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
    ty: 2, ind, refId: 'sun-art', nm, ln: art.marker + '-' + ind, ip: 0, op: 36, st: 0, sr: 1, hasMask: true,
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
    const active = smile ? [18, 20, 26, 30, 32] : [10, 12, 15, 18, 21];
    const [start, fade, peak, rest, end] = active;
    const [cx, cy] = center;
    const rotate = smile && !isGreeting ? -2 : 0;
    const scale = smile
      ? (isGreeting ? [110, 127, 100] : [107, 106, 100])
      : (isGreeting ? [110, 15, 100] : [101, 45, 100]);
    const opacity = eased([[0, [0]], [start, [0]], [fade, [100]], [rest, [100]], [end, [0]], [35, [0]]]);
    const activeScale = eased([[0, [100, 100, 100]], [fade, [100, 100, 100]], [peak, scale],
      [rest, [100, 100, 100]], [35, [100, 100, 100]]]);
    const layer = imageLayer(3 + idx * 2, name);
    const patch = mask('a', []);
    return [
      {
        ...layer,
        ln: art.marker + '-' + name,
        masksProperties: [{ ...patch, pt: ball(center, size) }],
        ks: { a: point(cx, cy, 0), p: point(cx, cy, 0), r: eased([[0, [0]], [fade, [0]], [peak, [rotate]],
          [rest, [0]], [35, [0]]]), s: activeScale, o: opacity },
      },
      {
        ...imageLayer(4 + idx * 2, name + ' background'),
        masksProperties: [{ ...patch, pt: ball(donor, size) }],
        ks: { a: point(...donor, 0), p: point(cx, cy, 0), r: scalar(0), s: point(100, 100, 100), o: opacity },
      },
    ];
  });
  return {
    v: '5.13.0', fr: 30, ip: 0, op: 36, w: 280, h: 280, nm: art.marker,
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
          mask('s', art.hand.map(([u, v]) => [x + (u - x) * .965, y + (v - y) * .965])),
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
