#!/usr/bin/env python3
"""Builds hangar-v2/dist/index.html: one self-contained file (script, style, font and the drawing inline)."""
import base64, pathlib
here = pathlib.Path(__file__).resolve().parent
root = here.parent
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
html = (here / "src/index.html").read_text()
js = (here / "src/hangar-v2.js").read_text()
html = html.replace("__FONT__", "data:font/woff2;base64," + b64(root / "src/assets/fonts/geist-mono-v6.woff2"))
html = html.replace("__DRAWING__", "data:image/jpeg;base64," + b64(here / "src/western-sketchbook-1.jpg"))
html = html.replace("__SCRIPT__", js)
out = here / "dist/index.html"
out.write_text(html)
print(out, out.stat().st_size, "bytes")
