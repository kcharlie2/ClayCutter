// Scalloped edges: a row of round bumps along a closed outline.

/** How far one bump stands out at `t`, from 0 at one dip to 1 at the next, for bumps `wide` apart. `puff` 1 is a half circle. */
function bulge(t, wide, puff) {
  const h = puff * wide / 2, r = (wide * wide / 4 + h * h) / (2 * h), x = (t - 0.5) * wide;
  return Math.max(0, Math.sqrt(Math.max(0, r * r - x * x)) - (r - h));
}
const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const around = pts => pts.reduce((s, a, i) => s + span(a, pts[(i + 1) % pts.length]), 0);

/**
 * @param pts a closed outline as [x, y], counterclockwise with y up
 * @param count how many scallops go around it
 * @param puff from just above 0, almost flat, to 1, half circles
 * @returns the outline with its scallops outside it. The dips between them touch the given one.
 */
export function scallop(pts, count, puff) {
  const total = around(pts), wide = total / count, starts = [0];
  pts.forEach((a, i) => starts.push(starts[i] + span(a, pts[(i + 1) % pts.length])));
  // Begin on the middle line at the top, so a symmetric outline gets symmetric scallops.
  const xs = pts.map(p => p[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  let begin = 0, high = -Infinity;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a[0] > mid === b[0] > mid) return;
    const t = (mid - a[0]) / (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
    if (y > high) { high = y; begin = starts[i] + t * span(a, b); }
  });
  const point = d => {
    d = ((d % total) + total) % total;
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= d) lo = m; else hi = m - 1; }
    const a = pts[lo], b = pts[(lo + 1) % pts.length], t = (d - starts[lo]) / (starts[lo + 1] - starts[lo] || 1);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const out = [], steps = Math.max(12, Math.min(48, Math.ceil(wide * 3))), near = wide / 20;
  for (let i = 0; i < count; i++) for (let j = 0; j < steps; j++) {
    const t = (1 - Math.cos(Math.PI * j / steps)) / 2, d = begin + (i + t) * wide, p = point(d);
    const a = point(d - near), b = point(d + near), l = span(a, b) || 1, h = bulge(t, wide, puff);
    out.push([p[0] + (b[1] - a[1]) / l * h, p[1] - (b[0] - a[0]) / l * h]);
  }
  return out;
}
