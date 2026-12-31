import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStamp, readFont, layout, normalize, splitLines, plain } from '../src/text/index.js';
import { FONTS } from '../web/text/fonts.js';

const open = url => { const b = readFileSync(new URL(url)); return readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const entry = FONTS.find(f => f.id === 'arimo'), regular = open(entry.url), i = open(entry.italic), o = normalize({ letterSize: 20 });
const box = lines => { const p = lines.flat(2), xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { w: Math.max(...xs) - Math.min(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
const size = (text, faces = regular) => box(layout(faces, text, o).lines);
const near = (a, b, by = 0.03) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('unmarked runs are the same as plain text', () => {
  assert.deepEqual(layout(regular, [{ text: 'AV' }, { text: 'A\nto' }], o), layout(regular, 'AVA\nto', o));
  assert.deepEqual(splitLines([{ text: 'a\nb', b: true }, { text: 'c' }]), [[{ text: 'a', b: true }], [{ text: 'b', b: true }, { text: 'c' }]]);
  assert.equal(plain([{ text: 'a' }, { text: 'b', u: true }]), 'ab');
});

test('bold thickens strokes and keeps the letter height', () => {
  const a = size('I'), b = size([{ text: 'I', b: true }]);
  assert.ok(b.w > a.w * 1.15); near(b.y0, a.y0); near(b.y1, a.y1);
});

test('italic slants, or uses the real italic when there is one', () => {
  const up = size('I'), made = size([{ text: 'I', i: true }]), real = size([{ text: 'I', i: true }], { regular, i });
  near(made.w - up.w, (up.y1 - up.y0) * Math.tan(12 * Math.PI / 180));
  assert.ok(real.w > up.w && Math.abs(real.w - made.w) > 1e-6); near(real.y1, up.y1, 0.2);
});

test('underline runs under marked letters only, spaces included, and makes room below', () => {
  const lines = layout(regular, [{ text: 'A' }, { text: 'B C', u: true }, { text: 'D' }], o).lines[0], bar = lines.at(-1);
  assert.equal(lines.filter(p => p.every(q => q[1] < -0.5)).length, 1);
  const all = box([lines]); assert.ok(bar[1][0] - bar[0][0] < all.w * 0.75 && bar[1][0] - bar[0][0] > all.w * 0.4);
  const [first, second] = layout(regular, [{ text: 'A', u: true }, { text: '\nA' }], o).lines, gap = Math.min(...first.flat().map(q => q[1])) - Math.max(...second.flat().map(q => q[1]));
  const [p, q] = layout(regular, 'A\nA', o).lines; near(gap, Math.min(...p.flat().map(v => v[1])) - Math.max(...q.flat().map(v => v[1])));
});

test('marked text makes closed solids in every font, flat and balloon', () => {
  const text = [{ text: 'Ba', b: true }, { text: 'gy', i: true }, { text: ' Qj', u: true }, { text: '8&\n', b: true, i: true, u: true }, { text: 'plain' }];
  FONTS.forEach((f, n) => {
    const faces = { regular: open(f.url), i: f.italic && open(f.italic) };
    const m = makeStamp(faces, text, { type: n % 2 ? 'stamp' : 'letters', style: n % 3 ? 'flat' : 'balloon', letterSize: n % 4 ? 12 : 40 });
    assert.equal(m.open, 0, f.id); assert.ok(m.volume > 0, f.id);
  });
});
