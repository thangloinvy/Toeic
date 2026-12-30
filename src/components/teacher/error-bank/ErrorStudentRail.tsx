import React from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { ErrorBankRecord, ErrorStatus, StudentRecord } from '../../../types';
import { type ErrorInterventionFilterBucket } from '../../../utils/errorInterventionStore';
import { type ErrorBankMode } from './errorBankTabTypes';
import type { StudentRosterRow } from '../../../utils/errorBankInsights';

interface ErrorStudentRailProps {
  railOpen: boolean;
  setRailOpen: React.Dispatch<React.SetStateAction<boolean>>;
  studentRailQuery: string;
  setStudentRailQuery: React.Dispatch<React.SetStateAction<string>>;
  studentRoster: StudentRosterRow[];
  activeStudent: StudentRecord;
  setSelectedStudentId: React.Dispatch<React.SetStateAction<string>>;
  initialStudentId: string | null;
  onClearFocusFilter: (() => void) | undefined;
  setActiveRedoTaskFilterId: React.Dispatch<React.SetStateAction<string | null>>;
  setViewMode: React.Dispatch<React.SetStateAction<ErrorBankMode>>;
  setTopTab: React.Dispatch<React.SetStateAction<"individual" | "class_hotspots" | "delivered">>;
  hasQuestionFilters: boolean;
  clearQuestionFilters: () => void;
  activeStudentErrors: ErrorBankRecord[];
  studentTeachingStats: { untaught: number; taught: number; total: number; };
  taughtFilter: "all" | "untaught" | "taught";
  setTaughtFilter: React.Dispatch<React.SetStateAction<"all" | "untaught" | "taught">>;
  setIndividualSubView: React.Dispatch<React.SetStateAction<"questions" | "skills" | "history">>;
  studentRedoStats: { total: number; unassigned: number; pending: number; completed: number; };
  redoFilter: "all" | ErrorInterventionFilterBucket;
  setRedoFilter: React.Dispatch<React.SetStateAction<"all" | ErrorInterventionFilterBucket>>;
  studentStatusStats: { newest: number; reviewing: number; resolved: number; mastered: number; relapsed: number; active: number; };
  statusFilter: ErrorStatus | "all" | "untagged";
  setStatusFilter: React.Dispatch<React.SetStateAction<ErrorStatus | "all" | "untagged">>;
  blankOnly: boolean;
  setBlankOnly: React.Dispatch<React.SetStateAction<boolean>>;
}

export function ErrorStudentRail({ railOpen, setRailOpen, studentRailQuery, setStudentRailQuery, studentRoster, activeStudent,
  setSelectedStudentId, initialStudentId, onClearFocusFilter, setActiveRedoTaskFilterId, setViewMode,
  setTopTab, hasQuestionFilters, clearQuestionFilters, activeStudentErrors, studentTeachingStats,
  taughtFilter, setTaughtFilter, setIndividualSubView, studentRedoStats, redoFilter, setRedoFilter,
  studentStatusStats, statusFilter, setStatusFilter, blankOnly, setBlankOnly }: ErrorStudentRailProps) {
  return (
    <>
      <aside
        aria-label="Chọn học sinh và lọc nhanh"
        className="w-full lg:w-64 xl:w-72 shrink-0 lg:sticky lg:top-16 lg:border-r lg:border-[var(--fc-ui-divider)] lg:pr-5"
      >
        <button
          type="button"
          className="flex w-full min-h-11 items-center justify-between gap-2 rounded-xl border border-fc-divider bg-[var(--fc-study-surface)] px-3 text-sm font-semibold lg:hidden"
          aria-expanded={railOpen}
          aria-controls="error-bank-roster"
          onClick={() => setRailOpen((open) => !open)}
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Học sinh và lọc nhanh
          </span>
          <span className="shrink-0 text-fc-primary">{railOpen ? 'Thu gọn' : 'Mở'}</span>
        </button>
        <div id="error-bank-roster" className={`space-y-5 pt-3 lg:block lg:pt-0 ${railOpen ? '' : 'hidden'}`}>
          <div className="space-y-2">
            <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
              Học sinh
            </h2>
            <label className="relative block">
              <Search className="w-3.5 h-3.5 text-[var(--fc-ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={studentRailQuery}
                onChange={(e) => setStudentRailQuery(e.target.value)}
                placeholder="Tìm học sinh"
                aria-label="Tìm học sinh trong danh sách"
                className="min-h-11 w-full rounded-xl border border-[var(--fc-ui-divider)] bg-white pl-8 pr-3 text-sm text-[var(--fc-ui-text)]"
              />
            </label>

            <ul className="max-h-56 lg:max-h-72 overflow-y-auto space-y-0.5 pr-1">
              {studentRoster
                .filter((row) =>
                  !studentRailQuery.trim()
                    ? true
                    : row.student.name
                        .toLowerCase()
                        .includes(studentRailQuery.trim().toLowerCase())
                )
                .map((row) => {
                  const active = row.student.id === activeStudent.id;
                  return (
                    <li key={row.student.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudentId(row.student.id);
                          setRailOpen(false);
                          if (row.student.id !== initialStudentId) onClearFocusFilter?.();
                          setActiveRedoTaskFilterId(null);
                          setViewMode('individual');
                          setTopTab('individual');
                        }}
                        aria-current={active ? 'true' : undefined}
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-sm transition-colors ${
                          active
                            ? 'bg-[var(--fc-study-selected)] font-bold text-[var(--fc-study-primary)]'
                            : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              active ? 'bg-[var(--fc-study-primary)]' : 'bg-transparent'
                            }`}
                          />
                          <span className="truncate">{row.student.name}</span>
                        </span>
                        <span
                          className={`text-xs tabular-nums shrink-0 ${
                            active
                              ? 'font-bold text-[var(--fc-study-primary)]'
                              : row.active > 0
                                ? 'font-semibold text-[var(--fc-ui-text)]'
                                : 'text-[var(--fc-ui-muted)]'
                          }`}
                        >
                          {row.active}
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>

          {/* Quick Filters */}
          <div className="space-y-1.5 border-t border-[var(--fc-ui-divider)] pt-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--fc-ui-muted)]">
                Lọc nhanh
              </h2>
              {hasQuestionFilters && (
                <button
                  type="button"
                  onClick={clearQuestionFilters}
                  className="min-h-11 text-[13px] font-semibold text-[var(--fc-study-primary)] hover:underline"
                >
                  Đặt lại
                </button>
              )}
            </div>

            {(() => {
              const blankCount = activeStudentErrors.filter(
                (e) =>
                  e.status !== 'mastered' &&
                  !(e.last_selected_option ?? e.selected_option ?? '').toString().trim()
              ).length;
              const quickItems = [
                {
                  id: 'untaught',
                  label: 'Chưa giảng',
                  count: studentTeachingStats.untaught,
                  active: taughtFilter === 'untaught',
                  onClick: () => {
                    setTaughtFilter((v) => (v === 'untaught' ? 'all' : 'untaught'));
                    setIndividualSubView('questions');
                  },
                },
                {
                  id: 'unassigned',
                  label: 'Chưa giao',
                  count: studentRedoStats.unassigned,
                  active: redoFilter === 'unassigned',
                  onClick: () => {
                    setRedoFilter((v) => (v === 'unassigned' ? 'all' : 'unassigned'));
                    setIndividualSubView('questions');
                  },
                },
                {
                  id: 'pending',
                  label: 'Đang chờ',
                  count: studentRedoStats.pending,
                  active: redoFilter === 'pending',
                  onClick: () => {
                    setRedoFilter((v) => (v === 'pending' ? 'all' : 'pending'));
                    setIndividualSubView('questions');
                  },
                },
                {
                  id: 'relapsed',
                  label: 'Tái phát',
                  count: studentStatusStats.relapsed,
                  active: statusFilter === 'relapsed',
                  onClick: () => {
                    setStatusFilter((v) => (v === 'relapsed' ? 'all' : 'relapsed'));
                    setIndividualSubView('questions');
                  },
                },
                {
                  id: 'blank',
                  label: 'Bỏ trống',
                  count: blankCount,
                  active: blankOnly,
                  onClick: () => {
                    setBlankOnly((v) => !v);
                    setIndividualSubView('questions');
                  },
                },
              ];
              return (
                <ul className="space-y-0.5">
                  {quickItems.map((qi) => (
                    <li key={qi.id}>
                      <button
                        type="button"
                        aria-pressed={qi.active}
                        onClick={() => { qi.onClick(); setRailOpen(false); }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-2.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fc-focus)] focus-visible:ring-offset-1 ${
                          qi.active
                            ? 'bg-[var(--fc-study-selected)] font-bold text-[var(--fc-study-primary)]'
                            : 'text-[var(--fc-ui-text)] hover:bg-[var(--fc-ui-workspace)]'
                        }`}
                      >
                        <span>{qi.label}</span>
                        <span
                          className={`text-xs tabular-nums ${
                            qi.active ? 'font-bold' : 'text-[var(--fc-ui-muted)]'
                          }`}
                        >
                          {qi.count}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>
        </div>
      </aside>
    </>
  );
}
