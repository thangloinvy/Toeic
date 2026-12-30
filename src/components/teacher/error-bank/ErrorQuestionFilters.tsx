import React from 'react';
import { CheckCheck, CheckCircle2, ChevronDown, ChevronUp, ClipboardPaste, FilterX, RefreshCw, Search, SlidersHorizontal, Wand2, X } from 'lucide-react';
import { ALL_ERROR_TAG_IDS, ERROR_TAXONOMY, getTagLabel } from '../../../constants/errorTaxonomy';
import { dataService } from '../../../services/dataService';
import { ErrorBankRecord, ErrorStatus, ErrorTag, ToeicPart } from '../../../types';
import { type ErrorInterventionFilterBucket, type ErrorInterventionStatusResult } from '../../../utils/errorInterventionStore';
import { setErrorMasteryThreshold, type ErrorMasteryThreshold } from '../../../utils/errorMasteryConfig';
import type { ErrorRedoWorkflowStatus } from '../../../types/errorRedo';
import type { ListeningRedoWorkflowStatus } from '../../../types/listeningRedo';

interface ErrorQuestionFiltersProps {
  individualSubView: "questions" | "skills" | "history";
  taughtFilter: "all" | "untaught" | "taught";
  verifyFilter: "all" | "pending_review" | "low_confidence" | "verified";
  statusFilter: ErrorStatus | "all" | "untagged";
  tagFilter: ErrorTag | "all";
  filtered: ErrorBankRecord[];
  interventionByErrorId: Map<string, ErrorInterventionStatusResult>;
  matchingRedoStats: { total: number; unassigned: number; pending: number; completed: number; };
  redoFilter: "all" | ErrorInterventionFilterBucket;
  setRedoFilter: React.Dispatch<React.SetStateAction<"all" | ErrorInterventionFilterBucket>>;
  setTagFilter: React.Dispatch<React.SetStateAction<ErrorTag | "all">>;
  blankOnly: boolean;
  setBlankOnly: React.Dispatch<React.SetStateAction<boolean>>;
  activeRedoTaskFilter: { id: string; kind: "targeted_redo"; kindLabel: string; title: string; workflowStatus: ErrorRedoWorkflowStatus; createdAt: string; dueAt: string | null; completedAt: string | null; itemCount: number; scoreText: string | null; isOverdue: boolean; errorBankIds: Set<string>; questionIds: Set<string>; } | { id: string; kind: "listening_redo"; kindLabel: string; title: string; workflowStatus: ListeningRedoWorkflowStatus; createdAt: string; dueAt: string | null; completedAt: string | null; itemCount: number; scoreText: string | null; isOverdue: boolean; errorBankIds: Set<string>; questionIds: Set<string>; } | null;
  setActiveRedoTaskFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
  setAdvancedFiltersOpen: React.Dispatch<React.SetStateAction<boolean>>;
  advancedFiltersOpen: boolean;
  highConfidenceUnverifiedIds: string[];
  partFilter: "all" | ToeicPart;
  setPartFilter: React.Dispatch<React.SetStateAction<"all" | ToeicPart>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  selectedIdList: string[];
  hasQuestionFilters: boolean;
  clearQuestionFilters: () => void;
  studentTeachingStats: { untaught: number; taught: number; total: number; };
  setTaughtFilter: React.Dispatch<React.SetStateAction<"all" | "untaught" | "taught">>;
  activeStudentErrors: ErrorBankRecord[];
  pendingReviewCount: number;
  lowConfidenceCount: number;
  setVerifyFilter: React.Dispatch<React.SetStateAction<"all" | "pending_review" | "low_confidence" | "verified">>;
  setStatusFilter: React.Dispatch<React.SetStateAction<ErrorStatus | "all" | "untagged">>;
  studentStatusStats: { newest: number; reviewing: number; resolved: number; mastered: number; relapsed: number; active: number; };
  untaggedCount: number;
  masteryThreshold: ErrorMasteryThreshold;
  setMasteryThresholdState: React.Dispatch<React.SetStateAction<ErrorMasteryThreshold>>;
  onNotify: ((msg: string, type?: "success" | "info" | "error" | undefined) => void) | undefined;
  bulkBusy: boolean;
  handleBulkVerifyHighConfidence: () => Promise<void>;
  handleReanalyzeListeningScript: () => Promise<void>;
  setBulkScriptModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  handleBackfillAutoTags: () => Promise<void>;
}

export function ErrorQuestionFilters({ individualSubView, taughtFilter, verifyFilter, statusFilter, tagFilter, filtered,
  interventionByErrorId, matchingRedoStats, redoFilter, setRedoFilter, setTagFilter, blankOnly,
  setBlankOnly, activeRedoTaskFilter, setActiveRedoTaskFilterId, search, setSearch,
  setAdvancedFiltersOpen, advancedFiltersOpen, highConfidenceUnverifiedIds, partFilter,
  setPartFilter, setSelectedIds, selectedIdList, hasQuestionFilters, clearQuestionFilters,
  studentTeachingStats, setTaughtFilter, activeStudentErrors, pendingReviewCount, lowConfidenceCount,
  setVerifyFilter, setStatusFilter, studentStatusStats, untaggedCount, masteryThreshold,
  setMasteryThresholdState, onNotify, bulkBusy, handleBulkVerifyHighConfidence,
  handleReanalyzeListeningScript, setBulkScriptModalOpen, handleBackfillAutoTags }: ErrorQuestionFiltersProps) {
  return (
    <>
      {individualSubView === 'questions' ? (() => {
        const advancedFilterCount =
          (taughtFilter !== 'all' ? 1 : 0) +
          (verifyFilter !== 'all' ? 1 : 0) +
          (statusFilter !== 'all' ? 1 : 0) +
          (tagFilter !== 'all' ? 1 : 0);
        const unassignedVisibleCount = filtered.filter(
          (e) =>
            (interventionByErrorId.get(e.id)?.filterBucket ?? 'unassigned') ===
            'unassigned'
        ).length;
        return (
      <div className="bg-[var(--fc-ui-surface)] border border-[var(--fc-ui-divider)] rounded-2xl p-3.5 sm:p-4 space-y-3">
        {/* Row 1: Primary Redo Status Pills + Compact Search + Advanced Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `Tất cả (${matchingRedoStats.total})`],
                ['unassigned', `Chưa giao (${matchingRedoStats.unassigned})`],
                ['pending', `Đang chờ HS làm (${matchingRedoStats.pending})`],
                ['completed', `Đã xong (${matchingRedoStats.completed})`],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={redoFilter === k}
                onClick={() => setRedoFilter(k)}
                className={`min-h-[44px] px-3 rounded-full text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                  redoFilter === k
                    ? k === 'unassigned'
                      ? 'bg-[var(--fc-study-error)] text-white border-fc-error'
                      : k === 'pending'
                        ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                        : k === 'completed'
                          ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                          : 'bg-fc-rail text-white border-fc-rail'
                    : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                }`}
              >
                {lbl}
              </button>
            ))}
            {tagFilter !== 'all' && (
              <button type="button" onClick={() => setTagFilter('all')}
                aria-label={`Bỏ lọc kỹ năng ${getTagLabel(tagFilter)}`}
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-fc-selected px-3 text-[13px] font-semibold text-fc-primary">
                {getTagLabel(tagFilter)} <X className="size-4" aria-hidden="true" />
              </button>
            )}
            {blankOnly && (
              <button type="button" onClick={() => setBlankOnly(false)} aria-label="Bỏ lọc câu bỏ trống"
                className="inline-flex min-h-11 items-center gap-1 rounded-full bg-fc-selected px-3 text-[13px] font-semibold text-fc-primary">
                Câu bỏ trống <X className="size-4" aria-hidden="true" />
              </button>
            )}
            {activeRedoTaskFilter ? (
              <button
                type="button"
                onClick={() => setActiveRedoTaskFilterId(null)}
                className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-full bg-fc-selected text-[var(--fc-ui-text)] text-[11px] font-bold hover:bg-fc-selected-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
              >
                <span>Phiếu: {activeRedoTaskFilter.title}</span>
                <X className="w-3 h-3" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-none justify-end">
            <div className="relative flex-1 sm:w-52 sm:flex-none">
              <Search className="w-3.5 h-3.5 text-fc-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Tìm trong câu yếu"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm đề, câu hỏi..."
                className="min-h-[44px] w-full pl-8 pr-3 text-sm bg-white border border-[var(--fc-ui-divider)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--fc-ui-primary)]"
              />
            </div>
            <button
              type="button"
              onClick={() => setAdvancedFiltersOpen((v) => !v)}
              aria-expanded={advancedFiltersOpen}
              className={`inline-flex min-h-[44px] items-center gap-1.5 px-3 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                advancedFiltersOpen || advancedFilterCount > 0
                  ? 'bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border-[var(--fc-study-primary)]/45'
                  : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Bộ lọc &amp; Công cụ</span>
              {advancedFilterCount > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-primary)] text-white text-[10px] leading-none tabular-nums">
                  {advancedFilterCount}
                </span>
              ) : highConfidenceUnverifiedIds.length > 0 ? (
                <span className="px-1.5 py-0.5 rounded-full bg-[var(--fc-study-success)] text-white text-[10px] leading-none tabular-nums">
                  {highConfidenceUnverifiedIds.length}
                </span>
              ) : null}
              {advancedFiltersOpen ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Row 2: Part Chips + Quick Selection Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fc-divider">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-fc-muted mr-0.5">Part:</span>
            <button
              type="button"
              aria-pressed={partFilter === 'all'}
              onClick={() => setPartFilter('all')}
              className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                partFilter === 'all'
                  ? 'bg-fc-rail text-white border-fc-rail'
                  : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:border-fc-control'
              }`}
            >
              All
            </button>
            {([1, 2, 3, 4, 5, 6, 7] as ToeicPart[]).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={partFilter === p}
                onClick={() => setPartFilter(p)}
                className={`min-h-[44px] min-w-[44px] px-2 rounded-lg text-xs font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2 ${
                  partFilter === p
                    ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                    : 'bg-white text-fc-muted border-[var(--fc-ui-divider)] hover:border-[var(--fc-ui-primary)]/50'
                }`}
              >
                P{p}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filtered.length > 0 ? (
              <>
                <button
                  type="button"
                  disabled={unassignedVisibleCount === 0}
                  onClick={() => {
                    const next: Record<string, boolean> = {};
                    filtered.forEach((e) => {
                      if (
                        (interventionByErrorId.get(e.id)?.filterBucket ?? 'unassigned') ===
                        'unassigned'
                      ) {
                        next[e.id] = true;
                      }
                    });
                    setSelectedIds(next);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-selected hover:bg-fc-workspace border border-fc-divider text-fc-primary disabled:opacity-45 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Chọn câu chưa giao ({unassignedVisibleCount})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, boolean> = {};
                    filtered.forEach((e) => {
                      next[e.id] = true;
                    });
                    setSelectedIds(next);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-selected hover:bg-fc-selected-border border border-fc-selected-border text-fc-pressed text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                >
                  <span>Chọn tất cả ({filtered.length})</span>
                </button>
                {selectedIdList.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setSelectedIds({})}
                    className="inline-flex min-h-[44px] items-center gap-1 px-2.5 rounded-lg bg-fc-workspace hover:bg-fc-divider text-fc-text text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
                  >
                    Bỏ chọn ({selectedIdList.length})
                  </button>
                ) : null}
              </>
            ) : null}
            {hasQuestionFilters ? (
              <button
                type="button"
                onClick={clearQuestionFilters}
                className="inline-flex min-h-[44px] items-center gap-1 px-2 text-xs font-medium text-fc-muted hover:text-[var(--fc-ui-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-2"
              >
                <FilterX className="w-3.5 h-3.5" />
                <span>Xóa lọc</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Collapsible Advanced Filters & Bulk Maintenance Drawer */}
        {advancedFiltersOpen ? (
          <div className="pt-3 border-t border-[var(--fc-ui-divider)] space-y-3 bg-[var(--fc-study-workspace)]/60 -mx-3.5 sm:-mx-4 px-3.5 sm:px-4 -mb-3.5 sm:-mb-4 pb-3.5 sm:pb-4 rounded-b-2xl">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted mr-1">
                Tiến độ giảng:
              </span>
              {(
                [
                  ['all', `Tất cả (${studentTeachingStats.total})`],
                  ['untaught', `Chưa giảng (${studentTeachingStats.untaught})`],
                  ['taught', `Đã giảng (${studentTeachingStats.taught})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTaughtFilter(k)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                    taughtFilter === k
                      ? k === 'untaught'
                        ? 'bg-[var(--fc-study-pending)] text-white border-fc-pending'
                        : k === 'taught'
                          ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                          : 'bg-fc-rail text-white border-fc-rail'
                      : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-[var(--fc-study-workspace)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}

              <span className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted ml-2 mr-1">
                Kiểm duyệt nhãn:
              </span>
              {(
                [
                  ['all', `Tất cả (${activeStudentErrors.length})`],
                  ['pending_review', `Chờ duyệt (${pendingReviewCount})`],
                  ['low_confidence', `Tin cậy thấp (${lowConfidenceCount})`],
                  ['verified', `Đã chốt (${activeStudentErrors.length - pendingReviewCount})`],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setVerifyFilter(k)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold border transition-colors ${
                    verifyFilter === k
                      ? k === 'low_confidence'
                        ? 'bg-[var(--fc-study-pending)] text-white border-fc-pending'
                        : k === 'pending_review'
                          ? 'bg-[var(--fc-ui-primary)] text-white border-[var(--fc-ui-primary)]'
                          : 'bg-fc-rail text-white border-fc-rail'
                      : 'bg-white text-fc-text border-[var(--fc-ui-divider)] hover:bg-fc-workspace'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as ErrorStatus | 'untagged' | 'all')
                }
                className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              >
                <option value="all">Câu yếu đang hoạt động ({studentStatusStats.active})</option>
                <option value="untagged">Chưa có nhãn ({untaggedCount})</option>
                <option value="new">Mới sai ({studentStatusStats.newest})</option>
                <option value="reviewing">Đang ôn tập ({studentStatusStats.reviewing})</option>
                <option value="resolved">Đã xử lý câu cũ ({studentStatusStats.resolved})</option>
                <option value="relapsed">Tái phát cần vá ({studentStatusStats.relapsed})</option>
                <option value="mastered">Lưu trữ đã làm chủ ({studentStatusStats.mastered})</option>
              </select>

              <select
                value={masteryThreshold}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  const safe: ErrorMasteryThreshold = val === 1 || val === 3 ? val : 2;
                  setErrorMasteryThreshold(safe);
                  setMasteryThresholdState(safe);
                  void dataService
                    .saveTeacherPedagogySettings(safe)
                    .catch((err) =>
                      console.warn('[TeacherErrorBankTab] Save mastery threshold warning:', err)
                    );
                  onNotify?.(`Đã đặt ngưỡng xoá lỗi: Đúng ${safe} lần liên tiếp (đã đồng bộ Cloud).`);
                }}
                title="Số lần học sinh làm đúng liên tiếp để tự động xoá khỏi Kho Câu yếu"
                className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              >
                <option value={1}>Ngưỡng xoá lỗi: 1 lần đúng</option>
                <option value={2}>Ngưỡng xoá lỗi: 2 lần đúng (Mặc định)</option>
                <option value={3}>Ngưỡng xoá lỗi: 3 lần đúng</option>
              </select>

              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value as ErrorTag | 'all')}
                className="px-3 py-2 text-xs font-medium bg-white border border-[var(--fc-ui-divider)] rounded-lg"
              >
                <option value="all">Tất cả nhãn lỗi</option>
                {ALL_ERROR_TAG_IDS.map((t) => (
                  <option key={t} value={t}>
                    {ERROR_TAXONOMY[t].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {highConfidenceUnverifiedIds.length > 0 ? (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => void handleBulkVerifyHighConfidence()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] disabled:opacity-50"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>
                    Duyệt nhanh tin cậy cao (≥85%) · {highConfidenceUnverifiedIds.length}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleReanalyzeListeningScript()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-fc-pressed bg-fc-selected border border-fc-selected-border hover:bg-fc-selected disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${bulkBusy ? 'animate-spin' : ''}`} />
                <span>Chẩn đoán lại toàn bộ bằng Engine mới</span>
              </button>

              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setBulkScriptModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-fc-pressed bg-fc-selected border border-fc-selected-border hover:bg-fc-selected disabled:opacity-50"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Dán Script hàng loạt theo mã đề</span>
              </button>

              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBackfillAutoTags()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Tự động gắn nhãn câu cũ</span>
              </button>

              {studentStatusStats.mastered > 0 || statusFilter === 'mastered' ? (
                <button
                  type="button"
                  onClick={() =>
                    setStatusFilter((prev) => (prev === 'mastered' ? 'all' : 'mastered'))
                  }
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    statusFilter === 'mastered'
                      ? 'bg-[var(--fc-study-success)] text-white border-[var(--fc-study-success)]'
                      : 'bg-white hover:bg-fc-workspace text-fc-muted border-[var(--fc-ui-divider)]'
                  }`}
                  title="Xem hoặc thoát danh sách câu đã được học sinh làm đúng đủ ngưỡng và tự động xoá lỗi"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {statusFilter === 'mastered'
                      ? `Đang xem Lưu trữ (${studentStatusStats.mastered})`
                      : `Lưu trữ đã xoá lỗi (${studentStatusStats.mastered})`}
                  </span>
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
        );
      })() : null}
    </>
  );
}
