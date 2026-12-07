import React, { useEffect, useState } from 'react';
import { BarChart3, Layers, MessageSquareHeart, ShieldCheck, Target } from 'lucide-react';

export interface LucianBentoTrackBar {
  id: string;
  label: string;
  currentLabel: string;
  targetLabel: string;
  percent: number;
  accentHex?: string;
}

export interface LucianBentoMiniBar {
  label: string;
  subLabel?: string;
  value: number;
  max: number;
  display: string;
  tooltip?: string;
  isLatest?: boolean;
}

export interface LucianBentoVocabChip {
  id: string;
  word: string;
  meaning: string;
}

interface LucianLivingBentoProps {
  teacherNote: {
    text: string;
    author?: string;
    onClick?: () => void;
  };
  trackProgress: readonly LucianBentoTrackBar[];
  recentBars: readonly LucianBentoMiniBar[];
  masteryShield: {
    title: string;
    subtitle: string;
    activeCount: number;
    masteredLabel: string;
    onClick?: () => void;
  };
  vocabMarquee: readonly LucianBentoVocabChip[];
  onOpenVocab?: () => void;
  className?: string;
}

/**
 * #214 LucianLivingBento — Responsive Bento Grid integrating 5 live data-driven
 * micro-interactions: Typewriter note, elastic scaleX track bars, spring scaleY
 * score chart, concentric radar shield, and hover-pausing SRS vocab marquee.
 */
export const LucianLivingBento: React.FC<LucianLivingBentoProps> = ({
  teacherNote,
  trackProgress,
  recentBars,
  masteryShield,
  vocabMarquee,
  onOpenVocab,
  className = '',
}) => {
  const [typedLen, setTypedLen] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setTypedLen(0);
    if (!teacherNote.text) return;
    const total = teacherNote.text.length;
    const id = window.setInterval(() => {
      setTypedLen((prev) => {
        if (prev >= total) {
          window.clearInterval(id);
          return total;
        }
        return prev + 2;
      });
    }, 28);
    return () => window.clearInterval(id);
  }, [teacherNote.text]);

  const visibleNote = teacherNote.text.slice(0, typedLen);
  const marqueeLoop =
    vocabMarquee.length > 0 ? [...vocabMarquee, ...vocabMarquee] : [];

  return (
    <section
      className={`w-full h-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 ${className}`}
    >
      {/* Card 1: Typewriter Teacher Note / Priority Reminder */}
      <div
        onClick={teacherNote.onClick}
        className={`lucian-bento-card p-5 flex flex-col justify-between gap-3 ${
          teacherNote.onClick ? 'cursor-pointer' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[13px] font-bold text-[var(--ux-accent)]">
            <span className="w-7 h-7 rounded-xl bg-[var(--ux-accent-soft)] flex items-center justify-center">
              <MessageSquareHeart className="w-4 h-4" />
            </span>
            <span>{teacherNote.author ?? 'Nhắc nhở hôm nay'}</span>
          </span>
          <span className="w-2 h-2 rounded-full bg-[var(--ux-mint)] animate-pulse" />
        </div>

        <p className="text-[16px] leading-relaxed font-semibold text-[var(--ux-ink)] min-h-[3.2rem]">
          {visibleNote}
          {typedLen < teacherNote.text.length ? (
            <span className="inline-block w-0.5 h-4 bg-[var(--ux-accent)] ml-0.5 align-middle animate-pulse" />
          ) : null}
        </p>

        {teacherNote.onClick ? (
          <div className="text-[13px] font-bold text-[var(--ux-accent)]">
            Chạm để mở ngay →
          </div>
        ) : null}
      </div>

      {/* Card 2: Elastic scaleX Track Goals */}
      <div className="lucian-bento-card p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ux-ink-2)]">
          <span className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Target className="w-4 h-4" />
          </span>
          <span>Mục tiêu hệ học</span>
        </div>

        <div className="space-y-3">
          {trackProgress.map((tr) => {
            const pct = Math.min(100, Math.max(6, tr.percent));
            return (
              <div key={tr.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[13.5px]">
                  <span className="font-bold text-[var(--ux-ink)]">{tr.label}</span>
                  <span className="font-bold text-[var(--ux-ink-2)] tabular-nums">
                    {tr.currentLabel} → {tr.targetLabel}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--ux-surface-3)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-transform duration-700"
                    style={{
                      width: '100%',
                      background: tr.accentHex ?? 'var(--ux-grad)',
                      transformOrigin: '0 50%',
                      transform: `scaleX(${mounted ? pct / 100 : 0})`,
                      transitionTimingFunction: 'cubic-bezier(0.34, 1.45, 0.64, 1)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Card 3: Spring scaleY Mini Performance Bars */}
      <div className="lucian-bento-card p-5 flex flex-col justify-between gap-3">
        <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ux-ink-2)]">
          <span className="w-7 h-7 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </span>
          <span>Phong độ gần đây</span>
        </div>

        {recentBars.length === 0 ? (
          <div className="text-[14.5px] text-[var(--ux-ink-2)] leading-relaxed py-3">
            Hoàn thành bài tập hoặc Đọc nhanh đầu tiên để kích hoạt biểu đồ phong độ!
          </div>
        ) : (
          <div className="flex items-end justify-between gap-2.5 h-24 pt-2">
            {recentBars.slice(0, 5).map((bar, idx) => {
              const ratio = bar.max > 0 ? Math.min(1, Math.max(0.16, bar.value / bar.max)) : 0.2;
              return (
                <div
                  key={`${bar.label}-${idx}`}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-1"
                >
                  <span className="text-[12px] font-extrabold text-[var(--ux-ink)] tabular-nums">
                    {bar.display}
                  </span>
                  <div className="w-full max-w-[34px] flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-lg transition-transform duration-700"
                      style={{
                        height: '100%',
                        background:
                          idx === recentBars.length - 1
                            ? 'var(--ux-accent)'
                            : 'rgba(106, 87, 242, 0.28)',
                        transformOrigin: '50% 100%',
                        transform: `scaleY(${mounted ? ratio : 0})`,
                        transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
                        transitionDelay: `${idx * 65}ms`,
                      }}
                    />
                  </div>
                  <span className="text-[12px] font-semibold text-[var(--ux-ink-2)] truncate max-w-full">
                    {bar.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Card 4: Radar Pulse Shield (Error Bank & Structure Clinic Mastery) */}
      <div
        onClick={masteryShield.onClick}
        className={`lucian-bento-card p-5 flex items-center gap-4 ${
          masteryShield.onClick ? 'cursor-pointer' : ''
        }`}
      >
        <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
          <span
            aria-hidden="true"
            className="lucian-radar-ring absolute inset-0 rounded-full border-2 border-[var(--ux-accent)]"
          />
          <span
            aria-hidden="true"
            style={{ animationDelay: '1.1s' }}
            className="lucian-radar-ring absolute inset-0 rounded-full border-2 border-[var(--ux-mint)]"
          />
          <span className="relative z-10 w-11 h-11 rounded-2xl bg-[var(--ux-accent)] text-white flex items-center justify-center shadow-sm">
            <ShieldCheck className="w-5 h-5" />
          </span>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[16px] font-extrabold text-[var(--ux-ink)] truncate">
            {masteryShield.title}
          </div>
          <div className="text-[13.5px] text-[var(--ux-ink-2)] leading-snug">
            {masteryShield.subtitle}
          </div>
          <div className="text-[12.5px] font-bold text-[var(--ux-mint)]">
            {masteryShield.masteredLabel}
          </div>
        </div>
      </div>

      {/* Card 5: SRS Vocabulary Marquee (spans 2 cols on desktop) */}
      <div
        onClick={onOpenVocab}
        className={`lucian-bento-card md:col-span-2 p-5 flex flex-col justify-between gap-3 overflow-hidden ${
          onOpenVocab ? 'cursor-pointer' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[13.5px] font-bold text-[var(--ux-ink)]">
            <span className="w-7 h-7 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </span>
            <span>Từ vựng SRS cần ôn hôm nay ({vocabMarquee.length})</span>
          </span>
          {onOpenVocab ? (
            <span className="text-[13px] font-bold text-[var(--ux-accent)]">
              Ôn Flashcard →
            </span>
          ) : null}
        </div>

        {marqueeLoop.length === 0 ? (
          <div className="text-[14.5px] text-[var(--ux-ink-2)]">
            Tuyệt vời! Em chưa có thẻ SRS mới đến hạn lúc này.
          </div>
        ) : (
          <div className="relative w-full overflow-hidden py-1">
            <div className="lucian-marquee-track gap-2.5">
              {marqueeLoop.map((chip, idx) => (
                <div
                  key={`${chip.id}-${idx}`}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--ux-surface-2)] border border-[var(--ux-line)] whitespace-nowrap"
                >
                  <span className="text-[14px] font-extrabold text-[var(--ux-ink)]">
                    {chip.word}
                  </span>
                  <span className="text-[13px] text-[var(--ux-ink-2)]">
                    · {chip.meaning}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
