import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeModel as make, readSvg, normalize, rollerSize } from '../src/index.js';
import { scallops } from '../src/scallop.js';

// These tests measure at the drawing's own size, with a thinner cutting edge.
const makeModel = (text, o) => make(text, { ...(o.x || o.y || o.size ? {} : { scale: 1 }), wall: 1, edge: 0.5, borderWidth: 5, relief: 3, ...o });

const examples = { '09-blob-fixed-wall.svg': readFileSync(new URL('../examples/09-blob-fixed-wall.svg', import.meta.url), 'utf8') };
const svg = (body, attrs = 'width="100mm" viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const line = 'fill="none" stroke="#000" stroke-width="2"';
const circle = svg(`<circle cx="50" cy="50" r="40" ${line}/>`);
const ell = svg(`<path d="M10 10H70V30H30V90H10Z" ${line}/>`);

// Cross-section area at height z, cut through the finished triangles.
const slice = (m, z) => {
  let sum = 0; const p = m.positions;
  for (let i = 0; i < p.length; i += 9) {
    let from, to;
    for (let j = 0; j < 3; j++) {
      const a = i + 3 * j, b = i + 3 * ((j + 1) % 3), t = (z - p[a + 2]) / (p[b + 2] - p[a + 2]);
      if (p[a + 2] > z === p[b + 2] > z) continue;
      const q = [p[a] + t * (p[b] - p[a]), p[a + 1] + t * (p[b + 1] - p[a + 1])];
      if (p[a + 2] > z) from = q; else to = q;
    }
    if (from) sum += (from[0] * to[1] - from[1] * to[0]) / 2;
  }
  return Math.abs(sum);
};
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} is not within ${tol} of ${b}`);
const ring = (r, t) => 2 * Math.PI * r * t;
const wide = ring(40, 0.05); // walls are held to 0.05 mm

test('sizes: scale, one side, both sides', () => {
  const size = o => makeModel(ell, o).size.map(n => +n.toFixed(2));
  assert.deepEqual(size({}), [60, 80]);
  assert.deepEqual(size({ scale: 0.5 }), [30, 40]);
  assert.deepEqual(size({ x: 30 }), [30, 40]);
  assert.deepEqual(size({ y: 160 }), [120, 160]);
  assert.deepEqual(size({ x: 30, y: 30 }), [30, 30]);
});
test('defaults: longest side and mirroring depend on the type', () => {
  const max = type => +Math.max(...make(ell, { type }).size).toFixed(2);
  assert.deepEqual(['cutter', 'stamp', 'cutterstamp'].map(max), [60, 40, 60]);
  assert.deepEqual(['cutter', 'stamp', 'cutterstamp'].map(type => normalize({ type }).mirror), [false, true, true]);
  const m = make(circle, { handles: 'none' });
  assert.equal(m.overall[2], 18); near(slice(m, 1), ring(30, 4), wide); near(slice(m, 14), ring(30, 0.8), wide);
  assert.equal(make(circle, { type: 'stamp' }).overall[2], 7);
  assert.deepEqual(make(ell, { size: 40 }).size.map(n => +n.toFixed(2)), [30, 40]);
});
test('px drawings use 96 px to the inch', () => near(makeModel(svg(`<circle r="48" ${line}/>`, ''), {}).size[0], 25.4, 0.05));
test('mirroring flips left and right only', () => {
  const side = o => { const p = makeModel(ell, { handles: 'none', ...o }).positions; for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 17.9 && p[i] < 0 && p[i + 1] < -30) return true; return false; };
  assert.equal(side({ mirror: false }), true); assert.equal(side({ mirror: true }), false);
});
test('height, line thickness and border are as asked', () => {
  const m = makeModel(circle, { bladeHeight: 20, wall: 1.4, edge: 1.4, borderWidth: 6, borderHeight: 4, fillet: 0, handles: 'none' });
  assert.equal(m.overall[2], 24);
  near(slice(m, 1), ring(40, 6), wide); near(slice(m, 5), ring(40, 1.4), wide); near(slice(m, 23), ring(40, 1.4), wide);
});
test('cutter height is measured from the top of the border, and bars are as tall as the border', () => {
  for (const borderHeight of [2, 5]) {
    const m = makeModel(circle, { bladeHeight: 10, borderHeight, fillet: 0, handles: 'cross' }), open = makeModel(circle, { bladeHeight: 10, borderHeight, fillet: 0, handles: 'none' });
    assert.equal(m.overall[2], borderHeight + 10);
    assert.ok(slice(m, borderHeight - 0.05) > slice(open, borderHeight - 0.05) + 300); // the bars
    near(slice(m, borderHeight + 0.05), slice(open, borderHeight + 0.05), 1);
  }
});
test('fillet curves from border to wall', () => {
  const m = makeModel(circle, { borderWidth: 7, wall: 1, fillet: 3, handles: 'none' }), t = z => slice(m, z) / ring(40, 1);
  assert.ok(t(3.1) > 4 && t(4) > 1.5 && t(4) < t(3.1)); near(t(6.5), 1, 0.05);
});
test('fillet and taper are smooth slopes, not steps', () => {
  const m = makeModel(circle, { borderWidth: 7, wall: 1, fillet: 3, handles: 'none' });
  for (let z = 3.05; z < 6; z += 0.11) near(slice(m, z) / ring(40, 1), 1 + 6 * (1 - Math.sqrt(1 - ((6 - z) / 3) ** 2)), 0.1);
  // Between the top of the border and the cutting edge, no surface lies flat.
  const flat = o => { const p = makeModel(circle, { handles: 'none', ...o }).positions; let n = 0; for (let i = 0; i < p.length; i += 9) if (p[i + 2] > 3.001 && p[i + 2] < 17.999 && p[i + 2] === p[i + 5] && p[i + 2] === p[i + 8]) n++; return n; };
  assert.equal(flat({}), 0); assert.equal(flat({ wallTaper: 5 }), 0);
});
test('taper gets thicker toward the base', () => {
  const angle = (side, high) => Math.atan(side / high) * 180 / Math.PI; // the last 3 mm of the wall are the thin edge
  const m = makeModel(circle, { wallTaper: angle(1, 12), fillet: 0, handles: 'none' }), t = z => slice(m, z) / ring(40, 1);
  near(t(3.1), 3, 0.15); near(t(14.9), 1, 0.15); near(t(9), 2, 0.15);
  const s = makeModel(circle, { type: 'stamp', stampTaper: angle(0.75, 3) });
  near(slice(s, 3.01) / ring(40, 1), 3.5, 0.15); near(slice(s, 5.99) / ring(40, 1), 2, 0.05);
});
test('closed thin shapes keep their drawn thickness', () => {
  const a = makeModel(examples['09-blob-fixed-wall.svg'], { wall: 1 }), b = makeModel(examples['09-blob-fixed-wall.svg'], { wall: 2 });
  near(slice(a, 8), slice(b, 8), 0.5); assert.match(a.notes.join(), /thickness comes from the drawing/);
});
test('loose parts are joined by handles, or reported', () => {
  const two = svg(`<circle cx="20" cy="50" r="12" ${line}/><circle cx="80" cy="50" r="12" ${line}/>`);
  assert.equal(makeModel(two, {}).pieces, 1);
  const m = makeModel(two, { handles: 'none' }); assert.equal(m.pieces, 2); assert.match(m.notes.join(), /2 separate pieces/);
});
test('cutter stamp: only the outermost boundary reaches full height', () => {
  const m = makeModel(svg(`<circle cx="50" cy="50" r="40" ${line}/><circle cx="50" cy="50" r="15" ${line}/>`), { type: 'cutterstamp', edge: 1, fillet: 0 });
  assert.equal(m.overall[2], 11);
  near(slice(m, 9), ring(40, 1), wide); near(slice(m, 4), ring(40, 1) + ring(15, 2), 1.5 * wide);
});
test('cutter stamp: the outer border can be stamped, with the cutter just outside', () => {
  const m = makeModel(svg(`<circle cx="50" cy="50" r="40" ${line}/><circle cx="50" cy="50" r="15" ${line}/>`), { type: 'cutterstamp', edge: 1, fillet: 0, outerBorder: 'stamp', gap: 2 });
  // The drawing reaches 41 from the middle, then 2 of gap, then a wall 1 thick.
  near(slice(m, 9), ring(43.5, 1), wide); near(slice(m, 4), ring(43.5, 1) + ring(40, 2) + ring(15, 2), 2 * wide);
});
test('reads classes, transforms, use, white knock-outs and hidden parts', () => {
  const r = readSvg(svg(`<style>.a{fill:none;stroke:#333} rect.h{display:none}</style><defs><circle id="d" r="5" class="a"/></defs>
    <rect width="100" height="100" fill="#fff"/><g transform="translate(50 50) scale(4)"><circle class="a" r="10" style="stroke-width:.5"/></g>
    <use href="#d" x="50" y="50"/><rect class="h" width="300" height="300"/><text>hi</text>`));
  assert.deepEqual(r.items.map(i => [i.fill, i.stroke, +i.sw.toFixed(3)]), [['paper', '', 1], ['', 'ink', 2], ['', 'ink', 1]]);
  near(r.items[1].subs[0].pts[0][0], 10, 1e-6); near(r.items[2].subs[0].pts[0][0], 45, 1e-6);
  assert.match(r.warnings.join(), /Text is skipped/);
  const m = makeModel(svg('<rect width="100" height="100"/><circle cx="50" cy="50" r="20" fill="white"/>'), { type: 'stamp' });
  near(slice(m, 5), 1e4 - Math.PI * 400, 5);
});
test('says when something is thinner than the nozzle, and only then', () => {
  const notes = (art, o) => makeModel(svg(art), o).notes.join(' ');
  const rings = `<circle cx="50" cy="50" r="40" ${line}/><circle cx="50" cy="50" r="37" ${line}/><path d="M50 20L70 60H30Z"/>`;
  const stamp = (x, nozzle) => notes(rings, { type: 'stamp', x, nozzle });
  assert.equal(stamp(40, '0.4'), ''); assert.equal(stamp(82, '0.8'), '');
  assert.match(stamp(40, '0.8'), /^Some gaps/); assert.match(stamp(30, '0.8'), /raised lines .*gaps .* under 0.8 mm/); assert.match(stamp(7, '0.2'), /raised lines .* under 0.2 mm/);
  const star = '<path d="M50 5L61 39H97L68 60L79 95L50 74L21 95L32 60L3 39H39Z" fill="none" stroke="#000"/>';
  for (const type of ['cutter', 'cutterstamp']) for (const art of [star, rings]) {
    const cutter = (edge, nozzle) => notes(art, { type, edge, nozzle, y: 60 });
    assert.doesNotMatch(cutter(0.4, '0.4') + cutter(0.8, '0.8'), /nozzle/);
    assert.match(cutter(0.3, '0.4'), /cutting edge.* under 0.4 mm/); assert.match(cutter(0.4, 0.6), /cutting edge.* under 0.6 mm/);
  }
  // A thin closed shape keeps its drawn thickness, so scaling it down makes it too thin.
  const drawn = x => notes('<path fill-rule="evenodd" d="M0 0H100V100H0Z M1 1H99V99H1Z"/>', { x, edge: 1 });
  assert.doesNotMatch(drawn(60), /nozzle/); assert.match(drawn(30), /under 0.4 mm/);
});
test('bad input is explained', () => {
  assert.throws(() => makeModel('nope', {}), /not a readable SVG/);
  assert.throws(() => makeModel(svg(''), {}), /No visible/);
  assert.throws(() => makeModel(circle, { wall: 'x' }), /Line thickness/);
  assert.throws(() => makeModel(circle, { type: 'mug' }), /Type must be/);
});

// ---------- trays ----------
const disc = r => Math.PI * r * r, tray = (o, art = circle) => make(art, { type: 'tray', x: 100, trayParts: 'nested', ...o });
const ringAndLine = svg(`<circle cx="50" cy="50" r="49" ${line}/><path d="M30 50H70" fill="none" stroke="#000" stroke-width="6"/>`);
test('a tray is the outline, and a ring around it with a gap', () => {
  const o = { trayRim: 12, trayGap: 0.5, plateHeight: 4 }, one = tray({ ...o, trayParts: 'one' }), two = tray({ ...o, trayParts: 'two' });
  assert.deepEqual(one.overall.map(n => +n.toFixed(1)), [100, 100, 4]); assert.deepEqual(two.overall.map(n => +n.toFixed(1)), [124, 124, 4]);
  near(slice(one, 2), disc(50), 8); near(slice(two, 2), disc(62) - disc(50.5), 12);
  const both = tray(o), apart = tray({ ...o, trayParts: 'beside' });
  assert.equal(both.pieces, 2); near(slice(both, 2), slice(one, 2) + slice(two, 2), 1);
  near(apart.overall[1], 124 + 8 + 100, 0.2); near(slice(apart, 2), slice(both, 2), 1);
  assert.throws(() => tray({ trayRim: 3, trayGap: 2.5 }), /at least 1 mm more/);
});
test('a tray design is left open to come out raised, and stands out to come out sunken', () => {
  const o = { trayParts: 'one', plateHeight: 4, trayDepth: 2 }, bar = 40 * 6;
  const raised = tray({ ...o, trayDesign: 'raised' }, ringAndLine), sunken = tray({ ...o, trayDesign: 'sunken' }, ringAndLine);
  assert.equal(raised.overall[2], 6); assert.equal(sunken.overall[2], 6);
  near(slice(raised, 2), disc(50), 8); near(slice(raised, 5), disc(50) - bar, 8); near(slice(sunken, 5), bar, 1);
  assert.equal(tray(o, ringAndLine).overall[2], 4); assert.match(tray(o, ringAndLine).notes.join(), /tray is plain/);
  assert.match(tray({ ...o, trayDesign: 'raised' }).notes.join(), /nothing inside/);
  // Open parts of a solid shape are the design, and a round tray uses the whole drawing.
  const solid = svg('<path fill-rule="evenodd" d="M0 0H100V100H0ZM40 40H60V60H40Z"/>');
  near(slice(tray({ ...o, trayDesign: 'sunken' }, solid), 5), 400, 1);
  near(tray({ ...o, trayShape: 'round', trayMargin: 10 }, svg('<path d="M0 45H100V55H0Z"/>')).overall[0], 2 * (Math.hypot(50, 5) + 10), 0.1);
});
test('scallops stay outside the offset, as many and as puffy as asked', () => {
  const o = { trayParts: 'two', trayRim: 10 }, reach = m => { let r = 0; for (let i = 0; i < m.positions.length; i += 3) r = Math.max(r, Math.hypot(m.positions[i], m.positions[i + 1])); return r; };
  for (const [scallopCount, scallopPuff] of [[12, 100], [30, 40]]) {
    const m = tray({ ...o, scallops: true, scallopCount, scallopPuff });
    near(reach(m), 60 + scallopPuff / 100 * 60 * Math.sin(Math.PI / scallopCount), 0.1);
    assert.ok(slice(m, 2) > slice(tray(o), 2) + 100);
  }
});
test('every type can have a scalloped edge, and its size and inner lines stay', () => {
  const far = m => { let r = 0; for (let i = 0; i < m.positions.length; i += 3) r = Math.max(r, Math.hypot(m.positions[i], m.positions[i + 1])); return r; };
  const o = { scallops: true, scallopCount: 12, scallopPuff: 100, wall: 1, edge: 1, borderWidth: 1, fillet: 0, handles: 'none', plateMargin: 3 }, h = r => r * Math.sin(Math.PI / 12);
  near(far(make(circle, { ...o, type: 'cutter', x: 80 })), 40 + h(40) + 0.5, 0.1);
  near(far(make(circle, { ...o, type: 'stamp', x: 80 })), 43 + h(43), 0.1);
  near(far(make(circle, { ...o, type: 'cutterstamp', x: 80 })), 39 + h(39) + 0.5, 1.1);
  assert.equal(+make(circle, { ...o, x: 80 }).size[0].toFixed(2), 80);
  // A line across the middle is carried out to the scallops, so the cutter stays in one piece.
  const split = svg(`<circle cx="50" cy="50" r="40" ${line}/><path d="M50 10V90" ${line}/>`), m = make(split, { ...o, x: 80, scallopCount: 13 });
  assert.equal(m.pieces, 1);
  // The same drawing with its line as a filled shape keeps the thickness it was drawn with.
  const thin = make(svg('<path fill-rule="evenodd" d="M10 50A40 40 0 1 1 90 50A40 40 0 1 1 10 50ZM12 50A38 38 0 1 0 88 50A38 38 0 1 0 12 50Z"/>'), { ...o, x: 80 });
  near(far(thin), 39 + h(39) + 1, 0.15);
});
test('both ends of every scallop lie on the outline, also in tight curves', () => {
  const polar = f => Array.from({ length: 720 }, (_, i) => { const t = i * Math.PI / 360, r = f(t); return [r * Math.cos(t), r * Math.sin(t)]; });
  const shapes = { star: polar(t => 35 + 15 * Math.cos(5 * t)), wavy: polar(t => 40 + 6 * Math.cos(8 * t)), blob: polar(t => 36 + 14 * Math.cos(3 * t)), oval: polar(() => 50).map(([x, y]) => [x, 0.3 * y]), ell: [[0, 0], [100, 0], [100, 40], [50, 40], [50, 100], [0, 100]] };
  const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const off = (p, pts) => Math.min(...pts.map((a, i) => { const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); }));
  for (const [name, pts] of Object.entries(shapes)) for (const count of [16, 28]) for (const puff of [0.6, 1]) {
    const { edge } = scallops(pts, count, puff), n = edge.length;
    assert.ok(edge.filter(p => off(p, pts) < 1e-6).length >= count, name);
    // Scallops that ran into each other before their dip would make the edge cross itself.
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n - (i === 0); j++) {
      const [a, b, c, d] = [edge[i], edge[i + 1], edge[j], edge[(j + 1) % n]];
      assert.ok(!(side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9), `${name} ${count} ${puff}`);
    }
  }
});
test('every triangle of a tray knows its part', () => {
  const ring = svg(`<circle cx="50" cy="50" r="49" ${line}/><circle cx="50" cy="50" r="20"/>`), has = o => [...new Set(tray({ trayDesign: 'raised', ...o }, ring).parts)].sort().join('');
  assert.equal(has({}), '123'); assert.equal(has({ trayParts: 'nested' }), '123');
  assert.equal(has({ trayParts: 'one' }), '13'); assert.equal(has({ trayParts: 'two' }), '2'); assert.equal(has({ trayDesign: 'none' }), '12');
  assert.equal(make(circle, { x: 80 }).parts, undefined);
});
test('a corner gets a scallop of its own, and opposite sides match', () => {
  const m = make(svg('<rect width="100" height="60"/>'), { type: 'stamp', plate: 'rect', plateMargin: 0, x: 100, scallops: true, scallopCount: 16, scallopPuff: 100 });
  let [x0, x1, y0, y1] = [0, 0, 0, 0]; const p = m.positions;
  for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
  near(x0, -x1, 0.05); near(y0, -y1, 0.05); assert.ok(x1 > 55 && x1 < 62);
  assert.match(make(svg(`<path d="M0 0L50 60L100 0" ${line}/>`), { scallops: true, handles: 'none' }).notes.join(), /does not close/);
});

// ---------- rounded top edges and rollers ----------
test('the top edge of a stamp is rounded, on top of any taper', () => {
  const o = { type: 'stamp', topRound: 0.8 }, m = makeModel(circle, o), t = z => slice(m, z) / ring(40, 1);
  assert.equal(m.overall[2], 6); near(t(4), 2, 0.05); near(t(5.1), 2, 0.05);
  for (const z of [5.4, 5.7, 5.9]) near(t(z), 2 - 2 * (0.8 - Math.sqrt(0.64 - (z - 5.2) ** 2)), 0.06);
  near(slice(makeModel(circle, { ...o, stampTaper: 14.04 }), 3.01) / ring(40, 1), 3.5, 0.15);
  assert.doesNotMatch(m.notes.join(), /ridge/); assert.match(makeModel(circle, { type: 'stamp', topRound: 1.5 }).notes.join(), /ridge/);
});
const bars = svg('<path d="M0 0H30V40H0ZM50 0H100V40H50Z"/>', 'viewBox="0 0 100 40"'), roller = (o, art = bars) => make(art, { type: 'roller', x: 100, rollerEnds: 5, rollerHole: 10 * Math.PI, relief: 2, stampTaper: 0, ...o });
// The share of the surface that faces down at more than 47 degrees from upright, above the bed.
const hang = m => { let steep = 0, all = 0; const p = m.positions; for (let i = 0; i < p.length; i += 9) {
  const [a, b] = [3, 6].map(k => [0, 1, 2].map(j => p[i + k + j] - p[i + j])), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size = Math.hypot(...n);
  all += size; if (Math.max(p[i + 2], p[i + 5], p[i + 8]) > 0.01 && -n[2] / size > Math.sin(47 * Math.PI / 180)) steep += size;
} return steep / all; };
test('a roller prints without supports: nothing hangs out further than 45 degrees by default', () => {
  for (const o of [{}, { topRound: 0.4 }]) for (const rollerPattern of ['raised', 'sunken']) {
    const m = make(bars, { type: 'roller', ...o, rollerPattern }); assert.ok(hang(m) < 0.0005, `${hang(m)}`); assert.doesNotMatch(m.notes.join(), /supports/);
  }
  assert.ok(hang(roller({})) > 0.01); assert.match(roller({}).notes.join(), /may need supports/);
});
test('a roller: the width goes around, and the pattern sticks out or sinks in', () => {
  const R = 100 / 2 / Math.PI, tube = Math.PI * (R * R - 25) * 50, out = roller({}), sunk = roller({ rollerPattern: 'sunken' });
  near(out.overall[0], 2 * (R + 2), 0.01); assert.equal(+out.overall[2].toFixed(2), 50); near(sunk.overall[0], 2 * R, 0.01);
  near(out.volume, tube + 0.8 * Math.PI * ((R + 2) ** 2 - R * R) * 40, 30); near(sunk.volume, tube - 0.8 * Math.PI * (R * R - (R - 2) ** 2) * 40, 30);
  near(slice(out, 2), Math.PI * (R * R - 25), 1); near(slice(out, 25), Math.PI * (R * R - 25) + 0.8 * Math.PI * ((R + 2) ** 2 - R * R), 1);
  near(roller({ rollerHole: 0 }).volume - out.volume, Math.PI * 25 * 50, 5);
});
test('a roller: turning the drawing, repeats and blank space set its size', () => {
  const across = o => roller({ rollerPattern: 'sunken', ...o }).overall.map(n => +(n * Math.PI).toFixed(1)), long = o => +roller(o).overall[2].toFixed(1);
  near(across({ rollerGap: 20 })[0], 120, 0.1); near(across({ rollerRepeat: 2, rollerGap: 5 })[0], 210, 0.1);
  near(across({ rollerAround: 'height' })[0], 40, 0.1); assert.equal(long({ rollerAround: 'height' }), 110);
  assert.match(roller({ rollerAround: 'height', rollerHole: 90 }).notes.join(), /hole is only 9.5 mm/);
  assert.throws(() => roller({ x: 20, rollerPattern: 'sunken' }), /mm across. Use a larger size/);
});
test('a roller: rows, columns and shifted columns', () => {
  const dot = svg('<path d="M0 0H10V20H0Z"/>', 'viewBox="0 0 10 20"'), o = { x: 10, rollerRepeat: 6, rollerRows: 3, rollerGap: 5, rollerRowGap: 10, rollerEnds: 0, rollerHole: 0 };
  const R = 90 / 2 / Math.PI, tube = Math.PI * R * R, one = ((R + 2) ** 2 - R * R) * 10 / 2 / R; // the end of one raised pattern
  const m = roller(o, dot), s = roller({ ...o, rollerShift: 50 }, dot);
  near(m.overall[2], 90, 0.01); near(m.volume, tube * 90 + 18 * one * 20, 30);
  near(slice(m, 1), tube, 1); near(slice(m, 15), tube + 6 * one, 1);
  // Shifted by half of 30 mm: cut through the middle at both ends, so as much stands out as before.
  near(s.volume, m.volume, 10); near(slice(s, 1), tube + 3 * one, 1); near(slice(s, 89), tube + 3 * one, 1); near(slice(s, 15), tube + 3 * one, 1);
  // Five shifted columns would leave two alike side by side, so there are six.
  const odd = roller({ ...o, rollerRepeat: 5, rollerShift: 50 }, dot); near(odd.overall[0], s.overall[0], 0.01); assert.match(odd.notes.join(), /6 columns instead of 5/);
  assert.doesNotMatch(roller({ ...o, rollerRepeat: 5 }, dot).notes.join(), /columns instead/);
  assert.throws(() => roller({ x: 100, rollerRepeat: 20 }), /too big/);
});
test('a roller: patterns cut off at the ends print without supports', () => {
  const dot = svg('<path d="M0 0H10V20H0Z"/>', 'viewBox="0 0 10 20"'), o = { type: 'roller', x: 10, rollerRepeat: 6, rollerRows: 2, rollerGap: 6, rollerRowGap: 6, rollerShift: 50 };
  for (const rollerEnds of [0, 4]) for (const rollerPattern of ['raised', 'sunken']) assert.ok(hang(make(dot, { ...o, rollerEnds, rollerPattern })) < 0.0005, `${rollerEnds} ${rollerPattern}`);
});
test('a roller: a pattern that meets itself has no seam', () => {
  // A band all the way around is one smooth ring, whether or not it is tapered and rounded.
  const band = svg('<path d="M0 10H100V20H0Z"/><path d="M40 0H60V30H40Z"/>', 'viewBox="0 0 100 30"'), R = 50 / Math.PI;
  for (const o of [{}, { stampTaper: 14, topRound: 0.5 }]) for (const rollerPattern of ['raised', 'sunken']) {
    const m = roller({ ...o, rollerPattern, rollerEnds: 2 }, band), sunken = rollerPattern === 'sunken';
    near(slice(m, 17), Math.PI * ((sunken ? R - 2 : R + 2) ** 2 - 25), 1);
  }
});
test('a roller: seen from outside, the pattern reads like the drawing unless mirrored', () => {
  // A dot to the upper right of the middle. The middle of the drawing faces the front, which is -y.
  const art = svg('<path d="M0 18H100V22H0Z"/><path d="M60 0H70V8H60Z"/>', 'viewBox="0 0 100 40"');
  const side = mirror => { const p = roller({ mirror }, art).positions; let x = 0, n = 0; for (let i = 0; i < p.length; i += 3) if (p[i + 2] > 24 && Math.hypot(p[i], p[i + 1]) > 17.5) { assert.ok(p[i + 1] < 0); x += p[i]; n++; } return x / n; };
  assert.ok(side(false) > 5); assert.ok(side(true) < -5);
});

test('a roller: the hole is a share of its diameter, and leaves a wall', () => {
  const hole = (o, size = [100, 40]) => rollerSize(normalize({ type: 'roller', ...o }), size).hole;
  near(hole({}), 8, 0.001); near(hole({ rollerRepeat: 4 }), 31.8, 0.001); near(hole({ rollerHole: 50 }), 15.9, 0.001); assert.equal(hole({ rollerHole: 0 }), 0);
  near(hole({ rollerHole: 90 }, [40, 40]), 9.5, 0.001); assert.match(make(bars, { type: 'roller', x: 40, rollerHole: 90 }).notes.join(), /only 9.5 mm/);
});

test('a roller has a margin at the top and bottom unless told otherwise', () => {
  const long = o => make(bars, { type: 'roller', x: 100, ...o }).overall[2];
  near(long({}), 46, 0.02); near(long({ rollerEnds: 0 }), 40, 0.02); near(long({ rollerEnds: 8, rollerRows: 2 }), 96, 0.02);
});

test('a roller: slopes are smooth where they meet and at the ends', () => {
  const flower = readFileSync(new URL('../examples/06-flower.svg', import.meta.url), 'utf8');
  const m = makeModel(flower, { type: 'roller', x: 20, rollerRepeat: 4, rollerRows: 1, rollerShift: 50, rollerGap: 3, rollerEnds: 0 }), p = m.positions, top = m.overall[0] / 2, ground = top - 2;
  let slopes = 0, steps = 0;
  for (let i = 0; i < p.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map(j => p.subarray(i + j, i + j + 3)), r = [a, b, c].map(q => Math.hypot(q[0], q[1]));
    if ([0, m.overall[2]].some(end => [a, b, c].every(q => Math.abs(q[2] - end) < 1e-3))) continue; // the ends
    if (r.every(x => x < ground + 0.03) || r.every(x => x > top - 0.03)) continue; // the plain surface, the hole and the tops
    const u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n);
    if (!size) continue;
    slopes += size;
    if ((n[0] * (a[0] + b[0] + c[0]) + n[1] * (a[1] + b[1] + c[1])) / size / Math.hypot(a[0] + b[0] + c[0], a[1] + b[1] + c[1]) > Math.cos(25 * Math.PI / 180)) steps += size; // nearly level instead of at 45°
  }
  assert.ok(slopes > 0); assert.ok(steps / slopes < 0.01, `${(100 * steps / slopes).toFixed(2)}% of the slopes is flat steps`);
});

test('slopes are smooth where they meet on a stamp, a cutter stamp and a cutter', () => {
  const flower = readFileSync(new URL('../examples/06-flower.svg', import.meta.url), 'utf8');
  for (const [o, flats] of [
    [{ type: 'stamp', x: 20, relief: 2, stampTaper: 45 }, [3, 5]],
    [{ type: 'cutterstamp', x: 40, stampTaper: 40, wallTaper: 4 }, [3, 7, 11]],
    [{ type: 'cutter', x: 40, wallTaper: 6 }, [3, 18]],
  ]) {
    const p = make(flower, o).positions; let steps = 0;
    for (let i = 0; i < p.length; i += 9) {
      const z = p[i + 2]; // level triangles are only right on top of the base, the drawing and the blade
      if (p[i + 5] !== z || p[i + 8] !== z || z < 0.001 || flats.some(f => Math.abs(z - f) < 0.001)) continue;
      steps += Math.abs((p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 6] - p[i]) * (p[i + 4] - p[i + 1])) / 2;
    }
    assert.ok(steps < 1, `${o.type}: ${steps.toFixed(2)} mm² of flat steps`);
  }
});
test('stamp+cutter in two pieces: a stamp and a cutter side by side', () => {
  const art = svg(`<circle cx="50" cy="50" r="40" ${line}/><circle cx="50" cy="50" r="15" ${line}/>`), o = { type: 'cutterstamp', twoPieces: true, edge: 1, fillet: 0, handles: 'none' };
  const m = makeModel(art, o), heights = [0, 0];
  assert.equal(m.pieces, 2); assert.deepEqual(m.names, ['stamp', 'cutter']);
  m.parts.forEach((n, i) => { for (const j of [2, 5, 8]) heights[n - 1] = Math.max(heights[n - 1], m.positions[9 * i + j]); });
  assert.deepEqual(heights, [6, 11]);
  // The plate reaches 3 past the drawing, and the cutter is an open ring with a 5 mm border.
  near(slice(m, 1), Math.PI * 44 ** 2 + ring(40, 5), 3 * wide); near(slice(m, 9), ring(40, 1), wide); near(slice(m, 5), ring(40, 1) + ring(15, 2), 1.5 * wide);
  // A stamp can then be taller than the cutter.
  assert.equal(makeModel(art, { ...o, relief: 12 }).overall[2], 15);
  const plain = makeModel(svg(`<circle cx="50" cy="50" r="40" ${line}/>`), o);
  assert.equal(plain.pieces, 1); assert.equal(plain.names, undefined); assert.match(plain.notes.join(), /only the cutter was made/);
});
