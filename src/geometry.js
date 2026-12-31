// Turns flattened SVG artwork into a layered, closed solid.
// Lengths are millimetres. Clipper works in whole microns (U units per mm).
import ClipperLib from 'clipper-lib';
import cdt2d from 'cdt2d';
import { asInk } from './pieces.js';
import { lean, stampProfile, wallProfile } from './profile.js';
import { bend, bulge, trim, rollerSize, tiles } from './roller.js';
import { scallops, around } from './scallop.js';

const C = ClipperLib, U = 1000;
const NZ = C.PolyFillType.pftNonZero, EO = C.PolyFillType.pftEvenOdd;
const J = C.JoinType, E = C.EndType, OP = C.ClipType;

// ---------- 2D helpers ----------
// Clipper compares everything at the same height, so a grid of separate shapes takes far longer
// than its parts. These share outlines out into groups that lie apart, a margin of `m` microns
// or more, to work on one at a time. `lists` are the paths of each operand.
function apart(lists, m) {
  const all = lists.flatMap((ps, of) => ps.map(p => ({ p, of, ...box([p]) }))).sort((a, b) => a.x0 - b.x0);
  if (all.length < 3) return [lists];
  const done = []; let open = [];
  for (const { p, of, x0, y0, x1, y1 } of all) {
    const own = { items: [{ p, of }], x1, y0, y1 };
    // Taking a group in makes this one taller, so look again until nothing more touches it.
    for (let grown = true; grown;) {
      grown = false;
      open = open.filter(g => {
        if (g.x1 + m < x0) { done.push(g); return false; } // nothing further right reaches it
        if (g.y0 > own.y1 + m || g.y1 < own.y0 - m) return true;
        const [more, less] = g.items.length > own.items.length ? [g.items, own.items] : [own.items, g.items];
        for (const i of less) more.push(i);
        own.items = more; own.x1 = Math.max(own.x1, g.x1); own.y0 = Math.min(own.y0, g.y0); own.y1 = Math.max(own.y1, g.y1);
        return !(grown = true);
      });
    }
    open.push(own);
  }
  return [...done, ...open].map(g => lists.map((_, of) => g.items.filter(i => i.of === of).map(i => i.p)));
}
function clip(type, a, b, fa = NZ, fb = NZ) {
  return apart([a, b ?? []], 2).flatMap(([p, q]) => (p.length || type === OP.ctUnion ? clipOne(type, p, q, fa, fb) : []));
}
function clipOne(type, a, b, fa, fb) {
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
  return apart([paths], 2 * Math.abs(mm) * U + 10).flatMap(([ps]) => offsetOne(ps, mm, join, end));
}
function offsetOne(paths, mm, join, end) {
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
  items = asInk(items);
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

// A plain plate around a drawing, a margin of `m` microns past it.
function plateAround(art, shape, m) {
  const b = box(art), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2;
  if (shape === 'rect') return [[[b.x0 - m, b.y0 - m], [b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y1 + m]].map(([X, Y]) => ({ X: Math.round(X), Y: Math.round(Y) }))];
  let r = 0;
  for (const p of art) for (const q of p) r = Math.max(r, Math.hypot(q.X - x, q.Y - y));
  return [Array.from({ length: 180 }, (_, i) => ({ X: Math.round(x + (r + m) * Math.cos(i * Math.PI / 90)), Y: Math.round(y + (r + m) * Math.sin(i * Math.PI / 90)) }))];
}

// The plate of a stamp.
const stampPlate = (o, art) => (o.plate === 'follow' ? join(union(outers(offset(art, Math.max(o.plateMargin, 0.2))), []), 6) : plateAround(art, o.plate, o.plateMargin * U));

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

// The foot of a cutter: its border, `rim`, with the bars across it.
function cutterFoot(o, rim) {
  const foot = upright(o.borderHeight, rim);
  if (o.handles === 'none') return { solids: [foot], base: rim };
  const base = join(union(rim, handleBars(union(outers(rim), []), o)), o.barWidth);
  return { solids: [upright(o.borderHeight, base), foot], base };
}
const looseNote = base => { const n = pieces(base).length; return n > 1 ? [`This prints as ${n} separate pieces. Choose a handle to join them.`] : []; };

// Where to move two flat outlines so that they lie side by side, along whichever direction
// keeps the pair most compact. Gives a mover for each.
function sideBySide(first, second) {
  const a = box(first), b = box(second), gap = 8 * U, across = Math.max(a.w + b.w, a.h) < Math.max(a.h + b.h, a.w) - U;
  const far = across ? [a.w, b.w] : [a.h, b.h], total = far[0] + gap + far[1], lo = across ? [a.x0, b.x0] : [a.y0, b.y0];
  return [-total / 2 - lo[0], -total / 2 + far[0] + gap - lo[1]].map(v => {
    const by = Math.round(v);
    return paths => paths.map(p => p.map(q => ({ X: q.X + (across ? by : 0), Y: q.Y + (across ? 0 : by) })));
  });
}
// The same part elsewhere. An outline that stays the same object stays one here too, as `slice` looks for that.
function moved(s, move) {
  const made = new Map();
  return { ...s, at(z) { const p = s.at(z); if (!made.has(p)) made.set(p, move(p)); return made.get(p); } };
}

// A solid part: its outline at each height, up to `top`. Between the heights in
// `levels` its sides are straight slopes; a part without levels has upright sides.
// `grow` is how far out the outline of a sloped part lies at a height, in mm.
const upright = (top, paths) => ({ top, levels: [], at: () => paths });
function sloped(levels, grow, outlineAt) {
  const made = new Map();
  return {
    top: levels.at(-1), levels, grow,
    at(z) { z = Math.max(z, levels[0]); if (!made.has(z)) made.set(z, outlineAt(z)); return made.get(z); },
  };
}
const wallPart = (o, z0, top, shape) => { const { levels, width } = wallProfile(o, z0, top); return sloped(levels, z => width(z) / 2, z => shape(width(z))); };
// Raised artwork: upright, spreading towards the plate, or rounded at the top.
function stampPart(o, z0, relief, art) {
  const { levels, top, straight, grow } = stampProfile(o, z0, relief);
  return straight ? upright(top, art) : sloped(levels, grow, z => { const d = grow(z); return Math.abs(d) < 1e-6 ? art : offset(art, d); });
}
// Says so when lines are too narrow to be rounded and still reach their full height.
function roundNote(o, relief, face, what = 'raised lines are') {
  const r = Math.min(o.topRound, relief);
  if (r < 0.05 || !(areaOf(cut(face, offset(offset(face, -r), r + 0.05))) > 0.5 * U * U)) return [];
  return [`Some ${what} narrower than twice the rounding (${+(2 * r).toFixed(2)} mm), so they come to a ridge a little below the full height. Lower Rounded top edge to keep them flat on top.`];
}

// ---------- scallops ----------
/**
 * Scallops the outer edges of `base`. They only add to it.
 * @returns the edge; how long the longest one was before, in mm; and what carries points on the old edges to the new ones
 */
function scalloped(o, base) {
  const plain = C.Clipper.CleanPolygons(union(outers(base), []), 20).filter(p => p.length > 2), mm = plain.map(p => p.map(q => [q.X / U, q.Y / U]));
  const long = Math.max(0, ...mm.map(around));
  if (!o.scallops || !long) return { edge: base, long, moves: [] };
  const made = mm.map(p => scallops(p, Math.max(3, Math.round(o.scallopCount * around(p) / long)), o.scallopPuff / 100));
  const bumps = made.map(m => m.edge.map(([x, y]) => ({ X: Math.round(x * U), Y: Math.round(y * U) })));
  return { edge: union(outers(union(plain, bumps)), []), long, moves: made.map(m => m.move) };
}
/**
 * Scallops the outermost line of a cutter. Lines that end on it are carried along, so they still meet it.
 * @param lines [{ closed, p }] cut along their middle, and `thin` [[piece, width]] closed shapes that are the wall themselves
 */
function scallopLines(o, lines, thin, shape) {
  const line = [];
  for (const [edge] of pieces(union(outers(shape(o.wall)), []))) {
    // The middle of the outermost wall, which is as thick as it was drawn when it is a closed shape.
    const own = thin.find(([pc]) => C.Clipper.Area(pc[0]) > 0.8 * C.Clipper.Area(edge) && areaOf(cut([pc[0]], [edge])) < 0.01 * C.Clipper.Area(edge));
    // A line that does not close has nothing inside it, only specks.
    for (const p of offset([edge], -(own ? own[1] : o.wall) / 2)) if (C.Clipper.Area(p) > 0.3 * C.Clipper.Area(edge)) line.push({ p, own });
  }
  const { edge, long, moves } = scalloped(o, line.map(l => l.p));
  if (!moves.length) return { long, lines, thin };
  const carry = (q, reach) => { for (const move of moves) { const r = move([q.X / U, q.Y / U], reach); if (r) return { X: Math.round(r[0] * U), Y: Math.round(r[1] * U) }; } return null; };
  const near = Math.max(0.3, o.wall / 2), kept = [];
  for (const { closed, p } of lines) {
    // Drop the stretches that run along the old edge, and keep the rest as open lines.
    const n = p.length, on = p.map(q => carry(q, near)), last = closed ? n : n - 1;
    const along = i => { const a = p[i], b = p[(i + 1) % n]; return on[i] && on[(i + 1) % n] && [0.25, 0.5, 0.75].every(t => carry({ X: a.X + t * (b.X - a.X), Y: a.Y + t * (b.Y - a.Y) }, near)); };
    const gone = Array.from({ length: last }, (_, i) => !!along(i));
    if (!gone.includes(true)) { kept.push({ closed, p: p.map((q, i) => on[i] ?? q) }); continue; }
    const first = closed ? gone.indexOf(true) + 1 : 0; let run = null;
    for (let j = 0; j < last; j++) {
      const i = (first + j) % n, k = (i + 1) % n;
      if (gone[i]) { run = null; continue; }
      if (!run) kept.push({ closed: false, p: run = [on[i] ?? p[i]] });
      run.push(on[k] ?? p[k]);
    }
  }
  const walls = [];
  for (const [pc, w] of thin) {
    const own = line.filter(l => l.own?.[0] === pc).length > 0;
    const moved = own ? pc.map(p => p.flatMap((a, i) => { // points close together, so the new curve is followed
      const b = p[(i + 1) % p.length], m = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.Y - a.Y) / (0.5 * U)));
      return Array.from({ length: m }, (_, j) => { const q = { X: a.X + (b.X - a.X) * j / m, Y: a.Y + (b.Y - a.Y) * j / m }; return carry(q, 0.75 * w) ?? { X: Math.round(q.X), Y: Math.round(q.Y) }; });
    })) : pc;
    if (!own) { walls.push([pc, w]); continue; }
    const ring = offset(edge, w / 2, J.jtRound, E.etClosedLine).concat(moved);
    for (const q of pieces(tidy(union(ring, []), 0.02))) walls.push([q, w]);
  }
  if (line.some(l => !l.own)) kept.push(...edge.map(p => ({ closed: true, p })));
  return { long, lines: kept, thin: walls };
}

// ---------- trays ----------
const within = (paths, X, Y) => {
  let odd = false;
  for (const p of paths) for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i].Y > Y !== p[j].Y > Y && X < p[i].X + (Y - p[i].Y) * (p[j].X - p[i].X) / (p[j].Y - p[i].Y)) odd = !odd;
  return odd;
};
/** The flat bottom of a tray, and the design to press into it. */
function trayArt(o, art) {
  if (o.trayShape !== 'outline') return { base: plateAround(art, o.trayShape, o.trayMargin * U), design: art };
  let base = [], design = [];
  for (const pc of pieces(union(outers(art), []))) {
    const own = both(art, pc), [ring] = pieces(own).sort((a, b) => Math.abs(C.Clipper.Area(b[0])) - Math.abs(C.Clipper.Area(a[0])));
    const size = p => Math.abs(C.Clipper.Area(p)), hole = ring.slice(1).sort((a, b) => size(b) - size(a))[0];
    base = base.concat(pc);
    if (hole && size(hole) > 0.4 * size(ring[0])) design = design.concat(both(own, [hole.slice().reverse()])); // a line around the design
    else if (isLineArt(ring)) design = design.concat(both(own, offset([ring[0]], -1.35 * meanWidth(ring)))); // a line that the design touches
    else design = design.concat(cut(pc, own)); // a solid shape, with the design left open in it
  }
  return { base, design: union(design, []) };
}
/** Both parts, printed flat with the design facing up. */
function trayParts(o, art) {
  if (!(o.trayRim > o.trayGap + 1)) throw Error('The offset for the angled edge must be at least 1 mm more than the gap between the parts.');
  const notes = [], { base, design: all } = trayArt(o, art), { edge, long } = scalloped(o, union(outers(offset(base, o.trayRim)), []));
  if (o.trayShape === 'outline' && pieces(base).some(isLineArt)) notes.push('The outermost line of this drawing does not close, so the tray is only as wide as the line. Close the line, or choose a round or rectangular tray.');
  // Keep the design a little inside the edge, and drop slivers.
  const design = offset(offset(both(all, offset(base, -1)), -0.05), 0.05), some = areaOf(design) > 0.2 * U * U;
  if (o.trayDesign !== 'none' && !some) notes.push('There is nothing inside the outline to use as a design.');
  if (o.trayDesign === 'none' && some) notes.push('The tray is plain, so the lines inside its outline are left out. Choose a raised or sunken design to use them.');
  const top = o.plateHeight + o.trayDepth, one = [upright(o.plateHeight, base)], two = [upright(o.plateHeight, cut(edge, offset(base, o.trayGap)))];
  let raised = null;
  // Clay fills what is left open, so an open design comes out raised and a standing one sunken.
  if (some && o.trayDesign !== 'none') one.push(raised = upright(top, o.trayDesign === 'raised' ? cut(base, design) : design));
  // Which part a point of the model belongs to: 1, 2, or 3 for the layer with the design. `flat` is part 1 as it is laid out.
  const partOf = flat => { const near = offset(flat, o.trayGap / 2); return (x, y, z) => (z > o.plateHeight + 0.01 ? 3 : within(near, x * U, y * U) ? 1 : 2); };
  if (o.trayParts === 'one' || o.trayParts === 'two') return { solids: o.trayParts === 'one' ? one : two, raised: o.trayParts === 'one' ? raised : null, long, notes, partOf: partOf(o.trayParts === 'one' ? base : []) };
  if (o.trayParts === 'beside') {
    const [put2, put1] = sideBySide(edge, base);
    return { solids: [...two.map(s => moved(s, put2)), ...one.map(s => moved(s, put1))], raised, long, notes, partOf: partOf(put1(base)) };
  }
  return { solids: [...one, ...two], raised, long, notes, partOf: partOf(base) };
}

// ---------- rollers ----------
/**
 * A stamp wrapped around a tube. Heights are measured outward from the hole. To have no
 * seam, the unrolled surface is laid out as a flat ring: once around the roller is once
 * around the ring, and one end of the roller is its inner edge. Columns that repeat are only made once. `bend` in roller.js then
 * stands the finished mesh up as a tube.
 */
function rollerParts(o, drawn, size) {
  const r = rollerSize(o, size), depth = o.relief, sunken = o.rollerPattern === 'sunken', notes = [];
  if (r.error) throw Error(r.error);
  if (r.hole < r.wanted) notes.push(`The roller is ${+(2 * r.radius).toFixed(1)} mm across, so the hole is ${r.hole ? `only ${r.hole} mm` : 'left out'}. A larger drawing or more columns makes room for a bigger one.`);
  if (o.stampTaper < 40) notes.push('The sides of the pattern are steep, so it may need supports when the roller prints standing up. A taper angle of 45° prints without them.');
  let art = o.rollerAround === 'height' ? drawn.map(p => p.map(q => ({ X: -q.Y, Y: q.X }))) : drawn;
  if (r.columns > r.asked) notes.push(`This has ${r.columns} columns instead of ${r.asked}, as shifted columns only meet up around the roller when their number is even.`);
  const L = r.repeat.around * U, half = r.length * U / 2, R = L / 2 / Math.PI, turns = r.turns;
  const { grow, ...profile } = stampProfile(o, r.radius - r.hole / 2 - (sunken ? depth : 0), depth, sunken);
  // Goes on past both ends of one turn, so an offset sees what lies on the other side of the seam.
  // It is also made longer than the roller, and sawn off once it is rolled up, so the slopes run cleanly through the ends.
  const extra = 0.5 + Math.max(...profile.levels.slice(1).map((z, i) => Math.abs(grow(z) - grow(profile.levels[i])))), long = half + extra * U;
  const spare = (lean(o.stampTaper, depth) + o.topRound + 1 + extra) * U;
  const window = (x, y) => [[{ X: -x, Y: -y }, { X: x, Y: -y }, { X: x, Y: y }, { X: -x, Y: y }].map(q => ({ X: Math.round(q.X), Y: Math.round(q.Y) }))];
  art = C.Clipper.CleanPolygons(art, 4).filter(p => p.length > 2); // a small pattern needs fewer corners, and there can be many of it
  const copies = tiles({ ...r, ...r.repeat }, spare / U).flatMap(({ x, y }) => art.map(p => p.map(q => ({ X: q.X + Math.round(x * U), Y: q.Y + Math.round(y * U) }))));
  // A pattern cut off by a blank end is sloped there too.
  const tall = o.rollerEnds > 0 ? r.filled * U / 2 : half + spare;
  art = both(offset(offset(union(copies, []), 0.02), -0.02), window(L / 2 + spare, tall));
  // Lays one turn, and a hair more so its ends join up, out as a ring.
  const lay = ps => {
    const step = L / turns, out = both(ps, window(L / 2 + 0.05 * U, long)).map(p => p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length], on = [a], up = b.X > a.X;
      const from = up ? Math.floor(a.X / step) + 1 : Math.ceil(a.X / step) - 1;
      for (let k = from; up ? k * step < b.X : k * step > b.X; k += up ? 1 : -1) on.push({ X: k * step, Y: a.Y + (b.Y - a.Y) * (k * step - a.X) / (b.X - a.X) });
      return on;
    }).map(q => { const rho = (R + long - q.Y) / bulge(q.X / R, turns); return { X: Math.round(rho * Math.cos(q.X / R)), Y: Math.round(rho * Math.sin(q.X / R)) }; }));
    return union(out, []);
  };
  const circle = (rho, way) => Array.from({ length: turns }, (_, i) => ({ X: Math.round(rho * Math.cos(way * i * 2 * Math.PI / turns)), Y: Math.round(rho * Math.sin(way * i * 2 * Math.PI / turns)) }));
  const ring = [circle(R + 2 * long, 1), circle(R, -1)];
  const at = z => { const shape = lay(offset(art, grow(z))); return sunken ? offset(offset(cut(ring, shape), -0.03), 0.03) : shape; };
  const part = profile.straight ? upright(profile.top, at(profile.top)) : sloped(profile.levels, grow, at);
  // What the nozzle has to print, unrolled: the lines themselves, or what stands between sunken ones.
  const flat = both(art, window(L / 2, half)), face = sunken ? cut(window(L / 2, half), flat) : flat;
  if (!(areaOf(face) > 0.2 * U * U)) throw Error('The pattern covers the whole roller. Leave some of the drawing out, or let it stick out instead.');
  notes.push(...roundNote(o, depth, face, sunken ? 'strips between the sunken lines are' : undefined));
  return { solids: [upright(profile.levels[0], ring), part], raised: upright(profile.top, face), notes, roller: { ...r, extra } };
}

// Says when the finest outlines are narrower than the printer's nozzle, or '' when all is well.
// `edge` is the tip of the cutting wall and `art` the raised drawing.
function tooThin(edge, art, nozzle, where = 'stamp') {
  const r = 0.475 * nozzle; // just under half, so a wall exactly as wide as the nozzle passes
  const enough = ps => ps.length > 0 && areaOf(ps) > 0.5 * U * U;
  const narrow = ps => enough(cut(ps, offset(offset(offset(ps, -r), r), 0.1)));
  const shut = art.length ? offset(offset(art, r), -r) : [];
  const parts = [narrow(edge) && 'parts of the cutting edge', narrow(art) && 'some raised lines', enough(cut(shut, offset(art, 0.1))) && `some gaps in the ${where}`].filter(Boolean);
  if (!parts.length) return '';
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${list[0].toUpperCase()}${list.slice(1)} are under ${nozzle} mm wide, so they may not print well with this nozzle.`;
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

// Works out the parts of the solid, before they are meshed.
function plan(src, o) {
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
  // `edge` and `raised` are the parts with the finest detail, checked against the nozzle.
  const solids = []; let base, top, edge, raised, roller, partOf, names, long = 0, drawn = 0;
  if (cutter) {
    let lines = src.lines.map(l => ({ closed: l.closed, p: move(l.p) }));
    let thin = [];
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
    const found = scallopLines(o, lines, thin, shape);
    ({ long, lines, thin } = found);
    if (o.scallops && !long) notes.push('The outermost line of this drawing does not close, so it has no scallops.');
    if (o.outlineOnly) {
      drawn = 0;
      const sil = union(outers(shape(o.wall)), []), mid = offset(sil, -o.wall / 2);
      shape = t => offset(mid, t / 2, J.jtRound, E.etClosedLine);
    }
    const rim = shape(Math.max(o.borderWidth, o.wall));
    const foot = cutterFoot(o, rim);
    solids.push(...foot.solids); base = foot.base;
    top = o.borderHeight + o.bladeHeight;
    solids.push(edge = wallPart(o, o.borderHeight, top, shape));
    if (drawn) notes.push(`These lines are closed shapes, so their thickness comes from the drawing (about ${drawn.toFixed(1)} mm at this size). Line thickness does not change them.`);
    notes.push(...looseNote(base));
  } else if (o.type === 'tray') {
    const parts = trayParts(o, place(src.art));
    solids.push(...parts.solids); raised = parts.raised; long = parts.long; partOf = parts.partOf; notes.push(...parts.notes);
  } else if (o.type === 'roller') {
    const parts = rollerParts(o, place(src.art), size);
    solids.push(...parts.solids); ({ raised, roller } = parts); notes.push(...parts.notes);
  } else {
    let art = place(src.art);
    if (o.type === 'stamp') {
      base = stampPlate(o, art);
      ({ edge: base, long } = scalloped(o, base));
      top = o.plateHeight + o.relief;
      solids.push(upright(o.plateHeight, base), stampPart(o, o.plateHeight, o.relief, art));
      raised = upright(top, art); notes.push(...roundNote(o, o.relief, art));
    } else {
      const outside = o.outerBorder === 'stamp', gap = o.wall / 2 + o.gap;
      let line = [], keep = [];
      for (const pc of pieces(outside ? union(outers(offset(art, gap)), []) : art)) {
        if (outside) { line.push(pc[0]); continue; } // the cutter goes around the whole drawing
        // A drawn outline becomes the blade itself; a solid shape is cut around its edge.
        const w = isLineArt(pc) ? meanWidth(pc) : 0, mid = w ? offset([pc[0]], -w / 2) : [pc[0]];
        line = line.concat(mid); keep = keep.concat(w ? both(offset([pc[0]], -1.35 * w), offset(mid, -gap)) : offset(mid, -gap));
      }
      line = outers(union(line, [])); // only the outermost boundary cuts
      ({ edge: line, long } = scalloped(o, line));
      keep = union(keep, []);
      const whole = art;
      if (!outside) art = offset(offset(both(art, keep), -0.12), 0.12);
      const ring = t => offset(line, t / 2, J.jtRound, E.etClosedLine);
      const some = areaOf(art) > 0.2 * U * U, relief = o.twoPieces ? o.relief : Math.min(o.relief, o.bladeHeight - 0.5), z0 = o.twoPieces ? o.borderHeight : o.plateHeight;
      const stamp = [], cutter = [edge = wallPart(o, z0, z0 + o.bladeHeight, ring)];
      if (some) {
        stamp.push(stampPart(o, o.plateHeight, relief, art));
        raised = upright(o.plateHeight + relief, art); notes.push(...roundNote(o, relief, art));
      } else if (areaOf(whole) > 0) notes.push(`Only an outline was found, so there is nothing inside it to stamp${o.twoPieces ? ', and only the cutter was made' : ''}.`);
      if (o.twoPieces) {
        const foot = cutterFoot(o, ring(Math.max(o.borderWidth, o.wall)));
        cutter.push(...foot.solids); notes.push(...looseNote(foot.base));
        if (some) {
          // The plate goes around the whole drawing, so it is the same as that of a stamp made from it.
          const plate = stampPlate(o, whole), [put1, put2] = sideBySide(plate, foot.base), near = offset(put1(plate), 1);
          stamp.push(upright(o.plateHeight, plate));
          solids.push(...stamp.map(s => moved(s, put1)), ...cutter.map(s => moved(s, put2)));
          partOf = (x, y) => (within(near, x * U, y * U) ? 1 : 2); names = ['stamp', 'cutter'];
        } else solids.push(...cutter);
      } else {
        base = join(union(outers(offset(line, Math.max(o.borderWidth, o.wall) / 2)), []), 6);
        solids.push(upright(o.plateHeight, base), ...stamp, ...cutter);
      }
    }
  }
  const thin = () => tooThin(edge?.at(edge.top) ?? [], raised?.at(raised.top) ?? [], +o.nozzle, roller ? 'pattern' : 'stamp');
  return { solids, roller, drawn, notes, size, nat, thin, long, partOf, names };
}

/** Says what is too thin for the nozzle, or '' when nothing is. Much quicker than building. */
export const checkThin = (src, o) => plan(src, o).thin();

/** The same, with how long the outer edge is before scallops, in mm. */
export function check(src, o) {
  const { thin, long } = plan(src, o);
  return { thin: thin(), long };
}

/**
 * Builds the solid. `o` is a normalized options object plus `unit` (mm per SVG unit).
 * `parts` says which part each triangle belongs to, counted from 1, and `names` is set when those parts are separate objects.
 */
export function build(src, o) {
  const { solids, roller, drawn, notes, size, nat, partOf, names } = plan(src, o);

  for (const r of [0.02, 0.035, 0.05, 0.08]) {
    const sections = slice(solids, r);
    if (sections.length < 2) throw Error('The shape is too thin to build at this size.');
    let mesh = null;
    try { mesh = skin(sections, solids, roller && unroll(roller)); if (roller) mesh = trim(bend(mesh, roller), roller.length); mesh = finish(mesh); } catch { /* retry with a wider clean-up */ }
    if (mesh && mesh.open === 0) {
      const foot = sections[0].pieces.flatMap(p => p.paths), b = box(foot);
      const across = roller && 2 * (roller.hole / 2 + sections.at(-1).z), overall = roller ? [across, across, roller.length] : [b.w / U, b.h / U, sections.at(-1).z];
      return { ...mesh, parts: partOf && partsOf(mesh.positions, partOf), names, drawn, notes, size, natural: nat, overall, pieces: pieces(foot).length };
    }
  }
  throw Error('This shape could not be made into a closed solid. Try a slightly different size or wall thickness.');
}

// The part that each triangle belongs to.
const partsOf = (p, partOf) => Uint8Array.from({ length: p.length / 9 }, (_, i) => partOf(...[0, 1, 2].map(j => (p[9 * i + j] + p[9 * i + 3 + j] + p[9 * i + 6 + j]) / 3)));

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
    const keep = new Map(last?.pieces.map(p => [p.key, p])); let inner;
    // What a piece may cover: the pieces below, a hair smaller, but not those that it is clear of.
    const below = paths => (inner ??= last.pieces.map(p => { const paths = offset(p.paths, -HAIR); return { paths, holes: paths.filter(q => C.Clipper.Area(q) < 0), ...box(paths) }; }))
      .filter(p => meets(p, paths)).flatMap(p => p.paths);
    const list = pieces(tidy(union(parts.flat(), []), r)).map(paths => {
      const key = paths.map(keyOf).sort().join('|');
      if (keep.has(key)) return keep.get(key);
      const fit = (last ? both(paths, below(paths)) : paths).map(straighten).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.005 * U * U);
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
// Whether outlines can touch a piece: they don't when they are beside it or in one of its holes.
function meets(piece, paths) {
  const b = box(paths);
  if (b.x0 > piece.x1 || b.x1 < piece.x0 || b.y0 > piece.y1 || b.y1 < piece.y0) return false;
  return !piece.holes.some(h => paths.every(p => p.every(q => C.Clipper.PointInPolygon(q, h) === 1)));
}
// The same for any starting point, so equal outlines can be recognised.
function keyOf(p) {
  let k = 0;
  p.forEach((q, i) => { if (q.X < p[k].X || q.X === p[k].X && q.Y < p[k].Y) k = i; });
  return p.map((_, i) => { const q = p[(k + i) % p.length]; return q.X + ',' + q.Y; }).join(' ');
}

// Where a point of the ring that a roller is laid out as lies on the unrolled surface.
const unroll = ({ repeat }) => { const around = repeat.around * U; return { around, place: ([x, y]) => [Math.atan2(y, x) / 2 / Math.PI * around, Math.hypot(x, y)] }; };
// The ring that a roller is laid out as gets wider toward one end, so triangles that are neat there are
// slivers across the slopes once it is rolled up. This turns edges between two triangles, but never an
// outline, until they are neat at `real`, the places of the points on the unrolled surface, which
// meets itself again after `around`.
function reflow(faces, plan, real, outlines, around) {
  const N = plan.length, key = (a, b) => Math.min(a, b) * N + Math.max(a, b), fixed = new Set(outlines.map(([a, b]) => key(a, b))), at = new Map();
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  // The angle at p between a and b on the unrolled surface.
  const across = (p, q) => { const d = q[0] - p[0]; return d - around * Math.round(d / around); };
  const angle = (p, a, b) => {
    const [ax, ay, bx, by] = [across(p, a), a[1] - p[1], across(p, b), b[1] - p[1]];
    return Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by);
  };
  const link = (e, from, to) => { const l = at.get(e), i = l.indexOf(from); l[i] = to; };
  faces.forEach((f, i) => f.forEach((a, j) => { const e = key(a, f[(j + 1) % 3]); if (!fixed.has(e)) at.set(e, [...(at.get(e) ?? []), i]); }));
  const todo = [...at.keys()], waiting = new Set(todo);
  for (let left = 20 * todo.length; todo.length && left > 0; left--) {
    const e = todo.pop(), two = at.get(e); waiting.delete(e);
    if (two?.length !== 2) continue;
    const a = Math.floor(e / N), b = e % N, [c, d] = two.map(i => faces[i].find(p => p !== a && p !== b));
    if (at.has(key(c, d)) || fixed.has(key(c, d))) continue;
    if (angle(real[c], real[a], real[b]) + angle(real[d], real[a], real[b]) <= Math.PI + 1e-6) continue;
    const s = side(plan[c], plan[d], plan[a]), t = side(plan[c], plan[d], plan[b]);
    if (!s || !t || s === t) continue; // it only fits when the four corners bulge outward
    const [i, j] = two;
    faces[i] = [c, d, a]; faces[j] = [c, d, b];
    at.delete(e); at.set(key(c, d), [i, j]);
    if (at.has(key(a, d))) link(key(a, d), j, i);
    if (at.has(key(b, c))) link(key(b, c), i, j);
    for (const n of [key(a, c), key(a, d), key(b, c), key(b, d)]) if (at.has(n) && !waiting.has(n)) { waiting.add(n); todo.push(n); }
  }
}
const FLAT = { around: 1e12, place: ([x, y]) => [x, y] };
// Makes a function for how far a point is from outlines, up to `reach`. It sorts them by the squares they pass through.
function near(paths, reach, place, around) {
  const cells = new Map(), cell = Math.max(reach, 200);
  for (const path of paths) {
    const at = path.map(q => place([q.X, q.Y]));
    at.forEach((p, n) => {
      const r = at[(n + 1) % at.length], x = r[0] - p[0], q = [p[0] + x - around * Math.round(x / around), r[1]];
      for (const shift of [-around, 0, around]) {
        const s = [p[0] + shift, p[1], q[0] + shift, q[1]];
        if (Math.min(s[0], s[2]) > around / 2 + cell || Math.max(s[0], s[2]) < -around / 2 - cell) continue;
        // Through every column of squares it crosses, only those beside the line.
        const [ax, ay, bx, by] = s[0] <= s[2] ? s : [s[2], s[3], s[0], s[1]], height = X => ay + (by - ay) * Math.max(0, Math.min(1, (X - ax) / (bx - ax || 1)));
        for (let i = Math.floor(ax / cell); i <= bx / cell; i++) {
          const [lo, hi] = bx - ax < 1 ? [Math.min(ay, by), Math.max(ay, by)] : [height(i * cell), height((i + 1) * cell)].sort((m, n) => m - n);
          for (let j = Math.floor(lo / cell); j <= hi / cell; j++) { const k = `${i} ${j}`; cells.has(k) ? cells.get(k).push(s) : cells.set(k, [s]); }
        }
      }
    });
  }
  return (x, y) => {
    let best = reach; const ci = Math.floor(x / cell), cj = Math.floor(y / cell);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const [ax, ay, bx, by] of cells.get(`${i} ${j}`) ?? []) {
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
    return best;
  };
}
// Where two slopes meet between one section and the next, in a valley or on a ridge, there are only
// corners at one height to join up, which would leave flat steps along the crease. This adds a point in
// the middle of every edge across it, as high as the slopes are there.
// `parts` are the sloped parts at these heights, and `place` and `around` are those of `unroll`.
function crease(faces, pts, outlines, parts, { place, around }, [low, high]) {
  const N = 1e7, key = (a, b) => Math.min(a, b) * N + Math.max(a, b);
  const slopes = parts.map(s => ({ s, reach: Math.abs(s.grow(low) - s.grow(high)) * U })).filter(s => s.reach > 1).map(({ s, reach }) => ({ reach, from: { [low]: near(s.at(low), reach, place, around), [high]: near(s.at(high), reach, place, around) } }));
  if (!slopes.length) return;
  const fixed = new Set(outlines.map(([a, b]) => key(a, b)));
  const middles = new Map();
  const middle = (a, b) => {
    const k = key(a, b), z = pts[a][2];
    if (z !== pts[b][2] || fixed.has(k)) return null;
    if (!middles.has(k)) {
      const p = place(pts[a]), q = place(pts[b]), dx = q[0] - p[0], y = (p[1] + q[1]) / 2; let x = p[0] + (dx - around * Math.round(dx / around)) / 2;
      x -= around * Math.round(x / around);
      const far = Math.min(...slopes.map(s => s.from[z](x, y) / s.reach)); // the highest of the slopes, or the end of the one below
      if (far < 0.02) middles.set(k, null);
      else { middles.set(k, pts.length); pts.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2, z + ((z === low ? high : low) - z) * Math.min(far, 0.98)]); }
    }
    return middles.get(k);
  };
  for (const f of faces.splice(0)) {
    const m = f.map((a, i) => middle(a, f[(i + 1) % 3])), n = m.filter(i => i !== null).length;
    if (!n) { faces.push(f); continue; }
    if (n === 3) { faces.push([f[0], m[0], m[2]], [f[1], m[1], m[0]], [f[2], m[2], m[1]], m); continue; }
    // Turn it so that the first edge has a point, and with two of them the second as well.
    const at = n === 1 ? m.findIndex(i => i !== null) : (m.indexOf(null) + 1) % 3, [a, b, c] = [0, 1, 2].map(i => f[(at + i) % 3]), p = m[at], q = m[(at + 1) % 3];
    if (n === 1) faces.push([a, p, c], [p, b, c]); else faces.push([p, b, q], [a, p, q], [a, q, c]);
  }
}
// Closes the surface over the sections: upright walls where a piece stays the same,
// and slopes or flat steps from one outline to the next where it changes.
// `flat` is given for a roller, see `unroll`.
function skin(sections, solids, flat) {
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
    const plan = pts.map(([x, y]) => [x, y]), faces = cdt2d(plan, edges, { exterior: false });
    if (flat) {
      const real = plan.map(flat.place);
      reflow(faces, plan, real, edges, flat.around);
    }
    if (rings.length > 1 && rings[0][1] < rings[1][1]) {
      const [low, high] = rings.map(r => r[1]);
      crease(faces, pts, edges, solids.filter(s => s.grow && s.levels[0] <= low + 0.001 && s.top >= high - 0.001), flat ?? FLAT, [low, high]);
    }
    for (const [a, b, c] of faces) {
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
  return { v, tri };
}
// Checks that the surface is closed, and lists its triangles.
function finish({ v, tri }) {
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
