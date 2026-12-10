# The Hangar: performance

Measured 10 December 2026 with `node tests/hangar.perf.cjs` against the built `site/`,
served locally. The script prints these numbers again and fails if a budget is missed;
it runs in Site QA beside the Hangar's regression tests.

## What was measured, and on what

- **Browser:** headless Chromium (Playwright 1.63), on a 4-core 2.3 GHz Xeon cloud machine
  with no graphics processor, so the canvas is drawn by the processor alone.
- **Phone profile:** Chromium emulating an iPhone (390 × 844 at 3×, touch), the network held
  to slow 4G (1.6 Mbps down, 750 kbps up, 150 ms round trip) and the processor slowed
  four times. This is an emulation. Nothing here was measured on an iPhone or in Safari.
- **Moving:** a 14 second tour that glides to each of the six things, steps out and in
  again, then walks and turns with the arrow keys.

## Budget and result

| Measure | Budget | Measured | |
| --- | --- | --- | --- |
| Transfer, everything the page needs, Brotli | 60 KB | 41.5 KB | met |
| `/js/hangar.js` alone, Brotli | 25 KB | 16.7 KB | met |
| Phone: first drawn frame of the room (median of 5 loads) | 2,000 ms | 848 ms | met |
| Phone: first drawn frame (worst of 5) | 2,000 ms | 871 ms | met |
| Phone: interactive, every control wired (median of 5) | 2,000 ms | 800 ms | met |
| Phone: longest main-thread task while loading (worst of 5) | 250 ms | 125 ms | met |
| Phone: time to draw one frame while moving, median | 8 ms | 3.9 ms | met |
| Phone: time to draw one frame while moving, 95th percentile | 16.7 ms | 8.3 ms | met |
| Phone: JavaScript heap after the tour | 12 MB | 3.6 MB | met |

The budgets were written into the script before the first run.

## The rest of the numbers

| Measure | Value |
| --- | --- |
| Requests on load | 3: `/hangar/`, `/js/hangar.js`, `/fonts/geist-mono-v6.woff2` (no third party) |
| Sizes, Brotli | HTML 2.1 KB, script 16.7 KB, font 22.6 KB (already on the site), favicon 0.1 KB |
| Transfer, gzip | 44.4 KB |
| Uncompressed | 87.1 KB |
| Phone: first contentful paint (the header text) | 340 ms |
| Phone: worst single frame draw in the tour | 24.8 ms |
| Phone: time between frames, median / 95th percentile | 16.8 ms / 50 ms |
| Phone: frames arriving later than 33 ms | 16.4% |
| Phone: heap on load / after the tour and a collection | 1.5 MB / 2.9 MB |
| Phone: canvas backing store (780 × 1,688 px, 2× cap) | 5 MB |
| Desktop 1440 × 900 at 2×, unthrottled: draw time median / 95th / worst | 0.8 / 1.5 / 5.1 ms |
| Desktop: time between frames, median / 95th percentile | 16.7 / 16.8 ms |
| Desktop: frames later than 33 ms | 0.7% |
| Desktop: heap after the tour | 3.8 MB |
| Desktop: canvas backing store (2,880 × 1,800 px) | 19.8 MB |

## How to read it

- **Draw time** is the script's own cost per frame (projecting the model and inking it),
  timed inside the page. It is well inside one 60 Hz frame even with the processor slowed
  four times.
- **Time between frames** on the throttled phone profile is worse than the draw time
  explains: one frame in six arrived late. In this headless browser the canvas is rasterised
  on the same slowed processor with no graphics hardware, which a real phone does not do.
  It is recorded here as measured, not as a pass. The frame rate on a real iPhone is
  unverified.
- **The device pixel ratio is capped at 2**, so a 3× iPhone draws 780 × 1,688 pixels, not
  1,170 × 2,532. Lines stay sharp; the cost is less than half.
- **When nothing is moving** the room is drawn every other frame (the passing aircraft and
  the windsock are all that change). With reduced motion it is not redrawn at all until
  something changes.
- **Memory** does not grow with use: the model is built once, and a tour of all six things
  leaves 2.9 MB after a collection.

## Later runs

The figures above are the first run, on commit `bf55ed8`. After the doors were changed to
open and close inside the room, a second run on the same machine gave: script 16.9 KB,
transfer 41.7 KB, first drawn frame 870 ms, interactive 813 ms, longest task 109 ms, draw
time 3.5 ms median and 8.0 ms at the 95th percentile, heap after the tour 4.2 MB, and 10%
of frames later than 33 ms on the throttled phone profile. Every budget was met in both.
