import type {
  SpeedReadingAttemptRecord,
  StudentHubAssignmentItem,
  StudentTrackId,
} from '../types';
import type { StudentReadingBookSummary } from '../types/reading';
import {
  evaluateWpmTrend,
  MIN_SESSIONS_FOR_WPM_TREND,
  type WpmTrendEvaluation,
} from './readingAnalyticsAndVault';
import { hasReleasedExamScore } from './studentProgressPeriods';
import { getAttemptDateKey } from './transferMasteryEngine';

const DAY_MS = 86_400_000;

export type ProgressTimePreset = '7d' | '30d' | 'custom';

export interface ProgressTimeRange {
  preset: ProgressTimePreset;
  startDate: string;
  endDate: string;
}

export interface UnifiedProgressSession {
  id: string;
  dateKey: string;
  timestamp: number;
  source: 'reading' | 'speed_reading' | 'exam';
  title: string;
  subtitle: string;
  wpm: number | null;
  accuracyPct: number | null;
  scoreLabel: string | null;
  isSuspiciousWpm?: boolean;
}

export type UnifiedProgressActionKind =
  | 'error_drill'
  | 'speed_reading'
  | 'reading_book'
  | 'recommended_task'
  | 'vocab_srs'
  | 'assignments';

export interface UnifiedProgressSynthesis {
  headline: string;
  detail: string;
  tone: 'positive' | 'focus' | 'neutral';
  action: {
    kind: UnifiedProgressActionKind;
    label: string;
  };
}

export interface UnifiedStudentProgressResult {
  sessions: UnifiedProgressSession[];
  chronologicalSessions: UnifiedProgressSession[];
  outsideRangeCount: number;
  earliestAvailableDate: string | null;
  latestAvailableDate: string | null;
  kpis: {
    readingWpm: WpmTrendEvaluation;
    accuracy: {
      avgPct: number | null;
      sampleCount: number;
    };
    completion: {
      sessionsInRange: number;
      readingCompleted: number;
      readingTotal: number;
      examSubmitted: number;
      examAssigned: number;
    };
  };
  synthesis: UnifiedProgressSynthesis;
}

export interface BuildUnifiedStudentProgressInput {
  hasSpeedTasks?: boolean;
  today: string;
  range: ProgressTimeRange;
  assignments: readonly StudentHubAssignmentItem[];
  readingBooks: readonly StudentReadingBookSummary[];
  speedAttempts: readonly SpeedReadingAttemptRecord[];
  trackFilter: 'all' | StudentTrackId;
  activeTracks?: readonly StudentTrackId[];
  topWeaknessTitle?: string | null;
  readyErrorCount?: number;
  recommendedTaskTitle?: string | null;
  dueVocabCount?: number;
  readingCompletedSections?: number;
  readingTotalSections?: number;
  assignedCount?: number;
  submittedCount?: number;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const baseMs = Date.parse(`${dateKey}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return dateKey;
  return new Date(baseMs + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

export function resolveProgressTimeRange(
  today: string,
  preset: ProgressTimePreset,
  customStart?: string,
  customEnd?: string
): ProgressTimeRange {
  if (preset === '7d') {
    return { preset, startDate: shiftDateKey(today, -6), endDate: today };
  }
  if (preset === '30d') {
    return { preset, startDate: shiftDateKey(today, -29), endDate: today };
  }
  const startRaw = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart)
    ? customStart
    : shiftDateKey(today, -29);
  const endRaw = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd)
    ? customEnd
    : today;
  if (startRaw > endRaw) {
    return { preset: 'custom', startDate: endRaw, endDate: startRaw };
  }
  return { preset: 'custom', startDate: startRaw, endDate: endRaw };
}

export function buildUnifiedStudentProgress(
  input: BuildUnifiedStudentProgressInput
): UnifiedStudentProgressResult {
  const {
    today,
    range,
    assignments,
    readingBooks,
    speedAttempts,
    trackFilter,
    topWeaknessTitle,
    readyErrorCount = 0,
    recommendedTaskTitle,
    dueVocabCount = 0,
    readingCompletedSections,
    readingTotalSections,
    assignedCount,
    submittedCount,
  } = input;

  const allSessions: UnifiedProgressSession[] = [];

  // 1. Extensive Reading completed sections
  for (const bookSummary of readingBooks) {
    const bookTitle = bookSummary.book?.title || 'Đọc mở rộng';
    const sectionTitles = bookSummary.section_titles_by_id ?? {};
    for (const prog of bookSummary.section_progress ?? []) {
      if (prog.status !== 'submitted' && prog.status !== 'reviewed') continue;
      const rawTs = prog.submitted_at ?? prog.reviewed_at;
      if (!rawTs) continue;
      const timestamp = Date.parse(rawTs);
      if (!Number.isFinite(timestamp)) continue;
      const dateKey = getAttemptDateKey(rawTs);
      if (dateKey > today) continue;

      const wpmNum = Number(prog.reading_wpm ?? 0);
      const hasWpm = Number.isFinite(wpmNum) && wpmNum > 0;
      const autoTotal = Number(prog.auto_total ?? 0);
      const autoScore = Number(prog.auto_score ?? 0);
      const accuracyPct =
        autoTotal > 0 ? Math.min(100, Math.max(0, Math.round((autoScore / autoTotal) * 100))) : null;

      allSessions.push({
        id: `reading-${bookSummary.book.id}-${prog.section_id}`,
        dateKey,
        timestamp,
        source: 'reading',
        title: sectionTitles[prog.section_id] || 'Mục đọc hiểu',
        subtitle: bookTitle,
        wpm: hasWpm ? Math.round(wpmNum) : null,
        accuracyPct,
        scoreLabel: autoTotal > 0 ? `${autoScore}/${autoTotal}` : null,
        isSuspiciousWpm: hasWpm && wpmNum > 600,
      });
    }
  }

  // 2. Speed Reading attempts
  for (const att of speedAttempts) {
    const rawTs = att.created_at;
    if (!rawTs) continue;
    const timestamp = Date.parse(rawTs);
    if (!Number.isFinite(timestamp)) continue;
    const dateKey = getAttemptDateKey(rawTs);
    if (dateKey > today) continue;

    const wpmScore = Number(att.wpm_score ?? 0);
    const pacerWpm = Number(att.pacer_max_wpm ?? 0);
    const resolvedWpm = wpmScore > 0 ? wpmScore : pacerWpm > 0 ? pacerWpm : 0;
    const suspicious = Boolean(att.is_suspicious_wpm) || resolvedWpm > 600;
    const compTotal = Number(att.comprehension_total ?? 0);
    const accuracyPct =
      compTotal > 0
        ? Math.min(100, Math.max(0, Math.round(Number(att.comprehension_pct ?? 0))))
        : null;

    allSessions.push({
      id: `speed-${att.id}`,
      dateKey,
      timestamp,
      source: 'speed_reading',
      title: att.task_title || 'Bài đọc nhanh',
      subtitle: 'Speed Lab',
      wpm: resolvedWpm > 0 ? Math.round(resolvedWpm) : null,
      accuracyPct,
      scoreLabel: compTotal > 0 ? `${accuracyPct ?? 0}%` : null,
      isSuspiciousWpm: suspicious,
    });
  }

  // 3. Released & reviewed Exams matching trackFilter
  for (const assignment of assignments) {
    if (trackFilter !== 'all' && assignment.track !== trackFilter) continue;
    const sub = assignment.latest_submission;
    if (
      assignment.status !== 'published' ||
      !sub?.id ||
      sub.status !== 'reviewed' ||
      !hasReleasedExamScore(assignment)
    ) {
      continue;
    }
    const rawTs = sub.submitted_at;
    if (!rawTs) continue;
    const timestamp = Date.parse(rawTs);
    if (!Number.isFinite(timestamp)) continue;
    const dateKey = getAttemptDateKey(rawTs);
    if (dateKey > today) continue;

    const accuracyPct = Math.min(
      100,
      Math.max(0, Math.round((sub.score_correct / sub.score_total) * 100))
    );
    allSessions.push({
      id: `exam-${sub.id}`,
      dateKey,
      timestamp,
      source: 'exam',
      title: assignment.title,
      subtitle: assignment.track ? assignment.track.toUpperCase() : 'Kiểm tra',
      wpm: null,
      accuracyPct,
      scoreLabel: `${sub.score_correct}/${sub.score_total}`,
    });
  }

  const chronologicalAll = [...allSessions].sort(
    (a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id)
  );
  const chronologicalSessions = chronologicalAll.filter(
    (s) => s.dateKey >= range.startDate && s.dateKey <= range.endDate
  );
  const sessions = [...chronologicalSessions].reverse();

  const wpmValues = chronologicalSessions
    .filter((s) => s.wpm !== null && s.wpm > 0 && !s.isSuspiciousWpm)
    .map((s) => s.wpm as number);
  const readingWpm = evaluateWpmTrend(wpmValues);

  const accuracySamples = chronologicalSessions
    .map((s) => s.accuracyPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgAccuracyPct =
    accuracySamples.length > 0
      ? Math.round(accuracySamples.reduce((sum, v) => sum + v, 0) / accuracySamples.length)
      : null;

  const fallbackReadingCompleted = readingBooks.reduce(
    (sum, b) => sum + (b.completed_sections ?? 0),
    0
  );
  const fallbackReadingTotal = readingBooks.reduce(
    (sum, b) => sum + (b.total_sections ?? 0),
    0
  );
  const fallbackExamAssigned = assignments.filter(
    (a) => a.status === 'published' && (trackFilter === 'all' || a.track === trackFilter)
  ).length;
  const fallbackExamSubmitted = assignments.filter(
    (a) =>
      a.status === 'published' &&
      (trackFilter === 'all' || a.track === trackFilter) &&
      Boolean(a.latest_submission)
  ).length;

  const completion = {
    sessionsInRange: sessions.length,
    readingCompleted: readingCompletedSections ?? fallbackReadingCompleted,
    readingTotal: readingTotalSections ?? fallbackReadingTotal,
    examSubmitted: submittedCount ?? fallbackExamSubmitted,
    examAssigned: assignedCount ?? fallbackExamAssigned,
  };

  // Build data-backed synthesis + single concrete practice action
  const synthesis = buildSynthesis({
    sessionsInRange: sessions.length,
    readingWpm,
    avgAccuracyPct,
    accuracySampleCount: accuracySamples.length,
    topWeaknessTitle: topWeaknessTitle?.trim() || null,
    readyErrorCount,
    recommendedTaskTitle: recommendedTaskTitle?.trim() || null,
    dueVocabCount,
    hasReadingBooks: readingBooks.length > 0,
    hasSpeedTasks: Boolean(input.hasSpeedTasks),
  });

  return {
    sessions,
    chronologicalSessions,
    outsideRangeCount: Math.max(0, chronologicalAll.length - chronologicalSessions.length),
    earliestAvailableDate: chronologicalAll[0]?.dateKey ?? null,
    latestAvailableDate: chronologicalAll.at(-1)?.dateKey ?? null,
    kpis: {
      readingWpm,
      accuracy: {
        avgPct: avgAccuracyPct,
        sampleCount: accuracySamples.length,
      },
      completion,
    },
    synthesis,
  };
}

function buildSynthesis(ctx: {
  sessionsInRange: number;
  readingWpm: WpmTrendEvaluation;
  avgAccuracyPct: number | null;
  accuracySampleCount: number;
  topWeaknessTitle: string | null;
  readyErrorCount: number;
  recommendedTaskTitle: string | null;
  dueVocabCount: number;
  hasReadingBooks: boolean;
  hasSpeedTasks: boolean;
}): UnifiedProgressSynthesis {
  const {
    sessionsInRange,
    readingWpm,
    avgAccuracyPct,
    accuracySampleCount,
    topWeaknessTitle,
    readyErrorCount,
    recommendedTaskTitle,
    dueVocabCount,
    hasReadingBooks,
  } = ctx;

  const remainingForTrend = Math.max(0, MIN_SESSIONS_FOR_WPM_TREND - readingWpm.eligibleCount);

  // Action priority: concrete practice step grounded in real state
  let action: UnifiedProgressSynthesis['action'];
  if (readyErrorCount > 0 && topWeaknessTitle) {
    action = {
      kind: 'error_drill',
      label: `Luyện ${readyErrorCount} câu cần sửa`,
    };
  } else if (remainingForTrend > 0 && ctx.hasSpeedTasks) {
    action = {
      kind: 'speed_reading',
      label: 'Luyện 1 buổi đọc bấm giờ',
    };
  } else if (remainingForTrend > 0 && hasReadingBooks && !recommendedTaskTitle) {
    action = { kind: 'reading_book', label: 'Mở tủ sách' };
  } else if (recommendedTaskTitle) {
    action = {
      kind: 'recommended_task',
      label: `Làm tiếp: ${recommendedTaskTitle}`,
    };
  } else if (dueVocabCount > 0) {
    action = {
      kind: 'vocab_srs',
      label: `Ôn ${dueVocabCount} từ đến hạn`,
    };
  } else {
    action = {
      kind: 'assignments',
      label: 'Mở bài tập hôm nay',
    };
  }

  if (sessionsInRange === 0) {
    return {
      headline: 'Chưa có buổi hoàn thành trong khoảng thời gian đã chọn',
      detail: `Hoàn thành bài tập hoặc ${MIN_SESSIONS_FOR_WPM_TREND} buổi đọc bấm giờ để theo dõi xu hướng tốc độ và độ hiểu bài.`,
      tone: 'neutral',
      action,
    };
  }

  if (readyErrorCount > 0 && topWeaknessTitle) {
    const accPart =
      avgAccuracyPct !== null ? ` Độ chính xác trung bình hiện đạt ${avgAccuracyPct}% (${accuracySampleCount} bài).` : '';
    const trendPart = readingWpm.ready && readingWpm.delta !== null
      ? ` Tốc độ đọc ${readingWpm.delta >= 0 ? 'tăng' : 'giảm'} ${Math.abs(readingWpm.delta)} WPM qua ${readingWpm.eligibleCount} buổi.`
      : ` Tốc độ đọc chưa đủ ${MIN_SESSIONS_FOR_WPM_TREND} buổi phù hợp để kết luận xu hướng.`;
    return {
      headline: `Cần tập trung sửa lỗi: ${topWeaknessTitle}`,
      detail: `Em còn ${readyErrorCount} câu có thể luyện lại ngay.${accPart}${trendPart}`,
      tone: 'focus',
      action,
    };
  }

  if (readingWpm.ready && readingWpm.delta !== null) {
    const trendHeadline =
      readingWpm.status === 'improving'
        ? `Tốc độ đọc tăng +${readingWpm.delta} WPM qua ${readingWpm.eligibleCount} buổi phù hợp`
        : readingWpm.status === 'declining'
          ? `Tốc độ đọc chậm lại ${readingWpm.delta} WPM qua ${readingWpm.eligibleCount} buổi phù hợp`
          : `Tốc độ đọc ổn định quanh ${readingWpm.avgWpm} WPM`;
    const accDetail =
      avgAccuracyPct !== null
        ? `Độ chính xác trung bình đạt ${avgAccuracyPct}% qua ${accuracySampleCount} bài có điểm trong kỳ.`
        : `Đã hoàn thành ${sessionsInRange} buổi học trong khoảng thời gian này.`;
    return {
      headline: trendHeadline,
      detail: accDetail,
      tone: readingWpm.status === 'declining' ? 'focus' : 'positive',
      action,
    };
  }

  const wpmNote =
    readingWpm.eligibleCount > 0
      ? `Mới có ${readingWpm.eligibleCount}/${MIN_SESSIONS_FOR_WPM_TREND} buổi đọc bấm giờ phù hợp — cần thêm ${remainingForTrend} buổi để kết luận xu hướng WPM.`
      : `Chưa có buổi đọc bấm giờ trong kỳ — cần tối thiểu ${MIN_SESSIONS_FOR_WPM_TREND} buổi để kết luận xu hướng WPM.`;
  const headline =
    avgAccuracyPct !== null
      ? `Độ chính xác trung bình ${avgAccuracyPct}% qua ${accuracySampleCount} bài trong kỳ`
      : `Đã ghi nhận ${sessionsInRange} buổi học trong khoảng thời gian đã chọn`;
  return {
    headline,
    detail: wpmNote,
    tone: avgAccuracyPct !== null && avgAccuracyPct >= 80 ? 'positive' : 'neutral',
    action,
  };
}
