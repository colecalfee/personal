/* The Hangar, Revision 002: Arrival (/hangar/arrival/).

   The page opens outside, on the apron, in front of the hangar's doors. One
   control: Enter. Through it the visitor walks in at eye level (1.6 m) and
   stands inside a full-size room: daylight through the gap in the doors and the
   roof lights, an empty aircraft bay, two cars under covers, and at the back a
   workbench under a lamp with a drawing pinned above it and a hammer on it.
   The hammer is the one thing that does anything: it leads to Freeman.

   No library and no image. The room is a small model in metres (x across,
   y up, z from the doors at 0 to the back wall at 20; outside is z < 0),
   projected every frame to a 2D canvas and drawn in one red ink on paper.
   Faces are painted far to near; shade is hatching, light is bare paper.
   The projection and inking come from Revision 001 (/js/hangar.js); the room's
   proportions are the same hangar (30 x 20 m, eave 6.6 m, ridge 9.2 m,
   20 x 6 m door). Silent: there is no sound in this revision. */
(function () {
  "use strict";
  var canvas = document.getElementById("scene");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var css = getComputedStyle(document.documentElement);
  var RED = (css.getPropertyValue("--red") || "#c4161c").trim();
  var PAPER = (css.getPropertyValue("--paper") || "#f8f8f6").trim();
  var FONT = "GeistMono,GeistMonoFallback,Menlo,Consolas,monospace";
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var still = motionQuery.matches;
  var RAD = Math.PI / 180;

  // Where the hammer leads (as on /info/ and in Revision 001).
  

  var HW = 15, DEP = 20, EAVE = 6.6, RIDGE = 9.2, DW = 10, DH = 6, GAP = 2; // door gap: x -GAP..GAP
  // The sun: low, from the front left, so it comes in through the gap and the roof lights.
  var SUN_EL = 26 * RAD, SUN_AZ = 17 * RAD;
  var L = [Math.sin(SUN_AZ) * Math.cos(SUN_EL), -Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL)]; // direction light travels
  var K = [-L[0], -L[1], -L[2]]; // towards the light

  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  var easeIn = function (t) { return t * t * t; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // ---------------------------------------------------------------- model helpers (from Revision 001)
  var objs = [], byId = {};
  function O(id, layer, bias) {
    var o = { id: id, layer: layer == null ? 3 : layer, bias: bias || 0, V: [], F: [], L: [], T: [], t: [0, 0, 0], alpha: 1, hidden: false, ls: null, shade: false };
    objs.push(o); byId[id] = o;
    return o;
  }
  function vx(o, x, y, z) {
    if (o.tf) { var p = o.tf(x, y, z); x = p[0]; y = p[1]; z = p[2]; }
    o.V.push(x, y, z);
    return o.V.length / 3 - 1;
  }
  // Edge modes: 0 never, 1 crease (always inked where visible), 2 outline only.
  function face(o, idx, e, opt) {
    var f = { i: idx, e: typeof e === "number" ? idx.map(function () { return e; }) : e, fill: PAPER, tone: null, ds: false, L: null, nb: null, n: [0, 0, 0] };
    if (opt) for (var k in opt) f[k] = opt[k];
    o.F.push(f);
    return f;
  }
  // A flat polygon whose painted side faces along `nh` (it is reordered if need be).
  function plate(o, pts, nh, e, opt) {
    var nx = 0, ny = 0, nz = 0, n = pts.length, k;
    for (k = 0; k < n; k++) {
      var a = pts[k], b = pts[(k + 1) % n];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    if (nx * nh[0] + ny * nh[1] + nz * nh[2] < 0) pts = pts.slice().reverse();
    return face(o, pts.map(function (p) { return vx(o, p[0], p[1], p[2]); }), e == null ? 2 : e, opt);
  }
  // Line styles: 0 light, 1 fine, 2 medium, 3 heavy.
  function line(o, pts, s, opt) {
    var l = { i: pts.map(function (p) { return vx(o, p[0], p[1], p[2]); }), s: s == null ? 1 : s, dash: null, close: false, n: null, a: null };
    var f = null;
    if (opt) for (var k in opt) { if (k === "face") f = opt[k]; else l[k] = opt[k]; }
    if (f) (f.L || (f.L = [])).push(l); else o.L.push(l);
    return l;
  }
  function text(o, p, h, s, opt) {
    var t = { i: vx(o, p[0], p[1], p[2]), h: h, s: s, align: "center" };
    if (opt) for (var k in opt) t[k] = opt[k];
    o.T.push(t);
    return t;
  }
  function yawTf(px, py, pz, yaw) {
    var c = Math.cos(yaw), s = Math.sin(yaw);
    return function (x, y, z) { return [px + x * c + z * s, py + y, pz - x * s + z * c]; };
  }
  function box(o, x0, y0, z0, x1, y1, z1, e, opt) {
    if (e == null) e = 1;
    var a = vx(o, x0, y0, z0), b = vx(o, x1, y0, z0), c = vx(o, x1, y1, z0), d = vx(o, x0, y1, z0);
    var E = vx(o, x0, y0, z1), F = vx(o, x1, y0, z1), g = vx(o, x1, y1, z1), h = vx(o, x0, y1, z1);
    return {
      pz: face(o, [E, F, g, h], e, opt), nz: face(o, [b, a, d, c], e, opt),
      px: face(o, [F, b, c, g], e, opt), nx: face(o, [a, E, h, d], e, opt),
      py: face(o, [h, g, c, d], e, opt), ny: face(o, [a, b, F, E], e, opt)
    };
  }
  function extrude(o, poly, z0, z1, e, opt) {
    if (e == null) e = 1;
    var fr = [], bk = [], n = poly.length, k;
    for (k = 0; k < n; k++) { fr.push(vx(o, poly[k][0], poly[k][1], z1)); bk.push(vx(o, poly[k][0], poly[k][1], z0)); }
    face(o, fr.slice(), e, opt);
    face(o, bk.slice().reverse(), e, opt);
    for (k = 0; k < n; k++) { var m = (k + 1) % n; face(o, [fr[k], bk[k], bk[m], fr[m]], e, opt); }
  }
  function cyl(o, bx, by, bz, r, h, axis, n) {
    var bot = [], top = [], k;
    function put(u, a, v) {
      if (axis === "x") return vx(o, bx + a, by + v, bz + u);
      if (axis === "z") return vx(o, bx + v, by + u, bz + a);
      return vx(o, bx + u, by + a, bz + v);
    }
    for (k = 0; k < n; k++) {
      var th = k / n * Math.PI * 2, u = r * Math.cos(th), v = r * Math.sin(th);
      bot.push(put(u, 0, v)); top.push(put(u, h, v));
    }
    for (k = 0; k < n; k++) { var m = (k + 1) % n; face(o, [bot[k], top[k], top[m], bot[m]], [2, 1, 2, 1]); }
    face(o, top.slice().reverse(), 2);
    face(o, bot.slice(), 2);
  }
  function ring(cx, cy, cz, r, axis, n, a0, a1) {
    var pts = [], k;
    a0 = a0 || 0; a1 = a1 == null ? Math.PI * 2 : a1;
    for (k = 0; k <= n; k++) {
      var th = a0 + (a1 - a0) * k / n, u = r * Math.cos(th), v = r * Math.sin(th);
      pts.push(axis === "x" ? [cx, cy + v, cz + u] : axis === "z" ? [cx + u, cy + v, cz] : [cx + u, cy, cz + v]);
    }
    return pts;
  }
  function normals(o) {
    var P = o.P;
    for (var fi = 0; fi < o.F.length; fi++) {
      var f = o.F[fi], nx = 0, ny = 0, nz = 0, n = f.i.length;
      for (var k = 0; k < n; k++) { // Newell's method
        var a = f.i[k] * 3, b = f.i[(k + 1) % n] * 3;
        nx += (P[a + 1] - P[b + 1]) * (P[a + 2] + P[b + 2]);
        ny += (P[a + 2] - P[b + 2]) * (P[a] + P[b]);
        nz += (P[a] - P[b]) * (P[a + 1] + P[b + 1]);
      }
      f.n[0] = nx; f.n[1] = ny; f.n[2] = nz;
    }
  }
  function finalize(o) {
    o.P = new Float32Array(o.V);
    o.C = new Float32Array(o.V.length);
    o.vis = new Uint8Array(o.F.length);
    var map = {}, fi, k, f, n;
    for (fi = 0; fi < o.F.length; fi++) {
      f = o.F[fi]; n = f.i.length; f.nb = [];
      for (k = 0; k < n; k++) {
        var a = f.i[k], b = f.i[(k + 1) % n], key = a < b ? a + "_" + b : b + "_" + a, other = map[key];
        f.nb.push(-1);
        if (other) {
          f.nb[k] = other[0]; o.F[other[0]].nb[other[1]] = fi;
          if (f.e[k] === 1 || o.F[other[0]].e[other[1]] === 1) { f.e[k] = 1; o.F[other[0]].e[other[1]] = 1; }
        } else map[key] = [fi, k];
      }
    }
    normals(o);
    if (o.big) o.F.forEach(function (ff) { ff.big = true; });
    if (o.shade) for (fi = 0; fi < o.F.length; fi++) { // faces turned from the light are hatched
      f = o.F[fi]; if (f.tone || f.fill !== PAPER) continue;
      var m = Math.sqrt(f.n[0] * f.n[0] + f.n[1] * f.n[1] + f.n[2] * f.n[2]) || 1;
      if ((f.n[0] * K[0] + f.n[1] * K[1] + f.n[2] * K[2]) / m < 0.2) f.tone = o.shade;
    }
    if (!o.c && o.P.length) {
      var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (k = 0; k < o.P.length; k += 3) for (n = 0; n < 3; n++) { lo[n] = Math.min(lo[n], o.P[k + n]); hi[n] = Math.max(hi[n], o.P[k + n]); }
      o.c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    }
  }

  // Where a ray from p along the sunlight meets the floor.
  function toFloor(p) { var t = -p[1] / L[1]; return [p[0] + L[0] * t, 0, p[2] + L[2] * t]; }
  // Keep a floor polygon (x, z) inside the room.
  function clipFloor(pts) {
    var planes = [function (p) { return p[0] + HW - 0.05; }, function (p) { return HW - 0.05 - p[0]; }, function (p) { return p[2] - 0.05; }, function (p) { return DEP - 0.05 - p[2]; }];
    planes.forEach(function (fn) {
      var out = [], n = pts.length;
      for (var k = 0; k < n; k++) {
        var a = pts[k], b = pts[(k + 1) % n], da = fn(a), db = fn(b);
        if (da >= 0) out.push(a);
        if ((da >= 0) !== (db >= 0)) { var t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t]); }
      }
      pts = out;
    });
    return pts;
  }

  // ---------------------------------------------------------------- the place
  var S = { sock: 0, hammer: null, impact: 0, flood: 0 };
  var HAMMER_REST = { p: [4.55, 0.955, 19.48], x: [0, 0, -1], z: [1, 0, 0] };
  var NAIL = [3.62, 1.035, 19.5];
  var BENCH = { x0: 1.6, x1: 5.4, top: 0.93, z0: 19.15 };
  var DRAFT = { x0: -2.6, x1: -1.1, y0: 0.9, y1: 1.16, z0: 17.7, z1: 18.55 };

  function build() {
    var o, k, x, z, f;

    // -- outside: the apron, the hills, a windsock (layer 0)
    o = O("outside", 0); o.ls = 1;
    for (x = -40; x <= 40; x += 5) line(o, [[x, 0, 0], [x, 0, -60]], 0);
    for (z = -5; z >= -60; z -= 5) line(o, [[-40, 0, z], [40, 0, z]], 0);
    line(o, [[0, 0, -60], [0, 0, 0]], 2); // taxi line, out to the runway
    line(o, [[-0.25, 0, -60], [-0.25, 0, 0]], 0); line(o, [[0.25, 0, -60], [0.25, 0, 0]], 0);
    line(o, [[-900, 0, -64], [900, 0, -64]], 1);
    line(o, [[-900, 0, -82], [900, 0, -82]], 1);
    for (x = -800; x < 800; x += 30) line(o, [[x, 0, -73], [x + 15, 0, -73]], 0);
    line(o, [[-9000, 0, -6000], [9000, 0, -6000]], 1);
    var ridge = [], far = [];
    for (k = 0; k <= 60; k++) {
      x = -5200 + k * 173;
      ridge.push([x, 190 + 150 * Math.sin(k * 0.9) + 90 * Math.sin(k * 2.3 + 1) + 60 * Math.sin(k * 0.31), -3600]);
      far.push([x * 1.5, 420 + 220 * Math.sin(k * 0.5 + 2) + 120 * Math.sin(k * 1.7), -5600]);
    }
    line(o, ridge, 1); line(o, far, 0);
    var mast = [-21, 0, -13];
    line(o, [mast, [mast[0], 6.2, mast[2]]], 1);
    var sh = toFloor([mast[0], 6.2, mast[2]]);
    line(o, [[mast[0], 0, mast[2]], sh], 2, { a: 0.55 }); // its shadow, laid across the apron towards the doors
    o = O("sock", 0); o.ls = 1; o.dyn = true;
    line(o, [[mast[0], 6.2, mast[2]], [mast[0] + 2.4, 5.9, mast[2]], [mast[0] + 2.4, 5.45, mast[2]], [mast[0], 5.55, mast[2]]], 1, { close: true });
    o.c = mast.slice();

    // -- the building, seen from outside (layer 9 while outside)
    o = O("facade", 9); o.ls = 1;
    var front = function (pts) { return plate(o, pts.map(function (p) { return [p[0], p[1], 0]; }), [0, 0, -1], 2); };
    var fl = front([[-HW, 0], [-DW, 0], [-DW, DH], [-HW, EAVE]]);
    var fr = front([[DW, 0], [HW, 0], [HW, EAVE], [DW, DH]]);
    var fh = front([[-DW, DH], [DW, DH], [HW, EAVE], [0, RIDGE], [-HW, EAVE]]);
    // cladding ribs, fascia, a personnel door and two lamps
    for (x = -14.5; x < -DW; x += 0.5) line(o, [[x, 0, -0.01], [x, EAVE, -0.01]], 0, { face: fl });
    for (x = DW + 0.5; x < HW; x += 0.5) line(o, [[x, 0, -0.01], [x, EAVE, -0.01]], 0, { face: fr });
    for (x = -14.5; x <= 14.5; x += 0.5) {
      var top = RIDGE - Math.abs(x) / HW * (RIDGE - EAVE);
      var bot = Math.abs(x) < DW ? DH + 0.6 : EAVE;
      if (top - bot > 0.05) line(o, [[x, bot, -0.01], [x, top, -0.01]], 0, { face: fh });
    }
    line(o, [[-DW, DH + 0.6, -0.01], [DW, DH + 0.6, -0.01]], 1, { face: fh });
    line(o, [[-HW - 0.3, EAVE - 0.1, -0.3], [0, RIDGE + 0.15, -0.3], [HW + 0.3, EAVE - 0.1, -0.3]], 2);
    var pd = [[11.4, 0, -0.02], [12.4, 0, -0.02], [12.4, 2.15, -0.02], [11.4, 2.15, -0.02]];
    line(o, pd, 1, { close: true, face: fr }); line(o, [[12.2, 1.0, -0.02], [12.28, 1.0, -0.02]], 1, { face: fr });
    [-6, 6].forEach(function (lx) {
      line(o, [[lx, DH + 1.1, -0.01], [lx, DH + 1.1, -0.45], [lx, DH + 0.95, -0.6]], 1);
      line(o, ring(lx, DH + 0.92, -0.6, 0.16, "y", 10), 1);
    });
    // roof and sides (outer faces)
    o = O("shell-out", 9); o.ls = 1;
    plate(o, [[-HW, 0, 0], [-HW, 0, DEP], [-HW, EAVE, DEP], [-HW, EAVE, 0]], [-1, 0, 0], 2);
    plate(o, [[HW, 0, 0], [HW, 0, DEP], [HW, EAVE, DEP], [HW, EAVE, 0]], [1, 0, 0], 2, { tone: "ext" });
    plate(o, [[-HW - 0.3, EAVE - 0.1, -0.3], [0, RIDGE + 0.15, -0.3], [0, RIDGE + 0.15, DEP + 0.3], [-HW - 0.3, EAVE - 0.1, DEP + 0.3]], [-0.3, 1, 0], 2);
    plate(o, [[HW + 0.3, EAVE - 0.1, -0.3], [0, RIDGE + 0.15, -0.3], [0, RIDGE + 0.15, DEP + 0.3], [HW + 0.3, EAVE - 0.1, DEP + 0.3]], [0.3, 1, 0], 2, { tone: "ext" });

    // the door leaves: closed but for a gap at the middle; outer leaves on the outer track
    [[-DW, -5, -0.22], [5, DW, -0.22], [-5 - GAP + 0.0, -GAP, -0.42], [GAP, GAP + 5, -0.42]].forEach(function (lf, i) {
      o = O("leaf" + i, 9, i > 1 ? 0.6 : 0.3); o.ls = 1; o.leaf = true;
      var b = box(o, lf[0], 0, lf[2] - 0.1, lf[1], DH, lf[2], 2);
      b.pz.tone = "wall"; b.pz.inside = true;
      b.px.tone = b.nx.tone = "ext";
      for (var yy = 1.5; yy < DH; yy += 1.5) line(o, [[lf[0], yy, lf[2] - 0.11], [lf[1], yy, lf[2] - 0.11]], 0, { face: b.nz });
      line(o, [[(lf[0] + lf[1]) / 2, 0, lf[2] - 0.11], [(lf[0] + lf[1]) / 2, DH, lf[2] - 0.11]], 0, { face: b.nz });
      line(o, [[lf[0] + 0.25, 1.0, lf[2] - 0.11], [lf[0] + 0.25, 1.4, lf[2] - 0.11]], 1, { face: b.nz });
    });
    o = O("track", 9); o.ls = 1;
    line(o, [[-HW, DH + 0.05, -0.15], [HW, DH + 0.05, -0.15]], 1);
    line(o, [[-HW, DH + 0.05, -0.47], [HW, DH + 0.05, -0.47]], 1);

    // -- inside: the room's own surfaces (layer 1), hatched in its own shade
    o = O("shell", 1); o.ls = 1; o.big = true;
    plate(o, [[-HW, 0, 0], [HW, 0, 0], [HW, 0, DEP], [-HW, 0, DEP]], [0, 1, 0], 0, { tone: "floor", inside: true });
    plate(o, [[-HW, 0, DEP], [HW, 0, DEP], [HW, EAVE, DEP], [0, RIDGE, DEP], [-HW, EAVE, DEP]], [0, 0, -1], 0, { tone: "wall", inside: true });
    plate(o, [[-HW, 0, 0], [-HW, 0, DEP], [-HW, EAVE, DEP], [-HW, EAVE, 0]], [1, 0, 0], 0, { tone: "wall", inside: true });
    plate(o, [[HW, 0, 0], [HW, 0, DEP], [HW, EAVE, DEP], [HW, EAVE, 0]], [-1, 0, 0], 0, { tone: "wall", inside: true });
    plate(o, [[-HW, 0, 0], [-DW, 0, 0], [-DW, DH, 0], [-HW, EAVE, 0]], [0, 0, 1], 0, { tone: "wall", inside: true });
    plate(o, [[DW, 0, 0], [HW, 0, 0], [HW, EAVE, 0], [DW, DH, 0]], [0, 0, 1], 0, { tone: "wall", inside: true });
    plate(o, [[-DW, DH, 0], [DW, DH, 0], [HW, EAVE, 0], [0, RIDGE, 0], [-HW, EAVE, 0]], [0, 0, 1], 0, { tone: "wall", inside: true });
    plate(o, [[-HW, EAVE, 0], [0, RIDGE, 0], [0, RIDGE, DEP], [-HW, EAVE, DEP]], [0.3, -1, 0], 0, { tone: "roof", inside: true });
    plate(o, [[HW, EAVE, 0], [0, RIDGE, 0], [0, RIDGE, DEP], [HW, EAVE, DEP]], [-0.3, -1, 0], 0, { tone: "roof", inside: true });
    // the room's lines: corners, eaves, ridge, door opening, slab joints
    [[[-HW, 0, 0], [-HW, 0, DEP], [HW, 0, DEP], [HW, 0, 0]], [[-HW, EAVE, 0], [-HW, EAVE, DEP]], [[HW, EAVE, 0], [HW, EAVE, DEP]], [[0, RIDGE, 0], [0, RIDGE, DEP]],
     [[-HW, 0, DEP], [-HW, EAVE, DEP], [0, RIDGE, DEP], [HW, EAVE, DEP], [HW, 0, DEP]], [[-HW, 0, 0], [-HW, EAVE, 0], [0, RIDGE, 0], [HW, EAVE, 0], [HW, 0, 0]],
     [[-DW, 0, 0], [-DW, DH, 0], [DW, DH, 0], [DW, 0, 0]]].forEach(function (p) { line(o, p, 1); });
    for (x = -10; x <= 10; x += 5) line(o, [[x, 0.002, 0], [x, 0.002, DEP]], 0, { a: 0.7 });
    for (z = 5; z < DEP; z += 5) line(o, [[-HW, 0.002, z], [HW, 0.002, z]], 0, { a: 0.7 });
    // portal frames, purlins, girts
    for (z = 0.35; z < DEP; z += 4.9) {
      [-1, 1].forEach(function (sg) {
        line(o, [[sg * 14.75, 0, z - 0.1], [sg * 14.75, EAVE - 0.3, z - 0.1], [0, RIDGE - 0.4, z - 0.1]], 1);
        line(o, [[sg * 14.75, 0, z + 0.1], [sg * 14.75, EAVE - 0.3, z + 0.1], [0, RIDGE - 0.4, z + 0.1]], 1);
        line(o, [[sg * 14.4, 0, z], [sg * 14.4, EAVE - 0.55, z], [0, RIDGE - 0.75, z]], 0);
      });
    }
    for (k = 1; k < 6; k++) { var px2 = k / 6 * HW, py2 = RIDGE - 0.45 - k / 6 * (RIDGE - EAVE); line(o, [[-px2, py2, 0], [-px2, py2, DEP]], 0); line(o, [[px2, py2, 0], [px2, py2, DEP]], 0); }
    [2.2, 4.4].forEach(function (gy) { line(o, [[-14.9, gy, 0], [-14.9, gy, DEP]], 0); line(o, [[14.9, gy, 0], [14.9, gy, DEP]], 0); line(o, [[-HW, gy, 19.9], [HW, gy, 19.9]], 0); });

    // roof lights, bright in the roof; their light on the floor; and the gap's light
    o = O("rooflights", 1.2); o.ls = 1;
    var lights = [];
    [[-9.4, -7.0, 0.5, 2.9], [-3.2, -1.0, 0.4, 2.4], [6.8, 9.2, 0.5, 2.9]].forEach(function (r) {
      var yy = function (xx) { return RIDGE - Math.abs(xx) / HW * (RIDGE - EAVE) - 0.02; };
      var q = [[r[0], yy(r[0]), r[2]], [r[1], yy(r[1]), r[2]], [r[1], yy(r[1]), r[3]], [r[0], yy(r[0]), r[3]]];
      plate(o, q, [r[0] < 0 ? 0.3 : -0.3, -1, 0], 2, { ds: true });
      lights.push(q);
    });
    o = O("daylight", 1.5); o.ls = 1;
    var gapQ = [[-GAP, 0, 0], [GAP, 0, 0], [GAP, DH, 0], [-GAP, DH, 0]];
    var beam = clipFloor(gapQ.map(toFloor));
    plate(o, beam, [0, 1, 0], 0, { ds: true });
    lights.forEach(function (q) { var p = clipFloor(q.map(toFloor)); if (p.length > 2) plate(o, p.map(function (v) { return [v[0], 0.001, v[2]]; }), [0, 1, 0], 0, { ds: true }); });
    // light in the air: a few shafts, barely there
    o = O("shafts", 3.6); o.ls = 1;
    lights.forEach(function (q) {
      q.forEach(function (c, i) { if (i % 2) return; var fpt = toFloor(c); line(o, [c, fpt], 0, { a: 0.13 }); });
    });
    [[-GAP, DH, 0], [GAP, DH, 0]].forEach(function (c) { line(o, [c, toFloor(c)], 0, { a: 0.16 }); });

    // -- the bay: deliberately empty. A taxi line, a nose-wheel mark, chocks, tie-downs, corner marks.
    o = O("bay", 2); o.ls = 1;
    line(o, [[0, 0.003, 0], [0, 0.003, 12.5]], 2);
    line(o, [[-0.6, 0.003, 3.2], [0.6, 0.003, 3.2]], 2);
    [[-6.4, 1.2], [6.4, 1.2], [-6.4, 15], [6.4, 15]].forEach(function (c) {
      var sx = c[0] < 0 ? 1 : -1, sz = c[1] < 5 ? 1 : -1;
      line(o, [[c[0] + sx * 1.2, 0.003, c[1]], [c[0], 0.003, c[1]], [c[0], 0.003, c[1] + sz * 1.2]], 1);
    });
    [[-5.8, 8.2], [5.8, 8.2], [0, 13.6]].forEach(function (c) {
      line(o, ring(c[0], 0.004, c[1], 0.12, "y", 12), 1);
      line(o, ring(c[0], 0.004, c[1], 0.05, "y", 8), 0);
    });
    o = O("chocks", 3); o.shade = "side";
    [[-1.45, 7.0], [1.45, 7.0]].forEach(function (c) {
      [-1, 1].forEach(function (sg) { // a wedge either side of where the wheel would stand
        o.tf = function (x, y, zz) { return [zz + c[0], y, c[1] + sg * (0.32 - x)]; };
        extrude(o, [[-0.1, 0], [0.1, 0], [0.1, 0.03], [-0.02, 0.13], [-0.1, 0.13]], -0.12, 0.12, 1);
      });
      o.tf = null;
      line(o, [[c[0], 0.08, c[1] - 0.3], [c[0], 0.08, c[1] + 0.3]], 0);
    });
    // a tow bar left against the side wall
    line(byId.bay, [[13.9, 0.003, 9.6], [14.7, 1.9, 9.9]], 2);

    // -- the two cars, under covers; neither is ever uncovered
    cover("near", { at: [4.25, 6.2], yaw: 0.06, len: 4.3, hem: 0.24, px: 0.3, py: 0.5,
      h: [[0, 1.02], [0.04, 1.08], [0.3, 1.12], [0.42, 1.74], [0.5, 1.8], [0.94, 1.8], [1, 1.72]],
      w: [[0, 0.86], [0.1, 0.92], [0.9, 0.92], [1, 0.88]], wheels: [0.19, 0.8, 0.39], track: 0.74 });
    cover("far", { at: [-6.2, 15.2], yaw: 0.42, len: 4.3, hem: 0.2, px: 0.46, py: 0.62,
      h: [[0, 0.62], [0.08, 0.72], [0.3, 0.86], [0.44, 1.27], [0.52, 1.31], [0.68, 1.2], [0.86, 0.96], [0.93, 0.98], [1, 0.78]],
      w: [[0, 0.74], [0.16, 0.84], [0.4, 0.82], [0.62, 0.84], [0.82, 0.92], [1, 0.8]], wheels: [0.2, 0.74, 0.33], track: 0.7 });

    // -- the workbench at the back wall, under a lamp, with the drawing pinned above it
    o = O("bench", 3); o.shade = "side";
    box(o, BENCH.x0, 0.86, BENCH.z0, BENCH.x1, BENCH.top, 19.98, 1);
    [[BENCH.x0 + 0.06, BENCH.x0 + 0.16], [BENCH.x1 - 0.16, BENCH.x1 - 0.06]].forEach(function (xx) { [[BENCH.z0 + 0.06, BENCH.z0 + 0.16], [19.8, 19.9]].forEach(function (zz) { box(o, xx[0], 0, zz[0], xx[1], 0.86, zz[1], 1); }); });
    box(o, BENCH.x0 + 0.08, 0.22, BENCH.z0 + 0.08, BENCH.x1 - 0.08, 0.26, 19.9, 1);
    box(o, BENCH.x0 + 0.3, 0.26, 19.35, BENCH.x0 + 0.95, 0.58, 19.85, 1); // toolbox on the shelf
    box(o, 2.2, BENCH.top, 19.45, 2.75, 1.06, 19.8, 1);   // a block plane
    box(o, 3.35, BENCH.top, 19.38, 3.9, 1.005, 19.62, 1); // the block with the nail in it
    o.c = [3.5, 0.6, 19.6];
    o = O("nail", 3, 1.2); o.ls = 1.2;
    line(o, [[NAIL[0], 1.005, NAIL[2]], [NAIL[0], NAIL[1], NAIL[2]]], 2);
    line(o, [[NAIL[0] - 0.012, NAIL[1], NAIL[2]], [NAIL[0] + 0.012, NAIL[1], NAIL[2]]], 2);
    o = O("vise", 3, 0.5); o.shade = "side";
    box(o, 1.62, BENCH.top, 19.2, 1.82, 1.08, 19.45, 1); box(o, 1.6, 0.96, 19.12, 1.84, 1.1, 19.22, 1);

    o = O("wall-things", 3, -1); o.ls = 0.9;
    var wz = 19.955;
    var peg = plate(o, [[1.7, 1.15, wz], [2.95, 1.15, wz], [2.95, 2.15, wz], [1.7, 2.15, wz]], [0, 0, -1], 1, { ds: true });
    var pg = function (pts, s, cl) { line(o, pts.map(function (p) { return [p[0], p[1], wz - 0.005]; }), s == null ? 1 : s, { face: peg, close: !!cl }); };
    pg([[1.85, 1.95], [2.55, 2.05], [2.55, 1.9], [1.85, 1.72]], 1, true); pg([[2.55, 2.08], [2.75, 2.08], [2.75, 1.86], [2.55, 1.86]], 1, true); // a saw
    pg([[1.9, 1.62], [1.9, 1.25], [2.3, 1.25], [2.3, 1.31], [1.96, 1.31], [1.96, 1.62]], 1, true); // a square
    for (k = 0; k < 3; k++) { pg([[2.45 + k * 0.15, 1.6], [2.45 + k * 0.15, 1.3 + k * 0.05]], 2); }
    // the drawing: Revision 001's section, now a sheet pinned to the wall
    var sx0 = 3.05, sx1 = 4.75, sy0 = 1.2, sy1 = 2.32, sz = 19.95;
    var sheet = plate(o, [[sx0, sy0, sz], [sx1, sy0, sz], [sx1, sy1, sz], [sx0, sy1, sz]], [0, 0, -1], 2, { ds: true });
    var dr = function (pts, s, extra) { var op = { face: sheet }; if (extra) for (var q in extra) op[q] = extra[q]; line(o, pts.map(function (p) { return [sx0 + 0.15 + p[0] * (sx1 - sx0 - 0.3), sy0 + 0.17 + p[1] * (sy1 - sy0 - 0.34), sz - 0.004]; }), s, op); };
    dr([[0, 0.12], [1, 0.12]], 1);                                         // ground line
    dr([[0.12, 0.12], [0.12, 0.66], [0.5, 0.92], [0.88, 0.66], [0.88, 0.12]], 2); // the cut, eave and ridge
    dr([[0.16, 0.12], [0.16, 0.62], [0.5, 0.86], [0.84, 0.62], [0.84, 0.12]], 0);
    dr([[0.3, 0.12], [0.3, 0.55], [0.7, 0.55], [0.7, 0.12]], 0, { dash: [3, 2] });  // the door beyond
    dr([[0.2, 0.12], [0.22, 0.2], [0.34, 0.22], [0.36, 0.12]], 1);          // a cover
    dr([[0.6, 0.12], [0.62, 0.18], [0.76, 0.2], [0.78, 0.12]], 1);          // a cover
    dr([[0.12, 0.0], [0.12, -0.08]], 0); dr([[0.88, 0.0], [0.88, -0.08]], 0); dr([[0.5, 0.92], [0.5, 1.0]], 0);
    dr(ring(0.12, -0.12, 0, 0.035, "z", 10).map(function (p) { return [p[0], p[1]]; }), 0);
    dr(ring(0.88, -0.12, 0, 0.035, "z", 10).map(function (p) { return [p[0], p[1]]; }), 0);
    dr([[0.02, 0.98], [0.22, 0.98]], 0); dr([[0.78, -0.1], [0.98, -0.1]], 0);
    [[sx0 + 0.05, sy1 - 0.05], [sx1 - 0.05, sy1 - 0.05], [sx0 + 0.05, sy0 + 0.05], [sx1 - 0.05, sy0 + 0.05]].forEach(function (c) { line(o, ring(c[0], c[1], sz - 0.006, 0.014, "z", 6), 1, { face: sheet }); });
    o.c = [3.3, 1.7, 19.95];

    // the lamp over the bench
    o = O("lamp", 3, 2); o.ls = 1;
    var lampX = 3.5, lampZ = 19.25, lampY = 2.75, roofAt = RIDGE - lampX / HW * (RIDGE - EAVE);
    line(o, [[lampX, roofAt - 0.5, lampZ], [lampX, lampY + 0.12, lampZ]], 0);
    line(o, [[lampX - 0.06, lampY + 0.12, lampZ], [lampX + 0.06, lampY + 0.12, lampZ], [lampX + 0.22, lampY - 0.06, lampZ], [lampX - 0.22, lampY - 0.06, lampZ]], 1, { close: true });
    line(o, ring(lampX, lampY - 0.06, lampZ, 0.22, "y", 16), 1);
    o.c = [lampX, lampY, lampZ];
    o = O("pool", 1.6); o.glow = [lampX, 0.02, 18.9]; o.glowR = 2.6; o.c = o.glow.slice();
    o = O("glow", 1.7); o.glow = [lampX, 1.25, 19.95]; o.glowR = 3.3; o.c = [lampX, 1.25, 19.9];

    // -- Hangar V2: the drafting table, left of the bench, its top tilted towards whoever sits at it.
    // A sheet is taped to it with a pencil lying across it; a clamp lamp on its corner is still on;
    // the stool has been pushed back and left turned. Somebody stepped away five minutes ago.
    o = O("drafting", 3); o.shade = "side";
    var T = DRAFT, ty = function (zz) { return T.y0 + (zz - T.z0) / (T.z1 - T.z0) * (T.y1 - T.y0); };
    [[T.x0 + 0.05, T.z0 + 0.08], [T.x1 - 0.11, T.z0 + 0.08], [T.x0 + 0.05, T.z1 - 0.14], [T.x1 - 0.11, T.z1 - 0.14]].forEach(function (c) { box(o, c[0], 0, c[1], c[0] + 0.06, ty(c[1] + 0.03) - 0.04, c[1] + 0.06, 1); });
    box(o, T.x0 + 0.05, 0.28, T.z0 + 0.1, T.x1 - 0.05, 0.31, T.z1 - 0.12, 1); // the foot rail / shelf
    box(o, T.x0 + 0.2, 0.31, T.z0 + 0.2, T.x0 + 0.7, 0.36, T.z0 + 0.6, 1);   // a roll of paper on the shelf
    var topN = [0, T.z1 - T.z0, -(T.y1 - T.y0)];
    var board = plate(o, [[T.x0, T.y0, T.z0], [T.x1, T.y0, T.z0], [T.x1, T.y1, T.z1], [T.x0, T.y1, T.z1]], topN, 1, { ds: true });
    line(o, [[T.x0, T.y0 - 0.04, T.z0], [T.x1, T.y0 - 0.04, T.z0]], 1); // the board's front edge
    line(o, [[T.x0, T.y0 + 0.012, T.z0 + 0.03], [T.x1, T.y0 + 0.012, T.z0 + 0.03]], 2, { face: board }); // parallel rule
    o.c = [(T.x0 + T.x1) / 2, 0.8, (T.z0 + T.z1) / 2];
    o = O("draft-sheet", 3, 0.8); o.ls = 1;
    var u0 = T.x0 + 0.22, u1 = T.x1 - 0.32, v0 = 0.12, v1 = 0.78;
    var sp = function (u, v) { var zz = T.z0 + v * (T.z1 - T.z0); return [lerp(u0, u1, u), ty(zz) + 0.006, zz]; };
    var dsheet = plate(o, [sp(0, v0), sp(1, v0), sp(1, v1), sp(0, v1)], topN, 2, { ds: true });
    var ds = function (pts, s) { line(o, pts.map(function (p) { var q = sp(p[0], v0 + p[1] * (v1 - v0)); q[1] += 0.002; return q; }), s == null ? 1 : s, { face: dsheet }); };
    // three little figures and a rider, as on the sheet that opens
    [0.16, 0.3, 0.44].forEach(function (u) { ds([[u, 0.55], [u, 0.8]], 1); ds([[u - 0.04, 0.82], [u + 0.04, 0.82]], 1); ds([[u - 0.03, 0.55], [u, 0.66], [u + 0.03, 0.55]], 0); });
    ds([[0.6, 0.62], [0.68, 0.72], [0.82, 0.72], [0.88, 0.6]], 1); ds([[0.64, 0.6], [0.64, 0.5]], 0); ds([[0.84, 0.6], [0.84, 0.5]], 0); ds([[0.73, 0.72], [0.74, 0.86]], 1);
    ds([[0.1, 0.25], [0.5, 0.27]], 0); ds([[0.1, 0.18], [0.42, 0.19]], 0); ds([[0.1, 0.11], [0.46, 0.12]], 0);
    ds([[0.62, 0.15], [0.7, 0.35], [0.8, 0.18], [0.88, 0.32]], 0);
    [[0, 1], [1, 1]].forEach(function (c) { var q = sp(c[0], v1 + 0.01); line(o, [[q[0] - 0.03, q[1] + 0.003, q[2] - 0.02], [q[0] + 0.03, q[1] + 0.003, q[2] + 0.02]], 2); }); // tape
    var pa = sp(0.45, 0.06), pb = sp(1.02, 0.4); pa[1] += 0.012; pb[1] += 0.012;
    line(o, [pa, pb], 3); // the pencil, put down mid-line
    o.c = [(u0 + u1) / 2, 1.0, (T.z0 + T.z1) / 2 - 0.1];
    // the clamp lamp on the board's back corner, left on
    o = O("draft-lamp", 3, 1.5); o.ls = 1;
    var lb = [T.x1 - 0.06, T.y1, T.z1 - 0.04], le = [T.x1 - 0.2, T.y1 + 0.55, T.z1 - 0.3], lh = [T.x1 - 0.5, T.y1 + 0.42, T.z0 + 0.35];
    line(o, [lb, le, lh], 2);
    line(o, ring(lh[0], lh[1] - 0.05, lh[2], 0.1, "y", 12), 1);
    line(o, [[lh[0] - 0.04, lh[1] + 0.03, lh[2]], [lh[0] + 0.04, lh[1] + 0.03, lh[2]], [lh[0] + 0.1, lh[1] - 0.05, lh[2]], [lh[0] - 0.1, lh[1] - 0.05, lh[2]]], 1, { close: true });
    o.c = le.slice();
    o = O("pool2", 1.6); o.glow = [(T.x0 + T.x1) / 2, 0.02, T.z0 - 0.4]; o.glowR = 1.6; o.c = o.glow.slice();
    o = O("glow2", 1.7); o.glow = [lh[0], ty(lh[2]) + 0.05, lh[2]]; o.glowR = 1.9; o.c = o.glow.slice();
    // the stool, pushed back and left at an angle
    o = O("stool", 3, 0.2); o.ls = 1; o.shade = "side";
    cyl(o, T.x0 + 0.55, 0.66, T.z0 - 0.75, 0.19, 0.05, "y", 14);
    [[0.14, 0.05], [-0.1, 0.12], [-0.06, -0.14], [0.1, -0.11]].forEach(function (d) { var bx = T.x0 + 0.55, bz = T.z0 - 0.75; line(o, [[bx + d[0] * 0.7, 0.66, bz + d[1] * 0.7], [bx + d[0] * 1.5, 0, bz + d[1] * 1.5]], 1); });
    line(o, ring(T.x0 + 0.55, 0.26, T.z0 - 0.75, 0.2, "y", 12), 0);
    o.c = [T.x0 + 0.55, 0.3, T.z0 - 0.75];
    // a mug on the bench, by the vise
    o = O("mug", 3, 1); o.shade = "side";
    cyl(o, 2.05, BENCH.top, 19.32, 0.06, 0.12, "y", 10);
    line(o, ring(2.05, BENCH.top + 0.12, 19.32, 0.04, "y", 8), 0);
    line(o, [[1.99, BENCH.top + 0.1, 19.32], [1.94, BENCH.top + 0.09, 19.32], [1.94, BENCH.top + 0.04, 19.32], [1.99, BENCH.top + 0.03, 19.32]], 1);
    o.c = [2.05, 1, 19.32];
    // on the bench: Freeman's eagle-stamped folder and a crate stencilled TANGERINE
    o = O("bench-work", 3, 1.1); o.ls = 1;
    var fz0 = 19.25, fz1 = 19.55, fx0 = 4.75, fx1 = 5.3;
    var fold = plate(o, [[fx0, BENCH.top + 0.012, fz0], [fx1, BENCH.top + 0.012, fz0], [fx1, BENCH.top + 0.012, fz1], [fx0, BENCH.top + 0.012, fz1]], [0, 1, 0], 2, { ds: true });
    text(o, [(fx0 + fx1) / 2, BENCH.top + 0.016, (fz0 + fz1) / 2], 0.05, "FREEMAN");
    void fold;
    o = O("crate", 3, 0.6); o.shade = "side";
    box(o, 5.55, 0, 19.2, 6.35, 0.5, 19.8, 1);
    o = O("crate-text", 3, 1.2); o.ls = 1;
    text(o, [5.95, 0.25, 19.19], 0.09, "TANGERINE");
    o.c = [5.95, 0.25, 19.15];

    // a little ordinary furniture near the doors, so the room has been used
    o = O("drums", 3); o.shade = "side";
    cyl(o, -13.7, 0, 2.2, 0.3, 0.9, "y", 14); cyl(o, -13.0, 0, 1.8, 0.3, 0.9, "y", 14);
    o = O("ladder", 3); o.ls = 1;
    line(o, [[-14.4, 0, 5.2], [-14.9, 2.6, 5.2]], 2); line(o, [[-14.4, 0, 5.8], [-14.9, 2.6, 5.8]], 2);
    for (k = 1; k < 7; k++) { var ly = k * 0.37; line(o, [[-14.4 - ly / 5.2, ly, 5.2], [-14.4 - ly / 5.2, ly, 5.8]], 1); }

    // the hammer, with a paper tag tied to its handle
    o = O("hammer", 3, 2); o.dyn = true; o.local = [];
    (function () {
      var keep = o.V; o.V = o.local;
      box(o, -0.016, -0.016, -0.17, 0.016, 0.016, 0.17, 1);        // handle along z, grip at the low end
      box(o, -0.075, -0.022, 0.15, 0.035, 0.022, 0.2, 1);          // head
      box(o, 0.035, -0.027, 0.143, 0.07, 0.027, 0.207, 1);         // face
      extrude(o, [[-0.13, -0.006], [-0.075, -0.02], [-0.075, 0.02], [-0.13, 0.012]], 0.155, 0.195, 1); // claw
      o.local = o.V; o.V = keep;
      for (var q = 0; q < o.local.length; q++) o.V.push(0);
    })();
    o.c = HAMMER_REST.p.slice();
    o = O("tag", 3, 2.2); o.dyn = true; o.local = [];
    (function () {
      var keep = o.V; o.V = o.local;
      line(o, [[0, 0.016, -0.15], [0.03, 0.03, -0.2], [0.06, 0.004, -0.235]], 0);                 // string
      var tg = face(o, [vx(o, 0.04, 0.004, -0.24), vx(o, 0.04, 0.004, -0.38), vx(o, 0.1, 0.004, -0.38), vx(o, 0.1, 0.004, -0.24)], 2, { ds: true });
      text(o, [0.07, 0.006, -0.31], 0.024, "FREEMAN", { rot: true });
      o.local = o.V; o.V = keep;
      for (var q = 0; q < o.local.length; q++) o.V.push(0);
      void tg;
    })();
    o.c = HAMMER_REST.p.slice();

    // the impact: a few short strokes at the nail
    o = O("impact", 3.7); o.hidden = true; o.ls = 1.3;
    for (k = 0; k < 7; k++) {
      var an = -Math.PI * 0.1 + k / 6 * Math.PI * 1.2;
      line(o, [[NAIL[0] + Math.cos(an) * 0.05, NAIL[1] + Math.sin(an) * 0.05, NAIL[2] - 0.02], [NAIL[0] + Math.cos(an) * 0.11, NAIL[1] + Math.sin(an) * 0.11, NAIL[2] - 0.02]], 2);
    }

    objs.forEach(finalize);
    objs.forEach(function (ob) { if (ob.dyn) ob.base = new Float32Array(ob.P); });
  }

  // A fitted cloth cover over a car (as in Revision 001): only the cloth is modelled,
  // lofted over a roof-height and a width profile, with the bottoms of the tyres showing.
  function cover(id, sp) {
    var o = O(id), NT = 26, NA = 17, tf = yawTf(sp.at[0], 0, sp.at[1], sp.yaw), i, j;
    o.soft = true; o.c = [sp.at[0], 0.7, sp.at[1]]; o.shade = "cloth";
    function prof(arr, t) {
      for (var q = 1; q < arr.length; q++) if (t <= arr[q][0]) { var a = arr[q - 1], b = arr[q]; return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0] || 1)); }
      return arr[arr.length - 1][1];
    }
    function soft(arr, t) { return (prof(arr, clamp(t - 0.025, 0, 1)) + 2 * prof(arr, t) + prof(arr, clamp(t + 0.025, 0, 1))) / 4; }
    var grid = [];
    for (i = 0; i < NT; i++) {
      var t = i / (NT - 1), end = Math.min(t, 1 - t), tuck = end < 0.04 ? 0.9 + 2.5 * end : 1;
      var h = soft(sp.h, t), w = soft(sp.w, t) * tuck, zl = (t - 0.5) * sp.len, row = [];
      for (j = 0; j < NA; j++) {
        var a = j / (NA - 1) * Math.PI, c = Math.cos(a), s = Math.sin(a), skirt = Math.pow(1 - s, 2);
        var fold = 1 + 0.05 * skirt * Math.sin(t * sp.len * 7.5 + (c > 0 ? 1.3 : 0));
        var hem = sp.hem + 0.035 * Math.sin(t * sp.len * 5.2 + (c > 0 ? 2 : 0));
        var p = tf(-w * (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), sp.px) * fold, hem + (h - hem) * Math.pow(s, sp.py), zl);
        o.V.push(p[0], p[1], p[2]); row.push(o.V.length / 3 - 1);
      }
      grid.push(row);
    }
    for (i = 0; i < NT - 1; i++) for (j = 0; j < NA - 1; j++) {
      var side = j < NA / 2 ? j : NA - 2 - j, crease = (i % 4 === 1 && side < 4) || (i % 4 === 3 && side < 2);
      face(o, [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]], [2, 2, 2, crease ? 1 : 2]);
    }
    face(o, grid[0].slice(), 2); face(o, grid[NT - 1].slice().reverse(), 2);
    var wb = sp.wheels, tyres = O(id + "-tyres", 3, -1.4);
    tyres.tf = tf; tyres.c = o.c; tyres.shade = "deep";
    [[-1, wb[0]], [1, wb[0]], [-1, wb[1]], [1, wb[1]]].forEach(function (wh) {
      cyl(tyres, wh[0] * sp.track - 0.11, wb[2], (wh[1] - 0.5) * sp.len, wb[2], 0.22, "x", 12);
    });
    // the shadow it sits in
    var sh = O(id + "-shadow", 1.6); sh.ls = 1; sh.tf = tf;
    var pts = [], hw = sp.w[1][1] + 0.12;
    for (i = 0; i < 20; i++) { var th = i / 20 * Math.PI * 2; pts.push([Math.cos(th) * hw, 0.004, Math.sin(th) * sp.len * 0.53]); }
    plate(sh, pts, [0, 1, 0], 0, { tone: "deep", inside: true, ds: true });
  }

  // ---------------------------------------------------------------- camera and drawing
  var W = 0, H = 0, DPR = 1, cam = { x: 0, y: 1.6, z: -16, yaw: 0, pitch: 0, f: 800, cy: 0.5 };
  var cx0 = 0, cy0 = 0, Rx, Rz, Ux, Uy, Uz, Fx, Fy, Fz, NEAR = 0.12;
  var shake = [0, 0];

  function setBasis() {
    var cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    // yaw turns from looking along +z towards +x; pitch looks up
    Rx = cyw; Rz = -syw;
    Fx = syw * cp; Fy = sp; Fz = cyw * cp;
    Ux = -syw * sp; Uy = cp; Uz = -cyw * sp;
    cx0 = W / 2 + shake[0]; cy0 = H * cam.cy + shake[1];
  }
  function camBasis() { return { R: [Rx, 0, Rz], U: [Ux, Uy, Uz], F: [Fx, Fy, Fz] }; }
  function toScreen(x, y, z) {
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var a = dx * Rx + dz * Rz, b = dx * Ux + dy * Uy + dz * Uz, c = dx * Fx + dy * Fy + dz * Fz;
    if (c < 0.05) return [a < 0 ? -1e4 : 1e4, 0, c];
    return [cx0 + cam.f * a / c, cy0 - cam.f * b / c, c];
  }
  // Note: with R = (cos, 0, -sin) and F = (sin, ., cos) the frame is left-handed on screen
  // (x right, y up, looking along F), which is what a screen wants.
  var W_LINE = [0.6, 0.8, 1.35, 2.3], A_LINE = [0.6, 0.9, 1, 1];
  var segA = [], segB = [], poly = [];
  var lineScale = 1, objScale = 1, E = 1; // E: how dark the inside looks to someone still outside

  function clipPoly(C, idx) {
    poly.length = 0;
    var n = idx.length, k;
    for (k = 0; k < n; k++) {
      var a = idx[k] * 3, b = idx[(k + 1) % n] * 3, za = C[a + 2], zb = C[b + 2], ina = za >= NEAR, inb = zb >= NEAR;
      if (ina) poly.push(cx0 + cam.f * C[a] / za, cy0 - cam.f * C[a + 1] / za);
      if (ina !== inb) {
        var t = (NEAR - za) / (zb - za), x = C[a] + (C[b] - C[a]) * t, y = C[a + 1] + (C[b + 1] - C[a + 1]) * t;
        poly.push(cx0 + cam.f * x / NEAR, cy0 - cam.f * y / NEAR);
      }
    }
    return poly.length >= 6;
  }
  function seg(out, C, a, b) {
    a *= 3; b *= 3;
    var xa = C[a], ya = C[a + 1], za = C[a + 2], xb = C[b], yb = C[b + 1], zb = C[b + 2], t;
    if (za < NEAR && zb < NEAR) return;
    if (za < NEAR) { t = (NEAR - za) / (zb - za); xa += (xb - xa) * t; ya += (yb - ya) * t; za = NEAR; }
    else if (zb < NEAR) { t = (NEAR - zb) / (za - zb); xb += (xa - xb) * t; yb += (ya - yb) * t; zb = NEAR; }
    out.push(cx0 + cam.f * xa / za, cy0 - cam.f * ya / za, cx0 + cam.f * xb / zb, cy0 - cam.f * yb / zb);
  }
  function strokeSegs(a, style, alpha) {
    if (!a.length) return;
    ctx.beginPath();
    for (var k = 0; k < a.length; k += 4) { ctx.moveTo(a[k], a[k + 1]); ctx.lineTo(a[k + 2], a[k + 3]); }
    ctx.lineWidth = W_LINE[style] * lineScale * objScale; ctx.globalAlpha = A_LINE[style] * alpha; ctx.strokeStyle = RED; ctx.stroke();
    a.length = 0;
  }
  function drawLine(o, l, alpha) {
    var C = o.C, i = l.i, m = i.length, k;
    segA.length = 0;
    for (k = 0; k < m - 1; k++) seg(segA, C, i[k], i[k + 1]);
    if (l.close) seg(segA, C, i[m - 1], i[0]);
    if (l.dash) ctx.setLineDash(l.dash.map(function (d) { return d * lineScale; }));
    strokeSegs(segA, l.s, alpha * (l.a == null ? 1 : l.a));
    if (l.dash) ctx.setLineDash([]);
  }

  // Hatching: shade is drawn, light is the paper left bare.
  // Two families of lines, at slopes of 1 in 2 ("fall") and 2 in 1 ("rise"), so each fits a
  // square tile exactly and the pattern repeats in device pixels with no transform: a rotated
  // or scaled pattern is far slower to paint on a phone.
  var TONES = {
    floor: { sp: 5, fall: true, a: 0.27 },
    wall:  { sp: 4.5, rise: true, a: 0.27 },
    roof:  { sp: 3.6, rise: true, a: 0.42 },
    side:  { sp: 3.4, rise: true, a: 0.45 },
    cloth: { sp: 4.2, fall: true, a: 0.34 },
    deep:  { sp: 2.8, fall: true, rise: true, a: 0.62 },
    ext:   { sp: 4, rise: true, a: 0.4 }
  };
  // Each tile is opaque, paper and ink already mixed at the strength wanted, so a hatched face is
  // painted in one plain copy. Strengths are kept in steps of 1/24 and made when first needed.
  function makePatterns() { Object.keys(TONES).forEach(function (k) { TONES[k].cache = {}; }); }
  function hex(c) { c = c.replace("#", ""); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }
  var RGB_RED = hex(RED), RGB_PAPER = hex(PAPER);
  function tonePattern(t, a) {
    var step = Math.max(1, Math.min(24, Math.round(a * 24)));
    if (t.cache[step]) return t.cache[step];
    var c0 = Math.max(3, Math.round(t.sp * 1.118 * DPR)), n = 2 * c0, q, m = step / 24;
    var c = document.createElement("canvas"); c.width = n; c.height = n;
    var g = c.getContext("2d");
    g.fillStyle = PAPER; g.fillRect(0, 0, n, n);
    g.strokeStyle = "rgb(" + [0, 1, 2].map(function (i) { return Math.round(RGB_PAPER[i] + (RGB_RED[i] - RGB_PAPER[i]) * m); }).join(",") + ")";
    g.lineWidth = Math.max(1, 0.8 * DPR); g.beginPath();
    for (q = -4; q <= 4; q++) {
      if (t.fall) { g.moveTo(-n, q * c0 - n / 2); g.lineTo(2 * n, q * c0 + n); }   // y = x/2 + q*c0
      if (t.rise) { g.moveTo(q * c0 - n / 2, -n); g.lineTo(q * c0 + n, 2 * n); }   // x = y/2 + q*c0
    }
    g.stroke();
    return (t.cache[step] = ctx.createPattern(c, "repeat"));
  }
  // The same hatching over the whole sheet, made once per strength: a hatched face is then a
  // straight copy through its outline, which is far cheaper to paint than a repeating pattern.
  function toneSheet(t, a) {
    var step = Math.max(1, Math.min(24, Math.round(a * 24))), key = "s" + step;
    if (t.cache[key]) return t.cache[key];
    var c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height;
    var g = c.getContext("2d"); g.fillStyle = tonePattern(t, a); g.fillRect(0, 0, c.width, c.height);
    return (t.cache[key] = c);
  }

  var order = [];
  function fillPoly(f) { // in device pixels, so the hatching needs no transform
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.moveTo(poly[0] * DPR, poly[1] * DPR);
    for (var k = 2; k < poly.length; k += 2) ctx.lineTo(poly[k] * DPR, poly[k + 1] * DPR);
    ctx.closePath();
    var t = f.tone && TONES[f.tone], a = t ? t.a * (f.inside ? E : 1) : 0;
    ctx.globalAlpha = 1;
    if (a > 0.02 && f.big && Math.abs(E - 1) < 1e-3) { ctx.save(); ctx.clip(); ctx.drawImage(toneSheet(t, a), 0, 0); ctx.restore(); }
    else { ctx.fillStyle = a > 0.02 ? tonePattern(t, a) : (f.fill || PAPER); ctx.fill(); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  function drawObject(o) {
    var P = o.P, C = o.C, n = P.length, k, tx = o.t[0] - cam.x, ty = o.t[1] - cam.y, tz = o.t[2] - cam.z;
    for (k = 0; k < n; k += 3) {
      var dx = P[k] + tx, dy = P[k + 1] + ty, dz = P[k + 2] + tz;
      C[k] = dx * Rx + dz * Rz; C[k + 1] = dx * Ux + dy * Uy + dz * Uz; C[k + 2] = dx * Fx + dy * Fy + dz * Fz;
    }
    objScale = o.ls != null ? o.ls : clamp(4.2 / Math.max(0.5, o.dist), 0.6, 1.9);
    var F = o.F, nf = F.length, fi, f, alpha = o.alpha;
    order.length = 0;
    for (fi = 0; fi < nf; fi++) {
      f = F[fi];
      var a = f.i[0] * 3, front = f.ds || f.n[0] * (P[a] + tx) + f.n[1] * (P[a + 1] + ty) + f.n[2] * (P[a + 2] + tz) < 0;
      o.vis[fi] = front ? 1 : 0;
      if (!front) continue;
      var d = 0, m = f.i.length;
      for (k = 0; k < m; k++) { var c = f.i[k] * 3; d += C[c] * C[c] + C[c + 1] * C[c + 1] + C[c + 2] * C[c + 2]; }
      f.d = d / m; order.push(fi);
    }
    order.sort(function (p, q) { return F[q].d - F[p].d; });
    for (var oi = 0; oi < order.length; oi++) {
      fi = order[oi]; f = F[fi];
      if (clipPoly(C, f.i)) {
        if (o.soft) {
          var gx = 0, gy = 0, np = poly.length / 2;
          for (k = 0; k < poly.length; k += 2) { gx += poly[k]; gy += poly[k + 1]; }
          gx /= np; gy /= np;
          for (k = 0; k < poly.length; k += 2) { var ex = poly[k] - gx, ey = poly[k + 1] - gy, el = Math.sqrt(ex * ex + ey * ey) || 1; poly[k] += ex / el * 0.8; poly[k + 1] += ey / el * 0.8; }
        }
        fillPoly(f);
      }
      var idx = f.i, m2 = idx.length;
      for (k = 0; k < m2; k++) {
        var mode = f.e[k]; if (!mode) continue;
        var nb = f.nb[k], outline = nb < 0 || !o.vis[nb];
        if (outline) seg(segB, C, idx[k], idx[(k + 1) % m2]);
        else if (mode === 1 && o.vis[nb] === 2) seg(segA, C, idx[k], idx[(k + 1) % m2]);
      }
      o.vis[fi] = 2;
      strokeSegs(segA, 1, alpha); strokeSegs(segB, 2, alpha);
      if (f.L) for (k = 0; k < f.L.length; k++) drawLine(o, f.L[k], alpha);
    }
    for (k = 0; k < o.L.length; k++) drawLine(o, o.L[k], alpha);
    for (k = 0; k < o.T.length; k++) {
      var t = o.T[k], c3 = t.i * 3, z = C[c3 + 2];
      if (z < NEAR) continue;
      var px = cam.f * t.h / z;
      if (px < 5) continue;
      ctx.globalAlpha = alpha; ctx.fillStyle = RED; ctx.font = px.toFixed(1) + "px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      var sx = cx0 + cam.f * C[c3] / z, sy = cy0 - cam.f * C[c3 + 1] / z;
      if (t.rot && o.textAngle != null) { ctx.save(); ctx.translate(sx, sy); ctx.rotate(o.textAngle); ctx.fillText(t.s, 0, 0); ctx.restore(); }
      else ctx.fillText(t.s, sx, sy);
    }
    if (o.glow) drawGlow(o.glow, o.glowR);
  }
  // The lamp's pool of light: the hatching lifts off the wall around the bench.
  function drawGlow(g, rr) {
    var p = toScreen(g[0], g[1], g[2]); if (p[2] <= 0.2) return;
    var r = cam.f * (rr || 2.4) / p[2];
    var gr = ctx.createRadialGradient(p[0], p[1], r * 0.05, p[0], p[1], r);
    gr.addColorStop(0, "rgba(248,248,246,1)"); gr.addColorStop(0.55, "rgba(248,248,246,0.92)"); gr.addColorStop(1, "rgba(248,248,246,0)");
    ctx.globalAlpha = 1; ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(p[0], p[1], r, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
  }

  var sorted = [], frames = 0, stats = [];
  function render() {
    var t0 = performance.now(), k, o;
    setBasis();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.fillStyle = PAPER; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    var outside = cam.z < 0;
    // the eye adjusts: from the bright apron the inside looks dark; inside, it opens up
    E = lerp(1.0, 2.1, smooth((-cam.z - 0.5) / 6));
    sorted.length = 0;
    for (k = 0; k < objs.length; k++) {
      o = objs[k]; if (o.hidden) continue;
      var lay = o.layer;
      if (o.leaf || o.id === "track") lay = outside ? 9 : 1.05;
      else if (lay === 9 && !outside) continue;
      o.L_ = lay;
      var dx = o.c[0] + o.t[0] - cam.x, dy = o.c[1] + o.t[1] - cam.y, dz = o.c[2] + o.t[2] - cam.z;
      o.dist = Math.sqrt(dx * dx + dy * dy + dz * dz) - o.bias;
      sorted.push(o);
    }
    sorted.sort(function (a, b) { return a.L_ - b.L_ || b.dist - a.dist; });
    var clipped = false;
    for (k = 0; k < sorted.length; k++) {
      o = sorted[k];
      if (o.L_ === 0 && !outside && !clipped) { // from inside, the world exists only through the gap
        var q = [toScreen(-GAP, 0, -0.3), toScreen(GAP, 0, -0.3), toScreen(GAP, DH, -0.3), toScreen(-GAP, DH, -0.3)];
        ctx.save(); ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[1][0], q[1][1]); ctx.lineTo(q[2][0], q[2][1]); ctx.lineTo(q[3][0], q[3][1]); ctx.closePath(); ctx.clip();
        clipped = true;
      }
      if (o.L_ > 0 && clipped) { ctx.restore(); clipped = false; }
      drawObject(o);
      if (o.id === "daylight" && !outside) drawOwnShadow(o);
    }
    if (clipped) ctx.restore();
    if (S.flood > 0) drawFlood();
    ctx.globalAlpha = 1;
    if (!frames && performance.mark) performance.mark("arrival-drawn");
    frames++;
    stats.push(performance.now() - t0); if (stats.length > 900) stats.shift();
    placeSpot();
    if (view === "threshold") {
      var g = toScreen(0, 0, -0.45); // on the apron, just short of the threshold
      enterBtn.style.transform = "translate(-50%,-50%) translate(" + g[0].toFixed(1) + "px," + clamp(g[1] + Math.max(44, H * 0.09), 60, H - 50).toFixed(1) + "px)";
    }
  }
  // Your own shadow, thrown ahead of you by the light through the gap.
  var FIGURE = [[-0.13, 0], [-0.19, 0.85], [-0.24, 1.38], [-0.1, 1.48], [-0.09, 1.55], [-0.1, 1.66], [-0.05, 1.75], [0.05, 1.75], [0.1, 1.66], [0.09, 1.55], [0.1, 1.48], [0.24, 1.38], [0.19, 0.85], [0.13, 0]];
  var SHC = new Float32Array(FIGURE.length * 3), SHI = FIGURE.map(function (v, i) { return i; });
  function drawOwnShadow(day) {
    var beamF = day.F[0]; if (!beamF) return;
    var gx = L[0], gz = L[2], gl = Math.sqrt(gx * gx + gz * gz), ux = -gz / gl, uz = gx / gl, k;
    ctx.save();
    if (!clipPoly(day.C, beamF.i)) { ctx.restore(); return; }
    ctx.beginPath(); ctx.moveTo(poly[0], poly[1]);
    for (k = 2; k < poly.length; k += 2) ctx.lineTo(poly[k], poly[k + 1]);
    ctx.closePath(); ctx.clip();
    for (k = 0; k < FIGURE.length; k++) { // into eye space, then clipped at the near plane like any face
      var f = FIGURE[k], w = toFloor([cam.x + ux * f[0], f[1], cam.z + uz * f[0]]);
      var dx = w[0] - cam.x, dy = 0.005 - cam.y, dz = w[2] - cam.z;
      SHC[k * 3] = dx * Rx + dz * Rz; SHC[k * 3 + 1] = dx * Ux + dy * Uy + dz * Uz; SHC[k * 3 + 2] = dx * Fx + dy * Fy + dz * Fz;
    }
    if (!clipPoly(SHC, SHI)) { ctx.restore(); return; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath(); ctx.moveTo(poly[0] * DPR, poly[1] * DPR);
    for (k = 2; k < poly.length; k += 2) ctx.lineTo(poly[k] * DPR, poly[k + 1] * DPR);
    ctx.closePath();
    ctx.globalAlpha = 1; ctx.fillStyle = tonePattern(TONES.deep, 0.42); ctx.fill();
    ctx.restore();
  }
  // Leaving: the paper comes up from the blow and takes the room with it.
  var floodAt = [0, 0];
  function drawFlood() {
    var R = Math.sqrt(W * W + H * H) * 1.05, r = R * easeIn(clamp(S.flood, 0, 1));
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalAlpha = 1; ctx.fillStyle = PAPER;
    ctx.beginPath(); ctx.arc(floodAt[0], floodAt[1], r, 0, Math.PI * 2); ctx.fill();
    if (S.flood < 0.98) { ctx.strokeStyle = RED; ctx.lineWidth = 1.35; ctx.globalAlpha = clamp(1 - S.flood * 1.6, 0, 1); ctx.beginPath(); ctx.arc(floodAt[0], floodAt[1], r, 0, Math.PI * 2); ctx.stroke(); }
  }

  // ---------------------------------------------------------------- the moving parts
  function poseHammer() {
    var o = byId.hammer, tg = byId.tag, h = S.hammer || HAMMER_REST;
    var z = norm(h.z), x = norm(sub(h.x, mul(z, dot(h.x, z)))), y = cross(z, x);
    [o, tg].forEach(function (ob) {
      var Lc = ob.local, P = ob.P;
      for (var k = 0; k < Lc.length; k += 3) {
        var a = Lc[k], b = Lc[k + 1], c = Lc[k + 2];
        P[k] = h.p[0] + x[0] * a + y[0] * b + z[0] * c;
        P[k + 1] = h.p[1] + x[1] * a + y[1] * b + z[1] * c;
        P[k + 2] = h.p[2] + x[2] * a + y[2] * b + z[2] * c;
      }
      normals(ob);
      ob.c = h.p.slice();
    });
    // the word on the tag reads along the handle
    var a0 = toScreenNoShake(h.p), a1 = toScreenNoShake(add(h.p, mul(z, -0.3)));
    var ang = Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
    if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
    tg.textAngle = ang;
  }
  function toScreenNoShake(p) { setBasis(); return toScreen(p[0], p[1], p[2]); }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mul(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function norm(a) { var m = Math.sqrt(dot(a, a)) || 1; return [a[0] / m, a[1] / m, a[2] / m]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function mixPose(a, b, t) { return { p: [lerp(a.p[0], b.p[0], t), lerp(a.p[1], b.p[1], t), lerp(a.p[2], b.p[2], t)], x: [lerp(a.x[0], b.x[0], t), lerp(a.x[1], b.x[1], t), lerp(a.x[2], b.x[2], t)], z: [lerp(a.z[0], b.z[0], t), lerp(a.z[1], b.z[1], t), lerp(a.z[2], b.z[2], t)] }; }
  // The hammer relative to the eye: right, up, forward (metres), and where the head points.
  function inHand(r, u, f, zz, xx) {
    var B = camBasis(), e = [cam.x, cam.y, cam.z];
    var p = add(add(add(e, mul(B.R, r)), mul(B.U, u)), mul(B.F, f));
    var z = norm(add(add(mul(B.R, zz[0]), mul(B.U, zz[1])), mul(B.F, zz[2])));
    var x = norm(add(add(mul(B.R, xx[0]), mul(B.U, xx[1])), mul(B.F, xx[2])));
    return { p: p, z: z, x: x };
  }
  function strikePose() {
    var B = camBasis();
    var z = norm(add(add(mul(B.F, 0.45), mul(B.R, -0.8)), [0, -0.18, 0])), x = [0, -1, 0]; // from the hand, at the right, to the nail
    x = norm(sub(x, mul(z, dot(x, z))));
    return { p: sub(NAIL, add(mul(x, 0.07), mul(z, 0.175))), z: z, x: x };
  }

  // ---------------------------------------------------------------- where the visitor stands
  function fRoom() { return W > H ? Math.max(W / 2 / Math.tan(37 * RAD), H / 2 / Math.tan(30 * RAD)) : Math.max(W / 2 / Math.tan(26 * RAD), H / 2 / Math.tan(44 * RAD)); }
  function thresholdPose() {
    // the whole front of the building where the screen is wide; the doors and the gable where it is tall
    var portrait = H > W * 1.1;
    var f = portrait ? Math.max(W * 1.2, H * 0.5) : Math.min(W * 0.7, H * 1.2);
    return { x: -2.2, y: 1.6, z: -24, yaw: 0.06, pitch: 0, f: f, cy: portrait ? 0.6 : 0.64 };
  }
  function roomPose() {
    var portrait = H > W * 1.1;
    // the phone stands further in, closer to the table and bench, with the bay's light underfoot
    if (portrait) return { x: -2.7, y: 1.6, z: 14.0, yaw: 0.5, pitch: -0.16, f: fRoom(), cy: 0.52 };
    return { x: 0.5, y: 1.6, z: 5.2, yaw: -0.04, pitch: -0.07, f: fRoom(), cy: 0.47 };
  }
  function benchPose() {
    var f = fRoom(), portrait = H > W * 1.1, span = portrait ? 2.2 : 4.4;
    var d = clamp(span * f / (0.86 * W), 1.6, 4.4);
    return { x: portrait ? 4.3 : 3.7, y: 1.6, z: 19.95 - d - (portrait ? 1.4 : 1.6), yaw: portrait ? 0.1 : 0.02, pitch: portrait ? -0.16 : -0.09, f: f, cy: portrait ? 0.36 : 0.46 };
  }
  function tablePose() {
    // standing where the stool was, looking down at the board
    var f = fRoom(), portrait = H > W * 1.1;
    var cxT = (DRAFT.x0 + DRAFT.x1) / 2;
    return portrait ? { x: cxT + 0.05, y: 1.62, z: DRAFT.z0 - 1.55, yaw: 0.02, pitch: -0.42, f: f, cy: 0.3 }
      : { x: cxT + 0.2, y: 1.62, z: DRAFT.z0 - 2.3, yaw: 0.3, pitch: -0.3, f: f, cy: 0.46 };
  }
  function setCam(p) { for (var k in p) cam[k] = p[k]; }

  // ---------------------------------------------------------------- moments
  var view = "threshold", tween = null, dirty = true, clock = 0, busy = false, kept = { yaw: 0, pitch: 0 };
  function glide(to, seconds, done, path) {
    var from = { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, f: cam.f, cy: cam.cy };
    if (still || seconds <= 0) { setCam(to); tween = null; dirty = true; kick(); if (done) done(); return; }
    tween = { from: from, to: to, t: 0, d: seconds, done: done, path: path };
    kick();
  }
  function stepTween(dt) {
    if (!tween) return false;
    tween.t = Math.min(1, tween.t + dt / tween.d);
    var e = ease(tween.t), a = tween.from, b = tween.to;
    if (tween.path) tween.path(tween.t, e);
    else {
      cam.x = lerp(a.x, b.x, e); cam.y = lerp(a.y, b.y, e); cam.z = lerp(a.z, b.z, e);
      cam.yaw = lerp(a.yaw, b.yaw, e); cam.pitch = lerp(a.pitch, b.pitch, e);
      cam.f = lerp(a.f, b.f, e); cam.cy = lerp(a.cy, b.cy, e);
    }
    if (tween.t >= 1) { var d = tween.done; tween = null; if (d) d(); }
    return true;
  }

  // The crossing: a walk in along the taxi line, through the gap, and the room opens out.
  function crossing(from, to) {
    var P0 = [from.x, from.z], P1 = [0, -7.5], P2 = [0.1, -1.2], P3 = [to.x, to.z];
    return function (t) {
      var e = ease(t), u = 1 - e;
      var x = u * u * u * P0[0] + 3 * u * u * e * P1[0] + 3 * u * e * e * P2[0] + e * e * e * P3[0];
      var z = u * u * u * P0[1] + 3 * u * u * e * P1[1] + 3 * u * e * e * P2[1] + e * e * e * P3[1];
      cam.x = x; cam.z = z;
      cam.y = 1.6 + 0.018 * Math.sin(e * Math.PI * 14) * Math.sin(Math.PI * t);
      var w = smooth((t - 0.55) / 0.45);
      cam.yaw = lerp(lerp(from.yaw, 0, smooth(t / 0.35)), to.yaw, w);
      cam.pitch = lerp(from.pitch, to.pitch, smooth(t));
      var g = smooth((t - 0.48) / 0.4);
      cam.f = lerp(lerp(from.f, from.f * 0.92, smooth(t / 0.5)), to.f, g);
      cam.cy = lerp(from.cy, to.cy, smooth(t));
    };
  }

  var enterBtn = document.getElementById("enter"), threshold = document.getElementById("threshold");
  var spotT = document.getElementById("spot-table"), spotB = document.getElementById("spot-bench"), desc = document.getElementById("room");
  var drawingPanel = document.getElementById("drawing"), benchPanel = document.getElementById("benchwork");
  var ROOM_TEXT = "Inside the hangar. Daylight comes through the gap in the doors and the roof lights and falls across an empty aircraft bay. Two cars stand under covers. At the back, a drafting table with a drawing taped to it and a pencil left on the sheet, its lamp still on and the stool pushed back; beside it a workbench under a lamp, with a mug, a Freeman folder and a crate marked Tangerine.";

  function enter() {
    if (view !== "threshold") return;
    view = "crossing"; busy = true;
    threshold.classList.add("gone");
    enterBtn.setAttribute("tabindex", "-1");
    document.documentElement.classList.add("inside");
    var to = roomPose();
    var done = function () {
      view = "room"; busy = false;
      kept.yaw = cam.yaw; kept.pitch = cam.pitch;
      threshold.hidden = true;
      desc.textContent = ROOM_TEXT;
      spotT.hidden = false; spotB.hidden = false; placeSpots();
      try { spotT.focus({ preventScroll: true }); } catch (e) { spotT.focus(); }
      dirty = true; kick();
    };
    if (still) { setCam(to); done(); return; }
    // the held breath: the word goes, nothing moves for a moment, then the walk in
    var from = { x: cam.x, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, f: cam.f, cy: cam.cy };
    setTimeout(function () { glide(to, W < 600 ? 3.4 : 3.8, done, crossing(from, to)); }, 650);
  }
  function openPanel(panel) {
    panel.hidden = false;
    document.documentElement.classList.add("reading");
    requestAnimationFrame(function () { panel.classList.add("open"); });
    var first = panel.querySelector("[data-first]");
    if (first) try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); }
  }
  function go(where) {
    if (busy || view !== "room") return;
    view = "approach"; busy = true; spotT.hidden = true; spotB.hidden = true;
    var to = where === "table" ? tablePose() : benchPose();
    glide(to, where === "table" ? 2.0 : 2.2, function () {
      view = where; busy = false; dirty = true;
      desc.textContent = where === "table" ? "At the drafting table. The drawing on the board is Western sketchbook I." : "At the workbench. A Freeman folder lies by the hammer, and a crate marked Tangerine stands under the bench.";
      // a moment at the table before the sheet comes up
      setTimeout(function () { if (view === where) openPanel(where === "table" ? drawingPanel : benchPanel); }, still ? 0 : 600);
    });
  }
  function stepBack() {
    if (busy || (view !== "table" && view !== "bench")) return;
    var from = view;
    [drawingPanel, benchPanel].forEach(function (p) { p.classList.remove("open"); p.hidden = true; });
    document.documentElement.classList.remove("reading");
    view = "approach"; busy = true;
    glide(roomPose(), 1.7, function () {
      view = "room"; busy = false; desc.textContent = ROOM_TEXT;
      spotT.hidden = false; spotB.hidden = false; placeSpots();
      var b = from === "table" ? spotT : spotB;
      try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); }
      dirty = true;
    });
  }
  function stepLift() { return false; }
  function resetBench() {}

  // ---------------------------------------------------------------- the two places to go
  var rects = { table: null, bench: null };
  function project(boxv) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (var i = 0; i < 8; i++) {
      var p = toScreen(i & 1 ? boxv[3] : boxv[0], i & 2 ? boxv[4] : boxv[1], i & 4 ? boxv[5] : boxv[2]);
      if (p[2] <= 0.1) return null;
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
    }
    return [x0, y0, x1, y1];
  }
  function fit(r) {
    if (!r) return null;
    var cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2, w = Math.max(44, r[2] - r[0]), h = Math.max(44, r[3] - r[1]);
    r = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
    if (r[2] < 0 || r[0] > W || r[3] < 0 || r[1] > H) return null;
    // keep the frame (and its label) inside the screen
    var m = 6, x0 = Math.max(m, r[0]), x1 = Math.min(W - m, r[2]), y0 = Math.max(m, r[1]), y1 = Math.min(H - m, r[3]);
    if (x1 - x0 < 44) { if (x0 <= m) x1 = x0 + 44; else x0 = x1 - 44; }
    if (y1 - y0 < 44) { if (y0 <= m) y1 = y0 + 44; else y0 = y1 - 44; }
    return [x0, y0, x1, y1];
  }
  function placeOne(btn, r) {
    if (r) { btn.style.transform = "translate(" + r[0].toFixed(1) + "px," + r[1].toFixed(1) + "px)"; btn.style.width = (r[2] - r[0]).toFixed(1) + "px"; btn.style.height = (r[3] - r[1]).toFixed(1) + "px"; btn.classList.remove("off"); }
    else btn.classList.add("off");
  }
  function placeSpots() {
    if (view !== "room") { rects.table = rects.bench = null; return; }
    setBasis();
    rects.table = fit(project([DRAFT.x0 - 0.7, 0, DRAFT.z0 - 1.1, DRAFT.x1 + 0.1, 1.9, DRAFT.z1 + 0.1]));
    rects.bench = fit(project([BENCH.x0 - 0.05, 0, BENCH.z0 - 0.1, 6.4, 2.45, 20]));
    placeOne(spotT, rects.table); placeOne(spotB, rects.bench);
  }
  var placeSpot = placeSpots, setSpot = placeSpots;
  function hit(x, y) {
    var r = rects.table; if (r && x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return "table";
    r = rects.bench; if (r && x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return "bench";
    return null;
  }
  var TABLE_C = [(DRAFT.x0 + DRAFT.x1) / 2, 1, DRAFT.z0], BENCH_C = [4, 1, 19.6];
  function act(where) {
    if (view !== "room" || busy) return;
    go(where);
  }

  // ---------------------------------------------------------------- looking around
  function look(dx, dy) {
    if (view !== "room") return;
    var sens = 1 / cam.f, base = roomPose();
    cam.yaw = clamp(cam.yaw - dx * sens, base.yaw - 1.35, base.yaw + 1.35);
    cam.pitch = clamp(cam.pitch + dy * sens, -0.5, 0.35);
    placeSpots(); dirty = true; kick();
  }
  var KEEP_OUT = [[4.25, 6.2, 2.7], [-6.2, 15.2, 2.7]];
  function walk(metres) {
    if (view !== "room" || busy) return;
    var p = { x: cam.x + Math.sin(cam.yaw) * metres, z: cam.z + Math.cos(cam.yaw) * metres };
    p.x = clamp(p.x, -13.5, 13.5); p.z = clamp(p.z, 0.8, 16.0);
    KEEP_OUT.forEach(function (c) {
      var dx = p.x - c[0], dz = p.z - c[1], d = Math.sqrt(dx * dx + dz * dz);
      if (d < c[2]) { d = d || 1; p.x = c[0] + dx / d * c[2]; p.z = c[1] + dz / d * c[2]; }
    });
    glide({ x: p.x, y: 1.6, z: p.z, yaw: cam.yaw, pitch: cam.pitch, f: cam.f, cy: cam.cy }, 0.55, placeSpots);
  }

  var drag = null;
  canvas.addEventListener("pointerdown", function (e) {
    if (view === "threshold") return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* fine */ }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (drag && drag.id === e.pointerId) {
      if (!drag.moved && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 7) drag.moved = true;
      if (drag.moved) { look(e.clientX - drag.x, e.clientY - drag.y); canvas.style.cursor = "grabbing"; }
      drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (e.pointerType === "mouse") hover(e.clientX, e.clientY);
  });
  function hover(x, y) {
    var on = !busy && view === "room" && hit(x, y);
    canvas.style.cursor = on ? "pointer" : (view === "room" ? "move" : "default");
    var h = on || null;
    if (h !== hovered) { hovered = h; spotT.classList.toggle("hot", h === "table"); spotB.classList.toggle("hot", h === "bench"); }
  }
  var hovered = null;
  function release(e) {
    if (!drag || drag.id !== e.pointerId) return;
    var d = drag; drag = null;
    canvas.style.cursor = "";
    if (!d.moved && e.type === "pointerup") {
      var w = view === "room" && hit(e.clientX, e.clientY);
      if (w) act(w);
      else if (view === "table" || view === "bench") stepBack();
    }
    if (e.pointerType === "mouse") hover(e.clientX, e.clientY);
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  enterBtn.addEventListener("click", function () { enter(); });
  spotT.addEventListener("click", function (e) { e.preventDefault(); act("table"); });
  spotB.addEventListener("click", function (e) { e.preventDefault(); act("bench"); });
  Array.prototype.forEach.call(document.querySelectorAll("[data-back]"), function (b) { b.addEventListener("click", function () { stepBack(); }); });
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.documentElement.classList.contains("direct")) return;
    if (view === "threshold") {
      if ((e.key === "Enter" || e.key === " " || e.key === "Spacebar") && e.target !== enterBtn && !(e.target && e.target.closest && e.target.closest("a,button"))) { e.preventDefault(); if (!e.repeat) enter(); }
      return;
    }
    var k = e.key;
    if (k === "Escape") { stepBack(); return; }
    if (view !== "room") return;
    if (k === "ArrowLeft" || k === "a" || k === "A") { e.preventDefault(); glideLook(-0.22); }
    else if (k === "ArrowRight" || k === "d" || k === "D") { e.preventDefault(); glideLook(0.22); }
    else if (k === "ArrowUp" || k === "w" || k === "W") { e.preventDefault(); walk(1.2); }
    else if (k === "ArrowDown" || k === "s" || k === "S") { e.preventDefault(); walk(-1.2); }
  });
  function glideLook(d) {
    if (busy || view !== "room") return;
    var base = roomPose(), lim = 1.35;
    glide({ x: cam.x, y: cam.y, z: cam.z, yaw: clamp(cam.yaw + d, base.yaw - lim, base.yaw + lim), pitch: cam.pitch, f: cam.f, cy: cam.cy }, 0.35, placeSpots);
  }
  function faceIfHidden(which, p) { if (view === "room" && !busy && !rects[which]) { var yaw = Math.atan2(p[0] - cam.x, p[2] - cam.z); glide({ x: cam.x, y: cam.y, z: cam.z, yaw: yaw, pitch: roomPose().pitch, f: cam.f, cy: cam.cy }, 0.6, placeSpots); } }
  spotT.addEventListener("focus", function () { faceIfHidden("table", TABLE_C); });
  spotB.addEventListener("focus", function () { faceIfHidden("bench", BENCH_C); });

  // ---------------------------------------------------------------- dust in the light
  // Specks drifting in the sun that comes through the gap in the doors. On their own canvas,
  // so the room is not redrawn for them. None while outside, and none with reduced motion.
  var dustC = document.getElementById("dust"), dctx = dustC && dustC.getContext("2d"), DUST = [], dustRaf = 0, dustLast = 0;
  (function () {
    var seed = 7; var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < 90; i++) {
      var gx = (rnd() * 2 - 1) * GAP * 1.1, gy = rnd() * DH, t = rnd() * 14;
      var p = [gx + L[0] * t, gy + L[1] * t, L[2] * t];
      if (p[1] < 0.15) { p[1] = 0.15 + rnd() * 1.5; }
      DUST.push({ p: p, ph: rnd() * 6.28, sp: 0.15 + rnd() * 0.35, r: 0.5 + rnd() * 0.9 });
    }
  })();
  function dustFrame(now) {
    dustRaf = 0;
    if (!dctx) return;
    var inside = view !== "threshold" && view !== "crossing" || (view === "crossing" && cam.z > -1);
    if (still || !inside || document.hidden) { dctx.clearRect(0, 0, dustC.width, dustC.height); return; }
    if (now - dustLast > 30) {
      dustLast = now;
      var t = now / 1000;
      dctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      dctx.clearRect(0, 0, W, H);
      dctx.fillStyle = RED;
      setBasis();
      for (var i = 0; i < DUST.length; i++) {
        var d = DUST[i];
        var x = d.p[0] + Math.sin(t * d.sp + d.ph) * 0.25, y = d.p[1] + Math.sin(t * d.sp * 0.7 + d.ph * 2) * 0.18 + ((t * 0.02 * d.sp + d.ph) % 1) * -0.1, z = d.p[2] + Math.cos(t * d.sp * 0.5 + d.ph) * 0.25;
        var q = toScreen(x, y, z);
        if (q[2] < 0.4 || q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) continue;
        var rr = Math.max(0.6, Math.min(2.2, d.r * cam.f / q[2] * 0.004));
        dctx.globalAlpha = 0.35 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.9 + d.ph * 3));
        dctx.beginPath(); dctx.arc(q[0], q[1], rr, 0, 6.283); dctx.fill();
      }
    }
    dustRaf = requestAnimationFrame(dustFrame);
  }
  function dustKick() { if (!dustRaf) dustRaf = requestAnimationFrame(dustFrame); }
  document.addEventListener("visibilitychange", dustKick);

  // ---------------------------------------------------------------- the loop
  var raf = 0, last = 0, idle = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60; last = now;
    clock += dt;
    var moving = stepTween(dt);
    var lifting = stepLift(dt);
    var sockMoves = view === "threshold" && !still;
    if (sockMoves) poseSock(clock);
    poseHammer();
    if (moving || lifting || dirty || (sockMoves && (idle++ & 1) === 0)) { render(); dirty = false; }
    dustKick();
    if (moving || lifting || sockMoves || tween) raf = requestAnimationFrame(frame); else last = 0;
  }
  function poseSock(t) {
    var o = byId.sock, P = o.P, B = o.base, sw = Math.sin(t * 1.1) * 0.16 + Math.sin(t * 2.7) * 0.05;
    for (var k = 3; k < P.length; k += 3) { P[k + 1] = B[k + 1] + sw * (k / 3) * 0.08; P[k + 2] = B[k + 2] + sw * (k / 3) * 0.3; }
  }
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    var vv = window.visualViewport; if (vv && vv.scale === 1) { W = Math.round(vv.width); H = Math.round(vv.height); }
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    if (dustC) { dustC.width = canvas.width; dustC.height = canvas.height; dustLast = 0; }
    makePatterns();
    if (view === "threshold") setCam(thresholdPose());
    else if (view === "room" && !tween) { var r = roomPose(); cam.f = r.f; cam.cy = r.cy; }
    else if (view === "bench" && !tween) setCam(benchPose());
    else if (view === "table" && !tween) setCam(tablePose());
    lineScale = clamp(Math.min(W, H) / 700, 0.85, 1.25);
    dirty = true; render(); dirty = false; placeSpots();
  }
  motionQuery.addEventListener && motionQuery.addEventListener("change", function (e) { still = e.matches; dirty = true; kick(); });
  window.addEventListener("resize", function () { resize(); });

  build();
  resize();
  poseHammer();
  render();
  kick();
  document.documentElement.classList.add("ready");
  if (performance.mark) performance.mark("arrival-interactive");

  // For the tests: the state of the scene, and where things are on screen.
  window.__arrival = {
    state: function () { return { view: view, busy: busy, moving: !!tween, still: still, frames: frames, flood: S.flood, cam: { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, f: cam.f }, rects: { table: rects.table && rects.table.slice(), bench: rects.bench && rects.bench.slice() } }; },
    stats: function () { return stats.slice(); },
    resetStats: function () { stats.length = 0; },
    look: function (dx, dy) { look(dx, dy); }
  };
})();
