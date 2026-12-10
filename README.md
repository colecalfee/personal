# Cole Calfee

A personal site: drawings, paintings, prints, photography, film, writing and design.
Client work goes through Tangerine; the art practice is its own.
[colecalfee.com](https://colecalfee.com)

The site is static HTML built with [Eleventy](https://www.11ty.dev) from the
files in `src/`. Images are resized and converted to AVIF and WebP at build
time with [sharp](https://sharp.pixelplumbing.com). The built site is written
to `site/`, which is what Cloudflare Pages publishes.

## Pages

| URL | Source |
| --- | --- |
| `/` | `src/landing.njk`: the landing page, one stationary viewport (see Permanent requirements) |
| `/index/` | `src/index.njk`: the index, an evolving record of every work, newest first after the ongoing practice |
| `/work/<name>/` | `src/work/<name>/index.md`, one per work |
| `/prints/` | `src/prints/index.njk`: the print catalogue: editions, originals and the archive, from `src/_data/prints.js` |
| `/prints/<name>/` | `src/prints/work.njk`: one work in the catalogue, with Buy, Add to bag or Inquire |
| `/info/` | `src/info/index.njk`: About: short biography, Substack, Instagram and email link, styled inline like `/` |
| `/404.html`, `/sitemap.xml`, `/robots.txt` | `src/` |
| `/hangar/` | `src/hangar/index.njk` and `src/assets/js/hangar.js`: The Hangar, under review (see The Hangar) |
| `/hangar/arrival/` | `src/hangar/arrival/index.njk` and `src/assets/js/hangar-arrival.js`: The Hangar, Revision 002, a private preview (see The Hangar, Revision 002) |

Site-wide settings (email, Instagram, location, the discipline list,
analytics) are in `src/_data/site.js`. `/` and `/info/` carry their own CSS inline;
every other page uses `src/assets/site.css`, whose first block holds every colour,
size and space. The whole site is Geist Mono at one size (12px), in two colours
(`#171717` on `#f8f8f6`), with no rules, accents or animation.

## Permanent requirements

**The home page is a fixed, single-viewport composition.** This is foundational, not
a style preference, and holds for every future design of `/`. At normal zoom, in
Safari, Chrome and mobile browsers, the home page must:

- occupy exactly one visible viewport, with no vertical or horizontal document scrolling;
- stay stationary: it must not move, bounce or re-centre when it is swiped, scrolled,
  or when mobile browser toolbars show or hide;
- have no entrance animation and no layout shift, including when the web font loads late;
- stay accessible when zoomed: if enlarged text no longer fits, the page scrolls and
  nothing is cut off.

The homepage has exactly two primary links, INDEX and ABOUT, with the orange PRINTS link below. Writing and Instagram live on ABOUT, not on the homepage.

How the current page meets it (`src/landing.njk`):

- Size the page with `min-height: 100svh` (the small viewport: the visible area with
  toolbars shown, which toolbars do not change), with `100%` as the fallback. Never size
  it with `dvh`, which changes as toolbars move and so moves anything centred in it, or
  with `vh`/`lvh`, which are taller than the visible area on phones.
- Centre with `margin: auto`, not `place-items: center`: auto margins give way when the
  content is taller than the screen, so nothing is pushed out of reach.
- Set `overscroll-behavior: none` on `html` so the page cannot bounce.
- Use no animations or transitions on the home page.

`tests/landing.e2e.cjs` enforces this on every pull request and every push to `main`,
at 16 desktop, tablet, phone, landscape and zoomed sizes. A change that breaks it fails CI.

## Screens

Every page after the home page extends it: it is composed as screens, not as a
scrolling portfolio.

- **A centred column** (`/info/`, `/index/`, `/404.html`): a heading, the content, and a
  closing row of links, centred in the viewport. On a laptop or desktop the Index is one screen.
- **Text beside media** (`/work/<name>/`, `/prints/<name>/`): on a large screen the text sits
  still in the left third while the media passes on the right, each item centred in a
  viewport of its own. On a phone the text comes first and the media follows.
- **Every image is seen whole**: none is ever taller or wider than the viewport.
- Nothing is hidden to avoid scrolling. When content is longer than a screen (the Index on
  a phone, a work with many images) or text is zoomed, the page scrolls.

`tests/screens.e2e.cjs` enforces this at 11 desktop, tablet, phone and zoomed sizes.

## The Hangar

`/hangar/` is one room, drawn as a section perspective that the visitor steps into. It is
on its own route and under review: nothing links to it, it is not in the sitemap and it
answers `noindex`. The home page and every other route are unchanged; whether the Hangar
becomes the home page is decided after review.

- **The drawing.** `src/assets/js/hangar.js` holds a small model of the room in metres and
  projects it to a 2D canvas every frame as an ink drawing: faces are painted far to near in
  the paper colour and only outlines, creases and notes are inked. There is no library and
  no image; everything on the sheet is drawn. Seen from outside the cut it is a section,
  with poché, ground line, grid bubbles and levels; step through the cut and it is a room.
- **Colour and type.** The site's paper (`#f8f8f6`), Geist Mono at 12px, and one ink,
  `#c4161c`: the accent red of the site's own design system as published 23 to 25 November
  2026 (`--red`, "the only accent", in `src/assets/site.css` on branch `v2`). It is set once,
  as `--red` in `src/hangar/index.njk`.
- **The room.** Its proportions and details (30 m × 20 m, eave 6.6 m, ridge 9.2 m, a
  20 m × 6 m door, portal frames, taxi line, slab joints, workbench, drums, shelving) are the
  hangar of The Drive In (`colecalfee/emberwing`, branch
  `claude/tangerine-drive-in-prototype-r9lcyp`, `tangerine/src/world.js` and `hangar.js`),
  redrawn as line work. No earlier Hangar for this site existed in any repository.
- **Six things**, keyed 01 to 06 from left to right across the section:

  | | Thing | What it does |
  | --- | --- | --- |
  | 01 | Workbench | Pick up the hammer: it lifts, then leads to Freeman General Contracting (`https://www.freemangc.com/`, as on `/info/`) |
  | 02 | Scout | Stays under its cover. Touch the cover and the cloth ripples. It leads nowhere and is not explained |
  | 03 | 911 | Stays under its cover: "An unrealized ambition." Touch the cover and the cloth ripples. No badge, no link |
  | 04 | Hangar doors | Open the doors: they slide open on the runway and an aircraft passes; they close again. Emberwing has no working public address yet (the one in its README answers 404), so the doors lead nowhere until `LINKS.doors` is set |
  | 05 | Sound system | Turns the sound on and off. Off until the visitor turns it on |
  | 06 | Computer | Wake the computer: the screen lights, then leads to Tangerine (`https://ex-tangerina.com/`, as on `/info/`) |

  The outside addresses are in one place, `LINKS` at the top of `hangar.js`.
- **Moving.** Drag to look, tap or click the floor to walk there, tap a thing (or its
  keynote) to go to it and tap it again to use it; two fingers or the wheel move in and out;
  arrow keys or WASD turn and walk; Escape steps back out. The six keynotes are real buttons
  in reading order, so the room is fully usable by keyboard and screen reader. Nothing
  depends on hover.
- **Reduced motion.** With `prefers-reduced-motion: reduce` the sheet is still: it is redrawn
  only when something changes, moves are instant, and everything still works.
- **Sound.** No audio exists until the visitor turns it on at the sound system. What plays
  is room tone made in the browser from filtered noise (air in a large steel room, wind at
  the open doors): no notes, no interface sounds, no music, no audio files. The music is
  Cole's to choose; when it is chosen it replaces or joins the room tone in `setSound`.
- **Performance.** The budget and the measurements are in `docs/hangar-performance.md`;
  `node tests/hangar.perf.cjs` measures them again and fails if a budget is missed.
- **Tests.** `node tests/hangar.e2e.cjs` (also part of `npm test` and of Site QA): loads at
  seven desktop, tablet and iPhone sizes; each of the six things by mouse, touch and keyboard;
  the drawing itself by mouse and fingers; reduced motion; sound off by default; no console
  errors, no scrolling; the outside addresses; and that the rest of the site is untouched.

## The Hangar, Revision 002: Arrival

`/hangar/arrival/` rebuilds the opening (commission C-0034). Revision 001 stays at `/hangar/`,
unchanged, for comparison. Like it, this page is linked from nowhere, is not in the sitemap and
answers `noindex, nofollow`.

- **The threshold.** The page opens outside, on the apron in front of the hangar's doors, which
  are closed but for a gap at the middle. Through the gap the inside looks dark, as it does from
  daylight. The only control is Enter, a real button; the Enter key and the Space bar work too.
  A windsock stirs; nothing else moves.
- **The crossing.** Enter walks you in along the taxi line, through the gap, at eye level
  (1.6 m), in about four seconds. As the doorway passes the frame widens and the inside lightens,
  as your eyes would adjust. With `prefers-reduced-motion: reduce` it is a direct cut to the room.
- **The room.** The same hangar as Revision 001 (30 × 20 m, eave 6.6 m, ridge 9.2 m, 20 × 6 m door).
  Shade is hatching and light is bare paper: daylight from the gap and the roof lights lies on
  the floor, and your own shadow lies in it. One covered car is close enough to cut into the
  frame, the other is further in, and the aircraft bay between is empty: a taxi line, a
  nose-wheel mark, chocks, tie-downs. Neither car is uncovered, named or linked.
- **The workbench.** At the back wall, under a lamp, with Revision 001's section pinned above it
  as a drawing on the wall. Click or tap it (the cursor changes) to walk there; there the hammer
  carries a paper tag that reads Freeman. Pick it up: it lifts, swings, strikes the nail, and the
  paper comes up from the blow and takes you to Freeman General Contracting
  (`https://www.freemangc.com/`, as on `/info/`). Escape, or a click elsewhere, steps back.
- **Looking around.** Drag (or swipe) to look; the arrow keys or WASD turn and take a step.
  There is no text over the room: no labels, keynotes, compass or help.
- **Keyboard and screen readers.** After Enter, focus moves to one control, Walk to the
  workbench, then Pick up the hammer (Freeman General Contracting). A short description of the
  room is read out on arrival. The outline of that control shows only for the keyboard.
- **Silent.** There is no sound in this revision: no audio element, no audio context, no files.
- **Drawn the same way as Revision 001:** the model in metres projected to a canvas each frame,
  no library and no image, one ink (`--red`, `#c4161c`) on the site's paper.
- **Tests and performance.** `node tests/hangar-arrival.e2e.cjs` and
  `node tests/hangar-arrival.perf.cjs` (both in Site QA); the measurements are in
  `docs/hangar-arrival.md`.

## Prints

`/prints/` is a permanent catalogue, not a shop: every work Cole has released, holds
or keeps in the archive, in one consistent grid. Each work sits in the same square,
whole and at its own proportions, over the same caption: number and title, medium
and size, edition, and its sale line.

Every work is one record in `src/_data/prints.js`, which documents the fields. Record
only verified facts (existing captions, the Shopify listing, `docs/artwork-catalog-standard.md`);
leave anything unknown out. The status is one of:

- `available`: Buy (a Shopify cart permalink, which works without JavaScript) and Add
  to bag. `/js/prints.js` asks Shopify for the live price and availability; a sold-out
  listing shows Sold out and stays in the catalogue, an unpublished one falls back to Inquire.
- `inquire`: a Shopify listing exists but checkout is held (for example until the
  edition ledger is reconciled). Inquire only.
- `forthcoming`: announced, not released.
- `archive`: shown, not offered.

To release a held work, set its status to `available` and add its Shopify `variant`
and listed `price`. Never change an edition's size or history here. Images may live anywhere under `src/`; artwork downloaded for the
catalogue is in `src/prints/art/`. Use a flat scan of the artwork, not a framed mockup.

`tests/prints.e2e.cjs` checks the catalogue against a Shopify fixture (it never touches
the real shop): every work in order, every image whole and in proportion, Buy only on
available works, sold-out and unpublished listings, the filter, and the bag.

## Add a work

1. Make a folder in `src/work/`. Its name becomes the URL: `src/work/new-project/` → `/work/new-project/`.
2. Put the images in it.
3. Add `index.md`:

```yaml
---
title: "New Project"
year: "2026"                     # or "2024–25", "2026–", "Ongoing"
disciplines: ["Identity", "Web"] # from the list in src/_data/site.js
role: "Creative direction"
client: "Client name"            # optional
link:                            # optional, an outside link under the details
  label: "Live website"
  href: "https://example.com/"
featured: false
order: 24                        # position on the index
draft: true                      # true keeps it off the site
media:
  - type: image                  # one image; size: narrow for 3/4 width
    src: "cover.jpg"
    alt: "What the image shows"
    caption: "Identity / Cover / 2026"
  - type: pair                   # desktop screenshot; the mobile one shows on phones
    desktop: "home-desktop.png"
    mobile: "home-mobile.png"
    alt: "Homepage"
    caption: "Website / Homepage / 2026"
  - type: grid                   # two or three side by side (stacked on phones)
    items:
      - { src: "a.jpg", alt: "…", caption: "…" }
      - { src: "b.jpg", alt: "…", caption: "…" }
    caption: "Optional caption under the set"
  - type: mark                   # a logo, shown small; use SVG
    src: "logo.svg"
    alt: "The logo"
  - type: video                  # Vimeo (no sound until played) …
    vimeo: "123456789"
    poster: "still.jpg"
    alt: "Film title"
  - type: video                  # … or a file in the folder
    src: "film.mp4"
    poster: "still.jpg"
    alt: "Film title"
  - type: film                   # a still that links to the full film
    src: "still.jpg"
    href: "https://vimeo.com/…"
    label: "Watch film"
    alt: "Film title"
  - type: placeholder            # a marked empty slot
    label: "Placeholder / Signage"
    ratio: "4/5"
---
Optional description, one or two sentences.
```

A work without `media` but with a `link` is listed on the index and links straight out.

4. Run `npm run build`. Set `draft: false` when it's ready.

Use images at least 1,170px wide (2,400px is ideal) and SVG for logos.
`MEDIA-REPORT.md` is rewritten on every build and lists any image that is too
small or has no alt text.

## Work locally

```sh
npm install
npm run dev          # http://localhost:8080, rebuilds on save
DRAFTS=1 npm run dev # include drafts
npm run build        # writes site/
```

The first build encodes every image and takes a few minutes. Later builds only
encode new or changed images.

## Deploy

**Production hosting is Cloudflare Pages**, project `personal` (`wrangler.toml`),
production branch `main`, serving colecalfee.com. Vercel is not production: a Vercel
deployment (`vercel.json`) does not change colecalfee.com, whatever it reports.

`src/` is the single source of truth. `site/` is generated by `npm run build` and must
never be edited by hand; any edit there is lost on the next build. Change `src/`, run
`npm run build`, and commit `src/` and `site/` together.

Cloudflare Pages build settings (dashboard: Workers & Pages → personal → Settings →
Builds):

| Setting                | Value           |
| ---------------------- | --------------- |
| Build command          | `npm run build` |
| Build output directory | `site`          |
| Node version           | `.node-version` (22) |

With the build command set, Cloudflare rebuilds `site/` from `src/` on every deploy,
so a stale committed `site/` cannot reach production. The committed `site/img/` and
`site/og/` act as the image cache, so these builds take seconds instead of minutes.
If the build command is empty, Pages publishes the committed `site/` as it is; that
is how the homepage went stale in November 2026.

Checks (`.github/workflows/release-qa.yml`) on every push and pull request to `main`:
`site/` must match a fresh build of `src/`; every page is tested in a browser; and once
Cloudflare has deployed, `tests/deployed.e2e.cjs` checks that the deployment serves
byte-for-byte what `src/` builds.

Every branch and pull request gets a preview at `<branch>.personal-7jh.pages.dev`.
Previews answer `X-Robots-Tag: noindex` (`src/_headers`).

`src/_redirects` keeps old URLs working. Legacy portfolio paths (`/index`,
`/projects`, `/art`, `/design`, `/photos`, `/work`, with or without a trailing slash
and anything beneath them) lead to the index at `/index/`; `/available/`, `/collection-001/`, `/paintings/` and
`/shop/` lead to the print catalogue at `/prints/`; the three old project pages lead to their works. Old
`/index/#name` links are forwarded to the work's page by a script on the index.
`tests/routes.e2e.cjs` holds the whole contract.

## Tests

```sh
npm run build
python3 -m http.server 4173 --bind 127.0.0.1 --directory site &
npm test             # every page at 375, 390, 430, 768 and 1440px, then the home page
                     # held to one stationary viewport at 16 sizes, then every other
                     # page held to its screens at 11 sizes
BASE_URL=https://colecalfee.com node tests/deployed.e2e.cjs  # production == fresh build
```

Routing runs under Cloudflare's own Pages server, which reads `_redirects`:

```sh
npx wrangler pages dev --port 8788 &
npm run test:routes
```

The headless Chromium these tests use cannot show or hide real mobile browser
toolbars or reproduce Safari's elastic scrolling, so the landing test also checks the
CSS that prevents both. Check the home page on a real iPhone after changing it.

Old pages, source material and earlier experiments are kept in `retired/` and are never served.
