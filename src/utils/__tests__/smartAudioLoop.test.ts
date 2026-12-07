import { resolveQuestionAudioUrl, resolveQuestionAudioWithMeta } from '../audioSourceResolver';
import {
  clampAudioRange,
  createCursorFallbackLoopRange,
  estimateAudioAnswerSegments,
} from '../audioAnswerSegmentEstimator';
import {
  mergeAnswerLoopRangeIntoDiagnosticEvidence,
  mergeTaughtIntoDiagnosticEvidence,
  preserveTaughtOnEvidence,
} from '../errorTaughtStore';
import type { QuestionRecord } from '../../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed') {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string) {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${String(expected)}, got ${String(actual)}`
      );
    }
  },
};

function makeQuestion(overrides: Partial<QuestionRecord>): QuestionRecord {
  return {
    id: 'q-default',
    assignment_id: 'asg-default',
    order_index: 1,
    part: 2,
    source_label: 'ETS 2022 - Test 1 - Q7',
    question_text: 'Where is the meeting?',
    options: { A: 'Opt A', B: 'Opt B', C: 'Opt C', D: 'Opt D' },
    correct_option: 'B',
    explanation: '',
    ...overrides,
  };
}

function main() {
  // 1. Tier 1: Direct URL (HTTPS and /audio/*.m4a), rejects tts:// & data:audio/
  const t1Direct = resolveQuestionAudioWithMeta(
    { part: 2, audio_url: 'https://cdn.example.com/2022-T1-Q7.mp3' },
    []
  );
  assert.equal(t1Direct.audioUrl, 'https://cdn.example.com/2022-T1-Q7.mp3');
  assert.equal(t1Direct.tier, 1);

  const t1Local = resolveQuestionAudioWithMeta(
    { part: 2, audioUrl: '/audio/demo-2022-t1-q15.m4a' },
    []
  );
  assert.equal(t1Local.audioUrl, '/audio/demo-2022-t1-q15.m4a');
  assert.equal(t1Local.tier, 1);

  assert.equal(
    resolveQuestionAudioUrl({ part: 2, audio_url: 'tts://fake prompt' }, []),
    null
  );
  assert.equal(
    resolveQuestionAudioUrl({ part: 2, audio_url: 'data:audio/mp3;base64,AAA' }, []),
    null
  );

  // Reading Part 5-7 returns null
  assert.equal(
    resolveQuestionAudioUrl(
      { part: 5, audio_url: 'https://cdn.example.com/should-ignore.mp3' },
      []
    ),
    null
  );

  // 2. Tier 2: Sibling group_id & Part 3/4 preceding cluster inheritance (Q32 -> Q33, Q34)
  const q32 = makeQuestion({
    id: 'q32',
    assignment_id: 'asg-p3',
    order_index: 32,
    part: 3,
    group_id: null,
    source_label: 'ETS 2022 - Test 1 - Q32',
    audio_url: 'https://cdn.example.com/2022-T1-32-34.mp3',
  });
  const q33 = makeQuestion({
    id: 'q33',
    assignment_id: 'asg-p3',
    order_index: 33,
    part: 3,
    group_id: null,
    source_label: 'ETS 2022 - Test 1 - Q33',
    audio_url: null,
  });
  const q34 = makeQuestion({
    id: 'q34',
    assignment_id: 'asg-p3',
    order_index: 34,
    part: 3,
    group_id: null,
    source_label: 'ETS 2022 - Test 1 - Q34',
    audio_url: null,
  });

  const t2Cluster = resolveQuestionAudioWithMeta(q34, [
    { id: 'asg-p3', questions: [q32, q33, q34] },
  ]);
  assert.equal(t2Cluster.audioUrl, 'https://cdn.example.com/2022-T1-32-34.mp3');
  assert.equal(t2Cluster.tier, 2);

  // 3. Tier 3: Cross-assignment inheritance by canonical code 2022-T1-Q7
  const origQ7 = makeQuestion({
    id: 'orig-q7',
    assignment_id: 'asg-full',
    part: 2,
    source_label: 'ETS 2022 - Test 1 - Q07',
    audio_url: 'https://cdn.example.com/ets22-t1-q07.mp3',
  });
  const hwQ7 = makeQuestion({
    id: 'hw-q7',
    assignment_id: 'asg-hw',
    part: 2,
    source_label: '2022-T1-Q7',
    audio_url: null,
  });
  const t3Cross = resolveQuestionAudioWithMeta(hwQ7, [
    { id: 'asg-full', questions: [origQ7] },
    { id: 'asg-hw', questions: [hwQ7] },
  ]);
  assert.equal(t3Cross.audioUrl, 'https://cdn.example.com/ets22-t1-q07.mp3');
  assert.equal(t3Cross.tier, 3);

  // 4. Tier 4: Parent assignment shared audio_url fallback
  const orphanQ = makeQuestion({
    id: 'q-orphan',
    assignment_id: 'asg-shared',
    part: 4,
    source_label: 'Custom Track Q1',
    audio_url: null,
  });
  const t4Parent = resolveQuestionAudioWithMeta(orphanQ, [
    {
      id: 'asg-shared',
      audio_url: 'https://cdn.example.com/shared-full-listening.mp3',
      questions: [orphanQ],
    },
  ]);
  assert.equal(t4Parent.audioUrl, 'https://cdn.example.com/shared-full-listening.mp3');
  assert.equal(t4Parent.tier, 4);

  // 5. estimateAudioAnswerSegments: Part 2 auto-estimation + ascending quickJumps
  const p2Est = estimateAudioAnswerSegments({
    duration: 16.0,
    part: 2,
    audioScript:
      "Where did you put the revised budget proposal?\n(A) We need to propose a new schedule.\n(B) On Mr. Henderson's desk this morning.\n(C) Yes, the budget was approved.",
    correctOption: 'B',
    selectedOption: 'C',
  });
  assert.equal(p2Est.estimationSource, 'part12_script');
  assert.equal(p2Est.quickJumps.length, 4);
  assert.ok(p2Est.stemRange && p2Est.keyRange && p2Est.distractorRange);
  assert.ok(p2Est.stemRange!.startSec < p2Est.keyRange!.startSec);
  assert.ok(p2Est.keyRange!.startSec < p2Est.distractorRange!.startSec);

  // 6. Priority 1: Saved custom range overrides keyRange while preserving stemRange & quickJumps
  const p2Saved = estimateAudioAnswerSegments({
    duration: 16.0,
    part: 2,
    audioScript:
      "Where did you put the revised budget proposal?\n(A) We need to propose a new schedule.\n(B) On Mr. Henderson's desk this morning.\n(C) Yes, the budget was approved.",
    correctOption: 'B',
    selectedOption: 'C',
    savedLoopRange: {
      startSec: 7.4,
      endSec: 11.2,
      updatedAt: '2026-12-07T08:00:00.000Z',
      source: 'manual',
    },
  });
  assert.equal(p2Saved.estimationSource, 'saved');
  assert.equal(p2Saved.hasSavedCustomRange, true);
  assert.equal(p2Saved.keyRange?.startSec, 7.4);
  assert.equal(p2Saved.keyRange?.endSec, 11.2);
  assert.ok(p2Saved.stemRange !== null);
  assert.equal(p2Saved.quickJumps.length, 4);

  // 7. Priority 3: Part 4 evidence sentence matching & script highlight
  const p4Est = estimateAudioAnswerSegments({
    duration: 24.0,
    part: 4,
    audioScript:
      'Welcome to the annual conference. Lunch vouchers can be picked up at the registration counter near the main lobby until 11:30 A.M. Sessions begin right after the keynote.',
    options: {
      A: 'Inside Ballroom B',
      B: 'At the east entrance',
      C: 'At the check-in desk',
      D: 'At the downtown train station',
    },
    correctOption: 'C',
    selectedOption: 'B',
    evidenceSentence:
      'lunch vouchers can be picked up at the registration counter near the main lobby',
  });
  assert.equal(p4Est.estimationSource, 'part34_script_match');
  assert.equal(
    p4Est.matchedScriptSentence,
    'Lunch vouchers can be picked up at the registration counter near the main lobby until 11:30 A.M.'
  );
  assert.ok(
    p4Est.keyRange &&
      p4Est.keyRange.startSec >= 0 &&
      p4Est.keyRange.endSec <= 24.0 &&
      p4Est.keyRange.endSec > p4Est.keyRange.startSec
  );

  // 8. Priority 4 & cursor fallback clamping
  const noScript = estimateAudioAnswerSegments({
    duration: 18.0,
    part: 4,
    audioScript: '',
    correctOption: 'A',
  });
  assert.equal(noScript.estimationSource, 'fallback_cursor');
  assert.equal(noScript.keyRange, null);
  const cursorWin = createCursorFallbackLoopRange(1.0, 18.0);
  assert.equal(cursorWin.startSec, 0);
  assert.equal(cursorWin.endSec, 5);
  const clamped = clampAudioRange(15, 12, 18);
  assert.ok(clamped.endSec > clamped.startSec && clamped.endSec <= 18);

  // 9. preserveTaughtOnEvidence retains both taught_in_class and answer_loop_range
  const evWithTaught = mergeTaughtIntoDiagnosticEvidence(
    null,
    true,
    '2026-12-07T08:00:00.000Z'
  );
  const evWithLoop = mergeAnswerLoopRangeIntoDiagnosticEvidence(evWithTaught, {
    startSec: 4.5,
    endSec: 8.2,
    updatedAt: '2026-12-07T08:10:00.000Z',
    source: 'drag',
  });
  const refreshed = preserveTaughtOnEvidence(
    {
      script_mode: 'full',
      selected_option: 'C',
      correct_option: 'B',
      script_highlights: [],
    },
    evWithLoop
  );
  assert.equal(refreshed?.taught_in_class, true);
  assert.equal(refreshed?.answer_loop_range?.startSec, 4.5);
  assert.equal(refreshed?.answer_loop_range?.endSec, 8.2);

  console.log('smartAudioLoop tests: all assertions passed');
}

main();
