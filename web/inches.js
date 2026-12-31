// Inches beside millimetres. Everything is kept in mm, and inches are only shown and typed.
export const INCH = 25.4;
const round = (n, places) => +n.toFixed(places);

/** A finished size in tenths of an inch. */
export const tenths = mm => round(mm / INCH, 1);
/** A setting in inches, with more decimals the smaller it is: 0.8 mm is 0.031 in. */
export const small = mm => round(mm / INCH, Math.abs(mm) < INCH / 10 ? 3 : 2);
/** What an inch box shows. A number that was typed in inches comes back as it was typed. */
export function boxed(mm, rounded) {
  if (!Number.isFinite(mm)) return '';
  const exact = round(mm / INCH, 3);
  return Math.abs(exact * INCH - mm) < 1e-5 ? exact : rounded(mm);
}
/** Typed inches to mm. */
export const toMm = inches => round(inches * INCH, 6);
