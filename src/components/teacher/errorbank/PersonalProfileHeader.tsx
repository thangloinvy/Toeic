import React from 'react';
import { Headphones, RotateCcw } from 'lucide-react';
import type { StudentRecord } from '../../../types';

interface StatusStats {
  newest: number;
  reviewing: number;
  resolved: number;
  relapsed: number;
  mastered: number;
  active: number;
}

interface PersonalProfileHeaderProps {
  student: StudentRecord;
  trackLabels: string[];
  stats: StatusStats;
  teaching: { untaught: number; taught: number };
  priorityHint: string | null;
  listeningRedoCount: number;
  onListeningRedo: () => void;
  onReadingRedo: () => void;
}

const SEGMENTS: Array<{
  key: keyof Omit<StatusStats, 'active'>;
  label: string;
  bar: string;
  chip: string;
}> = [
  { key: 'relapsed', label: 'Tái phát', bar: 'bg-fc-error', chip: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/35' },
  { key: 'newest', label: 'Mới sai', bar: 'bg-fc-error', chip: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25' },
  { key: 'reviewing', label: 'Đang ôn', bar: 'bg-fc-pending', chip: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25' },
  { key: 'resolved', label: 'Đã xử lý câu cũ', bar: 'bg-fc-primary', chip: 'bg-fc-selected text-fc-pressed border-fc-selected-border' },
  { key: 'mastered', label: 'Đã làm chủ', bar: 'bg-[var(--fc-study-success)]', chip: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25' },
];

export const PersonalProfileHeader: React.FC<PersonalProfileHeaderProps> = ({
  student,
  trackLabels,
  stats,
  teaching,
  priorityHint,
  listeningRedoCount,
  onListeningRedo,
  onReadingRedo,
}) => {
  const total =
    stats.newest + stats.reviewing + stats.resolved + stats.relapsed + stats.mastered;
  const initial = student.name.trim().charAt(0).toUpperCase() || '?';

  return (
    <div data-testid="personal-profile-header" className="space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span
            className="w-11 h-11 rounded-2xl bg-[var(--fc-ui-primary)] text-white flex items-center justify-center text-lg font-extrabold shrink-0"
            aria-hidden="true"
          >
            {initial}
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--fc-ui-text)] truncate">
                Hồ sơ câu yếu · {student.name}
              </h2>
              {trackLabels.map((label) => (
                <span
                  key={label}
                  className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--fc-study-selected)] text-[var(--fc-ui-primary)] border border-[var(--fc-study-selected-border)]"
                >
                  {label}
                </span>
              ))}
            </div>
            <p className="text-xs text-fc-muted leading-relaxed">
              <b className="text-[var(--fc-ui-text)] tabular-nums">{stats.active}</b> câu đang tồn đọng
              {stats.active > 0 ? (
                <>
                  {' '}
                  · <b className="tabular-nums">{teaching.untaught}</b> chưa giảng ·{' '}
                  <b className="tabular-nums">{teaching.taught}</b> đã giảng trên lớp
                </>
              ) : null}
            </p>
            {priorityHint ? (
              <p className="text-xs font-semibold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-fc-selected-border rounded-lg px-2.5 py-1 inline-block">
                🎯 Ưu tiên xử lý: {priorityHint}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={listeningRedoCount === 0}
            onClick={onListeningRedo}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-[var(--fc-ui-primary)] hover:opacity-95 disabled:opacity-45 shadow-xs transition-opacity"
            title={
              listeningRedoCount === 0
                ? 'Chưa có câu Listening yếu (Part 1-4) trong lựa chọn hiện tại'
                : 'Giao bài Làm lại 2 bước (Chép chính tả câu chốt + Nghe làm lại câu sai)'
            }
          >
            <Headphones className="w-4 h-4" />
            <span>Làm lại câu Nghe ({listeningRedoCount})</span>
          </button>
          <button
            type="button"
            disabled={stats.active === 0}
            onClick={onReadingRedo}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-45 shadow-xs transition-colors"
            title="Giao bài Làm lại câu Đọc yếu (2 bước)"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Làm lại câu Đọc (2 bước)</span>
          </button>
        </div>
      </div>

      {total > 0 ? (
        <div className="space-y-1.5">
          <div
            className="flex h-2.5 w-full overflow-hidden rounded-full bg-fc-workspace"
            role="img"
            aria-label={SEGMENTS.map((s) => `${s.label}: ${stats[s.key]}`).join(', ')}
          >
            {SEGMENTS.map((s) =>
              stats[s.key] > 0 ? (
                <span
                  key={s.key}
                  className={s.bar}
                  style={{ width: `${(stats[s.key] / total) * 100}%` }}
                  title={`${s.label}: ${stats[s.key]}`}
                />
              ) : null
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            {SEGMENTS.map((s) =>
              stats[s.key] > 0 ? (
                <span
                  key={s.key}
                  className={`px-2 py-0.5 rounded-full border tabular-nums ${s.chip}`}
                >
                  {s.label}: {stats[s.key]}
                </span>
              ) : null
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
