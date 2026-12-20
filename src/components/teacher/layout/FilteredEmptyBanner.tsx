import React from 'react';
import { FilterX } from 'lucide-react';
import type { AssignmentTrack, ClassRecord } from '../../../types';
import { TRACK_META } from '../../../types';

interface FilteredEmptyBannerProps {
  selectedClassId?: string | 'all';
  selectedTrack?: AssignmentTrack | 'all';
  classes?: ClassRecord[];
  entityLabel?: string;
  onResetFilters?: () => void;
}

export const FilteredEmptyBanner: React.FC<FilteredEmptyBannerProps> = ({
  selectedClassId = 'all',
  selectedTrack = 'all',
  classes = [],
  entityLabel = 'dữ liệu',
  onResetFilters,
}) => {
  const hasFilter = selectedClassId !== 'all' || selectedTrack !== 'all';
  if (!hasFilter) return null;

  const className =
    selectedClassId !== 'all'
      ? classes.find((c) => c.id === selectedClassId)?.name ?? 'lớp đang chọn'
      : null;
  const trackName =
    selectedTrack !== 'all' ? TRACK_META[selectedTrack]?.label ?? selectedTrack : null;

  const parts = [
    className ? `lớp "${className}"` : null,
    trackName ? `hệ "${trackName}"` : null,
  ].filter(Boolean);

  return (
    <div className="bg-[var(--fc-study-workspace)]/90 border border-[var(--atelier-rule)]/90 rounded-2xl p-6 text-center space-y-2.5">
      <div className="text-sm font-semibold text-slate-800">
        Chưa có {entityLabel} thuộc {parts.join(' · ')}
      </div>
      <p className="text-xs text-slate-500">
        Dữ liệu của các lớp và hệ khác đang được ẩn theo bộ lọc ở thanh trên cùng.
      </p>
      {onResetFilters ? (
        <button
          type="button"
          onClick={onResetFilters}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[var(--atelier-rule)] text-xs font-semibold text-[var(--fc-study-primary)] hover:bg-[var(--fc-study-selected)] hover:border-[var(--atelier-border-indigo-soft)] transition-colors"
        >
          <FilterX className="w-3.5 h-3.5" />
          <span>Bấm để xem Tất cả lớp &amp; hệ</span>
        </button>
      ) : null}
    </div>
  );
};
