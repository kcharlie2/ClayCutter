import test from 'node:test';
import assert from 'node:assert/strict';
import { trace } from '../src/trace.js';
import { readSvg, splitPieces, makeModel } from '../src/index.js';

// A picture from a function that says how dark each spot is, 0 to 1, with soft edges.
const W = 200, H = 160;
const picture = (dark, light = () => 1, paper = 250, ink = 20) => ({ width: W, height: H, gray: Uint8Array.from({ length: W * H }, (_, i) => { const x = i % W + 0.5, y = Math.floor(i / W) + 0.5; return (paper + (ink - paper) * dark(x, y)) * light(x, y); }) });
const disc = (cx, cy, r) => (x, y) => Math.min(1, Math.max(0, r - Math.hypot(x - cx, y - cy) + 0.5));
const ring = (cx, cy, r, t) => (x, y) => disc(cx, cy, r)(x, y) - disc(cx, cy, r - t)(x, y);
const any = (...l) => (x, y) => Math.max(...l.map(f => f(x, y)));
const shapes = svg => { const { items } = readSvg(svg); return splitPieces(items).map(p => p.subs.map(s => items[p.item].subs[s].pts)); };
const radii = (pts, cx, cy) => pts.map(([x, y]) => Math.hypot(x - cx, y - cy));

test('an outline follows the picture to a fraction of a pixel', () => {
  const [[outer, inner]] = shapes(trace(picture(ring(100, 80, 60, 10))).svg);
  for (const r of radii(outer, 100, 80)) assert.ok(Math.abs(r - 60) < 0.4, r);
  for (const r of radii(inner, 100, 80)) assert.ok(Math.abs(r - 50) < 0.4, r);
  assert.ok(outer.length < 120);
});
test('light art on a dark background is found, and can be swapped', () => {
  const p = picture(disc(100, 80, 40), undefined, 20, 250), found = trace(p);
  assert.equal(found.swap, true); assert.equal(shapes(found.svg).length, 1);
  assert.equal(shapes(trace(p, { swap: false }).svg)[0].length, 2); // the background, with a hole
});
test('spots are dropped by size', () => {
  const p = picture(any(disc(60, 80, 40), disc(150, 80, 3)));
  assert.equal(shapes(trace(p, { speck: 0.5 }).svg).length, 2);
  assert.equal(shapes(trace(p, { speck: 4 }).svg).length, 1);
});
test('a shadow across the paper can be evened out', () => {
  const p = picture(ring(100, 80, 50, 5), x => 1 - 0.75 * x / W, 240, 40);
  assert.ok(shapes(trace(p).svg)[0].flat().some(([x]) => x > 190)); // without it, the shadow is ink
  const [[outer, inner], ...more] = shapes(trace(p, { even: true }).svg);
  assert.equal(more.length, 0); assert.ok(inner);
  for (const r of radii(outer, 100, 80)) assert.ok(Math.abs(r - 50) < 1.5, r);
});
test('shapes at the edge of the picture are closed, and touching corners do not break the outline', () => {
  assert.equal(shapes(trace(picture(disc(0, 0, 50))).svg).length, 1);
  const checks = { width: 40, height: 40, gray: Uint8Array.from({ length: 1600 }, (_, i) => ((Math.floor(i % 40 / 10) + Math.floor(i / 400)) % 2 ? 0 : 255)) };
  assert.ok(shapes(trace(checks, { swap: false }).svg).length >= 1);
});
test('a traced picture makes a model, and an empty one says so', () => {
  const m = makeModel(trace(picture(any(ring(100, 80, 60, 6), disc(100, 80, 20)))).svg, { type: 'stamp', size: 40 });
  assert.equal(m.overall[2], 7);
  assert.throws(() => trace({ width: 50, height: 50, gray: new Uint8Array(2500).fill(255) }), /No shapes/);
});
