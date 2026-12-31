import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectFonts } from '../src/text/font-files.js';
import { unzip } from '../src/unzip.js';
import { zip } from '../src/zip.js';
import { FONTS } from '../web/text/fonts.js';

const bytes = (id, face = 'url') => new Uint8Array(readFileSync(new URL(FONTS.find(f => f.id === id)[face])));
const file = (name, data, inside) => ({ name, inside, arrayBuffer: async () => Uint8Array.from(data).buffer });

test('a zip file is read back as it was written', async () => {
  const files = { 'a.txt': 'hello '.repeat(500), 'folder/é.bin': new Uint8Array([0, 1, 2, 255]) }, back = unzip(await zip(files));
  assert.deepEqual(back.map(f => f.path), Object.keys(files));
  assert.equal(new TextDecoder().decode(await back[0].read()), files['a.txt']);
  assert.deepEqual(await back[1].read(), files['folder/é.bin']);
  assert.throws(() => unzip(new Uint8Array(100)), /zip/);
});

test('fonts are found in files, zips and zips of zips, once each', async () => {
  const lobster = await zip({ 'Lobster.woff': bytes('lobster'), 'otf/lobster.woff': bytes('lobster'), 'license.txt': 'free', '__MACOSX/._Lobster.woff': 'x', 'web/Lobster.woff2': 'wOF2 and more' });
  const { fonts, failed } = await collectFonts([
    file('arimo.woff', bytes('arimo')), file('arimo-italic.woff', bytes('arimo', 'italic')), file('all.zip', await zip({ 'lobster.zip': lobster, 'rye.woff': bytes('rye') })), file('preview.png', [1], true),
  ]);
  assert.deepEqual(fonts.map(f => f.name), ['Arimo Bold', 'Arimo Bold Italic', 'Lobster', 'Rye']);
  assert.deepEqual([fonts[1].family, fonts[1].style], ['Arimo', 'Bold Italic']);
  assert.deepEqual(new Uint8Array(fonts[3].data), bytes('rye'));
  assert.deepEqual(failed, []);
});

test('files that cannot be used are named, and the rest still come through', async () => {
  const { fonts, failed } = await collectFonts([file('bad.ttf', [1, 2, 3, 4, 5]), file('notes.pdf', [1]), file('empty.zip', await zip({ 'a.txt': 'a' })), file('broken.zip', [1, 2]), file('x.woff2', new TextEncoder().encode('wOF2....')), file('rye.woff', bytes('rye'))]);
  assert.deepEqual(fonts.map(f => f.name), ['Rye']);
  assert.deepEqual(failed.map(f => f.name), ['bad.ttf', 'notes.pdf', 'empty.zip', 'broken.zip', 'x.woff2']);
  assert.ok(failed.every(f => f.why));
});

test('different fonts with the same name are all kept', async () => {
  const { fonts } = await collectFonts([file('one.woff', bytes('rye')), file('two.woff', bytes('rye')), file('three.woff', bytes('rye'))]);
  assert.deepEqual(fonts.map(f => f.name), ['Rye', 'Rye (three)', 'Rye (two)']);
});
