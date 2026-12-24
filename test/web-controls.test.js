import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS } from '../src/index.js';
import { GROUPS } from '../web/controls.js';

test('the website has a control for every setting', () => {
  const shown = Object.assign({}, ...GROUPS.map(g => g[1]));
  assert.deepEqual(Object.keys(shown).sort(), Object.keys(OPTIONS).sort());
  for (const [id, kind] of Object.entries(shown)) {
    const { value, choices, min } = OPTIONS[id];
    if (choices) assert.deepEqual(Object.keys(kind).sort(), [...choices].sort(), id);
    else if (typeof value === 'number') assert.ok(kind[0] >= value && kind[0] > min && kind[1] > 0, id);
  }
});
