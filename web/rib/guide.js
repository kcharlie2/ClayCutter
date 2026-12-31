// Pictures that show what each input does, drawn from the settings and the line in use.
import { extent } from '../../src/rib/line.js';
import { small } from '../inches.js';

const W = 360, H = 190, f = n => +n.toFixed(2);
const mm = n => `${f(n)} mm / ${small(n)} in`;
const text = (x, y, t, cls = 'name', anchor = 'start') => `<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${anchor}">${t}</text>`;
const path = (d, cls) => `<path d="${d}" class="${cls}"/>`;
const poly = (pts, cls, more = '') => path('M' + pts.map(p => p.map(f).join(' ')).join('L') + 'Z' + more, cls);
const trace = pts => path('M' + pts.map(p => p.map(f).join(' ')).join('L'), 'trace');
const both = 'marker-start="url(#head)" marker-end="url(#head)"', end = 'marker-end="url(#head)"';
const arrow = (x0, y0, x1, y1, m = both) => `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" class="arrow" ${m}/>`;
const label = (x, y, name, value, anchor) => text(x, y - 3, name, 'name', anchor) + text(x, y + 14, value, 'value', anchor);
/** An up-and-down measurement at x. Short ones get arrows from outside. */
function tall(x, y0, y1, from, name, value, side = 1) {
  const [a, b] = [Math.min(y0, y1), Math.max(y0, y1)];
  return path(`M${f(from)} ${f(a)}H${f(x + 5 * side)}M${f(from)} ${f(b)}H${f(x + 5 * side)}`, 'ext') + (b - a < 24 ? arrow(x, a - 18, x, a, end) + arrow(x, b + 18, x, b, end) : arrow(x, a, x, b)) + label(x + 10 * side, (a + b) / 2, name, value, side > 0 ? 'start' : 'end');
}
/** A side-to-side measurement at y, its label above or below. */
function wide(y, x0, x1, from, name, value, below = true) {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], m = Math.min(Math.max((a + b) / 2, 75), W - 75);
  return path(`M${f(a)} ${f(from)}V${f(y + (below ? 5 : -5))}M${f(b)} ${f(from)}V${f(y + (below ? 5 : -5))}`, 'ext') + (b - a < 24 ? arrow(a - 18, y, a, y, end) + arrow(b + 18, y, b, y, end) : arrow(a, y, b, y)) + label(m, below ? y + 19 : y - 23, name, value, 'middle');
}

// ---------- the three views ----------
/** The rib cut across, working edge on the left. */
function across({ p }, draw) {
  const T = p.thick, E = p.sides === 'none' ? T : p.edge, w = p.sides === 'none' ? 0 : p.taper, c = Math.min(p.soft, p.sides === 'both' ? T / 2 : T);
  const long = Math.max(26, w * 1.7), s = Math.min(200 / long, 78 / T), x = v => 40 + v * s, y = v => 100 + T * s / 2 - v * s, two = p.sides === 'both', lo = two ? (T - E) / 2 : 0;
  const body = [[0, lo], [0, lo + E], [w, T], [long, T], [long, 0], [w, 0]].map(([a, b]) => [x(a), y(b)]);
  return poly(body, 'solid') + draw({ T, E, w, c, lo, x, y, long, s });
}
/** The rib seen flat, scaled to fit. */
function flat({ shape, line }, draw, room = [120, 26]) {
  const e = extent(shape.poly), s = Math.min((W - 40 - room[0]) / (e.x1 - e.x0), (H - 24 - room[1]) / e.y1), x = v => 40 + (v - e.x0) * s, y = v => 12 + room[1] / 2 + (e.y1 - v) * s, at = l => l.map(([a, b]) => [x(a), y(b)]);
  return poly(at(shape.poly), 'far', shape.hole ? 'M' + at(shape.hole.pts).map(q => q.map(f).join(' ')).join('L') + 'Z' : '') + draw({ x, y, s, at, e, line });
}
/** The pot cut in half. */
function sliced({ pot, line }, draw, room = [130, 50]) {
  const w = pot.wide, s = Math.min((W - 30 - room[0]) / (2 * w), (H - 20 - room[1]) / (pot.H + 3)), cx = 20 + w * s, y = v => 14 + (pot.H + 3 - v) * s, at = k => pot.pts.map(([a, b]) => [cx + k * a * s, y(b)]);
  return poly(at(-1), 'clay') + poly(at(1), 'clay') + draw({ cx, y, s, x: v => cx + v * s, w, line });
}

/** The rib against the finished pot. */
function together({ shape, line, pot }) {
  const e = extent(shape.poly), s = Math.min(250 / (pot.wide + e.x1), 150 / e.y1), cx = 20 + pot.wide * s, at = l => l.map(([a, b]) => [cx + a * s, 168 - b * s]), side = at(line);
  const [ex, ey] = side[Math.round(side.length * 0.8)], back = cx + e.x1 * s;
  return poly([...at(line.map(([a, b]) => [-a, b])).reverse(), ...side], 'clay') + poly(at(shape.poly), 'solid', shape.hole ? 'M' + at(shape.hole.pts).map(q => q.map(f).join(' ')).join('L') + 'Z' : '') + trace(side)
    + text(cx, 100, 'Pot', 'name', 'middle') + path(`M${f(back + 8)} ${f(ey)}H${f(ex)}`, 'ext') + text(back + 12, ey + 5, 'Working edge') + text(back + 12, 140, 'Rib');
}

const PICTURES = {
  '': ['Rib tool', 'Side view, against the pot', 'A flat tool that shapes a pot on the wheel. One edge is cut to your line, and the turning clay takes its shape.', together],
  thick: ['Thickness', 'Cut across the rib', 'How thick the body is. Thicker is stiffer and easier to hold.', c => across(c, ({ T, x, y, long }) => tall(x(long) + 16, y(0), y(T), x(long), 'Thickness', mm(T)))],
  sides: ['Taper', 'Cut across the rib', 'Thins the rib toward the edge that touches the clay. One side prints flat on the bed, with no supports.', c => across(c, ({ E, w, lo, x, y, T }) => (w ? poly([[x(0), y(lo)], [x(0), y(lo + E)], [x(w), y(T)], [x(w), y(0)]], 'hot') + text(x(w) + 8, y(T) - 10, 'Tapered part') : text(x(0), y(T) - 10, 'No taper: full thickness to the edge')))],
  edge: ['Thickness at the edge', 'Cut across the rib', 'How thick the rib is where it meets the clay. Thinner cuts a crisper line, thicker compresses more and lasts longer.', c => across(c, ({ E, lo, x, y, T }) => path(`M${f(x(0))} ${f(y(lo))}V${f(y(lo + E))}`, 'trace') + arrow(x(0) - 8, y(lo + E) - 20, x(0) - 8, y(lo + E), end) + arrow(x(0) - 8, y(lo) + 20, x(0) - 8, y(lo), end) + text(x(0) - 12, y(0) + 40, 'At the edge') + text(x(0) + 86, y(0) + 40, mm(E), 'value'))],
  taper: ['Width of the taper', 'Cut across the rib', 'How far back the slope starts. Wider gives a gentler slope.', c => across(c, ({ w, x, y }) => wide(y(0) + 14, x(0), x(w), y(0), 'Taper', mm(w)))],
  soft: ['Softened grip edges', 'Cut across the rib, at the back', 'Takes the sharp corner off the edges you hold. The bottom stays square so the rib stands on the wheel.', ({ p }) => { const T = p.thick, s = Math.min(82 / T, 16), c = Math.min(p.soft, p.sides === 'both' ? T / 2 - 0.3 : T - 0.6), x = v => 220 + v * s, y = v => 110 + T * s / 2 - v * s, two = p.sides === 'both'; return poly([[-13, 0], [two ? -c : 0, 0], ...(two ? [[0, c]] : []), [0, T - c], [-c, T], [-13, T]].map(([a, b]) => [x(a), y(b)]), 'solid') + path(`M${f(x(-c))} ${f(y(T))}L${f(x(0))} ${f(y(T - c))}`, 'trace') + label(x(0) + 12, y(T) + 2, 'Softened', mm(p.soft)); }],
  body: ['Body width', 'The rib seen flat', 'From the widest part of the pot to the back of the rib. This is the part you hold.', c => flat(c, ({ x, y, e, line }) => wide(y(0) + 10, x(extent(line).x1), x(e.x1), y(0), 'Body', mm(c.p.body)), [60, 90])],
  above: ['Extra above the rim', 'The rib seen flat', 'Lets the rib reach past the top of the pot, so the rim gets shaped too.', c => flat(c, ({ x, y, e, line }) => tall(x(e.x1) + 14, y(extent(line).y1), y(e.y1), x(line[line.length - 1][0]), 'Above the rim', mm(c.p.above)), [150, 44])],
  corner: ['Corner rounding', 'The rib seen flat', 'Rounds the two corners at the back, which sit in your palm.', c => flat(c, ({ x, y, e, s }) => { const r = Math.min(c.p.corner, e.y1 / 2) * s, X = x(e.x1), T = y(e.y1), B = y(0); return path(`M${f(X - r)} ${f(T)}A${f(r)} ${f(r)} 0 0 1 ${f(X)} ${f(T + r)}M${f(X)} ${f(B - r)}A${f(r)} ${f(r)} 0 0 1 ${f(X - r)} ${f(B)}`, 'trace') + label(X + 12, T + 16, 'Rounding', mm(c.p.corner)); })],
  hole: ['Grip hole', 'The rib seen flat', 'A hole for a finger, or to hang the rib up. Set it to 0 for none.', c => flat(c, ({ x, y, at, e }) => { const h = c.shape.hole; return h ? trace([...at(h.pts), at(h.pts)[0]]) + label(x(e.x1) + 12, y(h.cy), 'Hole', mm(2 * h.r)) : label(x(e.x1) + 12, y(e.y1 / 2), 'No hole', c.p.hole > 0 ? 'There is no room for it' : ''); })],
  height: ['Height', 'The pot cut in half', 'From the wheel to the rim, while the clay is wet.', c => sliced(c, ({ x, y, w }) => tall(x(w) + 14, y(0), y(c.pot.H), x(0), 'Height', mm(c.pot.H)))],
  width: ['Widest part', 'The pot cut in half', 'Across the pot where it is widest.', c => sliced(c, ({ x, y, line }) => { const r = extent(line).x1; return wide(y(0) + 10, x(-r), x(r), y(0), 'Widest', mm(2 * r)); })],
  foot: ['Foot', 'The pot cut in half', 'Across the bottom. This moves the whole line toward or away from the center of the pot and keeps its shape.', c => sliced(c, ({ x, y, line }) => { const r = line[0][0]; return wide(y(0) + 10, x(-r), x(r), y(0), 'Foot', mm(2 * r)); })],
  lock: ['Keep proportions', 'The pot cut in half', 'On: height and width change together. Off: the pot can be stretched.', c => sliced(c, ({ x, y, w }) => tall(x(w) + 14, y(0), y(c.pot.H), x(0), 'Height', mm(c.pot.H)) + arrow(x(-w), y(0) + 14, x(w), y(0) + 14))],
  wall: ['Wall of the pot', 'The pot cut in half', 'Only for the 3D view and how much the pot holds. The rib shapes the outside, and your hand sets the wall.', c => sliced(c, ({ x, y, w }) => { const j = Math.round(c.pot.pts.length * 0.2), [r, h] = c.pot.pts[j]; return arrow(x(r) + 20, y(h), x(r), y(h), end) + arrow(x(r - c.p.wall) - 20, y(h), x(r - c.p.wall), y(h), end) + label(x(w) + 24, y(h), 'Wall', mm(c.p.wall)); })],
  angle: ['Angle you hold it at', 'From above', 'At 0° the rib points straight at the center. Many potters lean it toward 45° so it glides. That makes curves shallower, and the 3D pot shows by how much.', ({ p }) => { const a = p.angle * Math.PI / 180, cx = 110, cy = 96, r = 62, X = cx + r, c = Math.cos(a), s = Math.sin(a), q = (u, v) => [X + u * c - v * s, cy + u * s + v * c]; return `<circle cx="${cx}" cy="${cy}" r="${r}" class="clay"/>` + path(`M${cx} ${cy}H${W - 40}`, 'dash') + poly([q(0, 0), q(14, -5), q(100, -5), q(100, 2), q(0, 2)], 'solid') + (p.angle ? path(`M${X + 70} ${cy}A70 70 0 0 1 ${f(X + 70 * c)} ${f(cy + 70 * s)}`, 'trace') : '') + text(X + 40, cy - 24, `${f(p.angle)}°`); }],
  shrink: ['Clay shrinkage', 'The pot after firing', 'Sizes here are for wet clay. This works out the size after firing, and does not change the rib. Your clay’s label gives the number.', c => sliced(c, ({ cx, y, s, line }) => { const k = 1 - c.p.shrink / 100, pts = line.map(([a, b]) => [a * k, b * k]); return trace([...pts.map(([a, b]) => [cx - a * s, y(b)]).reverse(), ...pts.map(([a, b]) => [cx + a * s, y(b)])]) + label(cx + c.pot.wide * s + 14, y(c.pot.H / 2), 'After firing', `${+(c.pot.H * k).toFixed(1)} mm tall`); })],
};
export const hasPicture = id => id in PICTURES;
/** @param c { p, line, shape, pot }: settings that are safe to draw, and what was made from them */
export function guide(id, c) {
  const [title, view, sentence, draw] = PICTURES[id];
  return { title, view, sentence, svg: `<svg class="rib" viewBox="0 0 ${W} ${H}" role="img" aria-label="${view}. ${sentence}"><defs><marker id="head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse" class="hot"><path d="M0 0L8 4L0 8Z"/></marker></defs>${draw(c)}</svg>` };
}
