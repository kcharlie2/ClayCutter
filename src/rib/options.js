// Every setting: its label, unit, default and limits. `max` is where the slider ends; a box accepts more.
export const OPTIONS = {
  thick: { label: 'Thickness', min: 2, max: 12, step: 0.5, value: 5 },
  sides: { label: 'Taper the working edge', value: 'one', choices: { none: 'No taper', one: 'One side', both: 'Both sides' } },
  edge: { label: 'Thickness at the edge', min: 0.4, max: 6, step: 0.1, value: 1.5 },
  taper: { label: 'Width of the taper', min: 1, max: 25, step: 0.5, value: 8 },
  body: { label: 'Body width', min: 15, max: 100, step: 1, value: 45 },
  above: { label: 'Extra above the rim', min: 0, max: 40, step: 1, value: 8 },
  corner: { label: 'Corner rounding', min: 0, max: 40, step: 1, value: 12 },
  soft: { label: 'Softened grip edges', min: 0, max: 3, step: 0.1, value: 1 },
  hole: { label: 'Grip hole', min: 0, max: 40, step: 1, value: 22 },
  wall: { label: 'Wall of the pot', min: 2, max: 15, step: 0.5, value: 6 },
  angle: { label: 'Angle you hold it at', min: 0, max: 60, step: 5, value: 0, unit: '°' },
  shrink: { label: 'Clay shrinkage', min: 0, max: 20, step: 0.5, value: 12, unit: '%' },
};
export const DEFAULTS = Object.fromEntries(Object.entries(OPTIONS).map(([id, o]) => [id, o.value]));

/** Settings safe to build with: numbers within their hard limits, and an edge no thicker than the rib. */
export function clean(p) {
  const out = {};
  for (const [id, o] of Object.entries(OPTIONS)) {
    if (o.choices) { out[id] = p[id] in o.choices ? p[id] : o.value; continue; }
    const v = Number.isFinite(p[id]) ? p[id] : o.value;
    out[id] = Math.min(Math.max(v, o.min), o.unit ? o.max : o.max * 3);
  }
  out.edge = Math.min(out.edge, out.thick);
  return out;
}
