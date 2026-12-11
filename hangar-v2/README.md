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

## For the review

**The idea.** A threshold you choose to cross, then a room somebody has just stepped out of. You don't tour
a showroom. You arrive at eye level in a drawn hangar where the work is still on the table: the pencil is
down mid-line and the lamps are still on. The two things you can do are the two things you would do there:
lean over the drawing, or look at what's on the bench.

**How it differs from the references.** Roy Blair's site gives the principle of one deliberate click that
leads into a living world. His world is an isometric diagram full of figures, icons and sound, seen from
above. This room is silent, seen at a person's height, drawn in one ink, and holds nothing invented: the
only artwork is Cole's published drawing, and the only other work is the two live sites. Ben South,
Gestalt and teenage.engineering were not consulted (no time, and their hosts are likely blocked here).

**Recordings.** `shots/hangar-v2-desktop-arrival-to-drawing.webm` and
`shots/hangar-v2-iphone13-arrival-to-bench.webm`, made in headless Chromium under the edition's sandbox
and CSP header.

**Limitations and known defects.**
- Never seen in WebKit or on a real iPhone. The phone frame rate is unmeasured; the hatching was the
  costly part in Revision 002.
- Tangerine has no published work to show, so the bench offers a link and a stencilled crate.
- The pegboard and the hangar section pinned above the bench come from Revision 002; they are not Cole's work.
- The desktop room view now stands closer in, so the near covered car no longer cuts the frame.

**What next.** Look at it on a real iPhone first. Then let the table hold more than one drawing, as a
stack you leaf through from the published Drawings page. Give Tangerine real published work before it
gets an object of its own.
