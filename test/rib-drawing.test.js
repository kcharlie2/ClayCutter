import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linesFromSvg, linesFromPicture } from '../src/rib/from-drawing.js';
import { extent } from '../src/rib/line.js';

const svg = (body, size = 'width="100mm" height="100mm"') => `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 100 100">${body}</svg>`;
const near = (a, b, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('one curve, in mm', () => {
  const { lines, real } = linesFromSvg(svg('<path d="M40 90C70 60 60 30 45 10" fill="none" stroke="black"/>'));
  assert.equal(lines.length, 1); assert.ok(real); const e = extent(lines[0].pts); near(e.y1 - e.y0, 80, 0.1);
});
test('parts that touch are joined, and a page border is left out', () => {
  const { lines, real } = linesFromSvg(svg('<rect width="100" height="100" fill="none" stroke="black"/><path d="M40 90L50 50M60 10L50 50" fill="none" stroke="black"/>', ''));
  assert.equal(lines.length, 1); assert.ok(!real); near(extent(lines[0].pts).y1 - extent(lines[0].pts).y0, 80 * 25.4 / 96, 0.3);
});
test('a closed pot gives its right wall and the foot size', () => {
  const { lines } = linesFromSvg(svg('<path d="M30 90H70L85 10H15Z"/>'));
  near(lines[0].foot, 20, 0.1); assert.equal(lines[0].pts.length, 2); near(lines[0].pts[1][0] - lines[0].pts[0][0], 15, 0.1);
});

function picture(paint, W = 300, H = 400, paper = 255) {
  const gray = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) gray[y * W + x] = Math.max(0, Math.min(255, paint(x, y) ? 40 : typeof paper === 'function' ? paper(x, y) : paper));
  return { gray, width: W, height: H };
}
const curve = y => 150 + 50 * Math.sin(y / 60);
test('a drawn line in a shadowy photo', () => {
  const { lines } = linesFromPicture(picture((x, y) => y > 40 && y < 360 && Math.abs(x - curve(y)) < 4, 300, 400, (x, y) => 240 - x / 3 - y / 6));
  assert.equal(lines.length, 1); near(extent(lines[0].pts).y1 - extent(lines[0].pts).y0, 318, 8);
  for (const [x, y] of lines[0].pts.slice(5, -5)) near(x, curve(-y), 2.5);
});
test('a solid pot, also light on dark', () => {
  for (const flip of [false, true]) {
    const p = picture((x, y) => y > 40 && y < 360 && Math.abs(x - 150) < 60 + 30 * Math.sin(y / 60)); if (flip) p.gray = p.gray.map(v => 255 - v);
    const { lines } = linesFromPicture(p); assert.equal(lines.length, 2); near(extent(lines[0].pts).x1, 240, 3); near(lines[0].foot, 60 + 30 * Math.sin(359 / 60), 3);
  }
});
test('a drawn outline of a pot', () => {
  const inn = (x, y, d) => y > 40 + d && y < 360 - d && Math.abs(x - 150) < 80 - d;
  const { lines } = linesFromPicture(picture((x, y) => inn(x, y, 0) && !inn(x, y, 5))); assert.equal(lines.length, 2); near(lines[0].foot, 80, 2);
});
test('a blank picture says so', () => assert.throws(() => linesFromPicture(picture(() => false)), /No line/));
