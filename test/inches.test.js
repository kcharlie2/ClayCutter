import test from 'node:test';
import assert from 'node:assert/strict';
import { tenths, small, boxed, toMm } from '../web/inches.js';

test('sizes show in tenths of an inch, and small settings keep enough decimals', () => {
  assert.equal(tenths(60), 2.4);
  assert.equal(small(15), 0.59);
  assert.equal(small(0.8), 0.031);
});

test('a number typed in inches comes back as it was typed', () => {
  for (const n of [2.4, 2.25, 0.03, 3, 0.125, 7.9]) for (const round of [tenths, small]) assert.equal(boxed(toMm(n), round), n);
  assert.equal(boxed(60, tenths), 2.4);
  assert.equal(boxed(NaN, tenths), '');
});
