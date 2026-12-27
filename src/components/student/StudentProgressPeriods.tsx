// Lucian UX/UI Prompt #047 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#047
import { useId, useState } from 'react';
import { ArrowRight, BarChart3 } from 'lucide-react';
import type { FcBentoMiniBar } from '../ui/patterns';
import {
  PROGRESS_ASSIGNMENT_LABELS,
  selectStudentProgressCustomRange,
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
  speedBars: readonly FcBentoMiniBar[];
  activeTracks?: readonly StudentTrackId[];
  onOpenUnifiedProgress?: () => void;
}

type PeriodSelection = StudentProgressPeriod | 'custom';
const RANGES: Array<{ value: PeriodSelection; label: string }> = [
  { value: 7, label: '7 ngày' },
  { value: 30, label: '30 ngày' },
  { value: 'custom', label: 'Tùy chọn' },
];
const MAX_POINTS = 6;
const FORMAT_DATE = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit',
});
const FORMAT_PCT = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function StudentProgressPeriods({
  cohort,
  today,
  speedBars,
  activeTracks,
  onOpenUnifiedProgress,
}: Props) {
  const [period, setPeriod] = useState<PeriodSelection>(7);
  const [customStart, setCustomStart] = useState(() => {
    const ms = Date.parse(`${today}T00:00:00Z`);
    return new Date(ms - 29 * 86_400_000).toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(today);
  const name = useId();
  const copy = getProgressPeriodCopy(activeTracks);
  const invalidPeriod = period === 'custom' && (!customStart || !customEnd || customStart > customEnd);
  const attempts =
    period === 'custom'
      ? selectStudentProgressCustomRange(cohort, customStart, customEnd)
      : selectStudentProgressPeriod(cohort, today, period);
  const visible = attempts.slice(-MAX_POINTS);
  const [selection, setSelection] = useState<{ series: string; id: string }>();
  const series = JSON.stringify([period, customStart, customEnd, visible.map(point => point.id)]);
  const chosen = selection?.series === series ? visible.findIndex(point => point.id === selection.id) : -1;
  const index = chosen < 0 ? visible.length - 1 : chosen;
  const selected = visible[index];
  const previous = visible[index - 1];
  const delta = previous ? selected.accuracy - previous.accuracy : null;
  const select = (i: number) => {
    if (visible[i]) setSelection({ series, id: visible[i].id });
  };
  const latest = visible.at(-1);
  const points = visible.map((point, index) => ({
    id: point.id,
    // Equal spacing by attempt, not elapsed time; dates are alongside the chart.
    x: 31 + index * (230 / Math.max(1, visible.length - 1)),
    y: 10 + (100 - point.accuracy) * 0.76,
  }));
  const periodLabel = period === 'custom' ? 'khoảng tùy chọn' : `${period} ngày`;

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
          {RANGES.map((range) => (
            <label key={range.value}>
              <input
                type="radio"
                name={name}
                checked={period === range.value}
                onChange={() => { setPeriod(range.value); setSelection(undefined); }}
                aria-controls={`${name}-result`}
              />
              <span>{range.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {period === 'custom' && (
        <div className="student-period-custom-dates">
          <label>
            <span>Từ ngày</span>
            <input
              type="date"
              aria-label="Từ ngày"
              value={customStart}
              max={customEnd}
              onChange={(e) => setCustomStart(e.target.value)}
            />
          </label>
          <label>
            <span>Đến ngày</span>
            <input
              type="date"
              aria-label="Đến ngày"
              value={customEnd}
              min={customStart}
              onChange={(e) => setCustomEnd(e.target.value)}
            />
          </label>
        </div>
      )}

      {cohort && <p className="student-period-cohort">{PROGRESS_ASSIGNMENT_LABELS[cohort.type]} · {cohort.total} câu/bài</p>}
      <div id={`${name}-result`}>
        <p className="student-period-count" role="status">
          {invalidPeriod
            ? !customStart || !customEnd
              ? 'Em hãy chọn đủ ngày bắt đầu và kết thúc.'
              : 'Ngày bắt đầu phải trước hoặc trùng ngày kết thúc.'
            : `${attempts.length} bài hợp lệ trong ${periodLabel}`}
        </p>

        {invalidPeriod ? null : !latest ? (
          <p className="student-period-empty">
            {cohort ? 'Chưa có bài được công bố và duyệt trong nhóm này để so sánh.'
              : copy.emptyMessage}
          </p>
        ) : (
          <>
            <p className="student-period-latest">
              <strong>{FORMAT_PCT.format(selected.accuracy)}%</strong>
              <span>{selected.correct}/{selected.total} câu đúng · <time dateTime={selected.dateKey}>{FORMAT_DATE.format(selected.timestamp)}</time></span>
              {delta !== null && <span>{delta === 0 ? 'Bằng bài trước' :
                `${delta > 0 ? '+' : ''}${FORMAT_PCT.format(delta)} điểm phần trăm so với bài trước`}</span>}
              <span className="basis-full font-semibold [overflow-wrap:anywhere]">{selected.title}</span>
            </p>
            {points.length < 2 ? (
              <p className="student-period-empty">Cần ít nhất 2 bài tương đương để thấy thay đổi.</p>
            ) : (
              <>
                <div className="student-period-plot">
                  <svg data-testid="student-progress-series" viewBox="0 0 272 96" className="student-period-line" aria-hidden="true">
                    {[0, 50, 100].map(value => {
                      const y = 10 + (100 - value) * 0.76;
                      return <g key={value}><text x="0" y={y + 3}>{value}%</text><path d={`M28 ${y}H266`} className="student-period-grid" /></g>;
                    })}
                    <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} />
                    <path d={`M${points[index].x} 10V86`} stroke="currentColor" strokeDasharray="3 3" />
                    {points.map((point, i) => <circle key={point.id} cx={point.x} cy={point.y} r={i === index ? 5.5 : 3} />)}
                  </svg>
                  <input type="range" aria-label="Chọn bài để xem kết quả" min={0} max={visible.length - 1}
                    step={1} value={index} onChange={e => select(e.target.valueAsNumber)}
                    aria-valuetext={`${selected.title} · ${FORMAT_DATE.format(selected.timestamp)} · ${selected.correct}/${selected.total} câu đúng`} />
                </div>
                <p className="student-period-axis">
                  <time dateTime={visible[0].dateKey}>{FORMAT_DATE.format(visible[0].timestamp)}</time>
                  <span>Kéo để xem từng bài</span>
                  <time dateTime={latest.dateKey}>{FORMAT_DATE.format(latest.timestamp)}</time>
                </p>
                <div className="student-period-nav">
                  <button type="button" onClick={() => select(index - 1)} disabled={!index}>← Bài trước</button>
                  <span aria-live="polite">{index + 1}/{visible.length}<span className="sr-only"> · {selected.title} · {selected.correct}/{selected.total} câu đúng</span></span>
                  <button type="button" onClick={() => select(index + 1)} disabled={index === visible.length-1}>Bài sau →</button>
                </div>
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

      {onOpenUnifiedProgress && (
        <button
          type="button"
          onClick={onOpenUnifiedProgress}
          className="student-period-open-full"
        >
          <span>Mở trang Tiến độ đầy đủ</span>
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
