import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Eye,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { visitService, type VisitHeatmapResult } from '../../../services/modules/visitService';
import { StudentActivityDetailCard } from './StudentActivityDetailCard';
import {
  VISIT_DEVICE_LABELS,
  VISIT_DOW_LABELS,
  VISIT_DOW_ORDER,
  VISIT_ENGAGEMENT_META,
  buildHeatmapGrid,
  classifyVisitEngagement,
  formatLastSeen,
  formatPeakWindow,
  labelVisitTab,
  summarizeStudentWorkLabel,
  summarizeVisitOverview,
  type VisitEngagement,
  type VisitSummaryRow,
} from '../../../utils/visitInsights';

const VISIT_DAYS_WINDOW = 14;

const TONE_CLASS: Record<string, string> = {
  rose: 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)] border-[var(--fc-study-error)]/25',
  amber: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/25',
  violet: 'bg-fc-selected text-fc-pressed border-fc-selected-border',
  emerald: 'bg-[var(--fc-study-success-bg)] text-[var(--fc-study-success-ink)] border-[var(--fc-study-success)]/25',
  slate: 'bg-[var(--fc-study-workspace)] text-fc-text border-[var(--fc-ui-divider)]',
};

export function useTeacherVisitSummary(days = VISIT_DAYS_WINDOW) {
  const [rows, setRows] = useState<VisitSummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await visitService.fetchTeacherVisitSummary(days));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu truy cập.');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const byStudent = useMemo(() => new Map(rows.map((r) => [r.student_id, r])), [rows]);
  return { rows, byStudent, loading, error, reload };
}

export const VisitBadge: React.FC<{ kind: VisitEngagement }> = ({ kind }) => {
  const meta = VISIT_ENGAGEMENT_META[kind];
  return (
    <span
      title={meta.hint}
      className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${TONE_CLASS[meta.tone]}`}
    >
      {meta.label}
    </span>
  );
};

/** Chip nhỏ trong danh sách học viên: "Vào: 2 giờ trước · Học 5/14 ngày". */
export const VisitChip: React.FC<{
  row?: VisitSummaryRow;
  onClick?: () => void;
}> = ({ row, onClick }) => {
  if (!row) return null;
  const kind = classifyVisitEngagement(row);
  const meta = VISIT_ENGAGEMENT_META[kind];
  const baseClass = `inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums ${TONE_CLASS[meta.tone]}`;
  const inner = (
    <>
      <Eye className="w-3 h-3" />
      <span>{formatLastSeen(row.last_visit_at)}</span>
      {row.last_visit_at ? (
        <span className="opacity-70">
          · Học {row.study_days}/{VISIT_DAYS_WINDOW} ngày
        </span>
      ) : null}
    </>
  );
  if (onClick) {
    return (
      <button
        type="button"
        data-testid="visit-chip"
        onClick={onClick}
        title={`${meta.label} — Bấm để xem đã làm bài nào & học từ vựng gì`}
        className={`${baseClass} hover:brightness-95 cursor-pointer transition-all`}
      >
        {inner}
      </button>
    );
  }
  return (
    <span
      data-testid="visit-chip"
      title={`${meta.label} — ${meta.hint}`}
      className={baseClass}
    >
      {inner}
    </span>
  );
};

const HEAT_STEPS = [0, 0.18, 0.38, 0.62, 0.85];

function heatStyle(count: number, max: number): React.CSSProperties {
  if (count <= 0 || max <= 0) return {};
  const ratio = count / max;
  const step = ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
  return { backgroundColor: `rgba(79, 70, 229, ${HEAT_STEPS[step]})` };
}

interface VisitActivityPanelProps {
  rows: VisitSummaryRow[];
  loading: boolean;
  error: string;
  onReload: () => void;
  selectedClassId?: string | 'all';
  focusedStudentId?: string | null;
  onFocusedStudentChange?: (studentId: string | null) => void;
  panelRef?: React.RefObject<HTMLElement | null>;
}

export const VisitActivityPanel: React.FC<VisitActivityPanelProps> = ({
  rows,
  loading,
  error,
  onReload,
  selectedClassId = 'all',
  focusedStudentId,
  onFocusedStudentChange,
  panelRef,
}) => {
  const [open, setOpen] = useState(true);
  const [internalFocusId, setInternalFocusId] = useState<string | null>(null);
  const focusId = focusedStudentId !== undefined ? focusedStudentId : internalFocusId;
  const setFocusId = useCallback(
    (next: string | null) => {
      if (focusedStudentId === undefined) {
        setInternalFocusId(next);
      }
      onFocusedStudentChange?.(next);
    },
    [focusedStudentId, onFocusedStudentChange]
  );
  useEffect(() => {
    if (focusedStudentId) {
      setOpen(true);
    }
  }, [focusedStudentId]);
  const [heat, setHeat] = useState<VisitHeatmapResult | null>(null);
  const [heatError, setHeatError] = useState('');

  const scopedRows = useMemo(() => {
    if (selectedClassId === 'all') return rows;
    return rows.filter((r) => (r.class_ids ?? []).includes(selectedClassId));
  }, [rows, selectedClassId]);

  const overview = useMemo(() => summarizeVisitOverview(scopedRows), [scopedRows]);
  const focusRow = focusId ? rows.find((r) => r.student_id === focusId) ?? null : null;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setHeatError('');
    visitService
      .fetchTeacherVisitHeatmap(focusId, 28)
      .then((res) => {
        if (!cancelled) setHeat(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setHeat(null);
          setHeatError(err instanceof Error ? err.message : 'Không tải được bản đồ giờ vào.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, focusId]);

  const grid = useMemo(() => buildHeatmapGrid(heat?.cells ?? []), [heat]);

  const kpis: Array<{ label: string; value: number; tone: string }> = [
    { label: 'Đã vào hôm nay', value: overview.visitedToday, tone: 'text-[var(--fc-study-success-ink)]' },
    { label: 'Vắng ≥ 3 ngày', value: overview.absent, tone: 'text-[var(--fc-study-pending)]' },
    { label: 'Chưa vào lần nào', value: overview.neverVisited, tone: 'text-[var(--fc-study-error)]' },
    { label: 'Vào nhưng ít học', value: overview.visitOnly, tone: 'text-fc-hover' },
  ];

  return (
    <section
      ref={panelRef}
      data-testid="visit-activity-panel"
      aria-label="Hoạt động truy cập và học tập của học viên"
      className="bg-white border border-[var(--fc-ui-divider)]/80 rounded-2xl overflow-hidden"
    >
      <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-fc-divider">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[var(--fc-study-selected)] text-[var(--fc-study-primary)] border border-[var(--fc-study-selected-border)] shrink-0">
            <Activity className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--fc-ui-text)]">
              Hoạt động truy cập ({VISIT_DAYS_WINDOW} ngày)
            </h2>
            <p className="text-xs text-fc-muted">
              Học viên có <b>vào web</b> hay không, và có thật sự <b>học</b> khi vào.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReload}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--fc-ui-divider)] bg-white hover:bg-[var(--fc-study-workspace)] text-xs font-semibold text-fc-text"
          >
            <span>{open ? 'Thu gọn' : 'Mở rộng'}</span>
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="p-4 space-y-4">
          {error ? (
            <div role="alert" className="rounded-xl bg-[var(--fc-study-error-bg)] border border-[var(--fc-study-error)]/25 p-3 text-xs text-[var(--fc-study-error)]">
              {error}{' '}
              <button type="button" onClick={onReload} className="font-bold underline">
                Thử lại
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-xl border border-[var(--fc-ui-divider)] bg-[var(--fc-study-workspace)]/60 p-3">
                <div className={`text-2xl font-extrabold tabular-nums ${k.tone}`}>
                  {k.value}
                  <span className="text-xs font-semibold text-fc-muted">/{overview.total}</span>
                </div>
                <div className="text-xs font-semibold text-fc-muted">{k.label}</div>
              </div>
            ))}
          </div>

          {scopedRows.length === 0 && !loading ? (
            <p className="text-xs text-fc-muted">Chưa có học viên nào trong phạm vi lọc hiện tại.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--fc-ui-divider)]">
              <table className="w-full text-xs border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-[var(--fc-study-workspace)] text-fc-muted text-left">
                    <th className="py-2 px-3 font-semibold">Học viên</th>
                    <th className="py-2 px-3 font-semibold">Vào gần nhất</th>
                    <th className="py-2 px-3 font-semibold text-center">Vào / Học</th>
                    <th className="py-2 px-3 font-semibold">Việc đã làm</th>
                    <th className="py-2 px-3 font-semibold">Đánh giá</th>
                    <th className="py-2 px-3 font-semibold text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-fc-divider">
                  {scopedRows.map((r) => {
                    const kind = classifyVisitEngagement(r);
                    const active = focusId === r.student_id;
                    const workSummary = summarizeStudentWorkLabel(r);
                    return (
                      <tr
                        key={r.student_id}
                        onClick={() => setFocusId(active ? null : r.student_id)}
                        className={`cursor-pointer ${active ? 'bg-[var(--fc-study-selected)]/70' : 'hover:bg-[var(--fc-study-workspace)]/70'}`}
                        title="Bấm để xem học viên đã làm bài tập nào, ôn từ vựng gì và giờ vào"
                      >
                        <td className="py-2 px-3 font-semibold text-[var(--fc-ui-text)]">
                          <div>{r.student_name}</div>
                          {r.top_tab || r.last_device ? (
                            <div className="text-[11px] font-normal text-fc-muted flex items-center gap-1 mt-0.5">
                              {r.top_tab ? <span>{labelVisitTab(r.top_tab)}</span> : null}
                              {r.last_device ? (
                                <span className="inline-flex items-center gap-0.5 text-fc-muted">
                                  · <Smartphone className="w-3 h-3" />
                                  {VISIT_DEVICE_LABELS[r.last_device]}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 px-3 text-fc-text whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-fc-muted" />
                            {formatLastSeen(r.last_visit_at)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-fc-text">{r.visit_days}</span>
                          <span className="text-fc-muted"> / </span>
                          <span className="font-semibold text-[var(--fc-study-success-ink)]">{r.study_days} ngày</span>
                        </td>
                        <td className="py-2 px-3 text-fc-text whitespace-nowrap tabular-nums">
                          {workSummary}
                        </td>
                        <td className="py-2 px-3">
                          <VisitBadge kind={kind} />
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            data-testid={`inspect-student-activity-${r.student_id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setFocusId(active ? null : r.student_id);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                              active
                                ? 'bg-[var(--fc-study-primary)] text-white border-[var(--fc-study-primary)]'
                                : 'bg-white text-[var(--fc-study-primary)] border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)]'
                            }`}
                          >
                            <span>{active ? 'Đang xem' : 'Xem làm gì'}</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {focusRow ? (
            <StudentActivityDetailCard
              studentId={focusRow.student_id}
              studentName={focusRow.student_name}
              onClose={() => setFocusId(null)}
            />
          ) : null}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-fc-text">
                Giờ vào web (28 ngày) — {focusRow ? focusRow.student_name : 'Cả lớp'}
                {focusRow ? (
                  <button
                    type="button"
                    onClick={() => setFocusId(null)}
                    className="ml-2 text-[11px] font-semibold text-[var(--fc-study-primary)] underline"
                  >
                    Xem cả lớp
                  </button>
                ) : null}
              </h3>
              <span className="text-[11px] text-fc-muted">
                Cao điểm: <b>{formatPeakWindow(grid.peak)}</b> · {grid.total} lượt vào
              </span>
            </div>
            {heatError ? <p className="text-xs text-[var(--fc-study-error)]">{heatError}</p> : null}
            <div className="overflow-x-auto">
              <div className="min-w-[560px]" data-testid="visit-heatmap">
                <div className="grid grid-cols-[28px_repeat(24,minmax(0,1fr))] gap-[2px] text-[9px] text-fc-muted mb-0.5">
                  <span />
                  {Array.from({ length: 24 }, (_, h) => (
                    <span key={h} className="text-center">
                      {h % 3 === 0 ? h : ''}
                    </span>
                  ))}
                </div>
                {VISIT_DOW_ORDER.map((dow, rowIdx) => (
                  <div
                    key={dow}
                    className="grid grid-cols-[28px_repeat(24,minmax(0,1fr))] gap-[2px] mb-[2px]"
                  >
                    <span className="text-[10px] font-semibold text-fc-muted self-center">
                      {VISIT_DOW_LABELS[dow]}
                    </span>
                    {grid.grid[rowIdx].map((count, hour) => (
                      <span
                        key={hour}
                        title={`${VISIT_DOW_LABELS[dow]} ${hour}h: ${count} lượt vào`}
                        style={heatStyle(count, grid.max)}
                        className="h-4 rounded-[3px] bg-fc-workspace"
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {heat && heat.recent.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold text-fc-text">Lượt vào gần đây</h3>
              <ul className="divide-y divide-fc-divider rounded-xl border border-[var(--fc-ui-divider)] text-xs max-h-48 overflow-y-auto">
                {heat.recent.slice(0, 12).map((item, idx) => (
                  <li
                    key={`${item.student_id}-${item.visited_at}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <span className="font-semibold text-fc-text">{item.student_name}</span>
                    <span className="text-fc-muted">
                      {labelVisitTab(item.tab)}
                      {item.detail ? ` · ${item.detail}` : ''}
                      {item.device ? ` · ${VISIT_DEVICE_LABELS[item.device]}` : ''} ·{' '}
                      {formatLastSeen(item.visited_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="text-[11px] text-fc-muted">
            Dữ liệu trước ngày bật theo dõi được suy ra từ các lần đăng nhập và lần làm bài đã lưu
            (nhãn &ldquo;dữ liệu cũ&rdquo;), nên chỉ mang tính tham khảo.
          </p>
        </div>
      ) : null}
    </section>
  );
};
