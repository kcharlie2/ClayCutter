// The size of a roller, and the step that turns its flat ring into a tube.
const WALL = 1.5; // the least left around the hole, in mm

/** What a roller measures, in mm, for a drawing of `size`. `error` says why it can't be made. `times` is how often the pattern goes around, and `turns` how many flats the surface has. */
export function rollerSize(o, size) {
  const [along, across] = o.rollerAround === 'height' ? [size[1], size[0]] : size, times = Math.max(1, Math.round(o.rollerRepeat));
  const around = (along + o.rollerGap) * times, radius = around / 2 / Math.PI, length = across + 2 * o.rollerEnds;
  const core = radius - (o.rollerPattern === 'sunken' ? o.relief : 0), room = Math.floor(4 * (core - WALL)) / 2;
  const turns = Math.min(360, Math.max(90, Math.ceil(Math.PI / Math.acos(1 - Math.min(1, 0.004 / radius)))));
  const error = core < WALL ? `This roller would be only ${radius > 0 ? +(2 * radius).toFixed(1) : 0} mm across. Use a larger size, more times around or more blank space.`
    : length < 3 ? 'This roller would be under 3 mm long. Use a larger size or more blank space at the ends.' : '';
  return { around, times, radius, length, turns, hole: room < 2 ? 0 : Math.min(o.rollerHole, room), error };
}

/**
 * Stands a ring-shaped mesh up as a tube. In the ring, the angle is the angle around the
 * roller, the distance from the middle is the place along it, and the height is the distance
 * out from the hole. Triangles are first cut at every flat, so none reaches across the curve.
 * @param mesh { v: x, y, z of each corner, tri: three corners for each triangle }
 */
export function bend({ v, tri }, { radius, length, hole, turns }) {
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
  const cut = [];
  for (let i = 0; i < tri.length; i += 3) {
    const c = [tri[i], tri[i + 1], tri[i + 2]];
    if (hole === 0 && c.every(j => points[j][2] === 0)) continue; // the middle of a solid roller
    const t = c.map(j => { const d = turn[j] - turn[c[0]]; return turn[j] - (d > turns / 2 ? turns : d < -turns / 2 ? -turns : 0); });
    const lo = Math.floor(Math.min(...t)), hi = Math.ceil(Math.max(...t));
    if (hi - lo <= 1) { cut.push(...c); continue; }
    // Walk around the triangle, noting every flat it crosses, then share the walk out over the flats.
    const walk = [];
    c.forEach((a, j) => {
      const b = c[(j + 1) % 3], ta = t[j], tb = t[(j + 1) % 3];
      walk.push([a, ta]);
      if (tb > ta) for (let k = Math.floor(ta) + 1; k < tb; k++) walk.push([crossing(a, b, k), k]);
      else for (let k = Math.ceil(ta) - 1; k > tb; k--) walk.push([crossing(a, b, k), k]);
    });
    for (let k = lo; k < hi; k++) {
      const part = walk.filter(w => w[1] >= k && w[1] <= k + 1);
      for (let j = 2; j < part.length; j++) cut.push(part[0][0], part[j - 1][0], part[j][0]);
    }
  }
  // Around the tube, with corners that end up in the same place made one.
  const out = [], place = new Map(), at = points.map(([x, y, z], i) => {
    let up = radius + length - Math.hypot(x, y); // from the bottom end
    if (up < 0.2) up = 0; else if (up > length - 0.2) up = length; // each layer sits a hair inside the last, which adds up at the ends
    const r = hole / 2 + z, a = turn[i] * 2 * Math.PI / turns - Math.PI / 2, p = [r * Math.cos(a), r * Math.sin(a), up].map(n => Math.round(n * 1e4) / 1e4 + 0), key = p.join();
    if (!place.has(key)) { place.set(key, out.length / 3); out.push(...p); }
    return place.get(key);
  });
  const kept = [];
  for (let i = 0; i < cut.length; i += 3) { const [a, b, c] = [at[cut[i]], at[cut[i + 1]], at[cut[i + 2]]]; if (a !== b && b !== c && a !== c) kept.push(a, b, c); }
  return { v: out, tri: kept };
}
