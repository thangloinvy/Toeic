/**
 * Computes smooth cubic Bezier SVG paths (stroke + area fill) from numeric points.
 * Safely handles empty, single-point, and flat series without producing NaN.
 */
export function buildSmoothSparklinePath(
  values: readonly number[],
  width = 120,
  height = 36
): { linePath: string; areaPath: string } {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (clean.length === 0 || width <= 0 || height <= 0) {
    return { linePath: '', areaPath: '' };
  }

  const padT = 4;
  const padB = 4;
  const usableH = Math.max(2, height - padT - padB);
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = max - min;

  const pts =
    clean.length === 1
      ? [
          { x: 0, y: padT + usableH * 0.5 },
          { x: width, y: padT + usableH * 0.5 },
        ]
      : clean.map((v, i) => ({
          x: Number(((i / (clean.length - 1)) * width).toFixed(2)),
          y: Number(
            (
              padT +
              (span === 0 ? usableH * 0.5 : (1 - (v - min) / span) * usableH)
            ).toFixed(2)
          ),
        }));

  let linePath = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = Number((p1.x + (p2.x - p0.x) / 6).toFixed(2));
    const c1y = Number((p1.y + (p2.y - p0.y) / 6).toFixed(2));
    const c2x = Number((p2.x - (p3.x - p1.x) / 6).toFixed(2));
    const c2y = Number((p2.y - (p3.y - p1.y) / 6).toFixed(2));
    linePath += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }

  const lastX = pts[pts.length - 1].x;
  const firstX = pts[0].x;
  const areaPath = `${linePath} L ${lastX} ${height} L ${firstX} ${height} Z`;
  return { linePath, areaPath };
}
