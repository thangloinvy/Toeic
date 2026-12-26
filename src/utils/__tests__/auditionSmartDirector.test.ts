import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { VocabCardRecord, VocabGameSessionRecord } from '../../types';
import {
  AUDITION_MIN_SONG_SEC,
  AUDITION_PAUSE_MAX_SEC,
  buildAuditionPostDanceReport,
  computeAuditionTimingOffsetMs,
  computeAuditionWordWeakness,
  computeEffectiveSongDurationSec,
  createAuditionDirectorState,
  formatAuditionDurationClock,
  formatTimingOffsetLabel,
  isQualifyingAuditionPersonalBest,
  pickNextAuditionTurn,
  recordAuditionTurnOutcome,
} from '../auditionSmartDirector';
import { computePersonalBests } from '../vocabGames';
import {
  demoGetStudentAuditionHistory,
  demoGetTeacherStudentAuditionAnalytics,
  demoSaveAuditionSessionAnalytics,
} from '../../services/demoStore';

function makeCard(
  id: string,
  word: string,
  overrides: Partial<VocabCardRecord> = {}
): VocabCardRecord {
  return {
    id,
    student_id: 'stu-1',
    word,
    part_of_speech: 'n.',
    common_trap_meaning: '',
    toeic_meaning: `nghĩa của ${word}`,
    example_sentence: `Example with ${word}.`,
    source_label: 'Test',
    cohort: 'recent',
    status: 'approved',
    requested_by: 'teacher',
    next_review_at: '2026-01-01T00:00:00.000Z',
    mastery_level: 1,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 1. Song Duration Math (Synth finite + Outro, Teacher short loop >= 90s, playEndSec)
// ---------------------------------------------------------------------------
const synthPlan = computeEffectiveSongDurationSec({
  isTeacherTrack: false,
  bpm: 92,
});
assert.equal(synthPlan.shouldLoop, false);
assert.ok(
  synthPlan.activeDurationSec >= 100 && synthPlan.activeDurationSec <= 140,
  `Synth active duration should be ~2 minutes, got ${synthPlan.activeDurationSec}`
);
assert.ok(synthPlan.outroSec > 3, 'Synth track must allocate a 2-bar musical outro');
assert.equal(synthPlan.mainBars !== null && synthPlan.outroBars === 2, true);

const shortTeacherPlan = computeEffectiveSongDurationSec({
  isTeacherTrack: true,
  bpm: 120,
  firstBeatSec: 0,
  decodedDurationSec: 36,
});
assert.equal(shortTeacherPlan.shouldLoop, true);
assert.ok(
  shortTeacherPlan.activeDurationSec >= AUDITION_MIN_SONG_SEC,
  `Short <90s songs must loop on whole bars to reach >=90s, got ${shortTeacherPlan.activeDurationSec}`
);

const trimmedTeacherPlan = computeEffectiveSongDurationSec({
  isTeacherTrack: true,
  bpm: 120,
  firstBeatSec: 2,
  decodedDurationSec: 320,
  playEndSec: 182,
});
assert.equal(trimmedTeacherPlan.shouldLoop, false);
assert.equal(Math.round(trimmedTeacherPlan.activeDurationSec), 180);
assert.equal(trimmedTeacherPlan.effectiveEndSec, 182);

assert.equal(formatAuditionDurationClock(125), '02:05');

// ---------------------------------------------------------------------------
// 2. Smart Weakness Scoring (SRS + Audition History)
// ---------------------------------------------------------------------------
const nowMs = Date.parse('2026-06-01T00:00:00.000Z');
const masteredCard = makeCard('c1', 'budget', {
  mastery_level: 5,
  next_review_at: '2026-07-01T00:00:00.000Z',
  en_to_vi_correct: 8,
  en_to_vi_wrong: 0,
  last_reviewed_at: '2026-05-30T00:00:00.000Z',
});
const weakDueCard = makeCard('c2', 'reimbursement', {
  mastery_level: 0,
  next_review_at: '2026-05-20T00:00:00.000Z',
  en_to_vi_wrong: 3,
  en_to_vi_correct: 1,
});
const strongResult = computeAuditionWordWeakness(masteredCard, null, nowMs);
const weakResult = computeAuditionWordWeakness(weakDueCard, null, nowMs);
assert.ok(
  weakResult.score > strongResult.score,
  'Overdue low-mastery card with errors must outscore mastered card'
);
assert.equal(strongResult.tier, 'strong');
assert.equal(weakResult.tier, 'weak');

const auditionPenalized = computeAuditionWordWeakness(
  masteredCard,
  {
    word_key: 'budget',
    word: 'budget',
    total_attempts: 3,
    clean_hits: 1,
    miss_count: 2,
    bad_count: 1,
    wrong_key_count: 5,
    avg_timing_offset_ms: 140,
    last_bucket: 'urgent',
    last_played_at: '2026-05-31T00:00:00.000Z',
  },
  nowMs
);
assert.ok(
  auditionPenalized.score > strongResult.score + 35,
  'Prior Audition misses/wrong keys must raise weakness score for next match'
);

// ---------------------------------------------------------------------------
// 3. Smart In-Match Director: Warmup -> Per-Word Mastery -> Finish Move -> Outro
//    Plus >=3 turn cooldown & repeat difficulty escalation
// ---------------------------------------------------------------------------
const cards = [
  weakDueCard,
  makeCard('c3', 'accommodation', { mastery_level: 1 }),
  makeCard('c4', 'negotiate', { mastery_level: 2 }),
  makeCard('c5', 'contract', { mastery_level: 2 }),
  masteredCard,
];

let director = createAuditionDirectorState({
  poolCards: cards,
  seed: 42,
  nowMs,
});

// Turn 0 & Turn 1: 1 random letter warm-up
const t0 = pickNextAuditionTurn(director, {
  bpm: 110,
  paceMode: 'normal',
  promptMode: 'full_visible',
  progressiveEnabled: true,
  activeDurationSec: 120,
  remainingActiveSec: 120,
});
assert.equal(t0.shouldEnterOutro, false);
assert.equal(t0.plan?.requiredLetters, 1, 'Turn 0 must start with 1 random letter');
director = recordAuditionTurnOutcome(director, {
  wordKey: t0.entry!.wordKey,
  grade: 'MISS',
  wrongKeyCount: 2,
  requiredLetters: t0.plan!.requiredLetters,
  isFullWord: false,
  isFinishMove: false,
});

const t1 = pickNextAuditionTurn(director, {
  bpm: 110,
  paceMode: 'normal',
  promptMode: 'full_visible',
  progressiveEnabled: true,
  activeDurationSec: 120,
  remainingActiveSec: 114,
});
assert.equal(t1.plan?.requiredLetters, 1, 'Turn 1 must stay warm-up 1 letter');
assert.notEqual(t1.entry?.wordKey, t0.entry?.wordKey, 'Must not repeat immediately');
director = recordAuditionTurnOutcome(director, {
  wordKey: t1.entry!.wordKey,
  grade: 'PERFECT',
  wrongKeyCount: 0,
  requiredLetters: t1.plan!.requiredLetters,
  isFullWord: false,
  isFinishMove: false,
});

// Play turns 2, 3, 4 cleanly; verify cooldown respects >= 3 turns
const seenIn23: string[] = [];
for (let i = 0; i < 3; i++) {
  const turn = pickNextAuditionTurn(director, {
    bpm: 110,
    paceMode: 'normal',
    promptMode: 'full_visible',
    progressiveEnabled: true,
    activeDurationSec: 120,
    remainingActiveSec: 100 - i * 6,
  });
  assert.equal(turn.shouldEnterOutro, false);
  assert.ok(turn.entry);
  if (i < 2) {
    assert.notEqual(
      turn.entry.wordKey,
      t0.entry!.wordKey,
      'Cooldown must keep at least 3 turns before repeating missed word'
    );
  }
  seenIn23.push(turn.entry.wordKey);
  director = recordAuditionTurnOutcome(director, {
    wordKey: turn.entry.wordKey,
    grade: 'GREAT',
    wrongKeyCount: 0,
    requiredLetters: turn.plan!.requiredLetters,
    isFullWord: turn.plan!.isFullWord,
    isFinishMove: turn.plan!.isFinishMove,
  });
}

// Now after cooldown, the missed t0 word can repeat and must escalate (>= 2 letters, never back to 1)
const tAfterCooldown = pickNextAuditionTurn(director, {
  bpm: 110,
  paceMode: 'normal',
  promptMode: 'full_visible',
  progressiveEnabled: true,
  activeDurationSec: 120,
  remainingActiveSec: 75,
});
assert.equal(tAfterCooldown.shouldEnterOutro, false);
assert.ok(
  (tAfterCooldown.plan?.requiredLetters ?? 0) >= 2,
  'Middle/repeat turn must require >= 2 letters (chunk or full word)'
);

// Final ~15% of song enters Full Word + Finish Move
const tFinish = pickNextAuditionTurn(director, {
  bpm: 110,
  paceMode: 'normal',
  promptMode: 'full_visible',
  progressiveEnabled: true,
  activeDurationSec: 120,
  remainingActiveSec: 14,
});
assert.equal(tFinish.shouldEnterOutro, false);
assert.equal(tFinish.plan?.isFinishMove, true);
assert.equal(tFinish.plan?.isFullWord, true);

// When remaining song time cannot fit another turn, signal natural outro instead of cutting mid-turn
const tOutro = pickNextAuditionTurn(director, {
  bpm: 110,
  paceMode: 'normal',
  promptMode: 'full_visible',
  progressiveEnabled: true,
  activeDurationSec: 120,
  remainingActiveSec: 1.5,
});
assert.equal(tOutro.shouldEnterOutro, true);

// ---------------------------------------------------------------------------
// 4. Timing Offset Labels & Post-Dance Report Aggregation
// ---------------------------------------------------------------------------
const earlyMs = computeAuditionTimingOffsetMs(0.70, 5.0);
const exactMs = computeAuditionTimingOffsetMs(0.78, 5.0);
const lateMs = computeAuditionTimingOffsetMs(0.88, 5.0);
assert.ok(earlyMs < -100);
assert.ok(formatTimingOffsetLabel(earlyMs).startsWith('Sớm '));
assert.equal(formatTimingOffsetLabel(exactMs), 'Chuẩn');
assert.ok(lateMs > 100);
assert.ok(formatTimingOffsetLabel(lateMs).startsWith('Trễ '));

const prevSessions: VocabGameSessionRecord[] = [
  {
    id: 'prev-1',
    student_id: 'stu-1',
    game_type: 'audition',
    score: 2500,
    duration_seconds: 120,
    accuracy: 80,
    missed_words: [],
    is_completed: true,
    played_at: '2026-05-29T10:00:00.000Z',
  },
  {
    id: 'prev-partial',
    student_id: 'stu-1',
    game_type: 'audition',
    score: 99999,
    duration_seconds: 25,
    accuracy: 100,
    missed_words: [],
    is_completed: false,
    played_at: '2026-05-30T10:00:00.000Z',
  },
];

// Partial sessions must NEVER count as personal bests
const pb = computePersonalBests(prevSessions);
assert.equal(pb.audition?.bestScore, 2500);
assert.equal(pb.audition?.sessionsCount, 1);

const report = buildAuditionPostDanceReport({
  attempts: [
    {
      turnIndex: 0,
      word: 'reimbursement',
      meaning: 'hoàn trả chi phí',
      partOfSpeech: 'n.',
      grade: 'MISS',
      points: 0,
      timingOffsetMs: 400,
      wrongKeys: ['A', 'X'],
      chunkKinds: ['prefix', 'root'],
      chunkSummary: 'Tiền tố + Gốc từ',
      isFullWord: false,
      isFinishMove: false,
    },
    {
      turnIndex: 1,
      word: 'budget',
      meaning: 'ngân sách',
      partOfSpeech: 'n.',
      grade: 'PERFECT',
      points: 1200,
      timingOffsetMs: -10,
      wrongKeys: [],
      chunkKinds: ['syllable'],
      chunkSummary: 'Âm tiết',
      isFullWord: true,
      isFinishMove: false,
    },
    {
      turnIndex: 2,
      word: 'contract',
      meaning: 'hợp đồng',
      partOfSpeech: 'n.',
      grade: 'GREAT',
      points: 700,
      timingOffsetMs: -320,
      wrongKeys: ['K', 'T'],
      chunkKinds: ['syllable'],
      chunkSummary: 'Âm tiết',
      isFullWord: false,
      isFinishMove: false,
    },
  ],
  score: 3200,
  durationSeconds: 122,
  maxCombo: 3,
  maxPerfectChain: 1,
  trackId: 'seoul_pop',
  trackTitle: 'Seoul Starlight Pop',
  bpm: 92,
  paceMode: 'normal',
  promptMode: 'full_visible',
  battleMode: 'rival_dancer',
  songDurationSec: 120,
  rivalName: 'Kai',
  rivalScore: 2800,
  previousSessions: prevSessions,
  isCompleted: true,
});

assert.equal(report.buckets.urgent.length, 1);
assert.equal(report.buckets.urgent[0].word, 'reimbursement');
assert.equal(report.buckets.weak.length, 1);
assert.equal(report.buckets.weak[0].word, 'contract');
assert.equal(report.buckets.mastered.length, 1);
assert.equal(report.buckets.mastered[0].word, 'budget');

assert.ok(report.chunkBreakdown.some((c) => c.kind === 'prefix' && c.errors === 1));
assert.equal(report.comparison.previousBestScore, 2500);
assert.equal(report.comparison.scoreDeltaVsAvg, 700);
assert.equal(report.wordResultsPayload.length, 3);

// ---------------------------------------------------------------------------
// 5. Static Security, Audio & UX Regression Guards
// ---------------------------------------------------------------------------
const migration066 = fs.readFileSync(
  path.join(process.cwd(), 'supabase/migrations/066_audition_full_song_analytics.sql'),
  'utf8'
);
assert.ok(migration066.includes('play_end_sec'));
assert.ok(migration066.includes('audition_word_attempts'));
assert.ok(migration066.includes('save_audition_session_analytics'));
assert.ok(migration066.includes('get_student_audition_history'));
assert.ok(migration066.includes('get_teacher_student_audition_analytics'));
assert.ok(/notify\s+pgrst/i.test(migration066));

const gameSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/vocab/arcade/VocabAuditionGame.tsx'),
  'utf8'
);
assert.equal(AUDITION_PAUSE_MAX_SEC, 60);
assert.equal(
  gameSrc.includes('pauseCountdownSec'),
  false,
  'Pause must not auto-resume after a 60s countdown'
);
assert.ok(gameSrc.includes('pauseElapsedSec'));
assert.ok(gameSrc.includes('data-audition-pause-overlay'));
assert.ok(gameSrc.includes('data-audition-exit-modal'));
assert.ok(gameSrc.includes('data-audition-outro'));
assert.ok(gameSrc.includes('handleEquipAvatarOption'));
assert.ok(gameSrc.includes('data-audition-character-shortcut'));
assert.ok(gameSrc.includes('allowDanceOverride'));
assert.equal(gameSrc.includes('setRoundLimit'), false, 'Old 8/12/16 round picker must be removed');

const stageSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/vocab/arcade/Audition3DStage.tsx'),
  'utf8'
);
assert.ok(stageSrc.includes('hasAppliedPose'));
assert.ok(stageSrc.includes('switchedThisFrame || !actor.hasAppliedPose'));

const engineSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/utils/vocabAuditionEngine.ts'),
  'utf8'
);
assert.ok(engineSrc.includes('NO metronome/tick sound while playing'));
assert.ok(engineSrc.includes('beginOutro'));

// ---------------------------------------------------------------------------
// 6. Demo Store Round-Trip Persistence (loadDemoSnapshot retains auditionWordAttempts)
// ---------------------------------------------------------------------------
{
  const mem = new Map<string, string>();
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() {
        return mem.size;
      },
      clear: () => mem.clear(),
      getItem: (k: string) => mem.get(k) ?? null,
      key: (i: number) => Array.from(mem.keys())[i] ?? null,
      removeItem: (k: string) => {
        mem.delete(k);
      },
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    } satisfies Storage,
  });

  try {
    const savedDemoSession = demoSaveAuditionSessionAnalytics({
      pin: '5678',
      score: 1850,
      durationSeconds: 95,
      accuracy: 75,
      missedWords: ['reimbursement'],
      isCompleted: true,
      summary: report.summaryPayload,
      wordResults: report.wordResultsPayload,
    });
    assert.equal(savedDemoSession.is_completed, true);

    const stuHist = demoGetStudentAuditionHistory('5678', 10);
    assert.ok(stuHist.sessions.some((s) => s.id === savedDemoSession.id));
    assert.ok(
      stuHist.word_stats.some((w) => w.word_key === 'reimbursement' && w.wrong_key_count >= 2),
      'Student Audition history must preserve word_stats across save/load'
    );

    const teacherStats = demoGetTeacherStudentAuditionAnalytics(savedDemoSession.student_id, 10);
    assert.ok(
      teacherStats.weak_words.some(
        (w) => w.word_key === 'reimbursement' && (w.wrong_keys ?? []).includes('A')
      ),
      'Teacher Audition analytics must preserve weak words & wrong_keys across save/load'
    );
    assert.ok(
      teacherStats.chunk_stats.some((c) => c.kind === 'prefix' && c.errors >= 1),
      'Teacher Audition analytics must aggregate chunk_stats across save/load'
    );
  } finally {
    if (prevStorage) {
      Object.defineProperty(globalThis, 'localStorage', prevStorage);
    }
  }
}

// ---------------------------------------------------------------------------
// 7. Personal Best Qualification Guard & English vs Rhythm Separation
// ---------------------------------------------------------------------------
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: true,
    score: 0,
    totalTurns: 11,
    cleanHits: 0,
    accuracy: 0,
    previousBestScore: null,
  }),
  false,
  'First completed match with 0 points / 11 MISS must NEVER count as Personal Best'
);
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: true,
    score: 500,
    totalTurns: 5,
    cleanHits: 0,
    accuracy: 20,
    previousBestScore: null,
  }),
  false,
  'Match with zero clean on-beat hits must not count as PB'
);
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: true,
    score: 3200,
    totalTurns: 6,
    cleanHits: 4,
    accuracy: 67,
    previousBestScore: null,
  }),
  true,
  'First completed match with positive score and >= 50% accuracy counts as PB'
);
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: true,
    score: 3500,
    totalTurns: 6,
    cleanHits: 5,
    accuracy: 83,
    previousBestScore: 3200,
  }),
  true,
  'Beating previous best counts as PB'
);
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: true,
    score: 3200,
    totalTurns: 6,
    cleanHits: 5,
    accuracy: 83,
    previousBestScore: 3200,
  }),
  false,
  'Tying previous best must not count as new PB'
);
assert.equal(
  isQualifyingAuditionPersonalBest({
    isCompleted: false,
    score: 9999,
    totalTurns: 6,
    cleanHits: 6,
    accuracy: 100,
    previousBestScore: 1000,
  }),
  false,
  'Incomplete match must never count as PB'
);

const splitReport = buildAuditionPostDanceReport({
  attempts: [
    {
      turnIndex: 0,
      word: 'inventory',
      meaning: 'hàng tồn kho',
      partOfSpeech: 'n.',
      grade: 'MISS',
      points: 0,
      timingOffsetMs: -950,
      wrongKeys: [],
      chunkKinds: ['syllable'],
      chunkSummary: 'Âm tiết',
      isFullWord: true,
      isFinishMove: false,
      spellingCorrect: true,
      failureCategory: 'timing',
      failureCode: 'too_early',
    },
    {
      turnIndex: 1,
      word: 'deadline',
      meaning: 'hạn chót',
      partOfSpeech: 'n.',
      grade: 'MISS',
      points: 0,
      timingOffsetMs: 1050,
      wrongKeys: ['Z'],
      chunkKinds: ['root'],
      chunkSummary: 'Gốc từ',
      isFullWord: true,
      isFinishMove: false,
      spellingCorrect: false,
      failureCategory: 'spelling',
      failureCode: 'wrong_key_typing',
    },
    {
      turnIndex: 2,
      word: 'budget',
      meaning: 'ngân sách',
      partOfSpeech: 'n.',
      grade: 'PERFECT',
      points: 1200,
      timingOffsetMs: 0,
      wrongKeys: [],
      chunkKinds: ['syllable'],
      chunkSummary: 'Âm tiết',
      isFullWord: true,
      isFinishMove: false,
      spellingCorrect: true,
      failureCategory: null,
      failureCode: null,
    },
  ],
  score: 1200,
  durationSeconds: 90,
  maxCombo: 1,
  maxPerfectChain: 1,
  trackId: 'seoul_pop',
  trackTitle: 'Seoul Starlight Pop',
  bpm: 92,
  paceMode: 'normal',
  promptMode: 'full_visible',
  battleMode: 'solo',
  songDurationSec: 90,
  previousSessions: [],
  isCompleted: true,
});

assert.equal(splitReport.englishSkill.spellingAccuracyPct, 67);
assert.deepEqual(splitReport.englishSkill.timingOnlyMissWords, ['inventory']);
assert.deepEqual(
  splitReport.buckets.mastered.map((w) => w.word).sort(),
  ['budget', 'inventory']
);
assert.deepEqual(
  splitReport.buckets.urgent.map((w) => w.word),
  ['deadline']
);
assert.equal(splitReport.gameSkill.rhythmAccuracyPct, 33);
assert.equal(splitReport.gameSkill.timingOnlyMissCount, 1);
assert.equal(splitReport.gameSkill.spellingMissCount, 1);
assert.equal(splitReport.gameSkill.timingTendency, 'early');

// Zero-score 11-MISS full report
const zeroReport = buildAuditionPostDanceReport({
  attempts: Array.from({ length: 11 }, (_, idx) => ({
    turnIndex: idx,
    word: `word${idx}`,
    meaning: `nghĩa ${idx}`,
    grade: 'MISS' as const,
    points: 0,
    timingOffsetMs: 1050,
    wrongKeys: [],
    chunkKinds: ['word' as const],
    chunkSummary: 'Full từ',
    isFullWord: true,
    isFinishMove: false,
    spellingCorrect: false,
    failureCategory: 'spelling' as const,
    failureCode: 'incomplete_typing' as const,
  })),
  score: 0,
  durationSeconds: 110,
  maxCombo: 0,
  maxPerfectChain: 0,
  trackId: 'seoul_pop',
  trackTitle: 'Seoul Starlight Pop',
  bpm: 92,
  paceMode: 'normal',
  promptMode: 'full_visible',
  battleMode: 'solo',
  songDurationSec: 110,
  previousSessions: [],
  isCompleted: true,
});
assert.equal(zeroReport.personalProgress.isNewPersonalBest, false);
assert.ok(zeroReport.personalProgress.nextGoalTitle.length > 0);
assert.ok(zeroReport.personalProgress.nextGoalHint.length > 0);

// Source guards on AuditionPostDanceReport.tsx & VocabAuditionGame.tsx
const reportSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/components/vocab/arcade/AuditionPostDanceReport.tsx'),
  'utf8'
);
assert.ok(reportSrc.includes('data-audition-report-group="english"'));
assert.ok(reportSrc.includes('data-audition-report-group="game"'));
assert.ok(reportSrc.includes('data-audition-report-group="progress"'));
assert.ok(reportSrc.includes('Kỹ năng tiếng Anh'));
assert.ok(reportSrc.includes('Kỹ năng chơi game'));
assert.ok(reportSrc.includes('Tiến bộ cá nhân'));
assert.ok(reportSrc.includes('Flashcard'));
assert.ok(reportSrc.includes('onReviewMissedInFlashcard'));
assert.ok(reportSrc.includes('score > 0'));
assert.ok(
  gameSrc.includes('report.personalProgress.isNewPersonalBest'),
  'VocabAuditionGame must delegate PB qualification to report.personalProgress.isNewPersonalBest'
);
assert.equal(
  gameSrc.includes('bestScore == null || finalScore > bestScore'),
  false,
  'Legacy 0-score PB bug must be removed from VocabAuditionGame'
);

console.log('✓ auditionSmartDirector.test.ts: full-song director, outro, analytics & safety guards verified.');
