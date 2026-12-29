import assert from 'node:assert/strict';
import {
  LISTENING_TF_SPEED_OPTIONS,
  computeTrueFalseReviewScore,
  countTrueFalseAnswered,
  formatClockSec,
  formatSpeedLabel,
  groupTrueFalseItemsBySpeaker,
  hasEvidenceWindow,
  isListeningTrueFalseActivity,
  nextKeyboardTrueFalseIndex,
  normalizeTrueFalseReasonsMap,
  sanitizeTrueFalseItem,
  shouldRevealTranscriptAfterEvidencePlay,
  validateAudioMaxPlays,
} from '../listeningTrueFalseTemplate';
import {
  getTrueFalseReasonAnswerKey,
  TRUE_FALSE_REASON_PREFIX,
  type TrueFalseItem,
} from '../../types/reading';
import { buildAutoActivityReviewSummary } from '../readingGradingStudioModel';

console.log('Running listeningTrueFalseTemplate.test.ts...');

// 1. Speed presets match 0.85x / 1.0x / 1.15x
assert.deepEqual([...LISTENING_TF_SPEED_OPTIONS], [0.85, 1, 1.15]);
assert.equal(formatSpeedLabel(0.85), '0.85x');
assert.equal(formatSpeedLabel(1), '1.0x');
assert.equal(formatSpeedLabel(1.15), '1.15x');
assert.equal(formatClockSec(0), '00:00');
assert.equal(formatClockSec(65.9), '01:05');
assert.equal(formatClockSec(-4), '00:00');
assert.equal(formatClockSec(null), '00:00');

// 2. Detection of listening True/False template vs plain reading True/False
assert.equal(
  isListeningTrueFalseActivity({
    activity_type: 'true_false',
    payload: { items: [{ id: '1', text: 'Plain reading item' }] },
  }),
  false
);
assert.equal(
  isListeningTrueFalseActivity({
    activity_type: 'true_false',
    payload: {
      audio_url: 'https://example.com/track.mp3',
      items: [{ id: '1', text: 'Audio item' }],
    },
  }),
  true
);
assert.equal(
  isListeningTrueFalseActivity({
    activity_type: 'true_false',
    payload: {
      require_false_reason: true,
      items: [{ id: '1', text: 'Anti-guess item' }],
    },
  }),
  false
);
assert.equal(
  isListeningTrueFalseActivity({
    activity_type: 'true_false',
    payload: {
      items: [{ id: '1', text: 'Speaker item', speaker: 'Speaker 1' }],
    },
  }),
  true
);
assert.equal(
  isListeningTrueFalseActivity({
    activity_type: 'multiple_choice',
    payload: { audio_url: 'https://example.com/track.mp3', items: [] },
  }),
  false
);

// 3. Speaker grouping preserves order and computes human ranges
const speakerItems: TrueFalseItem[] = [
  { id: '1', text: 'S1 A', speaker: 'Speaker 1' },
  { id: '2', text: 'S1 B', speaker: 'speaker 1' },
  { id: '3', text: 'S2 A', speaker: 'Speaker 2' },
  { id: '4', text: 'S2 B', speaker: 'Speaker 2' },
  { id: '5', text: 'S3 A', speaker: 'Speaker 3' },
];
const grouped = groupTrueFalseItemsBySpeaker(speakerItems);
assert.equal(grouped.hasSpeakerGroups, true);
assert.equal(grouped.groups.length, 3);
assert.equal(grouped.groups[0].speaker, 'Speaker 1');
assert.equal(grouped.groups[0].rangeLabel, '1–2');
assert.deepEqual(
  grouped.groups[0].entries.map((e) => e.globalIndex),
  [0, 1]
);
assert.equal(grouped.groups[1].rangeLabel, '3–4');
assert.equal(grouped.groups[2].rangeLabel, '5');

const ungrouped = groupTrueFalseItemsBySpeaker([
  { id: '1', text: 'Q1' },
  { id: '2', text: 'Q2' },
]);
assert.equal(ungrouped.hasSpeakerGroups, false);
assert.equal(ungrouped.groups.length, 1);
assert.equal(ungrouped.groups[0].rangeLabel, '1–2');

// 4. Progress readout & review score summary
const prog = countTrueFalseAnswered(speakerItems, { '1': true, '2': false, '3': true });
assert.deepEqual(prog, { answered: 3, total: 5, complete: false, percent: 60 });

const review = computeTrueFalseReviewScore(
  speakerItems,
  { '1': true, '2': false, '3': true, '4': true },
  { '1': true, '2': true, '3': true, '4': false, '5': true }
);
assert.deepEqual(review, {
  correct: 2,
  wrong: 2,
  unanswered: 1,
  unconfigured: 0,
  total: 5,
  hasKey: true,
});

// 5. Keyboard Up/Down navigation clamping
assert.equal(nextKeyboardTrueFalseIndex(-1, 'ArrowDown', 4), 0);
assert.equal(nextKeyboardTrueFalseIndex(0, 'ArrowDown', 4), 1);
assert.equal(nextKeyboardTrueFalseIndex(3, 'ArrowDown', 4), 3);
assert.equal(nextKeyboardTrueFalseIndex(0, 'ArrowUp', 4), 0);
assert.equal(nextKeyboardTrueFalseIndex(2, 'ArrowUp', 4), 1);
assert.equal(nextKeyboardTrueFalseIndex(1, 'Enter', 4), null);

// 6. Evidence window & 2nd-play transcript reveal
assert.equal(hasEvidenceWindow({ evidenceStartSec: 12, evidenceEndSec: 20 }), true);
assert.equal(hasEvidenceWindow({ evidenceStartSec: 20, evidenceEndSec: 12 }), false);
assert.equal(hasEvidenceWindow({ evidenceStartSec: null, evidenceEndSec: 12 }), false);
assert.equal(shouldRevealTranscriptAfterEvidencePlay(0), false);
assert.equal(shouldRevealTranscriptAfterEvidencePlay(1), false);
assert.equal(shouldRevealTranscriptAfterEvidencePlay(2), true);
assert.equal(shouldRevealTranscriptAfterEvidencePlay(3), true);

// 7. Sanitizers, max plays validation & sibling reason key
assert.equal(validateAudioMaxPlays(''), null);
assert.equal(validateAudioMaxPlays(0), null);
assert.equal(validateAudioMaxPlays(3), 3);
assert.equal(validateAudioMaxPlays(150), 99);
assert.deepEqual(
  sanitizeTrueFalseItem({
    id: '1',
    text: 'Test',
    speaker: '  Speaker 1  ',
    evidenceStartSec: 10,
    evidenceEndSec: 5,
    transcript: '  Hello world  ',
  }),
  {
    id: '1',
    text: 'Test',
    speaker: 'Speaker 1',
    transcript: 'Hello world',
  }
);
assert.equal(getTrueFalseReasonAnswerKey('act-42'), `${TRUE_FALSE_REASON_PREFIX}act-42`);
assert.deepEqual(
  normalizeTrueFalseReasonsMap({ '1': 'Actually on Friday', '2': 123 as unknown as string }),
  { '1': 'Actually on Friday' }
);

// 8. Teacher auto-review table surfaces Speaker + student False reason
const summary = buildAutoActivityReviewSummary(
  {
    id: 'act-1',
    section_id: 'sec-1',
    sort_order: 1,
    instruction: 'Listen and choose True/False',
    activity_type: 'true_false',
    grading_mode: 'auto',
    payload: {
      audio_url: 'https://example.com/a.mp3',
      require_false_reason: true,
      items: [{ id: '1', text: 'The meeting is on Monday.', speaker: 'Speaker 1' }],
    },
    answer_key: { '1': false },
  },
  { '1': false },
  { '1': 'The speaker said Wednesday.' }
);
assert.equal(summary.rows[0].speaker, 'Speaker 1');
assert.equal(summary.rows[0].studentReason, 'The speaker said Wednesday.');
assert.equal(summary.rows[0].status, 'correct');

console.log('✓ All listeningTrueFalseTemplate tests passed!');
