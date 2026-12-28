import { needsCorrection } from '../../reading/readingContexts';
import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, MinusCircle, XCircle } from 'lucide-react';
import type {
  ReadingActivityRecord,
  ReadingStudentActivityAnswer,
} from '../../../types/reading';
import {
  buildAutoActivityReviewSummary,
  type AutoReviewRowStatus,
} from '../../../utils/readingGradingStudioModel';

interface TeacherAutoReviewTableProps {
  activity: ReadingActivityRecord;
  exerciseLabel: string;
  value: ReadingStudentActivityAnswer | undefined;
  falseReasons?: Record<string, string>;
}

type TableFilter = 'all' | AutoReviewRowStatus;

export const TeacherAutoReviewTable: React.FC<TeacherAutoReviewTableProps> = ({
  activity,
  exerciseLabel,
  value,
  falseReasons,
}) => {
  const summary = useMemo(
    () => buildAutoActivityReviewSummary(activity, value, falseReasons),
    [activity, value, falseReasons]
  );
  const reasonLabel = needsCorrection(activity) ? 'Câu học sinh sửa' : 'Lý do HS';
  const [filter, setFilter] = useState<TableFilter>('all');

  const visibleRows = useMemo(
    () => (filter === 'all' ? summary.rows : summary.rows.filter((r) => r.status === filter)),
    [summary.rows, filter]
  );

  const renderBadge = (status: AutoReviewRowStatus) => {
    if (status === 'correct') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-success-ink)] whitespace-nowrap">
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Đúng</span>
        </span>
      );
    }
    if (status === 'incorrect') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-error-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-error)] whitespace-nowrap">
          <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Sai</span>
        </span>
      );
    }
    if (status === 'blank') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-ui-muted)] whitespace-nowrap">
          <MinusCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>Bỏ trống</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-pending)] whitespace-nowrap">
        <span>Cần kiểm tra</span>
      </span>
    );
  };

  const tableContent = (
    <div className="space-y-2.5 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
          <span className="font-bold text-[var(--fc-study-success-ink)]">
            {summary.correctCount} đúng
          </span>
          <span className="text-[var(--fc-ui-muted)]">·</span>
          <span className={summary.incorrectCount > 0 ? 'font-bold text-[var(--fc-study-error)]' : 'text-[var(--fc-ui-muted)]'}>
            {summary.incorrectCount} sai
          </span>
          <span className="text-[var(--fc-ui-muted)]">·</span>
          <span className="text-[var(--fc-ui-muted)]">
            {summary.blankCount} bỏ trống
          </span>
          {summary.checkCount > 0 ? (
            <>
              <span className="text-[var(--fc-ui-muted)]">·</span>
              <span className="font-bold text-[var(--fc-study-pending)]">
                {summary.checkCount} cần kiểm tra
              </span>
            </>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1" role="group" aria-label={`Lọc kết quả ${exerciseLabel}`}>
          {(
            [
              { id: 'all' as const, label: `Tất cả (${summary.rows.length})` },
              { id: 'incorrect' as const, label: `Câu sai (${summary.incorrectCount})` },
              { id: 'blank' as const, label: `Bỏ trống (${summary.blankCount})` },
              { id: 'check' as const, label: `Cần kiểm tra (${summary.checkCount})` },
            ] as const
          ).map((tab) => {
            if (tab.id !== 'all' && tab.id === 'check' && summary.checkCount === 0) return null;
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(tab.id)}
                className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
                    : 'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:bg-[var(--fc-ui-workspace)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile card list (< sm) — zero horizontal clipping at 390px */}
      <div className="space-y-2 sm:hidden">
        {visibleRows.length === 0 ? (
          <p className="rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 py-4 text-center text-xs italic text-[var(--fc-ui-muted)]">
            Không có câu nào trong bộ lọc này.
          </p>
        ) : (
          visibleRows.map((row) => (
            <div
              key={row.id}
              className={`rounded-xl border border-[var(--fc-ui-divider)] p-3 space-y-1.5 text-xs ${
                row.status === 'incorrect'
                  ? 'bg-[var(--fc-study-error-bg)]/35'
                  : row.status === 'blank'
                    ? 'bg-[var(--fc-ui-workspace)]/45'
                    : 'bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-[var(--fc-ui-workspace)] px-1 text-[10px] font-bold tabular-nums text-[var(--fc-ui-muted)]">
                    {row.numberLabel}
                  </span>
                  <span className="font-medium text-[var(--fc-ui-text)] leading-snug">
                    {row.speaker ? (
                      <span className="mr-1.5 inline-block rounded bg-[var(--fc-study-selected)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-primary)]">
                        {row.speaker}
                      </span>
                    ) : null}
                    {row.prompt}
                    {row.studentReason ? (
                      <span className="mt-1 block text-[11px] font-normal italic text-[var(--fc-ui-muted)]">
                        {reasonLabel} · “{row.studentReason}”
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="shrink-0">{renderBadge(row.status)}</div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-7 text-[11px]">
                <span className="text-[var(--fc-ui-muted)]">
                  HS chọn: <strong className="text-[var(--fc-ui-text)]">{row.studentPick}</strong>
                </span>
                {summary.hasKey ? (
                  <span className="text-[var(--fc-ui-muted)]">
                    Đáp án: <strong className="text-[var(--fc-ui-text)]">{row.expectedAnswer}</strong>
                  </span>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop/tablet result table (>= sm) */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border border-[var(--fc-ui-divider)] bg-white">
        <table className="w-full min-w-[420px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/80 text-left text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              <th className="w-12 px-3 py-2">Câu</th>
              <th className="px-3 py-2">Nội dung</th>
              <th className="w-32 px-3 py-2">Học sinh chọn</th>
              <th className="w-32 px-3 py-2">Đáp án chuẩn</th>
              <th className="w-28 px-3 py-2 text-right">Kết quả</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--fc-ui-divider)]">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-4 text-center italic text-[var(--fc-ui-muted)]">
                  Không có câu nào trong bộ lọc này.
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr
                  key={row.id}
                  className={
                    row.status === 'incorrect'
                      ? 'bg-[var(--fc-study-error-bg)]/35'
                      : row.status === 'blank'
                        ? 'bg-[var(--fc-ui-workspace)]/45'
                        : ''
                  }
                >
                  <td className="px-3 py-2.5 font-bold tabular-nums text-[var(--fc-ui-muted)]">
                    {row.numberLabel}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--fc-ui-text)] leading-snug">
                    {row.speaker ? (
                      <span className="mr-1.5 inline-block rounded bg-[var(--fc-study-selected)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--fc-study-primary)]">
                        {row.speaker}
                      </span>
                    ) : null}
                    {row.prompt}
                    {row.studentReason ? (
                      <span className="mt-1 block text-[11px] italic text-[var(--fc-ui-muted)]">
                        {reasonLabel} · “{row.studentReason}”
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-[var(--fc-ui-text)]">
                    {row.studentPick}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--fc-ui-muted)]">
                    {row.expectedAnswer}
                  </td>
                  <td className="px-3 py-2.5 text-right">{renderBadge(row.status)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  // Auto-collapse 100%-correct auto-graded sections so teachers focus on errors & essays
  if (summary.isPerfect) {
    return (
      <details data-testid={`teacher-auto-review-${activity.id}`} className="group rounded-xl border border-[var(--fc-study-success)]/30 bg-[var(--fc-study-success-bg)]/45 px-4 py-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[var(--fc-study-success-ink)]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {exerciseLabel} · Hệ thống tự chấm đúng {summary.correctCount}/{summary.total}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
            <span>Mở để kiểm tra</span>
            <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        {tableContent}
      </details>
    );
  }

  return (
    <div data-testid={`teacher-auto-review-${activity.id}`} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--fc-study-primary)]">
            {exerciseLabel}
          </p>
          {activity.instruction ? (
            <h3 className="text-sm font-bold text-[var(--fc-study-text)] leading-snug">
              {activity.instruction}
            </h3>
          ) : null}
        </div>
        <span className="rounded-full bg-[var(--fc-ui-workspace)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--fc-ui-text)] tabular-nums">
          {summary.hasKey
            ? `Tự chấm: ${summary.correctCount}/${summary.total}`
            : 'Chưa cài đáp án chuẩn'}
        </span>
      </div>
      {tableContent}
    </div>
  );
};
