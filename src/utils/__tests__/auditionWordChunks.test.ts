import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  AUDITION_CHUNK_LABELS,
  chunkSelectionToIndices,
  describeChunkSelection,
  pickAuditionChunkSelection,
  segmentWordIntoChunks,
  syllabifyWord,
} from '../auditionWordChunks';
import { buildAuditionCharSlots, computeAuditionTurnPlan } from '../vocabAuditionEngine';

console.log('Running auditionWordChunks.test.ts...');

const split = (word: string): string[] => segmentWordIntoChunks(word).map((c) => c.text);
const kinds = (word: string): string[] => segmentWordIntoChunks(word).map((c) => c.kind);

// 1. Syllables follow pronunciation rules
{
  const syl = (w: string) => syllabifyWord(w).map((r) => w.slice(r.start, r.end));
  assert.deepEqual(syl('budget'), ['bud', 'get']);
  assert.deepEqual(syl('agenda'), ['a', 'gen', 'da']);
  assert.deepEqual(syl('contract'), ['con', 'tract']);
  assert.deepEqual(syl('candle'), ['can', 'dle']);
  assert.deepEqual(syl('table'), ['ta', 'ble'], 'consonant + "le" stays a syllable');
  assert.deepEqual(syl('make'), ['make'], 'silent final e is not a syllable');
  assert.deepEqual(syl('fee'), ['fee']);
}

// 2. Prefix / root / suffix detection on TOEIC vocabulary
{
  assert.deepEqual(split('reimbursement'), ['re', 'im', 'burse', 'ment']);
  assert.deepEqual(kinds('reimbursement'), ['prefix', 'root', 'root', 'suffix']);
  assert.deepEqual(split('agreement'), ['agree', 'ment']);
  assert.deepEqual(split('replacement'), ['re', 'place', 'ment']);
  assert.deepEqual(split('unfortunately'), ['un', 'for', 'tu', 'nate', 'ly']);
  assert.deepEqual(split('performance'), ['per', 'form', 'ance']);
  assert.deepEqual(split('transportation'), ['trans', 'port', 'ation']);
  assert.deepEqual(split('employee'), ['em', 'ploy', 'ee']);
  assert.deepEqual(split('unable'), ['un', 'able']);
  assert.deepEqual(split('deadline'), ['dead', 'line'], 'compounds split into two roots');
  assert.deepEqual(split('warehouse'), ['ware', 'house']);
  assert.deepEqual(kinds('budget'), ['syllable', 'syllable']);
  assert.deepEqual(split('fee'), ['fee']);
  assert.deepEqual(kinds('fee'), ['word']);
  // look-alike prefixes must not be split
  assert.ok(!kinds('ready').includes('prefix'), '"ready" is not re-ady');
  assert.ok(!kinds('reason').includes('prefix'), '"reason" is not re-ason');
  assert.ok(!kinds('enough').includes('prefix'));
  assert.deepEqual(split('set up'), ['set', 'up'], 'phrases chunk per word');
}

// 3. Every chunking tiles the word exactly (no gaps / overlaps) and offsets match the text
{
  const words = [
    'budget',
    'agenda',
    'reimbursement',
    'accommodation',
    'negotiate',
    'check in',
    'set up',
    'headquarters',
    'executive',
    'transportation',
    'a',
    'ok',
  ];
  for (const word of words) {
    const chunks = segmentWordIntoChunks(word);
    const rebuilt = chunks.map((c) => c.text).join('');
    assert.equal(rebuilt, word.replace(/\s+/g, ''), `chunks tile ${word}`);
    for (const c of chunks) {
      assert.equal(word.slice(c.start, c.end), c.text, `offsets for ${word}`);
    }
  }
}

// 4. Selection rule: start from the root / heaviest syllable, grow root -> prefix -> suffix, deterministic
{
  const reimb = segmentWordIntoChunks('reimbursement');
  const pick = (target: number) => pickAuditionChunkSelection(reimb, target).map((i) => reimb[i].text);
  assert.deepEqual(pick(2), ['burse']);
  assert.deepEqual(pick(6), ['im', 'burse']);
  assert.deepEqual(pick(8), ['re', 'im', 'burse']);
  assert.deepEqual(pick(99), ['re', 'im', 'burse', 'ment']);

  const sel = pickAuditionChunkSelection(reimb, 2);
  assert.equal(describeChunkSelection(reimb, sel), AUDITION_CHUNK_LABELS.root);
  assert.equal(
    describeChunkSelection(reimb, pickAuditionChunkSelection(reimb, 8)),
    `${AUDITION_CHUNK_LABELS.prefix} + ${AUDITION_CHUNK_LABELS.root}`
  );
  assert.deepEqual(chunkSelectionToIndices(reimb, sel, 'reimbursement'), [4, 5, 6, 7, 8]);
}

// 5. Turn plans: 1 random letter first, then whole chunks, then the full word (monotonic ramp)
{
  const word = 'reimbursement';
  const turns = 10;
  let prev = 0;
  for (let t = 0; t < turns; t++) {
    const plan = computeAuditionTurnPlan({
      word,
      turnIndex: t,
      totalTurns: turns,
      progressiveEnabled: true,
      seed: 7,
    });
    assert.equal(plan.targetIndices.length, plan.requiredLetters);
    assert.equal(plan.activeTargetSlice, plan.targetIndices.map((i) => word[i]).join(''));
    assert.deepEqual(plan.targetIndices, [...plan.targetIndices].sort((a, b) => a - b));
    assert.ok(plan.requiredLetters >= prev, `ramp never shrinks (turn ${t})`);
    prev = plan.requiredLetters;
    if (t === 0) {
      assert.equal(plan.requiredLetters, 1);
      assert.equal(plan.isChunked, false, 'turn 1 stays a single random letter');
    } else if (!plan.isFullWord) {
      assert.equal(plan.isChunked, true);
      // a chunked target is a union of WHOLE chunks
      const chunks = plan.chunks!;
      const covered = chunkSelectionToIndices(chunks, plan.targetChunkIndices!, word);
      assert.deepEqual(covered, plan.targetIndices);
    }
  }
  const last = computeAuditionTurnPlan({
    word,
    turnIndex: turns - 1,
    totalTurns: turns,
    progressiveEnabled: true,
  });
  assert.equal(last.isFullWord, true);
  assert.equal(last.requiredLetters, word.length);

  // Phrases never type the space
  const phrase = computeAuditionTurnPlan({
    word: 'set up',
    turnIndex: 1,
    totalTurns: 6,
    progressiveEnabled: true,
  });
  assert.ok(!phrase.targetIndices.includes(3), 'space index is never a target key');
}

// 6. Keycap slots carry their chunk index so the UI can group them
{
  const plan = computeAuditionTurnPlan({
    word: 'reimbursement',
    turnIndex: 3,
    totalTurns: 12,
    progressiveEnabled: true,
  });
  const slots = buildAuditionCharSlots('reimbursement', '', 'full_visible', {
    targetIndices: plan.targetIndices,
    chunks: plan.chunks,
  });
  assert.equal(slots.length, 'reimbursement'.length);
  assert.ok(slots.every((s) => typeof s.chunkIndex === 'number'));
  assert.equal(slots[0].chunkIndex, 0);
  assert.equal(slots[slots.length - 1].chunkIndex, plan.chunks!.length - 1);
  const targetSlots = slots.filter((s) => s.isTargetKey);
  assert.equal(targetSlots.length, plan.requiredLetters);
}

// 7. UI wiring
{
  const game = fs.readFileSync(
    path.join(process.cwd(), 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
    'utf8'
  );
  for (const token of [
    'data-chunk-kind',
    'data-chunk-target',
    'AUDITION_CHUNK_LABELS',
    'chunkSummary',
    'Gõ cụm',
    'tiền tố · gốc từ · hậu tố',
  ]) {
    assert.ok(game.includes(token), `Game must contain ${token}`);
  }
}

console.log('✓ auditionWordChunks tests passed: syllables, prefix/root/suffix, selection rule, ramp & slots verified');
