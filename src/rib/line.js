// The working edge: a line made of straight and curved pieces, and turning drawn lines into one.
// Units are millimetres. x = distance from the pot's centre, y = height above the wheel.
// A line is a list of nodes from the foot up: {x, y, s, k}
//   s: 1 = the line flows smoothly through the node, 0 = corner
//   k: the piece after this node, 'c' = curve, 'l' = straight

export const STEP = 0.6;
const hyp = Math.hypot;

function tangents(n) {
  const last = n.length - 1;
  const dir = i => { const a = n[i], b = n[i + 1], d = hyp(b.x - a.x, b.y - a.y) || 1e-9; return [(b.x - a.x) / d, (b.y - a.y) / d, d]; };
  const mid = n.map((p, i) => {
    if (i === 0 || i === last || !p.s) return null;
    const a = dir(i - 1), b = dir(i), la = n[i - 1].k === 'l', lb = p.k === 'l';
    if (la && lb) return null;
    if (la) return a;
    if (lb) return b;
    const w = a[2] + b[2];
    return [(a[0] * b[2] + b[0] * a[2]) / w, (a[1] * b[2] + b[1] * a[2]) / w];
  });
  return i => { // tangents at both ends of piece i
    const c = dir(i); let a = mid[i], b = mid[i + 1];
    if (!a && !b) return [c, c, c[2]];
    if (!a) a = [2 * c[0] - b[0], 2 * c[1] - b[1]];
    if (!b) b = [2 * c[0] - a[0], 2 * c[1] - a[1]];
    return [a, b, c[2]];
  };
}

/** Points along piece i, first end included, last end left out. */
function piece(n, i, tan) {
  const a = n[i], b = n[i + 1], d = hyp(b.x - a.x, b.y - a.y), out = [];
  const m = Math.max(1, Math.ceil(d / STEP * (a.k === 'l' ? 1 : 1.15)));
  const [ta, tb] = a.k === 'l' ? [] : tan(i);
  for (let j = 0; j < m; j++) {
    const t = j / m, u = 1 - t;
    if (a.k === 'l') { out.push([a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t]); continue; }
    const h = d / 3;
    const x1 = a.x + ta[0] * h, y1 = a.y + ta[1] * h, x2 = b.x - tb[0] * h, y2 = b.y - tb[1] * h;
    out.push([
      u * u * u * a.x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * b.x,
      u * u * u * a.y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * b.y]);
  }
  return out;
}

export function pieces(nodes) {
  const tan = tangents(nodes), out = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const e = nodes[i + 1];
    out.push([...piece(nodes, i, tan), [e.x, e.y]]);
  }
  return out;
}

/** The whole line as closely spaced points, kept above the wheel and off the centre line. */
export function sample(nodes) {
  const out = [];
  for (const p of pieces(nodes)) for (const [x, y] of p) {
    const q = [Math.max(0.5, x), Math.max(0, y)], l = out[out.length - 1];
    if (!l || hyp(q[0] - l[0], q[1] - l[1]) > 0.02) out.push(q);
  }
  return out;
}

export function distSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)) : 0;
  return hyp(px - a[0] - t * dx, py - a[1] - t * dy);
}
/** The nearest place on a line: its distance d, and how far (t, 0 to 1) along the piece that ends at point i. */
export function nearest(px, py, line) { // runs many thousands of times per rib, so it avoids square roots
  let m = Infinity, at = 1, along = 0, ax = line[0][0], ay = line[0][1];
  for (let i = 1; i < line.length; i++) {
    const bx = line[i][0], by = line[i][1], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - ax - t * dx, ey = py - ay - t * dy, q = ex * ex + ey * ey;
    if (q < m) { m = q; at = i; along = t; }
    ax = bx; ay = by;
  }
  return { d: Math.sqrt(m), i: at, t: along };
}
export const distLine = (x, y, line) => nearest(x, y, line).d;
export const length = p => p.reduce((s, q, i) => i ? s + hyp(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);

export function resample(p, n) {
  const total = length(p), out = [p[0]]; let acc = 0, want = total / n;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1], b = p[i], d = hyp(b[0] - a[0], b[1] - a[1]);
    while (d && acc + d >= want && out.length < n) {
      const t = (want - acc) / d; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); want += total / n;
    }
    acc += d;
  }
  out.push(p[p.length - 1]);
  return out;
}

export function smooth(p, passes) {
  for (let k = 0; k < passes; k++) p = p.map((q, i) => i && i < p.length - 1
    ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q);
  return p;
}

/** Turn a dense drawn or uploaded line into a few editable nodes that follow it within tol. */
export function fit(points, tol, cornerDeg = 40) {
  const p = resample(points, 600), n = p.length - 1, W = 6;
  const turn = p.map((q, i) => {
    if (i < W || i > n - W) return 0;
    const a = p[i - W], b = p[i + W];
    const d = Math.atan2(b[1] - q[1], b[0] - q[0]) - Math.atan2(q[1] - a[1], q[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  });
  const corner = new Set();
  turn.forEach((t, i) => { if (t > cornerDeg * Math.PI / 180 && t >= Math.max(...turn.slice(Math.max(0, i - W), i + W + 1)) && !corner.has(i - 1)) corner.add(i); });
  let idx = [0, ...corner, n].sort((a, b) => a - b), nodes;
  for (let pass = 0; pass < 14; pass++) {
    nodes = idx.map((i, j) => {
      const e = idx[j + 1]; let k = 'c';
      if (e && e - i > n * 0.08) {
        let m = 0; for (let q = i; q <= e; q++) m = Math.max(m, distSeg(p[q][0], p[q][1], p[i], p[e]));
        if (m < tol * 0.6) k = 'l';
      }
      return { x: p[i][0], y: p[i][1], s: corner.has(i) ? 0 : 1, k };
    });
    const pcs = pieces(nodes), add = [];
    for (let j = 0; j < idx.length - 1; j++) {
      if (nodes[j].k === 'l') continue;
      let m = tol, at = -1;
      for (let q = idx[j] + 3; q <= idx[j + 1] - 3; q++) { const d = distLine(p[q][0], p[q][1], pcs[j]); if (d > m) { m = d; at = q; } }
      if (at > 0) add.push(at);
    }
    if (!add.length || idx.length > 40) break;
    idx = [...idx, ...add].sort((a, b) => a - b);
  }
  return nodes;
}

/** Stand a line on the wheel: foot first, lowest point at 0, foot at radius r. */
export function settle(nodes, footR) {
  let n = nodes.map(p => ({ ...p }));
  if (n[0].y > n[n.length - 1].y) n = reverse(n);
  const low = Math.min(...n.map(p => p.y)), dx = footR - n[0].x;
  n.forEach(p => { p.y -= low; p.x += dx; });
  n[0].y = 0;
  const left = Math.min(...n.map(p => p.x));
  if (left < 4) n.forEach(p => { p.x += 4 - left; });
  return n;
}
export function reverse(n) {
  return n.map((p, i) => ({ ...p, k: i ? n[i - 1].k : 'c' })).reverse();
}
export const extent = line => {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1 };
};

/** Heights at which the line turns back down, where a rib cannot follow it. */
export function doublesBack(line) {
  let top = 0;
  for (const [, y] of line) { if (y < top - 0.6) return top; top = Math.max(top, y); }
  return null;
}
