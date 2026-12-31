// A small zip writer, for the 3MF file and for several STLs at once.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export const crc32 = bytes => { let c = -1; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };

async function deflate(bytes) {
  let stream;
  try { stream = new CompressionStream('deflate-raw'); } catch { return null; } // an older browser
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}

/** @param files { path: text or bytes } @returns {Promise<Uint8Array>} */
export async function zip(files) {
  const write = new TextEncoder(), body = [], index = [];
  let at = 0;
  const push = (list, fields, ...rest) => { // fields: [size in bytes, value]
    const out = new DataView(new ArrayBuffer(fields.reduce((s, [n]) => s + n, 0)));
    let i = 0;
    for (const [n, v] of fields) { n === 4 ? out.setUint32(i, v, true) : out.setUint16(i, v, true); i += n; }
    const parts = [new Uint8Array(out.buffer), ...rest];
    list.push(...parts);
    return parts.reduce((s, p) => s + p.length, 0);
  };
  for (const [path, content] of Object.entries(files)) {
    const name = write.encode(path), raw = typeof content === 'string' ? write.encode(content) : content, small = await deflate(raw), data = small ?? raw;
    // Version 2.0, UTF-8 names, method, 1 January 2026, checksum, sizes, name length, no extras.
    const about = [[2, 20], [2, 0x800], [2, small ? 8 : 0], [2, 0], [2, (2026 - 1980) << 9 | 1 << 5 | 1], [4, crc32(raw)], [4, data.length], [4, raw.length], [2, name.length], [2, 0]];
    push(index, [[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]], name);
    at += push(body, [[4, 0x04034b50], ...about], name, data);
  }
  const count = Object.keys(files).length, size = index.reduce((s, p) => s + p.length, 0);
  push(index, [[4, 0x06054b50], [2, 0], [2, 0], [2, count], [2, count], [4, size], [4, at], [2, 0]]);
  const all = [...body, ...index], out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of all) { out.set(p, i); i += p.length; }
  return out;
}
