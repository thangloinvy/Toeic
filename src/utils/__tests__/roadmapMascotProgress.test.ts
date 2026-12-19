import assert from 'node:assert/strict';
import { hasMeasuredRoadmapImprovement } from '../roadmapMascotProgress';
import type { StudentScoreCheckpointRecord } from '../../types';
import roadmap from '../../components/mascots/mascot-sprout-roadmap.json';

function checkpoint(id: string, day: string, score: number): StudentScoreCheckpointRecord {
  return { id, recorded_at: day, student_id: 'sample', title: id,
    checkpoint_type: 'full_test', is_official_full_test: true, session_number: null,
    total_score: score, listening_score: 300, reading_score: score - 300 };
}
const early = checkpoint('earlier', '2026-01-05', 500);
const later = checkpoint('later', '2026-02-05', 560);
const toeic = { track: 'toeic', baselineNumeric: 400, currentNumeric: 600 } as const;
assert.equal(hasMeasuredRoadmapImprovement(toeic, [early, later]), true);
assert.equal(hasMeasuredRoadmapImprovement(toeic, [later]), false);
assert.equal(hasMeasuredRoadmapImprovement(toeic, [early, { ...later, total_score: 500 }]), false);
assert.equal(hasMeasuredRoadmapImprovement(toeic, [early, { ...later, lucky_guess_rate: 30 }]), false);
assert.equal(hasMeasuredRoadmapImprovement(toeic, [early, { ...later, checkpoint_type: 'half_test', is_official_full_test: false }]), false);
assert.equal(hasMeasuredRoadmapImprovement({ track: 'ielts', baselineNumeric: null, currentNumeric: 6.5 }), false);
assert.equal(hasMeasuredRoadmapImprovement({ track: 'ielts', baselineNumeric: 5.5, currentNumeric: 6.5 }), true);
assert.equal(roadmap.layers.some(layer => layer.nm.toLowerCase().includes('smile')), false);
const fixed = roadmap.layers.find(layer => layer.nm === 'Still body and ruler');
assert.deepEqual(fixed?.ks.p.k, [0,0,0]);
for (const foot of roadmap.layers.filter(layer => layer.nm.endsWith('toe planted'))) {
  assert.deepEqual(foot.ks.a.k, foot.ks.p.k);
  assert.equal(foot.ks.r.a, 1);
}
