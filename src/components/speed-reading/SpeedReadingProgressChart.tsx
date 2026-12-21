import React, { useMemo } from 'react';
import { AlertTriangle, Gauge, Target, Timer, Zap } from 'lucide-react';
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SpeedReadingAttemptRecord } from '../../types';
import { formatDateVi } from '../../utils/srs';

export interface SpeedReadingExtraWpmPoint {
  id: string;
  title: string;
  wpm: number;
  durationSec?: number;
  ts: string;
}

interface SpeedReadingProgressChartProps {
  attempts: SpeedReadingAttemptRecord[];
  readingWpmPoints?: SpeedReadingExtraWpmPoint[];
  title?: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  footer?: React.ReactNode;
  emptyHint?: string;
}

export const SpeedReadingProgressChart: React.FC<SpeedReadingProgressChartProps> = ({
  attempts,
  readingWpmPoints = [],
  title = 'Biểu đồ tiến độ Đọc nhanh (WPM & % Hiểu bài)',
  subtitle = 'Theo dõi đồng thời tốc độ đọc thực tế (WPM) từ Speed Lab, Đọc mở rộng và độ hiểu ý chính (mốc xanh >= 70%)',
  headerAction,
  footer,
  emptyHint,
}) => {
  const chartData = useMemo(() => {
    const speedPts = attempts.map((a) => ({
      ts: a.created_at || '',
      taskTitle: a.task_title || 'Bài Đọc nhanh',
      sourceLabel: 'Speed Lab',
      wpm:
        a.wpm_score !== null && a.wpm_score !== undefined && Number(a.wpm_score) > 0
          ? Number(a.wpm_score)
          : a.pacer_max_wpm !== null && a.pacer_max_wpm !== undefined && Number(a.pacer_max_wpm) > 0
          ? Number(a.pacer_max_wpm)
          : null,
      comprehensionPct:
        a.comprehension_total > 0 ? Number(a.comprehension_pct) : null,
      scanAvgSec: a.scan_total > 0 ? Number(a.scan_avg_seconds) : null,
      isSuspicious: Boolean(a.is_suspicious_wpm),
    }));

    const readingPts = readingWpmPoints
      .filter((r) => Number.isFinite(Number(r.wpm)) && Number(r.wpm) > 0)
      .map((r) => ({
        ts: r.ts || '',
        taskTitle: r.title || 'Đọc mở rộng',
        sourceLabel: 'Đọc mở rộng',
        wpm: Number(r.wpm),
        comprehensionPct: null as number | null,
        scanAvgSec: null as number | null,
        isSuspicious: Number(r.wpm) > 600,
      }));

    return [...speedPts, ...readingPts]
      .sort((a, b) => (a.ts || '').localeCompare(b.ts || ''))
      .map((pt, idx) => ({
        index: idx + 1,
        label: pt.ts ? `#${idx + 1} (${formatDateVi(pt.ts).slice(0, 5)})` : `#${idx + 1}`,
        fullDate: pt.ts ? new Date(pt.ts).toLocaleString('vi-VN') : '',
        taskTitle: `${pt.taskTitle} (${pt.sourceLabel})`,
        wpm: pt.wpm,
        comprehensionPct: pt.comprehensionPct,
        scanAvgSec: pt.scanAvgSec,
        isSuspicious: pt.isSuspicious,
      }));
  }, [attempts, readingWpmPoints]);

  const stats = useMemo(() => {
    const validSpeedWpm = attempts
      .filter((a) => !a.is_suspicious_wpm)
      .map((a) => {
        const wpmScore = Number(a.wpm_score ?? 0);
        const pacerWpm = Number(a.pacer_max_wpm ?? 0);
        const wpm = wpmScore > 0 ? wpmScore : pacerWpm > 0 ? pacerWpm : 0;
        return { ts: a.created_at || '', wpm };
      })
      .filter((pt) => Number.isFinite(pt.wpm) && pt.wpm > 0);
    const validExtWpm = readingWpmPoints
      .filter((r) => Number(r.wpm) > 0 && Number(r.wpm) <= 600)
      .map((r) => ({ ts: r.ts || '', wpm: Number(r.wpm) }));
    const combinedWpm = [...validSpeedWpm, ...validExtWpm].sort((a, b) =>
      (a.ts || '').localeCompare(b.ts || '')
    );

    const validComp = attempts.filter((a) => a.comprehension_total > 0);
    const validScan = attempts.filter((a) => a.scan_total > 0 && a.scan_avg_seconds > 0);

    const latestWpm = combinedWpm[combinedWpm.length - 1]?.wpm ?? null;
    const bestWpm =
      combinedWpm.length > 0 ? Math.max(...combinedWpm.map((a) => a.wpm)) : null;
    const avgComp =
      validComp.length > 0
        ? Math.round(
            validComp.reduce((sum, a) => sum + Number(a.comprehension_pct), 0) /
              validComp.length
          )
        : null;
    const avgScan =
      validScan.length > 0
        ? (
            validScan.reduce((sum, a) => sum + Number(a.scan_avg_seconds), 0) /
            validScan.length
          ).toFixed(1)
        : null;

    return { latestWpm, bestWpm, avgComp, avgScan };
  }, [attempts, readingWpmPoints]);

  return (
    <div className="bg-white border border-fc-divider rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-fc-text flex items-start gap-2">
            <Zap className="w-4 h-4 text-fc-primary shrink-0 mt-0.5" />
            <span>{title}</span>
          </h3>
          <p className="text-xs text-fc-muted mt-0.5">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-selected border border-fc-selected-border text-fc-pressed font-semibold tabular-nums">
            <Gauge className="w-3.5 h-3.5" />
            Gần nhất: {stats.latestWpm !== null ? `${stats.latestWpm} WPM` : '—'}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-success-bg border border-fc-success/30 text-fc-success-ink font-semibold tabular-nums">
            <Target className="w-3.5 h-3.5" />
            Hiểu TB: {stats.avgComp !== null ? `${stats.avgComp}%` : '—'}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-fc-pending-bg border border-fc-pending/30 text-fc-pending font-semibold tabular-nums">
            <Timer className="w-3.5 h-3.5" />
            Scan TB: {stats.avgScan !== null ? `${stats.avgScan}s/câu` : '—'}
          </span>
          {headerAction}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-[180px] flex items-center justify-center rounded-xl border border-dashed border-fc-divider bg-fc-workspace/70 text-xs text-fc-muted px-4 text-center">
          {emptyHint || 'Chưa có lượt luyện Đọc nhanh nào để vẽ biểu đồ WPM & % Hiểu bài.'}
        </div>
      ) : (
        <div className="h-[260px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 10, right: 16, left: -8, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-study-divider)" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: 'var(--fc-study-muted)' }}
              />
              <YAxis
                yAxisId="wpm"
                orientation="left"
                domain={[0, (max: number) => Math.max(300, Math.ceil((max + 40) / 50) * 50)]}
                tick={{ fontSize: 11, fill: 'var(--fc-study-primary)' }}
                unit=" wpm"
              />
              <YAxis
                yAxisId="pct"
                orientation="right"
                domain={[0, 100]}
                tick={{ fontSize: 11, fill: 'var(--fc-study-success)' }}
                unit="%"
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '10px',
                  borderColor: 'var(--fc-study-divider)',
                  fontSize: '12px',
                }}
                formatter={(value: unknown, name: unknown) => {
                  const n = String(name ?? '');
                  if (n === 'Tốc độ WPM') return [`${value} WPM`, n];
                  if (n === '% Hiểu bài') return [`${value}%`, n];
                  return [String(value), n];
                }}
                labelFormatter={(_lbl, payload) => {
                  const item = payload?.[0]?.payload as
                    | { taskTitle?: string; fullDate?: string; isSuspicious?: boolean }
                    | undefined;
                  if (!item) return '';
                  return `${item.taskTitle} • ${item.fullDate}${
                    item.isSuspicious ? ' ⚠️ (WPM > 600 bất thường)' : ''
                  }`;
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <ReferenceLine
                yAxisId="pct"
                y={70}
                stroke="var(--fc-study-success)"
                strokeDasharray="4 4"
                label={{
                  value: 'Chuẩn hiểu bài 70%',
                  position: 'insideTopRight',
                  fill: 'var(--fc-study-success-ink)',
                  fontSize: 11,
                }}
              />
              <Line
                yAxisId="wpm"
                type="monotone"
                dataKey="wpm"
                name="Tốc độ WPM"
                stroke="var(--fc-study-primary)"
                strokeWidth={2.5}
                dot={{ r: 4, fill: 'var(--fc-study-primary)' }}
                connectNulls
              />
              <Line
                yAxisId="pct"
                type="monotone"
                dataKey="comprehensionPct"
                name="% Hiểu bài"
                stroke="var(--fc-study-success)"
                strokeWidth={2.5}
                dot={{ r: 4, fill: 'var(--fc-study-success)' }}
                connectNulls
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {attempts.some((a) => a.is_suspicious_wpm) && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-fc-error-bg border border-fc-error/30 text-xs text-fc-error">
          <AlertTriangle className="w-4 h-4 text-fc-error shrink-0" />
          <span>
            Lưu ý: Có lượt đọc bị gắn cờ WPM &gt; 600 (nghi ngờ bấm lướt nhanh); các lượt này đã được loại khỏi chỉ số kỷ lục.
          </span>
        </div>
      )}

      {footer}
    </div>
  );
};
