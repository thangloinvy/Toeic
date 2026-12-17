import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Clock, Eye, RefreshCw, Smartphone } from 'lucide-react';
import { visitService, type VisitHeatmapResult } from '../../../services/modules/visitService';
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
  summarizeVisitOverview,
  type VisitEngagement,
  type VisitSummaryRow,
} from '../../../utils/visitInsights';

const VISIT_DAYS_WINDOW = 14;

const TONE_CLASS: Record<string, string> = {
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  violet: 'bg-violet-50 text-violet-800 border-violet-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  slate: 'bg-slate-50 text-slate-700 border-slate-200',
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
export const VisitChip: React.FC<{ row?: VisitSummaryRow }> = ({ row }) => {
  if (!row) return null;
  const kind = classifyVisitEngagement(row);
  const meta = VISIT_ENGAGEMENT_META[kind];
  return (
    <span
      data-testid="visit-chip"
      title={`${meta.label} — ${meta.hint}`}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums ${TONE_CLASS[meta.tone]}`}
    >
      <Eye className="w-3 h-3" />
      <span>{formatLastSeen(row.last_visit_at)}</span>
      {row.last_visit_at ? (
        <span className="opacity-70">
          · Học {row.study_days}/{VISIT_DAYS_WINDOW} ngày
        </span>
      ) : null}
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
}

export const VisitActivityPanel: React.FC<VisitActivityPanelProps> = ({
  rows,
  loading,
  error,
  onReload,
  selectedClassId = 'all',
}) => {
  const [open, setOpen] = useState(true);
  const [focusId, setFocusId] = useState<string | null>(null);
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
    { label: 'Đã vào hôm nay', value: overview.visitedToday, tone: 'text-emerald-700' },
    { label: 'Vắng ≥ 3 ngày', value: overview.absent, tone: 'text-amber-700' },
    { label: 'Chưa vào lần nào', value: overview.neverVisited, tone: 'text-rose-700' },
    { label: 'Vào nhưng ít học', value: overview.visitOnly, tone: 'text-violet-700' },
  ];

  return (
    <section
      data-testid="visit-activity-panel"
      aria-label="Hoạt động truy cập của học viên"
      className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden"
    >
      <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
            <Activity className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">
              Hoạt động truy cập ({VISIT_DAYS_WINDOW} ngày)
            </h2>
            <p className="text-xs text-slate-500">
              Học viên có <b>vào web</b> hay không, và có thật sự <b>học</b> khi vào.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onReload}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <span>{open ? 'Thu gọn' : 'Mở rộng'}</span>
            {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="p-4 space-y-4">
          {error ? (
            <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-900">
              {error}{' '}
              <button type="button" onClick={onReload} className="font-bold underline">
                Thử lại
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className={`text-2xl font-extrabold tabular-nums ${k.tone}`}>
                  {k.value}
                  <span className="text-xs font-semibold text-slate-400">/{overview.total}</span>
                </div>
                <div className="text-xs font-semibold text-slate-600">{k.label}</div>
              </div>
            ))}
          </div>

          {scopedRows.length === 0 && !loading ? (
            <p className="text-xs text-slate-500">Chưa có học viên nào trong phạm vi lọc hiện tại.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs border-collapse min-w-[560px]">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-left">
                    <th className="py-2 px-3 font-semibold">Học viên</th>
                    <th className="py-2 px-3 font-semibold">Vào gần nhất</th>
                    <th className="py-2 px-3 font-semibold text-center">Ngày vào</th>
                    <th className="py-2 px-3 font-semibold text-center">Ngày học</th>
                    <th className="py-2 px-3 font-semibold">Hay dùng</th>
                    <th className="py-2 px-3 font-semibold">Đánh giá</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedRows.map((r) => {
                    const kind = classifyVisitEngagement(r);
                    const active = focusId === r.student_id;
                    return (
                      <tr
                        key={r.student_id}
                        onClick={() => setFocusId(active ? null : r.student_id)}
                        className={`cursor-pointer ${active ? 'bg-indigo-50/70' : 'hover:bg-slate-50/70'}`}
                        title="Bấm để xem giờ vào của riêng học viên này"
                      >
                        <td className="py-2 px-3 font-semibold text-slate-900">{r.student_name}</td>
                        <td className="py-2 px-3 text-slate-700 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {formatLastSeen(r.last_visit_at)}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums">
                          {r.visit_days}/{VISIT_DAYS_WINDOW}
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums">
                          {r.study_days}/{VISIT_DAYS_WINDOW}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {r.top_tab ? labelVisitTab(r.top_tab) : '—'}
                          {r.last_device ? (
                            <span className="inline-flex items-center gap-0.5 ml-1.5 text-slate-400">
                              <Smartphone className="w-3 h-3" />
                              {VISIT_DEVICE_LABELS[r.last_device]}
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 px-3">
                          <VisitBadge kind={kind} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-800">
                Giờ vào web (28 ngày) — {focusRow ? focusRow.student_name : 'Cả lớp'}
                {focusRow ? (
                  <button
                    type="button"
                    onClick={() => setFocusId(null)}
                    className="ml-2 text-[11px] font-semibold text-indigo-700 underline"
                  >
                    Xem cả lớp
                  </button>
                ) : null}
              </h3>
              <span className="text-[11px] text-slate-500">
                Cao điểm: <b>{formatPeakWindow(grid.peak)}</b> · {grid.total} lượt vào
              </span>
            </div>
            {heatError ? <p className="text-xs text-rose-700">{heatError}</p> : null}
            <div className="overflow-x-auto">
              <div className="min-w-[560px]" data-testid="visit-heatmap">
                <div className="grid grid-cols-[28px_repeat(24,minmax(0,1fr))] gap-[2px] text-[9px] text-slate-400 mb-0.5">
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
                    <span className="text-[10px] font-semibold text-slate-500 self-center">
                      {VISIT_DOW_LABELS[dow]}
                    </span>
                    {grid.grid[rowIdx].map((count, hour) => (
                      <span
                        key={hour}
                        title={`${VISIT_DOW_LABELS[dow]} ${hour}h: ${count} lượt vào`}
                        style={heatStyle(count, grid.max)}
                        className="h-4 rounded-[3px] bg-slate-100"
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {heat && heat.recent.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-bold text-slate-800">Lượt vào gần đây</h3>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs max-h-48 overflow-y-auto">
                {heat.recent.slice(0, 12).map((item, idx) => (
                  <li
                    key={`${item.student_id}-${item.visited_at}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <span className="font-semibold text-slate-800">{item.student_name}</span>
                    <span className="text-slate-500">
                      {labelVisitTab(item.tab)}
                      {item.device ? ` · ${VISIT_DEVICE_LABELS[item.device]}` : ''} ·{' '}
                      {formatLastSeen(item.visited_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="text-[11px] text-slate-400">
            Dữ liệu trước ngày bật theo dõi được suy ra từ các lần đăng nhập và lần làm bài đã lưu
            (nhãn &ldquo;dữ liệu cũ&rdquo;), nên chỉ mang tính tham khảo.
          </p>
        </div>
      ) : null}
    </section>
  );
};
