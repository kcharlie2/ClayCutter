# Clay cutters

Turns an SVG drawing into a 3D-printable clay cutter, stamp, or cutter stamp (STL, in mm).

- **cutter**: every line becomes a thin cutting wall, with a thicker border at the bottom and bars across for stiffness.
- **stamp**: the whole drawing is raised on a plate.
- **cutterstamp**: a stamp whose outermost boundary is a taller cutter.

## Use

Needs Node 20 or later.

```sh
npm install
node bin/clay-cutter.js examples/06-flower.svg --x 70 -o flower.stl
node bin/clay-cutter.js examples/*.svg --type cutterstamp --y 50 -o out/
node bin/clay-cutter.js --help      # every setting and its default
```

| To do this | Use |
| --- | --- |
| Set the size | `--x 70` or `--y 50` keeps proportions; both together stretch; `--scale 1.5` multiplies the SVG's own size |
| Turn mirroring off | `--no-mirror` |
| Change the depth | `--blade-height`, `--relief` (stamp), `--plate-height` |
| Change the line thickness | `--wall 1.2`, and `--edge 0.5` for the cutting edge |
| Change the thick border | `--border-width`, `--border-height` |
| Blend the wall into the border | `--fillet 3` |
| Make lines thicker toward the base | `--wall-taper 1.5` (cutter), `--stamp-taper 1` (stamp) |
| Choose stiffening bars | `--handles none\|bar\|cross\|grid`, `--bar-width`, `--bar-height` |

Defaults are all in `src/options.js`.

From code:

```js
import { makeModel, toStl } from './src/index.js';
const model = makeModel(svgText, { type: 'cutter', x: 70, fillet: 3 });
const bytes = toStl(model.positions);   // model.notes holds any warnings
```

## How drawings are read

- **Stroked lines** are cut along their centre, so `--wall` sets the thickness whatever the stroke width.
- **Thin closed shapes** (lines that were expanded to outlines) are used as the wall, so their drawn thickness stays. The tool says so when it happens.
- **Other closed shapes** are cut around their edge. `--fill-mode trace` or `drawn` overrides the detection.
- **White** shapes knock out what is under them. Text must be converted to paths. Clipping, masks and embedded pictures are ignored.
- The size given is the cut line for a cutter and the inked drawing for the other two. The border makes the print slightly larger.

The model is mirrored by default because pressing flips it, so the clay matches the drawing.

## Code

| File | Job |
| --- | --- |
| `src/read-svg.js` | SVG text to flattened outlines, with styles and transforms applied. No browser needed. |
| `src/geometry.js` | Outlines to a layered solid: walls, border, fillet, taper, bars, plate, then a closed mesh |
| `src/options.js` | Settings, defaults and limits |
| `src/stl.js` | Mesh to binary STL |
| `bin/clay-cutter.js` | Command line tool |

`src/` uses no Node-only features, so a web page can import it. Curved fillets and tapers are built from thin steps. `npm test` reads each STL back and checks that it is closed and has the asked-for dimensions.
