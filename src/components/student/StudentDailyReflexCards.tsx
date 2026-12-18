import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Gamepad2,
  Layers,
  Sparkles,
} from 'lucide-react';
import { toStudentActionableTip } from '../../utils/studentCopyFormatter';

export interface VocabPreviewChip {
  id: string;
  word: string;
  meaning: string;
}

interface StudentDailyReflexCardsProps {
  dueVocabCount: number;
  dueParaphraseCount?: number;
  onOpenParaphraseDue?: () => void;
  totalVocabCount: number;
  vocabPreviewChips: readonly VocabPreviewChip[];
  activeErrorCount: number;
  topWeaknessTitle?: string | null;
  onOpenSrs: () => void;
  onOpenArcade: () => void;
  onStartQuickFive?: () => void;
  onOpenInsights: () => void;
}

export const StudentDailyReflexCards: React.FC<StudentDailyReflexCardsProps> = ({
  dueVocabCount,
  dueParaphraseCount = 0,
  onOpenParaphraseDue,
  totalVocabCount,
  vocabPreviewChips,
  activeErrorCount,
  topWeaknessTitle,
  onOpenSrs,
  onOpenArcade,
  onStartQuickFive,
  onOpenInsights,
}) => {
  const packSize = Math.min(5, activeErrorCount);
  const estPackMins = Math.max(2, Math.round(packSize * 0.8));
  const actionableTip = topWeaknessTitle
    ? toStudentActionableTip(topWeaknessTitle)
    : null;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--ux-ink-2)] flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[var(--ux-accent)]" aria-hidden="true" />
          <span>Rèn phản xạ 5 phút mỗi ngày</span>
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Card 1: Vocab SRS & Arcade */}
        <div className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] flex flex-col justify-between gap-4 h-full">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 border border-violet-200/80 text-violet-800 text-xs font-bold">
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ôn Từ vựng SRS</span>
              </span>
              {dueVocabCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[11px] font-extrabold tabular-nums">
                  {dueVocabCount} từ đến hạn
                </span>
              ) : null}
            </div>

            {dueParaphraseCount > 0 && onOpenParaphraseDue && (
              <button type="button" onClick={onOpenParaphraseDue}
                className="rounded-full border border-sky-300 px-3 py-1 text-xs font-semibold text-sky-900 hover:bg-sky-50">
                + {dueParaphraseCount} cụm Paraphrase đến hạn
              </button>
            )}
            {dueVocabCount > 0 ? (
              <div className="space-y-2">
                <p className="text-sm text-[var(--ux-ink)] font-bold leading-snug">
                  Ôn nhẹ {dueVocabCount} từ vựng hôm nay để giữ trí nhớ sâu
                </p>
                {vocabPreviewChips.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {vocabPreviewChips.slice(0, 4).map((c) => (
                      <span
                        key={c.id}
                        title={c.meaning}
                        className="px-2 py-0.5 rounded-lg bg-[var(--ux-surface-2)] border border-[var(--ux-line)] text-xs font-semibold text-[var(--ux-ink)]"
                      >
                        {c.word}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="flex items-start gap-2.5 pt-0.5">
                <CheckCircle2
                  className="w-5 h-5 text-[var(--ux-mint)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-[#0E7F5D]">
                    Đã hoàn tất lượt ôn hôm nay
                  </div>
                  <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
                    {totalVocabCount > 0
                      ? `Bộ từ của em hiện có ${totalVocabCount} thẻ sẵn sàng luyện phản xạ.`
                      : 'Khi em lưu thêm từ mới khi đọc bài, thẻ sẽ hiện ở đây.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ux-line)]">
            {dueVocabCount > 0 ? (
              <>
                <button
                  type="button"
                  onClick={onOpenSrs}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[var(--ux-accent)] hover:brightness-110 text-white text-xs font-bold transition-all"
                >
                  <span>Ôn {dueVocabCount} từ ngay</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenArcade}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ux-ink-2)] hover:text-[var(--ux-accent)] transition-colors"
                >
                  <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Chơi Arcade</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenArcade}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ux-accent)] hover:underline"
              >
                <span>Ôn tự do / Chơi Vocab Arcade</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Card 2: Error Bank / Weaknesses */}
        <div className="bg-white rounded-[22px] p-5 shadow-[0_2px_10px_-3px_rgba(22,21,27,0.06)] ring-1 ring-[var(--ux-line)] flex flex-col justify-between gap-4 h-full">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200/80 text-indigo-800 text-xs font-bold">
                <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Gỡ Câu hay sai</span>
              </span>
              {activeErrorCount > 0 ? (
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-extrabold tabular-nums">
                  {packSize} câu / lượt
                </span>
              ) : null}
            </div>

            {activeErrorCount > 0 ? (
              <div className="space-y-1.5">
                <p className="text-sm text-[var(--ux-ink)] font-bold leading-snug">
                  Gói rèn {packSize} câu (~{estPackMins} phút){' '}
                  <span className="text-xs font-medium text-[var(--ux-ink-2)]">
                    (từ {activeErrorCount} câu đang củng cố)
                  </span>
                </p>
                {actionableTip ? (
                  <p
                    title={actionableTip}
                    className="text-xs text-[var(--ux-ink-2)] line-clamp-2 leading-relaxed"
                  >
                    {actionableTip}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="flex items-start gap-2.5 pt-0.5">
                <CheckCircle2
                  className="w-5 h-5 text-[var(--ux-mint)] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  <div className="text-sm font-bold text-[#0E7F5D]">
                    Không còn câu yếu tồn đọng
                  </div>
                  <p className="text-xs text-[var(--ux-ink-2)] leading-relaxed">
                    Phong độ hiện tại rất ổn định. Em có thể xem lại bản đồ kỹ năng bất cứ lúc nào.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ux-line)]">
            {activeErrorCount > 0 ? (
              <>
                <button
                  type="button"
                  onClick={onStartQuickFive ?? onOpenInsights}
                  data-testid="quick-5-drill-btn"
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition-colors"
                >
                  <span>Rèn nhanh {packSize} câu</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onOpenInsights}
                  className="text-xs font-semibold text-[var(--ux-ink-2)] hover:text-[var(--ux-accent)] transition-colors"
                >
                  Xem tất cả ({activeErrorCount})
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenInsights}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--ux-ink-2)] hover:text-[var(--ux-accent)] transition-colors"
              >
                <span>Xem phân tích kỹ năng</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
