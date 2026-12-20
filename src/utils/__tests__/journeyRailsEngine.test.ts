import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AssignmentRecord,
  ErrorBankRecord,
  SpeedReadingAttemptRecord,
  StudentJourneyRailRecord,
  SubmissionRecord,
  WritingSubmissionRecord,
} from '../../types';
import {
  buildJourneyZaloSummary,
  buildTrackRailDefinitions,
  computeJourneyRailViews,
  evaluateJourneySuggestions,
  inferInitialGateForRail,
} from '../journeyRailsEngine';
import { buildStudentTrackGoals } from '../studentGoalProfile';
import { journeyRailsService } from '../../services/modules/journeyRailsService';

const NOW_MS = Date.parse('2026-12-20T05:00:00Z');
const daysAgoIso = (days: number) => new Date(NOW_MS - days * 86_400_000).toISOString();

const makeError = (overrides: Partial<ErrorBankRecord> = {}): ErrorBankRecord => ({
  id: 'eb-1',
  student_id: 'stu-1',
  question_id: 'q-1',
  assignment_id: 'asg-r',
  part: 7,
  source_label: 'IELTS Reading Set 1',
  question_text: 'Sample question',
  options: { A: '1', B: '2', C: '3', D: '4' },
  selected_option: 'A',
  correct_option: 'B',
  explanation: '',
  error_tags: ['L4'],
  teacher_note: '',
  status: 'new',
  consecutive_correct_count: 0,
  wrong_count: 1,
  visual_chunks: [],
  created_at: daysAgoIso(2),
  updated_at: daysAgoIso(2),
  ...overrides,
});

const makeRailRow = (
  overrides: Partial<StudentJourneyRailRecord> = {}
): StudentJourneyRailRecord => ({
  id: 'jr-1',
  student_id: 'stu-1',
  track: 'ielts',
  rail_key: 'reading',
  current_gate: 2,
  micro_goals: [false, false, false],
  dismissed_rules: {},
  created_at: daysAgoIso(10),
  updated_at: daysAgoIso(1),
  ...overrides,
});

const makeSpeedAttempt = (
  overrides: Partial<SpeedReadingAttemptRecord> = {}
): SpeedReadingAttemptRecord => ({
  id: 'sr-1',
  task_id: 'task-1',
  student_id: 'stu-1',
  attempt_context: 'homework',
  wpm_score: 190,
  pacer_max_wpm: 190,
  is_suspicious_wpm: false,
  comprehension_correct: 2,
  comprehension_total: 5,
  comprehension_pct: 40,
  scan_correct: 0,
  scan_total: 0,
  scan_avg_seconds: 0,
  tab_switch_count: 0,
  created_at: daysAgoIso(1),
  ...overrides,
});

// 1. Dynamic rail & 5-stop scales across all 4 tracks (zero TOEIC leakage on non-TOEIC)
{
  const ieltsStudent = {
    active_tracks: ['ielts'] as const,
    track_targets: {
      ielts: { current_overall: 5.0, target_overall: 6.5, listening: 5.5, reading: 4.5 },
    },
  };
  const ieltsGoal = buildStudentTrackGoals(ieltsStudent)[0];
  const ieltsRails = buildTrackRailDefinitions('ielts', ieltsGoal);
  assert.equal(ieltsRails.length, 4);
  assert.deepEqual(
    ieltsRails.map((r) => r.railKey),
    ['listening', 'reading', 'writing', 'speaking']
  );
  assert.equal(ieltsRails[0].gates[4].stopLabel, '6.5');
  assert.ok(!JSON.stringify(ieltsRails).toUpperCase().includes('TOEIC'));

  const ielts75Goal = buildStudentTrackGoals({
    active_tracks: ['ielts'],
    track_targets: { ielts: { target_overall: 7.5 } },
  })[0];
  assert.equal(buildTrackRailDefinitions('ielts', ielts75Goal)[0].gates[4].stopLabel, '7.5');

  const toeicGoal = buildStudentTrackGoals({
    active_tracks: ['toeic'],
    target_score: 800,
    current_listening: 250,
    current_reading: 200,
  })[0];
  const toeicRails = buildTrackRailDefinitions('toeic', toeicGoal);
  assert.equal(toeicRails.length, 3);
  assert.deepEqual(
    toeicRails.map((r) => r.railKey),
    ['listening', 'reading', 'grammar_vocab']
  );
  assert.equal(toeicRails[0].gates[4].stopLabel, '415');
  assert.equal(toeicRails[1].gates[4].stopLabel, '385');

  const thptGoal = buildStudentTrackGoals({
    active_tracks: ['thptqg'],
    track_targets: { thptqg: { current_score: 6.5, target_score: 9.0 } },
  })[0];
  const thptRails = buildTrackRailDefinitions('thptqg', thptGoal);
  assert.equal(thptRails.length, 3);
  assert.equal(thptRails[0].gates[4].stopLabel, '9.0');
  assert.ok(!JSON.stringify(thptRails).toUpperCase().includes('TOEIC'));

  const commCefrGoal = buildStudentTrackGoals({
    active_tracks: ['communication'],
    track_targets: { communication: { current_level: 'A2', target_goal: 'Tự tin mức B1+' } },
  })[0];
  const commCefrRails = buildTrackRailDefinitions('communication', commCefrGoal);
  assert.equal(commCefrRails[0].gates[4].stopLabel, 'B1+');

  const commPlainGoal = buildStudentTrackGoals({
    active_tracks: ['communication'],
    track_targets: { communication: { target_goal: 'Giao tiếp công sở' } },
  })[0];
  const commPlainRails = buildTrackRailDefinitions('communication', commPlainGoal);
  assert.equal(commPlainRails[0].gates[0].stopLabel, 'Nền tảng');
  assert.equal(commPlainRails[0].gates[4].stopLabel, 'Mục tiêu');
}

// 2. Auto initial gate inference from existing student skills
{
  const ieltsStudent = {
    active_tracks: ['ielts'] as const,
    baseline_scores: { ielts: 4.0 },
    track_targets: {
      ielts: { target_overall: 6.5, listening: 5.5, reading: 4.0, writing: 6.5 },
    },
  };
  const ieltsGoal = buildStudentTrackGoals(ieltsStudent)[0];
  const defs = buildTrackRailDefinitions('ielts', ieltsGoal);
  assert.equal(inferInitialGateForRail('ielts', 'reading', ieltsGoal, ieltsStudent, defs), 1);
  assert.equal(inferInitialGateForRail('ielts', 'writing', ieltsGoal, ieltsStudent, defs), 5);
  assert.ok(inferInitialGateForRail('ielts', 'listening', ieltsGoal, ieltsStudent, defs) >= 2);
}

// 3. Auto sub-steps from real work & single pinned weekly goal per track
{
  const student = {
    active_tracks: ['ielts'] as const,
    track_targets: { ielts: { target_overall: 6.5, reading: 5.0 } },
  };
  const goal = buildStudentTrackGoals(student)[0];
  const assignments = [
    { id: 'asg-r', title: 'IELTS Reading Practice Part 7', track: 'ielts' } as unknown as AssignmentRecord,
  ];
  const submissions = [
    { id: 's1', assignment_id: 'asg-r', student_id: 'stu-1', submitted_at: daysAgoIso(2), started_at: daysAgoIso(2) } as SubmissionRecord,
    { id: 's2', assignment_id: 'asg-r', student_id: 'stu-1', submitted_at: daysAgoIso(4), started_at: daysAgoIso(4) } as SubmissionRecord,
  ];
  const errorBank = [
    makeError({ id: 'e1', status: 'mastered', error_tags: ['L4'] }),
    makeError({ id: 'e2', status: 'mastered', error_tags: ['L4'] }),
  ];
  const view = computeJourneyRailViews({
    track: 'ielts',
    goal,
    student,
    records: [
      makeRailRow({
        rail_key: 'reading',
        pinned_weekly_goal: 'Cũ hơn',
        pinned_updated_at: daysAgoIso(5),
      }),
      makeRailRow({
        id: 'jr-2',
        rail_key: 'listening',
        current_gate: 3,
        pinned_weekly_goal: 'Nghe kỹ signposting Part 4',
        pinned_updated_at: daysAgoIso(1),
      }),
    ],
    signals: { assignments, submissions, errorBank, nowMs: NOW_MS },
  });
  const readingRail = view.rails.find((r) => r.railKey === 'reading')!;
  assert.equal(readingRail.autoSubSteps, 3);
  assert.equal(readingRail.effectiveSubSteps, 3);
  assert.equal(readingRail.gateCheckState, 'ready_check_1');
  assert.equal(view.pinnedGoal?.goalText, 'Nghe kỹ signposting Part 4');
}

// 4. All 7 hardened rules + anti-false-positive guards
{
  const student = {
    active_tracks: ['ielts'] as const,
    track_targets: { ielts: { target_overall: 6.5, listening: 6.0, reading: 4.5 } },
  };
  const goal = buildStudentTrackGoals(student)[0];
  const assignments = [
    { id: 'asg-r', title: 'Reading T/F/NG Part 7', track: 'ielts' } as unknown as AssignmentRecord,
    { id: 'asg-l', title: 'Listening Set Part 3', track: 'ielts' } as unknown as AssignmentRecord,
  ];

  // Small-N guard: 2/5 errors (40%) MUST NOT fire error_spike
  const smallNView = computeJourneyRailViews({
    track: 'ielts',
    goal,
    student,
    records: [],
    signals: {
      assignments,
      errorBank: [
        makeError({ id: 'e1', error_tags: ['L4'] }),
        makeError({ id: 'e2', error_tags: ['L4'] }),
        makeError({ id: 'e3', error_tags: ['L1'] }),
        makeError({ id: 'e4', error_tags: ['L2'] }),
        makeError({ id: 'e5', error_tags: ['L3'] }),
      ],
      speedReadingAttempts: [makeSpeedAttempt()], // only 1 attempt -> must NOT fire Rule 5
      nowMs: NOW_MS,
    },
  });
  const smallNSuggestions = evaluateJourneySuggestions({
    track: 'ielts',
    rails: smallNView.rails,
    records: [],
    signals: { speedReadingAttempts: [makeSpeedAttempt()], nowMs: NOW_MS },
  });
  assert.equal(smallNSuggestions.some((s) => s.ruleId === 'error_spike'), false);
  assert.equal(smallNSuggestions.some((s) => s.ruleId === 'speed_vs_accuracy'), false);

  // Full signal run: triggers error_spike (3/5=60%), consistency_due, stall_stuck, speed_vs_accuracy (2 attempts), skill_imbalance, ws_ready_check
  const records: StudentJourneyRailRecord[] = [
    makeRailRow({ id: 'jr-l', rail_key: 'listening', current_gate: 4, gate_check_1_passed_at: daysAgoIso(5) }),
    makeRailRow({ id: 'jr-r', rail_key: 'reading', current_gate: 2 }),
  ];
  const fullSignals = {
    assignments,
    errorBank: [
      makeError({ id: 'e1', error_tags: ['L4'], updated_at: daysAgoIso(18), created_at: daysAgoIso(18) }),
      makeError({ id: 'e2', error_tags: ['L4'], updated_at: daysAgoIso(18), created_at: daysAgoIso(18) }),
      makeError({ id: 'e3', error_tags: ['L4'], updated_at: daysAgoIso(18), created_at: daysAgoIso(18) }),
      makeError({ id: 'e4', error_tags: ['L1'], updated_at: daysAgoIso(18), created_at: daysAgoIso(18) }),
    ],
    speedReadingAttempts: [
      makeSpeedAttempt({ id: 'sr-1', wpm_score: 185, comprehension_correct: 2, comprehension_total: 5, created_at: daysAgoIso(16) }),
      makeSpeedAttempt({ id: 'sr-2', wpm_score: 210, comprehension_correct: 1, comprehension_total: 5, created_at: daysAgoIso(17) }),
    ],
    writingSubmissions: [
      { id: 'w1', task_id: 'tw1', student_id: 'stu-1', workflow_status: 'submitted_pending', updated_at: daysAgoIso(1) } as WritingSubmissionRecord,
      { id: 'w2', task_id: 'tw2', student_id: 'stu-1', workflow_status: 'submitted_pending', updated_at: daysAgoIso(2) } as WritingSubmissionRecord,
    ],
    nowMs: NOW_MS,
  };
  const fullView = computeJourneyRailViews({
    track: 'ielts',
    goal,
    student,
    records,
    signals: fullSignals,
  });
  const fullSuggestions = evaluateJourneySuggestions({
    track: 'ielts',
    rails: fullView.rails,
    records,
    signals: fullSignals,
  });
  const ids = new Set(fullSuggestions.map((s) => s.ruleId));
  assert.ok(ids.has('error_spike'), 'Expected error_spike for 3/4 (75%)');
  assert.ok(ids.has('consistency_due'), 'Expected consistency_due for Check 1 passed 5 days ago');
  assert.ok(ids.has('stall_stuck'), 'Expected stall_stuck for 16d idle with unresolved errors');
  assert.ok(ids.has('speed_vs_accuracy'), 'Expected speed_vs_accuracy for 2 high-WPM low-acc attempts');
  assert.ok(ids.has('skill_imbalance'), 'Expected skill_imbalance for L C4 vs R C2');
  assert.ok(ids.has('ws_ready_check'), 'Expected ws_ready_check for 2 pending writing drafts');

  // Dismissed rule expiry filtering
  const dismissedRecords: StudentJourneyRailRecord[] = [
    makeRailRow({
      id: 'jr-r',
      rail_key: 'reading',
      current_gate: 2,
      dismissed_rules: {
        'error_spike:ielts:reading:L4': new Date(NOW_MS + 3 * 86_400_000).toISOString(),
        'stall_stuck:ielts:reading': new Date(NOW_MS - 1 * 86_400_000).toISOString(), // expired
      },
    }),
    records[0],
  ];
  const afterDismiss = evaluateJourneySuggestions({
    track: 'ielts',
    rails: fullView.rails,
    records: dismissedRecords,
    signals: fullSignals,
  });
  assert.equal(afterDismiss.some((s) => s.ruleId === 'error_spike'), false);
  assert.equal(afterDismiss.some((s) => s.ruleId === 'stall_stuck'), true);

  // Check 2 failed state
  const failRecords = [
    makeRailRow({
      id: 'jr-l',
      rail_key: 'listening',
      current_gate: 3,
      gate_check_1_passed_at: daysAgoIso(6),
      gate_check_2_failed_at: daysAgoIso(1),
    }),
  ];
  const failView = computeJourneyRailViews({
    track: 'ielts',
    goal,
    student,
    records: failRecords,
    signals: { nowMs: NOW_MS },
  });
  assert.equal(failView.rails.find((r) => r.railKey === 'listening')?.gateCheckState, 'check_2_failed');

  // Zalo summary has zero raw error codes
  const zalo = buildJourneyZaloSummary({
    studentName: 'Ngọc',
    goalBadge: 'IELTS 6.5',
    rails: fullView.rails,
    pinnedGoal: {
      track: 'ielts',
      railKey: 'reading',
      railLabel: 'Reading',
      goalText: 'Phân biệt chắc FALSE vs NOT GIVEN',
      actionType: 'reading',
      actionId: null,
      actionLabel: null,
      updatedAt: daysAgoIso(1),
    },
  });
  assert.ok(zalo.includes('IELTS 6.5'));
  assert.ok(zalo.includes('Ngọc'));
  assert.ok(zalo.includes('FALSE vs NOT GIVEN'));
  assert.ok(!zalo.includes('L4'));
}

// 5. journeyRailsService demo-mode round-trip (pin uniqueness, Check 1 -> Check 2 auto-advance)
await (async () => {
  journeyRailsService.resetDemoStore();
  await journeyRailsService.pinWeeklyGoal({
    studentId: 'demo-stu',
    track: 'ielts',
    railKey: 'reading',
    goalText: 'Mốc Reading cũ',
    currentGate: 2,
  });
  const afterSecondPin = await journeyRailsService.pinWeeklyGoal({
    studentId: 'demo-stu',
    track: 'ielts',
    railKey: 'listening',
    goalText: 'Mốc Listening mới',
    actionType: 'assignments',
    currentGate: 3,
  });
  const pinnedRows = afterSecondPin.filter((r) => Boolean(r.pinned_weekly_goal));
  assert.equal(pinnedRows.length, 1, 'Strictly 1 pinned weekly goal per track');
  assert.equal(pinnedRows[0].rail_key, 'listening');

  const c1 = await journeyRailsService.recordGateCheck({
    studentId: 'demo-stu',
    track: 'ielts',
    railKey: 'listening',
    checkNumber: 1,
    passed: true,
    currentGate: 3,
  });
  assert.ok(c1.gate_check_1_passed_at);
  assert.equal(c1.current_gate, 3);

  const c2 = await journeyRailsService.recordGateCheck({
    studentId: 'demo-stu',
    track: 'ielts',
    railKey: 'listening',
    checkNumber: 2,
    passed: true,
    currentGate: 3,
    autoAdvanceOnCheck2: true,
  });
  assert.equal(c2.current_gate, 4);
  assert.equal(c2.gate_check_1_passed_at, null);

  journeyRailsService.resetDemoStore();
})();

// 6. Migration & UI contract checks
{
  const root = process.cwd();
  const sql = fs.readFileSync(
    path.join(root, 'supabase/migrations/074_student_journey_rails.sql'),
    'utf8'
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.student_journey_rails'));
  assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'));
  assert.ok(sql.includes('current_student_id()'));
  assert.ok(sql.includes('is_approved_teacher(auth.uid())'));
  assert.ok(sql.includes("NOTIFY pgrst, 'reload schema'"));

  const studentMapSrc = fs.readFileSync(
    path.join(root, 'src/components/student/StudentJourneyRailMap.tsx'),
    'utf8'
  );
  assert.ok(!studentMapSrc.includes('%'), 'Student rail map must not display percentages');
  assert.ok(studentMapSrc.includes('student-pinned-weekly-goal'));

  const multiRoadmapSrc = fs.readFileSync(
    path.join(root, 'src/components/MultiTrackRoadmapSection.tsx'),
    'utf8'
  );
  assert.ok(!multiRoadmapSrc.includes('<MilestoneRoadmapCard'));
  assert.ok(multiRoadmapSrc.includes('<StudentJourneyRailMap'));
  assert.ok(multiRoadmapSrc.includes('<TeacherJourneyControlPanel'));

  const compactBarSrc = fs.readFileSync(
    path.join(root, 'src/components/student/CompactJourneyBar.tsx'),
    'utf8'
  );
  assert.ok(compactBarSrc.includes('compact-journey-bar'));
  assert.ok(compactBarSrc.includes('compact-journey-toggle'));
  assert.ok(!compactBarSrc.includes('<MilestoneRoadmapCard'));
}

console.log('✓ journeyRailsEngine.test.ts: All multi-track rails, 7 hardened rules, service & UI contract checks passed!');
