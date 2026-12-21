import * as React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buildSmoothSparklinePath } from '../../../utils/sparkline';
import { SpotlightCard } from './SpotlightCard';

export { buildSmoothSparklinePath };

export type KpiTone = 'indigo' | 'emerald' | 'amber' | 'rose';

export interface KpiDelta {
  value: number;
  label?: string;
  positiveIsGood?: boolean;
}

export interface KpiBentoCardProps {
  label: string;
  value: number | string;
  suffix?: string;
  secondaryText?: string;
  footer?: React.ReactNode;
  delta?: KpiDelta | null;
  tone?: KpiTone;
  icon?: React.ComponentType<{ className?: string }>;
  sparkline?: number[];
  className?: string;
}

const TONE_STYLES: Record<
  KpiTone,
  {
    iconWrap: string;
    stroke: string;
    fillStart: string;
  }
> = {
  indigo: {
    iconWrap: 'bg-fc-selected text-fc-hover border-fc-selected-border/80',
    stroke: '#4F46E5',
    fillStart: 'rgb(79 70 229 / 0.22)',
  },
  emerald: {
    iconWrap: 'bg-fc-success-bg text-fc-success-ink border-fc-success/80',
    stroke: '#15803D',
    fillStart: 'rgb(21 128 61 / 0.20)',
  },
  amber: {
    iconWrap: 'bg-fc-pending-bg text-fc-pending border-fc-pending/80',
    stroke: '#B45309',
    fillStart: 'rgb(180 83 9 / 0.20)',
  },
  rose: {
    iconWrap: 'bg-fc-error-bg text-fc-error border-fc-error/80',
    stroke: '#BE123C',
    fillStart: 'rgb(190 18 60 / 0.18)',
  },
};

function useAnimatedNumber(target: number, enabled: boolean): number {
  const [display, setDisplay] = React.useState(target);
  const prevTargetRef = React.useRef(target);

  React.useEffect(() => {
    if (!enabled) {
      setDisplay(target);
      prevTargetRef.current = target;
      return;
    }
    if (
      typeof window === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      setDisplay(target);
      prevTargetRef.current = target;
      return;
    }

    const startVal = prevTargetRef.current === target ? 0 : prevTargetRef.current;
    prevTargetRef.current = target;
    const durationMs = 520;
    const startedAt = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      setDisplay(Math.round(startVal + (target - startVal) * eased));
      if (elapsed < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, enabled]);

  return display;
}

export function KpiBentoCard({
  label,
  value,
  suffix,
  secondaryText,
  footer,
  delta,
  tone = 'indigo',
  icon: Icon,
  sparkline,
  className,
}: KpiBentoCardProps) {
  const sparkId = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const numericTarget = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const animatedValue = useAnimatedNumber(
    numericTarget,
    typeof value === 'number' && Number.isFinite(value)
  );
  const styles = TONE_STYLES[tone];

  const { linePath, areaPath } = React.useMemo(
    () => buildSmoothSparklinePath(sparkline ?? [], 120, 34),
    [sparkline]
  );

  const deltaIsGood = delta
    ? delta.positiveIsGood === false
      ? delta.value <= 0
      : delta.value >= 0
    : true;

  return (
    <SpotlightCard tone={tone} className={cn('p-4 flex flex-col justify-between gap-2', className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fc-ui-muted)] leading-snug">
          {label}
        </span>
        {Icon ? (
          <span
            className={cn(
              'inline-flex size-7 shrink-0 items-center justify-center rounded-lg border',
              styles.iconWrap
            )}
            aria-hidden="true"
          >
            <Icon className="size-3.5" />
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0 flex items-baseline gap-1.5 flex-wrap">
          <span className="text-2xl font-bold tracking-tight text-[var(--fc-ui-text)] tabular-nums">
            {typeof value === 'number' ? animatedValue : value}
          </span>
          {suffix ? (
            <span className="text-xs font-medium text-[var(--fc-ui-muted)] tabular-nums">
              {suffix}
            </span>
          ) : null}
        </div>

        {delta ? (
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums',
              deltaIsGood
                ? 'border-fc-success/30 bg-fc-success-bg text-fc-success-ink'
                : 'border-fc-error/30 bg-fc-error-bg text-fc-error'
            )}
          >
            {delta.value >= 0 ? (
              <ArrowUpRight className="size-3" aria-hidden="true" />
            ) : (
              <ArrowDownRight className="size-3" aria-hidden="true" />
            )}
            <span>
              {delta.value >= 0 ? `+${delta.value}` : delta.value}
              {delta.label ?? ''}
            </span>
          </span>
        ) : null}
      </div>

      {linePath ? (
        <svg
          viewBox="0 0 120 34"
          className="mt-0.5 h-8 w-full overflow-visible"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`kpi-spark-${sparkId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={styles.fillStart} />
              <stop offset="100%" stopColor="rgb(255 255 255 / 0)" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#kpi-spark-${sparkId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={styles.stroke}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}

      {secondaryText ? (
        <div className="text-xs font-medium text-fc-muted tabular-nums">{secondaryText}</div>
      ) : null}

      {footer ? (
        <div className="pt-1 border-t border-[var(--fc-ui-divider)]/70 text-xs text-[var(--fc-ui-muted)]">
          {footer}
        </div>
      ) : null}
    </SpotlightCard>
  );
}
