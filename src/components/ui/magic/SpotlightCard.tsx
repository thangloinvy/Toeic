import * as React from 'react';
import { cn } from '@/lib/utils';

export type SpotlightTone = 'indigo' | 'emerald' | 'teal' | 'amber' | 'rose' | 'ink';
export type SpotlightSurface = 'light' | 'dark';

export interface SpotlightCardProps extends React.ComponentProps<'div'> {
  tone?: SpotlightTone;
  surface?: SpotlightSurface;
  interactive?: boolean;
}

const LIGHT_SPOT_GLOW: Record<SpotlightTone, string> = {
  indigo: 'rgb(79 70 229 / 0.085)',
  emerald: 'rgb(21 128 61 / 0.085)',
  teal: 'rgb(13 148 136 / 0.09)',
  amber: 'rgb(180 83 9 / 0.09)',
  rose: 'rgb(190 18 60 / 0.08)',
  ink: 'rgb(15 23 42 / 0.06)',
};

const DARK_SPOT_GLOW: Record<SpotlightTone, string> = {
  indigo: 'rgb(129 140 248 / 0.22)',
  emerald: 'rgb(52 211 153 / 0.18)',
  teal: 'rgb(45 212 191 / 0.2)',
  amber: 'rgb(251 191 36 / 0.18)',
  rose: 'rgb(251 113 133 / 0.18)',
  ink: 'rgb(148 163 184 / 0.16)',
};

const LIGHT_HOVER_BORDER: Record<SpotlightTone, string> = {
  indigo: 'hover:border-fc-selected-border/80',
  emerald: 'hover:border-fc-success/80',
  teal: 'hover:border-fc-success/80',
  amber: 'hover:border-fc-pending/80',
  rose: 'hover:border-fc-error/80',
  ink: 'hover:border-[var(--fc-study-control)]',
};

/**
 * 21st.dev-inspired SpotlightCard calibrated to Warm Editorial Studio porcelain & deep obsidian ink.
 * Tracks pointer position cleanly via CSS custom properties with zero React re-renders and respects reduced-motion.
 */
export function SpotlightCard({
  children,
  className,
  tone = 'indigo',
  surface = 'light',
  interactive = false,
  onPointerMove,
  style,
  ...props
}: SpotlightCardProps) {
  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    onPointerMove?.(event);
    if (event.pointerType === 'touch') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.currentTarget.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
  };

  const spotColor = surface === 'dark' ? DARK_SPOT_GLOW[tone] : LIGHT_SPOT_GLOW[tone];

  return (
    <div
      data-slot="spotlight-card"
      data-surface={surface}
      onPointerMove={handlePointerMove}
      style={
        {
          '--spot-x': '50%',
          '--spot-y': '18%',
          '--spot-color': spotColor,
          ...style,
        } as React.CSSProperties
      }
      className={cn(
        'group/spot relative overflow-hidden rounded-2xl border transition-[border-color,box-shadow,transform] duration-200 motion-reduce:transition-none',
        surface === 'dark'
          ? 'border-white/12 bg-gradient-to-br from-[var(--fc-study-text)] via-[var(--fc-study-text)] to-[var(--fc-study-pressed)] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.1),0_18px_42px_-24px_rgb(15_23_42/0.55)]'
          : cn(
              'border-[var(--fc-ui-divider)] bg-white text-[var(--fc-ui-text)] shadow-[var(--fc-shadow-panel)]',
              LIGHT_HOVER_BORDER[tone]
            ),
        interactive &&
          'hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgb(15_23_42/0.22)] motion-reduce:hover:translate-y-0',
        className
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background:
            'radial-gradient(360px circle at var(--spot-x) var(--spot-y), var(--spot-color), transparent 72%)',
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
