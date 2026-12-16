import assert from 'node:assert/strict';
import {
  computeToeicSubmissionScaledScore,
  convertIeltsRawToBand,
  convertToeicSectionRawToScaled,
  formatScaledScoreLabel,
} from '../examScoringEngine';
import { applyArcadeRecallSignal, gradeVocabCard } from '../srs';
import { calculateMultiTrackProgress, normalizeStudentProgressSummary } from '../progressEngine';
import { buildDailyGuidedSessionPlan } from '../dailySessionPlanner';
import {
  buildTeacherZaloNudgeMessage,
  classifyStudentMomentumAlerts,
  type StudentMomentumTelemetry,
} from '../../services/modules/momentumService';
import {
  buildEightModuleParentReportSummary,
  formatEightModuleParentReportText,
} from '../studentDiagnosticReportBuilder';
import type { VocabCardRecord } from '../../types';

console.log('Running sprint7MultiTrackFsrsAndMomentum.test.ts...');

// 1. ETS TOEIC 10-990 scaling + IELTS Academic vs General Training split
{
  const fullL = convertToeicSectionRawToScaled(80, 100, 'listening');
  const fullR = convertToeicSectionRawToScaled(75, 100, 'reading');
  assert.equal(fullL.isEstimated, false);
  assert.equal(fullL.scaled, 410);
  assert.equal(fullR.scaled, 335);

  const combined = computeToeicSubmissionScaledScore({
    listeningCorrect: 80,
    listeningTotal: 100,
    readingCorrect: 75,
    readingTotal: 100,
  });
  assert.equal(combined.totalScaled, 745);
  assert.equal(combined.maxScale, 990);
  assert.equal(combined.isEstimated, false);

  const mini = computeToeicSubmissionScaledScore({
    listeningCorrect: 20,
    listeningTotal: 25,
    readingCorrect: 18,
    readingTotal: 25,
  });
  assert.equal(mini.isEstimated, true);
  assert.ok(mini.totalScaled >= 650 && mini.totalScaled <= 800);
  assert.equal(
    formatScaledScoreLabel({
      track: 'toeic',
      score_scale_type: 'toeic_scaled',
      scaled_score: 745,
      score_correct: 155,
      score_total: 200,
    }),
    '745 / 990'
  );

  const acReading = convertIeltsRawToBand(30, 40, 'reading', 'academic');
  const gtReading = convertIeltsRawToBand(30, 40, 'reading', 'general_training');
  assert.equal(acReading.band, 7.0);
  assert.equal(gtReading.band, 6.0);
  console.log('✓ Test 1 passed: ETS TOEIC 10-990 scaling & IELTS Academic/GT Reading split');
}

// 2. Adaptive FSRS-Lite uncapped >30d growth, level-5 vague decay & Arcade recall signal
{
  const baseCard: VocabCardRecord = {
    id: 'vc-1',
    student_id: 'stu-1',
    word: 'reimburse',
    common_trap_meaning: '',
    toeic_meaning: 'hoàn tiền',
    example_sentence: 'The company will reimburse travel expenses.',
    source_label: 'ETS',
    cohort: 'older',
    next_review_at: '2026-12-16',
    mastery_level: 5,
    stability_days: 30,
    difficulty_score: 4.5,
    lapse_count: 0,
    created_at: '2026-01-01T00:00:00Z',
  };

  // Mature 'solid' expands past 30-day ceiling while keeping mastery_level <= 5
  const expanded = gradeVocabCard(baseCard, 'solid');
  assert.equal(expanded.mastery_level, 5);
  assert.ok((expanded.stability_days ?? 0) > 45, `Expected stability > 45d, got ${expanded.stability_days}`);

  // Level-5 'vague' must decay mastery_level (fixes legacy bug where it stayed at 5)
  const vague = gradeVocabCard(baseCard, 'vague');
  assert.equal(vague.mastery_level, 4);
  assert.ok((vague.stability_days ?? 99) < 30);

  // Arcade miss pulls card forward & increments lapse_count
  const missed = applyArcadeRecallSignal(expanded, 0, 1);
  assert.ok((missed.stability_days ?? 99) <= 7);
  assert.equal(missed.lapse_count, 1);
  console.log('✓ Test 2 passed: FSRS-Lite uncapped >30d growth, level-5 vague decay & Arcade signal');
}

// 3. Multi-track Progress Engine (IELTS 4-skill + THPTQG + TOEIC)
{
  const summary = normalizeStudentProgressSummary({
    student_profile: {
      id: 'stu-ielts',
      name: 'Khánh Linh',
      baseline_listening: 250,
      baseline_reading: 250,
      current_listening: 300,
      current_reading: 300,
      target_score: 700,
      buffer_target_score: 750,
      target_listening: 350,
      target_reading: 350,
      completed_sessions: 4,
      total_sessions: 30,
      vocab_goal_count: 300,
    },
    checkpoints: [],
    cbt_metrics: {
      parts: {},
      total_submissions: 0,
      submissions_last_14_days: 0,
      total_answered_questions: 0,
      part5_question_count: 0,
      part5_avg_seconds: null,
      part7_avg_seconds: null,
      global_lucky_guess_rate: 0,
      recent_lucky_guess_rate: 0,
      last_submission_at: null,
    },
    error_bank_summary: {
      total_errors: 0,
      mastered_count: 0,
      active_count: 0,
      verified_count: 0,
      repeat_error_count: 0,
    },
    vocab_habit_summary: {
      approved_total: 0,
      mastered_vocab_count: 0,
      overdue_srs_count: 0,
      gravity_games_count: 0,
      gravity_recent_accuracy: null,
    },
    reading_habit_summary: {
      total_assigned_sections: 0,
      completed_sections_count: 0,
    },
  });
  const ieltsRes = calculateMultiTrackProgress({
    track: 'ielts',
    summary,
    ielts: {
      baselineBand: 5.0,
      currentBand: 6.0,
      targetBand: 7.0,
      listeningBand: 7.0,
      readingBand: 6.5,
      writingBand: 5.0,
      speakingBand: 5.5,
      writingCompletedCount: 4,
      speakingCompletedCount: 4,
    },
  });
  assert.equal(ieltsRes.track, 'ielts');
  assert.ok(ieltsRes.totalPercent > 30);
  assert.equal(
    ieltsRes.redFlags.some((f) => f.id === 'flag_slow_part5'),
    false,
    'IELTS track must never show TOEIC Part 5 speed red flag'
  );
  assert.equal(
    ieltsRes.redFlags.some((f) => f.id === 'flag_ielts_skill_imbalance'),
    true,
    'IELTS track should warn when skill spread >= 1.5 band'
  );

  const thptRes = calculateMultiTrackProgress({
    track: 'thptqg',
    summary,
    thptqg: {
      baselineScore: 6.0,
      currentScore: 7.5,
      targetScore: 9.0,
      clinicCompletedCount: 3,
      recentExamAccuracyPct: 80,
    },
  });
  assert.equal(thptRes.track, 'thptqg');
  assert.ok(thptRes.scorePillarPercent === 20);
  console.log('✓ Test 3 passed: Multi-track progress engine (TOEIC / IELTS / THPTQG)');
}

// 4. 8-Module Daily Session Planner + Teacher Momentum Alerts + 8-Module Parent Report
{
  const plan = buildDailyGuidedSessionPlan({
    studentId: 'stu-video',
    budget: 15,
    videoWorksheets: [
      {
        assignment: { id: 'vw-1', title: 'Part 3 Office Dialogues' },
        submission: null,
      },
    ],
  });
  assert.equal(plan.stage3.payload.mode, 'video_worksheet');
  assert.equal(plan.stage3.remainingCount, 1);

  const sampleTelemetry: StudentMomentumTelemetry[] = [
    {
      student_id: 'stu-a',
      student_name: 'Gia Huy',
      class_names: ['TOEIC 650+'],
      class_ids: ['cls-1'],
      active_tracks: ['toeic'],
      last_active_at: '2026-12-10T10:00:00Z',
      inactive_days: 6,
      current_streak_days: 0,
      active_days_last_14d: 2,
      due_srs_cards_count: 42,
      overdue_srs_3d_count: 20,
      relapsed_tags_count: 1,
      pending_redo_count: 2,
      weekly_8module_counts: {
        exams: 1,
        reading: 2,
        video_worksheets: 1,
        vocab: 18,
        writing: 1,
        structure_clinic: 1,
        speaking: 1,
        drills: 2,
      },
      monthly_8module_counts: {
        exams: 4,
        reading: 7,
        video_worksheets: 3,
        vocab: 95,
        writing: 3,
        structure_clinic: 4,
        speaking: 3,
        drills: 8,
      },
    },
  ];
  const alerts = classifyStudentMomentumAlerts(sampleTelemetry, 3);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].severity, 'critical');
  assert.ok(alerts[0].reasons.length >= 3);
  assert.ok(buildTeacherZaloNudgeMessage(alerts[0]).includes('Gia Huy'));

  const parentData = buildEightModuleParentReportSummary({
    studentName: 'Gia Huy',
    telemetry: sampleTelemetry[0],
    latestScaledScoreLabel: '745 / 990',
    avgReadingWpm: 175,
  });
  assert.equal(parentData.rows.length, 8);
  const text = formatEightModuleParentReportText(parentData);
  assert.ok(text.includes('745 / 990'));
  assert.ok(text.includes('Video Worksheet'));
  console.log('✓ Test 4 passed: 8-module daily planner, Teacher Momentum alerts & Parent report builder');
}

console.log('ALL sprint7MultiTrackFsrsAndMomentum TESTS PASSED!');
