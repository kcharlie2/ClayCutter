/** Binary STL from a flat list of triangle corners (9 numbers per triangle). */
export function toStl(pos) {
  const n = pos.length / 9, out = new DataView(new ArrayBuffer(84 + 50 * n));
  out.setUint32(80, n, true);
  for (let i = 0, at = 84; i < n; i++, at += 50) {
    const p = pos.subarray(9 * i, 9 * i + 9);
    const u = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], w = [p[6] - p[0], p[7] - p[1], p[8] - p[2]];
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], len = Math.hypot(...m) || 1;
    m.forEach((x, j) => out.setFloat32(at + 4 * j, x / len, true));
    p.forEach((x, j) => out.setFloat32(at + 12 + 4 * j, x, true));
  }
  return new Uint8Array(out.buffer);
}
