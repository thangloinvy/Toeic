import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SpeedReadingAttemptRecord, StudentHubAssignmentItem } from '../../types';
import type { StudentReadingBookSummary } from '../../types/reading';
import {
  evaluateWpmTrend,
  MIN_SESSIONS_FOR_WPM_TREND,
} from '../readingAnalyticsAndVault';
import {
  buildUnifiedStudentProgress,
  resolveProgressTimeRange,
} from '../unifiedStudentProgress';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function testResolveProgressTimeRange(): void {
  const r7 = resolveProgressTimeRange('2026-12-21', '7d');
  assert.deepEqual(r7, { preset: '7d', startDate: '2026-12-15', endDate: '2026-12-21' });

  const r30 = resolveProgressTimeRange('2026-12-21', '30d');
  assert.deepEqual(r30, { preset: '30d', startDate: '2026-11-22', endDate: '2026-12-21' });

  const swapped = resolveProgressTimeRange('2026-12-21', 'custom', '2026-12-20', '2026-12-01');
  assert.deepEqual(swapped, {
    preset: 'custom',
    startDate: '2026-12-01',
    endDate: '2026-12-20',
  });
}

function testEvaluateWpmTrendThreshold(): void {
  assert.equal(MIN_SESSIONS_FOR_WPM_TREND, 3);

  const empty = evaluateWpmTrend([]);
  assert.equal(empty.ready, false);
  assert.equal(empty.delta, null);
  assert.equal(empty.status, 'insufficient_data');

  const twoSessions = evaluateWpmTrend([120, 155]);
  assert.equal(twoSessions.eligibleCount, 2);
  assert.equal(twoSessions.ready, false);
  assert.equal(twoSessions.delta, null);
  assert.equal(twoSessions.status, 'insufficient_data');

  // Suspicious WPM (> 600) must be excluded from eligibility
  const withSuspicious = evaluateWpmTrend([120, 140, 999]);
  assert.equal(withSuspicious.eligibleCount, 2);
  assert.equal(withSuspicious.ready, false);
  assert.equal(withSuspicious.delta, null);

  const improving = evaluateWpmTrend([120, 132, 150]);
  assert.equal(improving.ready, true);
  assert.equal(improving.delta, 30);
  assert.equal(improving.status, 'improving');

  const stable = evaluateWpmTrend([140, 143, 145]);
  assert.equal(stable.ready, true);
  assert.equal(stable.delta, 5);
  assert.equal(stable.status, 'stable');

  const declining = evaluateWpmTrend([160, 148, 140]);
  assert.equal(declining.ready, true);
  assert.equal(declining.delta, -20);
  assert.equal(declining.status, 'declining');
}

function makeBook(progress: StudentReadingBookSummary['section_progress']): StudentReadingBookSummary {
  return {
    book: {
      id: 'b1',
      title: 'Ellis Island',
      level: 'B1',
      description: null,
      cover_url: null,
      status: 'published',
      assigned_student_ids: ['stu-1'],
      created_at: '2026-11-01T00:00:00Z',
    },
    total_sections: 6,
    completed_sections: progress.length,
    reviewed_sections: 0,
    in_progress_sections: 0,
    section_titles_by_id: {
      s1: 'Chapter 1',
      s2: 'Chapter 2',
      s3: 'Chapter 3',
    },
    section_progress: progress,
  };
}

function testBuildUnifiedStudentProgress(): void {
  const twoChapterBook = makeBook([
    {
      section_id: 's1',
      status: 'submitted',
      auto_score: 4,
      auto_total: 5,
      time_spent_seconds: 120,
      reading_wpm: 120,
      submitted_at: '2026-12-10T10:00:00Z',
      reviewed_at: null,
    },
    {
      section_id: 's2',
      status: 'submitted',
      auto_score: 5,
      auto_total: 5,
      time_spent_seconds: 110,
      reading_wpm: 145,
      submitted_at: '2026-12-15T10:00:00Z',
      reviewed_at: null,
    },
  ]);

  const exam: StudentHubAssignmentItem = {
    id: 'ex-1',
    code: 'EX1',
    title: 'Part 5 Check',
    type: 'mini_test',
    track: 'toeic',
    module_type: 'standard_exam',
    status: 'published',
    time_limit_minutes: 10,
    show_result_immediately: true,
    question_count: 10,
    created_at: '2026-12-01T00:00:00Z',
    latest_submission: {
      id: 'sub-1',
      score_correct: 7,
      score_total: 10,
      total_seconds: 300,
      submitted_at: '2026-12-18T10:00:00Z',
      status: 'reviewed',
      redo_note: null,
    },
  };

  const res2 = buildUnifiedStudentProgress({
    today: '2026-12-21',
    range: resolveProgressTimeRange('2026-12-21', '30d'),
    assignments: [exam],
    readingBooks: [twoChapterBook],
    speedAttempts: [],
    trackFilter: 'all',
  });
  assert.equal(res2.sessions.length, 3);
  assert.equal(res2.kpis.readingWpm.ready, false);
  assert.equal(res2.kpis.readingWpm.delta, null);
  assert.equal(res2.kpis.accuracy.avgPct, 83); // (80 + 100 + 70) / 3 = 83.33
  assert.equal(res2.synthesis.action.kind, 'reading_book');
  assert.ok(res2.synthesis.detail.includes('2/3'));
  for (const hasSpeedTasks of [false, true]) {
    const result = buildUnifiedStudentProgress({
      today: '2026-12-21', range: resolveProgressTimeRange('2026-12-21', '30d'),
      assignments: [], readingBooks: [], speedAttempts: [], trackFilter: 'all', hasSpeedTasks,
    });
    assert.equal(result.synthesis.action.kind, hasSpeedTasks ? 'speed_reading' : 'assignments');
  }

  // Adding a 3rd valid Speed Lab session unlocks WPM trend
  const speedAttempt: SpeedReadingAttemptRecord = {
    id: 'sp-1',
    task_id: 'task-1',
    task_title: 'Business Email',
    student_id: 'stu-1',
    attempt_context: 'homework',
    wpm_score: 160,
    is_suspicious_wpm: false,
    tab_switch_count: 0,
    comprehension_total: 4,
    comprehension_correct: 4,
    comprehension_pct: 100,
    scan_total: 0,
    scan_correct: 0,
    scan_avg_seconds: 0,
    created_at: '2026-12-20T10:00:00Z',
  };
  const res3 = buildUnifiedStudentProgress({
    today: '2026-12-21',
    range: resolveProgressTimeRange('2026-12-21', '30d'),
    assignments: [exam],
    readingBooks: [twoChapterBook],
    speedAttempts: [speedAttempt],
    trackFilter: 'all',
  });
  assert.equal(res3.kpis.readingWpm.ready, true);
  assert.equal(res3.kpis.readingWpm.delta, 40); // 160 - 120
  assert.equal(res3.kpis.readingWpm.status, 'improving');
  assert.ok(res3.synthesis.headline.includes('+40 WPM'));

  // Empty range surfaces outsideRangeCount for quick expand
  const empty7 = buildUnifiedStudentProgress({
    today: '2026-12-21',
    range: resolveProgressTimeRange('2026-12-21', 'custom', '2026-10-01', '2026-10-07'),
    assignments: [exam],
    readingBooks: [twoChapterBook],
    speedAttempts: [speedAttempt],
    trackFilter: 'all',
  });
  assert.equal(empty7.sessions.length, 0);
  assert.equal(empty7.outsideRangeCount, 4);
}

function testBp09SourceGuards(): void {
  const modal = read('src/components/reading/ReadingBookInsightsModal.tsx');
  assert.ok(modal.includes('data-testid="reading-analytics-kpis"'));
  assert.ok(modal.includes('sm:grid-cols-3'), 'ReadingBookInsightsModal must use 3 KPI cards');
  assert.ok(!modal.includes('sm:grid-cols-4'), 'ReadingBookInsightsModal must not render 4 KPI cards');
  assert.ok(modal.includes('ProgressTimeRangeFilter'));
  assert.ok(modal.includes('data-testid="book-analytics-view-toggle"'));

  const panel = read('src/components/student/StudentUnifiedProgressPanel.tsx');
  assert.ok(panel.includes('data-testid="progress-synthesis-banner"'));
  assert.ok(panel.includes('data-testid="unified-progress-kpis"'));
  assert.ok(panel.includes('ProgressTimeRangeFilter'));
  assert.ok(panel.includes('data-testid="progress-view-toggle"'));
}

testResolveProgressTimeRange();
testEvaluateWpmTrendThreshold();
testBuildUnifiedStudentProgress();
testBp09SourceGuards();
console.log('unifiedStudentProgress.test.ts passed');
