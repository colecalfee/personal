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
| `/` | `src/landing.njk`, which renders `src/_includes/home.njk`: the landing page, one stationary viewport (see Permanent requirements) |
| `/index/` | `src/index.njk`: the index, an evolving record of every work, newest first after the ongoing practice |
| `/work/<name>/` | `src/work/<name>/index.md`, one per work |
| `/collect/` | `src/collect/index.njk`: currently available original paintings |
| `/collect/<name>/` | `src/collect/work.njk`: one permanent purchase and sharing page per verified original |
| `/info/` | `src/info/index.njk`: About: short biography, Substack, Instagram and email link, styled inline like `/` |
| `/404.html`, `/sitemap.xml`, `/robots.txt` | `src/` |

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

The homepage has exactly three primary links, INDEX, ABOUT and JOURNAL (the writing, on Substack), under the name and the line Georgia, USA, with no Prints link. Instagram lives on ABOUT, not on the homepage.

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
- **Text beside media** (`/work/<name>/`): on a large screen the text sits
  still in the left third while the media passes on the right, each item centred in a
  viewport of its own. On a phone the text comes first and the media follows.
- **Every image is seen whole**: none is ever taller or wider than the viewport.
- Nothing is hidden to avoid scrolling. When content is longer than a screen (the Index on
  a phone, a work with many images) or text is zoomed, the page scrolls.

`tests/screens.e2e.cjs` enforces this at 11 desktop, tablet, phone and zoomed sizes.

## Buying an original painting

`/collect/` presents verified available originals. Each has a permanent page at
`/collect/<handle>/` with its complete source photograph, title, medium, recorded
dimensions, price and one **Buy this painting** action. The Index and the Paintings
archive link to this collection; the homepage retains its three existing links.

The public records are in `src/_data/availablePaintings.js`. They name the existing
Shopify handle and exact variant, confirmed artwork facts, and the original public
listing photograph. The original JPEG bytes are stored unchanged in
`src/assets/collection-images/`. The existing `{% art %}` image pipeline supplies
local responsive AVIF/WebP images; sharing metadata links to the locally served
original JPEG with its actual dimensions. The initial records were verified on
2027-01-02. Do not infer
unrecorded years, dimension orientation, framing, delivery prices, or return terms.
Do not publish private conversations or customer information with the work.

Shopify remains authoritative for price, availability and payment. The static Buy
link is an exact-variant Shopify cart permalink for one original, so it works without
JavaScript. `src/assets/js/purchase.js` uses the existing Storefront client to verify
the live product and variant, updates the price, and checks again before creating a
checkout for quantity one. It opens checkout in the same tab; there is no local cart
or quantity selector. An unavailable work cannot be purchased through the enhanced
page, and a failed live check offers a retry and the work-specific inquiry link.
Shopify's tracked stock and denied overselling govern the actual sale, including
the no-JavaScript path and concurrent buyers.

The checkout currently permits buying without an account. Shipping and tax are
calculated there; express payment options depend on the customer's browser, device
and payment setup. The pages do not promise a particular express wallet or invent a
shipping rate, pickup option, return policy, or delivery date.

Each original's page has its own canonical URL and sharing metadata with the actual
source image dimensions. Share uses the phone's native sharing interface when
available, then copying or a selectable-link fallback. A quiet **Ask a question**
link retains the exact painting title and page URL in the email.

The collection templates and styles are `src/_includes/collect-base.njk`,
`src/_includes/collect-work.njk`, and `src/assets/collect.css`. Run
`node tests/purchase.e2e.cjs` against the built site for checkout states, authoritative
prices and availability, direct links, sharing, and mobile/no-JavaScript behavior.
These checks use fixtures and must never place a real order.

## Prints (offline)

The print catalogue and its release tests are held in a private archive while the section is off production. Historical details below describe the archived build.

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

### Painting inquiries and sharing

The Paintings gallery shows each work's recorded availability beside its caption.
An optional `availability` field accepts `sold`, `available`, or `reserved`; existing
four-part captions also supply their recorded status. Missing or unrecognized status
shows “Availability on request.” It must never be inferred from the photograph.

“Inquire about this work” opens an email containing the title and permanent gallery
fragment link. Sold works say “Ask about similar work.” These links use the public
contact in `src/_data/site.js` and remain usable without JavaScript. “Copy link”
copies that same canonical link, with a selectable field if clipboard access fails.
This archive does not take payments or change inventory. Its **Available paintings**
link leads to `/collect/`, where verified originals have a direct purchase path.

Add a verified painting to both `src/work/paintings/index.md` and the hanging order
in `lib/media.js`. Use original photographs, confirmed facts, and the catalog standard;
omit unknown details. Run `node tests/collectors.e2e.cjs` against the built site to
check inquiries, statuses, direct links, keyboard behavior and clipboard fallback.

### Work pages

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
and anything beneath them) lead to the index at `/index/`; the three named old
project pages lead to their works. The removed print and shop routes are not the
purchase entrance: `/collect/` is the available-originals collection. Old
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
