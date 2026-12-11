# Hangar V2 — the architectural cut (C-0043)

One self-contained file: `dist/index.html` (script, style, the Geist Mono font and the drawing inline; no requests).
Built from `src/` with `python3 hangar-v2/build.py`; tested with `node hangar-v2/test.cjs` (Chromium, served
under the Studio Control edition's sandbox + CSP header). Nothing here is under `src/` of the site, so the
Eleventy build and colecalfee.com are untouched and the branch preview does not publish it.

- Threshold: Revision 002's apron and doors, one Enter (click, tap, Enter, Space). The word goes, a held
  breath of 0.65 s, then the 3.5 s walk in at 1.6 m. Reduced motion: a direct cut.
- Inside: daylight across the floor, the empty bay, the covered cars; at the back a drafting table (sheet
  taped down, pencil left on it, clamp lamp still on, stool pushed back) and the workbench under its lamp
  (mug, Freeman folder, a crate marked Tangerine). Dust drifts in the door light (not with reduced motion).
- Two interactions, both real buttons over the drawn objects:
  1. The drafting table: walk up, the sheet opens — Western sketchbook I, from /work/drawings/ on colecalfee.com.
  2. The bench: walk up, find Freeman General Contracting (freemangc.com) and Tangerine (ex-tangerina.com).
- "Go to the work", always there, bottom right: a plain list of the same work, no room.
- All outbound links open in a new tab (target=_blank rel=noopener).
