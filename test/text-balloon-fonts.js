// Balloon letters in every font. The checks are split over files, which run side by side.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStamp, readFont } from '../src/text/index.js';
import { FONTS } from '../web/text/fonts.js';

const texts = ['AMACO', 'Thyme & Sage', 'gjpqy\n@%$#!?', 'é ñ 0123', '"%8B&"'], sizes = [80, 12, 30, 5];
const styles = [{ type: 'letters' }, { type: 'letters' }, {}, { lowerBorder: 2, puff: 200, letterSize: 25 }];
/** Makes one text in each font. Each round has another text, size and type for each font. */
export function everyFont(round) {
  FONTS.forEach(({ id, url }, i) => {
    const b = readFileSync(new URL(url)), font = readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), j = i + round, text = texts[j % texts.length];
    const m = makeStamp(font, text, { style: 'balloon', letterSize: sizes[j % sizes.length], ...styles[round] });
    assert.equal(m.open, 0); assert.ok(m.volume > 0 && m.overall[2] > 0.1, `${id} ${text}`);
    assert.ok(m.positions.every(Number.isFinite));
  });
}
