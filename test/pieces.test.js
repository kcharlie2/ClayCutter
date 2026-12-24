import test from 'node:test';
import assert from 'node:assert/strict';
import { readSvg, readArt, measure, build, normalize, asInk, splitPieces, pickPieces, kindOf } from '../src/index.js';

const read = body => asInk(readSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="100mm" viewBox="0 0 100 100">${body}</svg>`).items);
const box = (a, b) => `M${a} ${a}H${b}V${b}H${a}Z`;
const line = 'fill="none" stroke="#000"';

test('lines in one path are separate pieces', () => {
  const items = read(`<path ${line} d="M0 10H50M0 20H80M0 30H20"/>`), pieces = splitPieces(items);
  assert.equal(pieces.length, 3);
  const left = pickPieces(items, pieces, [true, false, false]);
  assert.deepEqual(measure(readArt(left), 'cutter', 1).natural.map(n => +n.toFixed(2)), [50, 0]);
  assert.equal(pickPieces(items, pieces, [false, false, false]), null);
});
test('filled shapes keep their holes, and a shape in a hole is its own piece', () => {
  const items = read(`<path fill-rule="evenodd" d="${box(0, 90)}${box(10, 80)}${box(20, 70)}${box(30, 60)}M92 92H99V99Z"/>`);
  assert.deepEqual(splitPieces(items).map(p => p.subs), [[0, 1], [2, 3], [4]]);
});
test('a white page behind the drawing cannot be picked, but a white knock-out can', () => {
  const items = read(`<rect width="100" height="100" fill="#fff"/><path d="${box(10, 90)}"/><circle cx="50" cy="50" r="9" fill="#fff"/>`);
  assert.deepEqual(splitPieces(items).map(p => p.idle), [true, false, false]);
  assert.equal(pickPieces(items, splitPieces(items), [true, false, true]), null);
});
test('the model has only the chosen pieces, and all of them make the same model as before', () => {
  const items = read(`<circle cx="50" cy="50" r="40" ${line}/><circle cx="50" cy="50" r="15" ${line}/>`), pieces = splitPieces(items);
  const make = on => build(readArt(pickPieces(items, pieces, on)), { ...normalize({ scale: 1, handles: 'none' }), unit: 1 });
  assert.deepEqual(make([true, true]).positions, build(readArt(items), { ...normalize({ scale: 1, handles: 'none' }), unit: 1 }).positions);
  assert.equal(make([true, true]).pieces, 2); assert.equal(make([true, false]).pieces, 1);
  assert.deepEqual(make([false, true]).size.map(n => +n.toFixed(1)), [30, 30]);
});

test('drawn lines and filled shapes are told apart', () => {
  const kinds = body => { const { items } = readSvg(`<svg viewBox="0 0 40 40">${body}</svg>`); return items.map(kindOf); };
  assert.deepEqual(kinds('<circle cx="9" cy="9" r="5" fill="none" stroke="#000"/><path d="M20 20h9v9h-9z"/><path d="M1 1h9v9z" stroke="#000"/><path d="M1 1h9v9z" fill="#fff"/>'), ['line', 'shape', 'line', 'paper']);
});
