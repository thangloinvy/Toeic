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
