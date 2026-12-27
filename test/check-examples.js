// Shared by the examples-*.test.js files, which node runs side by side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { makeModel, toStl } from '../src/index.js';

const dir = new URL('../examples/', import.meta.url);
const examples = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.svg')).map(f => [f, readFileSync(new URL(f, dir), 'utf8')]));
// Reads the STL back and checks it the way a slicer would.
function inspect(stl) {
  const d = new DataView(stl.buffer), n = d.getUint32(80, true), edges = new Map(); let volume = 0;
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2].map(k => [0, 1, 2].map(j => d.getFloat32(84 + 50 * i + 12 + 12 * k + 4 * j, true)));
    for (let k = 0; k < 3; k++) { const a = p[k].join(), b = p[(k + 1) % 3].join(); edges.set(a + '|' + b, (edges.get(a + '|' + b) ?? 0) + 1); }
    const [a, b, c] = p;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  let open = 0;
  for (const [k, c] of edges) if (edges.get(k.split('|').reverse().join('|')) !== c) open++;
  return { open, volume };
}

/** @param sets the settings to try, in place of the usual ones for the type */
export function checkExamples(type, sets) {
  // A pattern for a roller has no outline to make a tray of.
  for (const [name, text] of Object.entries(examples)) if (type !== 'tray' || !/roller/.test(name)) test(`${name} as ${type} is closed`, () => {
    for (const extra of sets ?? [{}, { wallTaper: 4, stampTaper: 8, topRound: type === 'stamp' ? 0.5 : 0, handles: 'grid', x: 90, scallops: true }, ...(type === 'cutterstamp' ? [{ outerBorder: 'stamp', topRound: 0.5 }, { twoPieces: true, stampTaper: 8, wallTaper: 4, scallops: true, handles: 'grid' }] : []), ...(type === 'tray' ? ['raised', 'sunken'].map(trayDesign => ({ trayDesign, scallops: true, trayParts: 'nested', scallopPuff: 100 })) : [])]) {
      const m = makeModel(text, { type, ...extra }), { open, volume } = inspect(toStl(m.positions));
      assert.equal(open, 0); assert.ok(volume > 0); assert.equal(m.pieces, type === 'tray' || m.names ? 2 : 1);
    }
  });
}
