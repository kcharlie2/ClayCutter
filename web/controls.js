// How the settings in src/options.js are laid out on the page. Labels, defaults and
// smallest values come from there. A number box accepts more than its slider reaches.

/** Each group is a heading and its settings: id, then [slider end, slider step] or names for the choices. */
export const GROUPS = [
  ['Pieces', { twoPieces: null }],
  ['Cutter', {
    bladeHeight: [40, 0.5], wall: [5, 0.1], edge: [5, 0.1], edgeHeight: [15, 0.5], wallTaper: [15, 0.5],
    fillMode: { auto: 'Detect', trace: 'Cut around the edge', drawn: 'Use as the wall' }, outlineOnly: null,
  }],
  ['Border at the base', { borderWidth: [15, 0.5], borderHeight: [15, 0.2], fillet: [12, 0.5] }],
  ['Handles', {
    handles: { none: 'None', bar: 'One bar', cross: 'Cross', grid: 'Grid' },
    barWidth: [20, 0.5], barSpacing: [80, 1],
  }],
  ['Stamp', {
    relief: [15, 0.2], stampTaper: [60, 1], topRound: [4, 0.1],
    outerBorder: { cut: 'Is the cutter', stamp: 'Is stamped, cutter just outside' }, gap: [20, 0.1],
  }],
  ['Roller', {
    rollerPattern: { raised: 'Sticks out', sunken: 'Sinks in' }, rollerAround: { width: 'The width of the drawing', height: 'The height of the drawing' },
    rollerRepeat: [16, 1], rollerRows: [16, 1], rollerShift: [100, 5], rollerGap: [80, 0.5], rollerRowGap: [80, 0.5], rollerEnds: [40, 0.5], rollerHole: [90, 1],
  }],
  ['Tray', {
    trayShape: { outline: 'Outermost line of the drawing', round: 'Round, around the drawing', rect: 'Rectangle, around the drawing' }, trayMargin: [50, 0.5], trayRim: [50, 0.5], trayGap: [2, 0.05],
  }],
  ['Plate', { plateHeight: [15, 0.2], plate: { follow: 'Follows the outline', rect: 'Rectangle (bounding box)', round: 'Round' }, plateMargin: [20, 0.5] }],
  ['Design', { trayDesign: { none: 'None, a plain tray', raised: 'Raised in the clay', sunken: 'Sunken into the clay' }, trayDepth: [10, 0.1] }],
  ['Scallops', { scallops: null, scallopCount: [60, 1], scallopPuff: [100, 5] }],
  ['Parts', { trayParts: { beside: 'Both, side by side', nested: 'Both, part 1 inside part 2', one: 'Part 1 only', two: 'Part 2 only' } }],
  ['Printing', { printer: { h2d: 'Bambu Lab H2D', p1s: 'Bambu Lab P1S' }, nozzle: { 0.2: '0.2 mm', 0.4: '0.4 mm (most common)', 0.6: '0.6 mm', 0.8: '0.8 mm' }, filament: { bambu: 'Bambu PLA Basic', generic: 'Generic PLA' } }],
];

/** Settings about the printer: the same for every type, and they leave the model as it is. */
export const PRINTER = ['printer', 'nozzle', 'filament'];

// A stamp+cutter in one piece has one plate that they share, without a border or bars of its own.
const own = (s, type) => type !== 'cutterstamp' || s.twoPieces;
/** Settings that do nothing until another one is set. Each gets the settings and the type. */
export const NEEDS = {
  borderHeight: own, handles: own, plate: own, plateMargin: own,
  edgeHeight: s => +s.edge < +s.wall,
  barWidth: (s, type) => own(s, type) && s.handles !== 'none',
  barSpacing: (s, type) => own(s, type) && s.handles === 'grid',
  trayMargin: s => s.trayShape !== 'outline',
  trayDepth: s => s.trayDesign !== 'none',
  rollerShift: s => s.rollerRepeat > 1,
  scallopCount: s => s.scallops,
  scallopSpacing: s => s.scallops,
  scallopPuff: s => s.scallops,
};
