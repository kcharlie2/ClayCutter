// Finds lines that could be the working edge in a drawing: an SVG, or a picture of a drawn line or a pot.
// Every line comes back as points with y up. `foot` is the radius at its first point where that is known.
import { readSvg } from '../read-svg.js';
import { extent, length } from './line.js';

const hyp = Math.hypot;

/** Joins open lines whose ends touch, as many drawing apps save a curve in parts. */
function join(open, gap) {
  const todo = open.map(p => [...p]), out = [];
  const near = (a, b) => hyp(a[0] - b[0], a[1] - b[1]) <= gap;
  while (todo.length) {
    let cur = todo.shift();
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < todo.length; i++) {
        const q = todo[i], a = cur[0], b = cur[cur.length - 1], c = q[0], d = q[q.length - 1];
        if (near(b, c)) cur = [...cur, ...q.slice(1)];
        else if (near(b, d)) cur = [...cur, ...q.slice(0, -1).reverse()];
        else if (near(a, d)) cur = [...q, ...cur.slice(1)];
        else if (near(a, c)) cur = [...q.slice(1).reverse(), ...cur];
        else continue;
        todo.splice(i, 1); again = true; break;
      }
    }
    out.push(cur);
  }
  return out;
}

/** The right and left walls of a closed outline, each from its lowest to its highest point, seen as a right wall. */
export function walls(pts) {
  const e = extent(pts), mid = (e.x0 + e.x1) / 2, slack = (e.y1 - e.y0) * 0.004;
  const right = p => {
    let a = -1, b = -1;
    p.forEach(([x, y], i) => {
      if (y < e.y0 + slack && (a < 0 || x > p[a][0])) a = i;
      if (y > e.y1 - slack && (b < 0 || x > p[b][0])) b = i;
    });
    const go = d => { const out = []; for (let i = a; ; i = (i + d + p.length) % p.length) { out.push(p[i]); if (i === b) return out; } };
    const mean = q => { let s = 0; for (let i = 1; i < q.length; i++) s += (q[i][0] + q[i - 1][0]) / 2 * hyp(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); return s / (length(q) || 1); };
    const [u, v] = [go(1), go(-1)];
    return mean(u) > mean(v) ? u : v;
  };
  const r = right(pts), l = right(pts.map(([x, y]) => [2 * mid - x, y]));
  return [r, l].filter(q => q.length > 1).map(q => ({ pts: q, foot: q[0][0] - mid }));
}

/** @returns {{lines: {pts, foot?}[], real: boolean, notes: string[]}} longest first; real: the sizes are in mm */
export function linesFromSvg(text) {
  const { items, unit, warnings } = readSvg(text);
  const subs = items.flatMap(i => i.subs).map(s => ({ closed: s.closed, pts: s.pts.map(([x, y]) => [x * unit, -y * unit]) }));
  const all = extent(subs.flatMap(s => s.pts)), size = Math.max(all.x1 - all.x0, all.y1 - all.y0);
  const framed = s => { const e = extent(s.pts); return s.closed && subs.length > 1 && s.pts.length <= 5 && e.x1 - e.x0 > 0.98 * (all.x1 - all.x0) && e.y1 - e.y0 > 0.98 * (all.y1 - all.y0); };
  const use = subs.filter(s => !framed(s)); // a rectangle around everything is a page border
  const found = [
    ...join(use.filter(s => !s.closed).map(s => s.pts), size * 0.003).map(pts => {
      const a = pts[0], b = pts[pts.length - 1];
      return pts.length > 3 && hyp(a[0] - b[0], a[1] - b[1]) < size * 0.003 ? { size: length(pts) / 2, lines: walls(pts.slice(1)) } : { size: length(pts), lines: [{ pts }] };
    }),
    ...use.filter(s => s.closed).map(s => ({ size: length(s.pts) / 2, lines: walls(s.pts) })),
  ].sort((a, b) => b.size - a.size).filter((f, i, l) => f.size > l[0].size * 0.05);
  const lines = found.flatMap(f => f.lines).slice(0, 12);
  if (!lines.length) throw Error('No line was found in this drawing.');
  return { lines, real: /<svg[^>]*\swidth\s*=\s*["']\s*[\d.]+\s*(mm|cm|in)\b/i.test(text), notes: warnings };
}

// ---------- pictures ----------
/** The brightness that best splits a picture into dark and light (Otsu's method). */
function middleOf(gray) {
  const count = new Float64Array(256); for (const v of gray) count[Math.min(255, Math.round(v))]++;
  let sum = 0; count.forEach((n, v) => { sum += n * v; });
  let below = 0, sumBelow = 0, best = -1, from = 128, to = 128;
  for (let v = 0; v < 255; v++) {
    below += count[v]; sumBelow += v * count[v];
    const above = gray.length - below; if (!below || !above) continue;
    const gap = sumBelow / below - (sum - sumBelow) / above, score = below * above * gap * gap;
    if (score > best * (1 + 1e-9)) { best = score; from = to = v; } else if (score >= best * (1 - 1e-9)) to = v;
  }
  return (from + to + 1) / 2;
}

/** Brightness relative to the paper around each spot, so shadows on a photo don't count as ink. */
function evenLight(gray, w, h) {
  const size = Math.max(8, Math.round(Math.max(w, h) / 24)), cols = Math.ceil(w / size), rows = Math.ceil(h / size);
  let paper = new Float32Array(cols * rows);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const b = Math.floor(y / size) * cols + Math.floor(x / size); paper[b] = Math.max(paper[b], gray[y * w + x]); }
  const over = f => paper.map((_, i) => { const x = i % cols, y = Math.floor(i / cols), l = []; for (let v = Math.max(0, y - 1); v <= Math.min(rows - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(cols - 1, x + 1); u++) l.push(paper[v * cols + u]); return f(l); });
  paper = over(l => Math.max(...l)); paper = over(l => l.reduce((a, b) => a + b) / l.length);
  return Float32Array.from(gray, (v, i) => {
    const x = Math.min(Math.max((i % w + 0.5) / size - 0.5, 0), cols - 1), y = Math.min(Math.max((Math.floor(i / w) + 0.5) / size - 0.5, 0), rows - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, cols - 1), y1 = Math.min(y0 + 1, rows - 1), u = x - x0, t = y - y0;
    const p = (paper[y0 * cols + x0] * (1 - u) + paper[y0 * cols + x1] * u) * (1 - t) + (paper[y1 * cols + x0] * (1 - u) + paper[y1 * cols + x1] * u) * t;
    return Math.min(255, v / Math.max(p, 1) * 245);
  });
}

/** The connected blob of ink that reaches furthest, as a list of pixels. */
function largest(ink, w, h) {
  const seen = new Uint8Array(ink.length); let best = null;
  for (let s = 0; s < ink.length; s++) {
    if (!ink[s] || seen[s]) continue;
    const list = [s]; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < list.length; k++) {
      const x = list[k] % w, y = (list[k] - x) / w;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const n = v * w + u; if (ink[n] && !seen[n]) { seen[n] = 1; list.push(n); } }
    }
    const reach = hyp(x1 - x0, y1 - y0), sides = (x0 === 0) + (y0 === 0) + (x1 === w - 1) + (y1 === h - 1);
    if (!best || reach > best.reach) best = { list, reach, sides, box: (x1 - x0 + 1) * (y1 - y0 + 1) };
  }
  return best;
}

/** Distances through a blob from one pixel, and the pixel furthest away. */
function flood(on, from, w, h) {
  const dist = new Int32Array(on.length).fill(-1), buckets = Array.from({ length: 8 }, () => []);
  let far = from, left = 1; buckets[0].push([from, 0]);
  for (let d = 0; left; d++) {
    const b = buckets[d % 8]; buckets[d % 8] = [];
    for (const [i, at] of b) {
      left--; if (dist[i] >= 0) continue;
      dist[i] = at; far = i; const x = i % w, y = (i - x) / w;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const n = v * w + u; if (on[n] && dist[n] < 0) { const next = at + (u === x || v === y ? 5 : 7); buckets[next % 8].push([n, next]); left++; }
      }
    }
  }
  return { dist, far };
}

/** Both walls of a solid shape, from the outermost pixel in each row. */
function silhouette(on, w, h) {
  const r = [], l = [];
  for (let y = h - 1; y >= 0; y--) { let a = -1, b = -1; for (let x = 0; x < w; x++) if (on[y * w + x]) { if (a < 0) a = x; b = x; } if (a >= 0) { l.push([a, -y]); r.push([b + 1, -y]); } }
  const mid = (Math.min(...l.map(p => p[0])) + Math.max(...r.map(p => p[0]))) / 2;
  return [{ pts: r, foot: r[0][0] - mid }, { pts: l.map(([x, y]) => [2 * mid - x, y]), foot: mid - l[0][0] }];
}

/** A line drawn by hand or on screen, or the side view of a pot, from brightness row by row. */
export function linesFromPicture({ gray, width: w, height: h }) {
  let edge = 0, dark = 0; const cut = middleOf(gray);
  for (let i = 0; i < gray.length; i++) { const x = i % w; if (!x || x === w - 1 || i < w || i >= w * (h - 1)) { edge++; if (gray[i] < cut) dark++; } }
  const light = dark > edge * 0.6 ? gray.map(v => 255 - v) : gray, split = dark > edge * 0.6 ? 255 - cut : cut;
  const range = light.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [255, 0]);
  if (range[1] - range[0] < 25) throw Error('No line was found in this picture. Use one with a dark line on a light background.');

  const solid = largest(Uint8Array.from(light, v => (v < split ? 1 : 0)), w, h);
  const mask = list => { const m = new Uint8Array(w * h); for (const i of list) m[i] = 1; return m; };
  if (solid && solid.list.length > solid.box * 0.3 && solid.sides < 3 && solid.reach > 0.2 * Math.max(w, h) && solid.list.length > 0.02 * w * h) return { lines: silhouette(mask(solid.list), w, h), real: false, notes: [] };

  const flat = evenLight(light, w, h), at = Math.min(middleOf(flat), 215), blob = largest(Uint8Array.from(flat, v => (v < at ? 1 : 0)), w, h);
  if (!blob || blob.reach < 0.1 * Math.max(w, h)) throw Error('No line was found in this picture. Use one with a dark line on a light background.');
  const on = mask(blob.list);
  // A closed outline encloses far more than its own ink: use its outside.
  const out = new Uint8Array(w * h), q = [];
  const visit = i => { if (!on[i] && !out[i]) { out[i] = 1; q.push(i); } };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); } for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  for (let k = 0; k < q.length; k++) { const i = q[k], x = i % w; if (x) visit(i - 1); if (x < w - 1) visit(i + 1); if (i >= w) visit(i - w); if (i < w * (h - 1)) visit(i + w); }
  let held = 0; for (let i = 0; i < out.length; i++) if (!out[i] && !on[i]) held++;
  if (held > 3 * blob.list.length) return { lines: silhouette(out.map(v => 1 - v), w, h), real: false, notes: [] };

  // An open line: the longest way through its ink, moved to the middle of the stroke.
  const a = flood(on, blob.list[0], w, h).far, { dist, far } = flood(on, a, w, h), way = [far];
  for (let i = far; i !== a;) { const x = i % w, y = (i - x) / w; let best = i; for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { const n = v * w + u; if (dist[n] >= 0 && dist[n] < dist[best]) best = n; } if (best === i) break; way.push(i = best); }
  const pen = Math.max(2, Math.ceil(blob.list.length / way.length * 0.8)), pts = [];
  for (let k = 0; k < way.length; k += 2) {
    const x = way[k] % w, y = (way[k] - x) / w; let sx = 0, sy = 0, n = 0;
    for (let v = Math.max(0, y - pen); v <= Math.min(h - 1, y + pen); v++) for (let u = Math.max(0, x - pen); u <= Math.min(w - 1, x + pen); u++) if (on[v * w + u] && hyp(u - x, v - y) <= pen) { sx += u; sy += v; n++; }
    pts.push([sx / n, -sy / n]);
  }
  if (pts.length < 8) throw Error('The line in this picture is too short to use.');
  return { lines: [{ pts }], real: false, notes: [] };
}
