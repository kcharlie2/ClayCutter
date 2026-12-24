// How the settings in src/options.js are laid out on the page. Labels, defaults and
// smallest values come from there. A number box accepts more than its slider reaches.

/** Each group is a heading and its settings: id, then [slider end, slider step] or names for the choices. */
export const GROUPS = [
  ['Cutter', {
    bladeHeight: [40, 0.5], wall: [5, 0.1], edge: [5, 0.1], edgeHeight: [15, 0.5], wallTaper: [5, 0.1],
    fillMode: { auto: 'Detect', trace: 'Cut around the edge', drawn: 'Use as the wall' }, outlineOnly: null,
  }],
  ['Border at the base', { borderWidth: [15, 0.5], borderHeight: [15, 0.2], fillet: [12, 0.5] }],
  ['Handles', {
    handles: { none: 'None', bar: 'One bar', cross: 'Cross', grid: 'Grid' },
    barWidth: [20, 0.5], barSpacing: [80, 1],
  }],
  ['Stamp', {
    relief: [15, 0.2], stampTaper: [5, 0.1], plateHeight: [15, 0.2],
    plate: { follow: 'Follows the outline', rect: 'Rectangle (bounding box)', round: 'Round' }, plateMargin: [20, 0.5], outerBorder: { cut: 'Is the cutter', stamp: 'Is stamped, cutter just outside' }, gap: [20, 0.1],
  }],
  ['Printing', { printer: { h2d: 'Bambu Lab H2D', p1s: 'Bambu Lab P1S' }, nozzle: { 0.2: '0.2 mm', 0.4: '0.4 mm (most common)', 0.6: '0.6 mm', 0.8: '0.8 mm' }, filament: { bambu: 'Bambu PLA Basic', generic: 'Generic PLA' } }],
];

/** Settings about the printer: the same for every type, and they leave the model as it is. */
export const PRINTER = ['printer', 'nozzle', 'filament'];

/** Settings that do nothing until another one is set. */
export const NEEDS = {
  edgeHeight: s => +s.edge < +s.wall,
  barWidth: s => s.handles !== 'none',
  barSpacing: s => s.handles === 'grid',
};
