// Purchase behavior is tested with a fake Shopify transport. These tests never
// create a live cart, contact a buyer, or place an order.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const SHOP = '241880-3.myshopify.com';
const CHECKOUT = `https://${SHOP}/checkouts/test-original`;
const SHOTS = process.env.PURCHASE_SCREENSHOTS;
const WORKS = {
  'red-sea': { title: 'Red sea', variant: '67735630053533', price: '2250.00' },
  'flowers-in-mccarty-vase': { title: 'Flowers in McCarty vase', variant: '67735630119069', price: '1650.00' }
};
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1290" height="1613" viewBox="0 0 1290 1613"><rect width="1290" height="1613" fill="#c7a98c"/><path d="M10 10H1280V1603H10Z" fill="none" stroke="#222" stroke-width="20"/></svg>';
const selector = handle => `[data-purchase-work="${handle}"]`;
const urlFor = handle => `${BASE}/collect/${handle}/`;
const gid = variant => `gid://shopify/ProductVariant/${variant}`;

function product(handle, state) {
  const work = WORKS[handle];
  if (!work || state.unpublished.has(handle)) return null;
  const available = !state.sold.has(handle);
  return {
    id: `gid://shopify/Product/${handle}`, handle, title: work.title,
    availableForSale: available, tags: [], productType: 'Original painting',
    options: [{ name: 'Title', optionValues: [{ name: 'Default Title' }] }],
    images: { nodes: [] }, selectedOrFirstAvailableVariant: { id: gid(work.variant) },
    variants: { nodes: [{ id: gid(work.variant), title: 'Default Title', availableForSale: available,
      price: { amount: state.prices[handle], currencyCode: 'USD' },
      selectedOptions: [{ name: 'Title', value: 'Default Title' }], image: null }] }
  };
}

async function fixture(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  const state = {
    prices: Object.fromEntries(Object.entries(WORKS).map(([handle, work]) => [handle, work.price])),
    sold: new Set(), unpublished: new Set(), failProducts: false, productGate: null,
    cartMode: 'valid', cartRequests: [], productRequests: 0, checkoutRequests: 0
  };
  // Reject all unhandled external traffic. Shopify and image requests below are
  // fulfilled locally, so regressions cannot accidentally touch live commerce.
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(BASE).origin) return route.continue();
    if (url.hostname === 'cdn.shopify.com') return route.fulfill({ contentType: 'image/svg+xml', body: SVG });
    if (url.hostname === SHOP && url.pathname.startsWith('/api/') && request.method() === 'POST') {
      const body = request.postDataJSON();
      if (/\bcartCreate\b/.test(body.query)) {
        state.cartRequests.push(body);
        const lines = body.variables.input?.lines || body.variables.lines;
        assert.ok(Array.isArray(lines), 'A cart must explicitly select its line');
        const line = lines[0];
        let cart = {
          id: 'gid://shopify/Cart/test-original', checkoutUrl: CHECKOUT,
          totalQuantity: 1,
          lines: { nodes: [{ id: 'gid://shopify/CartLine/test-original', quantity: 1, merchandise: { id: line.merchandiseId } }] }
        };
        if (state.cartMode === 'wrong-line') cart.lines.nodes[0].merchandise.id = gid('47283286704285');
        if (state.cartMode === 'missing-line') cart.lines.nodes = [];
        if (state.cartMode === 'wrong-quantity') { cart.lines.nodes[0].quantity = 2; cart.totalQuantity = 2; }
        if (state.cartMode === 'untrusted-url') cart.checkoutUrl = 'https://example.invalid/checkout';
        if (state.cartMode === 'missing-url') cart.checkoutUrl = null;
        const userErrors = state.cartMode === 'user-error' ? [{ field: ['input', 'lines'], message: 'This work is unavailable.' }] : [];
        const warnings = state.cartMode === 'warning' ? [{ code: 'MERCHANDISE_NOT_ENOUGH_STOCK', message: 'The work is no longer available.' }] : [];
        return route.fulfill({ json: { data: { cartCreate: { cart, userErrors, warnings } } } });
      }
      state.productRequests++;
      if (state.productGate) await state.productGate;
      if (state.failProducts) return route.abort('failed');
      const data = {};
      for (const [key, handle] of Object.entries(body.variables)) {
        if (/^h\d+$/.test(key)) data['w' + key.slice(1)] = product(handle, state);
      }
      assert.ok(Object.keys(data).length, 'Product request must identify an exact known handle');
      return route.fulfill({ json: { data } });
    }
    if (request.url() === CHECKOUT) {
      state.checkoutRequests++;
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Fixture checkout</title><h1>Fixture checkout</h1>' });
    }
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return { context, page, state, errors, close: async () => { assert.deepEqual(errors, [], 'No browser runtime errors'); await context.close(); } };
}

async function waitState(page, handle, expected) {
  await page.waitForFunction(({ handle, expected }) => document.querySelector(`[data-purchase-work="${handle}"]`)?.dataset.purchaseState === expected, { handle, expected });
}

async function assertPurchaseName(page, handle, visibleText) {
  const work = page.locator(selector(handle));
  assert.equal((await work.locator('[data-buy]').innerText()).trim(), visibleText);
  assert.equal(await work.getByRole('link', { name: `${visibleText} — ${WORKS[handle].title}`, exact: true }).count(), 1,
    'The accessible name contains the visible action and identifies the painting');
}

function assertCart(state, variant) {
  assert.equal(state.cartRequests.length, 1, 'One deliberate click creates one cart');
  const variables = state.cartRequests[0].variables;
  assert.deepEqual(variables.input?.lines || variables.lines, [{ merchandiseId: gid(variant), quantity: 1 }], 'The cart contains this original once');
  assert.equal(state.checkoutRequests, 1, 'Continue to checkout once');
}

(async () => {
  const browser = await chromium.launch();
  try {
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
      const f = await fixture(browser, { viewport: { width, height } });
      const sharedImages = new Set();
      for (const [handle, work] of Object.entries(WORKS)) {
        await f.page.goto(urlFor(handle), { waitUntil: 'networkidle' });
        await waitState(f.page, handle, 'ready');
        const art = f.page.locator(selector(handle));
        assert.equal(await art.locator('[data-buy]:visible').count(), 1, 'One primary purchase action');
        await assertPurchaseName(f.page, handle, 'Buy this painting');
        assert.ok((await art.locator('[data-purchase-price]').innerText()).includes(Number(work.price).toLocaleString('en-US')));
        assert.equal(await f.page.locator('input[type="number"]').count(), 0, 'A unique painting needs no quantity selector');
        assert.equal(await f.page.locator('link[rel="canonical"]').getAttribute('href'), `https://colecalfee.com/collect/${handle}/`);
        assert.ok((await f.page.locator('meta[property="og:title"]').getAttribute('content')).includes(work.title));
        const sharedImage = new URL(await f.page.locator('meta[property="og:image"]').getAttribute('content'));
        assert.equal(sharedImage.protocol, 'https:');
        assert.ok(['colecalfee.com', 'cdn.shopify.com'].includes(sharedImage.hostname));
        assert.notEqual(sharedImage.pathname, '/share.jpg', 'Shared links preview the painting rather than the general site image');
        sharedImages.add(sharedImage.href);
        const layout = await art.evaluate(el => ({
          overflow: document.documentElement.scrollWidth - innerWidth,
          image: el.querySelectorAll('img').length > 0 && [...el.querySelectorAll('img')].every(img => {
            const rect = img.getBoundingClientRect();
            return img.complete && img.naturalWidth > 0 && Boolean(img.alt) && rect.width <= innerWidth && rect.height <= innerHeight && getComputedStyle(img).objectFit === 'contain';
          }),
          buyHeight: el.querySelector('[data-buy]').getBoundingClientRect().height
        }));
        assert.ok(layout.overflow <= 1, `${width}: no horizontal overflow`);
        assert.ok(layout.image, `${width}: paintings remain whole and inside the viewport`);
        assert.ok(layout.buyHeight >= 44, `${width}: purchase control is touch-sized`);
        if (SHOTS && width !== 320) await f.page.screenshot({ path: path.join(SHOTS, `collect-${handle}-${width}.png`) });
      }
      assert.equal(sharedImages.size, 2, 'Each painting has its own message-preview photograph');
      await f.page.goto(BASE + '/collect/', { waitUntil: 'networkidle' });
      assert.equal(await f.page.locator('[data-purchase-work]').count(), 2, 'Only the two verified originals appear');
      assert.equal(await f.page.locator('[data-purchase-work] img').count(), 2, 'The overview renders both paintings');
      for (const handle of Object.keys(WORKS)) {
        const work = f.page.locator(selector(handle));
        assert.ok(await work.locator(`a[href="/collect/${handle}/"]`).count(), 'Each overview painting links to its own stable page');
        await work.locator('img').scrollIntoViewIfNeeded();
        await f.page.waitForFunction(handle => {
          const image = document.querySelector(`[data-purchase-work="${handle}"] img`);
          return image?.complete && image.naturalWidth > 0;
        }, handle);
      }
      assert.ok(await f.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'The overview does not scroll sideways');
      await f.page.evaluate(() => scrollTo(0, 0));
      if (SHOTS && width !== 320) await f.page.screenshot({ path: path.join(SHOTS, `collect-hub-${width}.png`) });
      await f.close();
    }

    // Voice control and screen readers use the action currently shown, including
    // while a lookup is pending or after a failure. Hold only the fake API here.
    {
      const f = await fixture(browser);
      let releaseProducts;
      f.state.productGate = new Promise(resolve => { releaseProducts = resolve; });
      try {
        await f.page.goto(urlFor('red-sea'), { waitUntil: 'domcontentloaded' });
        await waitState(f.page, 'red-sea', 'loading');
        await assertPurchaseName(f.page, 'red-sea', 'Checking availability…');
        f.state.productGate = null;
        releaseProducts();
        await waitState(f.page, 'red-sea', 'ready');
        await assertPurchaseName(f.page, 'red-sea', 'Buy this painting');
        f.state.productGate = new Promise(resolve => { releaseProducts = resolve; });
        await f.page.getByRole('link', { name: 'Buy this painting — Red sea', exact: true }).click();
        await waitState(f.page, 'red-sea', 'busy');
        await assertPurchaseName(f.page, 'red-sea', 'Opening checkout…');
        f.state.failProducts = true;
        f.state.productGate = null;
        releaseProducts();
        await waitState(f.page, 'red-sea', 'error');
        await assertPurchaseName(f.page, 'red-sea', 'Try again');
        assert.equal(f.state.cartRequests.length, 0);
      } finally {
        releaseProducts();
        await f.close();
      }
    }

    // Both artwork buttons must carry the right unique original all the way to checkout.
    for (const [handle, work] of Object.entries(WORKS)) {
      const f = await fixture(browser);
      await f.page.goto(urlFor(handle), { waitUntil: 'networkidle' });
      await waitState(f.page, handle, 'ready');
      await f.page.locator(`${selector(handle)} [data-buy]`).click();
      await f.page.waitForURL(CHECKOUT);
      assertCart(f.state, work.variant);
      assert.equal(f.context.pages().length, 1, 'Checkout stays in the current tab');
      await f.close();
    }

    // A sold or unpublished work may still have a permanent page, but cannot be bought.
    for (const unavailable of ['sold', 'unpublished', 'sold-on-click']) {
      const f = await fixture(browser);
      if (unavailable === 'sold') f.state.sold.add('red-sea');
      if (unavailable === 'unpublished') f.state.unpublished.add('red-sea');
      await f.page.goto(urlFor('red-sea'), { waitUntil: 'networkidle' });
      if (unavailable === 'sold-on-click') {
        await waitState(f.page, 'red-sea', 'ready');
        f.state.sold.add('red-sea');
        await f.page.locator('[data-buy]').click();
      }
      await waitState(f.page, 'red-sea', 'unavailable');
      assert.equal(await f.page.locator('[data-buy]:visible').count(), 0);
      assert.ok(await f.page.locator('a[href^="mailto:"]:visible').count(), 'A direct question remains possible');
      assert.equal(f.state.cartRequests.length, 0);
      assert.equal(f.state.checkoutRequests, 0);
      await f.close();
    }

    // Price changes are shown before the buyer is asked to proceed again.
    {
      const f = await fixture(browser);
      await f.page.goto(urlFor('red-sea'), { waitUntil: 'networkidle' });
      await waitState(f.page, 'red-sea', 'ready');
      f.state.prices['red-sea'] = '2350.00';
      await f.page.locator('[data-buy]').click();
      await f.page.waitForFunction(() => document.querySelector('[data-purchase-price]').textContent.includes('2,350'));
      await waitState(f.page, 'red-sea', 'ready');
      assert.equal(f.state.cartRequests.length, 0, 'Do not create a cart before the changed price is acknowledged');
      assert.equal(f.page.url(), urlFor('red-sea'));
      await f.page.locator('[data-buy]').click();
      await f.page.waitForURL(CHECKOUT);
      assertCart(f.state, WORKS['red-sea'].variant);
      await f.close();
    }

    // Never redirect after a malformed cart, an untrusted destination, or a Shopify warning.
    for (const mode of ['wrong-line', 'missing-line', 'wrong-quantity', 'untrusted-url', 'missing-url', 'user-error', 'warning']) {
      const f = await fixture(browser);
      f.state.cartMode = mode;
      await f.page.goto(urlFor('red-sea'), { waitUntil: 'networkidle' });
      await waitState(f.page, 'red-sea', 'ready');
      await f.page.locator('[data-buy]').click();
      await waitState(f.page, 'red-sea', 'error');
      assert.equal(f.state.checkoutRequests, 0, mode + ': keep the customer on the painting page');
      assert.equal(f.page.url(), urlFor('red-sea'));
      assert.ok((await f.page.locator('[data-purchase-status]').innerText()).trim(), 'Explain the problem');
      await f.close();
    }

    // A transient lookup failure has an honest retry and does not silently bypass checks.
    {
      const f = await fixture(browser);
      f.state.failProducts = true;
      await f.page.goto(urlFor('red-sea'), { waitUntil: 'networkidle' });
      await waitState(f.page, 'red-sea', 'error');
      assert.ok((await f.page.locator('[data-purchase-status]').innerText()).trim());
      assert.ok(await f.page.locator('a[href^="mailto:"]:visible').count());
      await f.page.locator('[data-buy]').click();
      await waitState(f.page, 'red-sea', 'error');
      assert.equal(f.state.cartRequests.length, 0);
      assert.equal(f.state.checkoutRequests, 0);
      f.state.failProducts = false;
      await f.page.locator('[data-buy]').click();
      await f.page.waitForURL(CHECKOUT);
      assertCart(f.state, WORKS['red-sea'].variant);
      await f.close();
    }

    // Phone sharing and fallback copying preserve the exact painting URL.
    {
      const f = await fixture(browser);
      await f.context.addInitScript(() => {
        window.sharedArtwork = null;
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.sharedArtwork = data; } });
      });
      await f.page.goto(urlFor('red-sea'), { waitUntil: 'networkidle' });
      const share = f.page.locator('[data-share-work]');
      await share.focus();
      await f.page.keyboard.press('Enter');
      await f.page.waitForFunction(() => Boolean(window.sharedArtwork));
      const shared = await f.page.evaluate(() => window.sharedArtwork);
      assert.equal(shared.url, 'https://colecalfee.com/collect/red-sea/');
      assert.ok(shared.title.includes('Red sea'));
      await f.page.evaluate(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } });
      });
      await share.click();
      assert.ok(await f.page.locator('[data-share-fallback]').isVisible());
      assert.equal(await f.page.locator('[data-share-input]').inputValue(), shared.url);
      assert.ok(await f.page.locator('[data-share-input]').evaluate(el => document.activeElement === el && el.selectionEnd === el.value.length));
      await f.close();
    }

    // With scripting disabled, Shopify still owns the final price/stock check.
    {
      const f = await fixture(browser, { javaScriptEnabled: false });
      for (const [handle, work] of Object.entries(WORKS)) {
        await f.page.goto(urlFor(handle), { waitUntil: 'networkidle' });
        const href = new URL(await f.page.locator('[data-buy]').getAttribute('href'));
        assert.equal(href.origin, `https://${SHOP}`);
        assert.equal(href.pathname, `/cart/${work.variant}:1`);
        assert.ok(await f.page.locator('[data-buy]').isVisible());
        await assertPurchaseName(f.page, handle, 'Buy this painting');
        assert.ok(await f.page.locator('a[href^="mailto:"]:visible').count());
      }
      assert.equal(f.state.productRequests, 0);
      assert.equal(f.state.cartRequests.length, 0);
      await f.close();
    }
    console.log('ok: original-painting checkout at 3 sizes; exact variants, stock, changed price, cart integrity, retry, sharing and no-JS fallback (mock Shopify only)');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
