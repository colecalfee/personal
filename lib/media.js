// Renders a work's `media` list (from its front matter) to HTML.
//
// Types:
//   image        one image                     { src, alt, caption, size: full|narrow }
//   pair         desktop / mobile screenshot   { desktop, mobile, alt, mobileAlt, caption, size }
//   grid         two or three side by side     { items: [{ src, alt, caption }], caption }
//   mark         a logo on the media ground    { src, alt, caption, ratio, size }
//   video        Vimeo or a self-hosted file   { vimeo | src, poster, alt, caption, ratio }
//   film         a still that links to a film  { src, alt, href, label, caption }
//   placeholder  a marked empty slot           { label, ratio }
import fs from "node:fs";
import path from "node:path";
import { processImage, srcset, note, CRISP_WIDTH } from "./images.js";

// Widths on screen. On a large screen media takes the right two thirds, and every
// image is also held inside the viewport's height, so these are upper bounds.
const SIZES = {
  full: "(min-width: 1024px) 64vw, (min-width: 700px) calc(100vw - 48px), calc(100vw - 32px)",
  narrow: "(min-width: 1024px) 48vw, (min-width: 700px) 75vw, calc(100vw - 32px)",
  grid2: "(min-width: 1024px) 32vw, (min-width: 700px) 48vw, calc(100vw - 32px)",
  grid3: "(min-width: 1024px) 21vw, (min-width: 700px) 31vw, calc(100vw - 32px)",
  mobile: "calc(100vw - 32px)",
};

export const esc = s => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ARROW = '<span class="arrow" aria-hidden="true">↗&#xFE0E;</span>';

function caption(text, tag = "figcaption") {
  return text ? `<${tag}>${esc(text)}</${tag}>` : "";
}

// ctx: { dir, slug, title, first: { done } }
export async function picture(ctx, src, alt, sizes, { mark = false } = {}) {
  const file = path.join(ctx.dir, src);
  const img = await processImage(file);
  if (alt == null || alt === "") note({ work: ctx.slug, file: src, issue: "missing alt text" });
  if (!img.svg) {
    if (mark) note({ work: ctx.slug, file: src, issue: `raster logo (${img.width}px); supply an SVG` });
    else if (img.width < CRISP_WIDTH) note({ work: ctx.slug, file: src, issue: `${img.width} × ${img.height}px; re-export at ${CRISP_WIDTH}px wide or more` });
  }
  const eager = !ctx.first.done;
  ctx.first.done = true;
  const load = eager ? 'fetchpriority="high"' : 'loading="lazy"';
  // A low-resolution source is never stretched past its own pixel width.
  const cap = img.svg || mark ? "" : ` style="--w:${img.width}px"`;
  const imgTag = `<img src="${img.fallback}"${img.webp ? ` srcset="${srcset(img.webp)}" sizes="${sizes}"` : ""} width="${img.width}" height="${img.height}" alt="${esc(alt)}" ${load} decoding="async"${cap}>`;
  if (img.svg) return imgTag;
  return `<picture><source type="image/avif" srcset="${srcset(img.avif)}" sizes="${sizes}">${imgTag}</picture>`;
}

function placeholder(label, ratio) {
  return `<div class="ph" style="aspect-ratio:${esc(ratio || "4/3")}"><span>${esc(label || "Placeholder")}</span></div>`;
}

async function cell(ctx, it, sizes, asMark) {
  if (it.placeholder) return `<figure class="fig">${placeholder(it.placeholder, it.ratio)}${caption(it.caption)}</figure>`;
  const inner = await picture(ctx, it.src, it.alt, sizes, { mark: asMark });
  return asMark
    ? `<figure class="fig mark"><div class="frame" style="aspect-ratio:${esc(it.ratio || "1")}">${inner}</div>${caption(it.caption)}</figure>`
    : `<figure class="fig">${inner}${caption(it.caption)}</figure>`;
}

export async function renderMedia(ctx, m) {
  switch (m.type) {
    case "image": {
      const size = m.size === "narrow" ? "narrow" : "full";
      return `<figure class="fig ${size}">${await picture(ctx, m.src, m.alt, SIZES[size])}${caption(m.caption)}</figure>`;
    }
    case "pair": {
      const size = m.size === "narrow" ? "narrow" : "full";
      const desk = await picture(ctx, m.desktop, m.alt, SIZES[size]);
      if (!m.mobile) return `<figure class="fig ${size}">${desk}${caption(m.caption)}</figure>`;
      const mob = await picture(ctx, m.mobile, m.mobileAlt || m.alt, SIZES.mobile);
      return `<figure class="fig pair"><div class="on-desktop">${desk}</div><div class="on-mobile">${mob}</div>${caption(m.caption)}</figure>`;
    }
    case "grid": {
      const n = Math.min(Math.max(m.items.length, 2), 3);
      const sizes = n === 3 ? SIZES.grid3 : SIZES.grid2;
      const cells = [];
      for (const it of m.items) cells.push(await cell(ctx, it, sizes, m.marks));
      return `<div class="set"><div class="row${n}">${cells.join("")}</div>${caption(m.caption, "p")}</div>`;
    }
    case "mark": {
      const size = m.size === "narrow" ? "narrow" : "full";
      const inner = await picture(ctx, m.src, m.alt, SIZES[size], { mark: true });
      return `<figure class="fig mark ${size}"><div class="frame" style="aspect-ratio:${esc(m.ratio || "3/2")}">${inner}</div>${caption(m.caption)}</figure>`;
    }
    case "film": {
      const inner = await picture(ctx, m.src, m.alt, SIZES.full);
      return `<figure class="fig full"><a class="film" href="${esc(m.href)}" rel="noopener">${inner}<span class="play">${esc(m.label || "Watch film")} ${ARROW}</span></a>${caption(m.caption)}</figure>`;
    }
    case "video": {
      const ratio = esc(m.ratio || "16/9");
      if (m.vimeo) {
        const poster = m.poster ? await picture(ctx, m.poster, m.alt, SIZES.full) : "";
        return `<figure class="fig full"><a class="video" href="https://vimeo.com/${esc(m.vimeo)}" data-vimeo="${esc(m.vimeo)}" style="aspect-ratio:${ratio}" rel="noopener">${poster}<span class="play">Play</span></a>${caption(m.caption)}</figure>`;
      }
      const file = path.join(ctx.dir, m.src);
      const name = `${path.basename(ctx.dir)}-${path.basename(m.src)}`;
      fs.mkdirSync("site/media", { recursive: true });
      fs.copyFileSync(file, path.join("site/media", name));
      let posterAttr = "";
      if (m.poster) {
        const p = await processImage(path.join(ctx.dir, m.poster));
        posterAttr = ` poster="${p.fallback}"`;
      }
      return `<figure class="fig full"><video controls playsinline preload="none"${posterAttr} style="aspect-ratio:${ratio}" aria-label="${esc(m.alt)}"><source src="/media/${esc(name)}"></video>${caption(m.caption)}</figure>`;
    }
    case "placeholder":
      return `<figure class="fig full">${placeholder(m.label, m.ratio)}${caption(m.caption)}</figure>`;
    default:
      throw new Error(`${ctx.slug}: unknown media type "${m.type}"`);
  }
}

// The image a work leads with, for its Open Graph card.
export function leadImage(media = []) {
  for (const m of media) {
    if (m.type === "pair") return m.desktop;
    if (["image", "mark", "film"].includes(m.type)) return m.src;
    if (m.type === "video" && m.poster) return m.poster;
    if (m.type === "grid") { const it = m.items.find(i => i.src); if (it) return it.src; }
  }
  return null;
}

const HANG = {
  Drawings: [
    ['Sketchbooks', ['western-sketchbook-1', 'western-sketchbook-2', 'sketchbook-3', 'sketchbook-4', 'sketchbook-5']],
    ['Studies', ['bison-study', 'dog-studies', 'lewis-grizzard', 'broadcast-portrait', 'portrait-study', 'lakeside-club']],
  ],
  Paintings: [
    ['', ['nine-ball', 'little-window', 'porter-study', 'harvest-1', 'peace-of-wild-things', 'flowers-in-a-jug', 'purple-haze', 'target', 'zen-buffalo', 'scout', 'fj40', 'peach-circuit']],
  ],
};

export async function renderGallery(ctx, media, title, site) {
  const all = media.flatMap(m => m.items || [m]);
  const id = it => path.parse(it.src).name;
  const sections = HANG[title].map(([group, keys]) => [group, keys.map(key => all.find(it => id(it) === key))]);
  const arranged = sections.flatMap(([, items]) => items);
  if (arranged.length !== all.length || !arranged.every(Boolean) || new Set(arranged).size !== all.length) {
    throw new Error(`${title}: hanging order must contain each artwork once`);
  }
  const label = it => it.caption.split(' / ')[0];
  if (title === 'Drawings') {
    const sizes = '(min-width: 1200px) 17vw, (min-width: 720px) 28vw, calc(50vw - 24px)';
    const crops = [];
    let count = 0;
    for (const [group, items] of sections) {
      const plates = [];
      for (const it of items) {
        const pic = await picture({...ctx, first: { done: count > 0 }}, it.src, it.alt, sizes);
        const href = pic.match(/<img src="([^"]+)"/)?.[1];
        const index = String(++count).padStart(3, '0');
        plates.push(`<figure id="${esc(id(it))}" class="drawing"><a class="drawing-view" href="${esc(href)}" aria-label="Open ${esc(label(it))} full size">${pic}</a><figcaption><span>${index}</span> ${esc(label(it))}</figcaption></figure>`);
      }
      crops.push(`<section class="drawing-section"><h2>${esc(group)}</h2><div class="drawing-grid">${plates.join('')}</div></section>`);
    }
    return crops.join('');
  }
  const figures = [];
  // Only recorded availability is displayed. A missing status invites an inquiry;
  // it never turns an archived work into an offer for sale.
  const availability = it => {
    const recorded = String(it.availability || it.caption.split(' / ')[3] || '').trim().toLowerCase();
    return ['sold', 'available', 'reserved'].includes(recorded) ? recorded : 'inquire';
  };
  const statusLabels = { sold: 'Sold', available: 'Available', reserved: 'Reserved', inquire: 'Availability on request' };
  const galleryUrl = new URL('/work/paintings/', site.url).href;
  const sizes = '(min-width: 1440px) 1000px, (min-width: 780px) 70vw, calc(100vw - 32px)';
  const names = new Map(sections.flatMap(([group, items]) => items.map(it => [it, group])));
  for (const it of arranged) {
    const [name, medium, dimensions] = it.caption.split(' / ');
    const close = it.detail ? await picture({...ctx, first: { done: true }}, it.detail, it.alt, sizes) : '';
    const original = await picture({...ctx, first: { done: Boolean(close) || figures.length > 0 }}, it.src, it.alt, sizes);
    const art = close ? `<div class="art-view art-detail">${close}</div><div class="art-view art-original">${original}</div>` : `<div class="art-view">${original}</div>`;
    const caption = [medium, dimensions].filter(Boolean).join(', ');
    const state = availability(it);
    const workUrl = galleryUrl + '#' + encodeURIComponent(id(it));
    const question = state === 'sold'
      ? `I'm interested in work like ${name}. Could you share available paintings with a similar feel?`
      : `I'm interested in ${name}. Could you confirm its availability, price, and delivery options?`;
    const inquiry = `mailto:${site.email}?subject=${encodeURIComponent('Painting inquiry — ' + name)}&body=${encodeURIComponent('Hi Cole,\r\n\r\n' + question + '\r\n\r\nReference: ' + workUrl + '\r\n')}`;
    const action = state === 'sold' ? 'Ask about similar work' : 'Inquire about this work';
    figures.push(`<figure class="art-plate" id="${esc(id(it))}" data-detail="${Boolean(close)}" data-group="${esc(names.get(it))}" data-availability="${state}">${art}<figcaption><span>${esc(name)}</span>${caption ? `<span class="art-meta">${esc(caption)}</span>` : ''}<span class="art-status">${statusLabels[state]}</span><div class="art-actions"><a class="art-inquire" href="${esc(inquiry)}" aria-label="${esc(action + ': ' + name)}">${action}</a><button class="art-copy" type="button" data-url="${esc(workUrl)}" aria-label="${esc('Copy link to ' + name)}" hidden>Copy link</button></div><div class="art-share-fallback" hidden><label for="link-${esc(id(it))}">Select and copy this link</label><input id="link-${esc(id(it))}" type="text" value="${esc(workUrl)}" readonly></div></figcaption></figure>`);
  }
  const index = sections.map(([group, items]) => `${group ? `<h2>${esc(group)}</h2>` : ''}<ul>${items.map(it => `<li><a href="#${esc(id(it))}" aria-label="${esc(label(it) + ', ' + statusLabels[availability(it)])}">${esc(label(it))}<span class="art-index-status">${statusLabels[availability(it)]}</span></a></li>`).join('')}</ul>`).join('');
  return `<section class="art-stage" aria-label="${esc(title)}">${figures.join('')}</section>
  <div class="art-controls" hidden><div class="art-step"><button type="button" data-step="-1" aria-label="Previous artwork">←</button><span class="art-count" aria-live="polite" aria-atomic="true"></span><button type="button" data-step="1" aria-label="Next artwork">→</button></div><button type="button" class="art-context" hidden aria-pressed="false">Studio view</button></div>
  <details class="art-index"><summary>All works</summary><div>${index}</div></details>
  <p class="vh art-feedback" role="status" aria-live="polite"></p>`;
}
