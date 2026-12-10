// Regression tests for The Hangar (/hangar/).
//   npm run build && python3 -m http.server 4173 --bind 127.0.0.1 --directory site
//   BASE_URL=http://127.0.0.1:4173 node tests/hangar.e2e.cjs
// Checks, in a real browser:
//   1. it loads at desktop, tablet and iPhone sizes with ink on the sheet, no errors,
//      no scrolling in either direction and every control at least 44px;
//   2. sound is off, and no audio exists, until the visitor turns it on;
//   3. each of the six things works by mouse, by touch and by keyboard, and leads
//      where it should (the outside addresses are answered by a stub here);
//   4. the drawing itself answers: tap a thing, tap the floor, drag, pinch, arrow keys;
//   5. reduced motion gives a still sheet on which everything still works;
//   6. the outside addresses really answer (skipped with a warning where the
//      network is closed, unless CI is set, where it is a failure);
//   7. the rest of the site is untouched.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const BASE = (process.env.BASE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const SHOTS = process.env.SCREENSHOTS;
const URL_ = BASE + "/hangar/";
// Emberwing has no working public address yet (its README's address answers 404), so the
// doors open and close inside the room. When LINKS.doors is set in hangar.js, add it here.
const OUT = { bench: "https://www.freemangc.com/", computer: "https://ex-tangerina.com/" };
const ORDER = ["bench", "scout", "nine", "doors", "sound", "computer"];
const SIZES = [
  { name: "desktop 1440x900", w: 1440, h: 900 },
  { name: "laptop 1280x720", w: 1280, h: 720 },
  { name: "iPad 768x1024", w: 768, h: 1024, touch: true },
  { name: "iPhone 390x844", w: 390, h: 844, touch: true },
  { name: "iPhone SE 375x667", w: 375, h: 667, touch: true },
  { name: "iPhone Pro Max 430x932", w: 430, h: 932, touch: true },
  { name: "iPhone landscape 844x390", w: 844, h: 390, touch: true },
];
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" };

const failures = [], notes = [];
let checks = 0;
const ok = (cond, where, msg) => { checks++; if (!cond) failures.push(`${where}: ${msg}`); return cond; };

async function open(browser, opts, where) {
  const context = await browser.newContext(opts);
  // The three outside addresses are answered here, so the test never depends on them.
  await context.route(u => Object.values(OUT).some(o => u.href.startsWith(o)), r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>outside</title><p>outside</p>" }));
  await context.addInitScript(() => {
    window.__audioMade = 0;
    for (const k of ["AudioContext", "webkitAudioContext"]) {
      const Real = window[k]; if (!Real) continue;
      window[k] = class extends Real { constructor(...a) { super(...a); window.__audioMade++; } };
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", r => errors.push(`failed ${r.url()}`));
  page.on("response", r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  const res = await page.goto(URL_, { waitUntil: "networkidle" });
  ok(res && res.status() === 200, where, `status ${res && res.status()}`);
  await page.waitForFunction(() => window.__hangar && window.__hangar.state().frames > 0);
  return { context, page, errors };
}
const state = page => page.evaluate(() => window.__hangar.state());
const settled = page => page.waitForFunction(() => { const s = window.__hangar.state(); return !s.moving && !s.busy; }, null, { timeout: 10000 });
const ink = page => page.evaluate(() => { // how much of the sheet carries a line
  const c = document.getElementById("drawing"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] < 200) n++;
  return n / (d.length / 16);
});
async function press(page, how, selector) {
  if (how === "touch") await page.tap(selector);
  else if (how === "keyboard") { await page.focus(selector); await page.keyboard.press("Enter"); }
  else await page.click(selector);
}

// What each thing must do once you are standing at it. Returns after checking.
async function useThing(page, id, how, where) {
  const s0 = await state(page);
  ok(s0.view === id, where, `standing at ${s0.view}, not ${id}`);
  if (OUT[id]) {
    const href = await page.getAttribute("#act-link", "href");
    ok(href === OUT[id], where, `leads to ${href}, not ${OUT[id]}`);
    await Promise.all([page.waitForURL(OUT[id], { timeout: 8000, waitUntil: "load" }).catch(() => {}), press(page, how, "#act-link")]);
    if (!ok(page.url() === OUT[id], where, `ended at ${page.url()}, not ${OUT[id]}`)) return;
    await page.goBack({ waitUntil: "load" });
    await page.waitForFunction(() => window.__hangar && window.__hangar.state().frames > 0);
    const back = await state(page);
    ok(back.hammer === 0 && back.awake === 0 && back.door < 0.5, where, "did not reset after coming back");
  } else if (id === "doors") { // no address yet: they open, they close, and you stay in the room
    ok(await page.isHidden("#act-link"), where, "the doors link somewhere that is not a known destination");
    await press(page, how, "#act-btn"); await settled(page);
    let s1 = await state(page);
    ok(s1.door === 1 && /open/i.test(await page.textContent("#note-p")) && /close/i.test(await page.textContent("#act-btn")), where, `the doors did not open (${s1.door})`);
    await press(page, how, "#act-btn"); await settled(page);
    s1 = await state(page);
    ok(s1.door < 0.5 && /open/i.test(await page.textContent("#act-btn")), where, `the doors did not close (${s1.door})`);
    ok(page.url() === URL_ && s1.view === "doors", where, "left the doors");
  } else if (id === "sound") {
    ok(await page.getAttribute("#act-btn", "aria-pressed") === "false", where, "sound control does not say off");
    await press(page, how, "#act-btn");
    await page.waitForTimeout(700);
    const on = await page.evaluate(() => [window.__hangar.state().sound, window.__hangar.audio(), window.__audioMade]);
    ok(on[0] === true && on[2] === 1, where, `sound did not turn on (${JSON.stringify(on)})`);
    ok(on[1] && on[1].state === "running" && on[1].gain > 0, where, `room tone is not audible (${JSON.stringify(on[1])})`);
    ok(await page.getAttribute("#act-btn", "aria-pressed") === "true", where, "sound control does not say on");
    await press(page, how, "#act-btn");
    await page.waitForTimeout(900);
    const off = await page.evaluate(() => [window.__hangar.state().sound, window.__hangar.audio()]);
    ok(off[0] === false && off[1].gain < 0.01, where, `sound did not turn off (${JSON.stringify(off)})`);
  } else { // a covered vehicle: it answers, it stays covered, it leads nowhere
    const before = await page.textContent("#note-p"), f0 = s0.frames;
    ok(await page.isHidden("#act-link"), where, "a covered vehicle must not link anywhere");
    await press(page, how, "#act-btn");
    await page.waitForTimeout(400);
    const after = await page.textContent("#note-p"), s1 = await state(page);
    ok(after !== before && /cover/i.test(after), where, `the cover did not answer ("${before}" -> "${after}")`);
    ok(s1.view === id, where, "left the vehicle");
    if (!s1.still) ok(s1.frames > f0 + 5, where, "the cloth did not move");
    ok(page.url() === URL_, where, `went to ${page.url()}`);
  }
}

(async () => {
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });

  // ---- 1. loads at every size
  for (const size of SIZES) {
    const where = `load @ ${size.name}`;
    const { context, page, errors } = await open(browser, { viewport: { width: size.w, height: size.h }, hasTouch: !!size.touch, isMobile: !!size.touch && size.w < 800 }, where);
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const de = document.documentElement, vis = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
      const controls = [...document.querySelectorAll("a, button")].filter(vis).map(el => { const b = el.getBoundingClientRect(); return { t: (el.getAttribute("aria-label") || el.textContent).trim().slice(0, 28), w: b.width, h: b.height, x0: b.left, x1: b.right, y0: b.top, y1: b.bottom }; });
      return { sx: de.scrollWidth - innerWidth, sy: de.scrollHeight - innerHeight, bx: document.body.scrollWidth - innerWidth, controls, tags: document.querySelectorAll("#tags .tag").length, h1: document.querySelectorAll("h1").length,
        state: window.__hangar.state(), made: window.__audioMade, title: document.title, robots: (document.querySelector('meta[name="robots"]') || {}).content, og: ["og:title", "og:description", "og:image", "og:url"].filter(p => !document.querySelector(`meta[property="${p}"]`)) };
    });
    ok(r.sx <= 0 && r.bx <= 0, where, `scrolls sideways by ${Math.max(r.sx, r.bx)}px`);
    ok(r.sy <= 0, where, `scrolls down by ${r.sy}px`);
    ok(r.tags === 6, where, `${r.tags} keynotes, not 6`);
    ok(r.h1 === 1, where, `${r.h1} h1 elements`);
    ok(r.state.view === "section" && !r.state.moving, where, `opens on ${r.state.view}`);
    ok(r.state.sound === false && r.made === 0, where, "sound is not off by default");
    ok(!r.og.length, where, `missing ${r.og.join(", ")}`);
    ok(r.robots === "noindex", where, "the review route must stay out of search");
    for (const c of r.controls) {
      ok(c.w >= 44 && c.h >= 44, where, `"${c.t}" is ${Math.round(c.w)}x${Math.round(c.h)}, under 44px`);
      ok(c.x0 >= -1 && c.x1 <= size.w + 1 && c.y0 >= -1 && c.y1 <= size.h + 1, where, `"${c.t}" is off the sheet`);
    }
    // keynotes must not sit on top of one another
    const t = r.controls.filter(c => /^0[1-6]/.test(c.t));
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
      const ox = Math.min(t[i].x1, t[j].x1) - Math.max(t[i].x0, t[j].x0), oy = Math.min(t[i].y1, t[j].y1) - Math.max(t[i].y0, t[j].y0);
      ok(!(ox > 6 && oy > 6), where, `keynotes ${t[i].t} and ${t[j].t} overlap`);
    }
    const drawn = await ink(page);
    ok(drawn > 0.01, where, `the sheet is almost blank (${(drawn * 100).toFixed(2)}% ink)`);
    await page.click("#way"); await settled(page);
    ok((await state(page)).view === "inside", where, "Step inside did not go in");
    ok((await ink(page)) > 0.01, where, "nothing drawn inside");
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `hangar-inside-${size.w}.png`) }); }
    await page.click("#way"); await settled(page);
    ok((await state(page)).view === "section", where, "Step back did not come out");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `hangar-section-${size.w}.png`) });
    ok(!errors.length, where, errors.join("; "));
    await context.close();
  }

  // ---- 2 and 3. the six things, by mouse, touch and keyboard
  for (const how of ["mouse", "touch", "keyboard"]) {
    const opts = how === "touch" ? IPHONE : { viewport: { width: 1440, height: 900 } };
    const { context, page, errors } = await open(browser, opts, how);
    for (const id of ORDER) {
      const where = `${id} by ${how}`, tag = `.tag[data-id="${id}"]`;
      if (how === "keyboard") { // reach the keynote with Tab alone, as a keyboard user would
        await page.evaluate(() => document.activeElement && document.activeElement.blur());
        let found = false;
        for (let i = 0; i < 12 && !found; i++) { await page.keyboard.press("Tab"); found = await page.evaluate(sel => document.activeElement === document.querySelector(sel), tag); }
        ok(found, where, "cannot be reached with Tab");
        await page.keyboard.press("Enter");
      } else await press(page, how, tag);
      await settled(page);
      ok(await page.getAttribute(tag, "aria-current") === "true", where, "keynote is not marked current");
      if (how === "keyboard") ok(await page.evaluate(() => ["act-link", "act-btn"].includes(document.activeElement.id)), where, "focus did not move to the action");
      const p = await page.evaluate(i => window.__hangar.where(i), id);
      ok(p.depth > 0 && p.x > 0 && p.x < opts.viewport.width && p.y > 0 && p.y < opts.viewport.height, where, `the thing is not in view (${JSON.stringify(p)})`);
      if (SHOTS && how !== "keyboard") await page.screenshot({ path: path.join(SHOTS, `hangar-${id}-${opts.viewport.width}.png`) });
      await useThing(page, id, how, where);
      if ((await state(page)).view !== "section") { // (coming back from an outside address reloads the section)
        if (how === "keyboard") await page.keyboard.press("Escape"); else await press(page, how, "#way");
      }
      await settled(page);
      ok((await state(page)).view === "section", where, "could not step back out");
    }
    ok(!errors.length, how, errors.join("; "));
    await context.close();
  }

  // ---- 4. the drawing itself answers: mouse on desktop, fingers on a phone
  for (const how of ["mouse", "touch"]) {
    const where = `drawing by ${how}`, opts = how === "touch" ? IPHONE : { viewport: { width: 1440, height: 900 } };
    const { context, page, errors } = await open(browser, opts, where);
    const cdp = await context.newCDPSession(page);
    const at = (x, y) => how === "touch" ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
    const drag = async (x0, y0, x1, y1) => {
      if (how === "mouse") { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); return; }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0, id: 1 }] });
      for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x0 + (x1 - x0) * i / 6, y: y0 + (y1 - y0) * i / 6, id: 1 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const W = opts.viewport.width, H = opts.viewport.height;
    // drag the section: the sheet shifts, and you stay outside
    let a = await state(page); await drag(W / 2, H * 0.55, W / 2 + 90, H * 0.55); let b = await state(page);
    ok(b.view === "section" && Math.abs(b.cam.x - a.cam.x) > 0.5, where, "dragging the section did nothing");
    // tap the floor: walk in to that spot
    let p = await page.evaluate(() => window.__hangar.floor(-1.5, 14)); await at(p.x, p.y); await settled(page); b = await state(page);
    ok(b.view === "inside" && b.cam.z < 20, where, `tapping the floor did not walk in (${JSON.stringify(b.cam)})`);
    // drag inside: look around
    a = await state(page); await drag(W / 2, H / 2, W / 2 - 80, H / 2); b = await state(page);
    ok(Math.abs(b.cam.yaw - a.cam.yaw) > 0.05, where, "dragging inside did not turn the view");
    // tap a thing on the drawing: go to it; tap it again: it answers
    await page.click("#way"); await settled(page);
    p = await page.evaluate(() => window.__hangar.where("scout")); await at(p.x, p.y); await settled(page);
    ok((await state(page)).view === "scout", where, "tapping the Scout on the drawing did not go to it");
    const before = await page.textContent("#note-p");
    p = await page.evaluate(() => window.__hangar.where("scout")); await at(p.x, p.y); await page.waitForTimeout(300);
    ok((await page.textContent("#note-p")) !== before, where, "tapping the cover on the drawing did nothing");
    await settled(page); await page.waitForTimeout(200);
    // tapping the hammer's bench twice leads to Freeman
    p = await page.evaluate(() => window.__hangar.where("bench"));
    await page.click('.tag[data-id="bench"]'); await settled(page);
    p = await page.evaluate(() => window.__hangar.where("bench"));
    await Promise.all([page.waitForURL(OUT.bench, { timeout: 8000 }).catch(() => {}), at(p.x, p.y)]);
    ok(page.url() === OUT.bench, where, `tapping the bench on the drawing ended at ${page.url()}`);
    await page.goBack({ waitUntil: "load" }); await page.waitForFunction(() => window.__hangar && window.__hangar.state().frames > 0);
    if (how === "touch") { // two fingers apart: move in
      await page.click("#way"); await settled(page); a = await state(page);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y: 400, id: 1 }, { x: 240, y: 400, id: 2 }] });
      for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150 - i * 8, y: 400, id: 1 }, { x: 240 + i * 8, y: 400, id: 2 }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      b = await state(page);
      ok(b.cam.z < a.cam.z - 0.5, where, `pinching did not move in (${a.cam.z} -> ${b.cam.z})`);
    } else { // arrow keys and the wheel
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await page.keyboard.down("ArrowUp"); await page.waitForTimeout(300); await page.keyboard.up("ArrowUp"); await settled(page);
      b = await state(page); ok(b.view === "inside", where, "ArrowUp did not step inside");
      a = await state(page); await page.keyboard.down("ArrowUp"); await page.waitForTimeout(500); await page.keyboard.up("ArrowUp"); b = await state(page);
      ok(b.cam.z < a.cam.z - 0.5, where, "ArrowUp did not walk forward");
      a = b; await page.keyboard.down("ArrowLeft"); await page.waitForTimeout(400); await page.keyboard.up("ArrowLeft"); b = await state(page);
      ok(b.cam.yaw > a.cam.yaw + 0.2, where, "ArrowLeft did not turn");
      a = b; await page.mouse.move(W / 2, H / 2); await page.mouse.wheel(0, 200); await page.waitForTimeout(150); b = await state(page);
      ok(Math.hypot(b.cam.x - a.cam.x, b.cam.z - a.cam.z) > 0.5, where, "the wheel did not move");
      await page.keyboard.press("Escape"); await settled(page);
      ok((await state(page)).view === "section", where, "Escape did not step back");
    }
    const sc = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, scrollX, scrollY]);
    ok(sc[0] <= 0 && sc[1] === 0 && sc[2] === 0, where, `the page moved (${sc})`);
    ok(!errors.length, where, errors.join("; "));
    await context.close();
  }

  // ---- 5. reduced motion: a still sheet, fully usable
  for (const how of ["mouse", "touch", "keyboard"]) {
    const base = how === "touch" ? IPHONE : { viewport: { width: 1440, height: 900 } };
    const { context, page, errors } = await open(browser, { ...base, reducedMotion: "reduce" }, `still, ${how}`);
    const s = await state(page);
    ok(s.still === true, `still, ${how}`, "reduced motion was not honoured");
    await page.waitForTimeout(600);
    ok((await state(page)).frames - s.frames <= 1, `still, ${how}`, "the sheet keeps redrawing with reduced motion");
    for (const id of ORDER) {
      const where = `still, ${id} by ${how}`;
      await press(page, how, `.tag[data-id="${id}"]`);
      const now = await state(page);
      ok(now.view === id && !now.moving, where, "did not arrive at once");
      ok((await ink(page)) > 0.01, where, "nothing drawn");
      await useThing(page, id, how, where);
      if ((await state(page)).view !== "section") await press(page, how, "#way");
      ok((await state(page)).view === "section", where, "could not step back");
    }
    ok(!errors.length, `still, ${how}`, errors.join("; "));
    await context.close();
  }

  // ---- 6. the outside addresses on the page are the expected ones, and they answer
  {
    const html = fs.readFileSync("site/hangar/index.html", "utf8"), js = fs.readFileSync("site/js/hangar.js", "utf8");
    const found = [...new Set([...(html + js.replace(/\/\/.*$/gm, "")).matchAll(/https?:\/\/[^\s"'<>)]+/g)].map(m => m[0]))].filter(u => !/^https:\/\/colecalfee\.com\//.test(u));
    for (const u of found) ok(Object.values(OUT).includes(u), "addresses", `${u} is not a known destination`);
    for (const u of Object.values(OUT)) ok(found.includes(u), "addresses", `${u} is missing from the page`);
    ok(!/scout[^"']*\.(com|org)|porsche/i.test(html + js.replace(/\/\/.*$/gm, "")), "addresses", "a covered vehicle is explained or linked");
    for (const [id, u] of Object.entries(OUT)) {
      let status = 0, err = "";
      try { const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(20000) }); status = r.status; } catch (e) { err = String(e.cause && e.cause.code || e.message || e); }
      if (status) ok(status < 400, `destination ${id}`, `${u} answered ${status}`);
      else if (process.env.CI || process.env.REQUIRE_DESTINATIONS) ok(false, `destination ${id}`, `${u} could not be reached (${err})`);
      else notes.push(`UNVERIFIED destination ${id}: ${u} could not be reached from this network (${err})`);
      if (status && status < 400) notes.push(`destination ${id}: ${u} answered ${status}`);
    }
    // Not shipped, only reported: addresses Emberwing might live at, for Cole's decision.
    for (const u of ["https://colemanvii.github.io/emberwing/", "https://colecalfee.github.io/emberwing/", "https://ex-tangerina.com/emberwing/"]) {
      try { const r = await fetch(u, { redirect: "follow", signal: AbortSignal.timeout(20000) }); notes.push(`Emberwing candidate (not linked): ${u} answered ${r.status}`); } catch (e) { notes.push(`Emberwing candidate (not linked): ${u} could not be reached`); }
    }
  }

  // ---- 7. the rest of the site is untouched
  {
    const where = "existing routes";
    const page = await browser.newPage();
    for (const u of ["/", "/index/", "/info/", "/prints/"]) {
      const res = await page.goto(BASE + u, { waitUntil: "domcontentloaded" });
      ok(res && res.status() === 200, where, `${u} answered ${res && res.status()}`);
      ok(!(await page.content()).includes("hangar"), where, `${u} mentions the Hangar: the existing site must not change before review`);
    }
    ok(!fs.readFileSync("site/sitemap.xml", "utf8").includes("hangar"), where, "the Hangar is in the sitemap before review");
    await page.close();
    // Against main, this branch may add the Hangar and nothing else under src/ and site/.
    try {
      const base = process.env.HANGAR_BASE || "origin/main";
      const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`, "--", "src", "site", "functions", "lib", "eleventy.config.js"], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
      const allowed = new Set(["src/hangar/index.njk", "src/assets/js/hangar.js", "site/hangar/index.html", "site/js/hangar.js",
        // Revision 002 (/hangar/arrival/) sits beside it on its own route
        "src/hangar/arrival/index.njk", "src/assets/js/hangar-arrival.js", "site/hangar/arrival/index.html", "site/js/hangar-arrival.js"]);
      const extra = changed.filter(f => !allowed.has(f));
      ok(!extra.length, where, `this branch changes existing files: ${extra.join(", ")}`);
      notes.push(`against ${base}, the built site differs only by: ${changed.join(", ") || "(nothing)"}`);
    } catch (e) { notes.push("UNVERIFIED: could not compare with main (no git history here)"); }
  }

  await browser.close();
  for (const n of notes) console.log("note: " + n);
  if (failures.length) { console.error(`\n${failures.length} of ${checks} Hangar checks failed:`); for (const f of failures) console.error("  " + f); process.exit(1); }
  console.log(`The Hangar: ${checks} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
