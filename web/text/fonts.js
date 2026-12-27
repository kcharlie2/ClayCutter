// The fonts that come with the site, from the @fontsource packages. The addresses are
// written out in full because that is what lets the build find and copy the files.
// `italic` is there for fonts with a real one; for the others the page slants the letters.
export const FONTS = [
  { id: 'arimo', name: 'Arimo', url: new URL('../../node_modules/@fontsource/arimo/files/arimo-latin-700-normal.woff', import.meta.url).href,
    italic: new URL('../../node_modules/@fontsource/arimo/files/arimo-latin-700-italic.woff', import.meta.url).href },
  { id: 'nunito', name: 'Nunito', url: new URL('../../node_modules/@fontsource/nunito/files/nunito-latin-800-normal.woff', import.meta.url).href,
    italic: new URL('../../node_modules/@fontsource/nunito/files/nunito-latin-800-italic.woff', import.meta.url).href },
  { id: 'fredoka', name: 'Fredoka', url: new URL('../../node_modules/@fontsource/fredoka/files/fredoka-latin-600-normal.woff', import.meta.url).href },
  { id: 'bebas-neue', name: 'Bebas Neue', url: new URL('../../node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff', import.meta.url).href },
  { id: 'alfa-slab-one', name: 'Alfa Slab One', url: new URL('../../node_modules/@fontsource/alfa-slab-one/files/alfa-slab-one-latin-400-normal.woff', import.meta.url).href },
  { id: 'playfair-display', name: 'Playfair Display', url: new URL('../../node_modules/@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff', import.meta.url).href,
    italic: new URL('../../node_modules/@fontsource/playfair-display/files/playfair-display-latin-700-italic.woff', import.meta.url).href },
  { id: 'cinzel', name: 'Cinzel', url: new URL('../../node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff', import.meta.url).href },
  { id: 'courier-prime', name: 'Courier Prime', url: new URL('../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff', import.meta.url).href,
    italic: new URL('../../node_modules/@fontsource/courier-prime/files/courier-prime-latin-700-italic.woff', import.meta.url).href },
  { id: 'special-elite', name: 'Special Elite', url: new URL('../../node_modules/@fontsource/special-elite/files/special-elite-latin-400-normal.woff', import.meta.url).href },
  { id: 'rye', name: 'Rye', url: new URL('../../node_modules/@fontsource/rye/files/rye-latin-400-normal.woff', import.meta.url).href },
  { id: 'limelight', name: 'Limelight', url: new URL('../../node_modules/@fontsource/limelight/files/limelight-latin-400-normal.woff', import.meta.url).href },
  { id: 'lobster', name: 'Lobster', url: new URL('../../node_modules/@fontsource/lobster/files/lobster-latin-400-normal.woff', import.meta.url).href },
  { id: 'pacifico', name: 'Pacifico', url: new URL('../../node_modules/@fontsource/pacifico/files/pacifico-latin-400-normal.woff', import.meta.url).href },
  { id: 'caveat', name: 'Caveat', url: new URL('../../node_modules/@fontsource/caveat/files/caveat-latin-700-normal.woff', import.meta.url).href },
  { id: 'patrick-hand', name: 'Patrick Hand', url: new URL('../../node_modules/@fontsource/patrick-hand/files/patrick-hand-latin-400-normal.woff', import.meta.url).href },
];
