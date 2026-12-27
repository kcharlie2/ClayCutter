import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, crc32 } from 'node:zlib';
import { makeModel, toBambu, OPTIONS } from '../src/index.js';
import { DEFAULTS } from '../src/rib/options.js';
import { SHAPES } from '../src/rib/shapes.js';
import { sample } from '../src/rib/line.js';
import { outline, ribMesh } from '../src/rib/rib.js';
import { readFileSync } from 'node:fs';
import { makeStamp, readFont } from '../src/text/index.js';
import { layOut } from '../src/text/plate.js';
import { FONTS } from '../web/text/fonts.js';

// Reads a zip back through its index.
function unzip(bytes) {
  const b = Buffer.from(bytes), end = b.length - 22, files = {};
  assert.equal(b.readUInt32LE(end), 0x06054b50);
  let at = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const size = b.readUInt32LE(at + 20), name = b.readUInt16LE(at + 28), start = b.readUInt32LE(at + 42), path = b.toString('utf8', at + 46, at + 46 + name);
    assert.equal(b.readUInt32LE(start), 0x04034b50);
    const data = b.subarray(start + 30 + name, start + 30 + name + size), raw = b.readUInt16LE(at + 10) ? inflateRawSync(data) : data;
    if (crc32) assert.equal(crc32(raw), b.readUInt32LE(at + 16)); // newer Node versions only
    files[path] = raw.toString('utf8');
    at += 46 + name;
  }
  return files;
}
/** Every edge is used as often in one direction as in the other. */
function whole(faces) {
  const edges = new Map();
  for (const f of faces) f.forEach((a, i) => { const b = f[(i + 1) % 3], k = a < b ? `${a},${b}` : `${b},${a}`; edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1)); });
  return [...edges.values()].every(n => n === 0);
}
const model = makeModel('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="#000"/></svg>', { x: 30 });

test('Bambu Studio file: PLA, gyroid and Arachne, for every printer, nozzle and filament', async () => {
  for (const printer of OPTIONS.printer.choices) for (const nozzle of OPTIONS.nozzle.choices) for (const filament of OPTIONS.filament.choices) {
    const files = unzip(await toBambu(model, { printer, nozzle, filament, name: 'a' })), s = JSON.parse(files['Metadata/project_settings.config']);
    assert.equal(s.printer_settings_id, `Bambu Lab ${printer.toUpperCase()} ${nozzle} nozzle`);
    assert.deepEqual(s.nozzle_diameter, printer === 'h2d' ? [nozzle, nozzle] : [nozzle]);
    assert.match(s.filament_settings_id[0], filament === 'bambu' ? /^Bambu PLA Basic @BBL (H2D|P1S|X1C)/ : /^Generic PLA( @|$)/);
    assert.deepEqual([s.sparse_infill_pattern, s.wall_generator, s.curr_bed_type], ['gyroid', 'arachne', 'Textured PEI Plate']);
    assert.equal(s.different_settings_to_system[0], 'sparse_infill_pattern;wall_generator'); // or Bambu Studio goes back to its own
    assert.ok(!Object.keys(files).some(f => /gcode/.test(f)), 'holds no sliced print');
  }
});
test('Bambu Studio file: the model is whole, on the bed and safely named', async () => {
  const files = unzip(await toBambu(model, { printer: 'h2d', nozzle: '0.4', filament: 'bambu', name: 'Tom & "<b>"\u0001é' })), mesh = files['3D/Objects/object_1.model'];
  const points = [...mesh.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"\/>/g)].map(m => m.slice(1).map(Number)), faces = [...mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(faces.length, model.positions.length / 9);
  assert.ok(whole(faces));
  assert.equal(Math.min(...points.map(p => p[2])), 0);
  const [x, y] = files['3D/3dmodel.model'].match(/<item .*transform="1 0 0 0 1 0 0 0 1 (\S+) (\S+) 0"/).slice(1).map(Number);
  assert.ok(Math.abs(x - 175) < 0.1 && Math.abs(y - 160) < 0.1);
  assert.match(files['3D/3dmodel.model'], /Title">Tom &#38; &#34;&#60;b&#62;&#34;&#32;é</);
  for (const [printer, over, middle] of [['h2d', 330, '175 160'], ['p1s', 260, '128 128']]) {
    const make = overall => toBambu({ ...model, overall }, { printer, nozzle: '0.4', filament: 'bambu', name: 'a' });
    await assert.rejects(make([over, 40, 20]), /too big/);
    const at = unzip(await make([over - 10, 40, 20]))['3D/3dmodel.model'].match(/<item .*0 1 (\S+ \S+) 0"/)[1];
    assert.equal(at.split(' ').map(v => Math.round(v)).join(' '), middle);
  }
});
test('Bambu Studio file: a list of text stamps goes on one plate, each whole and apart', async () => {
  const { url } = FONTS[0], b = readFileSync(new URL(url)), font = readFont(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const style of ['flat', 'balloon']) {
    const models = ['Sage', 'Mint', 'Thyme', 'Dill'].map(t => makeStamp(font, t, { letterSize: 20, style })), all = layOut(models, 150);
    assert.ok(all.overall[0] <= 150 && all.overall[1] > models[0].overall[1] * 1.9);
    const mesh = unzip(await toBambu(all, { printer: 'h2d', nozzle: '0.4', filament: 'bambu', name: 'herbs' }))['3D/Objects/object_1.model'];
    const faces = [...mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
    assert.ok(whole(faces)); assert.ok(faces.every(([a, b, c]) => a !== b && b !== c && a !== c), style);
    let at = 0; // the box around each one, in the order they were laid out
    const boxes = models.map(m => { const p = all.positions.subarray(at, at += m.positions.length), of = k => { let lo = Infinity, hi = -Infinity; for (let i = k; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); } return [lo, hi]; }; return [of(0), of(1)]; });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(c => assert.ok([0, 1].some(k => a[k][0] >= c[k][1] + 5.9 || c[k][0] >= a[k][1] + 5.9))));
    for (const k of [0, 1]) assert.ok(Math.abs(Math.max(...boxes.map(c => c[k][1])) - all.overall[k] / 2) < 0.01);
  }
});
test('Bambu Studio file: a rib is whole and lies on the bed', async () => {
  for (const { nodes } of Object.values(SHAPES)) for (const sides of ['none', 'one', 'both']) {
    const P = { ...DEFAULTS, sides }, { v } = ribMesh(outline(sample(nodes), P), P);
    const mesh = unzip(await toBambu({ positions: v, overall: [100, 170, P.thick] }, { printer: 'h2d', nozzle: '0.4', filament: 'bambu', name: 'rib' }))['3D/Objects/object_1.model'];
    const z = [...mesh.matchAll(/ z="(.+?)"/g)].map(m => +m[1]), faces = [...mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
    assert.ok(whole(faces)); assert.ok(faces.every(([a, b, c]) => a !== b && b !== c && a !== c));
    assert.equal(Math.min(...z), 0); assert.equal(Math.max(...z), P.thick);
  }
});
test('Bambu Studio file: a stamp+cutter in two pieces is two whole objects', async () => {
  const two = makeModel('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="#000"/><circle cx="5" cy="5" r="1"/></svg>', { type: 'cutterstamp', twoPieces: true });
  const files = unzip(await toBambu(two, { printer: 'h2d', nozzle: '0.4', filament: 'bambu', name: 'a' })); let count = 0;
  for (const n of [1, 2]) {
    const faces = [...files[`3D/Objects/object_${n}.model`].matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
    assert.ok(faces.length && whole(faces)); count += faces.length;
    assert.match(files['3D/_rels/3dmodel.model.rels'], new RegExp(`object_${n}.model`));
  }
  assert.equal(count, two.positions.length / 9);
  assert.equal(files['3D/3dmodel.model'].match(/<item /g).length, 2);
  assert.deepEqual([...files['Metadata/model_settings.config'].matchAll(/<object id="(\d)"><metadata key="name" value="(.+?)"/g)].map(m => m.slice(1)), [['2', 'a stamp'], ['4', 'a cutter']]);
});
