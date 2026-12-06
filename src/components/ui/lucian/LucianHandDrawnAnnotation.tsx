import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export type LucianInkStyle = 'underline' | 'circle' | 'box' | 'strike';

interface LucianHandDrawnAnnotationProps {
  style?: LucianInkStyle;
  color?: string;
  seed?: string | number;
  active?: boolean;
  animate?: boolean;
  replayKey?: number;
  children: React.ReactNode;
  className?: string;
  title?: string;
  onClick?: (e: React.MouseEvent<HTMLSpanElement>) => void;
}

interface DrawnPathSpec {
  d: string;
  strokeWidth: number;
  opacity: number;
  pass: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seedNum: number): () => number {
  let a = seedNum >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildInkPathsForRects(
  rects: Array<{ left: number; top: number; width: number; height: number }>,
  style: LucianInkStyle,
  seedStr: string
): DrawnPathSpec[] {
  const paths: DrawnPathSpec[] = [];
  const PAD = 6; // matches .lucian-ink-svg { inset: -6px }

  for (let pass = 0; pass < 2; pass++) {
    const strokeWidth = pass === 0 ? 2.4 : 1.6;
    const opacity = pass === 0 ? 0.95 : 0.7;

    rects.forEach((r, rIdx) => {
      const rand = mulberry32(hashSeed(`${seedStr}:${style}:p${pass}:r${rIdx}`));
      const jitter = (amp: number) => (rand() - 0.5) * 2 * amp;

      const x0 = r.left + PAD;
      const y0 = r.top + PAD;
      const w = Math.max(8, r.width);
      const h = Math.max(10, r.height);

      if (style === 'underline') {
        const y = y0 + h + 1 + jitter(1.1);
        const mx = x0 + w * (0.45 + rand() * 0.12);
        const my = y + 1.5 + jitter(2.0);
        const d = `M ${(x0 - 1 + jitter(1)).toFixed(1)} ${(y + jitter(1)).toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${(x0 + w + 1 + jitter(1)).toFixed(1)} ${(y + jitter(1.2)).toFixed(1)}`;
        paths.push({ d, strokeWidth, opacity, pass });
      } else if (style === 'strike') {
        const y = y0 + h * 0.52 + jitter(1.4);
        const mx = x0 + w * (0.46 + rand() * 0.1);
        const my = y + jitter(2.2);
        const d = `M ${(x0 - 2 + jitter(1)).toFixed(1)} ${(y + jitter(1.2)).toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${(x0 + w + 2 + jitter(1)).toFixed(1)} ${(y + jitter(1.2)).toFixed(1)}`;
        paths.push({ d, strokeWidth, opacity, pass });
      } else if (style === 'box') {
        const l = x0 - 3 + jitter(1.2);
        const t = y0 - 2 + jitter(1.2);
        const rr = x0 + w + 3 + jitter(1.2);
        const b = y0 + h + 2 + jitter(1.2);
        const d = [
          `M ${l.toFixed(1)} ${t.toFixed(1)}`,
          `Q ${((l + rr) / 2 + jitter(2)).toFixed(1)} ${(t + jitter(1.5)).toFixed(1)} ${rr.toFixed(1)} ${(t + jitter(1.2)).toFixed(1)}`,
          `Q ${(rr + jitter(1.6)).toFixed(1)} ${((t + b) / 2).toFixed(1)} ${(rr + jitter(1.2)).toFixed(1)} ${b.toFixed(1)}`,
          `Q ${((l + rr) / 2).toFixed(1)} ${(b + jitter(1.6)).toFixed(1)} ${(l + jitter(1.2)).toFixed(1)} ${(b + jitter(1)).toFixed(1)}`,
          `Q ${(l + jitter(1.5)).toFixed(1)} ${((t + b) / 2).toFixed(1)} ${(l + jitter(1)).toFixed(1)} ${(t + 1 + jitter(1)).toFixed(1)}`,
        ].join(' ');
        paths.push({ d, strokeWidth, opacity, pass });
      } else {
        // 26-point off-center organic ellipse ('circle')
        const cx = x0 + w / 2 + jitter(1.5);
        const cy = y0 + h / 2 + jitter(1.1);
        const rx = w / 2 + 5 + jitter(1.5);
        const ry = h / 2 + 4 + jitter(1.2);
        const totalPts = 26;
        const pts: string[] = [];
        for (let i = 0; i <= totalPts; i++) {
          const theta = (i / totalPts) * Math.PI * 2 + 0.18;
          const rMod = 1 + jitter(0.075);
          const px = cx + Math.cos(theta) * rx * rMod;
          const py = cy + Math.sin(theta) * ry * rMod;
          pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
        }
        paths.push({ d: pts.join(' '), strokeWidth, opacity, pass });
      }
    });
  }

  return paths;
}

/**
 * #392 LucianHandDrawnAnnotation — Double-pass hand-drawn SVG ink overlay supporting
 * 4 modes ('underline' | 'circle' | 'box' | 'strike'), multi-line wrapped clientRects,
 * deterministic seeded jitter, ResizeObserver alignment, and Web Animations stroke draw.
 */
export const LucianHandDrawnAnnotation: React.FC<LucianHandDrawnAnnotationProps> = ({
  style = 'underline',
  color = 'var(--ux-accent)',
  seed = 'ink',
  active = true,
  animate = true,
  replayKey = 0,
  children,
  className = '',
  title,
  onClick,
}) => {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 40, h: 24 });
  const [paths, setPaths] = useState<DrawnPathSpec[]>([]);

  const recompute = useCallback(() => {
    const el = spanRef.current;
    if (!el || !active) {
      setPaths((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const baseRect = el.getBoundingClientRect();
    if (baseRect.width === 0 && baseRect.height === 0) return;

    const clientRects = Array.from(el.getClientRects()).filter(
      (r) => r.width >= 2 && r.height >= 4
    );

    const normalized = (clientRects.length > 0 ? clientRects : [baseRect]).map((r) => ({
      left: r.left - baseRect.left,
      top: r.top - baseRect.top,
      width: r.width,
      height: r.height,
    }));

    const nextW = Math.max(16, Math.ceil(baseRect.width + 12));
    const nextH = Math.max(16, Math.ceil(baseRect.height + 12));
    setSvgSize((prev) =>
      prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }
    );

    const nextPaths = buildInkPathsForRects(normalized, style, String(seed));
    setPaths((prev) =>
      prev.length === nextPaths.length &&
      prev.every(
        (p, idx) =>
          p.d === nextPaths[idx].d &&
          p.strokeWidth === nextPaths[idx].strokeWidth &&
          p.opacity === nextPaths[idx].opacity &&
          p.pass === nextPaths[idx].pass
      )
        ? prev
        : nextPaths
    );
  }, [active, style, seed]);

  useLayoutEffect(() => {
    recompute();
  }, [recompute, children, replayKey]);

  useEffect(() => {
    const el = spanRef.current;
    if (!el) return;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => recompute())
        : null;
    ro?.observe(el);
    window.addEventListener('resize', recompute);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', recompute);
    };
  }, [recompute]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !animate || paths.length === 0) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const pathEls = Array.from(svg.querySelectorAll('path'));
    const animations: Animation[] = [];

    pathEls.forEach((pEl, idx) => {
      try {
        const len = pEl.getTotalLength();
        if (!len || !Number.isFinite(len)) return;
        pEl.style.strokeDasharray = `${len}`;
        pEl.style.strokeDashoffset = `${len}`;
        const pass = Number(pEl.dataset.pass ?? 0);
        const anim = pEl.animate(
          [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
          {
            duration: 460,
            delay: pass * 95 + (idx % 3) * 30,
            easing: 'cubic-bezier(0.55, 0.1, 0.35, 1)',
            fill: 'forwards',
          }
        );
        animations.push(anim);
      } catch {
        // ignore headless env without SVG getTotalLength
      }
    });

    return () => {
      animations.forEach((a) => a.cancel());
    };
  }, [paths, animate, replayKey]);

  return (
    <span
      ref={spanRef}
      title={title}
      onClick={onClick}
      className={`lucian-ink-span ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {children}
      {active && paths.length > 0 ? (
        <svg
          ref={svgRef}
          aria-hidden="true"
          viewBox={`0 0 ${svgSize.w} ${svgSize.h}`}
          className="lucian-ink-svg"
        >
          {paths.map((p, idx) => (
            <path
              key={`${idx}-${p.pass}`}
              data-pass={p.pass}
              d={p.d}
              fill="none"
              stroke={color}
              strokeWidth={p.strokeWidth}
              strokeOpacity={p.opacity}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </svg>
      ) : null}
    </span>
  );
};
