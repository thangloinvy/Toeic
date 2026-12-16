import assert from 'node:assert/strict';
import type { StudentHubAssignmentItem } from '../../types';
import {
  buildStudentTrackGoals,
  formatStudentGoalsHeadline,
  getProgressPeriodCopy,
  resolveStudentActiveTracks,
} from '../studentGoalProfile';
import { buildStudentProgressCohort } from '../studentProgressPeriods';

// 1. TOEIC-only student (Huy archetype)
{
  const huy = {
    active_tracks: ['toeic'] as const,
    target_score: 600,
    current_listening: 280,
    current_reading: 210,
    track_targets: {},
  };
  const tracks = resolveStudentActiveTracks(huy);
  assert.deepEqual(tracks, ['toeic']);
  assert.equal(formatStudentGoalsHeadline(huy), 'TOEIC 600+');
  const copy = getProgressPeriodCopy(tracks);
  assert.equal(copy.title, 'Tiến độ luyện TOEIC');
}

// 2. IELTS-only student (Phúc demo archetype, even with DB default target_score = 600)
{
  const phucIelts = {
    active_tracks: ['ielts'] as const,
    target_score: 600,
    current_listening: 0,
    current_reading: 0,
    baseline_scores: { ielts: 5.0 },
    current_scores: { ielts: 5.5 },
    track_targets: {
      ielts: { current_overall: 5.5, target_overall: 6.5 },
    },
  };
  const tracks = resolveStudentActiveTracks(phucIelts);
  assert.deepEqual(tracks, ['ielts']);
  const goals = buildStudentTrackGoals(phucIelts);
  assert.equal(goals.length, 1);
  assert.equal(goals[0].shortBadge, 'IELTS 6.5');
  assert.equal(goals[0].targetLabel, 'Band 6.5');

  const headline = formatStudentGoalsHeadline(phucIelts);
  assert.equal(headline, 'IELTS 6.5');
  assert.ok(!headline.includes('TOEIC'), 'IELTS-only student headline must never mention TOEIC');

  const copy = getProgressPeriodCopy(tracks);
  assert.equal(copy.title, 'Tiến độ luyện IELTS');
  assert.ok(!copy.emptyMessage.includes('TOEIC'));
  assert.ok(!copy.disclaimer.includes('TOEIC'));
}

// 3. 3-track non-TOEIC student (Phúc / Ngọc / Quỳnh production archetype, legacy target_score = 600)
{
  const multiNonToeic = {
    active_tracks: ['ielts', 'thptqg', 'communication'] as const,
    target_score: 600,
    current_listening: 0,
    current_reading: 0,
    track_targets: {
      ielts: { current_overall: 5, target_overall: 6.5 },
      thptqg: { current_score: 7, target_score: 8.4 },
      communication: { current_level: 'B1', target_goal: 'Phản xạ giao tiếp tự tin' },
    },
  };
  const tracks = resolveStudentActiveTracks(multiNonToeic);
  assert.deepEqual(tracks, ['ielts', 'thptqg', 'communication']);

  const goals = buildStudentTrackGoals(multiNonToeic);
  assert.equal(goals.length, 3);
  assert.equal(goals[0].shortBadge, 'IELTS 6.5');
  assert.equal(goals[1].shortBadge, 'THPT QG 8.4/10');
  assert.equal(goals[2].shortBadge, 'Giao tiếp: Phản xạ giao tiếp tự tin');

  const headline = formatStudentGoalsHeadline(multiNonToeic);
  assert.equal(headline, 'IELTS 6.5 · THPT QG 8.4/10 · Giao tiếp: Phản xạ giao tiếp tự tin');
  assert.ok(!headline.includes('TOEIC'), '3-track non-TOEIC student must not contain TOEIC');

  const copy = getProgressPeriodCopy(tracks);
  assert.equal(copy.title, 'Tiến độ luyện tập');
  assert.ok(!copy.title.includes('TOEIC'));
  assert.ok(!copy.emptyMessage.includes('TOEIC'));
}

// 4. Communication-only student with empty track_targets: {} (Quân archetype)
{
  const quan = {
    active_tracks: ['communication'] as const,
    target_score: 600,
    current_listening: 0,
    current_reading: 0,
    track_targets: {},
  };
  const tracks = resolveStudentActiveTracks(quan, [
    { primary_track: 'communication', supported_tracks: ['ielts', 'communication'], default_target_label: 'Giao tiếp công sở B1' },
  ]);
  assert.deepEqual(tracks, ['communication']);

  const goals = buildStudentTrackGoals(quan, [
    { primary_track: 'communication', supported_tracks: ['ielts', 'communication'], default_target_label: 'Giao tiếp công sở B1' },
  ]);
  assert.equal(goals.length, 1);
  assert.equal(goals[0].targetLabel, 'Giao tiếp công sở B1');
  assert.ok(!goals[0].shortBadge.includes('TOEIC'));

  const copy = getProgressPeriodCopy(tracks);
  assert.equal(copy.title, 'Tiến độ luyện tập');
  assert.ok(!copy.disclaimer.includes('TOEIC'));
}

// 5. 4-track student (all tracks active)
{
  const allFour = {
    active_tracks: ['toeic', 'ielts', 'thptqg', 'communication'] as const,
    target_score: 600,
    current_listening: 300,
    current_reading: 160,
    track_targets: {
      toeic: { current_l: 300, current_r: 160, target: 600 },
      ielts: { target_overall: 6.5 },
      thptqg: { target_score: 8.5 },
      communication: { current_level: 'A2/B1', target_goal: 'Phản xạ giao tiếp công sở' },
    },
  };
  const goals = buildStudentTrackGoals(allFour);
  assert.equal(goals.length, 4);
  assert.deepEqual(
    goals.map((g) => g.track),
    ['toeic', 'ielts', 'thptqg', 'communication']
  );
  assert.equal(goals[0].currentLabel, '460đ');
}

// 6. buildStudentProgressCohort respects activeTracks parameter
{
  const today = '2026-12-16';
  const now = Date.parse('2026-12-16T15:00:00+07:00');
  const assignments: StudentHubAssignmentItem[] = [
    {
      id: 'a-ielts-1',
      title: 'IELTS Reading Mock 1',
      code: 'IELTS-1',
      track: 'ielts',
      module_type: 'standard_exam',
      type: 'mini_test',
      status: 'published',
      time_limit_minutes: 20,
      show_result_immediately: true,
      question_count: 10,
      created_at: '2026-12-10T09:00:00Z',
      latest_submission: {
        id: 'sub-i1',
        score_correct: 8,
        score_total: 10,
        total_seconds: 600,
        submitted_at: '2026-12-14T10:00:00Z',
        status: 'reviewed',
        redo_note: null,
      },
    },
    {
      id: 'a-toeic-1',
      title: 'TOEIC Mini Test',
      code: 'TOEIC-1',
      track: 'toeic',
      module_type: 'standard_exam',
      type: 'mini_test',
      status: 'published',
      time_limit_minutes: 20,
      show_result_immediately: true,
      question_count: 10,
      created_at: '2026-12-10T09:00:00Z',
      latest_submission: {
        id: 'sub-t1',
        score_correct: 7,
        score_total: 10,
        total_seconds: 600,
        submitted_at: '2026-12-15T10:00:00Z',
        status: 'reviewed',
        redo_note: null,
      },
    },
  ];

  const ieltsCohort = buildStudentProgressCohort(assignments, today, now, ['ielts']);
  assert.ok(ieltsCohort, 'IELTS cohort must include reviewed IELTS standard exams');
  assert.equal(ieltsCohort.attempts.length, 1);
  assert.equal(ieltsCohort.attempts[0].id, 'sub-i1');

  const defaultToeicCohort = buildStudentProgressCohort(assignments, today, now);
  assert.ok(defaultToeicCohort, 'Default cohort preserves TOEIC-only backward compatibility');
  assert.equal(defaultToeicCohort.attempts.length, 1);
  assert.equal(defaultToeicCohort.attempts[0].id, 'sub-t1');
}

console.log('✅ All studentGoalProfile & multi-track progress cohort tests passed!');
