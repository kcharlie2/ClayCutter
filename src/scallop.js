// Scalloped edges: a row of round bumps along a closed outline.

const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mix = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
export const around = pts => pts.reduce((s, a, i) => s + span(a, pts[(i + 1) % pts.length]), 0);
const SHARP = Math.PI / 6; // a turn at one point that counts as a corner
const TIGHT = 0.42 * Math.PI; // the same for a turn spread over a short stretch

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

/** An arc from a to c, bulging to the right of that way. `turn` is the angle it leaves the straight line at: a quarter turn makes a half circle. */
function arc(a, c, turn) {
  const [x, y] = [c[0] - a[0], c[1] - a[1]], k = 1 / (2 * Math.sin(turn)), rise = Math.cos(turn);
  return s => { const u = k * Math.sin(s * turn) + 0.5, h = k * (Math.cos(s * turn) - rise); return [a[0] + u * x + h * y, a[1] + u * y - h * x]; }; // s goes from -1 to 1
}

/**
 * Lays scallops along an outline. Each is one arc, and both its ends lie on the outline. A corner or a tight curve
 * that points out gets a scallop centered on it, and one that points in gets a dip.
 * @param pts a closed outline as [x, y], counterclockwise with y up
 * @param count how many scallops go around it
 * @param puff from just above 0, almost flat, to 1, half circles where there is room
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
  const corners = findCorners();
  let bumps = null;
  for (let some = corners; some.length && !bumps;) { // with too few scallops for all of them, only the sharpest count
    bumps = byCorner(some);
    const least = Math.min(...some.map(c => Math.abs(c.turn)));
    some = some.filter(c => Math.abs(c.turn) > least + 0.02);
  }
  bumps ??= evenly();
  shape(bumps);

  /** Where the outline turns sharply, at one point or in a tight curve. */
  function findCorners() {
    const turns = pts.map((b, i) => {
      const a = pts[(i + n - 1) % n], c = pts[(i + 1) % n], [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
      return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    });
    const apart = (a, b) => (((a - b) % total) + 1.5 * total) % total - total / 2, found = [];
    // Scallops can go around the end of a narrow stretch, but inward they would close up even a wide curve.
    for (const [sign, reach] of [[-1, wide / 4], [1, wide / 16]]) {
      const steps = Math.ceil(8 * total / reach), step = total / steps, sum = new Float64Array(steps), at = j => sign * sum[j % steps];
      turns.forEach((turn, i) => { for (let j = Math.ceil((starts[i] - reach) / step); j * step <= starts[i] + reach; j++) sum[(j % steps + steps) % steps] += turn; });
      const first = sum.findIndex((_, j) => at(j) <= TIGHT);
      if (first >= 0) for (let j = first; j < first + steps; j++) {
        if (at(j) <= TIGHT) continue;
        let most = j;
        for (; at(j) > TIGHT; j++) if (at(j) > at(most) + 0.01) most = j;
        // The middle of the turning around there.
        let all = 0, off = 0;
        turns.forEach((turn, i) => { const d = apart(starts[i], most * step); if (Math.abs(d) <= 2 * reach && turn * sign > 0) { all += turn; off += turn * d; } });
        found.push({ d: wrap(most * step + off / all), turn: sign * at(most) });
      }
    }
    turns.forEach((turn, i) => { if (Math.abs(turn) > SHARP && !found.some(c => Math.abs(apart(c.d, starts[i])) < wide / 8)) found.push({ d: starts[i], turn }); });
    return found.map(c => ({ ...c, out: c.turn > 0 })).sort((a, b) => a.d - b.d);
  }
  /** Makes every bump an arc that clears the outline, and flattens those that would run into the next one before they reach their dip. */
  function shape(list) {
    for (const b of list) {
      b.a = point(b.from); b.c = point(b.to);
      let need = 0; // the flattest arc that has this stretch of the outline inside it
      for (let j = 1; j < 24; j++) check(point(b.from + j / 24 * (b.to - b.from)));
      for (let i = 0; i < n; i++) if (wrap(starts[i] - b.from) < b.to - b.from) check(pts[i]);
      function check(q) {
        const [x, y, u, v] = [q[0] - b.a[0], q[1] - b.a[1], b.c[0] - q[0], b.c[1] - q[1]], turn = Math.atan2(x * v - y * u, x * u + y * v);
        if (Math.min(Math.hypot(x, y), Math.hypot(u, v)) > (b.to - b.from) / 20) need = Math.max(need, turn);
      }
      b.want = 2 * Math.atan(Math.tan(Math.min(need, 0.9 * Math.PI) / 2) + puff);
      b.turn = b.want;
    }
    list.forEach((b, i) => {
      const c = list[(i + 1) % list.length], [x, y, u, v] = [b.c[0] - b.a[0], b.c[1] - b.a[1], c.c[0] - c.a[0], c.c[1] - c.a[1]];
      const bend = Math.atan2(x * v - y * u, x * u + y * v);
      const room = Math.max(0, Math.PI + bend * (bend < 0 ? 1.15 : 1)); // the angle outside the outline at the dip between them, less a little to keep it open
      b.turn = Math.min(b.turn, Math.max(room / 2, room - c.want));
      c.turn = Math.min(c.turn, Math.max(room / 2, room - b.want));
    });
    for (const b of list) b.arc = arc(b.a, b.c, Math.max(b.turn, 0.01));
  }
  /** Where the outline's point at distance d ends up, when it lies in bump b. */
  function lift(b, d) {
    const s = 2 * (d - b.from) / (b.to - b.from) - 1;
    return b.arc(b.turn < Math.PI / 2 ? Math.asin(s * Math.sin(b.turn)) / b.turn : s); // straight out where it can
  }
  // Every side between two corners gets a whole number of dips. Returns null when there are none, or too few scallops for them.
  function byCorner(corners) {
    const outward = corners.filter(c => c.out).length;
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
    for (const c of corners) if (c.out) list.push({ from: c.d - sides.find(s => s.b === c).w / 2, to: c.d + sides.find(s => s.a === c).w / 2 });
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
    const steps = Math.max(12, Math.min(96, Math.ceil((b.to - b.from) * 4)));
    return Array.from({ length: steps }, (_, j) => b.arc(2 * j / steps - 1));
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
