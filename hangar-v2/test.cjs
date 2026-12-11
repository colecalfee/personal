const { chromium, devices } = require('playwright');
const fs = require('fs');
const CSP = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
const body = fs.readFileSync(__dirname + '/dist/index.html');
const OUT = process.argv[2] || __dirname + '/shots';
async function page(b, opts, name) {
  const c = await b.newContext(opts); const p = await c.newPage();
  const errs = [], reqs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type()==='warning') errs.push(m.type()+': '+m.text()); });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  p.on('request', r => reqs.push(r.url().slice(0, 60)));
  await p.route('**/*', r => r.request().url().startsWith('https://hangar.test/') ? r.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP }, body }) : r.abort());
  await p.goto('https://hangar.test/');
  return { c, p, errs, reqs, shot: async (n) => p.screenshot({ path: `${OUT}/${name}-${n}.png` }) };
}
const st = p => p.evaluate(() => window.__arrival.state());
const waitView = async (p, v) => { for (let i = 0; i < 100; i++) { const s = await st(p); if (s.view === v && !s.busy) return s; await p.waitForTimeout(100); } throw new Error('never ' + v + ' ' + JSON.stringify(await st(p))); };
const scroll = p => p.evaluate(() => [document.scrollingElement.scrollHeight > innerHeight, document.scrollingElement.scrollWidth > innerWidth]);
(async () => {
  const b = await chromium.launch();
  const R = [];
  const profiles = [['desk', { viewport: { width: 1440, height: 900 } }, 'mouse'], ['iphone13', devices['iPhone 13'], 'touch'], ['se', { viewport: { width: 320, height: 667 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'touch']];
  for (const [name, opts, mode] of profiles) {
    const t = await page(b, opts, name); const p = t.p;
    await p.waitForTimeout(700); await t.shot('0-threshold');
    const box = await p.locator('#enter').boundingBox();
    if (mode === 'touch') await p.tap('#enter'); else await p.click('#enter');
    await p.waitForTimeout(1200); await t.shot('1-crossing');
    let s = await waitView(p, 'room'); await p.waitForTimeout(200); await t.shot('2-room');
    R.push([name, 'room rects', JSON.stringify(s.rects)]);
    // table by pointer/touch
    const r = s.rects.table; const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
    if (mode === 'touch') await p.touchscreen.tap(cx, cy); else await p.mouse.click(cx, cy);
    await waitView(p, 'table'); await t.shot('3a-table'); await p.waitForTimeout(1100); await t.shot('3-table');
    R.push([name, 'drawing visible', await p.isVisible('#drawing img'), 'focused', await p.evaluate(() => document.activeElement.textContent.trim())]);
    await p.click('#drawing [data-back]'); await waitView(p, 'room');
    s = await st(p); const rb = s.rects.bench;
    if (mode === 'touch') await p.touchscreen.tap((rb[0] + rb[2]) / 2, (rb[1] + rb[3]) / 2); else await p.mouse.click((rb[0] + rb[2]) / 2, (rb[1] + rb[3]) / 2);
    await waitView(p, 'bench'); await p.waitForTimeout(600); await t.shot('4-bench');
    const links = await p.$$eval('#benchwork a', as => as.map(a => a.href + ' ' + a.target + ' ' + a.rel));
    R.push([name, 'bench links', links.join(' | ')]);
    // popup check
    const [pop] = await Promise.all([p.waitForEvent('popup', { timeout: 3000 }).catch(() => null), p.click('#benchwork a >> nth=0')]);
    R.push([name, 'popup opened', !!pop, pop && pop.url()]); if (pop) await pop.close();
    await p.keyboard.press('Escape'); await waitView(p, 'room');
    // direct link
    await p.click('#direct-link'); await p.waitForTimeout(300); await t.shot('5-direct');
    R.push([name, 'direct open', await p.isVisible('#direct'), 'scroll', JSON.stringify(await scroll(p))]);
    await p.keyboard.press('Escape');
    R.push([name, 'errors', JSON.stringify(t.errs), 'requests', JSON.stringify(t.reqs.filter(u=>!u.startsWith('https://hangar.test/')))]);
    await t.c.close();
  }
  // keyboard: Enter key, Space, Tab to the spots
  for (const key of ['Enter', 'Space']) {
    const t = await page(b, { viewport: { width: 1440, height: 900 } }, 'kb' + key); const p = t.p;
    await p.waitForTimeout(400); await p.keyboard.press(key); await waitView(p, 'room');
    const f1 = await p.evaluate(() => document.activeElement.id);
    await p.keyboard.press('Enter'); await waitView(p, 'table'); await p.waitForTimeout(800);
    const f2 = await p.evaluate(() => document.activeElement.textContent.trim());
    await p.keyboard.press('Escape'); await waitView(p, 'room');
    await p.keyboard.press('Tab'); const f3 = await p.evaluate(() => document.activeElement.id);
    await p.keyboard.press('Enter'); await waitView(p, 'bench'); await p.waitForTimeout(800);
    const f4 = await p.evaluate(() => document.activeElement.textContent.trim());
    R.push(['kb ' + key, 'focus after enter', f1, 'at table', f2, 'tab', f3, 'at bench', f4, 'errors', JSON.stringify(t.errs)]);
    await t.c.close();
  }
  // keyboard: direct link reachable from the threshold
  { const t = await page(b, { viewport: { width: 1440, height: 900 } }, 'kbdirect'); const p = t.p;
    await p.waitForTimeout(300); const order=[]; for (let i=0;i<3;i++){ await p.keyboard.press('Tab'); order.push(await p.evaluate(()=>document.activeElement.id||document.activeElement.textContent)); }
    R.push(['kb tab order at threshold', order.join(' > ')]); await t.c.close(); }
  // reduced motion
  { const t = await page(b, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 'rm'); const p = t.p;
    await p.waitForTimeout(300); const t0 = Date.now(); await p.click('#enter'); const s = await st(p); 
    R.push(['reduced motion', 'view right after click', s.view, (Date.now() - t0) + 'ms']); await p.click('#spot-table', {force:true}).catch(()=>{}); const s2=await st(p); R.push(['reduced motion table', s2.view]); await t.shot('table'); await t.c.close(); }
  R.forEach(r => console.log(r.join('  ')));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
