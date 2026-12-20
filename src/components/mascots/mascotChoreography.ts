export type MascotChoreographyKind =
  | 'relaxed'
  | 'welcome'
  | 'peek'
  | 'avatar'
  | 'reading-shelf'
  | 'reading-next'
  | 'reading-waiting'
  | 'guide-tip'
  | 'notify'
  | 'not-found'
  | 'offline'
  | 'timeout'
  | 'milestone-receipt'
  | 'milestone-chapter'
  | 'milestone-book'
  | 'success-cheer';

export const MASCOT_CHOREOGRAPHY_KINDS: readonly MascotChoreographyKind[] = [
  'relaxed',
  'welcome',
  'peek',
  'avatar',
  'reading-shelf',
  'reading-next',
  'reading-waiting',
  'guide-tip',
  'notify',
  'not-found',
  'offline',
  'timeout',
  'milestone-receipt',
  'milestone-chapter',
  'milestone-book',
  'success-cheer',
];

type Point = [number, number];
type Rgba = [number, number, number, number];

type StaticValue<T> = { a: 0; k: T };
type Keyframe<T> = {
  t: number;
  s: T;
  i?: { x: number[]; y: number[] };
  o?: { x: number[]; y: number[] };
};
type AnimatedValue<T> = { a: 1; k: Keyframe<T>[] };
type AnimProp<T, K = T> = StaticValue<T> | AnimatedValue<K>;

interface ShapePath {
  v: Point[];
  i: Point[];
  o: Point[];
  c: boolean;
}

interface MaskDef {
  inv: boolean;
  mode: 'a' | 's';
  pt: StaticValue<ShapePath>;
  o: StaticValue<number>;
  x: StaticValue<number>;
}

interface TransformDef {
  a: AnimProp<number[]>;
  p: AnimProp<number[]>;
  s: AnimProp<number[]>;
  r: AnimProp<number, number[]>;
  o: AnimProp<number, number[]>;
}

interface ShapeTransform {
  ty: 'tr';
  a: StaticValue<Point>;
  p: StaticValue<Point>;
  s: StaticValue<Point>;
  r: StaticValue<number>;
  o: StaticValue<number>;
  sk: StaticValue<number>;
  sa: StaticValue<number>;
}

type ShapeItem =
  | { ty: 'el'; d: 1; p: StaticValue<Point>; s: StaticValue<Point> }
  | { ty: 'rc'; d: 1; p: StaticValue<Point>; s: StaticValue<Point>; r: StaticValue<number> }
  | { ty: 'sh'; ks: StaticValue<ShapePath> }
  | { ty: 'fl'; c: StaticValue<Rgba>; o: StaticValue<number>; r: 1 }
  | {
      ty: 'st';
      c: StaticValue<Rgba>;
      o: StaticValue<number>;
      w: StaticValue<number>;
      lc: 2;
      lj: 2;
      d?: Array<{ n: 'd' | 'g'; nm: string; v: StaticValue<number> }>;
    }
  | { ty: 'gr'; nm: string; it: ShapeItem[] }
  | ShapeTransform;

export interface LottieLayer {
  ddd: 0;
  ty: 2 | 4;
  ind: number;
  nm: string;
  ln?: string;
  refId?: string;
  ip: number;
  op: number;
  st: number;
  sr: 1;
  hasMask?: boolean;
  masksProperties?: MaskDef[];
  shapes?: ShapeItem[];
  ks: TransformDef;
}

export interface LottieAnimationData {
  v: '5.13.0';
  fr: 30;
  ip: 0;
  op: number;
  w: number;
  h: number;
  nm: string;
  ddd: 0;
  markers: Array<{ tm: number; cm: string; dr: number }>;
  assets: Array<{ id: string; w: number; h: number; u: string; p: string; e: 1 }>;
  layers: LottieLayer[];
}

interface BlinkSpec {
  id: string;
  center: Point;
  donor: Point;
  size: Point;
  start: number;
  end: number;
  isSmile?: boolean;
}

interface PartSpec {
  id: string;
  pivot: Point;
  outline: Point[];
  subOverlap?: number;
  rotation?: Array<[number, number]>;
  offset?: Array<[number, number, number]>;
  subtractFromBody?: boolean;
}

const EASE_IN = { x: [0.42], y: [1] };
const EASE_OUT = { x: [0.27], y: [0] };

const fixedNum = (k: number): StaticValue<number> => ({ a: 0, k });
const fixedVec = (x: number, y: number, z = 0): StaticValue<number[]> => ({ a: 0, k: [x, y, z] });

function keys1D(rows: Array<[number, number]>): AnimatedValue<number[]> {
  return {
    a: 1,
    k: rows.map(([t, v], idx) =>
      idx === rows.length - 1 ? { t, s: [v] } : { t, s: [v], i: EASE_IN, o: EASE_OUT },
    ),
  };
}

function keysVec(rows: Array<[number, number, number, number?]>): AnimatedValue<number[]> {
  return {
    a: 1,
    k: rows.map(([t, x, y, z = 0], idx) =>
      idx === rows.length - 1
        ? { t, s: [x, y, z] }
        : { t, s: [x, y, z], i: EASE_IN, o: EASE_OUT },
    ),
  };
}

function polygon(v: Point[]): ShapePath {
  return { v, i: v.map(() => [0, 0]), o: v.map(() => [0, 0]), c: true };
}

function openPath(v: Point[], i?: Point[], o?: Point[]): ShapePath {
  return {
    v,
    i: i ?? v.map(() => [0, 0]),
    o: o ?? v.map(() => [0, 0]),
    c: false,
  };
}

function ellipsePath([x, y]: Point, [a, b]: Point): ShapePath {
  const k = 0.55228475;
  return {
    v: [
      [x + a, y],
      [x, y + b],
      [x - a, y],
      [x, y - b],
    ],
    i: [
      [0, -k * b],
      [k * a, 0],
      [0, k * b],
      [-k * a, 0],
    ],
    o: [
      [0, k * b],
      [-k * a, 0],
      [0, -k * b],
      [k * a, 0],
    ],
    c: true,
  };
}

function maskDef(pt: ShapePath, mode: 'a' | 's' = 'a'): MaskDef {
  return { inv: false, mode, pt: { a: 0, k: pt }, o: fixedNum(100), x: fixedNum(0) };
}

function shapeTr(p: Point = [0, 0]): ShapeTransform {
  return {
    ty: 'tr',
    a: { a: 0, k: [0, 0] },
    p: { a: 0, k: p },
    s: { a: 0, k: [100, 100] },
    r: { a: 0, k: 0 },
    o: { a: 0, k: 100 },
    sk: { a: 0, k: 0 },
    sa: { a: 0, k: 0 },
  };
}

function bboxPoly(x0: number, y0: number, x1: number, y1: number): Point[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function shrinkTowardPivot(pts: Point[], pivot: Point, overlap: number): Point[] {
  const [px, py] = pivot;
  return pts.map(([u, v]) => [px + (u - px) * overlap, py + (v - py) * overlap]);
}

function makeImageLayer(
  ind: number,
  nm: string,
  op: number,
  masks: MaskDef[],
  ks: TransformDef,
  ln?: string,
): LottieLayer {
  return {
    ddd: 0,
    ty: 2,
    ind,
    refId: 'felt',
    nm,
    ...(ln ? { ln } : {}),
    ip: 0,
    op,
    st: 0,
    sr: 1,
    hasMask: masks.length > 0,
    masksProperties: masks,
    ks,
  };
}

function makeShapeLayer(
  ind: number,
  nm: string,
  op: number,
  shapes: ShapeItem[],
  ks: TransformDef,
): LottieLayer {
  return {
    ddd: 0,
    ty: 4,
    ind,
    nm,
    ip: 0,
    op,
    st: 0,
    sr: 1,
    shapes,
    ks,
  };
}

function feltBlinkLayers(
  specs: BlinkSpec[],
  ox: number,
  op: number,
  baseInd: number,
  prefix: string,
  parentShift?: Array<[number, number, number]>,
): LottieLayer[] {
  const last = op - 1;
  return specs.flatMap((spec, idx) => {
    const { id, center, donor, size, start, end, isSmile } = spec;
    const [cx, cy] = center;
    const peak = isSmile ? [103, 107] : [104, 12];
    const mid = Math.round((start + end) / 2);
    const fade = keys1D([
      [0, 0],
      [start, 0],
      [start + 2, 100],
      [end - 2, 100],
      [end, 0],
      [last, 0],
    ]);
    const pos: AnimProp<number[]> = parentShift
      ? keysVec(parentShift.map(([t, dx, dy]) => [t, cx - ox + dx, cy + dy, 0]))
      : fixedVec(cx - ox, cy, 0);
    const donorSize: Point = isSmile ? [size[0] * 1.15, size[1] * 1.14] : [size[0] * 1.08, size[1] * 1.08];

    return [
      makeImageLayer(
        baseInd + idx * 2,
        `${prefix}-${id}-eye`,
        op,
        [maskDef(ellipsePath(center, size))],
        {
          a: fixedVec(cx, cy, 0),
          p: pos,
          r: fixedNum(0),
          o: fade,
          s: keysVec([
            [0, 100, 100, 100],
            [start + 2, 100, 100, 100],
            [mid, peak[0], peak[1], 100],
            [end - 2, 100, 100, 100],
            [last, 100, 100, 100],
          ]),
        },
        `${prefix}-${id}-eye`,
      ),
      makeImageLayer(
        baseInd + idx * 2 + 1,
        `${prefix}-${id}-donor`,
        op,
        [maskDef(ellipsePath(donor, donorSize))],
        {
          a: fixedVec(donor[0], donor[1], 0),
          p: pos,
          r: fixedNum(0),
          o: fade,
          s: fixedVec(100, 100, 100),
        },
        `${prefix}-${id}-donor`,
      ),
    ];
  });
}

function articulatedPartLayers(
  parts: PartSpec[],
  ox: number,
  op: number,
  baseInd: number,
  prefix: string,
  parentShift?: Array<[number, number, number]>,
): { layers: LottieLayer[]; subMasks: MaskDef[] } {
  const subMasks: MaskDef[] = [];
  const layers = parts.map((part, idx) => {
    const [px, py] = part.pivot;
    if (part.subtractFromBody !== false) {
      subMasks.push(maskDef(polygon(shrinkTowardPivot(part.outline, part.pivot, part.subOverlap ?? 0.86)), 's'));
    }
    const pProp: AnimProp<number[]> = part.offset
      ? keysVec(part.offset.map(([t, dx, dy]) => [t, px - ox + dx, py + dy, 0]))
      : parentShift
        ? keysVec(parentShift.map(([t, dx, dy]) => [t, px - ox + dx, py + dy, 0]))
        : fixedVec(px - ox, py, 0);
    const rProp: AnimProp<number, number[]> = part.rotation ? keys1D(part.rotation) : fixedNum(0);

    return makeImageLayer(
      baseInd + idx,
      `${prefix}-${part.id}`,
      op,
      [maskDef(polygon(part.outline))],
      {
        a: fixedVec(px, py, 0),
        p: pProp,
        s: fixedVec(100, 100, 100),
        r: rProp,
        o: fixedNum(100),
      },
      `${prefix}-${part.id}`,
    );
  });
  return { layers, subMasks };
}

function concentricBloomLayer(
  ind: number,
  nm: string,
  op: number,
  cx: number,
  cy: number,
  radii: [number, number, number, number],
  opacityRows: Array<[number, number]>,
  scaleRows: Array<[number, number]>,
  posRows?: Array<[number, number, number]>,
  color: Rgba = [1, 0.86, 0.36, 1],
): LottieLayer {
  const ringOps = [18, 12, 7, 4];
  const shapes: ShapeItem[] = radii.map((diameter, i) => ({
    ty: 'gr',
    nm: `Bloom ${i + 1}`,
    it: [
      { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [diameter, diameter] } },
      { ty: 'fl', c: { a: 0, k: color }, o: { a: 0, k: ringOps[i] }, r: 1 },
      shapeTr(),
    ],
  }));
  return makeShapeLayer(ind, nm, op, shapes, {
    a: fixedVec(0, 0, 0),
    p: posRows ? keysVec(posRows.map(([t, x, y]) => [t, x, y, 0])) : fixedVec(cx, cy, 0),
    s: keysVec(scaleRows.map(([t, sc]) => [t, sc, sc, 100])),
    r: fixedNum(0),
    o: keys1D(opacityRows),
  });
}

function fourPointSparkleLayer(
  ind: number,
  nm: string,
  op: number,
  cx: number,
  cy: number,
  size: number,
  start: number,
  end: number,
  color: Rgba = [0.984, 0.749, 0.141, 1],
): LottieLayer {
  const r = size / 2;
  const inner = r * 0.24;
  const pts: Point[] = [
    [0, -r],
    [inner, -inner],
    [r, 0],
    [inner, inner],
    [0, r],
    [-inner, inner],
    [-r, 0],
    [-inner, -inner],
  ];
  const peakT = Math.round(start + (end - start) * 0.36);
  const last = op - 1;
  return makeShapeLayer(
    ind,
    nm,
    op,
    [
      {
        ty: 'gr',
        nm: 'Sparkle',
        it: [
          { ty: 'sh', ks: { a: 0, k: polygon(pts) } },
          { ty: 'fl', c: { a: 0, k: color }, o: { a: 0, k: 100 }, r: 1 },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: fixedVec(cx, cy, 0),
      s: keysVec([
        [0, 40, 40, 100],
        [start, 40, 40, 100],
        [peakT, 115, 115, 100],
        [end, 50, 50, 100],
        [last, 40, 40, 100],
      ]),
      r: fixedNum(0),
      o: keys1D([
        [0, 0],
        [start, 0],
        [peakT, 95],
        [end, 0],
        [last, 0],
      ]),
    },
  );
}

function steamWispLayer(
  ind: number,
  nm: string,
  op: number,
  x: number,
  y: number,
  start: number,
  end: number,
  driftX: number,
): LottieLayer {
  const last = op - 1;
  const mid = Math.round((start + end) / 2);
  const path = openPath(
    [
      [0, 14],
      [-4, 4],
      [4, -6],
      [0, -16],
    ],
    [
      [0, 0],
      [0, 5],
      [0, 5],
      [0, 4],
    ],
    [
      [0, -5],
      [0, -5],
      [0, -4],
      [0, 0],
    ],
  );
  return makeShapeLayer(
    ind,
    nm,
    op,
    [
      {
        ty: 'gr',
        nm: 'Steam',
        it: [
          { ty: 'sh', ks: { a: 0, k: path } },
          {
            ty: 'st',
            c: { a: 0, k: [0.85, 0.89, 0.94, 1] },
            o: { a: 0, k: 100 },
            w: { a: 0, k: 4 },
            lc: 2,
            lj: 2,
          },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: keysVec([
        [0, x, y, 0],
        [start, x, y, 0],
        [mid, x + driftX, y - 12, 0],
        [end, x - driftX * 0.5, y - 24, 0],
        [last, x, y, 0],
      ]),
      s: fixedVec(100, 100, 100),
      r: fixedNum(0),
      o: keys1D([
        [0, 0],
        [start, 0],
        [start + 10, 70],
        [end, 0],
        [last, 0],
      ]),
    },
  );
}

function sealPingLayer(ind: number, op: number, cx: number, cy: number): LottieLayer {
  const last = op - 1;
  return makeShapeLayer(
    ind,
    'seal-ping',
    op,
    [
      {
        ty: 'gr',
        nm: 'Ping',
        it: [
          { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [18, 18] } },
          {
            ty: 'st',
            c: { a: 0, k: [0.957, 0.247, 0.369, 1] },
            o: { a: 0, k: 100 },
            w: { a: 0, k: 2.2 },
            lc: 2,
            lj: 2,
          },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: fixedVec(cx, cy, 0),
      s: keysVec([
        [0, 65, 65, 100],
        [7, 65, 65, 100],
        [32, 200, 200, 100],
        [last, 65, 65, 100],
      ]),
      r: fixedNum(0),
      o: keys1D([
        [0, 0],
        [7, 0],
        [14, 72],
        [32, 0],
        [last, 0],
      ]),
    },
  );
}

function reconnectArcLayer(ind: number, op: number): LottieLayer {
  const last = op - 1;
  const arc = openPath(
    [
      [68, 96],
      [80, 88],
      [92, 96],
    ],
    [
      [0, 0],
      [-5, 0],
      [-4, -4],
    ],
    [
      [4, -4],
      [5, 0],
      [0, 0],
    ],
  );
  return makeShapeLayer(
    ind,
    'reconnect-arc',
    op,
    [
      {
        ty: 'gr',
        nm: 'Arc',
        it: [
          { ty: 'sh', ks: { a: 0, k: arc } },
          {
            ty: 'st',
            c: { a: 0, k: [0.388, 0.4, 0.945, 1] },
            o: { a: 0, k: 100 },
            w: { a: 0, k: 2.2 },
            lc: 2,
            lj: 2,
            d: [
              { n: 'd', nm: 'dash', v: { a: 0, k: 3.5 } },
              { n: 'g', nm: 'gap', v: { a: 0, k: 3.5 } },
            ],
          },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: fixedVec(0, 0, 0),
      s: fixedVec(100, 100, 100),
      r: fixedNum(0),
      o: keys1D([
        [0, 0],
        [11, 0],
        [26, 78],
        [46, 0],
        [last, 0],
      ]),
    },
  );
}

function lensGlintLayer(ind: number, op: number): LottieLayer {
  const last = op - 1;
  return makeShapeLayer(
    ind,
    'watch-glint',
    op,
    [
      {
        ty: 'gr',
        nm: 'Glint',
        it: [
          { ty: 'el', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [24, 16] } },
          { ty: 'fl', c: { a: 0, k: [1, 0.99, 0.94, 1] }, o: { a: 0, k: 90 }, r: 1 },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: keysVec([
        [0, 218, 255, 0],
        [12, 218, 255, 0],
        [42, 286, 272, 0],
        [last, 218, 255, 0],
      ]),
      s: fixedVec(100, 100, 100),
      r: fixedNum(-28),
      o: keys1D([
        [0, 0],
        [12, 0],
        [24, 68],
        [42, 0],
        [last, 0],
      ]),
    },
  );
}

function confettiRibbonLayer(
  ind: number,
  nm: string,
  op: number,
  x: number,
  y: number,
  color: Rgba,
  rotDir: 1 | -1,
  start: number,
  end: number,
): LottieLayer {
  const last = op - 1;
  return makeShapeLayer(
    ind,
    nm,
    op,
    [
      {
        ty: 'gr',
        nm: 'Ribbon',
        it: [
          { ty: 'rc', d: 1, p: { a: 0, k: [0, 0] }, s: { a: 0, k: [16, 8] }, r: { a: 0, k: 3 } },
          { ty: 'fl', c: { a: 0, k: color }, o: { a: 0, k: 100 }, r: 1 },
          shapeTr(),
        ],
      },
    ],
    {
      a: fixedVec(0, 0, 0),
      p: keysVec([
        [0, x, y - 8, 0],
        [start, x, y - 8, 0],
        [end, x, y + 9, 0],
        [last, x, y - 8, 0],
      ]),
      s: fixedVec(100, 100, 100),
      r: keys1D([
        [0, 0],
        [start, 0],
        [end, 12 * rotDir],
        [last, 0],
      ]),
      o: keys1D([
        [0, 0],
        [start, 0],
        [start + 7, 85],
        [end, 0],
        [last, 0],
      ]),
    },
  );
}

function buildAnimation(opts: {
  kind: MascotChoreographyKind;
  marker: string;
  url: string;
  sheetW: number;
  sheetH: number;
  compW: number;
  compH: number;
  ox?: number;
  op: number;
  bodyBounds?: [number, number, number, number];
  bodyPivot?: Point;
  bodyShift?: Array<[number, number, number]>;
  bodyRotation?: Array<[number, number]>;
  blinks?: BlinkSpec[];
  parts?: PartSpec[];
  extraFront?: LottieLayer[];
  extraBack?: LottieLayer[];
}): LottieAnimationData {
  const ox = opts.ox ?? 0;
  const { op, compW, compH, sheetW, sheetH, kind } = opts;
  const [bx0, by0, bx1, by1] = opts.bodyBounds ?? [ox, 0, ox + compW, compH];
  const [ax, ay] = opts.bodyPivot ?? [ox, 0];

  const { layers: partLayers, subMasks } = articulatedPartLayers(
    opts.parts ?? [],
    ox,
    op,
    20,
    kind,
    opts.bodyShift,
  );
  const blinkLayers = feltBlinkLayers(opts.blinks ?? [], ox, op, 10, kind, opts.bodyShift);

  const bodyMasks: MaskDef[] = [maskDef(polygon(bboxPoly(bx0, by0, bx1, by1)), 'a'), ...subMasks];
  const bodyPos: AnimProp<number[]> = opts.bodyShift
    ? keysVec(opts.bodyShift.map(([t, dx, dy]) => [t, ax - ox + dx, ay + dy, 0]))
    : fixedVec(ax - ox, ay, 0);
  const bodyRot: AnimProp<number, number[]> = opts.bodyRotation ? keys1D(opts.bodyRotation) : fixedNum(0);

  const steadyBody = makeImageLayer(
    40,
    'steady-body',
    op,
    bodyMasks,
    {
      a: fixedVec(ax, ay, 0),
      p: bodyPos,
      r: bodyRot,
      s: fixedVec(100, 100, 100),
      o: fixedNum(100),
    },
    `${kind}-steady-body`,
  );

  // Layer order in Lottie: index 0 is top-most, last index is bottom-most.
  const layers: LottieLayer[] = [
    ...(opts.extraFront ?? []),
    ...blinkLayers,
    ...partLayers,
    steadyBody,
    ...(opts.extraBack ?? []),
  ];

  return {
    v: '5.13.0',
    fr: 30,
    ip: 0,
    op,
    w: compW,
    h: compH,
    nm: `felt-${kind}`,
    ddd: 0,
    markers: [{ tm: 0, cm: opts.marker, dr: op }],
    assets: [{ id: 'felt', w: sheetW, h: sheetH, u: '', p: opts.url, e: 1 }],
    layers,
  };
}

export function buildMascotChoreography(
  kind: MascotChoreographyKind,
  url: string,
): LottieAnimationData {
  switch (kind) {
    // ─── Mầm Non (4 states) ────────────────────────────────────────────────
    case 'relaxed': {
      const op = 54;
      return buildAnimation({
        kind,
        marker: 'relaxed',
        url,
        sheetW: 480,
        sheetH: 480,
        compW: 480,
        compH: 480,
        op,
        parts: [
          {
            id: 'leaf',
            pivot: [238, 86],
            outline: [
              [224, 88],
              [230, 52],
              [256, 31],
              [297, 32],
              [296, 60],
              [274, 82],
              [246, 88],
            ],
            subOverlap: 0.88,
            rotation: [
              [0, 0],
              [19, -5],
              [37, 2],
              [op - 1, 0],
            ],
          },
        ],
        extraFront: [
          steamWispLayer(1, 'steam-1', op, 226, 236, 4, 34, 4),
          steamWispLayer(2, 'steam-2', op, 258, 230, 16, 46, -4),
          concentricBloomLayer(
            3,
            'tea-aroma-glow',
            op,
            246,
            262,
            [38, 48, 58, 70],
            [
              [0, 0],
              [22, 26],
              [44, 0],
              [op - 1, 0],
            ],
            [
              [0, 92],
              [22, 110],
              [44, 92],
              [op - 1, 92],
            ],
            undefined,
            [1, 0.9, 0.65, 1],
          ),
        ],
      });
    }

    case 'welcome': {
      const op = 48;
      const sleeveJoint = makeImageLayer(
        35,
        'sleeve-joint',
        op,
        [maskDef(ellipsePath([220, 352], [17, 16]))],
        {
          a: fixedVec(0, 0, 0),
          p: fixedVec(0, 0, 0),
          r: fixedNum(0),
          o: fixedNum(100),
          s: fixedVec(100, 100, 100),
        },
        'welcome-sleeve-joint',
      );
      return buildAnimation({
        kind,
        marker: 'welcome',
        url,
        sheetW: 600,
        sheetH: 600,
        compW: 600,
        compH: 600,
        op,
        blinks: [
          { id: 'left-eye', center: [251, 220], donor: [268, 217], size: [13, 19], start: 16, end: 25 },
          { id: 'right-eye', center: [353, 188], donor: [333, 194], size: [15, 19], start: 16, end: 25 },
          { id: 'smile', center: [317, 245], donor: [317, 205], size: [36, 29], start: 10, end: 33, isSmile: true },
        ],
        parts: [
          {
            id: 'wave-arm',
            pivot: [218, 337],
            outline: [
              [220, 303],
              [202, 298],
              [167, 294],
              [151, 286],
              [126, 286],
              [118, 296],
              [114, 314],
              [94, 325],
              [86, 344],
              [88, 359],
              [106, 373],
              [170, 375],
              [203, 375],
              [221, 365],
            ],
            subOverlap: 0.82,
            rotation: [
              [0, 0],
              [11, 9],
              [22, -3.8],
              [33, 7.5],
              [op - 1, 0],
            ],
          },
          {
            id: 'leaf',
            pivot: [326, 86],
            outline: [
              [312, 86],
              [318, 46],
              [346, 20],
              [394, 20],
              [405, 44],
              [382, 74],
              [344, 86],
            ],
            subOverlap: 0.88,
            rotation: [
              [0, 0],
              [4, 0],
              [16, 4.5],
              [29, -2],
              [44, 0],
              [op - 1, 0],
            ],
          },
        ],
        extraFront: [sleeveJoint],
      });
    }

    case 'peek': {
      const op = 51;
      const bodyShift: Array<[number, number, number]> = [
        [0, 0, 0],
        [6, 0, 5],
        [20, 0, -1],
        [34, 0, 0],
        [op - 1, 0, 0],
      ];
      return buildAnimation({
        kind,
        marker: 'peek-top',
        url,
        sheetW: 320,
        sheetH: 200,
        compW: 320,
        compH: 200,
        op,
        bodyShift,
        blinks: [
          { id: 'left-eye', center: [129.5, 131.5], donor: [148, 129], size: [14, 19], start: 22, end: 31 },
          { id: 'right-eye', center: [192, 127], donor: [174, 128], size: [14, 19], start: 22, end: 31 },
        ],
        parts: [
          {
            id: 'leaf',
            pivot: [168, 48],
            outline: [
              [152, 48],
              [160, 18],
              [184, 8],
              [212, 14],
              [210, 38],
              [190, 48],
            ],
            subOverlap: 0.88,
            offset: bodyShift,
            rotation: [
              [0, 0],
              [14, 5.5],
              [31, -1.5],
              [op - 1, 0],
            ],
          },
        ],
      });
    }

    case 'avatar': {
      const op = 42;
      return buildAnimation({
        kind,
        marker: 'avatar-chat',
        url,
        sheetW: 128,
        sheetH: 128,
        compW: 128,
        compH: 128,
        op,
        blinks: [
          { id: 'left-eye', center: [43.9, 75], donor: [56, 75], size: [7, 10], start: 13, end: 22 },
          { id: 'right-eye', center: [82.5, 75], donor: [70, 75], size: [7, 10], start: 13, end: 22 },
        ],
        parts: [
          {
            id: 'leaf',
            pivot: [68, 28],
            outline: [
              [58, 29],
              [62, 10],
              [78, 3],
              [92, 6],
              [90, 22],
              [78, 29],
            ],
            subOverlap: 0.88,
            rotation: [
              [0, 0],
              [15, -4.5],
              [29, 2],
              [op - 1, 0],
            ],
          },
        ],
      });
    }

    // ─── Đom Đóm (8 states) ────────────────────────────────────────────────
    case 'reading-shelf': {
      const op = 54;
      return buildAnimation({
        kind,
        marker: 'reading-shelf',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox: 0,
        op,
        blinks: [
          { id: 'left-eye', center: [141.9, 285.2], donor: [164, 279], size: [11, 15], start: 18, end: 26 },
          { id: 'right-eye', center: [224.9, 254.6], donor: [206, 261], size: [10, 14], start: 18, end: 26 },
        ],
        parts: [
          {
            id: 'lantern',
            pivot: [278, 166],
            outline: bboxPoly(250, 155, 315, 244),
            subOverlap: 0.9,
            rotation: [
              [0, 0],
              [16, -6.5],
              [36, 3],
              [op - 1, 0],
            ],
          },
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            287.6,
            213.7,
            [46, 58, 72, 88],
            [
              [0, 20],
              [25, 75],
              [op - 1, 20],
            ],
            [
              [0, 92],
              [25, 116],
              [op - 1, 92],
            ],
          ),
        ],
      });
    }

    case 'reading-next': {
      const op = 51;
      const ox = 320;
      return buildAnimation({
        kind,
        marker: 'reading-next',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox,
        op,
        blinks: [
          { id: 'left-eye', center: [447, 290.1], donor: [468, 284], size: [10, 15], start: 27, end: 35 },
          { id: 'right-eye', center: [528.7, 267.4], donor: [510, 273], size: [10, 14], start: 27, end: 35 },
        ],
        parts: [
          {
            id: 'pointing-hand',
            pivot: [566, 352],
            outline: bboxPoly(560, 305, 619, 374),
            subOverlap: 0.88,
            offset: [
              [0, 0, 0],
              [13, 5, 0],
              [27, 1.5, 0],
              [40, 4, 0],
              [op - 1, 0, 0],
            ],
            rotation: [
              [0, 0],
              [13, -5],
              [op - 1, 0],
            ],
          },
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            588 - ox,
            212.5,
            [46, 58, 72, 88],
            [
              [0, 22],
              [22, 82],
              [op - 1, 22],
            ],
            [
              [0, 92],
              [22, 118],
              [op - 1, 92],
            ],
          ),
        ],
      });
    }

    case 'reading-waiting': {
      const op = 60;
      const ox = 640;
      return buildAnimation({
        kind,
        marker: 'reading-waiting',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox,
        op,
        blinks: [
          { id: 'left-eye', center: [743.4, 313.4], donor: [764, 313], size: [10, 14], start: 21, end: 32 },
          { id: 'right-eye', center: [828.1, 312.6], donor: [808, 313], size: [10, 14], start: 21, end: 32 },
        ],
        parts: [
          {
            id: 'lantern',
            pivot: [900, 188],
            outline: bboxPoly(875, 175, 929, 259),
            subOverlap: 0.9,
            rotation: [
              [0, 0],
              [22, -3.5],
              [43, 2.5],
              [op - 1, 0],
            ],
          },
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            906.3 - ox,
            234.3,
            [44, 56, 68, 84],
            [
              [0, 16],
              [30, 56],
              [op - 1, 16],
            ],
            [
              [0, 94],
              [30, 112],
              [op - 1, 94],
            ],
          ),
        ],
      });
    }

    case 'guide-tip': {
      const op = 54;
      return buildAnimation({
        kind,
        marker: 'guide-tip',
        url,
        sheetW: 280,
        sheetH: 280,
        compW: 280,
        compH: 280,
        op,
        blinks: [
          { id: 'left-eye', center: [106.6, 125.1], donor: [124, 121], size: [7, 10], start: 28, end: 36 },
          { id: 'right-eye', center: [160.8, 113.1], donor: [144, 115], size: [7, 10], start: 28, end: 36 },
        ],
        parts: [
          {
            id: 'finger',
            pivot: [190, 174],
            outline: bboxPoly(176, 126, 206, 179),
            subOverlap: 0.86,
            rotation: [
              [0, 0],
              [13, -6],
              [28, 2],
              [op - 1, 0],
            ],
          },
        ],
        extraFront: [
          fourPointSparkleLayer(1, 'sparkle-1', op, 232, 50, 14, 7, 23),
          fourPointSparkleLayer(2, 'sparkle-2', op, 176, 46, 10, 17, 33),
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            206.5,
            83,
            [34, 44, 56, 68],
            [
              [0, 22],
              [20, 88],
              [op - 1, 26],
            ],
            [
              [0, 88],
              [20, 122],
              [op - 1, 92],
            ],
          ),
        ],
      });
    }

    case 'notify': {
      const op = 48;
      return buildAnimation({
        kind,
        marker: 'alert-notify',
        url,
        sheetW: 280,
        sheetH: 280,
        compW: 280,
        compH: 280,
        op,
        blinks: [
          { id: 'left-eye', center: [109.3, 121.4], donor: [126, 118], size: [9, 12], start: 19, end: 27 },
          { id: 'right-eye', center: [163.8, 108.9], donor: [148, 112], size: [8, 11], start: 19, end: 27 },
        ],
        parts: [
          {
            id: 'envelope',
            pivot: [184, 166],
            outline: bboxPoly(168, 118, 236, 172),
            subOverlap: 0.88,
            offset: [
              [0, 0, 0],
              [13, 0, -2.5],
              [op - 1, 0, 0],
            ],
            rotation: [
              [0, 0],
              [13, -6],
              [27, 2.5],
              [op - 1, 0],
            ],
          },
        ],
        extraFront: [sealPingLayer(1, op, 218.9, 133.2)],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            211.2,
            79.9,
            [36, 46, 58, 70],
            [
              [0, 20],
              [21, 72],
              [op - 1, 20],
            ],
            [
              [0, 92],
              [21, 116],
              [op - 1, 92],
            ],
          ),
        ],
      });
    }

    case 'not-found': {
      const op = 60;
      return buildAnimation({
        kind,
        marker: 'recover',
        url,
        sheetW: 480,
        sheetH: 480,
        compW: 480,
        compH: 480,
        op,
        blinks: [
          { id: 'left-eye', center: [212, 219.9], donor: [234, 213], size: [11, 14], start: 24, end: 33 },
          { id: 'right-eye', center: [284.8, 197.5], donor: [262, 202], size: [10, 14], start: 24, end: 33 },
        ],
        parts: [
          {
            id: 'question-mark',
            pivot: [338.5, 205.5],
            outline: bboxPoly(320, 180, 357, 231),
            subOverlap: 0.94,
            offset: [
              [0, 0, 0],
              [27, 0, -7],
              [op - 1, 0, 0],
            ],
            rotation: [
              [0, 0],
              [27, 5],
              [op - 1, 0],
            ],
          },
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-search-bloom',
            op,
            361.7,
            129.6,
            [56, 72, 90, 110],
            [
              [0, 22],
              [28, 74],
              [op - 1, 22],
            ],
            [
              [0, 94],
              [28, 116],
              [op - 1, 94],
            ],
            [
              [0, 361.7, 129.6],
              [16, 354, 129.6],
              [39, 369, 129.6],
              [op - 1, 361.7, 129.6],
            ],
          ),
        ],
      });
    }

    case 'offline': {
      const op = 60;
      return buildAnimation({
        kind,
        marker: 'recover',
        url,
        sheetW: 160,
        sheetH: 160,
        compW: 160,
        compH: 160,
        op,
        blinks: [
          { id: 'left-eye', center: [65, 74], donor: [74, 73], size: [6, 8], start: 22, end: 32 },
          { id: 'right-eye', center: [97, 69.5], donor: [88, 71], size: [6, 8], start: 22, end: 32 },
        ],
        extraFront: [reconnectArcLayer(1, op)],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-flicker-bloom',
            op,
            114.5,
            42.6,
            [20, 26, 32, 40],
            [
              [0, 30],
              [12, 12],
              [25, 58],
              [40, 24],
              [op - 1, 30],
            ],
            [
              [0, 96],
              [25, 112],
              [op - 1, 96],
            ],
          ),
        ],
      });
    }

    case 'timeout': {
      const op = 60;
      return buildAnimation({
        kind,
        marker: 'recover',
        url,
        sheetW: 480,
        sheetH: 480,
        compW: 480,
        compH: 480,
        op,
        blinks: [
          { id: 'left-eye', center: [201.2, 214.6], donor: [224, 210], size: [10, 15], start: 27, end: 37 },
          { id: 'right-eye', center: [276.9, 201.1], donor: [256, 204], size: [9, 14], start: 27, end: 37 },
        ],
        parts: [
          {
            id: 'question-mark',
            pivot: [331, 204.5],
            outline: bboxPoly(315, 175, 347, 234),
            subOverlap: 0.94,
            offset: [
              [0, 0, 0],
              [28, 0, -6],
              [op - 1, 0, 0],
            ],
          },
        ],
        extraFront: [lensGlintLayer(1, op)],
        extraBack: [
          concentricBloomLayer(
            60,
            'lantern-bloom',
            op,
            352.5,
            132.4,
            [54, 68, 84, 104],
            [
              [0, 20],
              [30, 64],
              [op - 1, 20],
            ],
            [
              [0, 94],
              [30, 114],
              [op - 1, 94],
            ],
          ),
        ],
      });
    }

    // ─── Tia Nắng (4 states) ───────────────────────────────────────────────
    case 'milestone-receipt': {
      const op = 51;
      return buildAnimation({
        kind,
        marker: 'milestone-receipt',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox: 0,
        op,
        bodyPivot: [150, 520],
        bodyRotation: [
          [0, 0],
          [16, -1.8],
          [34, 1.2],
          [op - 1, 0],
        ],
        blinks: [
          { id: 'left-eye', center: [105, 250.4], donor: [124, 256], size: [9, 13], start: 18, end: 26 },
          { id: 'right-eye', center: [192.1, 274.6], donor: [174, 268], size: [9, 13], start: 18, end: 26 },
        ],
        extraFront: [
          fourPointSparkleLayer(1, 'sparkle-1', op, 172, 360, 16, 10, 28),
          concentricBloomLayer(
            2,
            'star-aura',
            op,
            142.1,
            402.7,
            [58, 76, 94, 112],
            [
              [0, 14],
              [24, 36],
              [op - 1, 14],
            ],
            [
              [0, 92],
              [24, 116],
              [op - 1, 92],
            ],
          ),
        ],
      });
    }

    case 'milestone-chapter': {
      const op = 51;
      const ox = 320;
      const bodyShift: Array<[number, number, number]> = [
        [0, 0, 0],
        [17, 0, -6],
        [36, 0, 0],
        [op - 1, 0, 0],
      ];
      return buildAnimation({
        kind,
        marker: 'milestone-chapter',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox,
        op,
        // Trim cell-2 petal bleed at x = 630..639 in fluency-mascot-tia-states.webp
        bodyBounds: [320, 0, 626, 640],
        bodyPivot: [470, 520],
        bodyShift,
        bodyRotation: [
          [0, 0],
          [17, 2.2],
          [34, -1],
          [op - 1, 0],
        ],
        blinks: [
          { id: 'left-eye', center: [416.6, 258.7], donor: [436, 258], size: [9, 14], start: 22, end: 30 },
          { id: 'right-eye', center: [505.4, 258.1], donor: [486, 258], size: [9, 14], start: 22, end: 30 },
        ],
        extraFront: [
          fourPointSparkleLayer(1, 'sparkle-1', op, 178, 300, 18, 9, 27),
          concentricBloomLayer(
            2,
            'star-aura',
            op,
            460.6 - ox,
            343.4,
            [60, 78, 96, 114],
            [
              [0, 16],
              [22, 42],
              [op - 1, 16],
            ],
            [
              [0, 90],
              [22, 120],
              [op - 1, 90],
            ],
          ),
        ],
      });
    }

    case 'milestone-book': {
      const op = 54;
      const ox = 640;
      const bodyShift: Array<[number, number, number]> = [
        [0, 0, 0],
        [18, 0, -7],
        [40, 0, 0],
        [op - 1, 0, 0],
      ];
      return buildAnimation({
        kind,
        marker: 'milestone-book',
        url,
        sheetW: 960,
        sheetH: 640,
        compW: 320,
        compH: 640,
        ox,
        op,
        bodyShift,
        blinks: [
          { id: 'left-eye', center: [736.6, 271.9], donor: [758, 266], size: [10, 14], start: 25, end: 33 },
          { id: 'right-eye', center: [821, 246.8], donor: [800, 252], size: [10, 14], start: 25, end: 33 },
        ],
        extraFront: [
          fourPointSparkleLayer(1, 'sparkle-1', op, 256, 206, 20, 7, 24),
          fourPointSparkleLayer(2, 'sparkle-2', op, 290, 294, 14, 16, 34),
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'star-bloom',
            op,
            899.2 - ox,
            264.3,
            [64, 82, 102, 124],
            [
              [0, 24],
              [23, 82],
              [op - 1, 26],
            ],
            [
              [0, 90],
              [23, 124],
              [op - 1, 94],
            ],
          ),
        ],
      });
    }

    case 'success-cheer': {
      const op = 54;
      const bodyShift: Array<[number, number, number]> = [
        [0, 0, 0],
        [16, 0, -11],
        [33, 0, 0],
        [43, 0, -3],
        [op - 1, 0, 0],
      ];
      return buildAnimation({
        kind,
        marker: 'success-cheer',
        url,
        sheetW: 480,
        sheetH: 480,
        compW: 480,
        compH: 480,
        op,
        bodyShift,
        extraFront: [
          fourPointSparkleLayer(1, 'sparkle-1', op, 404, 72, 22, 4, 22),
          fourPointSparkleLayer(2, 'sparkle-2', op, 314, 66, 16, 11, 29),
          fourPointSparkleLayer(3, 'sparkle-3', op, 74, 152, 18, 19, 37, [0.388, 0.4, 0.945, 1]),
          confettiRibbonLayer(4, 'confetti-gold', op, 62, 272, [0.984, 0.749, 0.141, 1], 1, 6, 36),
          confettiRibbonLayer(5, 'confetti-indigo', op, 406, 300, [0.388, 0.4, 0.945, 1], -1, 13, 43),
        ],
        extraBack: [
          concentricBloomLayer(
            60,
            'star-bloom',
            op,
            369.7,
            138.9,
            [58, 74, 92, 112],
            [
              [0, 26],
              [21, 82],
              [op - 1, 28],
            ],
            [
              [0, 90],
              [21, 124],
              [op - 1, 94],
            ],
          ),
        ],
      });
    }
  }
}
