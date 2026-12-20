import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CheckCircle2 } from 'lucide-react';
import { LucianSlidingPillTabs, LucianPillTabItem } from './LucianSlidingPillTabs';

export interface LucianReadingSectionItem {
  id: string;
  label: string;
  content: React.ReactNode;
}

interface LucianReadingProgressCardProps {
  title: string;
  presentation?: "paper";
  paperHeading?: React.ReactNode;
  subtitle?: string;
  badge?: string;
  sections: readonly LucianReadingSectionItem[];
  headerExtra?: React.ReactNode;
  footerExtra?: React.ReactNode;
  hideSectionTabs?: boolean;
  navigationRoot?: React.Ref<HTMLDivElement>;
  completionMessage?: string;
  maxHeightClass?: string;
  className?: string;
}

/**
 * #058 LucianReadingProgressCard — Reading article card with top gradient progress bar,
 * top-right SVG reading ring (0% -> 100% -> mint ✓ checkmark), sliding pill TOC bar
 * synced with scroll position, and generous 16.5–17.5px (`leading-[1.75]`) body text.
 */
export const LucianReadingProgressCard: React.FC<LucianReadingProgressCardProps> = ({
  title,
  presentation,
  paperHeading,
  subtitle,
  badge,
  sections,
  headerExtra,
  footerExtra,
  hideSectionTabs = false,
  navigationRoot,
  completionMessage = 'Tuyệt vời! Bạn đã đọc trọn vẹn tài liệu này.',
  maxHeightClass = 'max-h-[72vh]',
  className = '',
}) => {
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;
  const rafRef = useRef<number | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const [activeSecId, setActiveSecId] = useState<string>(sections[0]?.id ?? '');

  const sectionIdsKey = sections.map((s) => `${s.id}:${s.label}`).join('|');

  useEffect(() => {
    if (sections.length > 0 && !sections.some((s) => s.id === activeSecId)) {
      setActiveSecId(sections[0].id);
    }
  }, [sections, activeSecId]);

  const recalcProgressNow = useCallback(() => {
    const box = scrollBoxRef.current;
    const currentSections = sectionsRef.current;
    if (!box || currentSections.length === 0) return;
    if (box.clientHeight === 0 && box.clientWidth === 0) return;
    const maxScroll = box.scrollHeight - box.clientHeight;
    if (maxScroll <= 16) {
      setProgressPct((prev) => (prev === 100 ? prev : 100));
    } else {
      const pct = Math.min(100, Math.max(0, Math.round((box.scrollTop / maxScroll) * 100)));
      setProgressPct((prev) => (prev === pct ? prev : pct));
    }

    // Active section highlight based on relative position inside scroll viewport
    const boxTop = box.getBoundingClientRect().top;
    let current = currentSections[0]?.id ?? '';
    for (const sec of currentSections) {
      const el = sectionRefs.current.get(sec.id);
      if (!el) continue;
      const offsetTop = el.getBoundingClientRect().top - boxTop;
      if (offsetTop <= 96) {
        current = sec.id;
      }
    }
    if (current) {
      setActiveSecId((prev) => (prev === current ? prev : current));
    }
  }, []);

  const scheduleRecalcProgress = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      recalcProgressNow();
    });
  }, [recalcProgressNow]);

  useEffect(() => {
    recalcProgressNow();
  }, [sectionIdsKey, recalcProgressNow]);

  useEffect(() => {
    const box = scrollBoxRef.current;
    if (!box) return;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => scheduleRecalcProgress())
        : null;
    ro?.observe(box);
    return () => {
      ro?.disconnect();
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [scheduleRecalcProgress]);

  const handleSelectSection = (id: string) => {
    setActiveSecId(id);
    const box = scrollBoxRef.current;
    const target = sectionRefs.current.get(id);
    if (!box || !target) return;
    const boxRect = box.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const nextTop = box.scrollTop + (targetRect.top - boxRect.top) - 16;
    box.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
  };

  const isCompleted = progressPct >= 98;
  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  const tocItems: LucianPillTabItem<string>[] = useMemo(
    () =>
      sections.map((sec) => ({
        id: sec.id,
        label: sec.label,
      })),
    [sections]
  );

  return (
    <div ref={navigationRoot} data-paper-exercises={presentation === "paper" || undefined} className={`lucian-card w-full h-auto overflow-hidden ${className}`}>
      {/* Linear Top Progress Fill */}
      {presentation !== 'paper' && <div className="lucian-read-progress-track">
        <div
          className="lucian-read-progress-fill"
          style={{ transform: `scaleX(${progressPct / 100})` }}
        />
      </div>}

      {/* Header + SVG Ring + Sliding Pill TOC */}
      <div data-paper-exercise-header={presentation === "paper" || undefined} className="px-5 sm:px-7 py-4 sm:py-5 border-b border-[var(--ux-line)] bg-[var(--ux-surface)] space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            {badge && presentation !== 'paper' ? (
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-[var(--ux-accent-soft)] text-[var(--ux-accent)] text-[12px] font-bold">
                {badge}
              </span>
            ) : null}
            {paperHeading ?? <h3 className="text-[17px] sm:text-[19px] font-extrabold text-[var(--ux-ink)] leading-snug">
              {title}
            </h3>}
            {subtitle ? (
              <p className="text-[13.5px] text-[var(--ux-ink-2)] leading-relaxed">
                {subtitle}
              </p>
            ) : null}
          </div>

          {presentation !== 'paper' && <div className="flex items-center gap-3 shrink-0">
            {/* SVG Circular Reading Progress Ring */}
            <div
              className="relative w-12 h-12 flex items-center justify-center shrink-0"
              title={`Tiến độ đọc: ${progressPct}%`}
            >
              <svg viewBox="0 0 44 44" className="w-12 h-12 -rotate-90">
                <circle
                  cx="22"
                  cy="22"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--ux-surface-3)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="22"
                  cy="22"
                  r={ringRadius}
                  fill="none"
                  stroke={isCompleted ? 'var(--ux-mint)' : 'var(--ux-accent)'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  style={{ transition: 'stroke-dashoffset 0.18s linear, stroke 0.3s ease' }}
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center">
                {footerExtra}
      {isCompleted && presentation !== 'paper' ? (
                  <span className="lucian-read-ring-check w-7 h-7 rounded-full bg-[var(--ux-mint)] text-white flex items-center justify-center">
                    <Check className="w-4 h-4 stroke-[3]" />
                  </span>
                ) : (
                  <span className="text-[12px] font-extrabold text-[var(--ux-ink)] tabular-nums">
                    {progressPct}%
                  </span>
                )}
              </span>
            </div>
          </div>}
        </div>

        {headerExtra ? <div className="w-full">{headerExtra}</div> : null}

        {!hideSectionTabs && tocItems.length > 1 ? (
          <div className="overflow-x-auto clean-scroll pb-0.5">
            <LucianSlidingPillTabs
              size="sm"
              items={tocItems}
              value={activeSecId}
              onChange={handleSelectSection}
            />
          </div>
        ) : null}
      </div>

      {/* Scrollable Reading Body */}
      <div
        ref={scrollBoxRef}
        data-paper-exercise-scroll={presentation === "paper" || undefined}
        onScroll={scheduleRecalcProgress}
        className={`${maxHeightClass} overflow-y-auto overscroll-y-contain px-5 sm:px-7 py-6 space-y-7 text-[16.5px] sm:text-[17.5px] leading-[1.75] text-[var(--ux-ink)] clean-scroll`}
      >
        {sections.map((sec) => (
          <section
            key={sec.id}
            ref={(el) => {
              if (el) sectionRefs.current.set(sec.id, el);
              else sectionRefs.current.delete(sec.id);
            }}
            className="space-y-3 scroll-mt-4"
          >
            {sec.content}
          </section>
        ))}
      </div>

      {footerExtra}
      {isCompleted && presentation !== 'paper' ? (
        <div className="border-t border-emerald-200 bg-emerald-50/90 px-5 sm:px-7 py-3 flex items-center gap-2.5 text-emerald-950">
          <CheckCircle2 className="w-4 h-4 text-[var(--ux-mint)] shrink-0" />
          <span className="text-[13.5px] font-bold">{completionMessage}</span>
        </div>
      ) : null}
    </div>
  );
};
