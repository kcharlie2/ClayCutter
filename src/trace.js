// Turns a picture into an SVG of filled shapes: everything darker than a cutoff
// becomes ink. It works on brightness only, one number from 0 to 255 per pixel.

/** The brightness that best splits a picture into dark and light (Otsu's method). */
export function autoCutoff(gray) {
  const count = new Float64Array(256); for (const v of gray) count[v]++;
  let sum = 0; count.forEach((n, v) => { sum += n * v; });
  let below = 0, sumBelow = 0, best = -1, from = 128, to = 128;
  for (let v = 0; v < 255; v++) {
    below += count[v]; sumBelow += v * count[v];
    const above = gray.length - below;
    if (!below || !above) continue;
    const gap = sumBelow / below - (sum - sumBelow) / above, score = below * above * gap * gap;
    if (score > best * (1 + 1e-9)) { best = score; from = to = v; } else if (score >= best * (1 - 1e-9)) to = v; // a flat stretch: take its middle
  }
  return (from + to + 1) / 2;
}

// Evens out shadows: brightness is taken relative to the paper around each spot.
function evenLight(gray, w, h) {
  const size = Math.max(8, Math.round(Math.max(w, h) / 24)), cols = Math.ceil(w / size), rows = Math.ceil(h / size);
  const blocks = (fn) => Float32Array.from({ length: cols * rows }, (_, i) => fn(i % cols, Math.floor(i / cols)));
  const around = (from, x, y, r) => { const l = []; for (let j = Math.max(0, y - r); j <= Math.min(rows - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(cols - 1, x + r); i++) l.push(from[j * cols + i]); return l; };
  let paper = blocks((x, y) => {
    const l = [];
    for (let j = y * size; j < Math.min(h, (y + 1) * size); j += 2) for (let i = x * size; i < Math.min(w, (x + 1) * size); i += 2) l.push(gray[j * w + i]);
    return l.sort((a, b) => a - b)[Math.floor(l.length * 0.9)];
  });
  const bright = paper; paper = blocks((x, y) => Math.max(...around(bright, x, y, 1))); // reach over dark strokes
  const lit = paper; paper = blocks((x, y) => { const l = around(lit, x, y, 1); return l.reduce((a, b) => a + b) / l.length; });
  return gray.map((v, i) => {
    const x = Math.min(Math.max((i % w + 0.5) / size - 0.5, 0), cols - 1), y = Math.min(Math.max((Math.floor(i / w) + 0.5) / size - 0.5, 0), rows - 1);
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(x0 + 1, cols - 1), y1 = Math.min(y0 + 1, rows - 1), u = x - x0, t = y - y0;
    const p = (paper[y0 * cols + x0] * (1 - u) + paper[y0 * cols + x1] * u) * (1 - t) + (paper[y1 * cols + x0] * (1 - u) + paper[y1 * cols + x1] * u) * t;
    return Math.min(255, v / Math.max(p, 1) * 245);
  });
}

// A light blur, so that single pixels do not show as steps.
function soften(gray, w, h) {
  const across = new Float32Array(gray.length), out = new Float32Array(gray.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; across[i] = (gray[x ? i - 1 : i] + 2 * gray[i] + gray[x < w - 1 ? i + 1 : i]) / 4; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; out[i] = (across[y ? i - w : i] + 2 * across[i] + across[y < h - 1 ? i + w : i]) / 4; }
  return out;
}

// The closed outlines around everything darker than `cut`, placed between pixels by brightness.
function outlines(gray, w, h, cut) {
  const W = w + 2, H = h + 2, paper = cut + 128; // a border of paper closes shapes that reach the edge
  const at = (x, y) => (x && y && x <= w && y <= h ? gray[(y - 1) * w + x - 1] : paper);
  // Each crossing sits on the line from one pixel to the next: right of it (even) or below it (odd).
  const next = new Int32Array(2 * W * H).fill(-1);
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const v = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], ink = v.map(b => b < cut), i = y * W + x;
    const sides = [2 * i, 2 * (i + 1) + 1, 2 * (i + W), 2 * i + 1], turns = [0, 1, 2, 3].filter(k => ink[k] !== ink[(k + 1) % 4]);
    if (!turns.length) continue;
    const joined = turns.length === 4 && (v[0] + v[1] + v[2] + v[3]) / 4 < cut; // two dark corners that touch in the middle
    turns.forEach((k, n) => { if (!ink[k]) next[sides[k]] = sides[turns[(n + (joined ? turns.length - 1 : 1)) % turns.length]]; });
  }
  const point = e => {
    const i = e >> 1, x = i % W, y = Math.floor(i / W), a = at(x, y), b = e & 1 ? at(x, y + 1) : at(x + 1, y), t = (cut - a) / (b - a);
    return e & 1 ? [x - 0.5, y + t - 0.5] : [x + t - 0.5, y - 0.5];
  };
  const found = [];
  for (let e = 0; e < next.length; e++) {
    if (next[e] < 0) continue;
    const pts = [];
    for (let k = e; next[k] >= 0;) { pts.push(point(k)); const n = next[k]; next[k] = -1; k = n; }
    found.push(pts);
  }
  return found;
}

// Drops the points of a closed outline that lie within `slack` of the lines between the others.
function simplify(pts, slack) {
  let far = 0, most = 0;
  pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > most) { most = d; far = i; } });
  const ring = [...pts, pts[0]], keep = new Uint8Array(ring.length); keep[0] = keep[far] = 1;
  const todo = [[0, far], [far, ring.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [ax, ay] = ring[a], dx = ring[b][0] - ax, dy = ring[b][1] - ay, len = Math.hypot(dx, dy) || 1;
    let worst = slack, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((ring[i][0] - ax) * dy - (ring[i][1] - ay) * dx) / len; if (d > worst) { worst = d; at = i; } }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const areaOf = pts => Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y; }, 0)) / 2;
const MOST = 1500; // outlines; more than this is a photo or noise, and would take minutes to build

/**
 * @param picture {{gray: Uint8Array, width: number, height: number, scale?: number}} brightness row by row.
 *   `scale` is how many pixels of the original picture one of these stands for.
 * @param o cutoff: 0 to 100, where more takes in fainter marks, or null to choose it; speck: the smallest spot to keep, in % of the longest side;
 *   swap: light parts become ink, or null to choose it; even: even out shadows
 * @returns {{svg: string, cutoff: number, swap: boolean}} the drawing, and the values that were used
 */
export function trace({ gray, width: w, height: h, scale = 1 }, { cutoff = null, speck = 0.5, swap = null, even = false } = {}) {
  const flat = even ? evenLight(gray, w, h) : gray, middle = autoCutoff(flat);
  if (swap === null) { // a picture with a dark background has light ink
    let dark = 0, all = 0;
    for (let i = 0; i < flat.length; i++) { const x = i % w, y = Math.floor(i / w); if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { all++; if (flat[i] < middle) dark++; } }
    swap = dark > all * 0.6;
  }
  const cut = cutoff === null ? (swap ? 255 - middle : middle) : Math.min(Math.max(cutoff * 2.55, 0.5), 254.5);
  // An enlarged picture is softened by about half of one of its own pixels.
  let soft = swap ? flat.map(v => 255 - v) : flat;
  for (let i = Math.min(40, Math.max(1, Math.round(0.5 / scale ** 2))); i > 0; i--) soft = soften(soft, w, h);
  const least = Math.max(4, Math.PI / 4 * (speck / 100 * Math.max(w, h)) ** 2);
  const shapes = outlines(soft, w, h, cut).filter(p => areaOf(p) >= least);
  if (!shapes.length) throw Error('No shapes were found in this image. Try a different cutoff, or an image with more contrast.');
  if (shapes.length > MOST) throw Error(`This image has too much fine detail (${shapes.length} outlines). Raise “Ignore spots smaller than”, or use a simpler image.`);
  const n = v => +(v * scale).toFixed(2);
  const d = shapes.map(p => 'M' + simplify(p, 0.3).map(([x, y]) => `${n(x)} ${n(y)}`).join('L') + 'Z').join('');
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${n(w)} ${n(h)}"><path fill-rule="evenodd" d="${d}"/></svg>`,
    cutoff: cut / 2.55, swap,
  };
}
