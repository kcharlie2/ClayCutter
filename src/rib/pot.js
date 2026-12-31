// The pot a rib leaves behind when the wheel turns.
import { extent } from './line.js';

const hyp = Math.hypot;
/** The pot this rib leaves behind: a closed half cross-section from the centre out, up, and back inside. */
export function pot(line, P) {
  const H = extent(line).y1, N = 260, a = line[0][0], g = P.angle * Math.PI / 180, R = new Array(N + 1).fill(Infinity);
  // Held at an angle, the rib swings around the foot, so every other point lands nearer the centre.
  const seen = line.map(([x, y]) => [hyp(a + (x - a) * Math.cos(g), (x - a) * Math.sin(g)), y]);
  for (let i = 1; i < seen.length; i++) {
    let [p, q] = [seen[i - 1], seen[i]]; if (p[1] > q[1]) [p, q] = [q, p];
    for (let j = Math.ceil(p[1] / H * N - 1e-9); j <= Math.floor(q[1] / H * N + 1e-9); j++) {
      const y = j * H / N, t = q[1] - p[1] > 1e-9 ? (y - p[1]) / (q[1] - p[1]) : 0;
      R[j] = Math.min(R[j], t || q[1] - p[1] > 1e-9 ? p[0] + (q[0] - p[0]) * t : Math.min(p[0], q[0]));
    }
  }
  for (let j = 1; j <= N; j++) if (R[j] === Infinity) R[j] = R[j - 1];
  const y = j => j * H / N, w = P.wall, inner = [], span = Math.ceil(w / H * N);
  let ml = 0;
  for (let j = N; j >= 0 && y(j) >= w; j--) {
    let r = Infinity;
    for (let k = Math.max(0, j - span); k <= Math.min(N, j + span); k++) { const d = w * w - (y(j) - y(k)) ** 2; if (d >= 0) r = Math.min(r, R[k] - Math.sqrt(d)); }
    if (r <= 0.5) break;
    inner.push([r, y(j)]); ml += Math.PI * r * r * H / N / 1000;
  }
  const outer = R.map((r, j) => [r, y(j)]);
  if (inner.length < 3) return { pts: [[0, 0], ...outer, [0, H]], ml: 0, H, wide: Math.max(...R) };
  const e = outer[N], i0 = inner[0], c = (e[0] + i0[0]) / 2, rr = (e[0] - i0[0]) / 2, rim = [];
  for (let i = 1; i < 10; i++) rim.push([c + rr * Math.cos(Math.PI * i / 10), H + Math.min(rr, 3) * Math.sin(Math.PI * i / 10)]);
  return { pts: [[0, 0], ...outer, ...rim, ...inner, [0, inner[inner.length - 1][1]]], ml, H, wide: Math.max(...R) };
}

