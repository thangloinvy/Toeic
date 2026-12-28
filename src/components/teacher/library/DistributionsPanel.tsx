import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  ExternalLink,
  Search,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import {
  CONTENT_SOURCE_KIND_META,
  DISTRIBUTION_STATUS_META,
  type ContentDistributionRecord,
  type ContentSourceKind,
  type DistributionStatus,
} from '../../../types/library';
import type { WorkspaceSnapshot } from '../../../types';
import { normalizeVietnameseText } from '../../../services/audioUrlService';
import {
  buildUnifiedLibraryItems,
  formatDistributionAudience,
  type UnifiedLibraryItem,
} from '../../../utils/contentLibrary';
import {
  computeWaveTrackingCounts,
  formatVietnameseDateTimeShort,
} from '../../../utils/worksheetDeliveryModel';
import { LibraryTagChips } from './LibraryTagChips';

interface DistributionsPanelProps {
  workspace: WorkspaceSnapshot;
  selectedClassId: string;
  initialQuery?: string;
  onManageSource: (item: UnifiedLibraryItem) => void;
  onUpdateDistribution: (dist: ContentDistributionRecord) => Promise<void>;
  onDeleteDistribution: (dist: ContentDistributionRecord) => Promise<void>;
  onOpenSource?: (item: UnifiedLibraryItem) => void;
}

type ExtendedStatusFilter = 'all' | DistributionStatus | 'scheduled' | 'overdue' | 'needs_grading';

export const DistributionsPanel: React.FC<DistributionsPanelProps> = ({
  workspace,
  selectedClassId,
  initialQuery = '',
  onManageSource,
  onUpdateDistribution,
  onDeleteDistribution,
  onOpenSource,
}) => {
  const [updating, setUpdating] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState('');
  const revealAnswers = async (dist: ContentDistributionRecord) => {
    if (!dist.exam_rules || !window.confirm('Cho học sinh trong đợt này xem đáp án sau khi nộp bài?')) return;
    setUpdating(dist.id);
    setUpdateError('');
    try {
      await onUpdateDistribution({ ...dist, exam_rules: { ...dist.exam_rules, answerRevealPolicy: 'after_submit' } });
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Chưa thể mở đáp án.');
    } finally {
      setUpdating(null);
    }
  };
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<ExtendedStatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<'all' | ContentSourceKind>('all');

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
  }, [initialQuery]);

  const classes = workspace.classes ?? [];
  const students = workspace.students ?? [];
  const distributions = workspace.contentDistributions ?? [];

  const itemByKey = useMemo(() => {
    const map = new Map<string, UnifiedLibraryItem>();
    for (const item of buildUnifiedLibraryItems(workspace)) {
      map.set(item.key, item);
    }
    return map;
  }, [workspace]);

  const enriched = useMemo(
    () =>
      distributions.map((dist) => ({
        dist,
        source: itemByKey.get(`${dist.source_kind}:${dist.source_id}`),
        tracking: computeWaveTrackingCounts(workspace, dist),
      })),
    [distributions, itemByKey, workspace]
  );

  const filtered = useMemo(() => {
    const normQuery = normalizeVietnameseText(query);
    return enriched.filter(({ dist, source, tracking }) => {
      if (statusFilter === 'scheduled' && tracking.scheduled === 0) return false;
      else if (statusFilter === 'overdue' && tracking.overdue === 0) return false;
      else if (statusFilter === 'needs_grading' && tracking.needs_grading === 0) return false;
      else if (
        (statusFilter === 'published' || statusFilter === 'draft' || statusFilter === 'archived') &&
        dist.status !== statusFilter
      ) {
        return false;
      }

      if (kindFilter !== 'all' && dist.source_kind !== kindFilter) return false;
      if (selectedClassId !== 'all') {
        const matchesClass = (dist.target_class_ids ?? []).includes(selectedClassId);
        const classMembers = new Set(
          (workspace.classMembers ?? [])
            .filter((m) => m.class_id === selectedClassId)
            .map((m) => m.student_id)
        );
        const matchesStudent = (dist.assigned_student_ids ?? []).some((sid) =>
          classMembers.has(sid)
        );
        if (!matchesClass && !matchesStudent) return false;
      }
      if (!normQuery) return true;
      const hay = normalizeVietnameseText(
        [
          dist.label,
          dist.notes ?? '',
          formatDistributionAudience(dist, classes, students),
          source?.title ?? '',
          source?.code ?? '',
          source?.folderPath ?? '',
          ...(source?.parsedTags.map((t) => t.value) ?? []),
        ].join(' ')
      );
      return hay.includes(normQuery);
    });
  }, [
    classes,
    enriched,
    kindFilter,
    query,
    selectedClassId,
    statusFilter,
    students,
    workspace.classMembers,
  ]);

  const scheduledCount = enriched.filter((e) => e.tracking.scheduled > 0).length;
  const overdueCount = enriched.filter((e) => e.tracking.overdue > 0).length;
  const needsGradingCount = enriched.filter((e) => e.tracking.needs_grading > 0).length;

  return (
    <section
      aria-label="Lượt giao bài"
      className="space-y-4 rounded-2xl border border-[var(--fc-ui-divider)] bg-[var(--fc-ui-surface)] p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--fc-ui-text)]">
            <Send className="w-5 h-5 text-[var(--fc-study-primary)]" aria-hidden="true" />
            <span>Lượt giao bài</span>
          </h2>
          <p className="mt-0.5 text-sm text-[var(--fc-ui-muted)]">
            Theo dõi tách bạch: đã hẹn giờ, đã giao, đã mở, đã nộp, cần chấm và quá hạn.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold tabular-nums">
          <span className="rounded-full bg-[var(--fc-study-selected)] px-3 py-1 text-[var(--fc-study-primary)]">
            {distributions.filter((d) => d.status === 'published').length} đang mở
          </span>
          {scheduledCount > 0 && (
            <span className="rounded-full bg-[var(--fc-study-selected)] px-2.5 py-1 text-[var(--fc-study-primary)]">
              {scheduledCount} hẹn giờ
            </span>
          )}
          {needsGradingCount > 0 && (
            <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2.5 py-1 text-[var(--fc-study-pending)]">
              {needsGradingCount} cần chấm
            </span>
          )}
          {overdueCount > 0 && (
            <span className="rounded-full bg-[var(--fc-study-error-bg)] px-2.5 py-1 text-[var(--fc-study-error)]">
              {overdueCount} quá hạn
            </span>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        {updateError && <p role="alert">{updateError}</p>}
        <label className="relative min-w-[200px] flex-1">
          <Search
            className="w-4 h-4 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm đợt giao, bài gốc, lớp, học viên, tag..."
            className="min-h-[44px] w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-9 pr-3 text-sm text-[var(--fc-ui-text)]"
          />
        </label>

        <select
          aria-label="Lọc trạng thái lượt giao"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ExtendedStatusFilter)}
          className="min-h-[44px] rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)]"
        >
          <option value="all">Mọi trạng thái</option>
          <option value="published">Đang giao</option>
          <option value="scheduled">Đã hẹn giờ</option>
          <option value="needs_grading">Cần chấm</option>
          <option value="overdue">Quá hạn</option>
          <option value="draft">Bản nháp</option>
          <option value="archived">Lưu trữ</option>
        </select>

        <select
          aria-label="Lọc loại học liệu"
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as 'all' | ContentSourceKind)}
          className="min-h-[44px] rounded-xl border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)]"
        >
          <option value="all">Mọi loại bài</option>
          <option value="assignment">Đề thi / CBT</option>
          <option value="worksheet">Phiếu bài tập</option>
          <option value="reading_book">Đọc mở rộng</option>
        </select>
      </div>

      {/* Waves list */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--fc-ui-divider)] bg-[var(--fc-ui-workspace)]/50 px-4 py-8 text-center space-y-1">
          <p className="text-sm font-semibold text-[var(--fc-ui-text)]">
            {distributions.length === 0
              ? 'Chưa có lượt giao bài nào được tách riêng.'
              : 'Không có lượt giao nào khớp bộ lọc.'}
          </p>
          <p className="text-xs text-[var(--fc-ui-muted)]">
            Mở tab <strong>Kho đề</strong> hoặc <strong>Phiếu bài tập</strong>, bấm nút <strong>Giao bài</strong> trên bất kỳ bài gốc nào để tạo lượt giao mới.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map(({ dist, source, tracking }) => {
            const stMeta = DISTRIBUTION_STATUS_META[dist.status];
            const isWaveScheduled = dist.status === 'published' && Boolean(tracking.scheduledOpenAt);
            const isWaveOverdue = dist.status === 'published' && !isWaveScheduled && tracking.overdue > 0;
            const badgeLabel = isWaveScheduled
              ? 'Đã hẹn giờ'
              : isWaveOverdue && tracking.submitted + tracking.needs_grading < tracking.total
                ? 'Có quá hạn'
                : stMeta.label;
            const toneClass = isWaveScheduled
              ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)]'
              : isWaveOverdue && tracking.submitted + tracking.needs_grading < tracking.total
                ? 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                : stMeta.tone === 'success'
                  ? 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)]'
                  : stMeta.tone === 'pending'
                    ? 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)]'
                    : 'bg-[var(--fc-ui-workspace)] text-[var(--fc-ui-muted)]';

            return (
              <article
                key={dist.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--fc-ui-divider)] bg-white p-3.5"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[11px] font-bold text-[var(--fc-study-primary)]">
                        {CONTENT_SOURCE_KIND_META[dist.source_kind].shortLabel}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${toneClass}`}>
                        {badgeLabel}
                      </span>
                    </div>
                    {dist.due_at ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fc-ui-text)] tabular-nums">
                        <Calendar className="w-3 h-3 text-[var(--fc-study-primary)]" aria-hidden="true" />
                        Hạn {formatVietnameseDateTimeShort(dist.due_at)}
                      </span>
                    ) : null}
                  </div>

                  <h3 className="text-sm font-bold text-[var(--fc-ui-text)]">{dist.label}</h3>
                  <p className="text-xs font-medium text-[var(--fc-ui-muted)]">
                    Bài gốc:{' '}
                    <strong className="text-[var(--fc-ui-text)]">
                      {source?.title ?? 'Không còn tồn tại'}
                    </strong>
                    {source?.folderPath ? ` · ${source.folderPath}` : ''}
                  </p>
                  <p className="inline-flex items-center gap-1.5 text-xs text-[var(--fc-ui-muted)]">
                    <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{formatDistributionAudience(dist, classes, students)}</span>
                  </p>

                  {isWaveScheduled && tracking.scheduledOpenAt ? (
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fc-study-primary)] tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Mở bài lúc {formatVietnameseDateTimeShort(tracking.scheduledOpenAt)}</span>
                    </p>
                  ) : null}

                  {/* 6-status breakdown chips */}
                  {tracking.total > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-bold tabular-nums">
                      <span className="rounded-full bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-[var(--fc-ui-text)]">
                        Đã giao {tracking.total}
                      </span>
                      {tracking.scheduled > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[var(--fc-study-primary)]">
                          Hẹn giờ {tracking.scheduled}
                        </span>
                      )}
                      {tracking.assigned_unstarted > 0 && (
                        <span className="rounded-full bg-[var(--fc-ui-workspace)] px-2 py-0.5 text-[var(--fc-ui-muted)]">
                          Chưa làm {tracking.assigned_unstarted}
                        </span>
                      )}
                      {tracking.opened > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-selected)] px-2 py-0.5 text-[var(--fc-study-primary)]">
                          Đã mở {tracking.opened}
                        </span>
                      )}
                      {tracking.submitted > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-success-bg)] px-2 py-0.5 text-[var(--fc-study-success-ink)]">
                          Đã nộp {tracking.submitted}
                        </span>
                      )}
                      {tracking.needs_grading > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-pending-bg)] px-2 py-0.5 text-[var(--fc-study-pending)]">
                          Cần chấm {tracking.needs_grading}
                        </span>
                      )}
                      {tracking.overdue > 0 && (
                        <span className="rounded-full bg-[var(--fc-study-error-bg)] px-2 py-0.5 text-[var(--fc-study-error)]">
                          Quá hạn {tracking.overdue}
                        </span>
                      )}
                    </div>
                  )}

                  {source && source.tags.length > 0 ? (
                    <LibraryTagChips tags={source.tags} maxVisible={4} />
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[var(--fc-ui-divider)]">
                  {source && dist.status === 'published' && dist.exam_rules?.answerRevealPolicy === 'manual' && (
                    <button type="button" disabled={updating !== null} onClick={() => void revealAnswers(dist)}
                      className="fc-button min-h-11 px-3 text-xs">
                      {updating === dist.id ? 'Đang lưu…' : 'Cho xem đáp án'}
                    </button>
                  )}
                  {source && onOpenSource ? (
                    <button
                      type="button"
                      onClick={() => onOpenSource(source)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--fc-ui-divider)] bg-white px-3 text-xs font-semibold text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Mở bài gốc</span>
                    </button>
                  ) : null}
                  {source ? (
                    <button
                      type="button"
                      onClick={() => onManageSource(source)}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[var(--fc-study-selected-border)] bg-[var(--fc-study-selected)] px-3 text-xs font-bold text-[var(--fc-study-primary)]"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Quản lý đợt</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    aria-label={`Xóa lượt giao ${dist.label}`}
                    onClick={() => void onDeleteDistribution(dist)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-muted)] hover:border-[var(--fc-study-error)]/40 hover:bg-[var(--fc-study-error-bg)] hover:text-[var(--fc-study-error)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
