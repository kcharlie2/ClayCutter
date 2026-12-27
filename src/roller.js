import cdt2d from 'cdt2d';
// The size of a roller, and the step that turns its flat ring into a tube.
const WALL = 1.5; // the least left around the hole, in mm

/**
 * What a roller measures, in mm, for a drawing of `size`. `error` says why it can't be made.
 * `repeat` is the part of the surface that comes back `times` around it, and `turns` how many
 * flats that part has. The pattern stands in `columns` around it and
 * `rows` along it, `pitch` and `rise` apart, over a height of `filled` between blank ends.
 * Every other column is `shift` higher. The `hole` is as wide as was `wanted`, or as there is room for.
 */
export function rollerSize(o, size) {
  const [along, across] = o.rollerAround === 'height' ? [size[1], size[0]] : size, whole = n => Math.max(1, Math.round(n));
  const asked = whole(o.rollerRepeat), rows = whole(o.rollerRows), part = asked > 1 ? o.rollerShift % 100 / 100 : 0;
  const columns = part ? asked + asked % 2 : asked; // or two columns alike would meet at the seam
  const pitch = along + o.rollerGap, rise = across + o.rollerRowGap, filled = rise * rows;
  const around = pitch * columns, radius = around / 2 / Math.PI, length = filled + 2 * o.rollerEnds;
  const core = radius - (o.rollerPattern === 'sunken' ? o.relief : 0), room = Math.floor(4 * (core - WALL)) / 2;
  const wanted = Math.round(2 * radius * o.rollerHole / 10) / 10, hole = room < 2 ? 0 : Math.min(wanted, room);
  const alike = part ? 2 : 1, repeat = { around: pitch * alike, columns: alike }, times = columns / alike;
  // Enough for a smooth surface, and to keep lines straight while this part is laid out as a ring.
  const smooth = Math.min(360, Math.max(90, Math.ceil(Math.PI / Math.acos(1 - Math.min(1, 0.004 / radius)))));
  const turns = Math.min(360, Math.max(Math.ceil(smooth / times), Math.ceil(2 * Math.PI / Math.sqrt(0.48 / (repeat.around / 2 / Math.PI + length)))));
  const error = core < WALL ? `This roller would be only ${radius > 0 ? +(2 * radius).toFixed(1) : 0} mm across. Use a larger size, more columns or more space between them.`
    : length < 3 ? 'This roller would be under 3 mm long. Use a larger size or more rows.'
      : Math.max(around, length) > 1000 ? `This roller would be ${Math.round(2 * radius)} mm across and ${Math.round(length)} mm long, which is too big. The size is that of one pattern, so make it smaller or use fewer rows and columns.` : '';
  return { around, asked, columns, rows, pitch, rise, filled, shift: part * rise, along, across, radius, length, repeat, times, turns, wanted, hole, error };
}

/**
 * The middle of every pattern on the unrolled surface, in mm from its middle, with y pointing up.
 * Several columns start half a pattern before the edge, so the two edges show the halves of one.
 * @param reach how far past the left and right edges to go on
 */
export function tiles({ around, columns, rows, pitch, rise, filled, shift, along, across }, reach = 0) {
  const out = [], first = columns > 1 ? 0 : 0.5, more = Math.ceil(reach / pitch) + 1;
  for (let i = -more; i <= columns + more; i++) {
    const x = (i + first) * pitch - around / 2, up = i % 2 ? shift : 0;
    if (Math.abs(x) - along / 2 >= around / 2 + reach) continue;
    for (let j = up ? -1 : 0; j < rows; j++) {
      const y = (j + 0.5) * rise - filled / 2 + up;
      if (Math.abs(y) - across / 2 < filled / 2 - 0.001) out.push({ x, y }); // or it lies past the end
    }
  }
  return out;
}

/** How much a ring made of `turns` straight edges is short of a circle at an angle: 1 at its corners. */
export function bulge(angle, turns) {
  const step = 2 * Math.PI / turns, off = angle - (Math.floor(angle / step) + 0.5) * step;
  return Math.cos(off) / Math.cos(step / 2);
}

/**
 * Stands a ring-shaped mesh up as a tube, `times` over. In the ring, the angle is the angle around the
 * part that repeats, the distance from the middle is the place along it, starting `extra` past an end, and the height is the distance
 * out from the hole. Triangles are first cut at every flat, so none reaches across the curve.
 * @param mesh { v: x, y, z of each corner, tri: three corners for each triangle }
 */
export function bend({ v, tri }, { length, extra, hole, repeat, times, turns }) {
  const points = [], ids = new Map(), turn = []; // turn: where a corner is around the roller, in flats
  for (let i = 0; i < v.length; i += 3) {
    points.push([v[i], v[i + 1], v[i + 2]]);
    let t = Math.atan2(v[i + 1], v[i]) * turns / (2 * Math.PI);
    if (Math.abs(t - Math.round(t)) < 1e-4) t = Math.round(t);
    turn.push(t < 0 ? t + turns : t >= turns ? t - turns : t);
  }
  // The point where the edge from a to b crosses flat k. Both triangles beside an edge get the same one.
  const crossing = (a, b, k) => {
    if (a > b) [a, b] = [b, a];
    k = ((k % turns) + turns) % turns;
    const key = `${a} ${b} ${k}`;
    if (!ids.has(key)) {
      const [p, q] = [points[a], points[b]], c = Math.cos(k * 2 * Math.PI / turns), s = Math.sin(k * 2 * Math.PI / turns);
      const dp = c * p[1] - s * p[0], dq = c * q[1] - s * q[0], u = dp / (dp - dq);
      ids.set(key, points.length); turn.push(k);
      points.push(p.map((x, i) => x + u * (q[i] - x)));
    }
    return ids.get(key);
  };
  const cut = []; // corners, each with how many times round the ring it was reached
  for (let i = 0; i < tri.length; i += 3) {
    const c = [tri[i], tri[i + 1], tri[i + 2]];
    if (hole === 0 && c.every(j => points[j][2] === 0)) continue; // the middle of a solid roller
    const t = c.map(j => { const d = turn[j] - turn[c[0]]; return turn[j] - (d > turns / 2 ? turns : d < -turns / 2 ? -turns : 0); });
    const lo = Math.floor(Math.min(...t)), hi = Math.max(lo + 1, Math.ceil(Math.max(...t)));
    // Walk around the triangle, noting every flat it crosses, then share the walk out over the flats.
    const walk = [];
    c.forEach((a, j) => {
      const b = c[(j + 1) % 3], ta = t[j], tb = t[(j + 1) % 3];
      walk.push([a, ta]);
      if (tb > ta) for (let k = Math.floor(ta) + 1; k < tb; k++) walk.push([crossing(a, b, k), k]);
      else for (let k = Math.ceil(ta) - 1; k > tb; k--) walk.push([crossing(a, b, k), k]);
    });
    for (let k = lo; k < hi; k++) {
      const part = walk.filter(w => w[1] >= k && w[1] <= k + 1).map(([id, at]) => [id, Math.round((at - turn[id]) / turns)]);
      for (let j = 2; j < part.length; j++) cut.push(part[0], part[j - 1], part[j]);
    }
  }
  // Around the tube, with corners that end up in the same place made one.
  const out = [], place = new Map(), known = new Map(), inner = repeat.around / 2 / Math.PI;
  const at = (i, round) => {
    round = ((round % times) + times) % times;
    const which = i * times + round;
    if (known.has(which)) return known.get(which);
    const [x, y, z] = points[i], up = inner + length + extra - Math.hypot(x, y) * bulge(Math.atan2(y, x), turns); // from the bottom end
    const r = hole / 2 + z, a = (turn[i] / turns + round) * 2 * Math.PI / times - Math.PI / 2, p = [r * Math.cos(a), r * Math.sin(a), up].map(n => Math.round(n * 1e4) / 1e4 + 0), key = p.join();
    if (!place.has(key)) { place.set(key, out.length / 3); out.push(...p); }
    known.set(which, place.get(key));
    return place.get(key);
  };
  const kept = [];
  for (let n = 0; n < times; n++) for (let i = 0; i < cut.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(j => at(cut[i + j][0], cut[i + j][1] + n));
    if (a !== b && b !== c && a !== c) kept.push(a, b, c);
  }
  return { v: out, tri: kept };
}

/** Saws a standing mesh off flat at the heights 0 and `length`, and closes the cuts. */
export function trim(mesh, length) {
  return saw(saw(mesh, 0, 1), length, -1);
}
// Keeps what lies above the height `at`, or below it when `way` is -1.
function saw({ v, tri }, at, way) {
  const out = [], place = new Map(), kept = [], rim = new Map();
  const put = (x, y, z) => {
    const p = [x, y, z].map(n => Math.round(n * 1e4) / 1e4 + 0), key = p.join();
    if (!place.has(key)) { place.set(key, out.length / 3); out.push(...p); }
    return place.get(key);
  };
  const over = i => (v[3 * i + 2] - at) * way > 0;
  const crossing = (a, b) => { // the same from either side
    if (a > b) [a, b] = [b, a];
    const u = (at - v[3 * a + 2]) / (v[3 * b + 2] - v[3 * a + 2]);
    return put(v[3 * a] + u * (v[3 * b] - v[3 * a]), v[3 * a + 1] + u * (v[3 * b + 1] - v[3 * a + 1]), at);
  };
  const add = (a, b, c) => { if (a !== b && b !== c && a !== c) kept.push(a, b, c); };
  for (let i = 0; i < tri.length; i += 3) {
    const t = [tri[i], tri[i + 1], tri[i + 2]], on = t.map(over), some = on.filter(Boolean).length;
    if (!some) continue;
    const part = [], ends = [];
    t.forEach((a, j) => {
      const b = t[(j + 1) % 3];
      if (on[j]) part.push(put(v[3 * a], v[3 * a + 1], v[3 * a + 2]));
      if (on[j] !== on[(j + 1) % 3]) { const c = crossing(a, b); part.push(c); ends[on[j] ? 0 : 1] = c; }
    });
    for (let j = 2; j < part.length; j++) add(part[0], part[j - 1], part[j]);
    const [p, q] = ends;
    if (some === 3 || p === q) continue;
    if (rim.has(`${q} ${p}`)) rim.delete(`${q} ${p}`); else rim.set(`${p} ${q}`, [p, q]); // two that run back over each other enclose nothing
  }
  const edges = [...rim.values()], ids = [...new Set(edges.flat())], index = new Map(ids.map((id, i) => [id, i])), flat = ids.map(i => [out[3 * i], out[3 * i + 1]]);
  for (const f of cdt2d(flat, edges.map(e => e.map(i => index.get(i))), { exterior: false })) {
    const [a, b, c] = f.map(i => flat[i]), left = (b[0] - a[0]) * (c[1] - a[1]) > (b[1] - a[1]) * (c[0] - a[0]);
    const [p, q, r] = f.map(i => ids[i]);
    if (left === way < 0) add(p, q, r); else add(p, r, q);
  }
  return { v: out, tri: kept };
}
