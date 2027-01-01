// The collector path must preserve recorded availability and the exact work
// in every inquiry/share link, including when scripting or clipboard access fails.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const matter = require('gray-matter');
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const GALLERY = '/work/paintings/';
const CANONICAL = 'https://colecalfee.com' + GALLERY;
const sizes = [[320, 568], [375, 667], [390, 844], [430, 932], [768, 1024], [1440, 900]];
const source = matter(fs.readFileSync('src/work/paintings/index.md', 'utf8')).data.media.flatMap(item => item.items || [item]);
const expected = new Map(source.map(item => [path.parse(item.src).name, item]));

(async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, height] of sizes) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 1024 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      // A returning visitor may still have the old unversioned script cached.
      // New gallery controls must use a new URL instead of depending on a reload.
      if (width === 320) await page.route(url => url.pathname === '/js/art-room.js' && !url.search,
        route => route.fulfill({ contentType: 'application/javascript', body: '/* Older cached gallery script. */' }));
      await page.goto(BASE + GALLERY + '#purple-haze', { waitUntil: 'networkidle' });
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'purple-haze');
      const records = await page.locator('.art-plate').evaluateAll(plates => plates.map(plate => ({
        id: plate.id,
        title: plate.querySelector('figcaption > span').textContent,
        status: plate.querySelector('.art-status').textContent,
        action: plate.querySelector('.art-inquire').textContent,
        email: plate.querySelector('.art-inquire').href,
        link: plate.querySelector('.art-copy').dataset.url,
        captionLast: plate.lastElementChild.tagName === 'FIGCAPTION'
      })));
      assert.equal(records.length, source.length);
      for (const record of records) {
        const sourceWork = expected.get(record.id);
        assert.ok(sourceWork, 'Every public artwork has a source record');
        const recorded = (sourceWork.availability || sourceWork.caption.split(' / ')[3] || '').toLowerCase();
        const labels = { sold: 'Sold', available: 'Available', reserved: 'Reserved' };
        assert.equal(record.status, labels[recorded] || 'Availability on request', record.title + ': preserve the catalog status');
        assert.equal(record.action, recorded === 'sold' ? 'Ask about similar work' : 'Inquire about this work');
        assert.equal(record.link, CANONICAL + '#' + record.id);
        assert.ok(record.captionLast, record.title + ': valid figure caption position');
        const email = new URL(record.email);
        assert.equal(email.protocol, 'mailto:');
        assert.equal(email.pathname, 'colecalfee@gmail.com');
        assert.equal(email.searchParams.get('subject'), 'Painting inquiry — ' + record.title);
        assert.ok(email.searchParams.get('body').includes(record.link));
        assert.ok(email.searchParams.get('body').includes(record.title));
        if (recorded === 'sold') assert.ok(email.searchParams.get('body').includes('work like ' + record.title));
      }
      const layout = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: [...document.querySelectorAll('.art-plate:not([hidden]) a, .art-plate:not([hidden]) button')].filter(el => el.getBoundingClientRect().height < 44).length,
        largeImages: [...document.querySelectorAll('.art-plate:not([hidden]) img')].filter(el => el.offsetParent && (el.getBoundingClientRect().width > innerWidth || el.getBoundingClientRect().height > innerHeight)).length
      }));
      assert.ok(layout.overflow <= 0, width + ': no horizontal overflow');
      assert.equal(layout.small, 0, width + ': controls remain touch-sized');
      assert.equal(layout.largeImages, 0, width + ': artwork is seen whole');
      await page.locator('.art-index summary').click();
      await page.locator('.art-index a[href="#nine-ball"]').click();
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'nine-ball');
      assert.ok(page.url().endsWith('#nine-ball'));
      await page.reload({ waitUntil: 'networkidle' });
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'nine-ball');
      await page.locator('.art-plate:visible .art-inquire').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'nine-ball', 'never hide a focused inquiry control');
      await page.locator('[data-step="1"]').click();
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'little-window');
      await page.goBack({ waitUntil: 'domcontentloaded' });
      assert.equal(await page.locator('.art-plate:visible').getAttribute('id'), 'nine-ball');
      assert.deepEqual(errors, []);
      await context.close();
    }

    const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(BASE + GALLERY, { waitUntil: 'networkidle' });
    const checkImages = async () => {
      await page.waitForFunction(() => {
        const images = [...document.querySelectorAll('.art-plate:not([hidden]) img')].filter(image => image.getClientRects().length > 0);
        return images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0);
      });
    };
    for (let i = 0; i < source.length; i++) {
      await checkImages();
      if (await page.locator('.art-context').isVisible()) {
        await page.locator('.art-context').click();
        await checkImages();
        await page.locator('.art-context').click();
      }
      await page.locator('[data-step="1"]').click();
    }
    await page.goto(BASE + GALLERY + '#porter-study', { waitUntil: 'networkidle' });
    await page.locator('.art-plate:visible .art-copy').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), CANONICAL + '#porter-study');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } }));
    await page.locator('.art-plate:visible .art-copy').click();
    assert.ok(await page.locator('.art-plate:visible .art-share-fallback').isVisible());
    assert.equal(await page.locator('.art-plate:visible input').inputValue(), CANONICAL + '#porter-study');
    assert.ok(await page.locator('.art-plate:visible input').evaluate(input => document.activeElement === input && input.selectionEnd === input.value.length));
    await context.close();

    const noScript = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    const staticPage = await noScript.newPage();
    await staticPage.goto(BASE + GALLERY, { waitUntil: 'networkidle' });
    assert.equal(await staticPage.locator('.art-plate:visible').count(), source.length);
    assert.equal(await staticPage.locator('.art-inquire:visible').count(), source.length);
    assert.equal(await staticPage.locator('.art-status:visible').count(), source.length);
    assert.equal(await staticPage.locator('.art-copy:visible').count(), 0);
    assert.equal(await staticPage.locator('.art-share-fallback:visible').count(), 0);
    const staticInquiries = await staticPage.locator('.art-inquire').evaluateAll(links => links.map(link => ({ href: link.href, id: link.closest('figure').id })));
    for (const inquiry of staticInquiries) {
      const email = new URL(inquiry.href);
      assert.equal(email.protocol, 'mailto:', 'Hosting must preserve static email links');
      assert.equal(email.pathname, 'colecalfee@gmail.com');
      assert.ok(email.searchParams.get('body')?.includes(CANONICAL + '#' + inquiry.id));
    }
    assert.ok((await staticPage.locator('.art-foot a[aria-label="Ask about available paintings"]').getAttribute('href')).startsWith('mailto:colecalfee@gmail.com'));
    await noScript.close();
    console.log('ok: collector links and recorded status at 6 sizes; all artwork/studio images, deep links, history, keyboard, clipboard fallback and no-JS inquiries');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
