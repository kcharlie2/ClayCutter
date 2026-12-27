import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sample, extent, fit, distLine, doublesBack, settle } from '../src/rib/line.js';
import { outline, ribMesh } from '../src/rib/rib.js';
import { pot } from '../src/rib/pot.js';
import { SHAPES } from '../src/rib/shapes.js';
import { DEFAULTS, clean } from '../src/rib/options.js';
import { toStl } from '../src/stl.js';

/** Every edge of a closed mesh is used once in each direction. */
function closed(v) {
  const ids = new Map(), id = i => { const k = [v[i], v[i + 1], v[i + 2]].join(); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); }, edges = new Map();
  for (let i = 0; i < v.length; i += 9) { const t = [id(i), id(i + 3), id(i + 6)]; for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3], k = a + '_' + b; edges.set(k, (edges.get(k) ?? 0) + 1); } }
  for (const [k, n] of edges) { const [a, b] = k.split('_'); if (n !== 1 || edges.get(b + '_' + a) !== 1) return false; }
  return true;
}
const build = (nodes, set = {}) => { const P = clean({ ...DEFAULTS, ...set }), line = sample(nodes), o = outline(line, P); return { P, line, o, m: ribMesh(o, P) }; };

const SETS = { defaults: {}, both: { sides: 'both' }, 'no taper': { sides: 'none' }, 'wide taper': { taper: 25, edge: 0.4, thick: 8 }, 'no extras': { hole: 0, soft: 0, corner: 0, above: 0 }, 'round and soft': { soft: 3, corner: 40, hole: 40, thick: 10 } };
for (const [id, { nodes }] of Object.entries(SHAPES)) for (const [name, set] of Object.entries(SETS)) test(`${id}, ${name}: closed, full thickness, right size`, () => {
  const { P, line, o, m } = build(nodes, set);
  assert.equal(o.cross, null); assert.ok(m.ok, 'covers the outline'); assert.ok(closed(m.v), 'closed mesh');
  let z0 = 9, z1 = 0, x1 = 0; for (let i = 0; i < m.v.length; i += 3) { x1 = Math.max(x1, m.v[i]); z0 = Math.min(z0, m.v[i + 2]); z1 = Math.max(z1, m.v[i + 2]); }
  assert.ok(Math.abs(z0) < 1e-6); assert.ok(Math.abs(z1 - P.thick) < 0.01, `thickness ${z1}`);
  assert.ok(Math.abs(x1 - extent(line).x1 - P.body) < 0.01); assert.ok(m.volume > 0);
});

for (const [id, { nodes }] of Object.entries(SHAPES)) test(`${id}: the taper has no crinkles`, () => {
  for (const set of [{}, { taper: 20 }, { soft: 0, taper: 4 }]) {
    const { P, m } = build(nodes, set); let worst = 0, where = null;
    for (let i = 0; i < m.v.length; i += 18) { // tops, each followed by the underside below it
      const p = m.v.subarray(i, i + 9); if (Math.max(p[2], p[5], p[8]) === 0 || Math.min(p[2], p[5], p[8]) < P.edge - 0.01) continue;
      const flat = Math.abs((p[3] - p[0]) * (p[7] - p[1]) - (p[4] - p[1]) * (p[6] - p[0])); if (flat < 1e-6) break; // the walls come last
      for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
        const [x, y, z] = [0, 1, 2].map(k => a * p[k] + b * p[k + 3] + c * p[k + 6]), off = Math.abs(z - m.height(x, y));
        if (off > worst) { worst = off; where = [x, y]; }
      }
    }
    assert.ok(worst < (set.taper === 20 ? 0.25 : 0.16), `${worst.toFixed(3)} mm off at ${where}, ${JSON.stringify(set)}`);
  }
});

test('the pot is as wide as the line, and slimmer when the rib is held at an angle', () => {
  const line = sample(SHAPES.vase.nodes), straight = pot(line, { ...DEFAULTS }), turned = pot(line, { ...DEFAULTS, angle: 45 });
  assert.ok(Math.abs(straight.wide - extent(line).x1) < 0.1); assert.ok(turned.wide < straight.wide - 3); assert.ok(straight.ml > 300 && straight.ml < 1500, String(straight.ml));
});

test('a cylinder holds what it should', () => {
  const p = pot(sample([{ x: 40, y: 0, s: 0, k: 'l' }, { x: 40, y: 100, s: 0, k: 'l' }]), { ...DEFAULTS, wall: 5 });
  assert.ok(Math.abs(p.ml - Math.PI * 35 * 35 * 95 / 1000) < 4, String(p.ml));
});

test('a drawn line comes back as a few nodes that follow it', () => {
  for (const { nodes } of Object.values(SHAPES)) {
    const line = sample(nodes), got = settle(fit(line, 0.2), nodes[0].x), again = sample(got);
    assert.ok(got.length <= 16, `${got.length} nodes`);
    assert.ok(Math.max(...line.map(p => distLine(p[0], p[1], again))) < 0.6);
  }
});

test('a line that turns back down is noticed', () => {
  assert.equal(doublesBack(sample(SHAPES.vase.nodes)), null);
  assert.ok(doublesBack(sample([{ x: 30, y: 0, s: 1, k: 'c' }, { x: 60, y: 60, s: 1, k: 'c' }, { x: 80, y: 30, s: 1, k: 'c' }])) > 50);
});

test('STL size', () => { const { m } = build(SHAPES.mug.nodes); assert.equal(toStl(m.v).length, 84 + 50 * m.v.length / 9); });
