import React from 'react';

export type PedagogicalInkStyle = 'strike' | 'underline' | 'wavy' | 'circle' | 'box';

export interface PedagogicalInkSpanProps {
  style: PedagogicalInkStyle;
  color?: string;
  children: React.ReactNode;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLSpanElement>;
  title?: string;
  delayMs?: number;
  bgTint?: boolean;
}

function resolveDefaultColor(style: PedagogicalInkStyle): string {
  switch (style) {
    case 'strike':
    case 'wavy':
    case 'circle':
      return 'var(--ux-danger)';
    case 'underline':
      return 'var(--ux-mint)';
    case 'box':
      return 'var(--ux-accent)';
  }
}

function renderWrappableWordSvg(
  style: 'strike' | 'underline' | 'wavy',
  color: string,
  delayMs: number
): React.ReactNode {
  if (style === 'strike') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 100 36"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-[-2.5px] inset-y-0 w-[calc(100%+5px)] h-full overflow-visible z-[2]"
      >
        <path
          d="M -3 19.2 Q 26 17.6 52 18.8 T 103 18.3"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs}ms` }}
        />
        <path
          d="M -2 18.2 Q 34 19.7 64 18.4 T 102 19.3"
          fill="none"
          stroke={color}
          strokeWidth={1.25}
          strokeOpacity={0.7}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs + 90}ms` }}
        />
      </svg>
    );
  }

  if (style === 'underline') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 100 36"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-x-[-2px] inset-y-0 w-[calc(100%+4px)] h-full overflow-visible z-[2]"
      >
        <path
          d="M -2 33.4 Q 28 32.3 56 33.6 T 102 32.9"
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs}ms` }}
        />
        <path
          d="M -1 34.4 Q 36 33.5 68 34.6 T 101 33.9"
          fill="none"
          stroke={color}
          strokeWidth={1.2}
          strokeOpacity={0.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs + 100}ms` }}
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 36"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-[-2px] inset-y-0 w-[calc(100%+4px)] h-full overflow-visible z-[2]"
    >
      <path
        d="M -2 33 Q 10 30 22 33 T 46 33 T 70 33 T 94 33 L 102 32.2"
        fill="none"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="lucian-ink-path"
        style={{ animationDelay: `${delayMs}ms` }}
      />
    </svg>
  );
}

function renderShortEnclosureSvg(
  style: 'circle' | 'box',
  color: string,
  delayMs: number
): React.ReactNode {
  if (style === 'circle') {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 100 40"
        preserveAspectRatio="none"
        className="pointer-events-none absolute -inset-x-[5px] -inset-y-[3px] w-[calc(100%+10px)] h-[calc(100%+6px)] overflow-visible z-[2]"
      >
        <path
          d="M 14 7 C 38 1 78 2 93 11 C 102 18 96 32 76 36 C 50 40 16 38 6 29 C -2 20 7 9 25 5"
          fill="none"
          stroke={color}
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs}ms` }}
        />
        <path
          d="M 18 5 C 46 2 84 5 95 14 C 100 22 90 34 68 37 C 40 39 14 35 5 26 C 1 17 11 8 28 6"
          fill="none"
          stroke={color}
          strokeWidth={1.2}
          strokeOpacity={0.62}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          className="lucian-ink-path"
          style={{ animationDelay: `${delayMs + 120}ms` }}
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -inset-x-[5px] -inset-y-[3px] w-[calc(100%+10px)] h-[calc(100%+6px)] overflow-visible z-[2]"
    >
      <path
        d="M 4 5 Q 50 3 95 5 Q 98 20 96 34 Q 50 37 5 35 Q 2 20 4 5 Z"
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="lucian-ink-path"
        style={{ animationDelay: `${delayMs}ms` }}
      />
      <path
        d="M 6 6 Q 52 4.5 96 6.5 Q 97 21 94 35.5 Q 48 38 4 33.5 Q 3.5 19 6 6"
        fill="none"
        stroke={color}
        strokeWidth={1.15}
        strokeOpacity={0.58}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="lucian-ink-path"
        style={{ animationDelay: `${delayMs + 110}ms` }}
      />
    </svg>
  );
}

/**
 * PedagogicalInkSpan — Inline word-anchored SVG ink markings.
 * Zero getBoundingClientRect / ResizeObserver math so strokes stay pinned
 * through LucianStepper transitions, line wrapping, and A-/A+/A++ scaling.
 */
export const PedagogicalInkSpan: React.FC<PedagogicalInkSpanProps> = ({
  style,
  color,
  children,
  className = '',
  onClick,
  title,
  delayMs = 0,
  bgTint = true,
}) => {
  const resolvedColor = color ?? resolveDefaultColor(style);

  const handleKeyDown: React.KeyboardEventHandler<HTMLSpanElement> | undefined = onClick
    ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick(e as unknown as React.MouseEvent<HTMLSpanElement>);
        }
      }
    : undefined;

  const interactiveProps = onClick
    ? {
        onClick,
        onKeyDown: handleKeyDown,
        role: 'button' as const,
        tabIndex: 0,
      }
    : {};

  // Non-string children: wrap directly as a single inline-block anchor
  if (typeof children !== 'string') {
    if (style === 'circle' || style === 'box') {
      return (
        <span
          title={title}
          {...interactiveProps}
          className={`relative inline-block leading-[1.35] px-1 mx-0.5 whitespace-nowrap align-baseline ${
            onClick ? 'cursor-pointer' : ''
          } ${className}`}
        >
          <span className="relative z-[1]">{children}</span>
          {renderShortEnclosureSvg(style, resolvedColor, delayMs)}
        </span>
      );
    }

    return (
      <span
        title={title}
        {...interactiveProps}
        className={`relative inline-block whitespace-nowrap leading-[1.35] pb-[2px] align-baseline ${
          style === 'wavy' && bgTint ? 'bg-rose-500/[0.08] rounded-sm px-0.5' : ''
        } ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        <span className="relative z-[1]">{children}</span>
        {renderWrappableWordSvg(style, resolvedColor, delayMs)}
      </span>
    );
  }

  const text = children;
  const tokens = text.split(/(\s+)/);
  const wordCount = tokens.filter((t) => t.trim().length > 0).length;

  // Auto-degrade long phrases (> 3 words) so circles/boxes never break multi-line wrapping
  if (style === 'box' && wordCount > 3) {
    return (
      <span
        title={title}
        {...interactiveProps}
        style={{
          border: `1.5px solid ${resolvedColor}`,
          backgroundColor: `color-mix(in srgb, ${resolvedColor} 9%, transparent)`,
        }}
        className={`lucian-ink-box-multiline mx-0.5 ${onClick ? 'cursor-pointer' : ''} ${className}`}
      >
        {text}
      </span>
    );
  }

  const effectiveStyle: PedagogicalInkStyle =
    style === 'circle' && wordCount > 3 ? 'wavy' : style;

  if (effectiveStyle === 'circle' || effectiveStyle === 'box') {
    return (
      <span
        title={title}
        {...interactiveProps}
        className={`relative inline-block leading-[1.35] px-1 mx-0.5 whitespace-nowrap align-baseline ${
          onClick ? 'cursor-pointer' : ''
        } ${className}`}
      >
        <span className="relative z-[1]">{text}</span>
        {renderShortEnclosureSvg(effectiveStyle, resolvedColor, delayMs)}
      </span>
    );
  }

  const wrappableStyle: 'strike' | 'underline' | 'wavy' = effectiveStyle;
  let wordIndex = 0;

  return (
    <span
      title={title}
      {...interactiveProps}
      className={`inline ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {tokens.map((token, idx) => {
        if (!token) return null;
        if (/^\s+$/.test(token)) {
          return <React.Fragment key={`ws-${idx}`}>{token}</React.Fragment>;
        }
        const currentWordDelay = delayMs + wordIndex * 45;
        wordIndex += 1;
        return (
          <span
            key={`w-${idx}`}
            className={`relative inline-block whitespace-nowrap leading-[1.35] pb-[2px] align-baseline ${
              wrappableStyle === 'wavy' && bgTint ? 'bg-rose-500/[0.08] rounded-sm px-0.5' : ''
            }`}
          >
            <span className="relative z-[1]">{token}</span>
            {renderWrappableWordSvg(wrappableStyle, resolvedColor, currentWordDelay)}
          </span>
        );
      })}
    </span>
  );
};
