// The rib: its outline seen flat, and a closed mesh with a tapered working edge.
import Delaunator from 'delaunator';
import { distLine, extent, nearest } from './line.js';

const hyp = Math.hypot;
const inside = (x, y, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

function crosses(poly) {
  const o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], lx = Math.min(a[0], b[0]), hx = Math.max(a[0], b[0]), ly = Math.min(a[1], b[1]), hy = Math.max(a[1], b[1]);
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = poly[j], d = poly[(j + 1) % n];
      if (Math.min(c[0], d[0]) > hx || Math.max(c[0], d[0]) < lx || Math.min(c[1], d[1]) > hy || Math.max(c[1], d[1]) < ly) continue;
      if (o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0) return a;
    }
  }
  return null;
}

/** The rib seen from the side: working edge on the left, body and grip hole on the right. */
export function outline(line, P) {
  const { x1, y1 } = extent(line), top = y1 + P.above, right = x1 + P.body, foot = line[0], end = line[line.length - 1];
  const work = [...line];
  const up = top - end[1], m = Math.ceil(up / 1.2);
  for (let i = 1; i <= m; i++) work.push([end[0], end[1] + up * i / m]);
  const tip = work[work.length - 1];
  const r = Math.min(P.corner, top / 2 - 0.5, right - Math.max(tip[0], foot[0]) - 1);
  const back = [];
  const run = (a, b) => { const d = hyp(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / 1.5)); for (let i = 1; i <= k; i++) back.push([a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k]); };
  const arc = (cx, cy, a0) => { const k = Math.max(3, Math.ceil(r * 1.6 / 0.9)); for (let i = 1; i <= k; i++) { const a = a0 - Math.PI / 2 * i / k; back.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  run(tip, [right - r, top]);
  if (r > 0.3) arc(right - r, top - r, Math.PI / 2); else run([right - r, top], [right, top]);
  run([right, top - r], [right, r]);
  if (r > 0.3) arc(right - r, r, 0);
  const gripEnd = back.length;
  run([right - r, 0], foot); back.pop();
  const grip = [tip, ...back.slice(0, gripEnd)];
  const poly = [...work, ...back];

  // Grip hole in the middle of the body, made smaller if the taper needs the room.
  let hole = null, shrunk = false;
  if (P.hole > 0) {
    const cx = right - P.body / 2, cy = top / 2, taper = P.sides === 'none' ? 0 : P.taper;
    const room = Math.min(distLine(cx, cy, work) - Math.max(taper, 3) - 1.5, distLine(cx, cy, [...grip, foot]) - 5);
    const rad = Math.min(P.hole / 2, room); shrunk = rad < P.hole / 2 - 0.01;
    if (rad >= 3) {
      const k = Math.max(24, Math.ceil(rad * 6.283 / 1.2)); hole = { cx, cy, r: rad, pts: [] };
      for (let i = 0; i < k; i++) hole.pts.push([cx + rad * Math.cos(i / k * 2 * Math.PI), cy + rad * Math.sin(i / k * 2 * Math.PI)]);
    }
  }
  return { poly, work, grip, hole, shrunk, right, top, cross: crosses(poly) };
}

/** Thickness of the rib at a point, from its distance to the working edge and to the hand-held edges. */
function thickness(P) {
  const both = P.sides === 'both' ? 2 : 1, T = P.thick, E = P.sides === 'none' ? T : Math.min(P.edge, T), W = P.sides === 'none' ? 0 : P.taper;
  const c = Math.min(P.soft, (T - 0.6) / both);
  return {
    W: E < T ? W : 0, c,
    at: (dw, dg) => Math.min(T, W > 0 ? E + (T - E) * dw / W : T, dg < c ? T - both * (c - dg) : T)
  };
}

/** A watertight triangle mesh of the rib, lying flat with its thickness along z. */
export function ribMesh(o, P) {
  const f = thickness(P), pts = [], cell = new Map(), key = (x, y) => Math.floor(x) + ',' + Math.floor(y);
  const put = (x, y) => { pts.push([x, y]); const k = key(x, y); cell.has(k) ? cell.get(k).push(pts.length - 1) : cell.set(k, [pts.length - 1]); };
  const near = (x, y, d) => { // d <= 1
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cell.get(key(x + i, y + j)) || []) if (hyp(pts[q][0] - x, pts[q][1] - y) < d) return true;
    return false;
  };
  const isIn = (x, y) => inside(x, y, o.poly) && !(o.hole && inside(x, y, o.hole.pts));
  const holeLoop = o.hole && [...o.hole.pts, o.hole.pts[0]];
  const dGrip = (x, y) => Math.min(distLine(x, y, o.grip), holeLoop ? distLine(x, y, holeLoop) : Infinity);
  const both = P.sides === 'both' ? 2 : 1, height = (x, y) => f.at(distLine(x, y, o.work), f.c > 0.2 ? dGrip(x, y) : Infinity);
  // Around the outline, points wherever the thickness bends, so that a slope ends exactly where it should.
  const split = (a, b, ha, hb, deep) => {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = height(...m);
    if (deep > 5 || hyp(a[0] - b[0], a[1] - b[1]) < 0.1) return;
    if (Math.abs(h - (ha + hb) / 2) < 0.02) return;
    split(a, m, ha, h, deep + 1); put(...m); split(m, b, h, hb, deep + 1);
  };
  o.poly.forEach((p, i) => { put(...p); if (i >= o.work.length - 1) { const q = o.poly[(i + 1) % o.poly.length]; split(p, q, height(...p), height(...q), 0); } });
  o.hole?.pts.forEach(p => put(...p));

  // Points along the crease where a slope meets the flat face, so that the crease is crisp.
  const crease = (line, d, dist, gap) => {
    for (let i = 0; i < line.length; i++) {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], q = line[i];
      const g0 = Math.atan2(i ? q[1] - a[1] : b[1] - q[1], i ? q[0] - a[0] : b[0] - q[0]);
      let g1 = Math.atan2(i < line.length - 1 ? b[1] - q[1] : q[1] - a[1], i < line.length - 1 ? b[0] - q[0] : q[0] - a[0]);
      while (g1 - g0 > Math.PI) g1 -= 2 * Math.PI; while (g1 - g0 < -Math.PI) g1 += 2 * Math.PI;
      const k = Math.max(1, Math.ceil(Math.abs(g1 - g0) * d / 0.8));
      for (let j = 0; j <= k; j++) {
        const g = g0 + (g1 - g0) * j / k + -Math.PI / 2, x = q[0] + d * Math.cos(g), y = q[1] + d * Math.sin(g);
        if (!near(x, y, gap) && isIn(x, y) && dist(x, y) > d - 0.004) put(x, y);
      }
    }
  };
  // Where the slopes from two parts of the edge meet, the surface folds. Points along the fold keep it from crinkling.
  const G = Math.max(0.8, Math.min(1.2, f.W / 4)), e = extent(o.work), fill = [];
  if (f.W > 0.3) {
    const long = [0]; for (let i = 1; i < o.work.length; i++) long.push(long[i - 1] + hyp(o.work[i][0] - o.work[i - 1][0], o.work[i][1] - o.work[i - 1][1]));
    const at = (x, y) => { const n = nearest(x, y, o.work); return [x, y, n.d, long[n.i - 1] + n.t * (long[n.i] - long[n.i - 1])]; };
    const fold = (p, q) => {
      if (!p || !q || Math.min(p[2], q[2]) > f.W || Math.abs(p[3] - q[3]) < 3 * G || !isIn(p[0], p[1]) || !isIn(q[0], q[1])) return;
      for (let k = 0; k < 14; k++) { const m = at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); if (Math.abs(m[3] - p[3]) < Math.abs(m[3] - q[3])) p = m; else q = m; }
      if (Math.abs(p[3] - q[3]) > 0.3 && p[2] < f.W && !near(p[0], p[1], 0.3)) put(p[0], p[1]);
    };
    for (let i = 1; i < o.work.length - 1; i++) { // a fold starts right at a sharp corner
      const [a, q, b] = [o.work[i - 1], o.work[i], o.work[i + 1]], u = Math.atan2(q[1] - a[1], q[0] - a[0]), v = Math.atan2(b[1] - q[1], b[0] - q[0]);
      const turn = Math.atan2(Math.sin(v - u), Math.cos(v - u)); if (turn > -0.15) continue;
      const g = u + turn / 2 - Math.PI / 2, lean = Math.cos(turn / 2);
      for (let t = 0.3; t * lean < f.W && t < 2.5; t += 0.35) { const x = q[0] + t * Math.cos(g), y = q[1] + t * Math.sin(g); if (Math.abs(distLine(x, y, o.work) - t * lean) < 0.02 && isIn(x, y)) put(x, y); }
    }
    let above = [];
    for (let y = G / 2; y < o.top; y += G) {
      const now = [];
      for (let x = e.x0 - G / 2, i = 0; x < Math.min(o.right, e.x1 + f.W + G); x += G, i++) { const p = now[i] = at(x, y); fold(now[i - 1], p); fold(above[i], p); if (p[2] < f.W) fill.push(p); }
      above = now;
    }
    crease(o.work, f.W, (x, y) => distLine(x, y, o.work), 0.45);
  }
  if (f.c > 0.2) {
    const [x, y] = o.grip[o.grip.length - 1]; // the softening fades out around its end at the wheel
    for (const r of [f.c, f.c / 2]) for (let a = 0; a < 1.6; a += 0.2) { const q = [x - r * Math.cos(a), y + r * Math.sin(a)]; if (!near(...q, 0.08) && isIn(...q)) put(...q); }
    crease(o.grip, f.c, dGrip, 0.35);
    if (holeLoop) crease(holeLoop, f.c, dGrip, 0.35);
  }
  if (f.c > 0.2 && f.W > 0.3) { // where the softened top meets the taper
    const x0 = o.work[o.work.length - 1][0], T = P.thick, E = Math.min(P.edge, T);
    for (let d = 0.15; d < f.c + 0.05; d += 0.25) {
      const g = Math.min(d, f.c), y = o.top - g, under = x => E + (T - E) * distLine(x, y, o.work) / f.W < T - both * (f.c - g);
      for (let x = x0 + 0.01; x < o.right - 1; x += 1) {
        if (under(x) === under(x + 1)) continue;
        let a = x, b = x + 1; for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (under(m) === under(x)) a = m; else b = m; }
        if (isIn(a, y) && !near(a, y, 0.08)) put(a, y);
      }
    }
  }
  for (const [x, y] of fill) if (!near(x, y, 0.75) && isIn(x, y)) put(x, y);

  const D = new Delaunator(pts.flat());
  const tri = []; let sum = 0;
  for (let i = 0; i < D.triangles.length; i += 3) {
    let [a, b, c] = D.triangles.slice(i, i + 3); const A = pts[a], B = pts[b], C = pts[c];
    const s = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    if (Math.abs(s) < 1e-7 || !isIn((A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3)) continue;
    if (s < 0) [b, c] = [c, b];
    tri.push([a, b, c]); sum += Math.abs(s) / 2;
  }
  const want = Math.abs(area(o.poly)) - (o.hole ? Math.abs(area(o.hole.pts)) : 0);
  const h = pts.map(p => height(...p));
  const lo = P.sides === 'both' ? h.map(t => (P.thick - t) / 2) : h.map(() => 0), hi = h.map((t, i) => lo[i] + t);
  const v = [], T = (a, za, b, zb, c, zc) => v.push(pts[a][0], pts[a][1], za, pts[b][0], pts[b][1], zb, pts[c][0], pts[c][1], zc);
  const edges = new Map(); let vol = 0;
  for (const [a, b, c] of tri) {
    T(a, hi[a], b, hi[b], c, hi[c]); T(a, lo[a], c, lo[c], b, lo[b]);
    const [A, B, C] = [pts[a], pts[b], pts[c]];
    vol += ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) / 2 * (h[a] + h[b] + h[c]) / 3;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) edges.has(q + '_' + p) ? edges.delete(q + '_' + p) : edges.set(p + '_' + q, [p, q]);
  }
  for (const [p, q] of edges.values()) { T(p, lo[p], q, lo[q], q, hi[q]); T(p, lo[p], q, hi[q], p, hi[p]); }
  return { v: new Float32Array(v), height, ok: Math.abs(sum - want) < want * 0.004, volume: vol };
}

