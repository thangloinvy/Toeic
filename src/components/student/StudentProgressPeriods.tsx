// Lucian UX/UI Prompt #047 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#047
import { useId, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { LucianBentoMiniBar } from '../ui/lucian';
import {
  PROGRESS_ASSIGNMENT_LABELS,
  selectStudentProgressPeriod,
  type StudentProgressCohort,
  type StudentProgressPeriod,
} from '../../utils/studentProgressPeriods';
import type { StudentTrackId } from '../../types';
import { getProgressPeriodCopy } from '../../utils/studentGoalProfile';
import './studentProgressPeriods.css';

interface Props {
  cohort: StudentProgressCohort | null;
  today: string;
  speedBars: readonly LucianBentoMiniBar[];
  activeTracks?: readonly StudentTrackId[];
}

const RANGES = [7, 30] as const;
const MAX_POINTS = 6;
const FORMAT_DATE = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit',
});
const FORMAT_PCT = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function StudentProgressPeriods({ cohort, today, speedBars, activeTracks }: Props) {
  const [period, setPeriod] = useState<StudentProgressPeriod>(7);
  const name = useId();
  const copy = getProgressPeriodCopy(activeTracks);
  const attempts = selectStudentProgressPeriod(cohort, today, period);
  const visible = attempts.slice(-MAX_POINTS);
  const latest = visible.at(-1);
  const points = visible.map((point, index) => ({
    id: point.id,
    // Equal spacing by attempt, not elapsed time; dates are alongside the chart.
    x: 31 + index * (230 / Math.max(1, visible.length - 1)),
    y: 10 + (100 - point.accuracy) * 0.76,
  }));

  return (
    <section data-testid="student-performance-chart" className="today-side-block student-period-progress" aria-labelledby={`${name}-title`}>
      <div className="today-side-title flex items-center gap-2">
        <BarChart3 className="size-4 shrink-0" aria-hidden="true" />
        <h2 id={`${name}-title`}>{copy.title}</h2>
      </div>

      <fieldset className="student-period-switch">
        <legend className="sr-only">Khoảng thời gian xem tiến độ</legend>
        <div className="student-period-switch-track" data-range={period}>
          <span aria-hidden="true" className="student-period-switch-knob" />
          {RANGES.map(range => (
            <label key={range}>
              <input type="radio" name={name} checked={period === range} onChange={() => setPeriod(range)}
                aria-controls={`${name}-result`} />
              <span>{range} ngày</span>
            </label>
          ))}
        </div>
      </fieldset>

      {cohort && <p className="student-period-cohort">{PROGRESS_ASSIGNMENT_LABELS[cohort.type]} · {cohort.total} câu/bài</p>}
      <div id={`${name}-result`}>
        <p className="student-period-count" role="status">
          {attempts.length} bài hợp lệ trong {period} ngày
        </p>

        {!latest ? (
          <p className="student-period-empty">
            {cohort ? 'Chưa có bài được công bố và duyệt trong nhóm này để so sánh.'
              : copy.emptyMessage}
          </p>
        ) : (
          <>
            <p className="student-period-latest">
              <strong>{FORMAT_PCT.format(latest.accuracy)}%</strong>
              <span>câu đúng ở bài gần nhất · <time dateTime={latest.dateKey}>{FORMAT_DATE.format(latest.timestamp)}</time></span>
            </p>
            {points.length < 2 ? (
              <p className="student-period-empty">Cần ít nhất 2 bài tương đương để thấy thay đổi.</p>
            ) : (
              <>
                <svg data-testid="student-progress-series" viewBox="0 0 272 96" className="student-period-line" aria-hidden="true">
                  {[0, 50, 100].map(value => {
                    const y = 10 + (100 - value) * 0.76;
                    return <g key={value}><text x="0" y={y + 3}>{value}%</text><path d={`M28 ${y}H266`} className="student-period-grid" /></g>;
                  })}
                  <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} />
                  {points.map(point => <circle key={point.id} cx={point.x} cy={point.y} r="3.5" />)}
                </svg>
                <p className="student-period-axis">
                  <time dateTime={visible[0].dateKey}>{FORMAT_DATE.format(visible[0].timestamp)}</time>
                  <span>Theo thứ tự nộp bài</span>
                  <time dateTime={latest.dateKey}>{FORMAT_DATE.format(latest.timestamp)}</time>
                </p>
              </>
            )}
            <details className="student-period-detail">
              <summary>Xem {visible.length}{attempts.length > MAX_POINTS ? ' bài gần nhất' : ' bài'}</summary>
              <ol>
                {visible.map(point => (
                  <li key={point.id}>
                    <span>{point.title} · <time dateTime={point.dateKey}>{FORMAT_DATE.format(point.timestamp)}</time></span>
                    <strong>{point.correct}/{point.total}</strong>
                  </li>
                ))}
              </ol>
            </details>
          </>
        )}
      </div>

      <p className="student-period-note">{copy.disclaimer}</p>

      {speedBars.length > 0 && (
        <details className="student-period-detail student-period-speed">
          <summary>Tốc độ đọc gần đây (WPM)</summary>
          <ul>
            {speedBars.map((bar, index) => (
              <li key={index}><span>{bar.tooltip || bar.label}</span><strong>{bar.display} WPM</strong></li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
