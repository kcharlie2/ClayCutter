// Pictures that show what each input does. They are drawn from the settings in use,
// so they change as a slider moves. Pressing "Make 3D model" is not needed.
import { OPTIONS, TYPES, defaultFor } from '../src/options.js';
import { PRINTERS } from '../src/bambu.js';
import { lean, stampProfile, wallProfile } from '../src/profile.js';
import { scallops as lay } from '../src/scallop.js';
import { small } from './inches.js';

const W = 360, H = 190;
const f = n => +n.toFixed(2);
const mm = n => `${f(n)} mm / ${small(n)} in`;

// ---------- drawing pieces, in picture units ----------
const text = (x, y, t, cls = 'name', anchor = 'start') => `<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${anchor}">${t}</text>`;
const path = (d, cls) => `<path d="${d}" class="${cls}"/>`;
const rect = (x0, y0, x1, y1, cls) => path(`M${f(x0)} ${f(y0)}H${f(x1)}V${f(y1)}H${f(x0)}Z`, cls);
const poly = (pts, cls) => path('M' + pts.map(p => p.map(f).join(' ')).join('L') + 'Z', cls);
const guides = d => path(d, 'ext');
const both = 'marker-start="url(#tip)" marker-end="url(#tip)"', end = 'marker-end="url(#tip)"';
const arrow = (x0, y0, x1, y1, marks = both) => `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}" class="arrow" ${marks}/>`;
const label = (x, y, name, value, anchor) => text(x, value ? y - 3 : y + 5, name, 'name', anchor) + (value ? text(x, y + 14, value, 'value', anchor) : '');
/** An up-and-down measurement at x, with its label beside it. Short ones get arrows from outside. */
function tall(x, y0, y1, from, name, value, side = 1) {
  const short = Math.abs(y1 - y0) < 24, [a, b] = [Math.min(y0, y1), Math.max(y0, y1)];
  return guides(`M${f(from)} ${f(a)}H${f(x + 5 * side)}M${f(from)} ${f(b)}H${f(x + 5 * side)}`)
    + (short ? arrow(x, a - 18, x, a, end) + arrow(x, b + 18, x, b, end) : arrow(x, a, x, b))
    + label(x + 10 * side, (a + b) / 2, name, value, side > 0 ? 'start' : 'end');
}
/** A side-to-side measurement at y. `from` is where its guide lines start. */
function wide(y, x0, x1, from, name, value, at) {
  const short = x1 - x0 < 24, up = y < from ? -5 : 5;
  const [x, ly, anchor] = at ?? (short ? [x1 + 26, y, 'start'] : [(x0 + x1) / 2, y + (up > 0 ? 18 : -18), 'middle']);
  return guides(`M${f(x0)} ${f(from)}V${f(y + up)}M${f(x1)} ${f(from)}V${f(y + up)}`)
    + (short ? arrow(x0 - 20, y, x0, y, end) + arrow(x1 + 20, y, x1, y, end) : arrow(x0, y, x1, y))
    + label(x, ly, name, value, anchor);
}
const pointer = (x0, y0, x1, y1) => `<line x1="${x0}" y1="${y0}" x2="${f(x1)}" y2="${f(y1)}" class="lead"/><circle cx="${f(x1)}" cy="${f(y1)}" r="2.5" class="hot"/>`;

/** The outline of a raised line from a to b, sliced across, or of a sunken one. Up one side and down the other. */
function raisedLine(s, z0, relief, a, b, sunken = false) {
  const { levels, grow } = stampProfile(s, z0, relief, sunken), at = z => Math.max(grow(z), (a - b) / 2);
  return [...levels.map(z => [a - at(z), z]), ...[...levels].reverse().map(z => [b + at(z), z])];
}

// ---------- side view, sliced in half ----------
// `s` holds the settings in mm. Returns the drawing and where things ended up.
function side(type, s, { cx = 118, bottom = 160, fitH = 130, fitW = 205, max = 9, bar = false, cut = '' } = {}) {
  const cutter = type === 'cutter', stamp = type === 'stamp', z0 = cutter ? s.borderHeight : s.plateHeight;
  const relief = stamp ? s.relief : Math.min(s.relief, s.bladeHeight - 0.5), top = z0 + (stamp ? relief : s.bladeHeight);
  const border = Math.max(s.borderWidth, s.wall), d = Math.max(9, border * 0.75 + 2); // the walls stand at -d and d
  const inner = stamp ? 9 : d - s.wall / 2 - s.gap, half = stamp ? 9 + s.plateMargin : d + border / 2; // where the raised drawing and the base end
  const k = Math.min(max, fitH / top, fitW / 2 / half), X = x => cx + x * k, Y = z => bottom - z * k;
  const prof = stamp ? null : wallProfile(s, z0, top);
  const wallAt = (c, a = z0, b = top) => { // one wall between two heights
    const zs = [a, ...prof.levels.filter(z => z > a && z < b), b];
    return [...zs.map(z => [X(c - prof.width(z) / 2), Y(z)]), ...zs.reverse().map(z => [X(c + prof.width(z) / 2), Y(z)])];
  };
  let out = '';
  if (!stamp) out += rect(X(-d), Y(top), X(d), Y(cutter ? 0 : z0), 'far');
  if (cutter) {
    if (bar) out += rect(X(-d), Y(z0), X(d), Y(0), 'solid');
    for (const c of [-d, d]) out += rect(X(c - border / 2), Y(z0), X(c + border / 2), Y(0), 'solid');
  } else out += rect(X(-half), Y(z0), X(half), Y(0), cut === 'plate' ? 'hot' : 'solid');
  // The raised drawing: three lines of it, the outer two reaching as far out as it can.
  const lines = cutter ? [] : [[-inner, -inner + 3.4], [-1.7, 1.7], [inner - 3.4, inner]].filter(([a, b]) => b > a);
  for (const [a, b] of lines) out += poly(raisedLine(s, z0, relief, a, b).map(([x, z]) => [X(x), Y(z)]), 'solid');
  if (prof) for (const c of [-d, d]) out += poly(wallAt(c), 'solid');
  return { out, X, Y, k, d, z0, top, relief, half, inner, border, prof, wallAt, right: X(half), left: X(-half) };
}
// The tip of one wall enlarged, beside the whole thing.
function closeUp(type, s, draw) {
  const small = side(type, s, { cx: 62, bottom: 150, fitH: 100, fitW: 110, max: 5 });
  const zone = Math.min(Math.max(5, s.edgeHeight * 1.5), small.top - small.z0), low = small.top - zone;
  const k = Math.min(26, 115 / zone, 90 / s.wall), cx = 205, X = x => cx + x * k, Y = z => 150 - (z - low) * k;
  const zs = [low, ...small.prof.levels.filter(z => z > low), small.top].filter((z, i, a) => z !== a[i - 1]), w = small.prof.width;
  const shape = poly([...zs.map(z => [X(-w(z) / 2), Y(z)]), ...[...zs].reverse().map(z => [X(w(z) / 2), Y(z)])], 'solid');
  const r = 13, px = small.X(small.d), py = small.Y(small.top) + 6;
  return small.out + `<circle cx="${f(px)}" cy="${f(py)}" r="${r}" class="ring"/>` + guides(`M${f(px + r)} ${f(py)}L${f(X(-s.wall / 2) - 34)} ${f(Math.max(py, 46))}`)
    + shape + text(cx, 170, 'Close-up of the wall', 'sub', 'middle') + draw({ X, Y, w, low, top: small.top });
}

// ---------- views from above ----------
let clips = 0;
const oval = (cx, cy, rx, ry, cls, more = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${f(rx)}" ry="${f(ry)}" class="${cls}" ${more}/>`;
/** An oval cutter with bars across it. */
function above(kind, { cx, cy, rx, ry, bar, gap = 26, hot = true, line = 5 }) {
  const id = `clip${++clips}`, v = [], h = [];
  if (kind === 'bar') v.push(0);
  if (kind === 'cross') { v.push(0); h.push(0); }
  if (kind === 'grid') for (const [list, r] of [[v, rx], [h, ry]]) for (let i = -Math.floor(r / gap); i * gap < r; i++) list.push(i * gap);
  const bars = v.map(x => rect(cx + x - bar / 2, cy - ry, cx + x + bar / 2, cy + ry, hot ? 'hot' : 'solid')).join('') + h.map(y => rect(cx - rx, cy + y - bar / 2, cx + rx, cy + y + bar / 2, hot ? 'hot' : 'solid')).join('');
  return `<clipPath id="${id}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/></clipPath><g clip-path="url(#${id})">${bars}</g>` + oval(cx, cy, rx, ry, 'line', `stroke-width="${line}"`);
}
/** Small pictures side by side, with the one in use marked. */
const choices = (list, now, draw) => list.map(([id, name], i) => {
  const w = W / list.length, cx = f(w * (i + 0.5)), on = id === now;
  return (on ? `<rect x="${f(cx - w / 2 + 4)}" y="16" width="${f(w - 8)}" height="158" rx="8" class="pick"/>` : '') + draw(id, cx, on) + text(cx, 160, name, on ? 'name' : 'sub', 'middle');
}).join('');
// A leaf that leans to one side, so flipping and stretching show. About 60 wide and 80 tall around 0, 0.
const LEAF = 'M-22 40C-34 6 -22 -30 30 -40C34 4 18 34 -22 40Z', VEIN = 'M-22 40C-10 12 6 -10 30 -40';
const leaf = (cx, cy, sx, sy = sx, cls = 'solid') => `<g transform="translate(${cx} ${cy}) scale(${sx} ${sy})">${path(LEAF, cls)}${cls === 'solid' ? path(VEIN, 'vein') : ''}</g>`;

// ---------- trays ----------
const ellipse = (rx, ry) => Array.from({ length: 120 }, (_, i) => [rx * Math.cos(i * Math.PI / 60), ry * Math.sin(i * Math.PI / 60)]);
/** Both parts of an oval tray from above. `hot` is the part 2 or the scallops to point out. */
function trayTop(s, { cx = 118, cy = 98, fitW = 200, fitH = 140, hot = '', scallops = s.scallops } = {}) {
  const a = 50, b = 34, n = Math.round(s.scallopCount), plain = ellipse(a + s.trayRim, b + s.trayRim);
  const edge = scallops ? lay(plain, n, s.scallopPuff / 100).edge : plain, out = i => Math.max(...edge.map(p => p[i]));
  const k = Math.min(fitW / 2 / out(0), fitH / 2 / out(1)), at = ([x, y]) => [cx + x * k, cy - y * k];
  const ring = (outer, inner, cls) => `<path fill-rule="evenodd" class="${cls}" d="${[outer, inner].map(ps => 'M' + ps.map(p => at(p).map(f).join(' ')).join('L') + 'Z').join('')}"/>`;
  const step = edge.length / n, dips = [0, 1].map(i => at(edge[Math.round(i * step)])), tip = at(edge[Math.round((n - 1.5) * step) % edge.length]);
  return { k, a, b, edge, dips, tip, at, X: x => cx + x * k, Y: y => cy - y * k,
    out: (scallops ? ring(edge, plain, hot === 'scallops' ? 'hot' : 'solid') : '') + ring(plain, ellipse(a + 0.8 / k, b + 0.8 / k), hot === 'part2' ? 'hot' : 'solid') + poly(ellipse(a, b).map(at), 'far') };
}
// What scallops do to each type.
const EDGE = {
  cutter: 'the outermost line, so the cutter cuts a scalloped edge. The lines inside stay the same.',
  stamp: 'the edge of the plate. The drawing stays the same.',
  cutterstamp: 'the outer cutter, so it cuts a scalloped edge. The drawing inside it stays the same.',
  tray: 'the outer edge of part 2, so the rim of the tray is scalloped. Part 1 stays the same.',
};
/** The same for any type: an oval one from above, with its scallops pointed out. The plain edge is dashed where a wall moves. */
function scallopTop(type, s, { scallops = true, ...at } = {}) {
  if (type === 'tray') return trayTop(s, { ...at, scallops, hot: 'scallops' });
  const v = trayTop({ ...s, trayRim: 0 }, { ...at, scallops, hot: 'scallops' }), [cx, cy] = [v.X(0), v.Y(0)], drawing = type === 'cutter' ? oval(cx, cy, 14 * v.k, 10 * v.k, 'line', 'stroke-width="3"') : leaf(cx, cy, 0.5 * v.k);
  if (type === 'stamp') return { ...v, out: v.out + drawing };
  const wall = `<path class="${scallops ? 'trace' : 'line'}" stroke-width="4" d="M${v.edge.map(p => v.at(p).map(f).join(' ')).join('L')}Z"/>`;
  return { ...v, out: (type === 'cutterstamp' ? poly(v.edge.map(v.at), 'far') : '') + (scallops ? oval(cx, cy, v.a * v.k, v.b * v.k, 'dash') : '') + wall + drawing };
}
// Where the lines of a design are, across the middle of a tray.
const MARKS = [[-15, -10], [-3, 3], [10, 15]];
/** The parts lying on the clay with the design facing down, sliced in half. */
function traySide(s, { cx = 112, bottom = 140, max = 3.4, plate = 'solid' } = {}) {
  const design = s.trayDesign !== 'none', depth = design ? s.trayDepth : 0, clay = 6, half = 22, rim = 9;
  const k = Math.min(max, 118 / (s.plateHeight + depth + clay)), X = x => cx + x * k, Y = z => bottom - z * k, top = clay + depth;
  let out = rect(X(-half - rim), Y(clay), X(half + rim), Y(0), 'far') + rect(X(-half), Y(top + s.plateHeight), X(half), Y(top), plate);
  if (s.trayDesign === 'sunken') for (const [a, b] of MARKS) out += rect(X(a), Y(top), X(b), Y(clay), 'solid');
  if (s.trayDesign === 'raised') [-half, ...MARKS.flat(), half].forEach((x, i, all) => { if (i % 2 === 0) out += rect(X(x), Y(top), X(all[i + 1]), Y(clay), 'solid'); });
  for (const side of [-1, 1]) { const [a, b] = [X(side * (half + 0.7)), X(side * (half + rim))].sort((p, q) => p - q); out += rect(a, Y(clay + s.plateHeight), b, Y(clay), plate); }
  return { out, X, Y, k, clay, top, right: X(half + rim), inner: X(half), design };
}
/** The finished tray, sliced in half. */
function trayClay(cx, y, k, design, cls) {
  const t = 5, half = 22, rise = 6, run = 9, inside = design === 'none' ? [] : MARKS.flatMap(([a, b]) => { const h = design === 'raised' ? t + 2.5 : t - 2.5; return [[a, t], [a, h], [b, h], [b, t]]; });
  return poly([[-half, t], ...inside, [half, t], [half + run - 1.5, t + rise], [half + run + 1.5, rise + 1], [half + 1.5, 0], [-half - 1.5, 0], [-half - run - 1.5, rise + 1], [-half - run + 1.5, t + rise]].map(([x, z]) => [cx + x * k, y - z * k]), cls);
}

// ---------- rollers ----------
// Where the lines of the pattern are, as degrees around the roller.
const SPOTS = [0, 45, 90, 135, 180, 225, 270, 315];
/** A roller seen from its end, sliced across. The pattern is a few lines of it. `hot` is the hole or the pattern to point out. */
function rollerEnd(s, { cx = 118, cy = 96, fit = 82, hot = '', radius = 16 } = {}) {
  const sunken = s.rollerPattern === 'sunken', depth = sunken ? Math.min(s.relief, radius * 0.6) : s.relief, far = radius + (sunken ? 0 : depth), k = Math.min(5, fit / far);
  const at = (r, a) => [cx + r * k * Math.cos(a), cy - r * k * Math.sin(a)], half = 1.5, base = sunken ? radius - depth : radius;
  const pts = SPOTS.flatMap(d => {
    const mid = d * Math.PI / 180, line = raisedLine(s, base, depth, -half, half, sunken), room = Math.PI / SPOTS.length * 0.98;
    // A sunken line runs down one side and up the other.
    const spot = (sunken ? [...line.slice(0, line.length / 2).reverse(), ...line.slice(line.length / 2).reverse()] : line).map(([x, r]) => [r, mid + Math.max(-room, Math.min(room, x / radius))]);
    const from = spot.at(-1)[1], to = mid + 2 * Math.PI / SPOTS.length - (spot.at(-1)[1] - mid); // the plain surface up to the next one
    return [...spot, ...[1, 2, 3, 4, 5].map(i => [radius, from + (to - from) * i / 6])].map(p => at(...p));
  });
  const hole = Math.min(2 * radius * s.rollerHole / 100, Math.max(0, 2 * (radius - (sunken ? depth : 0) - 1.5))) / 2;
  const line = SPOTS.map(d => raisedLine(s, base, depth, -half, half, sunken).map(([x, r]) => at(r, d * Math.PI / 180 + x / radius)));
  return { at, k, radius, depth, base, far, hole, cx, cy,
    out: poly(pts, 'solid') + (hot === 'pattern' ? line.map(p => poly(p, sunken ? 'hot soft' : 'hot')).join('') : '') + (hole > 0 ? oval(cx, cy, hole * k, hole * k, hot === 'hole' ? 'hot' : 'sheet') : '') };
}
/** The surface of a roller unrolled flat, with the pattern in its rows and columns, up to six of each. */
function unrolled(s, { hot = '', x0 = 14, y0 = 26, fitW = 236, fitH = 118 } = {}) {
  const high = s.rollerAround === 'height', w = high ? 80 : 58, h = high ? 58 : 80, real = 40 / w; // a drawing that goes 40 mm around
  const asked = Math.round(s.rollerRepeat), part = asked > 1 ? s.rollerShift % 100 / 100 : 0, n = Math.min(part ? asked + asked % 2 : asked, 6), rows = Math.min(Math.round(s.rollerRows), 6);
  const gap = s.rollerGap / real, space = s.rollerRowGap / real, ends = s.rollerEnds / real, pitch = w + gap, rise = h + space, shift = part * rise;
  const wide = n * pitch, tall = rows * rise + 2 * ends, k = Math.min(1.2, fitW / wide, fitH / tall), X = x => x0 + x * k, Y = y => y0 + y * k, id = `clip${++clips}`;
  const one = (i, y) => `<g transform="translate(${f(X((i + 0.5) * pitch))} ${f(Y(y))}) scale(${f(k)})${high ? ' rotate(-90)' : ''} translate(-2 0)">${path(LEAF, hot === 'shift' && i % 2 ? 'hot' : 'solid')}${path(VEIN, 'vein')}</g>`;
  let out = rect(X(0), Y(0), X(wide), Y(tall), 'far'), all = '';
  const bands = (at, size) => at.map(y => rect(X(0), Y(y), X(wide), Y(y + size), 'hot soft')).join('');
  if (hot === 'gap' && gap > 0) for (let i = 0; i < n; i++) out += rect(X((i + 1) * pitch - gap / 2), Y(0), X(Math.min((i + 1) * pitch + gap / 2, wide)), Y(tall), 'hot soft') + (i ? '' : rect(X(0), Y(0), X(gap / 2), Y(tall), 'hot soft'));
  if (hot === 'rowGap' && space > 0) out += bands([0, tall - space / 2], space / 2) + bands(Array.from({ length: rows - 1 }, (_, j) => (j + 1) * rise - space / 2), space);
  for (let i = 0; i < n; i++) for (let j = 0; j <= (i % 2 && shift ? rows : rows - 1); j++) all += one(i, ends + (j + 0.5) * rise - (i % 2 ? shift : 0));
  out += `<clipPath id="${id}">${rect(X(0), Y(ends), X(wide), Y(tall - ends), '')}</clipPath><g clip-path="url(#${id})">${all}</g>`;
  if (hot === 'ends') out += rect(X(0), Y(0), X(wide), Y(ends), 'hot') + rect(X(0), Y(tall - ends), X(wide), Y(tall), 'hot');
  return { out, X, Y, k, n, rows, w, h, gap, space, ends, pitch, rise, shift, wide, tall };
}
/** A roller lying down, with the drawing on it. */
function lying(cx, cy, r, long, turn, on) {
  return rect(cx - long / 2, cy - r, cx + long / 2, cy + r, 'far') + oval(cx + long / 2, cy, r * 0.35, r, 'far') + oval(cx - long / 2, cy, r * 0.35, r, 'solid')
    + `<g transform="translate(${cx + 6} ${cy}) scale(${f(r / 52)})${turn ? ' rotate(90)' : ''}">${path(LEAF, on ? 'hot' : 'solid')}${path(VEIN, 'vein')}</g>`;
}
const FLAT = 'The surface unrolled flat';
const upTo = s => (s.rollerAround === 'height' ? 'height' : 'width');
/** One raised or sunken line, enlarged. Used where the shape of a line is what changes. */
function lineUp(type, s) {
  const sunken = type === 'roller' && s.rollerPattern === 'sunken', depth = s.relief, wide = 4, spread = lean(s.stampTaper, depth) + (sunken ? Math.min(s.topRound, depth) : 0);
  const base = Math.min(3, depth), k = Math.min(26, 112 / (depth + base), 95 / (wide / 2 + spread + 1.5)), cx = 118, X = x => cx + x * k, Y = z => 150 - z * k;
  const line = raisedLine(s, base, depth, -wide / 2, wide / 2, sunken), end = Math.max(wide / 2 + spread + 1.5, 95 / k), pts = line.map(([x, z]) => [X(x), Y(z)]), top = base + depth, m = line.length / 2;
  const out = sunken ? poly([[X(-end), Y(0)], [X(-end), Y(top)], ...pts.slice(0, m).reverse(), ...pts.slice(m).reverse(), [X(end), Y(top)], [X(end), Y(0)]], 'solid') : rect(X(-end), Y(base), X(end), Y(0), 'solid') + poly(pts, 'solid');
  const under = type === 'roller' ? 'Roller' : 'Plate';
  return { out: out + text(cx, 172, `Close-up of one ${sunken ? 'sunken' : 'raised'} line on the ${under.toLowerCase()}`, 'sub', 'middle'), X, Y, k, base, top, wide, sunken, end };
}

// ---------- one picture for each input ----------
const END = 'From the end, sliced across', NOTE = 'Side view, sliced in half', TOP = 'View from above';
// A setting that is off shows an example, so there is something to see.
const inUnit = (id, v) => (OPTIONS[id].unit ? `${f(v)}${OPTIONS[id].unit}` : mm(v));
const example = (s, id, v) => (s[id] > 0 ? [s, ''] : [{ ...s, [id]: v }, ` It is off now, and the picture shows ${inUnit(id, v)}.`]);

/** Whether scaling the drawing up makes its drawn lines and its filled shapes thicker. */
export function growth(type, { fillMode, trayDesign }) {
  if (type === 'tray' && trayDesign === 'none') return { line: 'only the outermost edge is used', shape: 'only the outermost edge is used' };
  if (type !== 'cutter') return { line: 'get thicker as you scale up', shape: 'get thicker as you scale up' };
  return { line: 'keep the line thickness you set', shape: { auto: 'thin ones thicken as you scale up', drawn: 'get thicker as you scale up', trace: 'cut around the edge at the line thickness you set' }[fillMode] };
}

// A drawing on a sheet of paper, for the settings that turn a picture into shapes.
const sheet = (x, w, inner, cls = 'sheet') => rect(x, 14, x + w, 134, cls) + inner;

const PICTURES = {
  cutoff: s => ['Your image', 'A bigger number takes in fainter marks, so lines get thicker. Lower it if shadows or smudges come through.',
    [[14, 'Lower', 0], [190, 'Higher', 1]].map(([x, name, more]) => sheet(x, 156, leaf(x + 60, 74, 1.1) + (more ? leaf(x + 60, 74, 1.1, 1.1, 'edge') : '')
      + path(`M${x + 112} 44c14 14 14 40 0 58`, more ? 'mark hot-line' : 'mark')) + text(x + 78, 156, name, 'name', 'middle')).join('') + text(180, 180, `Now ${f(s.cutoff ?? 50)}%`, 'value', 'middle')],
  speck: s => ['Your image', 'Spots and holes smaller than this are left out. The number is a share of the image’s longest side.',
    sheet(60, 170, leaf(135, 74, 1.2) + [[80, 40, 4], [205, 60, 5], [190, 112, 3], [84, 110, 5]].map(([x, y, r]) => oval(x, y, r, r, 'spot')).join('')) + pointer(250, 60, 211, 60) + label(254, 60, 'Left out', `under ${f(s.speck ?? 0.5)}%`)],
  swap: s => ['Your image', 'Off: the dark parts are used. On: the light parts are used, for light art on a dark background.',
    choices([[false, 'Off: dark parts'], [true, 'On: light parts']], !!s.swap, (on, cx) => rect(cx - 56, 26, cx + 56, 138, on ? 'solid' : 'sheet') + leaf(cx, 82, 1.1, 1.1, 'hot'))],
  even: s => ['Your image', 'For a photo of a drawing on paper. It removes shadows and uneven light, but can hollow out large dark areas.',
    choices([[false, 'Off'], [true, 'On: shadow removed']], !!s.even, (on, cx) => rect(cx - 56, 26, cx + 56, 138, 'sheet') + (on ? '' : poly([[cx + 56, 26], [cx + 56, 138], [cx - 30, 138]], 'hot soft')) + leaf(cx, 82, 1.1))],
  kinds(s, type) {
    const cutter = type === 'cutter', trace = cutter && s.fillMode === 'trace';
    const pair = (x, cls, name, grows) => oval(x + 24, 78, 18, 14, cls, 'stroke-width="5"') + arrow(x + 52, 78, x + 72, 78, end) + oval(x + 122, 78, 36, 28, cls, `stroke-width="${grows ? 10 : 5}"`)
      + text(x + 84, 142, name, 'name', 'middle') + text(x + 84, 160, grows ? 'Twice as thick at 2×' : 'Same thickness at 2×', 'sub', 'middle');
    const edges = x => [[24, 18, 14, 2.5], [122, 36, 28, 5]].map(([dx, rx, ry, h]) => oval(x + dx, 78, rx + h, ry + h, 'filled', 'stroke-width="3"') + oval(x + dx, 78, rx - h, ry - h, 'filled', 'stroke-width="3"')).join('') + arrow(x + 53, 78, x + 72, 78, end)
      + text(x + 84, 142, 'Filled shape', 'name', 'middle') + text(x + 84, 160, 'Its edges are cut', 'sub', 'middle');
    return [TOP, !cutter ? `Drawn lines and filled shapes both get thicker as you scale up.${type === 'cutterstamp' ? ' The outer cutter keeps the line thickness you set.' : ''}`
      : trace ? 'Everything is cut at the line thickness you set. A filled shape is cut around its edge, even a thin one.'
        : `A drawn line (a stroke) keeps the line thickness you set. ${s.fillMode === 'drawn' ? 'A filled shape (a closed path)' : 'A thin filled shape (a closed path)'} is the wall itself, so it gets thicker with the drawing.${s.fillMode === 'auto' ? ' A solid one is cut around its edge.' : ''}`,
    pair(6, 'drawn', 'Drawn line', !cutter) + (trace ? edges(186) : pair(186, 'filled', 'Filled shape', true))];
  },
  lines: () => [TOP, 'Only the lines in use go into the 3D model. Lines you leave out show dashed, and clicking one again brings it back. The others keep their size.',
    oval(130, 92, 100, 68, 'line', 'stroke-width="6"') + oval(95, 92, 22, 32, 'line', 'stroke-width="6"') + oval(165, 92, 22, 32, 'dash')
      + path('M186 104l0 26l7 -6l5 12l6 -3l-5 -11l9 -1z', 'hot') + pointer(252, 60, 187, 86) + label(256, 60, 'Left out') + pointer(252, 24, 196, 40) + label(256, 24, 'In use')],
  x: (s, type) => [TOP, `A bigger number makes it wider.${type === 'roller' ? (upTo(s) === 'width' ? ' The width goes around the roller, so the roller gets thicker.' : ' The width runs along the roller, so the roller gets longer.') : ''}`, leaf(165, 82, 1.4) + wide(158, 165 - 27 * 1.4, 165 + 31 * 1.4, 140, 'Width', '', [165, 172, 'middle'])],
  y: (s, type) => [TOP, `A bigger number makes it taller.${type === 'roller' ? (upTo(s) === 'height' ? ' The height goes around the roller, so the roller gets thicker.' : ' The height runs along the roller, so the roller gets longer.') : ''}`, leaf(150, 95, 1.6) + tall(222, 95 - 64, 95 + 64, 200, 'Height', '')],
  lock: s => [TOP, s.lock ? 'On: width and height change together, so the drawing keeps its shape.' : 'Off: width and height change on their own, so the drawing can stretch.',
    choices([[true, 'On'], [false, 'Off']], s.lock, (on, cx) => leaf(cx, 82, 0.75, 0.75, 'dash') + (on ? leaf(cx, 82, 1.25) : leaf(cx, 82, 1.9, 0.75)))],
  scale: () => [TOP, 'Multiplies the size set in the SVG file. 2 is twice as wide and twice as tall.', leaf(80, 92, 0.75) + arrow(128, 92, 172, 92, end) + leaf(245, 92, 1.5) + text(80, 150, '1×', 'sub', 'middle') + text(245, 176, '2×', 'name', 'middle')],
  mirror: (s, type) => [TOP, `Flips the shape left to right. Pressing into clay flips it back${type === 'cutter' ? ' if the blade faces the clay' : ''}.`,
    choices([[false, 'Off: as drawn'], [true, 'On: flipped']], s.mirror, (on, cx) => leaf(cx, 82, on ? -1.35 : 1.35, 1.35))],

  twoPieces: s => [NOTE, 'Off: the stamp and the cutter share one plate, so one press does both. On: you get a stamp and a cutter that you use one after the other. They print side by side.',
    choices([[false, 'Off: one piece'], [true, 'On: two pieces']], s.twoPieces, (on, cx, now) => {
      const at = { bottom: 128, fitH: 84, max: 6 }, out = on ? side('stamp', s, { ...at, cx: cx - 40, fitW: 68 }).out + side('cutter', s, { ...at, cx: cx + 40, fitW: 68, bar: s.handles !== 'none' }).out : side('cutterstamp', s, { ...at, cx, fitW: 120 }).out;
      return now ? out.replaceAll('class="solid"', 'class="hot"') : out;
    })],
  bladeHeight(s, type) {
    const v = side(type, s);
    return [NOTE, type === 'cutter' ? 'Measured from the top of the border. A bigger number makes the wall taller, and the border stays the same.' : 'Measured from the top of the plate. A bigger number makes the outer cutter taller, and the stamp stays the same.',
      v.out + tall(v.right + 22, v.Y(v.top), v.Y(v.z0), v.X(v.d) + 8, 'Cutter height', mm(s.bladeHeight))];
  },
  wall: (s, type) => [NOTE, 'A bigger number makes the wall thicker.' + (type === 'cutter' && !s.twoPieces ? ' Thin closed shapes keep the thickness they were drawn with.' : ''),
    closeUp(type, { ...s, wallTaper: 0 }, ({ X, Y, low }) => wide(Y(low) - 14, X(-s.wall / 2), X(s.wall / 2), Y(low), 'Line thickness', mm(s.wall)))],
  edge: (s, type) => [NOTE, 'The thickness of the very tip that cuts. A number below the line thickness makes a finer edge.',
    closeUp(type, s, ({ X, Y, w, top }) => wide(Y(top) - 12, X(-w(top) / 2), X(w(top) / 2), Y(top), 'Cutting edge', mm(Math.min(s.edge, s.wall))))],
  edgeHeight: (s, type) => [NOTE, 'How far below the tip the wall starts to get thinner. A bigger number makes a longer, gentler edge.',
    closeUp(type, s, ({ X, Y, top }) => { const h = Math.min(s.edgeHeight, s.bladeHeight * 0.6); return tall(X(s.wall / 2) + 18, Y(top), Y(top - h), X(s.wall / 2) + 3, 'Thins over', mm(h)); })],
  wallTaper(given, type) {
    const [s, off] = example(given, 'wallTaper', 3), v = side(type, { ...s, fillet: 0 }), w = v.prof.width(v.z0), y = v.Y(v.z0) - 6;
    const straight = [-v.d, v.d].map(c => `M${f(v.X(c - s.wall / 2))} ${f(v.Y(v.top))}V${f(v.Y(v.z0))}M${f(v.X(c + s.wall / 2))} ${f(v.Y(v.top))}V${f(v.Y(v.z0))}`).join('');
    return [NOTE, `How far the sides lean. 0° is straight. A bigger angle makes the wall thicker toward the base, so pressing deeper cuts a wider line. It stops at the border width.${off}`,
      v.out + path(straight, 'inside') + wide(y, v.X(v.d - w / 2), v.X(v.d + w / 2), y, 'Taper angle', `${f(s.wallTaper)}°`, [v.X(v.d + w / 2) + 26, y - 8, 'start'])];
  },
  fillMode: s => [TOP, { auto: 'Detect: thin shapes become the wall, and solid shapes are cut around their edge.', trace: 'Every closed shape is cut around its edge, even a thin one.', drawn: 'Every closed shape becomes the wall itself, at the thickness it was drawn.' }[s.fillMode], (() => {
    const thin = 'M-34 14C-24 -24 24 -24 34 14L26 17C18 -13 -18 -13 -26 17Z', at = (x, y, inner) => `<g transform="translate(${x} ${y})">${inner}</g>`, m = s.fillMode;
    const cutThin = m === 'trace' ? path(thin, 'trace') : path(thin, 'hot'), cutSolid = m === 'drawn' ? oval(0, 0, 30, 20, 'hot') : oval(0, 0, 30, 20, 'trace');
    return text(12, 55, 'Your drawing', 'sub') + text(12, 135, 'The cutter', 'name') + at(160, 52, path(thin, 'solid')) + at(280, 50, oval(0, 0, 30, 20, 'solid')) + arrow(160, 80, 160, 102, end) + arrow(280, 80, 280, 102, end) + at(160, 132, cutThin) + at(280, 130, cutSolid)
      + text(160, 178, 'Thin shape', 'sub', 'middle') + text(280, 178, 'Solid shape', 'sub', 'middle');
  })()],
  outlineOnly: s => [TOP, 'On leaves out every line inside the drawing and keeps only the outer edge.', choices([[false, 'Off: every line'], [true, 'On: outside only']], s.outlineOnly, (on, cx) =>
    oval(cx, 82, 62, 48, 'line', 'stroke-width="6"') + [-24, 24].map(x => oval(cx + x, 82, 13, 18, on ? 'dash' : 'line', on ? '' : 'stroke-width="6"')).join(''))],
  borderWidth(s, type) {
    const v = side(type, s, { bottom: 138, fitH: 112 });
    return [NOTE, type === 'cutter' ? 'A bigger number makes the thick foot at the bottom wider.' : 'Centered on the cutter wall. A bigger number makes the plate stick out farther past it and leaves more room for the fillet.',
      v.out + wide(v.Y(0) + 14, v.X(v.d - v.border / 2), v.X(v.d + v.border / 2), v.Y(0), 'Border width', mm(s.borderWidth), [v.X(v.d + v.border / 2) + 26, v.Y(0) + 14, 'start'])];
  },
  borderHeight(s, type) {
    const bar = s.handles !== 'none', v = side(type, s, { bar });
    return [NOTE + (bar ? ', along a bar' : ''), `A bigger number makes the thick foot at the bottom taller${bar ? ', and the bars with it' : ''}. The wall on top stays the same, so the whole cutter gets taller.`,
      v.out + tall(v.right + 16, v.Y(v.z0), v.Y(0), v.right + 3, 'Border height', mm(v.z0))];
  },
  fillet(given, type) {
    const [s, off] = example(given, 'fillet', 3), v = side(type, s), r = Math.min(s.fillet, (v.prof.levels.find((z, i, a) => i && v.prof.width(z) <= s.wall + 0.001) ?? v.top) - v.z0);
    return [NOTE, 'The curve that joins the wall to the border. A bigger number makes a larger curve and a stronger wall.' + off,
      v.out + [-v.d, v.d].map(c => poly(v.wallAt(c, v.z0, Math.min(v.top, v.z0 + r)), 'hot')).join('') + tall(v.right + 16, v.Y(v.z0 + r), v.Y(v.z0), v.X(v.d) + 8, 'Fillet', mm(r))];
  },
  handles: s => [TOP, 'Bars across the bottom that keep a large open shape from bending.', choices([['none', 'None'], ['bar', 'One bar'], ['cross', 'Cross'], ['grid', 'Grid']], s.handles, (id, cx, on) => above(id, { cx, cy: 84, rx: 34, ry: 42, bar: 7, gap: 20, hot: on, line: 4 }))],
  barWidth(s) {
    const b = Math.min(s.barWidth * 2.6, 60);
    return [TOP, 'A bigger number makes the bars wider and stiffer.', above(s.handles === 'none' ? 'cross' : s.handles, { cx: 130, cy: 104, rx: 92, ry: 68, bar: b, gap: Math.max(s.barSpacing, s.barWidth * 1.5) * 2.6 })
      + wide(22, 130 - b / 2, 130 + b / 2, 36, 'Bar width', mm(s.barWidth), [Math.max(130 + b / 2 + 26, 170), 22, 'start'])];
  },
  barSpacing(s) {
    const real = Math.max(s.barSpacing, s.barWidth * 1.5), k = Math.min(2.6, 80 / real), g = real * k;
    return [TOP, 'From the middle of one bar to the middle of the next. A bigger number means fewer bars.', above('grid', { cx: 130, cy: 108, rx: 100, ry: 66, bar: s.barWidth * k, gap: g }) + wide(24, 130, 130 + g, 108, 'Grid spacing', mm(real), [Math.max(130 + g, 130) + 26, 24, 'start'])];
  },

  relief(s, type) {
    if (type === 'roller') {
      const v = rollerEnd(s, { hot: 'pattern' }), up = [v.far, v.far - v.depth].map(r => v.cy - r * v.k);
      return [END, s.rollerPattern === 'sunken' ? 'A bigger number makes the pattern sink deeper into the roller, so it stands taller in the clay.' : 'A bigger number makes the pattern stick out farther, so it presses deeper.',
        v.out + tall(236, up[0], up[1], v.cx + 2 * v.k, s.rollerPattern === 'sunken' ? 'Depth' : 'Height', mm(s.relief))];
    }
    const v = side(type, s, type === 'stamp' ? { max: 11 } : {}), x = v.X(type === 'stamp' ? v.half : v.d);
    return [NOTE, 'A bigger number makes the raised drawing taller, so it can press deeper.' + (type === 'stamp' ? '' : ' The cutter around it stays the same.'),
      v.out + tall(type === 'stamp' ? v.right + 20 : v.right + 22, v.Y(v.z0 + v.relief), v.Y(v.z0), type === 'stamp' ? v.X(v.inner) + 3 : x + 6, 'Stamp height', mm(v.relief))];
  },
  topRound(given, type) {
    const [s, off] = example(given, 'topRound', Math.min(0.8, given.relief)), v = lineUp(type, s), r = Math.min(s.topRound, s.relief), side = v.wide / 2, d = v.sunken ? 1 : -1, slope = lean(s.stampTaper, s.relief);
    const x = side + (v.sunken ? slope : 0), low = v.top - r;
    const from = r * v.k < 14 ? v.X(x + d * r) : v.X(x + d * r * 0.3);
    return [NOTE, `Rounds the corner where the side of a ${v.sunken ? 'sunken' : 'raised'} line meets the top. A bigger number makes a rounder, softer edge. Below the round, the line keeps its width.${off}`,
      v.out + path([-1, 1].map(m => `M${f(v.X(m * (x - d * lean(s.stampTaper, r))))} ${f(v.Y(low))}L${f(v.X(m * x))} ${f(v.Y(v.top))}H${f(v.X(m * (x + d * r)))}`).join(''), 'trace') + tall(226, v.Y(v.top), v.Y(low), from, 'Rounding', mm(r))];
  },
  stampTaper(given, type) {
    if (type === 'roller') {
      const [s, off] = example(given, 'stampTaper', 45), v = lineUp(type, { ...s, topRound: 0 }), x = v.wide / 2, z = v.sunken ? v.top : v.base;
      return [NOTE, 'How far the sides lean. 0° is straight. ' + (v.sunken ? 'A bigger angle makes each sunken line wider toward the surface, so the clay comes out of it more easily.' : 'A bigger angle makes each raised line thicker toward the roller, so pressing harder prints it wider.')
        + ' The roller prints standing up, and about 45° or more needs no supports.' + off,
        v.out + path([-x, x].map(m => `M${f(v.X(m))} ${f(v.Y(v.top))}V${f(v.Y(v.base))}`).join(''), 'inside') + pointer(228, 26, v.X(x + lean(s.stampTaper, s.relief) * 0.8), v.Y(v.sunken ? z - s.relief * 0.2 : z + s.relief * 0.2)) + label(232, 26, 'Taper angle', `${f(s.stampTaper)}°`)];
    }
    const [s, off] = example(given, 'stampTaper', 10), v = side(type, s, type === 'stamp' ? { max: 11 } : {}), a = 1.7 + lean(s.stampTaper, v.relief);
    return [NOTE, 'How far the sides lean. 0° is straight. A bigger angle makes each raised line thicker toward the plate, so pressing harder prints it wider.' + off,
      v.out + path([-1.7, 1.7].map(x => `M${f(v.X(x))} ${f(v.Y(v.z0 + v.relief))}V${f(v.Y(v.z0))}`).join(''), 'inside')
        + pointer(214, 22, v.X(1.7 + (a - 1.7) * 0.8), v.Y(v.z0 + v.relief * 0.2)) + label(218, 22, 'Taper angle', `${f(s.stampTaper)}°`)];
  },
  plateHeight(s, type) {
    if (type === 'tray') {
      const v = traySide(s, { plate: 'hot' });
      return [NOTE, 'A bigger number makes both parts thicker and stiffer. A design is added to this.', v.out + tall(v.right + 16, v.Y(v.clay + s.plateHeight), v.Y(v.clay), v.right + 3, 'Plate thickness', mm(s.plateHeight)) + text(v.X(0), v.Y(2) + 2, 'Clay', 'sub', 'middle')];
    }
    const v = side(type, s, { cut: 'plate', max: type === 'stamp' ? 11 : 9 });
    return [NOTE, 'A bigger number makes the plate behind the drawing thicker and stiffer.', v.out + tall(v.right + 18, v.Y(v.z0), v.Y(0), v.right + 3, 'Plate thickness', mm(s.plateHeight))];
  },
  plate: s => [TOP, 'The shape of the plate behind the drawing. Plate margin adds extra space around it.', choices([['follow', 'Follows it'], ['rect', 'Bounding box'], ['round', 'Round']], s.plate, (id, cx, on) => {
    const cls = on ? 'hot' : 'far';
    return (id === 'follow' ? `<g transform="translate(${cx} 84)">${`<path d="${LEAF}" class="${cls} fat"/>`}</g>` : id === 'rect' ? rect(cx - 36, 34, cx + 40, 134, cls) : oval(cx, 84, 54, 54, cls)) + leaf(cx, 84, 1);
  })],
  plateMargin(s) {
    const v = side('stamp', s, { max: 11, bottom: 130, fitH: 100 });
    return [NOTE, `How far the plate sticks out past the drawing${s.twoPieces ? ', with its outer border' : ''}. A bigger number makes a bigger plate.`, v.out + wide(v.Y(0) + 16, v.X(v.inner), v.X(v.half), v.Y(v.z0), 'Plate margin', mm(s.plateMargin), [v.X(v.half) + 26, v.Y(0) + 16, 'start'])];
  },
  rollerPattern: s => [END, 'Sticks out: the pattern is pressed into the clay. Sinks in: the clay fills the pattern, so it stands up from the surface.',
    choices([['raised', 'Sticks out'], ['sunken', 'Sinks in']], s.rollerPattern, (id, cx, on) => rollerEnd({ ...s, rollerPattern: id, relief: 3, stampTaper: 0, topRound: 0, rollerHole: 25 }, { cx, cy: 84, fit: 56, hot: on ? 'pattern' : '' }).out)],
  rollerAround: s => ['The roller on its side', 'Which side of the drawing wraps around the roller. That side sets how thick the roller is, and the other one how long it is.',
    choices([['width', 'Width goes around'], ['height', 'Height goes around']], s.rollerAround, (id, cx, on) => lying(cx, 84, 42, 104, id === 'width', on))],
  rollerRepeat(s) {
    const v = unrolled(s), n = Math.round(s.rollerRepeat), even = v.shift && n % 2;
    return [FLAT, `How many patterns go around the roller. Each one keeps its size, so a bigger number makes a thicker roller.${even ? ` Shifted columns only meet up when their number is even, so you get ${n + 1}.` : ''}${n > v.n ? ` The picture shows ${v.n}.` : ''}`,
      v.out + arrow(v.X(0), v.Y(v.tall) + 14, v.X(v.wide), v.Y(v.tall) + 14) + label(Math.max(v.X(v.wide / 2), 60), v.Y(v.tall) + 28, `${n + (even ? 1 : 0)} around`, '', 'middle')];
  },
  rollerRows(s) {
    const v = unrolled(s, { fitW: 200, fitH: 140, y0: 22 }), n = Math.round(s.rollerRows);
    return [FLAT, `How many patterns stand above each other along the roller. Each one keeps its size, so a bigger number makes a longer roller.${n > v.rows ? ` The picture shows ${v.rows}.` : ''}`,
      v.out + tall(v.X(v.wide) + 18, v.Y(0), v.Y(v.tall), v.X(v.wide) + 3, 'Rows', String(n))];
  },
  rollerShift(given) {
    const [s, off] = example(given, 'rollerShift', 50), v = unrolled({ ...s, rollerRepeat: 4, rollerRows: 2 }, { hot: 'shift', fitW: 210, fitH: 136, y0: 24 }), y = v.ends + 1.5 * v.rise, x = v.X(v.wide) + 18;
    return [FLAT, `Moves every other column along the roller, so the patterns don’t stand in a plain grid. 50% is half way to the next row. What is cut off at one end comes back at the other. An odd number of columns becomes the next even one, so they meet up around the roller.${off}`,
      v.out + (v.shift ? tall(x, v.Y(y), v.Y(y - v.shift), v.X(3.5 * v.pitch), 'Shift', `${f(s.rollerShift)}%`) : label(x, v.Y(v.tall / 2), 'Shift', `${f(s.rollerShift)}%`))];
  },
  rollerGap(given) {
    const [s, off] = example(given, 'rollerGap', 10), v = unrolled({ ...s, rollerRepeat: 2, rollerRows: 1, rollerShift: 0 }, { hot: 'gap', y0: 44, fitH: 118, fitW: 200 }), a = v.pitch - v.gap / 2, b = v.pitch + v.gap / 2;
    return [FLAT, 'Empty space between one pattern and the next around the roller, also where the last one meets the first. At 0 they touch, which suits a repeating pattern. A bigger number makes a thicker roller.' + off,
      v.out + wide(28, v.X(a), v.X(b), v.Y(0), 'Space', mm(s.rollerGap), [Math.max(v.X(b) + 26, 190), 24, 'start'])];
  },
  rollerRowGap(given) {
    const [s, off] = example(given, 'rollerRowGap', 10), v = unrolled({ ...s, rollerRepeat: Math.min(s.rollerRepeat, 3), rollerRows: 2, rollerShift: 0 }, { hot: 'rowGap', fitW: 190, fitH: 144, y0: 20 });
    return [FLAT, 'Empty space between one row and the next, with half of it at each end. A bigger number makes a longer roller.' + off,
      v.out + tall(v.X(v.wide) + 18, v.Y(v.ends + v.rise - v.space / 2), v.Y(v.ends + v.rise + v.space / 2), v.X(v.wide) + 3, 'Space', mm(s.rollerRowGap))];
  },
  rollerEnds(given) {
    const [s, off] = example(given, 'rollerEnds', 3), v = unrolled({ ...s, rollerRows: Math.min(s.rollerRows, 2) }, { hot: 'ends', fitW: 190, fitH: 140, y0: 24 });
    return [FLAT, 'Plain roller above and below the pattern, the same at both ends. A bigger number makes a longer roller. At 0 the pattern runs right to the ends.' + off, v.out + tall(v.X(v.wide) + 18, v.Y(0), v.Y(v.ends), v.X(v.wide) + 3, 'Margin', mm(s.rollerEnds))];
  },
  rollerHole(given) {
    const [s, off] = example(given, 'rollerHole', 25), v = rollerEnd({ ...s, relief: 2, stampTaper: 0, topRound: 0 }, { hot: 'hole' }), r = v.hole * v.k;
    return [END, 'For a dowel or rod to roll it with, as a share of how thick the roller is without a pattern that sticks out. Its size is written below the slider. 0 makes the roller solid. It gets smaller by itself when the roller is too thin for it.' + off, v.out + wide(v.cy, v.cx - r, v.cx + r, v.cy, 'Hole', inUnit('rollerHole', s.rollerHole), [232, v.cy, 'start']) + guides(`M${f(v.cx + r)} ${f(v.cy)}H228`)];
  },
  outerBorder: s => [TOP, { cut: 'The outermost line of the drawing is the cutter, and what is inside it is stamped.', stamp: 'The outermost line is stamped too, so it leaves a border in the clay. The cutter goes just outside it, at the gap you set.' }[s.outerBorder],
    choices([['cut', 'It is the cutter'], ['stamp', 'Stamped, cut outside']], s.outerBorder, (id, cx, on) => {
      const cutter = (rx, ry) => oval(cx, 82, rx, ry, 'line', `stroke-width="4"${on ? ' style="stroke:var(--cobalt)"' : ''}`);
      return (id === 'cut' ? cutter(56, 46) : cutter(66, 56) + oval(cx, 82, 56, 46, 'drawn', 'stroke-width="6" style="stroke:var(--soft)"')) + leaf(cx, 82, 0.75);
    })],
  gap(s) {
    if (s.twoPieces) {
      const k = Math.min(5, 34 / Math.max(s.gap, 1)), g = s.gap * k, x = 118 + 44, cy = 90;
      return ['The clay from above', `The space between the line that the cutter cuts and the stamped drawing inside it.${s.outerBorder === 'stamp' ? ' A bigger number makes a bigger cutter.' : ' A bigger number trims the stamped drawing where it comes near the cut.'}`,
        oval(118, cy, 44 + g, 40 + g, 'far') + oval(118, cy, 44 + g, 40 + g, 'line', 'stroke-width="3"') + oval(118, cy, 41, 37, 'drawn', 'stroke-width="6" style="stroke:var(--soft)"') + leaf(118, cy, 0.6) + wide(cy, x, x + g, cy, 'Gap', mm(s.gap), [x + g + 28, cy, 'start'])];
    }
    const v = side('cutterstamp', s, { bottom: 158, fitH: 116 }), y = v.Y(v.z0 + v.relief) - 8, x1 = v.X(v.d - s.wall / 2), x0 = v.X(v.inner);
    return [NOTE, `The space between the outer cutter and the raised drawing inside it.${s.outerBorder === 'stamp' ? ' A bigger number moves the cutter outward and leaves more plain clay around the drawing.' : ''}`, v.out + wide(y, x0, x1, v.Y(v.z0 + v.relief) + 6, 'Gap', mm(s.gap), [v.right + 14, y, 'start'])];
  },
  trayShape: s => [TOP, { outline: 'The outermost line of the drawing is the flat bottom of the tray. What is inside it can be the design.', round: 'The tray is a circle around the whole drawing, and the whole drawing can be the design.', rect: 'The tray is a rectangle around the whole drawing, and the whole drawing can be the design.' }[s.trayShape],
    choices([['outline', 'Outermost line'], ['round', 'Round'], ['rect', 'Rectangle']], s.trayShape, (id, cx, on) => (id === 'outline' ? oval(cx, 84, 46, 54, on ? 'hot' : 'far') : id === 'round' ? oval(cx, 84, 54, 54, on ? 'hot' : 'far') : rect(cx - 46, 30, cx + 46, 138, on ? 'hot' : 'far'))
      + (id === 'outline' ? oval(cx, 84, 46, 54, 'line', 'stroke-width="4"') : '') + leaf(cx, 84, 0.8))],
  trayMargin(s) {
    const k = Math.min(1.4, 36 / Math.max(s.trayMargin, 1)), m = s.trayMargin * k, x = 118 + 31 * 1.1, round = s.trayShape === 'round', r = 52 + m, cls = 'far';
    return [TOP, 'How far the flat bottom reaches past the drawing. A bigger number makes a bigger tray.',
      (round ? oval(118, 88, r, r, cls) : rect(118 - 27 * 1.1 - m, 88 - 44 - m, x + m, 88 + 44 + m, cls)) + leaf(118, 88, 1.1) + (round ? wide(88, 118 + 52, 118 + r, 88, 'Space', mm(s.trayMargin), [118 + r + 24, 88, 'start']) : wide(88, x, x + m, 88, 'Space', mm(s.trayMargin), [x + m + 24, 88, 'start']))];
  },
  trayRim(s) {
    const v = trayTop(s, { hot: 'part2', cy: 78, fitH: 132 }), y = v.Y(0), x = v.X(v.a + s.trayRim);
    return [TOP, 'How far part 2 reaches past part 1. This band of clay turns up to become the angled edge, so a bigger number makes a taller edge.',
      v.out + text(v.X(0), y + 5, 'Part 1', 'sub', 'middle') + wide(162, v.X(v.a), x, y, 'Offset', mm(s.trayRim), [x + 26, 162, 'start'])];
  },
  trayGap(s) {
    const k = Math.min(60, 70 / s.trayGap), g = s.trayGap * k, x = 130;
    return [NOTE + ', close up', 'The space all around part 1. A bigger number makes the parts easier to take apart. Too big, and part 1 can sit off center.',
      rect(8, 60, x, 130, 'solid') + rect(x + g, 60, x + g + 110, 130, 'solid') + rect(8, 130, x + g + 110, 158, 'far') + text(60, 176, 'Part 1', 'sub', 'middle') + text(x + g + 60, 176, 'Part 2', 'sub', 'middle')
        + wide(44, x, x + g, 60, 'Gap', mm(s.trayGap), [x + g + 26, 34, 'start'])];
  },
  trayDesign: s => ['The finished tray, sliced in half', { none: 'The tray is plain inside.', raised: 'The design is left open in the bottom of part 1. Clay squeezes up into it, so the design stands up from the tray.', sunken: 'The design stands out from the bottom of part 1 and presses down into the clay.' }[s.trayDesign],
    choices([['none', 'None'], ['raised', 'Raised'], ['sunken', 'Sunken']], s.trayDesign, (id, cx, on) => trayClay(cx, 100, 1.6, id, on ? 'hot' : 'solid'))],
  trayDepth(s) {
    const v = traySide(s);
    return [NOTE, `A bigger number makes the design ${s.trayDesign === 'sunken' ? 'press deeper into the clay' : 'stand up higher from the clay'}. It is added to the plate thickness of part 1.`,
      v.out + tall(v.right + 16, v.Y(v.top), v.Y(v.clay), v.inner + 3, 'Design depth', mm(s.trayDepth)) + text(v.X(0), v.Y(2) + 2, 'Clay', 'sub', 'middle')];
  },
  scallops: (s, type) => [TOP, `On adds round bumps to ${EDGE[type]}`,
    choices([[false, 'Off: plain'], [true, 'On: scalloped']], s.scallops, (on, cx) => scallopTop(type, { ...s, trayRim: 15 }, { cx, cy: 82, fitW: 150, fitH: 112, scallops: on }).out)],
  scallopCount(s, type) {
    const v = scallopTop(type, s);
    return [TOP, 'A bigger number makes more, smaller scallops. The spacing changes with it.', v.out + label(250, 98, 'Scallops', String(Math.round(s.scallopCount)))];
  },
  scallopSpacing(s, type) {
    const v = scallopTop(type, s, { cy: 112, fitH: 130 }), [p, q] = [...v.dips].sort((a, b) => a[0] - b[0]);
    return [TOP, 'From one dip to the next. It moves in small jumps, so that a whole number of scallops fits around the edge.', v.out + wide(32, p[0], q[0], p[1], 'Spacing', s.scallopSpacing > 0 ? mm(s.scallopSpacing) : '', [Math.max(q[0] + 26, 150), 28, 'start'])];
  },
  scallopPuff(s, type) {
    const v = scallopTop(type, s);
    return [TOP, `How far each scallop bulges out past ${type === 'tray' ? 'the offset' : 'the plain edge'}. 100% makes half circles, and a small number makes a gentle wave. Scallops in an inward corner are flatter, so that they meet at the edge.`, v.out + pointer(238, 34, v.tip[0], v.tip[1] + 3) + label(242, 34, 'Puffiness', `${f(s.scallopPuff)}%`)];
  },
  trayParts: s => [TOP, { beside: 'Both parts lie next to each other, ready to print.', nested: 'Both parts lie as they fit together, which takes less room. They can stick to each other if the gap is small.', one: 'Only the flat part that is pushed into the clay.', two: 'Only the part that goes around it.' }[s.trayParts],
    choices([['beside', 'Side by side'], ['nested', 'Inside'], ['one', 'Part 1'], ['two', 'Part 2']], s.trayParts, (id, cx, on) => {
      const cls = on ? 'hot' : 'solid', ring = y => oval(cx, y, 30, 22, 'line', `stroke-width="8"${on ? ' style="stroke:var(--cobalt)"' : ''}`), disc = y => oval(cx, y, 24, 16, cls);
      return { beside: () => ring(54) + disc(108), nested: () => ring(80) + disc(80), one: () => disc(80), two: () => ring(80) }[id]();
    })],
  printer: s => [TOP, 'The Bambu Studio file is made for this printer, with its bed size and speeds. The model and the STL stay the same.',
    choices([['h2d', 'H2D: 350 × 320 mm'], ['p1s', 'P1S: 256 × 256 mm']], s.printer, (id, cx, on) => {
      const [w, h] = PRINTERS[id].bed.map(v => v * 0.32);
      return rect(cx - w / 2, 136 - h, cx + w / 2, 136, on ? 'hot' : 'far') + oval(cx, 136 - h / 2, 10, 10, 'line', 'stroke-width="3" style="stroke:var(--bg)"');
    })],
  nozzle(s, type) {
    const flat = type === 'stamp' || type === 'roller';
    // The nozzle above the finest wall, both at the same scale.
    const n = +s.nozzle, k = 60, cx = 130, r = n * k / 2, y = 92, w = Math.min(flat ? 1 : Math.min(s.edge, s.wall), 2.4) * k / 2;
    const half = side => poly([[r, y], [r, 50], [r + 16, 30], [r + 16, 10], [78, 10], [78, 48], [r + 20, y]].map(([dx, dy]) => [cx + side * dx, dy]), 'solid');
    return [NOTE, 'The hole in the printer’s nozzle that plastic comes out of. A wall thinner than the hole may not print, and a line appears under this input when your model has one. The Bambu Studio file is set up for this size.',
      half(-1) + half(1) + rect(cx - r, 50, cx + r, y, 'hot') + rect(cx - w, 100, cx + w, 180, 'solid') + text(cx + w + 12, 160, flat ? 'A raised line' : 'Tip of the wall', 'sub')
        + pointer(238, 70, cx + r - 3, 70) + label(242, 70, 'Nozzle size', mm(n))];
  },
  filament: s => ['Spools from the side', 'The Bambu Studio file uses the temperatures and speeds for this filament. The model and the STL stay the same.',
    choices([['bambu', 'Bambu PLA Basic'], ['generic', 'Generic PLA']], s.filament, (id, cx, on) => oval(cx, 82, 52, 52, 'far') + oval(cx, 82, 30, 30, 'line', `stroke-width="24"${on ? ' style="stroke:var(--cobalt)"' : ''}`) + oval(cx, 82, 9, 9, 'sheet'))],
};

// ---------- one picture for each type, naming its main inputs ----------
const plain = type => Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type)]));
const OVERVIEW = {
  cutter() {
    const v = side('cutter', plain('cutter'), { cx: 162, bottom: 148, fitH: 126, max: 7.4 }), { X, Y, d } = v;
    return ['Every line of the drawing becomes a thin wall that cuts.', v.out
      + tall(v.right + 18, Y(v.top), Y(v.z0), X(d) + 8, 'Cutter height') + pointer(74, 22, X(-d) - 3, Y(v.top)) + text(4, 27, 'Cutting edge')
      + pointer(88, 66, X(-d) - 3, Y(9)) + text(4, 71, 'Thickness') + pointer(44, 100, X(-d) - 6, Y(4.2)) + text(4, 105, 'Fillet')
      + tall(v.left - 10, Y(3), Y(0), v.left - 3, 'Border', '', -1) + wide(162, X(d - 2), X(d + 2), Y(0), 'Border width', '', [X(d - 2) - 10, 172, 'end'])];
  },
  stamp() {
    const v = side('stamp', plain('stamp'), { cx: 118, bottom: 122, max: 9, fitW: 200 }), { X, Y } = v;
    return ['The whole drawing is raised on a plate.', v.out + tall(v.right + 16, Y(v.top), Y(v.z0), X(v.inner) + 3, 'Stamp height') + tall(v.right + 16, Y(v.z0), Y(0), v.right + 3, 'Plate thickness')
      + wide(140, X(-v.half), X(-v.inner), Y(v.z0), 'Plate margin', '', [X(-v.half), 160, 'start']) + text(X(0), 40, 'Raised drawing', 'sub', 'middle')];
  },
  cutterstamp() {
    const v = side('cutterstamp', plain('cutterstamp'), { cx: 170, bottom: 140, max: 8.5, fitW: 220 }), { X, Y, d } = v;
    return ['A stamp whose outermost line is a taller cutter. It can also be made as two pieces, a stamp and a cutter.', v.out + tall(v.right + 14, Y(v.top), Y(v.z0), X(d) + 8, 'Cutter') + tall(v.right + 14, Y(v.z0), Y(0), v.right + 3, 'Plate')
      + tall(X(-3.8), Y(v.z0 + v.relief), Y(v.z0), X(-2), '', '') + text(X(0), Y(v.top) + 14, 'Stamp height', 'name', 'middle') + guides(`M${f(X(-3.8))} ${f(Y(v.top) + 19)}V${f(Y(v.z0 + v.relief) - 2)}`)
      + pointer(60, 40, X(-d) - 3, Y(8.5)) + text(4, 35, 'Thickness') + pointer(40, 92, X(-d) - 7, Y(3.8)) + text(4, 97, 'Fillet')
      + wide(156, X(-d - 2), X(-d + 2), Y(0), 'Border width', '', [X(-d + 2) + 24, 156, 'start'])];
  },
  tray() {
    const v = traySide(plain('tray'), { cx: 118, bottom: 84, max: 3.4 }), { X, Y } = v, y = Y(v.clay + 5);
    return ['Two flat plates that shape a tray with an angled edge. Cut the clay around both, put it on foam, lift part 2 off, and push part 1 down. The foam turns the edge up.',
      v.out + text(X(0), y - 7, 'Part 1', 'name', 'middle') + pointer(256, 28, X(28), y + 6) + text(260, 33, 'Part 2') + text(X(0), Y(3) + 5, 'Clay', 'sub', 'middle')
      + wide(100, X(22), X(31), Y(0), 'Offset', '', [X(31) + 26, 100, 'start']) + trayClay(118, 170, 3.4, 'none', 'far') + arrow(118, 122, 118, 150, end) + text(130, 134, 'Push', 'sub') + text(236, 152, 'The tray', 'name')];
  },
  roller() {
    const v = rollerEnd(plain('roller'), { cx: 112, cy: 95, fit: 84 }), r = v.hole * v.k, top = v.cy - v.far * v.k;
    return ['A stamp wrapped around a cylinder, to roll a texture onto clay. The drawing sets how thick the roller is.', v.out + tall(214, top, top + v.depth * v.k, v.cx + 2 * v.k, 'Stamp height') + pointer(226, 100, v.cx + r * 0.6, 100) + text(232, 105, 'Hole for a rod')
      + pointer(226, 158, ...v.at(v.radius, -Math.PI / 8)) + text(232, 163, 'Plain surface')];
  },
};

const NAMES = { roller: 'Roller', scallopSpacing: 'Spacing', tray: 'Tray', cutoff: 'Darkness cutoff', speck: 'Ignore spots smaller than', swap: 'Swap dark and light', even: 'Even out shadows', kinds: 'Lines and shapes', lines: 'Lines in use', x: 'Width (X)', y: 'Height (Y)', lock: 'Keep proportions', scale: 'Scale', mirror: 'Mirror left to right', cutter: 'Cutter', stamp: 'Stamp', cutterstamp: 'Stamp+cutter' };
// In two pieces, an input of a stamp+cutter changes only the stamp or only the cutter, so that is what its picture shows.
const pieceOf = (id, type, s) => {
  const { types } = OPTIONS[id] ?? {};
  if (type !== 'cutterstamp' || !s.twoPieces || !types || types.length === TYPES.length) return type;
  return types.includes('cutter') === types.includes('stamp') ? type : types.includes('cutter') ? 'cutter' : 'stamp';
};
export const hasPicture = id => id in PICTURES;

/** @returns {{title, view, sentence, svg}} the picture for an input, or for the whole type when `id` is empty */
export function guide(id, type, settings) {
  const s = { ...settings };
  // While a number is being typed it may be missing or impossible: draw the nearest one that works.
  for (const [k, d] of Object.entries(OPTIONS)) if (typeof d.value === 'number') s[k] = Number.isFinite(+s[k]) && s[k] !== '' ? Math.min(Math.max(+s[k], d.min), d.max ?? 500) : defaultFor(k, type);
  const [view, sentence, art] = id ? PICTURES[id](s, pieceOf(id, type, s)) : [type === 'roller' ? END : NOTE, ...OVERVIEW[type]()];
  return { title: NAMES[id || type] ?? OPTIONS[id].label, view, sentence, svg: `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${view}. ${sentence}"><defs><marker id="tip" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" class="hot"/></marker></defs>${art}</svg>` };
}
