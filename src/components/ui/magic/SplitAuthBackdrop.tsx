import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SplitAuthBackdropProps {
  kicker: string;
  headline: string;
  description: string;
  highlights?: readonly string[];
  children?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

/**
 * 21st.dev Split Login (#28369) architectural obsidian-indigo showcase panel for Fluency Coach auth portals.
 */
export function SplitAuthBackdrop({
  kicker,
  headline,
  description,
  highlights = [],
  children,
  footer,
  className,
}: SplitAuthBackdropProps) {
  return (
    <aside
      aria-label={kicker}
      className={cn(
        'atelier-masthead relative overflow-hidden flex flex-col justify-between gap-5 sm:p-6 lg:p-8',
        className
      )}
    >
      {/* Subtle architectural contour arcs + dot texture */}
      <svg
        viewBox="0 0 420 260"
        className="pointer-events-none absolute -right-12 -top-10 h-56 w-80 text-indigo-300/15 motion-reduce:hidden"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M40 220C110 140 190 95 380 40"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="4 6"
        />
        <path
          d="M90 245C170 165 245 130 410 85"
          stroke="currentColor"
          strokeWidth="1"
        />
        <circle cx="315" cy="68" r="46" stroke="currentColor" strokeWidth="1" opacity="0.5" />
      </svg>

      <div className="relative z-10 space-y-3">
        <span className="atelier-entry-index">{kicker}</span>
        <h2 className="atelier-display mt-1">{headline}</h2>
        <p className="max-w-sm text-sm leading-relaxed text-[var(--atelier-on-dark-muted)]">
          {description}
        </p>

        {highlights.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {highlights.map((item) => (
              <span
                key={item}
                className="inline-flex items-center rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-100"
              >
                {item}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {children ? <div className="relative z-10">{children}</div> : null}

      {footer ? <div className="relative z-10">{footer}</div> : null}
    </aside>
  );
}
