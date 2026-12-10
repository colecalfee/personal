// Performance measurements for The Hangar (/hangar/), against its budget.
//   npm run build && python3 -m http.server 4173 --bind 127.0.0.1 --directory site
//   BASE_URL=http://127.0.0.1:4173 node tests/hangar.perf.cjs
// Prints a table and exits 1 if a budget is missed. The results on record are in
// docs/hangar-performance.md.
//
// The phone profile is Chromium emulating an iPhone (390x844 at 3x, touch) with the
// network held to slow 4G (1.6 Mbps down, 750 kbps up, 150 ms round trip) and the
// processor slowed four times. It is an emulation, not a measurement on an iPhone.
const { chromium } = require("playwright");
const fs = require("node:fs");
const zlib = require("node:zlib");

const BASE = (process.env.BASE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const BUDGET = {
  transferKB: 60,        // everything the page needs, compressed as Cloudflare serves it (Brotli)
  scriptKB: 25,          // /js/hangar.js alone, compressed
  firstDrawMs: 2000,     // throttled phone: navigation start to the first drawn frame
  readyMs: 2000,         // throttled phone: navigation start to every control wired
  longestTaskMs: 250,    // throttled phone: longest main-thread task while loading
  frameMedianMs: 8,      // throttled phone: time to draw one frame while moving, median
  frameP95Ms: 16.7,      // ... and 95th percentile (one 60 Hz frame)
  heapMB: 12,            // JavaScript heap after walking to all six things
};
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
const rows = [];
let missed = 0;
const row = (name, value, unit, budget) => {
  const over = budget != null && value > budget; if (over) missed++;
  rows.push([name, `${typeof value === "number" ? (Math.round(value * 10) / 10) : value} ${unit}`, budget == null ? "" : `${budget} ${unit}`, budget == null ? "" : over ? "MISSED" : "met"]);
};

async function tour(page, seconds) { // keep moving: glide to each thing in turn, then walk and turn with the keys
  const ids = ["bench", "scout", "nine", "doors", "sound", "computer"], t0 = Date.now();
  await page.click("#way");
  await page.waitForFunction(() => !window.__hangar.state().moving);
  await page.evaluate(() => { window.__gaps = []; let last = 0; const f = t => { if (last) window.__gaps.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); window.__f0 = window.__hangar.frameTimes().length; });
  for (const id of ids) {
    await page.evaluate(i => document.querySelector(`.tag[data-id="${i}"]`).click(), id);
    await page.waitForFunction(() => !window.__hangar.state().moving, null, { timeout: 20000 });
  }
  await page.evaluate(() => document.getElementById("way").click());
  await page.waitForFunction(() => !window.__hangar.state().moving, null, { timeout: 20000 });
  await page.evaluate(() => document.getElementById("way").click());
  await page.waitForFunction(() => !window.__hangar.state().moving, null, { timeout: 20000 });
  while (Date.now() - t0 < seconds * 1000) {
    for (const k of ["ArrowUp", "ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"]) { await page.keyboard.down(k); await page.waitForTimeout(350); await page.keyboard.up(k); }
  }
  return page.evaluate(() => ({ draw: window.__hangar.frameTimes(), gaps: window.__gaps }));
}

(async () => {
  // ---- transfer size: the files as built, compressed the way they are served
  const files = { "/hangar/ (HTML)": "site/hangar/index.html", "/js/hangar.js": "site/js/hangar.js", "/fonts/geist-mono-v6.woff2": "site/fonts/geist-mono-v6.woff2", "/favicon.svg": "site/favicon.svg" };
  let raw = 0, br = 0, gz = 0;
  for (const [name, file] of Object.entries(files)) {
    const buf = fs.readFileSync(file), isFont = file.endsWith(".woff2"); // woff2 is already compressed
    const b = isFont ? buf.length : zlib.brotliCompressSync(buf).length, g = isFont ? buf.length : zlib.gzipSync(buf, { level: 9 }).length;
    raw += buf.length; br += b; gz += g;
    row(`size ${name}`, b / 1024, "KB", name === "/js/hangar.js" ? BUDGET.scriptKB : null);
  }
  row("transfer, all files (Brotli)", br / 1024, "KB", BUDGET.transferKB);
  row("transfer, all files (gzip)", gz / 1024, "KB");
  row("uncompressed, all files", raw / 1024, "KB");

  const browser = await chromium.launch();
  // ---- requests actually made (no third party, nothing unexpected)
  {
    const page = await browser.newPage(IPHONE); const reqs = [];
    page.on("request", r => reqs.push(r.url().replace(BASE, "")));
    await page.goto(BASE + "/hangar/", { waitUntil: "networkidle" });
    row("requests on load", reqs.length, `(${reqs.join(" ")})`);
    await page.close();
  }
  // ---- throttled phone: load
  const loads = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext(IPHONE), page = await context.newPage(), cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => { window.__long = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) window.__long.push(e.duration); }).observe({ type: "longtask", buffered: true }); } catch (e) {} });
    await page.goto(BASE + "/hangar/", { waitUntil: "load" });
    await page.waitForFunction(() => performance.getEntriesByName("hangar-drawn").length > 0);
    await page.waitForTimeout(500);
    loads.push(await page.evaluate(() => ({
      fcp: (performance.getEntriesByName("first-contentful-paint")[0] || {}).startTime || 0,
      drawn: performance.getEntriesByName("hangar-drawn")[0].startTime, ready: performance.getEntriesByName("hangar-ready")[0].startTime,
      long: Math.max(0, ...window.__long),
    })));
    await context.close();
  }
  row("phone, slow 4G, 4x CPU: first contentful paint (median of 5)", q(loads.map(l => l.fcp), 0.5), "ms");
  row("phone, slow 4G, 4x CPU: first drawn frame (median of 5)", q(loads.map(l => l.drawn), 0.5), "ms", BUDGET.firstDrawMs);
  row("phone, slow 4G, 4x CPU: interactive, every control wired (median of 5)", q(loads.map(l => l.ready), 0.5), "ms", BUDGET.readyMs);
  row("phone, slow 4G, 4x CPU: first drawn frame (worst of 5)", Math.max(...loads.map(l => l.drawn)), "ms", BUDGET.firstDrawMs);
  row("phone, slow 4G, 4x CPU: longest task while loading (worst of 5)", Math.max(...loads.map(l => l.long)), "ms", BUDGET.longestTaskMs);

  // ---- frame time while moving, and memory
  for (const [name, opts, rate] of [["phone, 4x CPU", IPHONE, 4], ["desktop 1440x900 at 2x, no throttle", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, 1]]) {
    const context = await browser.newContext(opts), page = await context.newPage(), cdp = await context.newCDPSession(page);
    await page.goto(BASE + "/hangar/", { waitUntil: "networkidle" });
    await cdp.send("Performance.enable");
    const heap = async () => (await cdp.send("Performance.getMetrics")).metrics.find(m => m.name === "JSHeapUsedSize").value / 1048576;
    await cdp.send("HeapProfiler.collectGarbage"); const h0 = await heap();
    if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    const t = await tour(page, 14);
    const phone = rate > 1;
    row(`${name}: frames drawn while moving`, t.draw.length, "frames");
    row(`${name}: draw time per frame, median`, q(t.draw, 0.5), "ms", phone ? BUDGET.frameMedianMs : null);
    row(`${name}: draw time per frame, 95th percentile`, q(t.draw, 0.95), "ms", phone ? BUDGET.frameP95Ms : null);
    row(`${name}: draw time per frame, worst`, Math.max(...t.draw), "ms");
    row(`${name}: time between frames, median`, q(t.gaps, 0.5), "ms");
    row(`${name}: time between frames, 95th percentile`, q(t.gaps, 0.95), "ms");
    row(`${name}: frames later than 33 ms`, 100 * t.gaps.filter(g => g > 33.4).length / (t.gaps.length || 1), "%");
    if (rate > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    const h1 = await heap(); await cdp.send("HeapProfiler.collectGarbage"); const h2 = await heap();
    row(`${name}: JS heap on load`, h0, "MB");
    row(`${name}: JS heap after the tour`, h1, "MB", phone ? BUDGET.heapMB : null);
    row(`${name}: JS heap after the tour and a collection`, h2, "MB");
    const canvas = await page.evaluate(() => { const c = document.getElementById("drawing"); return c.width * c.height * 4 / 1048576; });
    row(`${name}: canvas backing store`, canvas, "MB");
    await context.close();
  }
  await browser.close();
  const w = [0, 1, 2, 3].map(i => Math.max(...rows.map(r => r[i].length)));
  console.log(["measurement", "value", "budget", ""].map((h, i) => h.padEnd(w[i])).join(" | "));
  for (const r of rows) console.log(r.map((c, i) => c.padEnd(w[i])).join(" | "));
  if (missed) { console.error(`\n${missed} budget(s) missed`); process.exit(1); }
  console.log("\nEvery budget met");
})().catch(e => { console.error(e); process.exit(1); });
