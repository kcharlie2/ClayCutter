// Balloon letters: a smooth surface that swells up from flat outlines like a filled foil
// balloon cut in half. It is widest where it sits on the bed, and the middle of every
// stroke reaches the same height, whether the stroke is wide or narrow.
//
// The height comes from a stretched membrane. Under an even load it sags where strokes
// are narrow, so its load is matched to the width of the stroke at each place, and then
// corrected until the middles are level. The result is a round section, with smooth joins
// and ends. `cap` levels off the places where strokes meet, which would rise above the rest.
import cdt2d from 'cdt2d';
import Delaunator from 'delaunator';
import Constrainautor from '@kninnug/constrainautor';

const U = 1000; // units per mm, as in geometry.js
const MOST = 32000; // points inside the outlines, about
const ROWS = [6, 12, 18, 24, 30, 36, 42, 49, 56, 63, 71].map(a => 1 - Math.cos(a * Math.PI / 180)); // distances from the edge, in half strokes, that rise evenly around the curve
const CORNER = 25 * Math.PI / 180;
const END = 1.8; // from the end of a stroke, in half strokes, where it starts to round off
const FIRST = 0.8, NEXT = 0.32, TURNS = 3; // how far the load is averaged, in half strokes, and how often it is corrected
const FINE = 0.2; // closest points, in steps
const LOAD = 0.97, cap = w => { const v = Math.max(w, 0) * LOAD; return v / (1 + v ** 12) ** (1 / 12); };

const areaOf = paths => paths.reduce((s, p) => s + p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + (a.X * b.Y - b.X * a.Y) / 2; }, 0), 0);
const lengthOf = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(a.X - b.X, a.Y - b.Y); }, 0);

const turnAt = (a, b, c) => { const v = Math.atan2(c.Y - b.Y, c.X - b.X) - Math.atan2(b.Y - a.Y, b.X - a.X); return Math.atan2(Math.sin(v), Math.cos(v)); };

/** Spaces points evenly along each outline, keeping its corners, so that the surface starts out regular. */
const even = (paths, step) => paths.map(p => {
  const n = p.length, corners = p.flatMap((b, i) => (Math.abs(turnAt(p[(i + n - 1) % n], b, p[(i + 1) % n])) > CORNER ? [i] : [])), out = [];
  if (!corners.length) corners.push(0);
  corners.forEach((c, i) => {
    const end = corners[i + 1] ?? corners[0] + n, run = Array.from({ length: end - c + 1 }, (_, k) => p[(c + k) % n]), at = [0];
    for (let k = 1; k < run.length; k++) at.push(at[k - 1] + Math.hypot(run[k].X - run[k - 1].X, run[k].Y - run[k - 1].Y));
    const total = at[at.length - 1], count = Math.max(corners.length < 3 ? 6 : 1, Math.round(total / step));
    for (let j = 0, k = 0; j < count; j++) {
      const d = total * j / count; while (at[k + 1] <= d) k++;
      const t = (d - at[k]) / (at[k + 1] - at[k] || 1);
      out.push({ X: Math.round(run[k].X + (run[k + 1].X - run[k].X) * t), Y: Math.round(run[k].Y + (run[k + 1].Y - run[k].Y) * t) });
    }
  });
  return out;
}).filter(p => p.length > 2);

/** Finds what is near a place, by squares. */
function squares(size) {
  const map = new Map(), at = v => Math.floor(v / size), key = (x, y) => x * 1e6 + y;
  return {
    put(x0, y0, x1, y1, item) { for (let x = at(x0); x <= at(x1); x++) for (let y = at(y0); y <= at(y1); y++) { const k = key(x, y), l = map.get(k); if (l) l.push(item); else map.set(k, [item]); } },
    /** Whether `test` accepts anything within r of (X, Y). */
    some(X, Y, r, test) { for (let x = at(X - r); x <= at(X + r); x++) for (let y = at(Y - r); y <= at(Y + r); y++) { const l = map.get(key(x, y)); if (l) for (const i of l) if (test(i)) return true; } return false; },
  };
}

/**
 * @param paths outlines counter-clockwise and holes clockwise, in whole units
 * @param puff 1 for half a circle across a typical stroke, less for flatter
 * @returns {{outline: object[][], points: {X, Y, z}[], triangles: number[][]}} the outline's points come first, at z = 0
 */
export function balloon(paths, puff) {
  const area = areaOf(paths), half = area / paths.reduce((s, p) => s + lengthOf(p), 0); // half a typical stroke
  const step = Math.max(half * 0.09, Math.sqrt(area / MOST));
  const outline = even(paths, step), points = [], edges = [], seen = new Map();
  for (const p of outline) {
    const n = p.map(q => { const key = `${q.X},${q.Y}`; let i = seen.get(key); if (i === undefined) { i = points.length; seen.set(key, i); points.push({ X: q.X, Y: q.Y, z: 0 }); } return i; });
    n.forEach((a, i) => { const b = n[(i + 1) % n.length]; if (a !== b) edges.push([a, b]); });
  }
  const rim = points.length;
  fill(outline, points, half, step);
  const triangles = connect(points, edges);
  const { w, stroke } = swell(points, triangles, rim, half / U), height = puff * stroke, full = cap(1);
  for (let i = rim; i < points.length; i++) points[i].z = Math.max(0.002, height * Math.sqrt(cap(w[i]) / full));
  return { outline, points, triangles };
}

const cross = (a, b, c) => (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
/** Triangles, counter-clockwise, over the inside of the edges, which run with the inside on their left. */
function connect(points, edges) {
  try {
    const d = Delaunator.from(points, q => q.X, q => q.Y), c = new Constrainautor(d);
    c.constrainAll(edges);
    const n = points.length, t = d.triangles, wall = new Set(edges.map(([a, b]) => a * n + b)), after = e => (e % 3 === 2 ? e - 2 : e + 1), inside = new Uint8Array(t.length / 3), todo = [], out = [];
    const ccw = cross(points[t[0]], points[t[1]], points[t[2]]) > 0; // the same for all of them
    const ends = e => (ccw ? [t[e], t[after(e)]] : [t[after(e)], t[e]]), key = e => { const [a, b] = ends(e); return a * n + b; };
    for (let e = 0; e < t.length; e++) if (wall.has(key(e)) && !inside[e / 3 | 0]) { inside[e / 3 | 0] = 1; todo.push(e / 3 | 0); }
    while (todo.length) { const f = todo.pop(); for (let e = 3 * f; e < 3 * f + 3; e++) { const o = d.halfedges[e]; if (o >= 0 && !wall.has(key(e)) && !inside[o / 3 | 0]) { inside[o / 3 | 0] = 1; todo.push(o / 3 | 0); } } }
    for (let f = 0; f < inside.length; f++) if (inside[f]) out.push(ccw ? [t[3 * f], t[3 * f + 1], t[3 * f + 2]] : [t[3 * f], t[3 * f + 2], t[3 * f + 1]]);
    return out;
  } catch { // slower, but takes anything
    return cdt2d(points.map(q => [q.X, q.Y]), edges, { exterior: false }).map(([a, b, c]) => (cross(points[a], points[b], points[c]) > 0 ? [a, b, c] : [a, c, b]));
  }
}

/** Adds the points inside: rows that follow the edge, the middle of each stroke, then an even pattern. */
function fill(outline, points, half, step) {
  const walls = squares(half * 0.5), near = squares(step), segments = [];
  for (const p of outline) p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], dx = b.X - a.X, dy = b.Y - a.Y, len = Math.hypot(dx, dy);
    if (!len) return;
    const s = { a, b, dx, dy, len }; segments.push(s);
    walls.put(Math.min(a.X, b.X), Math.min(a.Y, b.Y), Math.max(a.X, b.X), Math.max(a.Y, b.Y), s);
  });
  const clearOfWalls = (X, Y, d) => !walls.some(X, Y, d, ({ a, dx, dy, len }) => { const t = Math.max(0, Math.min(1, ((X - a.X) * dx + (Y - a.Y) * dy) / len / len)); return (X - a.X - t * dx) ** 2 + (Y - a.Y - t * dy) ** 2 < d * d; });
  let seed = 1;
  const add = (X, Y, room, middle = false) => {
    if (near.some(X, Y, room, q => (q.X - X) ** 2 + (q.Y - Y) ** 2 < room * room)) return;
    // A nudge too small to matter: perfectly regular points are slow to connect.
    seed = seed * 16807 % 2147483647; const q = { X: X + (seed % 997 / 997 - 0.5) * room * 0.05, Y: Y + (seed % 991 / 991 - 0.5) * room * 0.05, z: 0, middle }; near.put(X, Y, X, Y, q); points.push(q);
  };
  for (const q of points) near.put(q.X, q.Y, q.X, q.Y, q);

  // From each place on the edge, look straight in: half the way across is the middle.
  const reach = 3 * half, starts = [];
  let facing = false; // whether the last look met the other side of a stroke squarely, not its end
  const across = (X, Y, nx, ny) => {
    facing = false;
    for (let from = 0, stride = half * 0.5; from < reach; from += stride) {
      let hit = Infinity;
      walls.some(X + nx * (from + stride / 2), Y + ny * (from + stride / 2), stride / 2, ({ a, dx, dy, len }) => {
        const det = nx * dy - ny * dx; if (Math.abs(det) < 1e-9) return false;
        const t = ((a.X - X) * dy - (a.Y - Y) * dx) / det, s = ((a.X - X) * ny - (a.Y - Y) * nx) / det;
        if (t > half * 0.02 && s >= -1e-6 && s <= 1 + 1e-6) if (t < hit) { hit = t; facing = Math.abs(det) > 0.94 * len; }
        return false;
      });
      if (hit <= from + stride) return hit;
    }
    return reach;
  };
  for (const p of outline) {
    const row = []; let last = null;
    p.forEach((q, i) => {
      const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
      const u = Math.atan2(q.Y - a.Y, q.X - a.X), v = Math.atan2(b.Y - q.Y, b.X - q.X), turn = Math.atan2(Math.sin(v - u), Math.cos(v - u));
      if (turn > CORNER) { last = null; return; } // rows from either side meet at an outer corner
      const fan = turn < -CORNER ? Math.ceil(-turn / 0.16) : 0; // and spread around an inner one
      if (!fan && last && Math.hypot(q.X - last.X, q.Y - last.Y) < step * 0.45) return;
      last = q;
      for (let k = 0; k <= fan; k++) { const t = (fan ? u + turn * k / fan : u + turn / 2) + Math.PI / 2, nx = Math.cos(t), ny = Math.sin(t), w = across(q.X, q.Y, nx, ny) / 2; row.push({ X: q.X, Y: q.Y, nx, ny, r: Math.min(w, half * 1.5), half: facing ? w : 0 }); }
    });
    // Let the widths change only gently along the edge, so that the rows run smoothly.
    const slow = (s, o) => { s.r = Math.min(s.r, o.r + 0.12 * Math.hypot(s.X - o.X, s.Y - o.Y)); }, n = row.length;
    for (let i = 1; i < 2 * n; i++) slow(row[i % n], row[(i - 1) % n]);
    for (let i = 2 * n - 2; i >= 0; i--) slow(row[i % n], row[(i + 1) % n]);
    starts.push(row);
  }
  // Away from the edge, where rows are further apart, every other row starts between the places
  // of the one before, for evenly shaped triangles.
  const between = starts.map(row => row.map((s, i) => { const o = row[(i + 1) % row.length]; return Math.hypot(s.X - o.X, s.Y - o.Y) < step * 1.6 && s.nx * o.nx + s.ny * o.ny > 0.9 ? { X: (s.X + o.X) / 2, Y: (s.Y + o.Y) / 2, nx: (s.nx + o.nx) / 2, ny: (s.ny + o.ny) / 2, r: (s.r + o.r) / 2 } : s; }));
  ROWS.forEach((d, i) => { const gap = d - (ROWS[i - 1] ?? 0); starts.forEach((row, j) => row.forEach((s, k) => { if (i % 2 && gap * s.r > step * 0.45) s = between[j][k]; const X = s.X + s.nx * d * s.r, Y = s.Y + s.ny * d * s.r; if (clearOfWalls(X, Y, d * s.r * 0.97)) add(X, Y, Math.max(FINE * step, 0.5 * Math.min(gap * s.r, step * 0.8))); })); });
  for (const row of starts) for (const s of row) {
    const middle = s.half > 0 && s.r > Math.min(s.half, half * 1.5) * 0.97, r = middle ? s.half : s.r, X = s.X + s.nx * r, Y = s.Y + s.ny * r;
    // A place near the end of a stroke is not held to the full height, so that ends are round.
    if (!clearOfWalls(X, Y, r * 0.97)) continue;
    const held = middle && Math.min(across(X, Y, s.ny, -s.nx), across(X, Y, -s.ny, s.nx)) > END * r;
    add(X, Y, Math.min(0.28 * r, step * 0.6), held);
  }

  let low = Infinity, high = -Infinity;
  for (const { a } of segments) { low = Math.min(low, a.Y); high = Math.max(high, a.Y); }
  const rise = step * 0.866, rows = Array.from({ length: Math.ceil((high - low) / rise) }, () => []);
  for (const { a, b, dx, dy } of segments) for (let i = Math.max(0, Math.ceil((Math.min(a.Y, b.Y) - low) / rise - 0.5)); i < rows.length; i++) { const y = low + (i + 0.5) * rise; if (y >= Math.max(a.Y, b.Y)) break; rows[i].push(a.X + dx * (y - a.Y) / dy); }
  rows.forEach((xs, i) => {
    const y = low + (i + 0.5) * rise, shift = (i % 2) / 2; xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = (Math.ceil(xs[k] / step - shift) + shift) * step; x < xs[k + 1]; x += step) if (clearOfWalls(x, y, step * 0.5)) add(x, y, step * 0.72);
  });
}

/** The membrane's squared height `w`, near 1 along the middle of every stroke and 0 at the edge, and half the width of a typical `stroke` in mm. */
function swell(points, triangles, rim, half) {
  const n = points.length, hold = new Float64Array(n), mass = new Float64Array(n), links = Array.from({ length: n }, () => new Map());
  for (const t of triangles) {
    const [a, b, c] = t.map(i => points[i]), twice = (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
    if (!(twice > 0)) continue;
    for (let k = 0; k < 3; k++) { // the corner k faces the edge i-j
      const i = t[(k + 1) % 3], j = t[(k + 2) % 3], p = points[t[k]], q = points[i], r = points[j];
      const w = ((q.X - p.X) * (r.X - p.X) + (q.Y - p.Y) * (r.Y - p.Y)) / twice / 2;
      links[i].set(j, (links[i].get(j) || 0) + w); links[j].set(i, (links[j].get(i) || 0) + w);
      hold[i] += w; hold[j] += w; mass[t[k]] += twice / 6 / U / U;
    }
  }
  const from = new Int32Array(n + 1); links.forEach((l, i) => { from[i + 1] = from[i] + l.size; });
  const to = new Int32Array(from[n]), pull = new Float64Array(from[n]);
  links.forEach((l, i) => { let k = from[i]; for (const [j, w] of l) { to[k] = j; pull[k++] = w; } });
  /** Solves (stiffness + keep * mass) x = b, with x = 0 at the points before `first`. By conjugate gradients, from a guess if there is one. */
  function solve(b, keep, first, weight = pull, diag = hold, error = 1e-8, guess = null) {
    const x = guess ? guess.slice() : new Float64Array(n), r = new Float64Array(n), p = new Float64Array(n), Ap = new Float64Array(n), d = diag.map((v, i) => v + keep * mass[i] || 1);
    let rz = 0, goal = 0;
    for (let i = first; i < n; i++) {
      r[i] = b[i]; goal += b[i] * b[i] / d[i] * error;
      if (guess) { r[i] -= d[i] * x[i]; for (let k = from[i]; k < from[i + 1]; k++) r[i] += weight[k] * x[to[k]]; }
      p[i] = r[i] / d[i]; rz += r[i] * p[i];
    }
    for (let turn = 0; turn < 3000 && rz > goal; turn++) {
      let pAp = 0;
      for (let i = first; i < n; i++) { let s = 0; for (let k = from[i]; k < from[i + 1]; k++) s += weight[k] * p[to[k]]; Ap[i] = d[i] * p[i] - s; pAp += Ap[i] * p[i]; }
      if (!(pAp > 0)) break;
      const alpha = rz / pAp; let next = 0;
      for (let i = first; i < n; i++) { x[i] += alpha * p[i]; r[i] -= alpha * Ap[i]; next += r[i] * r[i] / d[i]; }
      const beta = next / rz; rz = next;
      for (let i = first; i < n; i++) p[i] = r[i] / d[i] + beta * p[i];
    }
    return x;
  }
  const flat = solve(mass, 0, rim), wide = new Float64Array(n);
  // Across a straight stroke 2 flat + slope^2 is the square of half its width, wherever it is measured.
  for (const t of triangles) {
    const [a, b, c] = t.map(i => points[i]), twice = (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
    if (!(twice > 0)) continue;
    const [f, g, h] = t.map(i => flat[i]), gx = (f * (b.Y - c.Y) + g * (c.Y - a.Y) + h * (a.Y - b.Y)) / twice * U, gy = (f * (c.X - b.X) + g * (a.X - c.X) + h * (b.X - a.X)) / twice * U;
    for (const i of t) wide[i] += (2 * flat[i] + gx * gx + gy * gy) * twice / 6 / U / U;
  }
  for (let i = 0; i < n; i++) wide[i] = Math.max(wide[i] / (mass[i] || 1), (half * 0.02) ** 2);
  // Half of the area is in strokes narrower than the typical one.
  const order = Array.from({ length: n - rim }, (_, i) => rim + i).sort((a, b) => wide[a] - wide[b]);
  let left = order.reduce((s, i) => s + mass[i], 0) / 2;
  const stroke = Math.sqrt(wide[order.find(i => (left -= mass[i]) <= 0)]);
  // An average over a part of the width of the stroke itself, so a wide stroke leaves a narrow
  // one beside it alone.
  const averager = (part, count) => {
    const near = new Float64Array(from[n]), sum = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let k = from[i]; k < from[i + 1]; k++) sum[i] += near[k] = part * part * Math.max(pull[k], 0) * Math.min(wide[i], wide[to[k]]);
    const spread = v => solve(v, 1, 0, near, sum, 1e-6), bottom = spread(count);
    return value => spread(count.map((v, i) => v * value(i))).map((v, i) => v / Math.max(bottom[i], 1e-30));
  };
  // The middle of strokes counts more than their corners.
  let load = averager(FIRST, mass.map((v, i) => v * flat[i] / wide[i]))(i => 2 / wide[i]), w;
  // Then see how high the middles get, and correct the load to bring them all to 1.
  const middles = mass.map((v, i) => (points[i].middle ? v : v * 0.02)), any = points.some(q => q.middle);
  const average = averager(NEXT, middles);
  for (let turn = 0; ; turn++) {
    w = solve(mass.map((v, i) => v * load[i]), 0, rim, pull, hold, turn === TURNS ? 1e-10 : 1e-7, w);
    if (turn === TURNS || !any) return { w, stroke };
    const fix = average(i => (points[i].middle ? 1 / Math.max(w[i], 0.05) : 1));
    load = load.map((v, i) => v * Math.min(2, Math.max(0.5, fix[i])));
  }
}
