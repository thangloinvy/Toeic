import React from 'react';
import { Copy, RotateCcw, Trash2 } from 'lucide-react';
import { getTagLabel } from '../../../constants/errorTaxonomy';
import type { ErrorTagId } from '../../../constants/errorTaxonomy';
import type { StudentTagMasteryRecord } from '../../../types';

export interface TrackedRedoTaskItem {
  id: string;
  kind: string;
  kindLabel: string;
  title: string;
  itemCount: number;
  workflowStatus: 'assigned' | 'in_progress' | 'completed';
  isOverdue: boolean;
  scoreText?: string | null;
  createdAt?: string | null;
  dueAt?: string | null;
  completedAt?: string | null;
}

interface ErrorBankProgressViewProps {
  studentName: string;
  assignedQuestionCount: number;
  retriedQuestionCount: number;
  stillFailingCount: number;
  tagMasteries: readonly StudentTagMasteryRecord[];
  trackedTasks: readonly TrackedRedoTaskItem[];
  activeTaskFilterId: string | null;
  onFilterTask: (taskId: string) => void;
  onCopyReminder: (task: TrackedRedoTaskItem) => void;
  onRevokeTask: (task: TrackedRedoTaskItem) => void;
}

const formatShortDate = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

/**
 * Dedicated calm Progress & History tab answering the 4 teacher questions:
 * 1. Bao nhiêu câu đã giao?
 * 2. Bao nhiêu câu học sinh đã làm lại?
 * 3. Bao nhiêu câu vẫn tiếp tục sai?
 * 4. Kỹ năng nào đã tiến bộ khi gặp câu hỏi mới?
 */
export const ErrorBankProgressView: React.FC<ErrorBankProgressViewProps> = ({
  studentName,
  assignedQuestionCount,
  retriedQuestionCount,
  stillFailingCount,
  tagMasteries,
  trackedTasks,
  activeTaskFilterId,
  onFilterTask,
  onCopyReminder,
  onRevokeTask,
}) => {
  const improvedSkills = tagMasteries.filter(
    (tm) => tm.unseen_correct_count > 0 || tm.status === 'mastered'
  );

  return (
    <div className="space-y-6">
      {/* 4 key metrics on ONE flat hairline row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-[var(--fc-ui-divider)] pb-5">
        <div>
          <p className="text-xs text-[var(--fc-ui-muted)]">Câu đã giao</p>
          <p className="mt-1 text-2xl font-bold text-[var(--fc-ui-text)] tabular-nums">
            {assignedQuestionCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--fc-ui-muted)]">Đã làm lại</p>
          <p className="mt-1 text-2xl font-bold text-[var(--fc-study-success-ink)] tabular-nums">
            {retriedQuestionCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--fc-ui-muted)]">Vẫn tiếp tục sai</p>
          <p
            className={`mt-1 text-2xl font-bold tabular-nums ${
              stillFailingCount > 0 ? 'text-[var(--fc-study-error)]' : 'text-[var(--fc-ui-text)]'
            }`}
          >
            {stillFailingCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-[var(--fc-ui-muted)]">Kỹ năng tiến bộ</p>
          <p className="mt-1 text-2xl font-bold text-[var(--fc-study-primary)] tabular-nums">
            {improvedSkills.length}
          </p>
        </div>
      </div>

      {/* Skills improving on new questions */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
          Tiến bộ khi gặp câu hỏi mới
        </h3>
        {improvedSkills.length === 0 ? (
          <p className="text-sm text-[var(--fc-ui-muted)]">
            {studentName} chưa có kỹ năng nào có kết quả trên câu hỏi mới.
          </p>
        ) : (
          <div className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]">
            {improvedSkills.map((tm) => (
              <div
                key={tm.tag_id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <span className="font-semibold text-[var(--fc-ui-text)]">
                  {getTagLabel(tm.tag_id as ErrorTagId)}
                </span>
                <span className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                  Đúng {tm.unseen_correct_count} câu mới · {Math.round(tm.recent_unseen_accuracy)}% ·{' '}
                  <strong
                    className={
                      tm.status === 'mastered'
                        ? 'text-[var(--fc-study-success-ink)]'
                        : 'text-[var(--fc-study-primary)]'
                    }
                  >
                    {tm.status === 'mastered' ? 'Đã thành thạo' : 'Đang tiến bộ'}
                  </strong>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Delivered worksheets list */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
          Phiếu đã giao ({trackedTasks.length})
        </h3>
        {trackedTasks.length === 0 ? (
          <p className="text-sm text-[var(--fc-ui-muted)]">
            Chưa giao phiếu ôn tập nào cho {studentName}.
          </p>
        ) : (
          <div className="divide-y divide-[var(--fc-ui-divider)] border-y border-[var(--fc-ui-divider)]">
            {trackedTasks.map((t) => {
              const isFiltered = activeTaskFilterId === t.id;
              const statusLabel =
                t.workflowStatus === 'completed'
                  ? t.scoreText
                    ? `Đã nộp · ${t.scoreText}`
                    : 'Đã nộp'
                  : t.isOverdue
                    ? 'Quá hạn'
                    : t.workflowStatus === 'in_progress'
                      ? 'Đang làm'
                      : 'Chờ làm';
              const statusColor =
                t.workflowStatus === 'completed'
                  ? 'text-[var(--fc-study-success-ink)]'
                  : t.isOverdue
                    ? 'text-[var(--fc-study-error)]'
                    : t.workflowStatus === 'in_progress'
                      ? 'text-[var(--fc-study-primary)]'
                      : 'text-[var(--fc-study-pending)]';

              return (
                <div
                  key={`${t.kind}-${t.id}`}
                  className={`flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm ${
                    isFiltered ? 'bg-[var(--fc-study-selected)]/40 px-2 rounded-lg' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--fc-ui-text)] truncate">
                        {t.title}
                      </span>
                      <span className={`text-xs font-semibold ${statusColor}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--fc-ui-muted)] tabular-nums">
                      {t.kindLabel} · {t.itemCount} câu
                      {t.createdAt ? ` · Giao ${formatShortDate(t.createdAt)}` : ''}
                      {t.dueAt ? ` · Hạn ${formatShortDate(t.dueAt)}` : ''}
                      {t.completedAt ? ` · Nộp ${formatShortDate(t.completedAt)}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => onFilterTask(t.id)}
                      className="inline-flex min-h-[36px] items-center gap-1 px-2 text-[var(--fc-study-primary)] hover:underline"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isFiltered ? 'Bỏ lọc' : 'Xem câu'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopyReminder(t)}
                      className="inline-flex min-h-[36px] items-center gap-1 px-2 text-[var(--fc-ui-text)] hover:underline"
                    >
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Nhắc Zalo</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Thu hồi phiếu ${t.title}`}
                      onClick={() => onRevokeTask(t)}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[var(--fc-ui-muted)] hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)]"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
