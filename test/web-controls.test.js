import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, TYPES, defaultFor } from '../src/index.js';
import { GROUPS } from '../web/controls.js';
import { guide, hasPicture } from '../web/guide.js';

test('the website has a control for every setting', () => {
  const shown = Object.assign({}, ...GROUPS.map(g => g[1]));
  assert.deepEqual(Object.keys(shown).sort(), Object.keys(OPTIONS).sort());
  for (const [id, kind] of Object.entries(shown)) {
    const { value, choices, min } = OPTIONS[id];
    if (choices) assert.deepEqual(Object.keys(kind).sort(), [...choices].sort(), id);
    else if (typeof value === 'number') assert.ok(kind[0] >= value && kind[0] > min && kind[1] > 0, id);
  }
});

test('every input has a picture that can be drawn at any setting', () => {
  const sizes = ['cutoff', 'speck', 'swap', 'even', 'kinds', 'lines', 'scallopSpacing', 'x', 'y', 'lock', 'scale', 'mirror'];
  for (const [type, extra] of [...TYPES.map(t => [t, {}]), ['cutterstamp', { twoPieces: true }]]) {
    const normal = { lock: true, mirror: false, ...Object.fromEntries(Object.keys(OPTIONS).map(id => [id, defaultFor(id, type)])), ...extra };
    const own = Object.keys(OPTIONS).filter(id => OPTIONS[id].types.includes(type));
    assert.ok(guide('', type, normal).svg.length > 500);
    for (const id of [...sizes, ...own]) {
      assert.ok(hasPicture(id), id);
      const { value, min, max, choices } = OPTIONS[id] ?? { cutoff: { choices: [1, 50, 99] }, speck: { choices: [0, 0.5, 10] }, scallopSpacing: { choices: [0, 2, 14.7, 500] } }[id] ?? {};
      for (const v of choices ?? (typeof value === 'number' ? [value, min, 40, max ?? 500, NaN, ''] : [true, false])) {
        const g = guide(id, type, { ...normal, [id]: v });
        assert.ok(g.title && g.sentence, id);
        assert.doesNotMatch(g.svg + g.sentence, /NaN|Infinity|undefined/, `${type} ${id} ${v}`);
      }
    }
  }
});
