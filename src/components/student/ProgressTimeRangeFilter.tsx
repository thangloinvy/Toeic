import React from 'react';
import type { ProgressTimePreset, ProgressTimeRange } from '../../utils/unifiedStudentProgress';

interface ProgressTimeRangeFilterProps {
  range: ProgressTimeRange;
  onPresetChange: (preset: ProgressTimePreset) => void;
  onCustomChange: (startDate: string, endDate: string) => void;
  testId?: string;
}

const PRESETS: Array<{ id: ProgressTimePreset; label: string }> = [
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'custom', label: 'Tùy chọn' },
];

export const ProgressTimeRangeFilter: React.FC<ProgressTimeRangeFilterProps> = ({
  range,
  onPresetChange,
  onCustomChange,
  testId = 'progress-time-filter',
}) => {
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <div
        role="group"
        aria-label="Bộ lọc thời gian"
        className="inline-flex w-full sm:w-auto items-center rounded-xl border border-[var(--fc-study-divider)] bg-[var(--fc-study-workspace)] p-1 gap-1"
      >
        {PRESETS.map((p) => {
          const active = range.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              data-range-preset={p.id}
              aria-pressed={active}
              onClick={() => onPresetChange(p.id)}
              className={`flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-[10px] text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[var(--fc-study-primary)] text-[var(--fc-study-surface)]'
                  : 'text-[var(--fc-study-muted)] hover:text-[var(--fc-study-text)] hover:bg-[var(--fc-study-surface)]'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {range.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 font-medium text-[var(--fc-study-muted)]">
            <span>Từ ngày</span>
            <input
              type="date"
              aria-label="Từ ngày"
              value={range.startDate}
              max={range.endDate}
              onChange={(e) => onCustomChange(e.target.value, range.endDate)}
              className="min-h-[44px] rounded-[10px] border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] px-2.5 text-sm font-medium text-[var(--fc-study-text)] tabular-nums"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 font-medium text-[var(--fc-study-muted)]">
            <span>Đến ngày</span>
            <input
              type="date"
              aria-label="Đến ngày"
              value={range.endDate}
              min={range.startDate}
              onChange={(e) => onCustomChange(range.startDate, e.target.value)}
              className="min-h-[44px] rounded-[10px] border border-[var(--fc-study-divider)] bg-[var(--fc-study-surface)] px-2.5 text-sm font-medium text-[var(--fc-study-text)] tabular-nums"
            />
          </label>
        </div>
      )}
    </div>
  );
};
