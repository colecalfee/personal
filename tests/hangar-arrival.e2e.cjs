// Regression tests for The Hangar, Revision 002: Arrival (/hangar/arrival/).
//   npm run build && python3 -m http.server 4173 --bind 127.0.0.1 --directory site
//   BASE_URL=http://127.0.0.1:4173 node tests/hangar-arrival.e2e.cjs
// Checks, in a real browser:
//   1. it loads at 1440x900, 1280x720, 390x844 and 844x390 on the threshold: ink on the
//      sheet, one Enter control and nothing else to press, no errors, no failed requests,
//      no scrolling in either direction;
//   2. Enter works by click, tap, the Enter key and the Space bar, and the walk in ends
//      inside the room at eye level;
//   3. with reduced motion, Enter is a direct cut to the room;
//   4. the hammer: found, reached and used by mouse, by touch and by keyboard, and it
//      lands on freemangc.com (answered by a stub here); the room can be looked around;
//   5. silent: no audio is made, no media is requested;
//   6. the page is noindex, in no sitemap and linked from nowhere; Freeman really answers;
//   7. Revision 001 (/hangar/) and the rest of the site are unchanged.
const { chromium } = require("playwright");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");

const BASE = (process.env.BASE_URL || "http://127.0.0.1:4173").replace(/\/$/, "");
const SHOTS = process.env.SCREENSHOTS;
const URL_ = BASE + "/hangar/arrival/";
const FREEMAN = "https://www.freemangc.com/";
const SIZES = [
  { name: "desktop 1440x900", w: 1440, h: 900 },
  { name: "laptop 1280x720", w: 1280, h: 720 },
  { name: "iPhone 390x844", w: 390, h: 844, touch: true },
  { name: "iPhone landscape 844x390", w: 844, h: 390, touch: true },
];
const phone = (w, h) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

const failures = [], notes = [];
let checks = 0;
const ok = (cond, where, msg) => { checks++; if (!cond) failures.push(`${where}: ${msg}`); return cond; };

async function open(browser, opts, where) {
  const context = await browser.newContext(opts);
  await context.route(u => u.href.startsWith(FREEMAN), r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>Freeman</title><p>outside</p>" }));
  await context.addInitScript(() => {
    window.__audioMade = 0;
    for (const k of ["AudioContext", "webkitAudioContext"]) {
      const Real = window[k]; if (!Real) continue;
      window[k] = class extends Real { constructor(...a) { super(...a); window.__audioMade++; } };
    }
  });
  const page = await context.newPage();
  const errors = [], media = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", r => { if (!r.url().startsWith(FREEMAN)) errors.push(`failed ${r.url()}`); });
  page.on("response", r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on("request", r => { if (["media"].includes(r.resourceType()) || /\.(mp3|ogg|wav|m4a|aac|mp4|webm)(\?|$)/i.test(r.url())) media.push(r.url()); });
  const res = await page.goto(URL_, { waitUntil: "networkidle" });
  ok(res && res.status() === 200, where, `status ${res && res.status()}`);
  await page.waitForFunction(() => window.__arrival && window.__arrival.state().frames > 0);
  return { context, page, errors, media };
}
const state = page => page.evaluate(() => window.__arrival.state());
const ink = page => page.evaluate(() => {
  const c = document.getElementById("scene"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
  let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 1] < 200) n++;
  return n / (d.length / 16);
});
const inRoom = page => page.waitForFunction(() => { const s = window.__arrival.state(); return s.view === "room" && !s.busy && !s.moving; }, null, { timeout: 12000 });
const atBench = page => page.waitForFunction(() => { const s = window.__arrival.state(); return s.view === "bench" && !s.busy && !s.moving; }, null, { timeout: 12000 });
const gone = page => page.waitForURL(u => u.href.startsWith(FREEMAN), { timeout: 12000 }).then(() => true, () => false);
const centre = r => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

(async () => {
  const browser = await chromium.launch();

  // ---- 1. the threshold at four sizes
  for (const s of SIZES) {
    const where = s.name;
    const { context, page, errors, media } = await open(browser, s.touch ? phone(s.w, s.h) : { viewport: { width: s.w, height: s.h } }, where);
    await page.waitForTimeout(1300); // the Enter control fades up
    const st = await state(page);
    ok(st.view === "threshold", where, `opens on ${st.view}, not the threshold`);
    ok(st.cam.z < -5, where, "the first view is not outside the doors");
    const k = await ink(page);
    ok(k > 0.01 && k < 0.5, where, `ink on the sheet ${k.toFixed(3)}`);
    const ui = await page.evaluate(() => {
      const vis = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && +cs.opacity > 0.5 && !el.closest("[hidden]"); };
      const controls = [...document.querySelectorAll("button, a, [tabindex]")].filter(e => !e.closest("noscript") && vis(e) && !e.classList.contains("vh"));
      const b = document.getElementById("enter").getBoundingClientRect();
      const text = [...document.querySelectorAll("body *")].filter(e => e.children.length === 0 && e.textContent.trim() && vis(e) && !e.closest(".vh") && !e.closest("noscript")).map(e => e.textContent.trim());
      return { controls: controls.map(e => e.id || e.textContent.trim()), b: [b.left, b.top, b.right, b.bottom], text,
        sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight,
        robots: document.querySelector('meta[name="robots"]').content, sound: document.querySelectorAll("audio,video").length };
    });
    ok(ui.controls.length === 1 && ui.controls[0] === "enter", where, `controls on the threshold: ${ui.controls.join(", ")}`);
    ok(ui.text.length === 1 && /^enter$/i.test(ui.text[0]), where, `text on the threshold: ${ui.text.join(" | ")}`);
    ok(ui.b[2] - ui.b[0] >= 44 && ui.b[3] - ui.b[1] >= 44, where, "Enter is smaller than 44px");
    ok(ui.b[0] >= 0 && ui.b[1] >= 0 && ui.b[2] <= ui.iw && ui.b[3] <= ui.ih, where, "Enter is off the screen");
    ok(ui.sw <= ui.iw && ui.sh <= ui.ih, where, `scrolls: ${ui.sw}x${ui.sh} in ${ui.iw}x${ui.ih}`);
    ok(/noindex/.test(ui.robots), where, "not noindex");
    ok(ui.sound === 0, where, "an audio or video element exists");
    await page.mouse.wheel(0, 600); await page.waitForTimeout(100);
    ok(await page.evaluate(() => scrollY === 0 && scrollX === 0), where, "the page scrolled");
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/arrival-${s.w}x${s.h}-threshold.png` }); }
    // enter, by the means that fits the screen, and arrive
    if (s.touch) await page.tap("#enter"); else await page.click("#enter");
    await inRoom(page);
    const r = await state(page);
    ok(r.cam.z > 0 && Math.abs(r.cam.y - 1.6) < 0.02, where, `the walk in ends at ${JSON.stringify(r.cam)}`);
    ok(r.spot, where, "the workbench is not in view on arrival");
    const k2 = await ink(page);
    ok(k2 > 0.02, where, `the room is barely drawn (${k2.toFixed(3)})`);
    const ui2 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight,
      hud: [...document.querySelectorAll("body *")].filter(e => e.children.length === 0 && e.textContent.trim() && !e.closest(".vh") && !e.closest("noscript") && !e.closest("[hidden]") && e.id !== "spot" && e.getBoundingClientRect().width > 0 && getComputedStyle(e).opacity !== "0").map(e => e.textContent.trim()) }));
    ok(ui2.sw <= ui2.iw && ui2.sh <= ui2.ih, where, "scrolls inside the room");
    ok(!ui2.hud.length, where, `text over the room: ${ui2.hud.join(" | ")}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/arrival-${s.w}x${s.h}-room.png` });
    ok(!errors.length, where, errors.join("; "));
    ok(!media.length && (await page.evaluate(() => window.__audioMade)) === 0, where, "sound was made or requested");
    await context.close();
  }

  // ---- 2 and 4. each way in, and each way to the hammer
  const WAYS = [
    { how: "mouse", opts: { viewport: { width: 1440, height: 900 } } },
    { how: "touch", opts: phone(390, 844) },
    { how: "Enter key", opts: { viewport: { width: 1280, height: 720 } } },
    { how: "Space bar", opts: { viewport: { width: 1280, height: 720 } } },
    { how: "Tab then Enter", opts: { viewport: { width: 1440, height: 900 } } },
  ];
  for (const w of WAYS) {
    const where = `in by ${w.how}`;
    const { context, page, errors, media } = await open(browser, w.opts, where);
    await page.waitForTimeout(400);
    if (w.how === "mouse") await page.click("#enter");
    else if (w.how === "touch") await page.tap("#enter");
    else if (w.how === "Enter key") await page.keyboard.press("Enter");
    else if (w.how === "Space bar") await page.keyboard.press(" ");
    else { await page.keyboard.press("Tab"); ok(await page.evaluate(() => document.activeElement.id === "enter"), where, "Tab does not reach Enter first"); await page.keyboard.press("Enter"); }
    const crossing = await state(page);
    ok(crossing.view === "crossing" || crossing.view === "room", where, `Enter did nothing (${crossing.view})`);
    await inRoom(page);
    const st = await state(page);
    ok(st.spot, where, "the workbench is not in view on arrival");
    const keyboard = /key|bar|Tab/.test(w.how);
    if (keyboard) {
      ok(await page.evaluate(() => document.activeElement.id === "spot"), where, "focus does not move into the room");
      ok(/workbench/i.test(await page.evaluate(() => document.activeElement.textContent)), where, "the focused control does not name the workbench");
      await page.keyboard.press("ArrowLeft"); await page.waitForTimeout(500);
      ok((await state(page)).cam.yaw < st.cam.yaw - 0.1, where, "the left arrow does not turn the view");
      await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
      await page.keyboard.press("Enter");
      await atBench(page);
      ok(/hammer/i.test(await page.evaluate(() => document.activeElement.textContent)), where, "at the bench, focus is not on the hammer");
      ok(/Freeman/i.test(await page.evaluate(() => document.activeElement.textContent)), where, "the hammer's control does not say where it goes");
      await page.keyboard.press("Escape"); await inRoom(page);
      await page.keyboard.press("Enter"); await atBench(page);
      await page.keyboard.press("Enter");
    } else {
      // look around first: dragging turns the view and does not set anything off
      const y0 = st.cam.yaw;
      if (w.how === "mouse") { await page.mouse.move(700, 600); await page.mouse.down(); await page.mouse.move(500, 600, { steps: 8 }); await page.mouse.up(); }
      else {
        const cdp = await context.newCDPSession(page);
        const pts = x => [{ x, y: 600 }];
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(200) });
        for (let x = 210; x <= 300; x += 15) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(x) });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      await page.waitForTimeout(150);
      const s1 = await state(page);
      ok(Math.abs(s1.cam.yaw - y0) > 0.05, where, "dragging does not look around");
      ok(s1.view === "room", where, `a drag set something off (${s1.view})`);
      // back to the arrival view, then find the bench
      await page.evaluate(y => window.__arrival.look(((window.__arrival.state().cam.yaw - y) * window.__arrival.state().cam.f), 0), y0);
      const s2 = await state(page);
      ok(s2.spot, where, "the workbench went out of view");
      if (w.how === "mouse") {
        const [x, y] = centre(s2.spot);
        await page.mouse.move(x, y);
        ok(await page.evaluate(() => getComputedStyle(document.getElementById("scene")).cursor === "pointer"), where, "no cursor change over the workbench");
        await page.mouse.click(x, y);
      } else await page.tap("#scene", { position: { x: centre(s2.spot)[0], y: centre(s2.spot)[1] } });
      await atBench(page);
      const b = await state(page);
      ok(b.spot, where, "the hammer is not in view at the bench");
      const [hx, hy] = centre(b.spot);
      if (w.how === "mouse") { await page.mouse.move(hx, hy); ok(await page.evaluate(() => getComputedStyle(document.getElementById("scene")).cursor === "grab"), where, "no cursor change over the hammer"); await page.mouse.click(hx, hy); }
      else await page.tap("#scene", { position: { x: hx, y: hy } });
    }
    const lifted = await state(page);
    ok(lifted.view === "lifting" || lifted.view === "gone", where, `the hammer did not lift (${lifted.view})`);
    ok(await gone(page), where, `did not land on Freeman (at ${page.url()})`);
    ok(page.url().startsWith(FREEMAN), where, `landed on ${page.url()}`);
    if (SHOTS && w.how === "mouse") notes.push("hammer by mouse: landed on " + page.url());
    ok(!errors.length, where, errors.join("; "));
    ok(!media.length, where, "media was requested");
    await context.close();
  }

  // ---- 3. reduced motion: a direct cut, and everything still works
  for (const how of ["mouse", "touch", "keyboard"]) {
    const where = `reduced motion, ${how}`;
    const base = how === "touch" ? phone(390, 844) : { viewport: { width: 1440, height: 900 } };
    const { context, page, errors } = await open(browser, { ...base, reducedMotion: "reduce" }, where);
    ok((await state(page)).still, where, "the page does not see reduced motion");
    const f0 = (await state(page)).frames;
    if (how === "mouse") await page.click("#enter"); else if (how === "touch") await page.tap("#enter"); else await page.keyboard.press("Enter");
    const s = await state(page);
    ok(s.view === "room", where, `not a direct cut: ${s.view} straight after Enter`);
    ok(s.cam.z > 0, where, "not inside straight after Enter");
    ok(s.frames - f0 <= 2, where, `${s.frames - f0} frames drawn for the cut`);
    await page.waitForTimeout(300);
    ok((await state(page)).frames - s.frames <= 1, where, "the room keeps redrawing while still");
    if (how === "keyboard") { await page.keyboard.press("Enter"); }
    else { const c = centre(s.spot); if (how === "touch") await page.tap("#scene", { position: { x: c[0], y: c[1] } }); else await page.mouse.click(c[0], c[1]); }
    const b = await state(page);
    ok(b.view === "bench", where, `walking to the bench is not a cut (${b.view})`);
    if (how === "keyboard") await page.keyboard.press("Enter");
    else { const c = centre(b.spot); if (how === "touch") await page.tap("#scene", { position: { x: c[0], y: c[1] } }); else await page.mouse.click(c[0], c[1]); }
    ok(await gone(page), where, "the hammer does not lead to Freeman");
    ok(!errors.length, where, errors.join("; "));
    await context.close();
  }

  // ---- back from Freeman: the hammer is on the bench again
  {
    const where = "back button";
    const { context, page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } }, where);
    await page.keyboard.press("Enter"); await inRoom(page);
    await page.keyboard.press("Enter"); await atBench(page);
    await page.keyboard.press("Enter");
    ok(await gone(page), where, "did not leave");
    await page.goBack();
    await page.waitForFunction(() => window.__arrival && window.__arrival.state().frames > 0);
    const s = await state(page);
    ok(s.view === "threshold" || s.view === "bench", where, `came back to ${s.view}`);
    ok(s.flood === 0, where, "came back to a blank sheet");
    ok(!errors.length, where, errors.join("; "));
    await context.close();
  }

  // ---- 6. noindex, no sitemap, no links; the address is the expected one, and it answers
  {
    const where = "addresses";
    const html = fs.readFileSync("site/hangar/arrival/index.html", "utf8"), js = fs.readFileSync("site/js/hangar-arrival.js", "utf8");
    const found = [...new Set([...(html + js.replace(/\/\/.*$/gm, "")).matchAll(/https?:\/\/[^\s"'<>)]+/g)].map(m => m[0]))].filter(u => !/^https:\/\/colecalfee\.com\//.test(u));
    ok(found.length === 1 && found[0] === FREEMAN, where, `outside addresses on the page: ${found.join(", ")}`);
    ok(/<meta name="robots" content="noindex/.test(html), where, "the page is not noindex");
    ok(!/cirrus|porsche|scout|911/i.test(html + js.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")), where, "a car or the aircraft is named on the page");
    ok(!/<audio|new Audio|AudioContext/.test(html + js), where, "the page can make sound");
    ok(!fs.readFileSync("site/sitemap.xml", "utf8").includes("hangar"), where, "the Hangar is in the sitemap");
    const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith(".html") || e.name.endsWith(".xml") ? [`${d}/${e.name}`] : []);
    const linking = walk("site").filter(f => f !== "site/hangar/arrival/index.html" && fs.readFileSync(f, "utf8").includes("hangar/arrival"));
    ok(!linking.length, where, `linked from ${linking.join(", ")}`);
    let status = 0, err = "";
    try { const r = await fetch(FREEMAN, { redirect: "follow", signal: AbortSignal.timeout(20000) }); status = r.status; } catch (e) { err = String(e.cause && e.cause.code || e.message || e); }
    if (status) { ok(status < 400, where, `${FREEMAN} answered ${status}`); notes.push(`${FREEMAN} answered ${status}`); }
    else if (process.env.CI || process.env.REQUIRE_DESTINATIONS) ok(false, where, `${FREEMAN} could not be reached (${err})`);
    else notes.push(`UNVERIFIED: ${FREEMAN} could not be reached from this network (${err})`);
  }

  // ---- 7. Revision 001 and the rest of the site are unchanged
  {
    const where = "unchanged";
    const page = await browser.newPage();
    const res = await page.goto(BASE + "/hangar/", { waitUntil: "load" });
    ok(res && res.status() === 200, where, `/hangar/ answered ${res && res.status()}`);
    await page.waitForFunction(() => window.__hangar && window.__hangar.state().frames > 0, null, { timeout: 10000 }).catch(() => ok(false, where, "Revision 001 does not draw"));
    for (const u of ["/", "/index/", "/info/", "/prints/"]) {
      const r = await page.goto(BASE + u, { waitUntil: "domcontentloaded" });
      ok(r && r.status() === 200, where, `${u} answered ${r && r.status()}`);
      ok(!(await page.content()).includes("hangar"), where, `${u} mentions the Hangar`);
    }
    await page.close();
    const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
    try {
      const r1 = process.env.HANGAR_001 || "origin/claude/the-hangar";
      const touched = git("diff", "--name-only", `${r1}...HEAD`, "--", "src/hangar/index.njk", "src/assets/js/hangar.js", "site/hangar/index.html", "site/js/hangar.js");
      ok(!touched, where, `Revision 001 changed: ${touched}`);
      const base = process.env.HANGAR_BASE || "origin/main";
      const changed = git("diff", "--name-only", `${base}...HEAD`, "--", "src", "site", "functions", "lib", "eleventy.config.js").split("\n").filter(Boolean);
      const allowed = new Set(["src/hangar/index.njk", "src/assets/js/hangar.js", "site/hangar/index.html", "site/js/hangar.js",
        "src/hangar/arrival/index.njk", "src/assets/js/hangar-arrival.js", "site/hangar/arrival/index.html", "site/js/hangar-arrival.js"]);
      const extra = changed.filter(f => !allowed.has(f));
      ok(!extra.length, where, `this branch changes other files: ${extra.join(", ")}`);
      notes.push(`against ${base}, the site differs only by: ${changed.join(", ")}`);
    } catch (e) { notes.push("UNVERIFIED: could not compare with git (" + String(e.message).split("\n")[0] + ")"); }
  }

  await browser.close();
  for (const n of notes) console.log("note: " + n);
  if (failures.length) { console.error(`\n${failures.length} of ${checks} Arrival checks failed:`); for (const f of failures) console.error("  " + f); process.exit(1); }
  console.log(`The Hangar, Arrival: ${checks} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
