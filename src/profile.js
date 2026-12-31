// The side view of a cutting wall. The model and the website's pictures share it.
export const steps = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 1) / n);

/** How far a side that leans by `angle` degrees moves over a height, in mm. */
export const lean = (angle, height) => Math.tan(angle * Math.PI / 180) * height;

// Raised artwork from z0 up to the top: an optional taper, then an optional round over the
// top edge. `grow` is how far the outline lies outside the drawing at any height, and is
// negative where the round takes some off. Turned over for a `sunken` pattern, whose drawing
// is as drawn at the bottom and opens up toward the surface.
export function stampProfile(o, z0, relief, sunken = false) {
  const top = z0 + relief, r = Math.min(o.topRound, relief), round = r >= 0.05, zr = round ? top - r : top;
  const taken = z => (round && z > zr ? r - Math.sqrt(Math.max(0, r * r - (z - zr) ** 2)) : 0);
  const spread = z => lean(o.stampTaper, sunken ? z - z0 : top - z);
  const levels = [z0];
  if (zr > z0 + 1e-6) levels.push(...(o.stampTaper > 0 ? steps(z0, zr, Math.min(8, Math.max(2, Math.ceil(lean(o.stampTaper, relief) / 0.125)))) : [zr]));
  if (round) {
    const n = Math.min(16, Math.max(5, Math.ceil(Math.PI / 4 / Math.acos(1 - 0.005 / r))));
    for (let i = 1; i <= n; i++) levels.push(zr + r * Math.sin(i * Math.PI / 2 / n));
  }
  return { levels, top, straight: !round && !(o.stampTaper > 0), grow: z => (sunken ? spread(z) + taken(z) : spread(z) - taken(z)) };
}

// Wall from the base (z0) to the cutting edge (top): a curved fillet out of the
// border, an optional taper, then the thin edge. `width` gives its thickness at any
// height, and is straight between `levels`.
export function wallProfile(o, z0, top) {
  const H = top - z0, wide = Math.max(o.borderWidth, o.wall), edge = Math.min(o.edge, o.wall);
  const edgeH = edge < o.wall ? Math.min(o.edgeHeight, H * 0.6) : 0, zt = top - edgeH;
  const grow = Math.min(2 * lean(o.wallTaper, zt - z0), wide - o.wall);
  const r = Math.min(o.fillet, (zt - z0) * 0.8), side = Math.min(r, (wide - o.wall - grow) / 2), flare = r >= 0.2 && side >= 0.05;
  const width = z => {
    if (z > zt) return o.wall + (edge - o.wall) * (z - zt) / edgeH;
    const u = (z - z0) / r;
    return o.wall + grow * (zt - z) / (zt - z0) + (flare && u < 1 ? 2 * side * (1 - Math.sqrt(1 - (1 - u) ** 2)) : 0);
  };
  const levels = [z0];
  if (flare) {
    // Even turns around the arc, close enough to stay within 0.005 mm of the true curve.
    const n = Math.min(24, Math.max(6, Math.ceil(Math.PI / 4 / Math.acos(1 - 0.005 / Math.max(r, side)))));
    for (let i = 1; i < n; i++) {
      const z = z0 + r * (1 - Math.cos(i * Math.PI / 2 / n));
      if (width(levels.at(-1)) - width(z) > 0.03 && width(z) - width(z0 + r) > 0.03) levels.push(z);
    }
    levels.push(z0 + r);
  }
  if (zt > levels.at(-1)) levels.push(...steps(levels.at(-1), zt, grow > 0 ? Math.min(8, Math.ceil(grow / 0.25)) : 1));
  if (edgeH) levels.push(...steps(zt, top, 3));
  return { levels, width };
}
