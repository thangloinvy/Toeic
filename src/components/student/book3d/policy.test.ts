import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canRenderBook, sceneForTitle } from './policy';

assert.equal(sceneForTitle('ELLIS ISLAND · Chương 2'), 'harbor');
assert.equal(sceneForTitle('The Red Sketchbook'), 'harbor');
assert.equal(sceneForTitle('Robin Hood Country'), 'forest');
assert.equal(sceneForTitle('Một cuốn sách mới'), 'mountains');
assert.ok(canRenderBook({ hardwareConcurrency: 8, deviceMemory: 8 }));
for (const hints of [{ hardwareConcurrency: 2 }, { deviceMemory: 2 },
  { connection: { saveData: true } }, { connection: { effectiveType: '3g' } }]) {
  assert.equal(canRenderBook(hints), false);
}
for (const name of ['harbor', 'forest', 'mountains']) {
  const file = readFileSync(`src/components/student/book3d/${name}.glb`);
  assert.equal(file.toString('ascii', 0, 4), 'glTF');
  assert.ok(file.length < 150_000);
  const gltf = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  assert.equal(gltf.buffers.length, 1);
  assert.equal(gltf.buffers[0].uri, undefined);
  assert.ok(gltf.nodes.some((node: { name: string }) => node.name === 'Moon'));
  for (const mesh of gltf.meshes) assert.ok('COLOR_0' in mesh.primitives[0].attributes);
}

// Parallel-loading invariants: assets.ts must stay Three-free, BookOpening must not hide art
// behind `phase = 'waiting'` before frame 0, and StoryScene must defer decorative layers until base loads.
const assetsSrc = readFileSync('src/components/student/book3d/assets.ts', 'utf8');
assert.ok(!/from\s+['"]three/.test(assetsSrc), 'book3d/assets.ts must not import three');
assert.ok(assetsSrc.includes('prefetchBookModel'));

const openingSrc = readFileSync('src/components/student/book3d/BookOpening.tsx', 'utf8');
assert.ok(!openingSrc.includes("dataset.phase = 'waiting'"), 'Must keep current art visible until first 3D frame');
assert.ok(openingSrc.includes('Promise.all('), 'Must prepare Three.js chunk and GLB model in parallel');
assert.ok(openingSrc.includes('completedHybrids'), 'Must avoid replaying completed hybrid scene on tab switch');
assert.ok(openingSrc.includes('bookPosters'), 'Must reuse completed 3D poster on tab return');

const storySceneSrc = readFileSync('src/components/student/StoryScene.tsx', 'utf8');
assert.ok(storySceneSrc.includes('baseReady && validLayerClouds'), 'Decorative layers must wait for base layer');
assert.ok(storySceneSrc.includes('fetchPriority="low"'), 'Decorative layers must use low fetch priority');
assert.ok(storySceneSrc.includes('loadedSceneUrlCache'), 'Already-decoded scenes must avoid flash on tab switch');

console.log('✓ book3d policy & parallel loading invariants passed!');
