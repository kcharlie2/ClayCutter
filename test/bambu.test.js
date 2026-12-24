import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync, crc32 } from 'node:zlib';
import { makeModel, toBambu, OPTIONS } from '../src/index.js';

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
const model = makeModel('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="none" stroke="#000"/></svg>', { x: 30 });

test('Bambu Studio file: H2D, PLA, gyroid and Arachne, for every nozzle and filament', async () => {
  for (const nozzle of OPTIONS.nozzle.choices) for (const filament of OPTIONS.filament.choices) {
    const files = unzip(await toBambu(model, { nozzle, filament, name: 'a' })), s = JSON.parse(files['Metadata/project_settings.config']);
    assert.equal(s.printer_settings_id, `Bambu Lab H2D ${nozzle} nozzle`);
    assert.deepEqual(s.nozzle_diameter, [nozzle, nozzle]);
    assert.match(s.filament_settings_id[0], filament === 'bambu' ? /^Bambu PLA Basic @BBL H2D/ : /^Generic PLA @BBL H2D/);
    assert.deepEqual([s.sparse_infill_pattern, s.wall_generator, s.curr_bed_type], ['gyroid', 'arachne', 'Textured PEI Plate']);
    assert.equal(s.different_settings_to_system[0], 'sparse_infill_pattern;wall_generator'); // or Bambu Studio goes back to its own
    assert.ok(!Object.keys(files).some(f => /gcode/.test(f)), 'holds no sliced print');
  }
});
test('Bambu Studio file: the model is whole, on the bed and safely named', async () => {
  const files = unzip(await toBambu(model, { nozzle: '0.4', filament: 'bambu', name: 'Tom & "<b>"\u0001é' })), mesh = files['3D/Objects/object_1.model'];
  const points = [...mesh.matchAll(/<vertex x="(.+?)" y="(.+?)" z="(.+?)"\/>/g)].map(m => m.slice(1).map(Number)), faces = [...mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(faces.length, model.positions.length / 9);
  const edges = new Map();
  for (const f of faces) f.forEach((a, i) => { const b = f[(i + 1) % 3], k = a < b ? `${a},${b}` : `${b},${a}`; edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1)); });
  assert.ok([...edges.values()].every(n => n === 0));
  assert.equal(Math.min(...points.map(p => p[2])), 0);
  const [x, y] = files['3D/3dmodel.model'].match(/<item .*transform="1 0 0 0 1 0 0 0 1 (\S+) (\S+) 0"/).slice(1).map(Number);
  assert.ok(Math.abs(x - 175) < 0.1 && Math.abs(y - 160) < 0.1);
  assert.match(files['3D/3dmodel.model'], /Title">Tom &#38; &#34;&#60;b&#62;&#34;&#32;é</);
  await assert.rejects(toBambu({ ...model, overall: [330, 40, 20] }, { nozzle: '0.4', filament: 'bambu', name: 'a' }), /too big/);
});
