# The Hangar, Revision 002: Arrival

Commission C-0034, given by Cole on 10 December 2026 (`colecalfee/studio-register`,
`briefs/the-hangar-002-arrival.md`, commit `06a51db`). Built at `/hangar/arrival/`
on branch `claude/the-hangar-002`. Revision 001 at `/hangar/` is unchanged.

## The reference, as studied

royblair.com, opened 10 December 2026 in headless Chromium at 1440 × 900 and as an iPhone 13,
with empty storage. Its content service (`royblair.utsubo.co`) was refused by this
environment's network, so anything it supplies may have been missing.

- **First load.** A flat grey field. The wordmark top left and a small dot-matrix glyph that
  animates. In the centre, a loading bar and percentage, which become one word in lowercase,
  "enter": white, 18 px, no border or box. Nothing else on screen and nothing else moves.
- **Enter.** A real `<button>`. On a desktop, hovering it blinks the word and plays a short
  sound. The click (or tap) sets one "enter site" event: the word flashes (on the phone, a
  pressed box), fades out over about half a second, and the field stays empty for about a
  second.
- **After.** From about 1.5 s an isometric drawing of a station platform fades in and the
  view settles towards it over the next second or so; figures start to walk, a "you are here"
  pin marks one of them, and floating labels (video, music, subscribe) sit in the scene. Music
  starts, unlocked by the click.
- **Phone.** The same sequence, centred, with the scene cropped closer.
- **Reduced motion.** No difference was seen, and the scripts have no reduced-motion handling.

What was taken from it: the threshold with one control and nothing else, and a crossing that
is an event in itself. Nothing else: no artwork, music, type, colour or sound. The Hangar is
Cole's red on warm paper and is silent.

## Performance

Measured 10 December 2026 with `node tests/hangar-arrival.perf.cjs`, on the same machine and
profiles as Revision 001 (`docs/hangar-performance.md`): headless Chromium on a 4-core cloud
machine with no graphics processor; the phone is Chromium emulating an iPhone (390 × 844 at
3×, touch), slow 4G and the processor slowed four times. Nothing here was measured on an
iPhone or in Safari.

| Measure | Budget | Measured | |
| --- | --- | --- | --- |
| Transfer, everything the page needs, Brotli | 60 KB | 41.0 KB | met |
| `/js/hangar-arrival.js` alone, Brotli | 25 KB | 16.8 KB | met |
| Phone: first drawn frame, the threshold (median of 5) | 2,000 ms | 887 ms | met |
| Phone: first drawn frame (worst of 5) | 2,000 ms | 959 ms | met |
| Phone: interactive (median of 5) | 2,000 ms | 909 ms | met |
| Phone: longest main-thread task while loading (worst of 5) | 250 ms | 202 ms | met |
| Phone: time to draw one frame while looking around, median | 8 ms | 6.2 ms | met |
| Phone: time to draw one frame, 95th percentile | 16.7 ms | 9.3 ms | met |
| Phone: JavaScript heap after the tour | 12 MB | 3.1 MB | met |

Requests on load: 3 (`/hangar/arrival/`, `/js/hangar-arrival.js`, the font already on the
site). No third party, no media.

| Also measured | Value |
| --- | --- |
| Desktop 1440 × 900 at 2×: time between frames, median / 95th percentile | 16.8 / 33.4 ms |
| Desktop: frames later than 33 ms | 10% |
| Phone, 4× slower processor: time between frames, median / 95th percentile | 50 / 67 ms |
| Phone: frames later than 33 ms | 74% |
| The walk in, phone: draw time per frame, median / 95th | 6.8 / 12.2 ms |

**How to read it.** The script's own work per frame is within budget everywhere. Painting is
not: the room is hatched, and in this browser the hatching is rasterised on the slowed
processor with no graphics hardware, so the emulated phone shows about 20 frames a second
while looking around. Two changes halved that cost and brought the desktop to 60: the hatch
tiles are opaque and cut at angles that repeat in whole device pixels, so they need no
transform, and the room's own walls, floor and roof are copied from one pre-hatched sheet
per tone once the eye has adjusted. The remaining cost is spread evenly across the room, the
cars and the light. The frame rate on a real iPhone is unverified.
