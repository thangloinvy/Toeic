import React from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Flame,
  KeyRound,
  MonitorPlay,
  Target,
} from 'lucide-react';
import {
  buildTrapBreakdown,
  getHotspotSeverity,
  type HotspotSeverity,
  type HotspotStudentPick,
} from '../../../utils/errorBankInsights';

export interface ClassHotspotCardData {
  key: string;
  part: number;
  sourceLabel: string;
  questionText: string;
  correctOption: string;
  options: Record<string, string>;
  totalMissCount: number;
}

interface ClassHotspotCardProps {
  rank: number;
  hotspot: ClassHotspotCardData;
  picks: readonly HotspotStudentPick[];
  classSize: number;
  expanded: boolean;
  keyEditorOpen: boolean;
  onToggleExpanded: () => void;
  onToggleKeyEditor: () => void;
  onProject: () => void;
  onBuildDrill: () => void;
  children?: React.ReactNode;
}

const SEVERITY_STYLE: Record<
  HotspotSeverity,
  { card: string; chip: string; bar: string }
> = {
  critical: {
    card: 'border-[#AF3047]/35 bg-[var(--fc-study-error-bg)]/20',
    chip: 'bg-[var(--fc-study-error)] text-white border-rose-700',
    bar: 'bg-[var(--fc-study-error)]',
  },
  high: {
    card: 'border-[#85520A]/30 bg-[var(--fc-study-pending-bg)]/20',
    chip: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[#85520A]/30',
    bar: 'bg-[var(--fc-study-pending)]',
  },
  watch: {
    card: 'border-[var(--ux-line)] bg-white',
    chip: 'bg-slate-100 text-slate-700 border-[var(--atelier-rule)]',
    bar: 'bg-slate-400',
  },
};

export const ClassHotspotCard: React.FC<ClassHotspotCardProps> = ({
  rank,
  hotspot,
  picks,
  classSize,
  expanded,
  keyEditorOpen,
  onToggleExpanded,
  onToggleKeyEditor,
  onProject,
  onBuildDrill,
  children,
}) => {
  const severity = getHotspotSeverity(picks.length, classSize);
  const style = SEVERITY_STYLE[severity.level];
  const breakdown = buildTrapBreakdown(picks);
  const correct = hotspot.correctOption?.trim().toUpperCase() || '?';
  const correctText = hotspot.options?.[correct] ?? null;
  const blankCount = picks.filter((p) => p.info.kind === 'blank').length;
  const showDetail = expanded || keyEditorOpen;

  return (
    <article
      data-testid="class-hotspot-card"
      className={`border rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs ${style.card}`}
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-extrabold tabular-nums">
            #{rank}
          </span>
          <span className="px-2 py-0.5 rounded bg-[var(--fc-study-selected)] border border-[var(--atelier-border-indigo-soft)] text-[var(--ux-accent)] text-xs font-extrabold">
            Part {hotspot.part}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${style.chip}`}
          >
            {severity.level === 'critical' ? (
              <Flame className="w-3 h-3" />
            ) : (
              <AlertTriangle className="w-3 h-3" />
            )}
            <span>{severity.label}</span>
          </span>
          <span className="text-xs font-semibold text-slate-600 tabular-nums">
            {severity.coverage}
          </span>
          {hotspot.totalMissCount > picks.length ? (
            <span className="text-[11px] text-slate-500 font-medium tabular-nums">
              · tổng {hotspot.totalMissCount} lượt sai
            </span>
          ) : null}
        </div>
        <p className="text-xs font-bold text-slate-500">{hotspot.sourceLabel}</p>
        {hotspot.questionText?.trim() ? (
          <p className="text-sm font-semibold text-[var(--atelier-ink)] leading-snug line-clamp-3 whitespace-pre-line">
            {hotspot.questionText}
          </p>
        ) : (
          <p className="text-sm italic text-slate-500">
            Câu nghe (Part {hotspot.part}) — mở “Xem chi tiết” để nghe audio &amp; đọc script.
          </p>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Phân bố bẫy */}
        <section className="space-y-2" aria-label="Phân bố đáp án của các bạn bị sai">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            Các bạn đã chọn gì?
          </h3>
          <div className="rounded-xl border border-[#168260]/25 bg-[var(--fc-study-success-bg)]/70 px-3 py-2 text-xs flex items-start gap-2">
            <span className="px-1.5 py-0.5 rounded bg-[var(--fc-study-success)] text-white font-extrabold shrink-0">
              ✓ ({correct})
            </span>
            <span className="text-[var(--fc-study-success-ink)] font-semibold leading-snug">
              Đáp án đúng{correctText ? `: ${correctText}` : ''}
            </span>
          </div>
          <ul className="space-y-1.5">
            {breakdown.map((row) => (
              <li key={row.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`px-1.5 py-0.5 rounded font-extrabold shrink-0 ${
                        row.kind === 'blank'
                          ? 'bg-slate-200 text-slate-800'
                          : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                      }`}
                    >
                      {row.kind === 'wrong_choice' || row.kind === 'matches_key'
                        ? `(${row.option})`
                        : row.kind === 'blank'
                          ? '—'
                          : '✎'}
                    </span>
                    <span className="font-bold text-slate-800 truncate">
                      {row.label}
                      {row.text ? (
                        <span className="font-medium text-slate-600"> · {row.text}</span>
                      ) : null}
                    </span>
                  </span>
                  <span className="font-extrabold tabular-nums text-[var(--atelier-ink)] shrink-0">
                    {row.count} bạn
                    <span className="text-slate-500 font-semibold"> · {row.pct}%</span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.kind === 'blank' ? 'bg-slate-400' : style.bar
                    }`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          {blankCount > 0 ? (
            <p className="text-[11px] text-slate-500 leading-snug">
              “Bỏ trống / chưa ghi nhận” nghĩa là hệ thống không lưu được đáp án đã chọn (học sinh
              bỏ qua, hết giờ hoặc dữ liệu cũ) — hãy hỏi trực tiếp bạn đó khi chữa.
            </p>
          ) : null}
        </section>

        {/* Học viên */}
        <section className="space-y-2" aria-label="Học viên mắc bẫy">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
            Học viên cần chữa ({picks.length})
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {picks.map((p) => {
              const isBlank = p.info.kind === 'blank';
              return (
                <li
                  key={p.student.id}
                  title={p.info.longLabel}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold ${
                    isBlank
                      ? 'bg-[var(--fc-study-workspace)] border-slate-300 text-slate-800'
                      : 'bg-[var(--fc-study-error-bg)] border-[#AF3047]/25 text-[var(--fc-study-error)]'
                  }`}
                >
                  <span className="font-bold">{p.student.name}</span>
                  <span
                    className={`text-[11px] font-extrabold ${
                      isBlank ? 'text-slate-600' : 'text-[var(--fc-study-error)]'
                    }`}
                  >
                    {p.info.shortLabel}
                  </span>
                  {p.wrongCount > 1 ? (
                    <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                      · sai {p.wrongCount} lần
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--atelier-rule)]/80">
        <button
          type="button"
          onClick={onBuildDrill}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold text-white bg-[var(--fc-study-success)] hover:bg-[var(--fc-study-success-ink)] transition-colors"
        >
          <Target className="w-3.5 h-3.5" />
          <span>Giao bài ôn cho {picks.length} bạn bị sai</span>
        </button>
        <button
          type="button"
          onClick={onProject}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--atelier-border-indigo-soft)] hover:bg-[var(--fc-study-selected)] transition-colors"
        >
          <MonitorPlay className="w-3.5 h-3.5" />
          <span>Chiếu chữa chung</span>
        </button>
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={showDetail}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-[var(--fc-study-workspace)] transition-colors"
        >
          {showDetail ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{showDetail ? 'Thu gọn câu hỏi' : 'Xem câu hỏi, audio & giải thích'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleKeyEditor}
          title="Sửa đáp án chuẩn của câu hỏi này & tự động chấm lại điểm"
          className={`ml-auto inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors ${
            keyEditorOpen
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-[var(--fc-study-workspace)]'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Sửa đáp án (đang là {correct})</span>
        </button>
      </footer>

      {showDetail ? <div className="pt-1">{children}</div> : null}
    </article>
  );
};
