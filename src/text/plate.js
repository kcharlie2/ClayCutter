// Lays several stamps out beside each other, so that a whole list prints in one go.
const GAP = 6; // mm between stamps

/**
 * Fills rows from left to right, centred, starting at the far end. A width of 0 puts each on a row of its own.
 * @param models { positions, overall } of each stamp, centred on 0, 0
 * @param width the widest a row may be, in mm
 * @returns {{positions: Float32Array, overall: number[]}} all of them as one model, also centred on 0, 0
 */
export function layOut(models, width) {
  const rows = [];
  for (const m of models) {
    const [w, h] = m.overall, row = rows.at(-1);
    if (row && row.w + GAP + w <= width) { row.items.push({ m, x: row.w + GAP }); row.w += GAP + w; row.h = Math.max(row.h, h); }
    else rows.push({ items: [{ m, x: 0 }], w, h });
  }
  const wide = Math.max(...rows.map(r => r.w)), deep = rows.reduce((n, r) => n + r.h + GAP, -GAP);
  const positions = new Float32Array(models.reduce((n, m) => n + m.positions.length, 0));
  let at = 0, y = deep / 2;
  for (const { items, w, h } of rows) {
    for (const { m: { positions: p, overall }, x } of items) {
      const dx = x + overall[0] / 2 - w / 2, dy = y - h / 2;
      for (let i = 0; i < p.length; i += 3) { positions[at++] = p[i] + dx; positions[at++] = p[i + 1] + dy; positions[at++] = p[i + 2]; }
    }
    y -= h + GAP;
  }
  return { positions, overall: [wide, deep, Math.max(...models.map(m => m.overall[2]))] };
}
