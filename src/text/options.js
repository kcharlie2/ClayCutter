// Every setting of a text stamp and its default lives here. Change a default by editing `value`.
// The defaults are those of the FreeCAD script this site replaces. Lengths are mm.
const S = 'stamp', L = 'letters';
export const TYPES = [S, L];
export const DEFAULT_TYPE = S;
// Pressing flips the text. On means the pressed clay reads correctly.
export const DEFAULT_MIRROR = { [S]: true, [L]: false };

// id: what it does, the types it applies to, default (per type where they differ), and the smallest value.
export const OPTIONS = {
  letterSize: { label: 'Letter height', types: [S, L], value: { [S]: 10, [L]: 80 }, min: 2 },
  lineSpacing: { label: 'Line spacing', types: [S, L], value: 1.2, min: 0.5, unit: '×' },
  extrudeHeight: { label: 'Letter depth', types: [S, L], value: { [S]: 6, [L]: 6.3 }, min: 0.4 },
  puff: { label: 'Puffiness', types: [S, L], value: 100, min: 10, unit: '%' },
  baseHeight: { label: 'Plate thickness', types: [S], value: 2, min: 0.4 },
  basePad: { label: 'Space around the text', types: [S], value: 2, min: 0.5 },
  lowerExtrude: { label: 'Height of the text on the back', types: [S], value: 1, min: 0 },
  lowerBorder: { label: 'Back border width', types: [S], value: 1, min: 0 },
};
export const ALIGN = ['left', 'center', 'right'];
// How the letters are shaped.
export const STYLES = ['flat', 'balloon'];
/** Whether a setting changes anything for this type and style. Balloon letters on their own are as tall as they puff up. */
export const applies = (id, type, style) => OPTIONS[id].types.includes(type) && !(id === 'puff' && style === 'flat') && !(id === 'extrudeHeight' && type === L && style === 'balloon');

export const defaultFor = (id, type) => { const v = OPTIONS[id].value; return typeof v === 'object' ? v[type] : v; };

/** Fills in defaults and rejects values that cannot be built. `nozzle` is the printer's, in mm. */
export function normalize(o = {}) {
  const type = o.type ?? DEFAULT_TYPE;
  if (!TYPES.includes(type)) throw Error(`Unknown type "${type}".`);
  const out = { type, mirror: o.mirror ?? DEFAULT_MIRROR[type], align: o.align ?? 'center', style: o.style ?? 'flat', fine: +(2 * (o.nozzle ?? 0.4)).toFixed(1) };
  if (!ALIGN.includes(out.align)) throw Error(`Unknown alignment "${out.align}".`);
  if (!STYLES.includes(out.style)) throw Error(`Unknown style "${out.style}".`);
  for (const [id, { label, min }] of Object.entries(OPTIONS)) {
    if (!applies(id, type, out.style)) continue;
    const v = o[id] ?? defaultFor(id, type);
    if (typeof v !== 'number' || !Number.isFinite(v)) throw Error(`Enter a number for "${label}".`);
    if (v < min) throw Error(`"${label}" must be ${min} or more.`);
    out[id] = v;
  }
  return out;
}
