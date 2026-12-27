// Turns outlines of text into a closed solid. From the bed up, a stamp is: the text
// and a border standing out from the back, the plate, and the text that presses the clay.
// Lengths are millimetres. Clipper works in whole microns (U units per mm).
import ClipperLib from 'clipper-lib';
import cdt2d from 'cdt2d';
import { balloon } from './balloon.js';

const C = ClipperLib, U = 1000;
const NZ = C.PolyFillType.pftNonZero, OP = C.ClipType;

function clip(type, a, b) {
  const c = new C.Clipper(), out = new C.Paths();
  c.StrictlySimple = true;
  if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(type, out, NZ, NZ);
  return out;
}
const union = (a, b = []) => clip(OP.ctUnion, a, b);
const cut = (a, b) => clip(OP.ctDifference, a, b);
const both = (a, b) => clip(OP.ctIntersection, a, b);
function offset(paths, mm) {
  if (!paths.length) return [];
  const o = new C.ClipperOffset(4, 0.02 * U), out = new C.Paths();
  o.AddPaths(paths, C.JoinType.jtRound, C.EndType.etClosedPolygon);
  o.Execute(out, mm * U);
  return out;
}
const areaOf = ps => ps.reduce((s, p) => s + C.Clipper.Area(p), 0);
function box(ps) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of ps) for (const q of p) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
  return { x0, y0, x1, y1 };
}
const rect = ({ x0, y0, x1, y1 }) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([X, Y]) => ({ X, Y }));
const grow = (b, m) => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
// Closes hairline gaps and pinch points, and drops needless vertices.
const tidy = (ps, r) => union(C.Clipper.CleanPolygons(offset(offset(ps, r), -r), 2).filter(p => p.length > 2 && Math.abs(C.Clipper.Area(p)) > 0.005 * U * U));

/** @param fine two passes of the printer's nozzle */
function printNotes(lines, text, fine) {
  // Sharp corners also narrow to nothing, so only longer stretches count.
  const notes = [], lost = (a, b) => cut(a, offset(b, 0.1)).some(p => { const { x0, y0, x1, y1 } = box([p]); return Math.hypot(x1 - x0, y1 - y0) > 3 * U; });
  if (lines.some((l, i) => i && areaOf(both(l, lines[i - 1])) > 0)) notes.push('Two lines of text run into each other. Raise the line spacing to separate them.');
  if (lost(text, offset(offset(text, -fine / 2), fine / 2))) notes.push(`Some strokes are under ${fine} mm wide, two lines of your nozzle, and may not print well. Use larger letters or a bolder font.`);
  if (lost(offset(offset(text, fine / 2), -fine / 2), text)) notes.push(`Some gaps are under ${fine} mm wide and may fill in. Use larger letters or a more open font.`);
  return notes;
}

/**
 * Builds one stamp.
 * @param lines the loops of each line of text, from `layout`
 * @param o normalized options
 */
export function build(lines, o) {
  const f = o.mirror ? -U : U;
  const inks = lines.map(l => union(l.map(p => p.map(([x, y]) => ({ X: Math.round(x * f), Y: Math.round(y * U) })))));
  const raw = union(inks.flat());
  if (!raw.length) throw Error('Type some text to make a stamp.');
  const notes = printNotes(inks, raw, o.fine);
  for (const r of [0.005, 0.02, 0.05, 0.08]) {
    const text = tidy(raw, r);
    if (!text.length) break;
    let mesh = null;
    const b = box(text), m = o.type === 'stamp' ? Math.round(o.basePad * U) : 0, foot = grow(b, m);
    try { mesh = skin(text, foot, o); } catch { /* retry with a wider clean-up */ }
    if (!mesh || mesh.open) continue;
    const parts = text.filter(p => C.Clipper.Area(p) > 0).length;
    if (o.type === 'letters' && parts > 1) notes.push(`This prints as ${parts} separate pieces.`);
    const size = b => [(b.x1 - b.x0) / U, (b.y1 - b.y0) / U];
    return { ...mesh, notes, text: size(b), overall: [...size(foot), mesh.top] };
  }
  throw Error('This text could not be made into a closed solid. Try a slightly different size.');
}

function skin(text, foot, o) {
  const cx = Math.round((foot.x0 + foot.x1) / 2), cy = Math.round((foot.y0 + foot.y1) / 2);
  const v = [], id = new Map(), tri = [];
  const at = (q, z) => { const key = `${q.X},${q.Y},${z}`; let i = id.get(key); if (i === undefined) { i = v.length / 3; id.set(key, i); v.push((q.X - cx) / U, (q.Y - cy) / U, z); } return i; };
  // A flat face between outlines, facing up or down.
  const face = (paths, z, up) => {
    const pts = [], idx = new Map(), edges = [];
    for (const p of paths) {
      const n = p.map(q => { const key = `${q.X},${q.Y}`; let i = idx.get(key); if (i === undefined) { i = pts.length; idx.set(key, i); pts.push(q); } return i; });
      n.forEach((a, i) => edges.push([a, n[(i + 1) % n.length]]));
    }
    if (!pts.length) return;
    for (const t of cdt2d(pts.map(q => [q.X, q.Y]), edges, { exterior: false })) {
      const [a, b, c] = t.map(i => pts[i]), ccw = (b.X - a.X) * (c.Y - a.Y) > (b.Y - a.Y) * (c.X - a.X);
      tri.push(...(ccw === up ? [a, b, c] : [a, c, b]).map(q => at(q, z)));
    }
  };
  // Upright sides. Outlines run counter-clockwise and holes clockwise, so sides face out.
  const sides = (paths, z0, z1) => {
    if (z1 > z0) for (const p of paths) p.forEach((a, i) => { const b = p[(i + 1) % p.length], a0 = at(a, z0), b0 = at(b, z0), a1 = at(a, z1), b1 = at(b, z1); tri.push(a0, b0, b1, a0, b1, a1); });
  };

  let top;
  const round = o.style === 'balloon' ? balloon(text, o.puff / 100) : null;
  const rise = round ? round.points.reduce((m, q) => Math.max(m, q.z), 0) : 0, outline = round ? round.outline : text;
  // The letters from one height up: straight sides, then a flat or rounded top.
  const letters = (from, height) => {
    const edge = from + (round ? Math.max(0, height - rise) : height);
    sides(outline, from, edge);
    if (round) for (const t of round.triangles) tri.push(...t.map(i => at(round.points[i], round.points[i].z + edge)));
    else face(text, edge, true);
    return edge + rise;
  };
  if (o.type === 'letters') { face(outline, 0, false); top = letters(0, round ? 0 : o.extrudeHeight); }
  else {
    const low = o.lowerExtrude, high = low + o.baseHeight, plate = rect(foot);
    if (low > 0) {
      // A border that would just touch the text overlaps it by a hair instead, so they join.
      const near = Math.abs(o.lowerBorder - o.basePad) < 0.02 ? o.basePad + 0.02 : o.lowerBorder;
      const inside = grow(foot, -Math.round(near * U));
      const edge = o.lowerBorder > 0, full = edge && (inside.x1 <= inside.x0 || inside.y1 <= inside.y0);
      const back = full ? [plate] : edge ? union([plate, rect(inside).reverse()], text) : text;
      const corners = new Set(plate.map(q => `${q.X},${q.Y}`)), isPlate = p => p.length === 4 && p.every(q => corners.has(`${q.X},${q.Y}`));
      const inner = back.filter(p => !isPlate(p));
      face(back, 0, false); // rests on the printer bed
      sides(inner, 0, low);
      face(edge ? inner : [plate, ...inner], low, false); // the recessed back of the plate
      sides([plate], edge ? 0 : low, high);
    } else { face([plate], 0, false); sides([plate], 0, high); }
    face([plate, ...outline], high, true);
    top = letters(high, o.extrudeHeight);
  }

  // Every edge must be walked equally often in both directions.
  const N = v.length / 3, edges = new Map(); let open = 0, volume = 0;
  for (let i = 0; i < tri.length; i += 3) for (let j = 0; j < 3; j++) {
    const a = tri[i + j], b = tri[i + (j + 1) % 3], key = Math.min(a, b) * N + Math.max(a, b);
    edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1));
  }
  for (const n of edges.values()) if (n) open++;
  const positions = new Float32Array(tri.length * 3);
  tri.forEach((t, i) => positions.set(v.slice(3 * t, 3 * t + 3), 3 * i));
  for (let i = 0; i < positions.length; i += 9) {
    const [a, b, c, d, e, g, h, k, l] = positions.subarray(i, i + 9);
    volume += (a * (e * l - g * k) - b * (d * l - g * h) + c * (d * k - e * h)) / 6;
  }
  return { positions, open, volume, top };
}
