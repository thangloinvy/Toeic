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
    card: 'border-[var(--fc-study-error)]/35 bg-[var(--fc-study-error-bg)]/20',
    chip: 'bg-[var(--fc-study-error)] text-white border-fc-error',
    bar: 'bg-[var(--fc-study-error)]',
  },
  high: {
    card: 'border-[var(--fc-study-pending)]/30 bg-[var(--fc-study-pending-bg)]/20',
    chip: 'bg-[var(--fc-study-pending-bg)] text-[var(--fc-study-pending)] border-[var(--fc-study-pending)]/30',
    bar: 'bg-[var(--fc-study-pending)]',
  },
  watch: {
    card: 'border-[var(--fc-ui-divider)] bg-white',
    chip: 'bg-fc-workspace text-fc-text border-[var(--fc-ui-divider)]',
    bar: 'bg-fc-control',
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
          <span className="px-2 py-0.5 rounded bg-fc-rail text-white text-xs font-extrabold tabular-nums">
            #{rank}
          </span>
          <span className="px-2 py-0.5 rounded bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] text-[var(--fc-ui-primary)] text-xs font-extrabold">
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
          <span className="text-xs font-semibold text-fc-muted tabular-nums">
            {severity.coverage}
          </span>
          {hotspot.totalMissCount > picks.length ? (
            <span className="text-[11px] text-fc-muted font-medium tabular-nums">
              · tổng {hotspot.totalMissCount} lượt sai
            </span>
          ) : null}
        </div>
        <p className="text-xs font-bold text-fc-muted">{hotspot.sourceLabel}</p>
        {hotspot.questionText?.trim() ? (
          <p className="text-sm font-semibold text-[var(--fc-ui-text)] leading-snug line-clamp-3 whitespace-pre-line">
            {hotspot.questionText}
          </p>
        ) : (
          <p className="text-sm italic text-fc-muted">
            Câu nghe (Part {hotspot.part}) — mở “Xem chi tiết” để nghe audio &amp; đọc script.
          </p>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Phân bố bẫy */}
        <section className="space-y-2" aria-label="Phân bố đáp án của các bạn bị sai">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted">
            Các bạn đã chọn gì?
          </h3>
          <div className="rounded-xl border border-[var(--fc-study-success)]/25 bg-[var(--fc-study-success-bg)]/70 px-3 py-2 text-xs flex items-start gap-2">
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
                          ? 'bg-fc-divider text-fc-text'
                          : 'bg-[var(--fc-study-error-bg)] text-[var(--fc-study-error)]'
                      }`}
                    >
                      {row.kind === 'wrong_choice' || row.kind === 'matches_key'
                        ? `(${row.option})`
                        : row.kind === 'blank'
                          ? '—'
                          : '✎'}
                    </span>
                    <span className="font-bold text-fc-text truncate">
                      {row.label}
                      {row.text ? (
                        <span className="font-medium text-fc-muted"> · {row.text}</span>
                      ) : null}
                    </span>
                  </span>
                  <span className="font-extrabold tabular-nums text-[var(--fc-ui-text)] shrink-0">
                    {row.count} bạn
                    <span className="text-fc-muted font-semibold"> · {row.pct}%</span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-fc-workspace overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      row.kind === 'blank' ? 'bg-fc-control' : style.bar
                    }`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          {blankCount > 0 ? (
            <p className="text-[11px] text-fc-muted leading-snug">
              “Bỏ trống / chưa ghi nhận” nghĩa là hệ thống không lưu được đáp án đã chọn (học sinh
              bỏ qua, hết giờ hoặc dữ liệu cũ) — hãy hỏi trực tiếp bạn đó khi chữa.
            </p>
          ) : null}
        </section>

        {/* Học viên */}
        <section className="space-y-2" aria-label="Học viên mắc bẫy">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wide text-fc-muted">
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
                      ? 'bg-[var(--fc-study-workspace)] border-fc-control text-fc-text'
                      : 'bg-[var(--fc-study-error-bg)] border-[var(--fc-study-error)]/25 text-[var(--fc-study-error)]'
                  }`}
                >
                  <span className="font-bold">{p.student.name}</span>
                  <span
                    className={`text-[11px] font-extrabold ${
                      isBlank ? 'text-fc-muted' : 'text-[var(--fc-study-error)]'
                    }`}
                  >
                    {p.info.shortLabel}
                  </span>
                  {p.wrongCount > 1 ? (
                    <span className="text-[10px] font-bold text-fc-muted tabular-nums">
                      · sai {p.wrongCount} lần
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <footer className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--fc-ui-divider)]/80">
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
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-[var(--fc-study-primary)] bg-[var(--fc-study-selected)] border border-[var(--fc-study-selected-border)] hover:bg-[var(--fc-study-selected)] transition-colors"
        >
          <MonitorPlay className="w-3.5 h-3.5" />
          <span>Chiếu chữa chung</span>
        </button>
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={showDetail}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-fc-text bg-white border border-fc-control hover:bg-[var(--fc-study-workspace)] transition-colors"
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
              ? 'bg-fc-rail text-white border-fc-rail'
              : 'bg-white text-fc-text border-fc-control hover:bg-[var(--fc-study-workspace)]'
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
