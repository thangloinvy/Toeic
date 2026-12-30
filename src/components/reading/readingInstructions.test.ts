import assert from 'node:assert/strict';
import { buildEllisIslandSeedBundle } from '../../data/ellisIslandSeed';
import { readingInstructionVi } from './readingInstructions';

for (const { instruction } of buildEllisIslandSeedBundle().activities) {
  assert.ok(readingInstructionVi(instruction), instruction);
}
assert.equal(readingInstructionVi('1–2. Choose one answer.'), '1–2. Chọn một đáp án.');
assert.equal(readingInstructionVi('Choose the question word.\nThen answer each question in the box below it.'),
  'Chọn từ để hỏi.\nSau đó, trả lời từng câu hỏi trong ô ngay bên dưới.');
for (const original of ['', 'Choose one answer. Use a pencil.', 'Choose one answer.\nRead chapter three first.',
  'Choose one answer. [Help](https://example.org)', 'Viết hai câu theo mẫu.']) {
  assert.equal(readingInstructionVi(original), undefined);
}
