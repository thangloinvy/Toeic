import assert from 'node:assert/strict';
import {
  MASCOT_CHOREOGRAPHY_KINDS,
  buildMascotChoreography,
  type MascotChoreographyKind,
} from '../../components/mascots/mascotChoreography';

assert.equal(MASCOT_CHOREOGRAPHY_KINDS.length, 16, 'Expected exactly 16 mascot choreography states');

const expectSprite = new Set<MascotChoreographyKind>([
  'reading-shelf',
  'reading-next',
  'reading-waiting',
  'milestone-receipt',
  'milestone-chapter',
  'milestone-book',
]);

for (const kind of MASCOT_CHOREOGRAPHY_KINDS) {
  const data = buildMascotChoreography(kind, 'test.webp');

  // 1. Valid Lottie 5.13.0 envelope & marker
  assert.equal(data.v, '5.13.0', `${kind}: wrong Lottie version`);
  assert.equal(data.fr, 30, `${kind}: expected 30fps`);
  assert.equal(data.ip, 0, `${kind}: expected ip === 0`);
  assert.ok(data.op >= 42 && data.op <= 60, `${kind}: op=${data.op} out of [42, 60] range (1.4–2.0s)`);
  assert.equal(data.assets.length, 1, `${kind}: expected 1 inline asset`);
  assert.equal(data.assets[0].p, 'test.webp', `${kind}: asset URL must match input`);
  assert.equal(data.markers.length, 1, `${kind}: expected 1 marker`);
  assert.equal(data.markers[0].tm, 0, `${kind}: marker tm must start at 0`);
  assert.equal(data.markers[0].dr, data.op, `${kind}: marker dr must match op`);

  const lastFrame = data.op - 1;

  // 2. Zero squash/stretch on every bitmap body layer & clean return to rest on last frame
  const bodyLayers = data.layers.filter((l) => l.ty === 2 && l.nm.includes('steady'));
  assert.ok(bodyLayers.length >= 1, `${kind}: missing steady-body layer`);
  for (const body of bodyLayers) {
    assert.equal(body.ks.s.a, 0, `${kind}/${body.nm}: body scale must be static (zero squash/stretch)`);
    const sVals = body.ks.s.k as number[];
    assert.equal(sVals[0], sVals[1], `${kind}/${body.nm}: sx must equal sy`);
    assert.ok(sVals[0] >= 99 && sVals[0] <= 101, `${kind}/${body.nm}: body scale out of [99, 101]`);
  }

  for (const layer of data.layers) {
    // Every animated property on body or articulated part layers must return cleanly to neutral rest
    if (layer.ty === 2 && !layer.nm.endsWith('-eye') && !layer.nm.endsWith('-donor')) {
      if (layer.ks.r.a === 1) {
        const kfs = layer.ks.r.k;
        assert.equal(kfs[0].s[0], 0, `${kind}/${layer.nm}: r must start at 0`);
        assert.equal(kfs[kfs.length - 1].t, lastFrame, `${kind}/${layer.nm}: r last keyframe must be op-1`);
        assert.equal(kfs[kfs.length - 1].s[0], 0, `${kind}/${layer.nm}: r must return to 0`);
      }
      if (layer.ks.p.a === 1) {
        const kfs = layer.ks.p.k;
        assert.deepEqual(kfs[kfs.length - 1].s, kfs[0].s, `${kind}/${layer.nm}: p must return to start rest`);
        assert.equal(kfs[kfs.length - 1].t, lastFrame, `${kind}/${layer.nm}: p last keyframe must be op-1`);
      }
    }

    // 3. Felt blink layers must be opacity 0 at t=0 and at t=op-1 (never closed at rest)
    if (layer.nm.endsWith('-eye') || layer.nm.endsWith('-donor')) {
      assert.equal(layer.ks.o.a, 1, `${kind}/${layer.nm}: blink opacity must be animated`);
      const kfs = layer.ks.o.k;
      assert.equal(kfs[0].t, 0, `${kind}/${layer.nm}: blink opacity must start at t=0`);
      assert.equal(kfs[0].s[0], 0, `${kind}/${layer.nm}: blink opacity must be 0 at t=0`);
      assert.equal(kfs[kfs.length - 1].t, lastFrame, `${kind}/${layer.nm}: blink opacity must end at op-1`);
      assert.equal(kfs[kfs.length - 1].s[0], 0, `${kind}/${layer.nm}: blink opacity must be 0 at op-1`);
    }
  }

  // 4. Sprite framing & native dimensions invariants
  if (expectSprite.has(kind)) {
    assert.equal(data.w, 320, `${kind}: expected cell width 320`);
    assert.equal(data.h, 640, `${kind}: expected cell height 640`);
    assert.equal(data.assets[0].w, 960, `${kind}: expected sprite sheet width 960`);
    assert.equal(data.assets[0].h, 640, `${kind}: expected sprite sheet height 640`);
  }
  if (kind === 'milestone-chapter') {
    const body = data.layers.find((l) => l.nm === 'steady-body');
    const addMask = body?.masksProperties?.find((m) => m.mode === 'a');
    assert.ok(addMask, 'milestone-chapter: missing additive body mask');
    const maxX = Math.max(...addMask.pt.k.v.map(([x]) => x));
    assert.ok(maxX <= 626, `milestone-chapter: body mask maxX=${maxX} must trim cell-2 petal bleed (<= 626)`);
  }
  if (kind === 'offline') {
    assert.equal(data.w, 160, 'offline: expected native width 160');
    assert.equal(data.h, 160, 'offline: expected native height 160');
  }
  if (kind === 'peek') {
    assert.equal(data.w, 320, 'peek: expected native width 320');
    assert.equal(data.h, 200, 'peek: expected native height 200');
  }
  if (kind === 'avatar') {
    assert.equal(data.w, 128, 'avatar: expected native width 128');
    assert.equal(data.h, 128, 'avatar: expected native height 128');
  }
}

console.log('✓ mascotChoreography.test.ts: All 16 felt micro-motion states passed invariants!');
