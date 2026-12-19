import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDemoTestArcadeCards,
  buildScrambleSlots,
  computePersonalBests,
  computeWordScrambleScore,
  createWordScrambleDeck,
  maskWordInExampleSentence,
  scrambleLetterOrder,
} from '../vocabGames';

// 1. buildScrambleSlots handles single words, phrasal verbs, and hyphenated words
{
  const single = buildScrambleSlots('budget');
  assert.equal(single.targetLetters, 'BUDGET');
  assert.equal(single.slots.length, 6);
  assert.ok(single.slots.every((s) => s.kind === 'letter'));

  const phrasal = buildScrambleSlots('set up');
  assert.equal(phrasal.targetLetters, 'SETUP');
  assert.deepEqual(
    phrasal.slots.map((s) => (s.kind === 'separator' ? s.char : '_')),
    ['_', '_', '_', ' ', '_', '_']
  );
  assert.deepEqual(
    phrasal.slots.filter((s) => s.kind === 'letter').map((s) => s.letterIndex),
    [0, 1, 2, 3, 4]
  );

  const hyphen = buildScrambleSlots('follow-up');
  assert.equal(hyphen.targetLetters, 'FOLLOWUP');
  assert.equal(hyphen.slots.filter((s) => s.kind === 'separator').length, 1);
  assert.equal(hyphen.slots.find((s) => s.kind === 'separator')?.char, '-');
}

// 2. scrambleLetterOrder guarantees permutation differs from original when possible
{
  // Even with a worst-case RNG returning 0.9999 (identity Fisher-Yates), fallback must swap
  const worstCase = scrambleLetterOrder('CONTRACT', () => 0.9999);
  assert.notEqual(worstCase.map((t) => t.char).join(''), 'CONTRACT');
  assert.equal(worstCase.map((t) => t.char).sort().join(''), 'CONTRACT'.split('').sort().join(''));

  // Unique IDs even for repeated letters
  const ids = new Set(worstCase.map((t) => t.id));
  assert.equal(ids.size, 'CONTRACT'.length);

  // Uniform letters don't loop infinitely
  const uniform = scrambleLetterOrder('AAA', () => 0.5);
  assert.equal(uniform.length, 3);
  assert.equal(uniform.map((t) => t.char).join(''), 'AAA');
}

// 3. createWordScrambleDeck sizes & prefilledCount per difficulty
{
  const cards = buildDemoTestArcadeCards('stu-test-1');
  const easyDeck = createWordScrambleDeck(cards, 'easy', undefined, () => 0.42);
  assert.equal(easyDeck.length, 6);
  assert.ok(easyDeck.every((item) => item.prefilledCount === 1));
  assert.ok(easyDeck.every((item) => item.tiles.length === item.targetLetters.length));

  const medDeck = createWordScrambleDeck(cards, 'medium', undefined, () => 0.42);
  assert.equal(medDeck.length, 8);
  assert.ok(medDeck.every((item) => item.prefilledCount === 0));

  const hardDeck = createWordScrambleDeck(cards, 'hard', undefined, () => 0.42);
  assert.equal(hardDeck.length, 10);
  assert.ok(hardDeck.every((item) => item.prefilledCount === 0));
}

// 4. computeWordScrambleScore scales by difficulty, streak, and penalties with floor 20
{
  const cleanEasy = computeWordScrambleScore({
    wordLength: 6,
    wrongAttempts: 0,
    hintsUsed: 0,
    streak: 0,
    difficulty: 'easy',
  });
  const cleanHardStreak = computeWordScrambleScore({
    wordLength: 6,
    wrongAttempts: 0,
    hintsUsed: 0,
    streak: 3,
    difficulty: 'hard',
  });
  assert.equal(cleanEasy, 160);
  assert.ok(cleanHardStreak > cleanEasy);

  const heavilyPenalized = computeWordScrambleScore({
    wordLength: 2,
    wrongAttempts: 10,
    hintsUsed: 5,
    streak: 0,
    difficulty: 'easy',
  });
  assert.equal(heavilyPenalized, 20);
}

// 5. maskWordInExampleSentence masks target words & phrases cleanly
{
  const masked = maskWordInExampleSentence(
    'Please send the meeting agenda to all department heads.',
    'agenda'
  );
  assert.ok(!/agenda/i.test(masked));
  assert.ok(masked.includes('_____'));

  const maskedInflected = maskWordInExampleSentence(
    'The finance team reviewed the budgets yesterday.',
    'budget'
  );
  assert.ok(!/budgets/i.test(maskedInflected));

  const maskedPhrase = maskWordInExampleSentence(
    'The technicians arrived early to set up the projector.',
    'set up'
  );
  assert.ok(!/set up/i.test(maskedPhrase));
}

// 6. computePersonalBests tracks word_scramble sessions independently
{
  const bests = computePersonalBests([
    {
      id: 'ws-1',
      student_id: 's1',
      game_type: 'word_scramble',
      score: 1240,
      duration_seconds: 68,
      accuracy: 88,
      missed_words: ['agenda'],
      played_at: '2026-12-19T03:00:00Z',
    },
    {
      id: 'ws-2',
      student_id: 's1',
      game_type: 'word_scramble',
      score: 1580,
      duration_seconds: 52,
      accuracy: 100,
      missed_words: [],
      played_at: '2026-12-19T03:05:00Z',
    },
  ]);
  assert.equal(bests.word_scramble?.bestScore, 1580);
  assert.equal(bests.word_scramble?.fastestSeconds, 52);
  assert.equal(bests.word_scramble?.bestAccuracy, 100);
  assert.equal(bests.word_scramble?.sessionsCount, 2);
  assert.equal(bests.word_search, null);
}

// 7. Migration 070 allows word_scramble in CHECK constraint & save_vocab_game_session
{
  const migSrc = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/070_vocab_word_scramble_game_type.sql'),
    'utf8'
  );
  assert.ok(migSrc.includes("'word_scramble'"));
  assert.ok(migSrc.includes('save_vocab_game_session'));
  assert.ok(migSrc.toLowerCase().includes('notify pgrst'));
  assert.ok(migSrc.toLowerCase().includes('revoke all on function'));
}

console.log('✓ vocabWordScramble.test.ts: All Word Scramble assertions passed!');
