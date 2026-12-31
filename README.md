# Clay cutters

Turns an SVG drawing, or on the website an image, into a 3D-printable clay cutter, stamp, stamp+cutter, textured roller, or pair of plates for shaping a tray (STL, in mm).

- **cutter**: every line becomes a thin cutting wall, with a thicker border at the bottom and bars across for stiffness.
- **stamp**: the whole drawing is raised on a plate.
- **cutterstamp**: a stamp whose outermost boundary is a taller cutter. That boundary can be stamped instead, with the cutter just outside it. It can also be made as two pieces, a stamp and a cutter.
- **tray**: two flat plates for a tray with an angled edge. Part 1 is the flat bottom, and part 2 fits around it with a small gap and reaches out by an offset. Cut the clay around both, put it on foam, lift part 2 off and push part 1 down: the foam turns the edge up. Part 1 can carry a design that comes out raised or sunken.
- **roller**: a stamp wrapped around a cylinder, to roll a texture onto clay. The pattern sticks out or sinks in. One side of the drawing, plus any blank space, is the distance around the roller, measured at its plain surface. A drawing whose two edges match up goes around without a seam.

The outer edge of any of them but the roller can be scalloped.

- **rib**, on the website only: the flat tool that shapes the outside of a pot on the wheel. One edge is cut to a line that you draw on the page or upload, the bottom rests on the wheel, and the clay takes the shape as it spins.
- **text stamp**, on the website only: typed text that stands up from a plate, backwards, so it presses the right way round. The same text stands out on the back inside a border, readable, so you can see where you are stamping. It can also be just the letters, for signs and shelf lettering.

## Website

A page to upload an SVG or an image (PNG, JPG and so on, traced into filled shapes), click lines to leave them out, pick your nozzle size to hear when something is too thin to print, tell drawn lines from filled shapes by color, set everything with sliders or by typing mm or inches, see the drawing at its finished size, make the 3D model and download it as an STL or as a file for Bambu Studio. Drawings stay in the browser; nothing is sent anywhere.

**Rib tool**, under Make a, has a drawing board of its own. Draw the working edge with straight and curved pieces, point by point or freehand, or upload it as an SVG or a picture of a line or a pot. The rib and the pot it makes show in 3D as you go. It downloads as an STL, as a file for Bambu Studio, or as an outline in SVG at real size for cutting it from wood or sheet.

- Sizes are for wet clay. The page works out the size after firing from the shrinkage you set, and does not change the rib.
- A taper on one side prints flat on the bed. One on both sides needs supports.
- A rib held at an angle to the clay makes curves shallower than drawn. Set the angle to see the pot you would get.
- An SVG with a width in mm, cm or inches keeps its size. Anything else takes the height of the pot that is open.

**Text stamp**, under Make a, has a text box instead of a drawing. The model updates as you type.

- Any letters can be **bold**, *italic* or underlined. The page uses the font's own bold and italic where it has them, and otherwise thickens or slants the letters.
- 15 fonts come with the site, from the open source [Fontsource](https://fontsource.org) packages. Add your own by picking or dropping any number of TTF, OTF and WOFF files, zip files of them such as those from dafont.com, or a folder. They are kept in the browser until you remove them, and Chrome and Edge on a computer can list the installed ones.
- **Balloon** letters are rounded like a foil balloon cut in half, with every stroke rising to the same height. On a stamp the rounded tops sit on straight sides, up to the letter depth.
- **One stamp per line** makes a whole list at once. The STLs come in a zip, and the file for Bambu Studio has them all on one plate.
- The letter height is the span of all the capitals: 10 mm for a stamp and 80 mm for letters only, to start with. The settings are in `src/text/options.js`.

```sh
npm install
npm run dev      # open the address it prints
npm run build    # writes the finished site to dist/
```

`.github/workflows/website.yml` tests and builds every pull request, and publishes `main` to GitHub Pages. This needs **Settings > Pages > Source: GitHub Actions**, once. A private repository also needs a paid GitHub plan.

## Command line

Needs Node 20 or later.

```sh
npm install
node bin/clay-cutter.js examples/06-flower.svg --x 70 -o flower.stl
node bin/clay-cutter.js examples/*.svg --type cutterstamp --y 50 -o out/
node bin/clay-cutter.js --help      # every setting and its default
```

| To do this | Use |
| --- | --- |
| Set the size | `--x 70` or `--y 50` keeps proportions; both together stretch; `--size 60` sets the longest side; `--scale 1.5` multiplies the SVG's own size |
| Flip left to right, or not | `--mirror`, `--no-mirror` |
| Change the depth | `--blade-height` (from the top of the border or plate), `--relief` (stamp), `--plate-height` |
| Change the line thickness | `--wall 1.2`, and `--edge 0.5` for the cutting edge |
| Change the thick border | `--border-width`, `--border-height` |
| Blend the wall into the border | `--fillet 3` |
| Make lines thicker toward the base | `--wall-taper 3` (cutter), `--stamp-taper 10` (stamp, roller): how far the sides lean, in degrees |
| Round the top edge of raised lines | `--top-round 0.5` (stamp, stamp+cutter, roller) |
| Make a textured roller | `--type roller --roller-pattern raised\|sunken`, `--relief 2` for how far. Keep `--stamp-taper` at 45 or so to print it without supports. `--roller-around height` wraps the drawing the other way |
| Tile the pattern on a roller | `--roller-repeat 6 --roller-rows 4` for columns around it and rows along it. `--roller-shift 50` moves every other column by half a row; an odd number of columns then becomes the next even one, so the pattern meets up |
| Set how thick and long a roller is | `--x 100` for the size of one pattern. `--roller-gap 10` adds space between columns, `--roller-row-gap 10` between rows, `--roller-ends 5` a margin at the top and bottom, and `--roller-hole 25` is the hole for a rod, in percent of the roller's diameter |
| Say which nozzle you print with | `--nozzle 0.2`. A note tells you when something is thinner than it |
| Get a file for Bambu Studio | `-o flower.3mf --printer h2d\|p1s --nozzle 0.4 --filament bambu\|generic` |
| Make a stamp and a cutter instead of one piece | `--type cutterstamp --two-pieces`. They lie side by side, and are two objects in a file for Bambu Studio. The cutter then has the border and bars of a cutter, and the stamp the plate of a stamp |
| Stamp the outer border as well | `--outer-border stamp` puts the cutter of a stamp+cutter just outside it, at `--gap 1` |
| Shape a tray | `--type tray --tray-rim 15` sets the offset for the angled edge, and `--tray-gap 0.3` the gap between the parts. `--tray-shape round\|rect --tray-margin 10` goes around the drawing instead of using its outermost line |
| Put a design in a tray | `--tray-design raised\|sunken`, `--tray-depth 2` |
| Scallop the outer edge | `--scallops --scallop-count 16 --scallop-puff 60`. This is the outermost line of a cutter, the plate of a stamp, the outer cutter of a stamp+cutter, or part 2 of a tray |
| Choose which parts of a tray to make | `--tray-parts beside\|nested\|one\|two` |
| Choose stiffening bars | `--handles none\|bar\|cross\|grid`, `--bar-width`. They are as tall as the border |

### Defaults

| | Cutter | Stamp | Stamp+cutter |
| --- | --- | --- | --- |
| Longest side | 60 mm | 40 mm | 60 mm |
| Mirrored | no | yes | yes |
| Cutter height | 15 mm above the border | | 8 mm above the plate |
| Line thickness and cutting edge | 0.8 mm | | 0.8 mm |
| Border | 4 mm wide, 3 mm tall | | 4 mm wide, and 3 mm tall in two pieces |
| Fillet | 3 mm | | 3 mm |
| Stamp height, plate | | 4 mm, 3 mm | 4 mm, 3 mm |
| Taper | off | off | off |
| Printer, nozzle, filament | H2D, 0.4 mm, Bambu PLA Basic | same | same |

A tray is 100 mm on its longest side and mirrored, with plates 5 mm thick, a 15 mm offset, a 0.3 mm gap, and no design. Scallops are off for every type.

A roller is 100 mm on its longest side and mirrored, with a pattern 2 mm high that sticks out, sides that slope at 45° so it prints standing up without supports, one pattern with its width going around, a 3 mm margin at the top and bottom, and a hole of 25% of its diameter, about 8 mm.

They are all in `src/options.js`.

From code:

```js
import { makeModel, toStl } from './src/index.js';
const model = makeModel(svgText, { type: 'cutter', x: 70, fillet: 3 });
const bytes = toStl(model.positions);   // model.notes holds any warnings
```

## Printing on a Bambu Lab H2D or P1S

The .3mf file opens in Bambu Studio with the printer, the nozzle, PLA, gyroid infill, Arachne walls and the Textured PEI plate set. Everything else is Bambu Lab's standard profile. It is a project, not a print: the H2D only prints sliced files from a USB drive, and the P1S from a FAT32 microSD card. In Bambu Studio, press **Slice plate**, then **File > Export > Export plate sliced file**, and save it to the drive or card. A sliced file only suits the printer and nozzle it was made for.

`src/bambu-h2d.js` and `src/bambu-p1s.js` hold those settings as Bambu Studio 02.05.00 writes them. To add a printer, add its settings file and a line in `PRINTERS` in `src/bambu.js`. They come from [Bambu Studio](https://github.com/bambulab/BambuStudio), which is under the AGPL-3.0.

## How drawings are read

- **Stroked lines** are cut along their centre, so `--wall` sets the thickness whatever the stroke width.
- **Thin closed shapes** (lines that were expanded to outlines) are used as the wall, so their drawn thickness stays. The tool says so when it happens.
- **Other closed shapes** are cut around their edge. `--fill-mode trace` or `drawn` overrides the detection.
- **White** shapes knock out what is under them. Text must be converted to paths. Clipping, masks and embedded pictures are ignored.
- **The outermost line** of the drawing is the flat bottom of a tray, and what is inside it is the design. In a solid shape, the parts left open are the design.
- The size given is the cut line for a cutter and the inked drawing for the others. The border makes the print slightly larger.

Pressing flips a shape. Stamps, stamp+cutters, trays and rollers are mirrored by default so the clay matches the drawing. Cutters are not, so a one-way shape comes out flipped if the cutter is printed border down and pressed with the blade facing the clay; add `--mirror` to match the drawing.

## Code

| File | Job |
| --- | --- |
| `src/read-svg.js` | SVG text to flattened outlines, with styles and transforms applied. No browser needed. |
| `src/trace.js` | Turns a picture's brightness into an SVG of filled shapes |
| `src/pieces.js` | Splits a drawing into separate lines and shapes, so some can be left out |
| `src/geometry.js` | Outlines to a layered solid: walls, border, fillet, taper, bars, plate, then a closed mesh |
| `src/profile.js` | Side view of the cutting wall (fillet, taper and edge) and of a raised line (taper and rounded top) |
| `src/roller.js` | Size of a roller, where its patterns stand, and bending the finished mesh into a tube and sawing its ends off |
| `src/scallop.js` | Scallops along an outline |
| `src/options.js` | Settings, defaults and limits |
| `src/rib/line.js` | The working edge of a rib: straight and curved pieces between points, and fitting points to a drawn line |
| `src/rib/rib.js`, `src/rib/pot.js` | The rib's outline and closed mesh, and the pot it leaves behind |
| `src/rib/from-drawing.js` | Finds lines in an SVG or a picture |
| `src/rib/options.js`, `src/rib/shapes.js` | Settings of a rib with their limits, and the shapes to start from |
| `src/text/text.js` | Reads a font and lays out text as outlines, with bold, italic and underline |
| `src/text/font-files.js`, `src/unzip.js` | Finds the fonts in a pile of files and zip files |
| `src/text/geometry.js`, `src/text/balloon.js` | Those outlines to a closed mesh, and the rounded surface of balloon letters |
| `src/text/plate.js` | Lays a list of stamps out on one plate |
| `src/text/options.js` | Settings of a text stamp with their defaults and limits |
| `src/stl.js` | Mesh to binary STL |
| `src/bambu.js`, `src/bambu-h2d.js`, `src/bambu-p1s.js`, `src/zip.js` | Mesh to a Bambu Studio project, the settings for each printer, and the zip file around it |
| `bin/clay-cutter.js` | Command line tool |
| `web/controls.js` | Which sliders the page shows, how far they reach, and their hints |
| `web/app.js` | The page: settings, upload, making and downloading models |
| `web/inches.js` | Shows mm as inches and turns typed inches into mm |
| `web/picture.js` | Reads an uploaded image into brightness for `src/trace.js` |
| `web/guide.js` | The pictures that show what each input does, drawn from the settings in use |
| `web/popup.js` | Shows those pictures beside an input on hover, focus or tap |
| `web/drawing.js`, `web/model.js` | Flat preview, with the unrolled surface of a roller, and 3D view, which shows the parts of a tray in different colors |
| `web/rib/app.js` | What the page does while making a rib: settings, undo, uploads and downloads. `web/app.js` switches to it |
| `web/rib/editor.js`, `web/rib/model.js` | The drawing board, and the 3D view of the rib and the pot |
| `web/rib/guide.js`, `web/rib/style.css` | The pictures of a rib's inputs, and the styles only a rib needs |
| `web/text/app.js` | What the page does while making a text stamp: settings, updates and downloads. `web/app.js` switches to it |
| `web/text/editor.js` | The text box, with its bold, italic and underline buttons |
| `web/text/font-list.js`, `web/text/fonts.js` | The font picker, and the fonts that come with the site |
| `web/text/drawing.js`, `web/text/model.js`, `web/text/worker.js` | The flat preview, the 3D view, and making models in the background |
| `web/text/controls.js`, `web/text/guide.js`, `web/text/style.css` | Which sliders a text stamp has, the pictures of its inputs, and the styles only it needs |
| `web/worker.js` | Runs `src/` in the background so the page stays responsive |

When you add or change an input, add or update its picture in `web/guide.js`, for every type it applies to, or in `web/rib/guide.js` for a rib and `web/text/guide.js` for a text stamp. `npm test` fails if one is missing.

`src/` uses no Node-only features, so the website runs the same code. Fillets, tapers and cutting edges are sloped surfaces that run from one outline to the next, within 0.005 mm of the true curve. `npm test` reads each STL back and checks that it is closed and has the asked-for dimensions.
