# Clay cutters

- Whenever a feature or input is added or changed, update its picture and sentence in `web/guide.js` in the same pull request, for every type it applies to: cutter, stamp, stamp+cutter, tray and roller. A rib tool has its own in `web/rib/guide.js`, and a text stamp in `web/text/guide.js`. Look at the picture in the page, as the tests only check that one can be drawn.
- Style of the pictures: a side view sliced in half, or a view from above, in gray. Only what the input changes is in the accent color, with its name and value.
- Changes go in through pull requests to `main`. Merging publishes the website.
- `README.md` lists what each file does.
