// Splits a drawing into the separate lines and shapes a person sees, so that some
// can be left out. One SVG path often holds several of them.

/** A drawing with only white in it has nothing to knock out of, so its white counts as ink. */
export function asInk(items) {
  if (items.some(i => i.fill === 'ink' || i.stroke === 'ink')) return items;
  return items.map(i => ({ ...i, fill: i.fill && 'ink', stroke: i.stroke && 'ink' }));
}

const boxOf = pts => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const areaOf = pts => Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y; }, 0));
/** Whether a point is inside outlines, where an outline inside another is a hole. */
export function inside(outlines, x, y) {
  let odd = false;
  for (const pts of outlines) for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/**
 * @returns {{item: number, subs: number[], idle: boolean}[]} which outlines of which item make up
 *   each piece. An idle one is white with nothing under it, such as a page background.
 */
export function splitPieces(items) {
  let ink = false;
  return items.flatMap((item, n) => {
    const idle = !ink && item.fill !== 'ink' && item.stroke !== 'ink';
    if (!idle) ink = true;
    const whole = subs => ({ item: n, subs, idle });
    if (!item.fill) return item.subs.map((_, i) => whole([i])); // each line on its own
    // Filled shapes keep their holes. A shape standing in a hole is a new piece.
    const outlines = item.subs.map(({ pts }) => ({ pts, box: boxOf(pts), area: areaOf(pts) }));
    const around = outlines.map((a, i) => outlines.flatMap((b, j) => {
      const [x, y] = a.pts[0], [x0, y0, x1, y1] = b.box;
      return j !== i && b.area > a.area && x >= x0 && x <= x1 && y >= y0 && y <= y1 && inside([b.pts], x, y) ? [j] : [];
    }));
    const found = new Map(outlines.flatMap((_, i) => (around[i].length % 2 ? [] : [[i, [i]]])));
    around.forEach((list, i) => {
      if (list.length % 2 === 0) return;
      const owner = list.filter(j => found.has(j)).sort((a, b) => outlines[a].area - outlines[b].area)[0];
      if (owner === undefined) found.set(i, [i]); else found.get(owner).push(i);
    });
    return [...found.values()].map(whole);
  });
}

/**
 * What a piece is: a 'line' drawn with a stroke, or a filled 'shape' whose outline is
 * its edge. White pieces are 'paper'. The stroke wins where there is both.
 */
export const kindOf = item => (item.stroke === 'ink' ? 'line' : item.fill === 'ink' ? 'shape' : 'paper');

/** The drawing with only the chosen pieces, or null when no ink is left. */
export function pickPieces(items, pieces, on) {
  const keep = items.map(() => new Set());
  pieces.forEach((p, i) => { if (on[i]) p.subs.forEach(s => keep[p.item].add(s)); });
  const left = items.map((item, i) => ({ ...item, subs: item.subs.filter((_, s) => keep[i].has(s)) })).filter(i => i.subs.length);
  return left.some(i => i.fill === 'ink' || i.stroke === 'ink') ? left : null;
}
