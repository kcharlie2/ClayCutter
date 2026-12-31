import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guide } from '../web/rib/guide.js';
import { OPTIONS, DEFAULTS } from '../src/rib/options.js';
import { SHAPES } from '../src/rib/shapes.js';
import { sample } from '../src/rib/line.js';
import { outline } from '../src/rib/rib.js';
import { pot } from '../src/rib/pot.js';

test('every input has a picture, for every shape and extreme', () => {
  for (const { nodes } of Object.values(SHAPES)) for (const set of [{}, { sides: 'none' }, { sides: 'both', thick: 2 }, { hole: 0, corner: 0, above: 0, angle: 60 }]) {
    const p = { ...DEFAULTS, ...set }, line = sample(nodes), c = { p, line, shape: outline(line, p), pot: pot(line, p) };
    for (const id of ['', ...Object.keys(OPTIONS), 'height', 'width', 'foot', 'lock']) assert.doesNotMatch(guide(id, c).svg, /NaN|undefined/, id);
  }
});
