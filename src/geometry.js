// Turns flattened SVG artwork into a layered, closed solid.
// Lengths are millimetres. Clipper works in whole microns (U units per mm).
import ClipperLib from 'clipper-lib';
import cdt2d from 'cdt2d';

const C = ClipperLib, U = 1000;
const NZ = C.PolyFillType.pftNonZero, EO = C.PolyFillType.pftEvenOdd;
const J = C.JoinType, E = C.EndType, OP = C.ClipType;

// ---------- 2D helpers ----------
function clip(type, a, b, fa = NZ, fb = NZ) {
  const c = new C.Clipper(), out = new C.Paths();
  c.StrictlySimple = true;
  if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b && b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(type, out, fa, fb);
  return out;
}
const union = (a, b, f) => clip(OP.ctUnion, a, b, f);
const cut = (a, b) => clip(OP.ctDifference, a, b);
const both = (a, b) => clip(OP.ctIntersection, a, b);
function offset(paths, mm, join = J.jtRound, end = E.etClosedPolygon) {
  if (!paths.length) return [];
  const o = new C.ClipperOffset(4, 0.02 * U), out = new C.Paths();
  o.AddPaths(paths, join, end);
  o.Execute(out, mm * U);
  return out;
}
const areaOf = ps => ps.reduce((s, p) => s + C.Clipper.Area(p), 0);
const outers = ps => ps.filter(p => C.Clipper.Area(p) > 0);
const lengthOf = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + Math.hypot(a.X - b.X, a.Y - b.Y); }, 0);
function box(ps) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ps) for (const q of p) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
// Closes hairline gaps and pinch points, and drops needless vertices.
function tidy(ps, r) {
  const t = offset(offset(ps, r), -r);
  return union(C.Clipper.CleanPolygons(t, 10).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.02 * U * U), []);
}
// Each outer contour with its own holes.
function pieces(ps) {
  const c = new C.Clipper(), tree = new C.PolyTree(), out = [];
  c.StrictlySimple = true;
  c.AddPaths(ps, C.PolyType.ptSubject, true);
  c.Execute(OP.ctUnion, tree, NZ, NZ);
  (function walk(n) {
    for (const k of n.Childs()) {
      if (!k.IsHole()) out.push([k.Contour(), ...k.Childs().map(h => h.Contour())]);
      walk(k);
    }
  })(tree);
  return out;
}
const meanWidth = piece => 2 * areaOf(piece) / piece.reduce((s, p) => s + lengthOf(p), 0) / U;
const isLineArt = piece => { const b = box(piece); return meanWidth(piece) * U < 0.09 * Math.min(b.w, b.h); };

// ---------- artwork ----------
const JOIN = { round: J.jtRound, bevel: J.jtSquare, miter: J.jtMiter };
const CAP = { round: E.etOpenRound, butt: E.etOpenButt, square: E.etOpenSquare };
const ints = (sub, k) => sub.pts.map(p => ({ X: Math.round(p[0] * k * U), Y: Math.round(p[1] * k * U) }));

// Paints items in document order: ink adds, white paper knocks out.
function paint(items, k, want) {
  let art = [];
  for (const it of items) for (const part of ['fill', 'stroke']) {
    const ink = it[part];
    if (!ink || (want && !want(it, part))) continue;
    let r = [];
    if (part === 'fill') r = union(it.subs.map(s => ints(s, k)).filter(p => p.length > 2), [], it.rule === 'evenodd' ? EO : NZ);
    else for (const s of it.subs) {
      const p = ints(s, k);
      if (p.length > 1) r = r.concat(offset([p], it.sw * k / 2, JOIN[it.join] ?? J.jtMiter, s.closed ? E.etClosedLine : CAP[it.cap] ?? E.etOpenButt));
    }
    if (!r.length) continue;
    if (part === 'stroke') r = union(r, []);
    art = ink === 'ink' ? union(art, r) : cut(art, r);
  }
  return art;
}

/** Prepares artwork from readSvg once, so many builds can reuse it. */
export function readArt(items) {
  // White-only drawings have nothing to knock out of: treat white as ink.
  if (!items.some(i => i.fill === 'ink' || i.stroke === 'ink'))
    items = items.map(i => ({ ...i, fill: i.fill && 'ink', stroke: i.stroke && 'ink' }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of items) for (const s of i.subs) for (const [x, y] of s.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const m = Math.max(x1 - x0, y1 - y0);
  if (!(m > 0)) throw Error('There is nothing to draw in this SVG.');
  const k = 150 / m; // work at about 150 mm so rounding stays far below print detail
  return {
    k,
    art: paint(items, k),
    fills: paint(items, k, (i, part) => part === 'fill' && i.stroke !== 'ink'),
    lines: items.filter(i => i.stroke === 'ink').flatMap(i => i.subs.map(s => ({ closed: s.closed, p: ints(s, k) }))).filter(l => l.p.length > 1),
  };
}

// ---------- solids ----------
// Joins loose parts of a base with short bars, nearest first.
function join(base, width) {
  const ps = pieces(base);
  if (ps.length < 2 || ps.length > 80) return base;
  const pts = ps.map(([o]) => {
    const step = Math.max(0.5 * U, lengthOf(o) / 160), out = [];
    o.forEach((a, i) => { const b = o[(i + 1) % o.length], n = Math.ceil(Math.hypot(b.X - a.X, b.Y - a.Y) / step); for (let j = 0; j < n; j++) out.push({ X: a.X + (b.X - a.X) * j / n, Y: a.Y + (b.Y - a.Y) * j / n }); });
    return out;
  });
  const near = (a, b) => { let best = { d: Infinity }; for (const p of a) for (const q of b) { const d = (p.X - q.X) ** 2 + (p.Y - q.Y) ** 2; if (d < best.d) best = { d, p, q }; } return best; };
  const links = ps.map(() => ({ d: Infinity })), left = new Set(ps.keys()); let cur = 0; left.delete(0);
  const bars = [];
  while (left.size) {
    let next = -1;
    for (const i of left) { const n = near(pts[cur], pts[i]); if (n.d < links[i].d) links[i] = n; if (next < 0 || links[i].d < links[next].d) next = i; }
    const { p, q } = links[next];
    bars.push([p, q].map(v => ({ X: Math.round(v.X), Y: Math.round(v.Y) })));
    left.delete(next); cur = next;
  }
  return union(base, offset(bars, width / 2, J.jtRound, E.etOpenRound));
}

function handleBars(sil, o) {
  const b = box(sil), W = o.barWidth * U, rects = [];
  let a = 0, cx = 0, cy = 0;
  for (const p of sil) p.forEach((q, i) => { const r = p[(i + 1) % p.length], c = q.X * r.Y - r.X * q.Y; a += c; cx += (q.X + r.X) * c; cy += (q.Y + r.Y) * c; });
  cx = a ? cx / (3 * a) : (b.x0 + b.x1) / 2; cy = a ? cy / (3 * a) : (b.y0 + b.y1) / 2;
  const rect = (x0, y0, x1, y1) => rects.push([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([X, Y]) => ({ X: Math.round(X), Y: Math.round(Y) })));
  const vert = x => rect(x - W / 2, b.y0, x + W / 2, b.y1), horz = y => rect(b.x0, y - W / 2, b.x1, y + W / 2);
  if (o.handles === 'bar') (b.w > b.h ? vert(cx) : horz(cy));
  if (o.handles === 'cross') { vert(cx); horz(cy); }
  if (o.handles === 'grid') {
    const s = Math.max(o.barSpacing, o.barWidth * 1.5) * U;
    for (let i = -Math.floor((cx - b.x0) / s); cx + i * s < b.x1; i++) vert(cx + i * s);
    for (let i = -Math.floor((cy - b.y0) / s); cy + i * s < b.y1; i++) horz(cy + i * s);
  }
  return both(union(rects, []), sil);
}

// A solid part: its outline at each height, up to `top`. Between the heights in
// `levels` its sides are straight slopes; a part without levels has upright sides.
const upright = (top, paths) => ({ top, levels: [], at: () => paths });
function sloped(levels, outlineAt) {
  const made = new Map();
  return {
    top: levels.at(-1), levels,
    at(z) { z = Math.max(z, levels[0]); if (!made.has(z)) made.set(z, outlineAt(z)); return made.get(z); },
  };
}
const steps = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 1) / n);

// Wall from the base (z0) to the cutting edge (top): a curved fillet out of the
// border, an optional taper, then the thin edge.
function wallPart(o, z0, top, shape) {
  const H = top - z0, wide = Math.max(o.borderWidth, o.wall), edge = Math.min(o.edge, o.wall);
  const edgeH = edge < o.wall ? Math.min(o.edgeHeight, H * 0.6) : 0, zt = top - edgeH;
  const grow = Math.min(o.wallTaper, wide - o.wall);
  const r = Math.min(o.fillet, (zt - z0) * 0.8), side = Math.min(r, (wide - o.wall - grow) / 2), flare = r >= 0.2 && side >= 0.05;
  const width = z => {
    if (z > zt) return o.wall + (edge - o.wall) * (z - zt) / edgeH;
    const u = (z - z0) / r;
    return o.wall + grow * (zt - z) / (zt - z0) + (flare && u < 1 ? 2 * side * (1 - Math.sqrt(1 - (1 - u) ** 2)) : 0);
  };
  const levels = [z0];
  if (flare) {
    // Even turns around the arc, close enough to stay within 0.005 mm of the true curve.
    const n = Math.min(24, Math.max(6, Math.ceil(Math.PI / 4 / Math.acos(1 - 0.005 / Math.max(r, side)))));
    for (let i = 1; i < n; i++) {
      const z = z0 + r * (1 - Math.cos(i * Math.PI / 2 / n));
      if (width(levels.at(-1)) - width(z) > 0.03 && width(z) - width(z0 + r) > 0.03) levels.push(z);
    }
    levels.push(z0 + r);
  }
  if (zt > levels.at(-1)) levels.push(...steps(levels.at(-1), zt, grow > 0 ? Math.min(8, Math.ceil(grow / 0.25)) : 1));
  if (edgeH) levels.push(...steps(zt, top, 3));
  return sloped(levels, z => shape(width(z)));
}
// Raised artwork, upright or spreading towards the plate.
function stampPart(o, z0, relief, art) {
  const top = z0 + relief;
  if (!(o.stampTaper > 0)) return upright(top, art);
  const levels = [z0, ...steps(z0, top, Math.min(8, Math.max(2, Math.ceil(o.stampTaper / 0.25))))];
  return sloped(levels, z => (z >= top ? art : offset(art, o.stampTaper / 2 * (top - z) / relief)));
}

// Stamp detail shrinks with the drawing, so say when it gets too fine to print.
const FINE = 0.8;
function thinSpots(art) {
  const lost = (a, b) => areaOf(both(a, cut(a, offset(b, 0.1)))) > 0.5 * U * U;
  const open = offset(offset(art, -FINE / 2), FINE / 2), shut = offset(offset(art, FINE / 2), -FINE / 2), notes = [];
  if (lost(art, open)) notes.push(`Some raised lines are under ${FINE} mm wide at this size and may not print well. Try a larger size.`);
  if (areaOf(cut(shut, offset(art, 0.1))) > 0.5 * U * U) notes.push(`Some gaps are under ${FINE} mm wide at this size and may fill in. Try a larger size.`);
  return notes;
}

/** The part of a drawing that a size refers to: the cut lines for a cutter, the inked artwork otherwise. */
export function measure(src, type, unit) {
  const ref = type === 'cutter' ? box([...src.lines.map(l => l.p), ...src.fills]) : box(src.art);
  if (!(ref.w > 0 || ref.h > 0)) throw Error('No visible lines or shapes were found in this SVG.');
  const user = n => n / U / src.k; // back to SVG units
  return {
    ref,
    bounds: { x: user(ref.x0), y: user(ref.y0), w: user(ref.w), h: user(ref.h) },
    natural: [user(ref.w) * unit, user(ref.h) * unit], // mm at 1x
  };
}

/** Builds the solid. `o` is a normalized options object plus `unit` (mm per SVG unit). */
export function build(src, o) {
  const cutter = o.type === 'cutter', notes = [];
  const { ref, natural: nat } = measure(src, o.type, o.unit);
  let sx, sy;
  if (!o.x && !o.y) sx = sy = o.size ? o.size / Math.max(...nat) : o.scale;
  else { // one size sets the other; both together stretch
    sx = o.x && nat[0] ? o.x / nat[0] : 0; sy = o.y && nat[1] ? o.y / nat[1] : 0;
    if (!sx && !sy) throw Error('This drawing has no length in that direction.');
    sx = sx || sy; sy = sy || sx;
  }
  const size = [nat[0] * sx, nat[1] * sy];
  if (Math.max(...size) > 1000) throw Error('That is over a metre across. Use a smaller size.');
  if (Math.max(...size) < 3) throw Error('That is under 3 mm across. Use a larger size.');
  const fx = sx * o.unit / src.k * (o.mirror ? -1 : 1), fy = -sy * o.unit / src.k;
  const mx = (ref.x0 + ref.x1) / 2, my = (ref.y0 + ref.y1) / 2;
  const move = p => p.map(q => ({ X: Math.round((q.X - mx) * fx), Y: Math.round((q.Y - my) * fy) }));
  const place = ps => union(fx * fy < 0 ? ps.map(p => move(p).reverse()) : ps.map(move), []);

  // The solid is everything these parts cover. Each starts at z = 0.
  const solids = []; let base, top, drawn = 0;
  if (cutter) {
    const lines = src.lines.map(l => ({ closed: l.closed, p: move(l.p) }));
    const thin = [];
    for (const pc of pieces(place(src.fills))) (o.fillMode === 'drawn' || o.fillMode !== 'trace' && isLineArt(pc)) ? thin.push([pc, meanWidth(pc)]) : lines.push(...pc.map(p => ({ closed: true, p })));
    if (thin.length) drawn = thin.reduce((s, [pc, w]) => s + w * Math.abs(areaOf(pc)), 0) / thin.reduce((s, [pc]) => s + Math.abs(areaOf(pc)), 0);
    let shape = t => {
      const shut = lines.filter(l => l.closed).map(l => l.p), open = lines.filter(l => !l.closed).map(l => l.p);
      let r = [...offset(shut, t / 2, J.jtRound, E.etClosedLine), ...offset(open, t / 2, J.jtRound, E.etOpenRound)];
      // Lines drawn as closed shapes keep their drawn thickness at the wall.
      const B = Math.max(o.borderWidth, o.wall);
      for (const [pc, w] of thin) r = r.concat(t > o.wall ? offset(pc, (t - o.wall) / (B - o.wall) * Math.max(0, B - w) / 2) : t < o.wall ? offset(pc, Math.max((t / o.wall - 1) / 2, -0.35) * w) : pc);
      return union(r, []);
    };
    if (o.outlineOnly) {
      drawn = 0;
      const sil = union(outers(shape(o.wall)), []), mid = offset(sil, -o.wall / 2);
      shape = t => offset(mid, t / 2, J.jtRound, E.etClosedLine);
    }
    const rim = shape(Math.max(o.borderWidth, o.wall));
    const sil = union(outers(rim), []);
    base = rim;
    if (o.handles !== 'none') {
      const bars = handleBars(sil, o), joined = join(union(rim, bars), o.barWidth);
      solids.push(upright(Math.min(o.barHeight, o.bladeHeight - 1), joined));
      base = joined;
    }
    const rimTop = Math.min(o.borderHeight, o.bladeHeight - 1);
    solids.push(upright(rimTop, rim));
    top = o.bladeHeight;
    solids.push(wallPart(o, rimTop, top, shape));
    if (drawn) notes.push(`These lines are closed shapes, so their thickness comes from the drawing (about ${drawn.toFixed(1)} mm at this size). Line thickness does not change them.`);
    const n = pieces(base).length;
    if (n > 1) notes.push(`This prints as ${n} separate pieces. Choose a handle to join them.`);
  } else {
    let art = place(src.art);
    notes.push(...thinSpots(art));
    if (o.type === 'stamp') {
      const b = box(art), m = o.plateMargin * U;
      if (o.plate === 'rect') base = [[[b.x0 - m, b.y0 - m], [b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y1 + m]].map(([X, Y]) => ({ X, Y }))];
      else if (o.plate === 'round') {
        let r = 0; const x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
        for (const p of art) for (const q of p) r = Math.max(r, Math.hypot(q.X - x, q.Y - y));
        base = [Array.from({ length: 180 }, (_, i) => ({ X: Math.round(x + (r + m) * Math.cos(i * Math.PI / 90)), Y: Math.round(y + (r + m) * Math.sin(i * Math.PI / 90)) }))];
      } else base = join(union(outers(offset(art, Math.max(o.plateMargin, 0.2))), []), 6);
      top = o.plateHeight + o.relief;
      solids.push(upright(o.plateHeight, base), stampPart(o, o.plateHeight, o.relief, art));
    } else {
      const space = o.space, gap = o.wall / 2 + o.gap;
      let line = [], keep = [];
      for (const pc of pieces(space > 0 ? union(outers(offset(art, space + gap)), []) : art)) {
        if (space > 0) { line.push(pc[0]); keep = keep.concat(offset([pc[0]], -gap)); continue; }
        // A drawn outline becomes the blade itself; a solid shape is cut around its edge.
        const w = isLineArt(pc) ? meanWidth(pc) : 0, mid = w ? offset([pc[0]], -w / 2) : [pc[0]];
        line = line.concat(mid); keep = keep.concat(w ? both(offset([pc[0]], -1.35 * w), offset(mid, -gap)) : offset(mid, -gap));
      }
      line = outers(union(line, [])); // only the outermost boundary cuts
      keep = union(keep, []);
      const whole = art; art = offset(offset(both(art, keep), -0.12), 0.12);
      const ring = t => offset(line, t / 2, J.jtRound, E.etClosedLine);
      base = join(union(outers(offset(line, Math.max(o.borderWidth, o.wall) / 2)), []), 6);
      top = o.plateHeight + o.bladeHeight;
      const relief = Math.min(o.relief, o.bladeHeight - 0.5);
      solids.push(upright(o.plateHeight, base));
      if (areaOf(art) > 0.2 * U * U) solids.push(stampPart(o, o.plateHeight, relief, art));
      else if (areaOf(whole) > 0) notes.push('Only an outline was found, so there is nothing inside it to stamp.');
      solids.push(wallPart(o, o.plateHeight, top, ring));
    }
  }

  for (const r of [0.02, 0.035, 0.05, 0.08]) {
    const sections = slice(solids, r);
    if (sections.length < 2) throw Error('The shape is too thin to build at this size.');
    let mesh = null;
    try { mesh = skin(sections); } catch { /* retry with a wider clean-up */ }
    if (mesh && mesh.open === 0) {
      const foot = sections[0].pieces.flatMap(p => p.paths), b = box(foot);
      return { ...mesh, drawn, notes, size, natural: nat, overall: [b.w / U, b.h / U, sections.at(-1).z], pieces: pieces(foot).length };
    }
  }
  throw Error('This shape could not be made into a closed solid. Try a slightly different size or wall thickness.');
}

// Removes exactly collinear and repeated points without moving any others.
function straighten(p) {
  p = p.slice();
  for (let i = 0, calm = 0; p.length > 2 && calm < p.length;) {
    i %= p.length;
    const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
    if ((b.X - a.X) * (c.Y - b.Y) === (b.Y - a.Y) * (c.X - b.X)) { p.splice(i, 1); i = (i + n - 2) % (n - 1); calm = 0; } else { i++; calm++; }
  }
  return p;
}

// Cross-sections from the bottom up, each a height and its separate pieces. Two at
// one height mean a flat step. A piece that does not change is the same object in
// both sections. One that changes sits a hair inside the section below, so the two
// outlines never touch and the mesh closes exactly.
const HAIR = 0.005;
function slice(solids, r) {
  const at = z => Math.round(z * U) / U, tops = solids.map(s => at(s.top));
  const heights = [...new Set(solids.flatMap((s, i) => [tops[i], ...s.levels.map(at)]))].filter(z => z > 0).sort((a, b) => a - b);
  const sections = []; let before = null;
  // Adds the section at z of the parts that go on above it, or that reach it.
  const add = (z, on) => {
    const parts = on.map(s => s.at(z)), last = sections.at(-1);
    if (before && parts.length === before.length && parts.every((p, i) => p === before[i])) { // nothing changed since the last one
      if (last.z !== z) sections.push({ z, pieces: last.pieces });
      return true;
    }
    before = parts;
    const keep = new Map(last?.pieces.map(p => [p.key, p])), inner = last && offset(last.pieces.flatMap(p => p.paths), -HAIR);
    const list = pieces(tidy(union(parts.flat(), []), r)).map(paths => {
      const key = paths.map(keyOf).sort().join('|');
      if (keep.has(key)) return keep.get(key);
      const fit = (inner ? both(paths, inner) : paths).map(straighten).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.005 * U * U);
      return { key, paths: fit };
    }).filter(p => p.paths.length);
    if (list.length) sections.push({ z, pieces: list });
    return list.length > 0;
  };
  add(0, solids);
  for (const z of heights) {
    if (!add(z, solids.filter((s, i) => tops[i] >= z))) break;
    if (tops.includes(z) && z < heights.at(-1) && !add(z, solids.filter((s, i) => tops[i] > z))) break;
  }
  return sections;
}
// The same for any starting point, so equal outlines can be recognised.
function keyOf(p) {
  let k = 0;
  p.forEach((q, i) => { if (q.X < p[k].X || q.X === p[k].X && q.Y < p[k].Y) k = i; });
  return p.map((_, i) => { const q = p[(k + i) % p.length]; return q.X + ',' + q.Y; }).join(' ');
}

// Closes the surface over the sections: upright walls where a piece stays the same,
// and slopes or flat steps from one outline to the next where it changes.
function skin(sections) {
  const v = [], id = new Map(), tri = [];
  const at = (q, z) => { const key = q.X + ',' + q.Y + ',' + z; let i = id.get(key); if (i === undefined) { i = v.length / 3; id.set(key, i); v.push(q.X / U, q.Y / U, z); } return i; };
  // Fills between outlines, seen from above. Every corner keeps its own outline's height.
  const fill = (rings, up) => {
    const pts = [], idx = new Map(), edges = [];
    for (const [paths, z] of rings) for (const p of paths) {
      const n = p.map(q => { const key = q.X + ',' + q.Y; let i = idx.get(key); if (i === undefined) { i = pts.length; idx.set(key, i); pts.push([q.X, q.Y, z]); } return i; });
      n.forEach((a, i) => edges.push([a, n[(i + 1) % n.length]]));
    }
    if (!pts.length) return;
    for (const [a, b, c] of cdt2d(pts.map(([x, y]) => [x, y]), edges, { exterior: false })) {
      const [A, B, D] = [pts[a], pts[b], pts[c]], ccw = (B[0] - A[0]) * (D[1] - A[1]) > (B[1] - A[1]) * (D[0] - A[0]);
      tri.push(...[a, ccw === up ? b : c, ccw === up ? c : b].map(i => at({ X: pts[i][0], Y: pts[i][1] }, pts[i][2])));
    }
  };
  const all = s => s.pieces.flatMap(p => p.paths);
  sections.forEach((s, k) => {
    const next = sections[k + 1];
    if (!next) return fill([[all(s), s.z]], true);
    const same = new Set(s.pieces.filter(p => next.pieces.includes(p))), changed = t => t.pieces.filter(p => !same.has(p)).flatMap(p => p.paths);
    if (next.z > s.z) for (const { paths } of same) for (const p of paths) p.forEach((a, i) => {
      const b = p[(i + 1) % p.length], a0 = at(a, s.z), b0 = at(b, s.z), a1 = at(a, next.z), b1 = at(b, next.z);
      tri.push(a0, b0, b1, a0, b1, a1);
    });
    fill([[changed(s), s.z], [changed(next), next.z]], true);
  });
  fill([[all(sections[0]), 0]], false);
  // Every edge must be walked equally often in both directions.
  const N = v.length / 3, edge = new Map(); let open = 0, volume = 0;
  for (let i = 0; i < tri.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = tri[i + j], b = tri[i + (j + 1) % 3], key = Math.min(a, b) * N + Math.max(a, b);
    edge.set(key, (edge.get(key) || 0) + (a < b ? 1 : -1));
  }
  for (const n of edge.values()) if (n) open++;
  const pos = new Float32Array(tri.length * 3);
  tri.forEach((t, i) => { pos[3 * i] = v[3 * t]; pos[3 * i + 1] = v[3 * t + 1]; pos[3 * i + 2] = v[3 * t + 2]; });
  for (let i = 0; i < pos.length; i += 9) {
    const [a, b, c, d, e, f, g, h, k] = pos.subarray(i, i + 9);
    volume += (a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)) / 6;
  }
  return { positions: pos, open, volume };
}
