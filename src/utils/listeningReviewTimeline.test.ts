import assert from 'node:assert/strict';
import { buildListeningReviewMarkers } from './listeningReviewTimeline';

// Empty input
assert.deepEqual(buildListeningReviewMarkers([]), {
  markers: [],
  primaryEvidence: null,
});

// Even distribution when no transcript match exists + first wrong selected as primary
const evenPlan = buildListeningReviewMarkers([
  { questionNumber: 32, isCorrect: true },
  { questionNumber: 33, isCorrect: false },
  { questionNumber: 34, isCorrect: false },
]);
assert.equal(evenPlan.markers.length, 3);
assert.equal(evenPlan.markers[0].startRatio, 0);
assert.equal(evenPlan.markers[1].isWrong, true);
assert.equal(evenPlan.primaryEvidence?.label, 'Nghe lại Câu 33');
assert.ok(evenPlan.primaryEvidence!.startRatio > 0.3 && evenPlan.primaryEvidence!.startRatio < 0.4);

// Transcript evidence match offsets ratio accurately with lead-in padding
const transcript =
  'Good morning everyone. Today we will discuss the quarterly sales report in conference room B. Please remember that the client deadline has been moved to next Friday afternoon. Let us review the slides together now.';
const matchedPlan = buildListeningReviewMarkers([
  {
    questionNumber: 71,
    isCorrect: true,
    transcriptText: transcript,
    evidenceSentence: 'quarterly sales report in conference room B',
  },
  {
    questionNumber: 72,
    isCorrect: false,
    transcriptText: transcript,
    evidenceSentence: 'client deadline has been moved to next Friday afternoon',
  },
]);
assert.equal(matchedPlan.primaryEvidence?.label, 'Nghe lại Câu 72');
assert.ok(
  matchedPlan.markers[1].startRatio > matchedPlan.markers[0].startRatio,
  'Second matched evidence must come later in the timeline'
);
assert.ok(
  matchedPlan.markers[1].endRatio - matchedPlan.markers[1].startRatio >= 0.12,
  'Evidence span must enforce at least 12% minimum width'
);

// All correct -> no primary wrong evidence highlight
const perfectPlan = buildListeningReviewMarkers([
  { questionNumber: 1, isCorrect: true },
  { questionNumber: 2, isCorrect: true },
]);
assert.equal(perfectPlan.primaryEvidence, null);

console.log('PASS listeningReviewTimeline');
