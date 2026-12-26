// Scalloped edges: a row of round bumps along a closed outline.

const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
export const around = pts => pts.reduce((s, a, i) => s + span(a, pts[(i + 1) % pts.length]), 0);
const SHARP = Math.PI / 6; // a turn at one point that counts as a corner

/** Offsetting leaves tiny cuts across sharp corners. Puts those corners back. */
function sharpen(pts) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [0, 1, 2, 3].map(j => pts[(i + j) % n]), cut = span(b, c);
    const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - d[0], c[1] - d[1]], cross = ux * vy - uy * vx;
    if (n > 5 && cut < 0.25 && span(a, b) > 4 * cut && span(c, d) > 4 * cut && Math.abs(Math.atan2(cross, -(ux * vx + uy * vy))) > SHARP) {
      const t = ((c[0] - b[0]) * vy - (c[1] - b[1]) * vx) / cross, p = [b[0] + t * ux, b[1] + t * uy];
      if (span(p, b) < 1) { out.push(p); i++; continue; } // in place of b and c
    }
    out.push(b);
  }
  // The last corner can lie across the start of the list, which then still begins with its second half.
  return out.length > 1 && span(out.at(-1), out[0]) < 0.25 ? out.slice(span(out.at(-1), pts[1 % n]) < 0.25 ? 1 : 0) : out;
}

/** How far one bump stands out at `t`, from 0 at one dip to 1 at the next, for bumps `wide` apart. `puff` 1 is a half circle. */
function bulge(t, wide, puff) {
  const h = puff * wide / 2, r = (wide * wide / 4 + h * h) / (2 * h), x = (t - 0.5) * wide;
  return Math.max(0, Math.sqrt(Math.max(0, r * r - x * x)) - (r - h));
}
/** The arc from a to c by way of b, counterclockwise, as a function of 0 to 1. */
function arc(a, b, c) {
  const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]], d = 2 * (bx * cy - by * cx), B = bx * bx + by * by, D = cx * cx + cy * cy;
  const o = [a[0] + (cy * B - by * D) / d, a[1] + (bx * D - cx * B) / d], r = span(o, a), from = Math.atan2(a[1] - o[1], a[0] - o[0]);
  const turn = (Math.atan2(c[1] - o[1], c[0] - o[0]) - from + 4 * Math.PI) % (2 * Math.PI);
  return t => [o[0] + r * Math.cos(from + t * turn), o[1] + r * Math.sin(from + t * turn)];
}

/**
 * Lays scallops along an outline. A corner that points out gets a scallop centered on it, and one that points in gets a dip.
 * @param pts a closed outline as [x, y], counterclockwise with y up
 * @param count how many scallops go around it
 * @param puff from just above 0, almost flat, to 1, half circles
 * @returns `edge`, the outline with its scallops outside it, whose dips touch the given one; and `move`, which
 *   carries a point within `reach` of the given outline along to the scalloped one, or gives null for one farther away
 */
export function scallops(pts, count, puff) {
  pts = sharpen(pts);
  const n = pts.length, starts = [0];
  pts.forEach((a, i) => starts.push(starts[i] + span(a, pts[(i + 1) % n])));
  const total = starts[n], wide = total / count, wrap = d => ((d % total) + total) % total;
  const point = d => {
    d = wrap(d);
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= d) lo = m; else hi = m - 1; }
    return mix(pts[lo], pts[(lo + 1) % n], (d - starts[lo]) / (starts[lo + 1] - starts[lo] || 1));
  };
  const corners = pts.flatMap((b, i) => {
    const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return Math.abs(turn) < SHARP ? [] : [{ d: starts[i], out: turn > 0, p: b, dir: [ux / Math.hypot(ux, uy) - vx / Math.hypot(vx, vy), uy / Math.hypot(ux, uy) - vy / Math.hypot(vx, vy)] }];
  });

  const bumps = byCorner() ?? evenly();
  /** Where the outline's point at distance d ends up, when it lies in bump b. */
  function lift(b, d) {
    const t = (d - b.from) / (b.to - b.from);
    if (b.arc) return b.arc(t);
    const p = point(d), near = (b.to - b.from) / 20, a = point(d - near), c = point(d + near), l = span(a, c) || 1, h = bulge(t, b.to - b.from, puff);
    return [p[0] + (c[1] - a[1]) / l * h, p[1] - (c[0] - a[0]) / l * h];
  }
  // Every side between two corners gets a whole number of dips. Returns null when there are none, or too few scallops for them.
  function byCorner() {
    const outward = corners.filter(c => c.out).length;
    if (!corners.length) return null;
    const sides = corners.map((a, i) => {
      const b = corners[(i + 1) % corners.length], long = wrap(b.d - a.d) || total, half = (a.out + b.out) / 2;
      return { a, b, long, half, least: half ? 0 : 1, want: long / wide - half };
    });
    let left = count - outward;
    for (const s of sides) left -= s.n = Math.max(s.least, Math.floor(s.want));
    while (left < 0) { // some short sides took more than their share
      const s = sides.filter(q => q.n > q.least).sort((p, q) => (p.want - p.n) - (q.want - q.n))[0];
      if (!s) return null;
      s.n--; left++;
    }
    for (; left > 0; left--) sides.sort((p, q) => (q.want - q.n) - (p.want - p.n))[0].n++;
    const list = [];
    for (const s of sides) {
      s.w = s.long / (s.n + s.half);
      const from = s.a.d + (s.a.out ? s.w / 2 : 0);
      for (let i = 0; i < s.n; i++) list.push({ from: from + i * s.w, to: from + (i + 1) * s.w });
    }
    for (const c of corners) if (c.out) {
      const [before, after] = [sides.find(s => s.b === c).w / 2, sides.find(s => s.a === c).w / 2], l = Math.hypot(...c.dir), r = puff * Math.min(before, after) / l;
      list.push({ from: c.d - before, to: c.d + after, arc: arc(point(c.d - before), [c.p[0] + c.dir[0] * r, c.p[1] + c.dir[1] * r], point(c.d + after)) });
    }
    return list.map(b => { const from = wrap(b.from); return { ...b, from, to: from + b.to - b.from }; }).sort((p, q) => p.from - q.from);
  }
  // Begins on the middle line at the top, so a symmetric outline gets symmetric scallops.
  function evenly() {
    const xs = pts.map(p => p[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    let begin = 0, high = -Infinity;
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % n];
      if (a[0] > mid === b[0] > mid) return;
      const t = (mid - a[0]) / (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]);
      if (y > high) { high = y; begin = starts[i] + t * span(a, b); }
    });
    return Array.from({ length: count }, (_, i) => ({ from: begin + i * wide, to: begin + (i + 1) * wide }));
  }

  const edge = bumps.flatMap(b => {
    const steps = Math.max(12, Math.min(48, Math.ceil((b.to - b.from) * 3))) * (b.arc ? 2 : 1);
    return Array.from({ length: steps }, (_, j) => lift(b, b.from + (b.arc ? j / steps : (1 - Math.cos(Math.PI * j / steps)) / 2) * (b.to - b.from)));
  });
  function move(p, reach) {
    let best = { gap: Infinity };
    pts.forEach((a, i) => {
      const c = pts[(i + 1) % n], l = span(a, c), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (c[0] - a[0]) + (p[1] - a[1]) * (c[1] - a[1])) / (l * l || 1))), q = mix(a, c, t), gap = span(p, q);
      if (gap < best.gap) best = { gap, q, d: starts[i] + t * l };
    });
    if (best.gap > reach) return null;
    for (const d of [best.d, best.d + total]) for (const b of bumps) if (d >= b.from && d <= b.to) { const q = lift(b, d); return [p[0] + q[0] - best.q[0], p[1] + q[1] - best.q[1]]; }
    return p;
  }
  return { edge, move };
}
