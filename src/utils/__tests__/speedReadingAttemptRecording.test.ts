import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildUnifiedInboxItems } from '../inboxClassifier';
import type { SpeedReadingAttemptRecord, SpeedReadingTaskRecord, StudentRecord, WorkspaceSnapshot } from '../../types';

const STUDENT: StudentRecord = {
  id: 'stu-1',
  name: 'An',
  pin_code: '1111',
  target_score: 650,
  current_listening: 250,
  current_reading: 250,
  active_tracks: ['toeic'],
  created_at: '2026-01-01T00:00:00Z',
};

const TASK: SpeedReadingTaskRecord = {
  id: 'sr-1',
  teacher_id: 't1',
  title: 'Why Cities Need More Trees',
  topic: 'Environment',
  cefr_level: 'B1',
  track: 'general',
  status: 'published',
  passage_text: 'Many big cities around the world are growing very fast.',
  word_count: 350,
  enabled_modes: {
    guided_pacer: true,
    timed_wpm: true,
    skim_scan: false,
    sequence_order: ['guided_pacer', 'timed_wpm'],
  },
  pacer_config: { initial_wpm: 140, target_wpm: 200, unit_mode: 'chunk', pacer_mode: 'auto' },
  comprehension_questions: [],
  scan_items: [],
  target_class_ids: [],
  assigned_student_ids: ['stu-1'],
  allow_self_practice: true,
  due_at: null,
  created_at: '2026-12-19T00:00:00Z',
};

// 1. Inbox classifier shows wpm_score when present and falls back to Pacer WPM when null
{
  const timedAttempt: SpeedReadingAttemptRecord = {
    id: 'att-1',
    task_id: 'sr-1',
    student_id: 'stu-1',
    attempt_context: 'homework',
    pacer_max_wpm: 180,
    reading_seconds: 120,
    wpm_score: 175,
    is_suspicious_wpm: false,
    comprehension_correct: 4,
    comprehension_total: 5,
    comprehension_pct: 80,
    scan_correct: 0,
    scan_total: 0,
    scan_avg_seconds: 0,
    tab_switch_count: 0,
    created_at: '2026-12-19T08:00:00Z',
    task_title: TASK.title,
  };
  const pacerOnlyAttempt: SpeedReadingAttemptRecord = {
    ...timedAttempt,
    id: 'att-2',
    wpm_score: null,
    reading_seconds: null,
    pacer_max_wpm: 190,
  };

  const workspace = {
    students: [STUDENT],
    classes: [],
    classMembers: [],
    assignments: [],
    questions: [],
    submissions: [],
    submissionAnswers: [],
    errorBank: [],
    vocabCards: [],
    readingBooks: [],
    readingSections: [],
    readingActivities: [],
    readingSubmissions: [],
    videoAssignments: [],
    videoSubmissions: [],
  } as unknown as WorkspaceSnapshot;

  const items = buildUnifiedInboxItems({
    workspace,
    writingTasks: [],
    writingSubs: [],
    clinics: [],
    clinicSubs: [],
    speakingTasks: [],
    speakingSubs: [],
    speedTasks: [TASK],
    speedAttempts: [timedAttempt, pacerOnlyAttempt],
    listeningRedos: [],
    errorRedos: [],
    localReviewedMap: {},
  });

  const timedItem = items.find((i) => i.rawSubmissionId === 'att-1');
  const pacerItem = items.find((i) => i.rawSubmissionId === 'att-2');
  assert.ok(timedItem?.scoreLabel?.includes('175 WPM'), `Expected 175 WPM, got ${timedItem?.scoreLabel}`);
  assert.ok(pacerItem?.scoreLabel?.includes('Pacer 190 WPM'), `Expected Pacer 190 WPM, got ${pacerItem?.scoreLabel}`);
}

// 2. Source guards: SpeedReadingPlayer avoids stale readingSeconds & exposes retry on saveError
{
  const playerSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/speed-reading/SpeedReadingPlayer.tsx'),
    'utf8'
  );
  assert.ok(playerSrc.includes('readingSecondsRef.current = sec'));
  assert.ok(playerSrc.includes('advanceToNextStage({ readingSec: sec'));
  assert.ok(playerSrc.includes('Thử lưu lại'));
  assert.ok(playerSrc.includes('submittedOnceRef.current = false'));
  assert.ok(playerSrc.includes('pacerMaxWpmRef'));

  const teacherSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/speed-reading/TeacherSpeedReadingTab.tsx'),
    'utf8'
  );
  assert.ok(teacherSrc.includes('fetchTeacherAttempts()'));
  assert.ok(teacherSrc.includes('Kết quả tốc độ đọc:'));
  assert.ok(teacherSrc.includes('Tải lại kết quả'));
}

// 3. submitAttempt payload sanitizes integer p_pacer_max_wpm and matches SQL RPC parameter names
{
  const svcSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/services/modules/speedReadingService.ts'),
    'utf8'
  );
  assert.ok(svcSrc.includes('Math.round(params.pacerMaxWpm)'));
  assert.ok(svcSrc.includes('p_reading_seconds'));
  assert.ok(svcSrc.includes('p_pacer_max_wpm'));
}

// 4. Analytics tab strictly isolates WPM and per-student async state to the selected student
{
  const analyticsSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/components/teacher/TeacherAnalyticsTab.tsx'),
    'utf8'
  );
  assert.ok(!analyticsSrc.includes('otherStudentsWithWpm'), 'Must never display other students in empty WPM card');
  assert.ok(!analyticsSrc.includes('classWpmSummary'), 'Must never query unfiltered other-student WPM summary inside a student card');
  assert.ok(analyticsSrc.includes('if (switchedStudent) {'), 'Must clear per-student state immediately on student switch');
  assert.ok(analyticsSrc.includes('const scopedSpeedReadingAttempts = speedReadingAttempts.filter('), 'Must scope attempts by student.id before rendering');
  assert.ok(analyticsSrc.includes('key={student.id}'), 'Must remount SpeedReadingProgressChart per student');
}

// 5. Migration 073 drops legacy 002 overloads and restores canonical server-graded submit_speed_reading_attempt RPC
{
  const migSrc = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/073_fix_submit_speed_reading_attempt_rpc.sql'),
    'utf8'
  );
  assert.ok(migSrc.includes("p.proname = 'submit_speed_reading_attempt'"));
  assert.ok(migSrc.includes('drop function if exists'));
  assert.ok(migSrc.includes('p_quiz_answers jsonb'));
  assert.ok(migSrc.includes('p_scan_answers jsonb'));
  assert.ok(migSrc.includes('public.resolve_authorized_student_id('));
  assert.ok(migSrc.includes("notify pgrst, 'reload schema'"));
}

console.log('✓ speedReadingAttemptRecording.test.ts: All Speed Reading WPM recording checks passed!');
