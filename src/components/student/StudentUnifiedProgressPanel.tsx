import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Gauge,
  Table2,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { MIN_SESSIONS_FOR_WPM_TREND } from '../../utils/readingAnalyticsAndVault';
import type {
  ProgressTimePreset,
  ProgressTimeRange,
  UnifiedProgressActionKind,
  UnifiedStudentProgressResult,
} from '../../utils/unifiedStudentProgress';
import { ProgressTimeRangeFilter } from './ProgressTimeRangeFilter';

interface StudentUnifiedProgressPanelProps {
  result: UnifiedStudentProgressResult;
  range: ProgressTimeRange;
  onPresetChange: (preset: ProgressTimePreset) => void;
  onCustomChange: (startDate: string, endDate: string) => void;
  onAction: (kind: UnifiedProgressActionKind) => void;
}

const SOURCE_LABELS = {
  reading: 'Đọc mở rộng',
  speed_reading: 'Speed Lab',
  exam: 'Bài kiểm tra',
} as const;

const FORMAT_SHORT_DATE = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
});

function isCompactViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(max-width: 767px)').matches;
}

export const StudentUnifiedProgressPanel: React.FC<
  StudentUnifiedProgressPanelProps
> = ({ result, range, onPresetChange, onCustomChange, onAction }) => {
  // Mobile-first: default to compact table on < 768px, chart on desktop >= 768px.
  const [viewMode, setViewMode] = useState<'table' | 'chart'>(() =>
    isCompactViewport() ? 'table' : 'chart'
  );

  const chartData = useMemo(
    () =>
      result.chronologicalSessions.map((s) => ({
        id: s.id,
        label: FORMAT_SHORT_DATE.format(s.timestamp),
        title: `${s.title} (${SOURCE_LABELS[s.source]})`,
        wpm: s.wpm && !s.isSuspiciousWpm ? s.wpm : null,
        accuracyPct: s.accuracyPct,
      })),
    [result.chronologicalSessions]
  );

  const hasChartData = chartData.some(
    (pt) => pt.wpm !== null || pt.accuracyPct !== null
  );
  const { readingWpm, accuracy, completion } = result.kpis;
  const { synthesis } = result;

  const synthesisToneClass =
    synthesis.tone === 'positive'
      ? 'border-[var(--fc-study-success)]/35 bg-[var(--fc-study-success-bg)]/70'
      : synthesis.tone === 'focus'
        ? 'border-[var(--fc-study-pending)]/35 bg-[var(--fc-study-pending-bg)]/70'
        : 'border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)]';

  const trendBadge = () => {
    if (!readingWpm.ready || readingWpm.delta === null) {
      return (
        <span className="inline-flex items-center rounded-full bg-[var(--fc-study-workspace)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fc-study-muted)]">
          Cần ≥ {MIN_SESSIONS_FOR_WPM_TREND} buổi ({readingWpm.eligibleCount}/{MIN_SESSIONS_FOR_WPM_TREND})
        </span>
      );
    }
    if (readingWpm.status === 'improving') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)] tabular-nums">
          <TrendingUp className="size-3.5" aria-hidden="true" />
          +{readingWpm.delta} WPM
        </span>
      );
    }
    if (readingWpm.status === 'declining') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-error-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-error)] tabular-nums">
          <TrendingDown className="size-3.5" aria-hidden="true" />
          {readingWpm.delta} WPM
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)] tabular-nums">
        Ổn định ({readingWpm.delta >= 0 ? '+' : ''}
        {readingWpm.delta} WPM)
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top synthesis insight + single concrete practice action */}
      <section
        data-testid="progress-synthesis-banner"
        aria-label="Nhận định tiến bộ tổng hợp"
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${synthesisToneClass}`}
      >
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--fc-study-muted)]">
            Nhận định từ dữ liệu trong kỳ
          </p>
          <h1
            className="text-lg sm:text-xl font-semibold text-[var(--fc-study-text)] leading-snug"
            style={{ fontFamily: 'var(--fc-font-display)' }}
          >
            {synthesis.headline}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--fc-study-muted)] leading-relaxed">
            {synthesis.detail}
          </p>
        </div>
        <button
          type="button"
          data-testid="progress-synthesis-action"
          onClick={() => onAction(synthesis.action.kind)}
          className="shrink-0 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] bg-[var(--fc-study-primary)] hover:bg-[var(--fc-study-hover)] px-4 py-2 text-sm font-semibold text-[var(--fc-study-surface)] transition-colors whitespace-nowrap"
        >
          <span>{synthesis.action.label}</span>
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </button>
      </section>

      {/* Shared time filter header */}
      <div className="rounded-2xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-bold text-[var(--fc-study-text)]">
              Tiến độ học tập thống nhất
            </h2>
            <p className="text-xs text-[var(--fc-study-muted)] tabular-nums">
              {FORMAT_SHORT_DATE.format(Date.parse(`${range.startDate}T00:00:00+07:00`))} –{' '}
              {FORMAT_SHORT_DATE.format(Date.parse(`${range.endDate}T00:00:00+07:00`))} ·
              Tổng hợp Đọc mở rộng, Speed Lab và Bài kiểm tra
            </p>
          </div>
          <ProgressTimeRangeFilter
            range={range}
            onPresetChange={onPresetChange}
            onCustomChange={onCustomChange}
          />
        </div>

        {/* Strictly 3 primary KPI cards (BP09 Figma 63:1122) */}
        <div
          data-testid="unified-progress-kpis"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-muted)]">
                <Gauge className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
                Tốc độ đọc (WPM)
              </span>
            </div>
            <p className="text-2xl font-bold text-[var(--fc-study-text)] tabular-nums">
              {readingWpm.avgWpm > 0 ? `${readingWpm.avgWpm} WPM` : '—'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {trendBadge()}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3.5 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-muted)]">
              <Target className="size-4 text-[var(--fc-study-success)]" aria-hidden="true" />
              Độ chính xác
            </span>
            <p className="text-2xl font-bold text-[var(--fc-study-text)] tabular-nums">
              {accuracy.avgPct !== null ? `${accuracy.avgPct}%` : '—'}
            </p>
            <p className="text-xs text-[var(--fc-study-muted)] tabular-nums">
              {accuracy.sampleCount > 0
                ? `Trung bình ${accuracy.sampleCount} bài có điểm trong kỳ`
                : 'Chưa có bài chấm điểm trong kỳ'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-3.5 space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fc-study-muted)]">
              <CheckCircle2 className="size-4 text-[var(--fc-study-primary)]" aria-hidden="true" />
              Mức hoàn thành
            </span>
            <p className="text-2xl font-bold text-[var(--fc-study-text)] tabular-nums">
              {completion.sessionsInRange} buổi
            </p>
            <p className="text-xs text-[var(--fc-study-muted)] tabular-nums">
              {completion.examSubmitted}/{completion.examAssigned} bài tập ·{' '}
              {completion.readingCompleted}/{completion.readingTotal} mục đọc
            </p>
          </div>
        </div>

        {/* View toggle: compact table first on mobile, chart on desktop */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-xs font-semibold text-[var(--fc-study-muted)] tabular-nums">
            Chi tiết theo buổi ({result.sessions.length} mục)
          </p>
          <div
            data-testid="progress-view-toggle"
            role="group"
            aria-label="Chế độ hiển thị dữ liệu"
            className="inline-flex items-center rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-0.5 gap-0.5"
          >
            <button
              type="button"
              data-testid="progress-view-table"
              aria-pressed={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold transition-colors ${
                viewMode === 'table'
                  ? 'bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] border border-[var(--fc-study-divider)]'
                  : 'text-[var(--fc-study-muted)] hover:text-[var(--fc-study-text)]'
              }`}
            >
              <Table2 className="size-4" aria-hidden="true" />
              <span>Bảng dữ liệu</span>
            </button>
            <button
              type="button"
              data-testid="progress-view-chart"
              aria-pressed={viewMode === 'chart'}
              onClick={() => setViewMode('chart')}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold transition-colors ${
                viewMode === 'chart'
                  ? 'bg-[var(--fc-study-surface)] text-[var(--fc-study-text)] border border-[var(--fc-study-divider)]'
                  : 'text-[var(--fc-study-muted)] hover:text-[var(--fc-study-text)]'
              }`}
            >
              <BarChart3 className="size-4" aria-hidden="true" />
              <span>Biểu đồ</span>
            </button>
          </div>
        </div>

        {result.sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-6 text-center space-y-2.5">
            <BookOpen className="size-6 mx-auto text-[var(--fc-study-muted)]" aria-hidden="true" />
            <p className="text-sm font-medium text-[var(--fc-study-text)]">
              Chưa có dữ liệu hoàn thành trong khoảng thời gian này.
            </p>
            {result.outsideRangeCount > 0 &&
            result.earliestAvailableDate &&
            result.latestAvailableDate ? (
              <button
                type="button"
                onClick={() =>
                  onCustomChange(
                    result.earliestAvailableDate!,
                    result.latestAvailableDate!
                  )
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[10px] border border-[var(--fc-study-primary)] bg-[var(--fc-study-surface)] px-4 text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)]"
              >
                Mở rộng khoảng tùy chọn ({result.outsideRangeCount} buổi)
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            {viewMode === 'chart' && (
              <div
                data-testid="progress-chart-panel"
                className="rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-paper)] p-3.5"
              >
                {hasChartData ? (
                  <div className="w-full h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={chartData}
                        margin={{ top: 8, right: 12, left: -8, bottom: 4 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--fc-study-divider)"
                        />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: 'var(--fc-study-muted)' }}
                        />
                        <YAxis
                          yAxisId="wpm"
                          orientation="left"
                          tick={{ fontSize: 11, fill: 'var(--fc-study-primary)' }}
                        />
                        <YAxis
                          yAxisId="acc"
                          orientation="right"
                          domain={[0, 100]}
                          tick={{ fontSize: 11, fill: 'var(--fc-study-success)' }}
                          unit="%"
                        />
                        <Tooltip
                          labelFormatter={(_, payload) =>
                            payload?.[0]?.payload?.title || ''
                          }
                          formatter={(val, name) =>
                            name === 'WPM'
                              ? [`${val ?? 0} WPM`, 'Tốc độ đọc']
                              : [`${val ?? 0}%`, 'Độ chính xác']
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar
                          yAxisId="wpm"
                          dataKey="wpm"
                          name="WPM"
                          fill="var(--fc-study-primary)"
                          radius={[6, 6, 0, 0]}
                          barSize={24}
                        />
                        <Line
                          yAxisId="acc"
                          type="monotone"
                          dataKey="accuracyPct"
                          name="Độ chính xác (%)"
                          stroke="var(--fc-study-success)"
                          strokeWidth={2.5}
                          dot={{ r: 3.5 }}
                          connectNulls
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-center text-[var(--fc-study-muted)] py-8">
                    Chưa có số liệu WPM hoặc điểm phần trăm để vẽ biểu đồ trong kỳ này.
                  </p>
                )}
              </div>
            )}

            <div
              data-testid="progress-compact-table"
              className="overflow-x-auto rounded-xl border border-[var(--fc-study-divider)]"
            >
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[var(--fc-study-workspace)] border-b border-[var(--fc-study-divider)] text-[var(--fc-study-muted)]">
                    <th className="px-3 py-2 font-semibold">Buổi học</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Ngày</th>
                    <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">WPM</th>
                    <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Chính xác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fc-study-divider)] bg-[var(--fc-study-surface)]">
                  {result.sessions.slice(0, 12).map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2.5 min-w-[140px]">
                        <div className="font-semibold text-[var(--fc-study-text)] line-clamp-1">
                          {s.title}
                        </div>
                        <div className="text-[11px] text-[var(--fc-study-muted)]">
                          {SOURCE_LABELS[s.source]} · {s.subtitle}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--fc-study-muted)] whitespace-nowrap tabular-nums">
                        {FORMAT_SHORT_DATE.format(s.timestamp)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-[var(--fc-study-primary)] whitespace-nowrap tabular-nums">
                        {s.wpm ? `${s.wpm}` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-[var(--fc-study-success-ink)] whitespace-nowrap tabular-nums">
                        {s.accuracyPct !== null
                          ? `${s.accuracyPct}%`
                          : s.scoreLabel || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
