// A small zip reader, for fonts that are downloaded as zip files.
const MOST = 64 * 1024 * 1024; // bytes in one file, once unpacked

async function inflate(bytes, size) {
  let stream;
  try { stream = new DecompressionStream('deflate-raw'); } catch { throw Error('This browser cannot open zip files. Unzip it first, or use a newer browser.'); }
  const out = new Uint8Array(size), reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  let at = 0;
  for (let part; !(part = await reader.read()).done; at += part.value.length) {
    if (at + part.value.length > size) { reader.cancel().catch(() => {}); throw Error('This zip file is damaged.'); }
    out.set(part.value, at);
  }
  if (at !== size) throw Error('This zip file is damaged.');
  return out;
}

/** @param bytes a Uint8Array @returns {{ path: string, read: () => Promise<Uint8Array> }[]} its files, each unpacked when read */
export function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), damaged = () => Error('This file could not be opened as a zip file.');
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw damaged();
  const out = [];
  try {
    let at = view.getUint32(end + 16, true);
    for (let n = view.getUint16(end + 10, true); n > 0; n--) {
      if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
      const u16 = i => view.getUint16(at + i, true), u32 = i => view.getUint32(at + i, true);
      const flags = u16(8), method = u16(10), packed = u32(20), size = u32(24), name = u16(28), start = u32(42);
      const path = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name));
      at += 46 + name + u16(30) + u16(32);
      if (path.endsWith('/')) continue; // a folder
      out.push({
        path,
        async read() {
          if (flags & 1) throw Error('This zip file has a password. Unzip it first.');
          if (size > MOST) throw Error('This file is too big.');
          if (method !== 0 && method !== 8) throw Error('This zip file is packed in a way this page cannot read. Unzip it first.');
          if (start + 30 > bytes.length || view.getUint32(start, true) !== 0x04034b50) throw damaged();
          const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true), data = bytes.subarray(from, from + packed);
          return method ? inflate(data, size) : data.slice();
        },
      });
    }
  } catch (e) { throw e instanceof RangeError ? damaged() : e; }
  return out;
}
