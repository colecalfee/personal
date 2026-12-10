/* The Hangar (/hangar/): one room, drawn as a section perspective and brought to life.

   No library. The room is a small model in metres (x across, y up, z from the
   doors at 0 to the cut at 20). Every frame it is projected to a 2D canvas as
   an ink drawing: faces are painted far to near in the paper colour and only
   their outlines, creases and notes are inked, so nearer things hide farther
   ones the way they do in a hand-drawn perspective.

   The proportions (30 m x 20 m, eave 6.6 m, ridge 9.2 m, a 20 m x 6 m door,
   portal frames, taxi line, slab joints, workbench, drums, shelving) are the
   hangar of The Drive In (colecalfee/emberwing, tangerine/src/world.js and
   hangar.js), redrawn as line work.

   Sections: model helpers, the room, camera and drawing, interaction, sound. */
(function () {
  "use strict";
  var canvas = document.getElementById("drawing");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  var css = getComputedStyle(document.documentElement);
  var RED = (css.getPropertyValue("--red") || "#c4161c").trim();
  var PAPER = (css.getPropertyValue("--paper") || "#f8f8f6").trim();
  var FONT = "GeistMono,GeistMonoFallback,Menlo,Consolas,monospace";
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var still = motionQuery.matches;
  var RAD = Math.PI / 180;

  // Where each thing leads. Every address here already exists elsewhere in Cole's
  // own pages or repositories; none is invented. null means the interaction is
  // complete inside the room.
  var LINKS = {
    bench: "https://www.freemangc.com/",              // as on /info/ and /work/freeman-general-contracting/
    computer: "https://ex-tangerina.com/",             // as on /info/
    // Emberwing has no working public address yet: the one in its README
    // (colemanvii.github.io/emberwing/) answers 404, and ex-tangerina.com/emberwing/ does too.
    // Until Cole names one, the doors open and close and lead nowhere. Put the address here.
    doors: null
  };

  var HW = 15, DEP = 20, EAVE = 6.6, RIDGE = 9.2, DW = 10, DH = 6;

  // ---------------------------------------------------------------- model helpers
  var objs = [];
  function O(id, layer, bias) {
    var o = { id: id, layer: layer == null ? 3 : layer, bias: bias || 0, V: [], F: [], L: [], T: [], t: [0, 0, 0], tf: null, soft: false, alpha: 1, hidden: false };
    objs.push(o);
    return o;
  }
  function vx(o, x, y, z) {
    if (o.tf) { var p = o.tf(x, y, z); x = p[0]; y = p[1]; z = p[2]; }
    o.V.push(x, y, z);
    return o.V.length / 3 - 1;
  }
  // Edge modes: 0 never, 1 crease (always inked where visible), 2 outline only.
  function face(o, idx, e, opt) {
    var f = { i: idx, e: typeof e === "number" ? idx.map(function () { return e; }) : e, fill: PAPER, ds: false, L: null, nb: null, n: [0, 0, 0] };
    if (opt) for (var k in opt) f[k] = opt[k];
    o.F.push(f);
    return f;
  }
  // Line styles: 0 light, 1 fine, 2 medium, 3 heavy.
  function line(o, pts, s, opt) {
    var l = { i: pts.map(function (p) { return vx(o, p[0], p[1], p[2]); }), s: s == null ? 1 : s, dash: null, close: false, n: null, on: null };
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
  // A polygon in the xy plane (counter-clockwise seen from +z) pulled from z0 to z1.
  function extrude(o, poly, z0, z1, e, opt) {
    if (e == null) e = 1;
    var fr = [], bk = [], n = poly.length, k;
    for (k = 0; k < n; k++) { fr.push(vx(o, poly[k][0], poly[k][1], z1)); bk.push(vx(o, poly[k][0], poly[k][1], z0)); }
    face(o, fr.slice(), e, opt);
    face(o, bk.slice().reverse(), e, opt);
    for (k = 0; k < n; k++) { var m = (k + 1) % n; face(o, [fr[k], bk[k], bk[m], fr[m]], e, opt); }
  }
  // A cylinder along x, y or z from the base point, n sides.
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
      for (var k = 0; k < n; k++) { // Newell's method: sound for any polygon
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
    if (!o.c) {
      var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (k = 0; k < o.P.length; k += 3) for (n = 0; n < 3; n++) { lo[n] = Math.min(lo[n], o.P[k + n]); hi[n] = Math.max(hi[n], o.P[k + n]); }
      o.c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
    }
  }

  // ---------------------------------------------------------------- the room
  var planeShift = 0;
  var S = { door: 0.32, hammer: 0, awake: 0, sound: false, wave: 0 }; // what is alive in the drawing
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  function build() {
    var o, k, x, z, y;

    // -- outside, seen only through the door opening
    o = O("outside", 0);
    for (x = -30; x <= 30; x += 6) line(o, [[x, 0, 0], [x, 0, -52]], 0);
    for (z = -6; z >= -48; z -= 6) line(o, [[-36, 0, z], [36, 0, z]], 0);
    line(o, [[0, 0, 0], [0, 0, -52]], 1, { dash: [16, 4, 3, 4] });
    line(o, [[-700, 0, -52], [700, 0, -52]], 1);
    line(o, [[-700, 0, -70], [700, 0, -70]], 1);
    for (x = -600; x < 600; x += 30) line(o, [[x, 0, -61], [x + 15, 0, -61]], 0);
    line(o, [[-9000, 0, -6000], [9000, 0, -6000]], 1);
    var ridge = [], far = [];
    for (k = 0; k <= 60; k++) {
      x = -5200 + k * 173;
      ridge.push([x, 190 + 150 * Math.sin(k * 0.9) + 90 * Math.sin(k * 2.3 + 1) + 60 * Math.sin(k * 0.31), -3600]);
      far.push([x * 1.5, 420 + 220 * Math.sin(k * 0.5 + 2) + 120 * Math.sin(k * 1.7), -5600]);
    }
    line(o, ridge, 1); line(o, far, 0);
    line(o, ring(1500, 1250, -5800, 260, "z", 28), 0);
    line(o, [[16, 0, -30], [16, 6, -30]], 1); // windsock mast

    o = O("sock", 0); o.dyn = true;
    line(o, [[16, 6, -30], [18.6, 5.7, -30], [18.6, 5.2, -30], [16, 5.3, -30]], 1, { close: true });

    o = O("plane", 0); o.c = [0, 0, 0];
    line(o, [[7, 0, 0], [-7, 0, 0]], 2);
    line(o, [[2.5, 0, 0], [-3, 0, 5.6], [-4.2, 0, 5.6], [-2.4, 0, 0], [-4.2, 0, -5.6], [-3, 0, -5.6]], 2, { close: true });
    line(o, [[-4, 0, 0], [-6.4, 2.3, 0], [-7, 2.3, 0], [-7, 0, 0]], 2);
    line(o, [[-5.4, 0, 0], [-6.9, 0, 2.2], [-7.2, 0, 2.2], [-7, 0, 0], [-7.2, 0, -2.2], [-6.9, 0, -2.2]], 1, { close: true });

    // -- the door leaves: two each side, sliding behind the front wall
    for (k = 0; k < 4; k++) {
      o = O("leaf" + k, 1);
      var z0 = k < 2 ? -0.14 : -0.3, z1 = z0 + 0.1;
      var b = box(o, 0, 0, z0, 5, DH, z1, 1);
      for (x = 1; x < 5; x += 1) line(o, [[x, 0.15, z1], [x, DH - 0.15, z1]], 0, { face: b.pz });
      line(o, [[0.15, 3.2, z1], [4.85, 3.2, z1]], 0, { face: b.pz });
      for (x = 0.5; x < 4.6; x += 1) line(o, [[x, 3.6, z1], [x + 0.7, 3.6, z1], [x + 0.7, 4.7, z1], [x, 4.7, z1]], 0, { face: b.pz, close: true });
      o.leaf = k;
    }

    // -- the front wall hides the leaves stacked behind it
    o = O("front", 2); o.c = [0, 3, 0];
    var fw = { fill: PAPER };
    face(o, [vx(o, -HW, 0, 0), vx(o, -DW, 0, 0), vx(o, -DW, DH, 0), vx(o, -HW, DH, 0)], 0, fw);
    face(o, [vx(o, DW, 0, 0), vx(o, HW, 0, 0), vx(o, HW, DH, 0), vx(o, DW, DH, 0)], 0, fw);
    face(o, [vx(o, -HW, DH, 0), vx(o, HW, DH, 0), vx(o, HW, EAVE, 0), vx(o, 0, RIDGE, 0), vx(o, -HW, EAVE, 0)], 0, fw);

    // -- the shell: floor, walls and roof as line work, each plane inked only from inside
    o = O("shell", 2); o.c = [0, 3, 10];
    var FLOOR = { n: [0, 1, 0, 0, 0, 0] }, LEFT = { n: [1, 0, 0, -HW, 0, 0] }, RIGHT = { n: [-1, 0, 0, HW, 0, 0] };
    var BACK = { n: [0, 0, -1, 0, 0, DEP] }, FRONT = { n: [0, 0, 1, 0, 0, 0] };
    var RL = { n: [0.171, -0.985, 0, -HW, EAVE, 0] }, RR = { n: [-0.171, -0.985, 0, HW, EAVE, 0] };
    function sl(pts, s, plane, extra) { var op = { n: plane.n }; if (extra) for (var q in extra) op[q] = extra[q]; return line(o, pts, s, op); }
    sl([[-HW, 0, 0], [-HW, 0, DEP], [HW, 0, DEP], [HW, 0, 0]], 2, FLOOR);
    sl([[-HW, 0, 0], [-DW, 0, 0]], 2, FLOOR); sl([[DW, 0, 0], [HW, 0, 0]], 2, FLOOR);
    for (x = -10; x <= 10; x += 5) if (x) sl([[x, 0, 0], [x, 0, DEP]], 0, FLOOR);
    for (z = 5; z < DEP; z += 5) sl([[-HW, 0, z], [HW, 0, z]], 0, FLOOR);
    sl([[0, 0, 0], [0, 0, 18.4]], 1, FLOOR, { dash: [16, 4, 3, 4] });
    sl([[-DW, 0, 0.35], [DW, 0, 0.35]], 1, FLOOR);
    [[-HW, LEFT], [HW, RIGHT]].forEach(function (w) {
      var X = w[0], pl = w[1];
      sl([[X, 0, 0], [X, EAVE, 0], [X, EAVE, DEP], [X, 0, DEP]], 2, pl);
      sl([[X, 2.2, 0], [X, 2.2, DEP]], 0, pl); sl([[X, 3.7, 0], [X, 3.7, DEP]], 0, pl);
      for (z = 0.9; z < DEP; z += 5) sl([[X, 4.1, z], [X, 5.7, z], [X, 5.7, z + 3.2], [X, 4.1, z + 3.2]], 1, pl, { close: true });
      for (z = 0.9; z < DEP; z += 5) sl([[X, 4.1, z + 1.6], [X, 5.7, z + 1.6]], 0, pl);
    });
    sl([[-HW, 0, DEP], [-HW, EAVE, DEP], [0, RIDGE, DEP], [HW, EAVE, DEP], [HW, 0, DEP]], 2, BACK);
    sl([[-HW, 2.2, DEP], [HW, 2.2, DEP]], 0, BACK); sl([[-HW, 3.7, DEP], [HW, 3.7, DEP]], 0, BACK); sl([[-HW, EAVE, DEP], [HW, EAVE, DEP]], 0, BACK);
    sl([[11, 0, DEP], [11, 2.1, DEP], [12, 2.1, DEP], [12, 0, DEP]], 1, BACK);
    sl([[-HW, 0, 0], [-HW, EAVE, 0], [0, RIDGE, 0], [HW, EAVE, 0], [HW, 0, 0]], 2, FRONT);
    sl([[-DW, 0, 0], [-DW, DH, 0], [DW, DH, 0], [DW, 0, 0]], 3, FRONT);
    sl([[-HW, EAVE, 0], [HW, EAVE, 0]], 0, FRONT);
    [[-1, RL], [1, RR]].forEach(function (r) {
      var sg = r[0], pl = r[1];
      for (k = 1; k <= 4; k++) { x = sg * HW * (1 - k / 5); y = EAVE + (RIDGE - EAVE) * k / 5; sl([[x, y, 0], [x, y, DEP]], k === 5 ? 1 : 0, pl); }
      sl([[sg * HW, EAVE, 0], [sg * HW, EAVE, DEP]], 2, pl);
      if (sg > 0) for (z = 1.2; z < DEP; z += 5) { // skylights on the sun side
        var xa = HW * 0.74, xb = HW * 0.46, ya = EAVE + (RIDGE - EAVE) * 0.26, yb = EAVE + (RIDGE - EAVE) * 0.54;
        sl([[xa, ya, z], [xb, yb, z], [xb, yb, z + 2.6], [xa, ya, z + 2.6]], 1, pl, { close: true });
      }
    });
    sl([[0, RIDGE, 0], [0, RIDGE, DEP]], 1, { n: [0, -1, 0, 0, RIDGE, 0] });
    // parking bays and the shade under each cover
    [[-6, 8.6, 0.2, 2.7, 5.6], [5.6, 9.4, -0.24, 2.6, 5.4]].forEach(function (c) {
      var tf = yawTf(c[0], 0, c[1], c[2]), hw = c[3] / 2, hl = c[4] / 2;
      sl([tf(-hw, 0, -hl), tf(-hw, 0, hl), tf(hw, 0, hl), tf(hw, 0, -hl)], 0, FLOOR, { close: true });
      for (z = -hl + 0.7; z < hl - 0.5; z += 0.16) sl([tf(-hw + 0.5, 0, z), tf(hw - 0.5, 0, z)], 0, FLOOR);
    });

    // -- sunlight through the doors, hatched on the floor (rebuilt as the doors move)
    o = O("sun", 2); o.dyn = true; o.c = [0, 0, 5];
    for (k = 0; k < 30; k++) line(o, [[0, 0, 0], [0, 0, 0]], 0, { n: FLOOR.n });

    // -- portal frames
    [0.3, 5, 10, 15, 19.7].forEach(function (zf, fi) {
      [-1, 1].forEach(function (sg) {
        var c = O("col" + fi + sg);
        box(c, sg * HW - 0.3 * (sg > 0 ? 1 : 0), 0, zf - 0.13, sg * HW + 0.3 * (sg < 0 ? 1 : 0), EAVE - 0.35, zf + 0.13, 1);
        var r = O("raf" + fi + sg);
        var poly = sg < 0 ? [[-HW, EAVE - 0.5], [0, RIDGE - 0.5], [0, RIDGE - 0.08], [-HW, EAVE - 0.08]] : [[0, RIDGE - 0.5], [HW, EAVE - 0.5], [HW, EAVE - 0.08], [0, RIDGE - 0.08]];
        extrude(r, poly, zf - 0.11, zf + 0.11, 1);
        r.c = [sg * 7.5, 8, zf];
      });
    });

    // -- 01 workbench, pegboard, hammer (left wall)
    o = O("peg", 3, -2);
    var pb = face(o, [vx(o, -14.96, 1.3, 11), vx(o, -14.96, 1.3, 14), vx(o, -14.96, 2.5, 14), vx(o, -14.96, 2.5, 11)], 1, { ds: true });
    function pg(pts, s, cl) { line(o, pts.map(function (p) { return [-14.95, p[1], p[0]]; }), s == null ? 1 : s, { face: pb, close: !!cl }); }
    pg([[11.2, 2.2], [12.0, 2.3], [12.0, 2.12], [11.2, 1.95]], 1, true); pg([[12.0, 2.34], [12.25, 2.34], [12.25, 2.06], [12.0, 2.06]], 1, true); // handsaw
    pg([[12.5, 2.35], [12.5, 1.75], [12.95, 1.75], [12.95, 1.83], [12.58, 1.83], [12.58, 2.35]], 1, true); // square
    for (k = 0; k < 3; k++) { pg([[13.2 + k * 0.2, 2.3], [13.2 + k * 0.2, 1.85 + k * 0.08]], 2); pg(ring(0, 2.34, 13.2 + k * 0.2, 0.04, "x", 8).map(function (p) { return [p[2], p[1]]; }), 1); }
    pg([[11.2, 1.55], [12.3, 1.55], [12.3, 1.65], [11.2, 1.65]], 1, true); pg(ring(0, 1.6, 11.75, 0.03, "x", 8).map(function (p) { return [p[2], p[1]]; }), 0); // level
    pg([[12.6, 1.45], [13.7, 1.45]], 0); pg([[12.6, 1.6], [13.7, 1.6]], 0);

    o = O("bench", 3);
    box(o, -14.95, 0.86, 10.7, -14.0, 0.93, 14.3, 1);
    [[10.78, 10.88], [14.12, 14.22]].forEach(function (zz) { [[-14.9, -14.8], [-14.15, -14.05]].forEach(function (xx) { box(o, xx[0], 0, zz[0], xx[1], 0.86, zz[1], 1); }); });
    box(o, -14.9, 0.22, 10.88, -14.1, 0.26, 14.12, 1);
    box(o, -14.8, 0.26, 11.2, -14.3, 0.56, 11.9, 1); // toolbox on the shelf
    o.c = [-14.5, 0.5, 12.5];

    o = O("vise", 3, 1.2);
    box(o, -14.28, 0.93, 13.5, -14.02, 1.08, 13.72, 1); box(o, -14.04, 0.96, 13.44, -13.94, 1.1, 13.78, 1);
    cyl(o, -14.05, 1.0, 13.3, 0.012, 0.6, "z", 6);

    o = O("hammer", 3, 1.6); o.dyn = true; o.local = [];
    (function () {
      var keep = o.V; o.V = o.local; // model the hammer about its own grip, then pose it each frame
      box(o, -0.016, -0.016, -0.17, 0.016, 0.016, 0.17, 1);        // handle along z
      box(o, -0.075, -0.022, 0.15, 0.035, 0.022, 0.2, 1);          // head
      box(o, 0.035, -0.027, 0.143, 0.07, 0.027, 0.207, 1);         // face
      extrude(o, [[-0.13, -0.006], [-0.075, -0.02], [-0.075, 0.02], [-0.13, 0.012]], 0.155, 0.195, 1); // claw
      o.local = o.V; o.V = keep;
      for (var q = 0; q < o.local.length; q++) o.V.push(0);
    })();
    o.c = [-14.3, 0.97, 12.75];

    o = O("stool", 3, 0.6);
    cyl(o, -13.4, 0.56, 11.5, 0.17, 0.04, "y", 12);
    cyl(o, -13.4, 0, 11.5, 0.02, 0.56, "y", 5);

    // -- 02 Scout and 03 the 911, both under cover
    cover("scout", { at: [-6, 8.6], yaw: 0.2, len: 4.3, hem: 0.24, px: 0.3, py: 0.5,
      h: [[0, 1.02], [0.04, 1.08], [0.3, 1.12], [0.42, 1.74], [0.5, 1.8], [0.94, 1.8], [1, 1.72]],
      w: [[0, 0.86], [0.1, 0.92], [0.9, 0.92], [1, 0.88]], wheels: [0.19, 0.8, 0.39], track: 0.74 });
    cover("nine", { at: [5.6, 9.4], yaw: -0.24, len: 4.3, hem: 0.2, px: 0.46, py: 0.62,
      h: [[0, 0.62], [0.08, 0.72], [0.3, 0.86], [0.44, 1.27], [0.52, 1.31], [0.68, 1.2], [0.86, 0.96], [0.93, 0.98], [1, 0.78]],
      w: [[0, 0.74], [0.16, 0.84], [0.4, 0.82], [0.62, 0.84], [0.82, 0.92], [1, 0.8]], wheels: [0.2, 0.74, 0.33], track: 0.7 });

    // -- drums and shelving by the door (details kept from The Drive In)
    o = O("drums"); cyl(o, -13.6, 0, 1.6, 0.3, 0.9, "y", 14); cyl(o, -12.9, 0, 1.3, 0.3, 0.9, "y", 14);
    o = O("shelf");
    [10.6, 12.6, 14.6].forEach(function (sx) { box(o, sx - 0.04, 0, 0.1, sx + 0.04, 2.4, 0.7, 1); });
    [0.4, 1.1, 1.8, 2.4].forEach(function (sy) { box(o, 10.6, sy - 0.03, 0.1, 14.6, sy, 0.7, 1); });
    box(o, 10.9, 0.4, 0.15, 11.6, 0.8, 0.6, 1); box(o, 12.9, 1.1, 0.15, 13.5, 1.45, 0.6, 1); box(o, 13.2, 0.4, 0.15, 14.3, 0.75, 0.6, 1); box(o, 11.2, 1.8, 0.15, 12, 2.1, 0.6, 1);

    // -- 05 sound system (right wall, nearer the doors)
    o = O("credenza");
    box(o, 14.35, 0.14, 6.4, 14.95, 0.66, 8.6, 1);
    [[6.45, 6.53], [8.47, 8.55]].forEach(function (zz) { box(o, 14.42, 0, zz[0], 14.5, 0.14, zz[1], 1); });
    var cf = o.F[3]; // the face towards the room (-x)
    for (z = 6.55; z < 7.5; z += 0.035) line(o, [[14.34, 0.2, z], [14.34, 0.6, z]], 0, { face: cf }); // records
    line(o, [[14.34, 0.14, 7.5], [14.34, 0.66, 7.5]], 1, { face: cf });
    line(o, [[14.34, 0.4, 7.6], [14.34, 0.4, 8.5]], 0, { face: cf });

    o = O("hifi", 3, 1.2);
    var tt = box(o, 14.4, 0.66, 6.55, 14.9, 0.76, 7.15, 1); // turntable plinth
    var rc = box(o, 14.42, 0.66, 7.5, 14.9, 0.82, 8.45, 1); // receiver
    line(o, ring(14.65, 0.765, 6.83, 0.19, "y", 20), 1, { face: tt.py });
    line(o, ring(14.65, 0.765, 6.83, 0.06, "y", 10), 0, { face: tt.py });
    line(o, [[14.86, 0.765, 7.08], [14.72, 0.765, 6.92]], 2, { face: tt.py });
    for (k = 0; k < 4; k++) line(o, ring(14.41, 0.74, 7.66 + k * 0.2, 0.035, "x", 8), 1, { face: rc.nx });
    line(o, [[14.41, 0.7, 7.58], [14.41, 0.7, 8.36]], 0, { face: rc.nx });
    o.tick = line(o, [[14.65, 0.767, 6.83], [14.82, 0.767, 6.83]], 1, { face: tt.py });

    [5.5, 9.0].forEach(function (sz, si) {
      var sp = O("speaker" + si);
      var sb = box(sp, 14.5, 0, sz, 14.92, 1.08, sz + 0.4, 1);
      line(sp, ring(14.49, 0.42, sz + 0.2, 0.13, "x", 16), 1, { face: sb.nx });
      line(sp, ring(14.49, 0.42, sz + 0.2, 0.05, "x", 8), 0, { face: sb.nx });
      line(sp, ring(14.49, 0.82, sz + 0.2, 0.06, "x", 10), 1, { face: sb.nx });
    });
    o = O("waves", 3, 2.5); o.dyn = true; o.c = [13.6, 0.6, 7.5];
    for (k = 0; k < 6; k++) line(o, ring(0, 0, 0, 1, "x", 14), 0);

    // -- 06 computer (right wall, deeper in)
    o = O("desk");
    box(o, 14.05, 0.7, 11.1, 14.95, 0.74, 13.3, 1);
    box(o, 14.1, 0, 11.14, 14.9, 0.7, 11.18, 1); box(o, 14.1, 0, 13.22, 14.9, 0.7, 13.26, 1);
    box(o, 14.84, 0.3, 11.18, 14.88, 0.66, 13.22, 1);
    o.c = [14.5, 0.4, 12.2];

    o = O("computer", 3, 1.4);
    var pc = box(o, 14.38, 0.78, 11.98, 14.78, 1.2, 12.42, 1);
    box(o, 14.46, 0.74, 12.06, 14.7, 0.78, 12.34, 1);
    box(o, 14.14, 0.74, 11.96, 14.3, 0.765, 12.44, 1);           // keyboard
    box(o, 14.16, 0.74, 12.54, 14.26, 0.765, 12.6, 1);           // mouse
    line(o, [[14.37, 0.86, 12.03], [14.37, 1.15, 12.03], [14.37, 1.15, 12.37], [14.37, 0.86, 12.37]], 1, { face: pc.nx, close: true });
    line(o, [[14.37, 0.815, 12.3], [14.37, 0.815, 12.37]], 1, { face: pc.nx });
    for (k = 0; k < 9; k++) line(o, [[14.368, 0.89 + k * 0.028, 12.05], [14.368, 0.89 + k * 0.028, 12.35]], 0, { face: pc.nx, on: "awake" });
    line(o, ring(14.366, 1.005, 12.2, 0.07, "x", 16), 2, { face: pc.nx, on: "awake" });
    line(o, [[14.366, 1.075, 12.2], [14.366, 1.1, 12.225]], 2, { face: pc.nx, on: "awake" });
    o.c = [14.4, 0.95, 12.2];

    o = O("chair", 3, 0.5); o.tf = yawTf(13.1, 0, 13.0, -0.75);
    box(o, -0.24, 0.44, -0.24, 0.24, 0.5, 0.24, 1);
    box(o, -0.24, 0.5, -0.26, -0.19, 0.98, 0.26, 1);
    cyl(o, 0, 0.04, 0, 0.025, 0.4, "y", 5);
    cyl(o, 0, 0, 0, 0.26, 0.04, "y", 10);

    // -- the cut: where the drawing has sliced the building (seen from outside only)
    o = O("cut", 4); o.c = [0, 3, DEP];
    var T = 0.34, zc = DEP + 0.01, rd = { fill: RED, ds: true };
    function band(a, b, c, d) { face(o, [vx(o, a[0], a[1], zc), vx(o, b[0], b[1], zc), vx(o, c[0], c[1], zc), vx(o, d[0], d[1], zc)], 0, rd); }
    band([-HW - T, -0.3], [-HW, -0.3], [-HW, EAVE], [-HW - T, EAVE + 0.17]);
    band([HW, -0.3], [HW + T, -0.3], [HW + T, EAVE + 0.17], [HW, EAVE]);
    band([-HW - T, EAVE + 0.17], [-HW, EAVE], [0, RIDGE], [0, RIDGE + 0.26]);
    band([HW, EAVE], [HW + T, EAVE + 0.17], [0, RIDGE + 0.26], [0, RIDGE]);
    band([-HW, -0.3], [HW, -0.3], [HW, 0], [-HW, 0]);
    line(o, [[-44, 0, zc], [-HW - T, 0, zc]], 3); line(o, [[HW + T, 0, zc], [44, 0, zc]], 3);
    for (x = -43.5; x < 44; x += 0.9) { var under = Math.abs(x) < HW + T; line(o, [[x, under ? -0.3 : 0, zc], [x - 0.45, under ? -0.85 : -0.55, zc]], 0); }
    "ABCDEFG".split("").forEach(function (ch, gi) {
      var gx = -HW + gi * 5;
      line(o, [[gx, -1.0, zc], [gx, -1.9, zc]], 0, { dash: [8, 3, 2, 3] });
      line(o, ring(gx, -2.5, zc, 0.6, "z", 20), 1);
      text(o, [gx, -2.5, zc], 0.62, ch);
    });
    line(o, [[-HW, -3.7, zc], [HW, -3.7, zc]], 0);
    for (x = -HW; x <= HW; x += 5) line(o, [[x - 0.22, -3.92, zc], [x + 0.22, -3.48, zc]], 1);
    text(o, [0, -4.25, zc], 0.56, "30 000");
    [[RIDGE, "+9 200"], [EAVE, "+6 600"], [0, "±0 000"]].forEach(function (lv) {
      line(o, [[HW + 1.2, lv[0], zc], [HW + 3.4, lv[0], zc]], 0);
      line(o, [[HW + 1.9, lv[0], zc], [HW + 2.2, lv[0] + 0.42, zc], [HW + 1.6, lv[0] + 0.42, zc]], 1, { close: true });
      text(o, [HW + 2.5, lv[0] + 0.62, zc], 0.5, lv[1], { align: "left" });
    });

    objs.forEach(finalize);
    objs.forEach(function (ob) { if (ob.update) ob.base = new Float32Array(ob.P); });
  }

  // A fitted cloth cover over a vehicle. The body beneath is never modelled: only
  // the cloth, lofted over a roof-height profile and a width profile, with a
  // hem that hangs in folds and the bottoms of four tyres showing under it.
  function cover(id, sp) {
    var o = O(id), NT = 26, NA = 17, tf = yawTf(sp.at[0], 0, sp.at[1], sp.yaw), i, j;
    o.soft = true; o.c = [sp.at[0], 0.7, sp.at[1]]; o.sp = sp;
    function prof(arr, t) {
      for (var q = 1; q < arr.length; q++) if (t <= arr[q][0]) { var a = arr[q - 1], b = arr[q]; return lerp(a[1], b[1], (t - a[0]) / (b[0] - a[0] || 1)); }
      return arr[arr.length - 1][1];
    }
    // the cloth spans between high points, so soften the profile a little
    function soft(arr, t) { return (prof(arr, clamp(t - 0.025, 0, 1)) + 2 * prof(arr, t) + prof(arr, clamp(t + 0.025, 0, 1))) / 4; }
    o.grid = [];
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
      o.grid.push(row);
    }
    for (i = 0; i < NT - 1; i++) for (j = 0; j < NA - 1; j++) {
      var side = j < NA / 2 ? j : NA - 2 - j, crease = (i % 4 === 1 && side < 4) || (i % 4 === 3 && side < 2); // folds hanging in the skirt
      face(o, [o.grid[i][j], o.grid[i + 1][j], o.grid[i + 1][j + 1], o.grid[i][j + 1]], [2, 2, 2, crease ? 1 : 2]);
    }
    face(o, o.grid[0].slice(), 2); face(o, o.grid[NT - 1].slice().reverse(), 2);
    // tyres, just their lower edge visible below the hem
    var wb = sp.wheels, tyres = O(id + "-tyres", 3, -1.4);
    tyres.tf = tf; tyres.c = o.c;
    [[-1, wb[0]], [1, wb[0]], [-1, wb[1]], [1, wb[1]]].forEach(function (wh) {
      cyl(tyres, wh[0] * sp.track - 0.11, wb[2], (wh[1] - 0.5) * sp.len, wb[2], 0.22, "x", 12);
    });
    o.update = function (time) { // a slow ripple runs along the cloth from where it was touched
      var P = o.P, B = o.base, age = time - o.touched, n = NT * NA;
      if (age > 2.6) { P.set(B); o.touched = null; normals(o); return false; }
      for (var q = 0; q < n; q++) {
        var st = Math.floor(q / NA), ph = st / (NT - 1) * 9 - age * 5.2, env = Math.exp(-age * 1.5) * Math.exp(-Math.pow((st / (NT - 1) * 9 - age * 4.2) / 3.2, 2));
        var d = 0.05 * Math.sin(ph) * env, k3 = q * 3;
        P[k3] = B[k3] + (B[k3] - sp.at[0]) * d * 0.5; P[k3 + 1] = B[k3 + 1] + d * (B[k3 + 1] - sp.hem) * 0.55; P[k3 + 2] = B[k3 + 2];
      }
      normals(o);
      return true;
    };
  }

  // The parts of the drawing that move.
  function pose(time) {
    var o, k, P;
    // door leaves: the inner pair leads, the outer pair follows once caught
    var inner = lerp(0, 10, S.door), outer = Math.max(5, inner);
    objs.forEach(function (ob) {
      if (ob.leaf == null) return;
      var sg = ob.leaf % 2 ? 1 : -1, x0 = ob.leaf < 2 ? inner : outer;
      ob.t[0] = sg > 0 ? x0 : -x0 - 5;
    });
    // sunlight patch
    o = byId.sun; P = o.P;
    var g = Math.min(inner, 10), reach = 9.5, skew = 0.32, n = o.L.length;
    for (k = 0; k < n; k++) {
      var l = o.L[k], a = l.i[0] * 3, b = l.i[1] * 3, x0 = -g + (k + 0.5) / n * 2 * g;
      P[a] = x0 + skew * 0.4; P[a + 1] = 0; P[a + 2] = 0.4; P[b] = x0 + skew * reach; P[b + 1] = 0; P[b + 2] = reach;
    }
    // hammer: lifts off the bench and turns to hand
    o = byId.hammer; P = o.P;
    var e = ease(S.hammer), rise = 0.5 * e, tilt = -1.15 * e, turn = 0.5 * e, L = o.local;
    var ct = Math.cos(tilt), st = Math.sin(tilt), cy = Math.cos(turn), sy = Math.sin(turn);
    for (k = 0; k < L.length; k += 3) {
      var hx = L[k], hy = L[k + 1], hz = L[k + 2];
      var y1 = hy * ct - hz * st, z1 = hy * st + hz * ct;           // tilt about x: the head comes up
      P[k] = -14.3 + (hx * cy + z1 * sy) * 1.7 + 0.3 * e; P[k + 1] = 0.97 + y1 * 1.7 + rise; P[k + 2] = 12.75 - (hx * sy - z1 * cy) * 1.7;
    }
    normals(o);
    // platter tick and sound rings
    o = byId.hifi; P = o.P;
    var ang = S.sound && !still ? time * 3.5 : 0.6, ti = o.tick.i[1] * 3;
    P[ti] = 14.65 + 0.17 * Math.cos(ang); P[ti + 2] = 6.83 + 0.17 * Math.sin(ang);
    o = byId.waves; o.hidden = !S.sound; P = o.P;
    if (S.sound) for (k = 0; k < o.L.length; k++) {
      var sp = k < 3 ? 5.7 : 9.2, ph = ((still ? 0.4 : time * 0.28) + (k % 3) / 3) % 1, r = 0.16 + ph * 0.5, l2 = o.L[k];
      for (var q = 0; q < l2.i.length; q++) { var th = q / (l2.i.length - 1) * Math.PI * 2, i3 = l2.i[q] * 3; P[i3] = 14.45 - ph * 1.5; P[i3 + 1] = 0.42 + r * Math.sin(th); P[i3 + 2] = sp + r * Math.cos(th); }
      l2.a = 1 - ph;
    }
    // plane and windsock
    var tt = still ? 21 : time;
    o = byId.plane; var lap = (((tt * 0.021 + planeShift) % 1) + 1) % 1; o.t[0] = -900 + lap * 1800; o.t[1] = 46 + 10 * Math.sin(lap * 6.28); o.t[2] = -420;
    o = byId.sock; P = o.P; var sw = still ? 0 : Math.sin(tt * 1.3) * 0.18 + Math.sin(tt * 3.1) * 0.06;
    P[4] = 5.7 + sw; P[7] = 5.2 + sw; P[5] = -30 + sw; P[8] = -30 + sw;
    // covers
    var moving = false;
    [byId.scout, byId.nine].forEach(function (c) { if (c.touched != null) moving = c.update(time) || moving; });
    return moving;
  }

  // ---------------------------------------------------------------- camera and drawing
  var W = 0, H = 0, DPR = 1, cam = { x: 0, y: 3.3, z: 54, yaw: 0, pitch: 0, f: 800, cy: 0.5 };
  var cx0 = 0, cy0 = 0, Rx, Rz, Ux, Uy, Uz, Fx, Fy, Fz, NEAR = 0.25;
  var byId = {};

  function setBasis() {
    var cyw = Math.cos(cam.yaw), syw = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    Rx = cyw; Rz = -syw;
    Fx = -syw * cp; Fy = sp; Fz = -cyw * cp;
    Ux = syw * sp; Uy = cp; Uz = cyw * sp;
    cx0 = W / 2; cy0 = H * cam.cy;
  }
  function toScreen(x, y, z) { // -> [sx, sy, depth]; depth <= 0 is behind
    var dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    var a = dx * Rx + dz * Rz, b = dx * Ux + dy * Uy + dz * Uz, c = dx * Fx + dy * Fy + dz * Fz;
    if (c < 0.05) return [a < 0 ? -1e4 : 1e4, 0, c];
    return [cx0 + cam.f * a / c, cy0 - cam.f * b / c, c];
  }
  var W_LINE = [0.6, 0.8, 1.35, 2.3], A_LINE = [0.55, 0.9, 1, 1];
  var segA = [], segB = [], poly = [];

  function clipPoly(C, idx) { // near-plane clip in camera space -> poly as screen xy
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
  function seg(out, C, a, b) { // one edge, clipped to the near plane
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
    ctx.lineWidth = W_LINE[style] * lineScale; ctx.globalAlpha = A_LINE[style] * alpha; ctx.strokeStyle = RED; ctx.stroke();
    a.length = 0;
  }
  var lineScale = 1;
  function drawLine(o, l, alpha) {
    if (l.on && !S[l.on]) return;
    if (l.n) { var n = l.n; if ((cam.x - n[3]) * n[0] + (cam.y - n[4]) * n[1] + (cam.z - n[5]) * n[2] <= 0.02) return; }
    var C = o.C, i = l.i, m = i.length, k;
    segA.length = 0;
    for (k = 0; k < m - 1; k++) seg(segA, C, i[k], i[k + 1]);
    if (l.close) seg(segA, C, i[m - 1], i[0]);
    if (l.dash) ctx.setLineDash(l.dash.map(function (d) { return d * lineScale; }));
    strokeSegs(segA, l.s, alpha * (l.a == null ? 1 : l.a));
    if (l.dash) ctx.setLineDash([]);
  }
  var order = [];
  function drawObject(o) {
    var P = o.P, C = o.C, n = P.length, k, tx = o.t[0] - cam.x, ty = o.t[1] - cam.y, tz = o.t[2] - cam.z;
    for (k = 0; k < n; k += 3) {
      var dx = P[k] + tx, dy = P[k + 1] + ty, dz = P[k + 2] + tz;
      C[k] = dx * Rx + dz * Rz; C[k + 1] = dx * Ux + dy * Uy + dz * Uz; C[k + 2] = dx * Fx + dy * Fy + dz * Fz;
    }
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
      if (f.fill && clipPoly(C, f.i)) {
        if (o.soft) { // cloth: grow each facet by under a pixel so no hairline shows between neighbours
          var gx = 0, gy = 0, np = poly.length / 2;
          for (k = 0; k < poly.length; k += 2) { gx += poly[k]; gy += poly[k + 1]; }
          gx /= np; gy /= np;
          for (k = 0; k < poly.length; k += 2) { var ex = poly[k] - gx, ey = poly[k + 1] - gy, el = Math.sqrt(ex * ex + ey * ey) || 1; poly[k] += ex / el * 0.8; poly[k + 1] += ey / el * 0.8; }
        }
        ctx.beginPath(); ctx.moveTo(poly[0], poly[1]);
        for (k = 2; k < poly.length; k += 2) ctx.lineTo(poly[k], poly[k + 1]);
        ctx.closePath(); ctx.globalAlpha = f.fill === PAPER ? 1 : alpha; ctx.fillStyle = f.fill; ctx.fill();
      }
      var idx = f.i, m2 = idx.length;
      for (k = 0; k < m2; k++) {
        var mode = f.e[k]; if (!mode) continue;
        var nb = f.nb[k], outline = nb < 0 || !o.vis[nb];
        if (outline) seg(segB, C, idx[k], idx[(k + 1) % m2]);
        else if (mode === 1 && o.vis[nb] === 2) seg(segA, C, idx[k], idx[(k + 1) % m2]); // inked with whichever face is painted second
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
      if (px < 6.5 * DPR) continue;
      ctx.globalAlpha = alpha; ctx.fillStyle = RED; ctx.font = px.toFixed(1) + "px " + FONT; ctx.textAlign = t.align; ctx.textBaseline = "middle";
      ctx.fillText(t.s, cx0 + cam.f * C[c3] / z, cy0 - cam.f * C[c3 + 1] / z);
    }
  }
  var sorted = [], frames = 0, stats = [];
  function render() {
    var t0 = performance.now(), k, o;
    setBasis();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.fillStyle = PAPER; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    byId.cut.alpha = clamp((cam.z - DEP - 0.3) / 5, 0, 1);
    byId.cut.hidden = byId.cut.alpha <= 0;
    sorted.length = 0;
    for (k = 0; k < objs.length; k++) {
      o = objs[k]; if (o.hidden) continue;
      var dx = o.c[0] + o.t[0] - cam.x, dy = o.c[1] + o.t[1] - cam.y, dz = o.c[2] + o.t[2] - cam.z;
      o.dist = Math.sqrt(dx * dx + dy * dy + dz * dz) - o.bias;
      sorted.push(o);
    }
    sorted.sort(function (a, b) { return a.layer - b.layer || b.dist - a.dist; });
    var clipped = false;
    for (k = 0; k < sorted.length; k++) {
      o = sorted[k];
      if (o.layer === 0 && !clipped) { // the world outside exists only inside the door opening
        var q = [toScreen(-DW, 0, 0), toScreen(DW, 0, 0), toScreen(DW, DH, 0), toScreen(-DW, DH, 0)];
        ctx.save(); ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[1][0], q[1][1]); ctx.lineTo(q[2][0], q[2][1]); ctx.lineTo(q[3][0], q[3][1]); ctx.closePath(); ctx.clip();
        clipped = true;
      }
      if (o.layer > 0 && clipped) { ctx.restore(); clipped = false; }
      drawObject(o);
    }
    if (clipped) ctx.restore();
    layoutTags();
    ctx.globalAlpha = 1;
    if (!frames && performance.mark) performance.mark("hangar-drawn");
    frames++;
    stats.push(performance.now() - t0); if (stats.length > 600) stats.shift();
  }

  // ---------------------------------------------------------------- interaction
  var THINGS = {
    bench:    { at: [-14.4, 1.15, 12.5], dir: [1, 0, 0.12], w: 4.4, h: 2.9, anchor: [-14.5, 1.9, 12.5], box: [-15, 0, 10.6, -13.9, 2.5, 14.4],
                title: "01 Workbench", line: "Freeman General Contracting", act: "Pick up the hammer", href: LINKS.bench },
    scout:    { at: [-6, 0.95, 8.6], dir: [1, 0, 0.42], w: 5.8, h: 3.0, anchor: [-6, 1.8, 8.6], box: [-7.3, 0, 6.3, -4.7, 1.85, 10.9],
                title: "02 Scout", line: "Under cover.", act: "Touch the cover", after: "Still under cover." },
    nine:     { at: [5.6, 0.75, 9.4], dir: [-1, 0, 0.42], w: 5.8, h: 2.7, anchor: [5.6, 1.3, 9.4], box: [4.3, 0, 7.1, 6.9, 1.35, 11.7],
                title: "03 911", line: "An unrealized ambition.", act: "Touch the cover", after: "An unrealized ambition. Still under cover." },
    doors:    { at: [0, 2.7, 0], dir: [0, 0, 1], w: 21.5, h: 7.4, anchor: [0, DH, 0], rowAnchor: [9.3, 5.2, 0], box: [-DW, 0, -0.4, DW, DH, 0.1],
                title: "04 Hangar doors", line: "Emberwing", act: "Open the doors", href: LINKS.doors },
    sound:    { at: [14.5, 0.75, 7.45], dir: [-1, 0, 0.1], w: 5.2, h: 2.6, anchor: [14.6, 1.1, 7.45], box: [14.3, 0, 5.4, 15, 1.1, 9.5],
                title: "05 Sound", line: "Off.", act: "Turn the sound on" },
    computer: { at: [14.4, 0.9, 12.2], dir: [-1, 0, -0.22], w: 3.0, h: 2.0, anchor: [14.5, 1.25, 12.2], box: [13.9, 0, 11.1, 15, 1.25, 13.3],
                title: "06 Computer", line: "Tangerine", act: "Wake the computer", href: LINKS.computer }
  };
  var ORDER = ["bench", "scout", "nine", "doors", "sound", "computer"];
  var KEEP_OUT = [[-6, 8.6, 2.9], [5.6, 9.4, 2.9]];
  var view = "section", tween = null, dirty = true, lastTime = 0, clock = 0, busy = null;
  var tags = {}, noteH = document.getElementById("note-h"), noteP = document.getElementById("note-p");
  var actLink = document.getElementById("act-link"), actBtn = document.getElementById("act-btn"), way = document.getElementById("way");

  function fInside() { return Math.max(W / 2 / Math.tan(38 * RAD), H / 2 / Math.tan(41 * RAD)); }
  function sectionPose() {
    // the whole building on the sheet, with room for the keynotes above and the note below;
    // a short screen (a phone on its side) gives up the grid bubbles under the ground line
    var D = 34, short = H < 520, top = short ? 104 : 132, bot = short ? 92 : 128, avail = Math.max(140, H - top - bot);
    var f = Math.min(W * 0.95 / ((W < 600 ? 33 : 38) / D), avail / ((short ? 11.6 : 14.6) / D));
    return { x: 0, y: short ? 4.3 : 2.9, z: DEP + D, yaw: 0, pitch: 0, f: f, cy: (top + avail / 2) / H };
  }
  function insidePose() { return { x: 0, y: 1.6, z: 18.7, yaw: 0, pitch: -0.02, f: fInside(), cy: H > W ? 0.56 : 0.5 }; }
  function inRoom(p) {
    p.x = clamp(p.x, -13.4, 13.4); p.z = clamp(p.z, 1.2, 19.3);
    KEEP_OUT.forEach(function (c) {
      var dx = p.x - c[0], dz = p.z - c[1], d = Math.sqrt(dx * dx + dz * dz);
      if (d < c[2]) { d = d || 1; p.x = c[0] + dx / d * c[2]; p.z = c[1] + dz / d * c[2]; }
    });
    return p;
  }
  function stationPose(id) {
    var s = THINGS[id], f = fInside(), d = clamp(Math.max(s.w * f / (0.84 * W), s.h * f / (0.52 * H)), 1.7, 30);
    var n = Math.sqrt(s.dir[0] * s.dir[0] + s.dir[2] * s.dir[2]);
    var p = { x: clamp(s.at[0] + s.dir[0] / n * d, -13.4, 13.4), y: 1.58, z: clamp(s.at[2] + s.dir[2] / n * d, 1.2, 19.3) };
    var dx = s.at[0] - p.x, dz = s.at[2] - p.z;
    p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(s.at[1] - p.y, Math.sqrt(dx * dx + dz * dz)); p.f = f; p.cy = H > W ? 0.5 : 0.47;
    return p;
  }
  function glide(to, seconds, done) {
    var from = { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw, pitch: cam.pitch, f: cam.f, cy: cam.cy };
    var dy = to.yaw - from.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    to = { x: to.x, y: to.y, z: to.z, yaw: from.yaw + dy, pitch: to.pitch, f: to.f, cy: to.cy };
    // bend the path around a covered car rather than through it
    var mid = null, sx = to.x - from.x, sz = to.z - from.z, len2 = sx * sx + sz * sz;
    if (len2 > 1 && from.z < DEP) KEEP_OUT.forEach(function (c) {
      var t = clamp(((c[0] - from.x) * sx + (c[1] - from.z) * sz) / len2, 0, 1), px = from.x + sx * t, pz = from.z + sz * t;
      var ox = px - c[0], oz = pz - c[1], d = Math.sqrt(ox * ox + oz * oz);
      if (d < c[2] + 0.3 && t > 0.05 && t < 0.95) { if (d < 0.01) { ox = 0; oz = 1; d = 1; } mid = { x: c[0] + ox / d * (c[2] * 2 + 1.2), z: c[1] + oz / d * (c[2] * 2 + 1.2) }; }
    });
    if (still || seconds <= 0) { for (var k in to) cam[k] = to[k]; tween = null; dirty = true; if (done) done(); kick(); return; }
    tween = { from: from, to: to, mid: mid, t: 0, d: seconds, done: done };
    kick();
  }
  function stepTween(dt) {
    var tw = tween; tw.t = Math.min(1, tw.t + dt / tw.d);
    var e = ease(tw.t), a = tw.from, b = tw.to;
    if (tw.mid) { var u = 1 - e; cam.x = u * u * a.x + 2 * u * e * tw.mid.x + e * e * b.x; cam.z = u * u * a.z + 2 * u * e * tw.mid.z + e * e * b.z; }
    else { cam.x = lerp(a.x, b.x, e); cam.z = lerp(a.z, b.z, e); }
    cam.y = lerp(a.y, b.y, e); cam.yaw = lerp(a.yaw, b.yaw, e); cam.pitch = lerp(a.pitch, b.pitch, e);
    cam.f = Math.exp(lerp(Math.log(a.f), Math.log(b.f), e)); cam.cy = lerp(a.cy, b.cy, e);
    if (tw.t >= 1) { tween = null; if (tw.done) tw.done(); }
  }

  function setNote() {
    var s = THINGS[view];
    actLink.hidden = true; actBtn.hidden = true;
    if (s) {
      noteH.textContent = s.title;
      var open = S.door > 0.9;
      noteP.textContent = view === "sound" ? (S.sound ? "On. Room tone." : "Off.") : view === "doors" && !s.href ? (open ? "Emberwing. Open." : s.line) : (s.touchedOnce && s.after ? s.after : s.line);
      if (s.href) { actLink.hidden = false; actLink.href = s.href; actLink.textContent = s.act; }
      else {
        actBtn.hidden = false;
        actBtn.textContent = view === "sound" ? (S.sound ? "Turn the sound off" : "Turn the sound on") : view === "doors" && open ? "Close the doors" : s.act;
        if (view === "sound") actBtn.setAttribute("aria-pressed", S.sound ? "true" : "false"); else actBtn.removeAttribute("aria-pressed");
      }
      way.textContent = "Step back";
    } else if (view === "section") { noteH.textContent = "Section A-A"; noteP.textContent = ""; way.textContent = "Step inside"; }
    else { noteH.textContent = "Inside"; noteP.textContent = ""; way.textContent = "Step back"; }
    ORDER.forEach(function (id) { if (view === id) tags[id].setAttribute("aria-current", "true"); else tags[id].removeAttribute("aria-current"); });
    document.documentElement.setAttribute("data-view", view);
  }
  function visit(id, byKeyboard) {
    if (busy) return;
    var from = view, p = stationPose(id), far = Math.sqrt(Math.pow(p.x - cam.x, 2) + Math.pow(p.z - cam.z, 2));
    view = id; setNote();
    glide(p, from === "section" ? 1.9 : clamp(0.7 + far * 0.06, 0.8, 1.7), function () {
      if (byKeyboard) (THINGS[id].href ? actLink : actBtn).focus({ preventScroll: true });
    });
  }
  function stepInside() { if (busy) return; view = "inside"; setNote(); glide(insidePose(), 1.9); }
  function stepBack(byKeyboard) {
    if (busy) return;
    var was = view; view = "section"; setNote();
    glide(sectionPose(), 1.7, function () { if (byKeyboard && tags[was]) tags[was].focus({ preventScroll: true }); });
  }
  // Animate one of S's values, then carry on.
  function run(key, to, seconds, done) {
    if (still) { S[key] = to; dirty = true; kick(); if (done) done(); return; }
    busy = { key: key, from: S[key], to: to, t: 0, d: seconds, done: done }; kick();
  }
  function leave(href) {
    window.location.assign(href);
    // if the visitor is still here in a few seconds (offline, or they stopped it), put things back
    setTimeout(function () { if (!document.hidden) { resetLife(); setNote(); kick(); } }, 5000);
  }
  function act() {
    var s = THINGS[view]; if (!s || busy) return;
    if (view === "bench") run("hammer", 1, 0.9, function () { leave(s.href); });
    else if (view === "doors") {
      if (s.href) run("door", 1, 1.5, function () { leave(s.href); });
      else { // no address yet: the doors simply open on the runway, and the aircraft passes
        var opening = S.door < 0.9;
        if (opening) planeShift = 0.36 - (clock * 0.021) % 1;
        run("door", opening ? 1 : 0.32, 1.5, setNote);
      }
    }
    else if (view === "computer") { S.awake = 1; dirty = true; kick(); if (still) leave(s.href); else setTimeout(function () { leave(s.href); }, 650); }
    else if (view === "sound") { setSound(!S.sound); setNote(); }
    else { byId[view].touched = clock; s.touchedOnce = true; if (still) byId[view].touched = null; setNote(); dirty = true; kick(); }
  }
  function resetLife() { S.hammer = 0; S.door = 0.32; S.awake = 0; busy = null; dirty = true; }

  // -- keynote tags: a row above the building in the section view, beside each thing once inside
  var tagPos = {};
  function layoutTags() {
    var m = clamp((cam.z - DEP - 1) / 12, 0, 1); m = m * m * (3 - 2 * m);
    var bw = toScreen(HW, 0, DEP)[0] - toScreen(-HW, 0, DEP)[0];
    var step = Math.min(132, (W - 20) / 6, Math.max(64, bw / 5.2)), top = toScreen(0, RIDGE + 1.5, DEP), rowY = Math.max(96, top[1] - 26);
    var yMin = 88, yMax = Math.max(yMin + 60, H - 190), list = [], sides = { l: [], r: [] };
    ORDER.forEach(function (id, i) {
      var s = THINGS[id], an = m > 0.5 && s.rowAnchor ? s.rowAnchor : s.anchor, a = toScreen(an[0], an[1], an[2]);
      var on = a[2] > 0.3 && a[0] > 44 && a[0] < W - 44 && a[1] > 70 && a[1] < H - 120;
      var p = { id: id, fx: clamp(a[0], 40, W - 40), fy: clamp(a[1] - 50, yMin, yMax), rx: W / 2 + (i - 2.5) * step, ax: a[0], ay: a[1], on: on || m > 0.5, edge: !on && m < 0.5 };
      if (!on) { p.fy = a[2] > 0.3 ? clamp(a[1], yMin, yMax) : (yMin + yMax) / 2; sides[a[0] < W / 2 ? "l" : "r"].push(p); }
      list.push(p);
    });
    // things out of view wait at the edge of the sheet nearest to them, evenly spaced
    ["l", "r"].forEach(function (k) {
      var col = sides[k].sort(function (p, q) { return p.fy - q.fy; }), n = col.length, gap = n > 1 ? Math.min(52, (yMax - yMin) / (n - 1)) : 0;
      col.forEach(function (p, i) { p.fx = k === "l" ? 40 : W - 40; p.fy = (yMin + yMax) / 2 + (i - (n - 1) / 2) * gap; });
    });
    list.forEach(function (p) {
      var x = lerp(p.fx, p.rx, m), y = lerp(p.fy, rowY, m);
      var el = tags[p.id], key = Math.round(x) + "," + Math.round(y) + (p.edge ? "e" : "");
      if (tagPos[p.id] !== key) { tagPos[p.id] = key; el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)"; el.classList.toggle("edge", p.edge); }
      if (p.on && !p.edge) { // the leader, from the tag to the thing it names
        ctx.beginPath(); ctx.moveTo(x, y + 15); ctx.lineTo(p.ax, p.ay);
        ctx.globalAlpha = 0.8; ctx.lineWidth = 0.7 * lineScale; ctx.strokeStyle = RED; ctx.stroke();
        ctx.beginPath(); ctx.arc(p.ax, p.ay, 2.2 * lineScale, 0, 6.3); ctx.fillStyle = RED; ctx.fill();
      }
    });
  }

  // -- pointer: drag to look, tap a thing to go to it, tap the floor to walk there
  var pointers = {}, pinch = 0, down = null;
  function ray(sx, sy) { // the line of sight through a point on the sheet
    var a = (sx - cx0) / cam.f, b = -(sy - cy0) / cam.f;
    return [Rx * a + Ux * b + Fx, Uy * b + Fy, Rz * a + Uz * b + Fz];
  }
  // Which thing, if any, the line of sight meets first: [id, distance along the ray].
  function hit(sx, sy) {
    var d = ray(sx, sy), o = [cam.x, cam.y, cam.z], best = null, bt = 1e9;
    ORDER.forEach(function (id) {
      var b = THINGS[id].box, c = THINGS[id].at, far = Math.sqrt(Math.pow(c[0] - o[0], 2) + Math.pow(c[2] - o[2], 2));
      var pad = Math.max(0.08, far * 12 / cam.f), t0 = 0, t1 = 1e9, k; // about 12px of forgiveness at any distance
      for (k = 0; k < 3; k++) {
        var lo = b[k] - pad, hi = b[k + 3] + pad;
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < lo || o[k] > hi) return; continue; }
        var ta = (lo - o[k]) / d[k], tb = (hi - o[k]) / d[k];
        if (ta > tb) { var sw = ta; ta = tb; tb = sw; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) return;
      }
      if (t0 < bt) { bt = t0; best = id; }
    });
    return best ? [best, bt] : null;
  }
  function floorAt(sx, sy) {
    var d = ray(sx, sy);
    if (d[1] > -0.02) return null;
    var t = -cam.y / d[1], p = { x: cam.x + d[0] * t, z: cam.z + d[2] * t, t: t };
    if (Math.abs(p.x) > HW + 1 || p.z < -2 || p.z > DEP + 0.5) return null;
    return p;
  }
  function tap(sx, sy) {
    if (busy) return;
    setBasis();
    var h = hit(sx, sy), p = floorAt(sx, sy), id = h && h[0];
    if (id && p && p.t < h[1] - 0.5 && id !== view) id = null; // the floor in front of a thing is floor
    if (id) { if (id === view) { if (THINGS[id].href) actLink.click(); else act(); } else visit(id); return; }
    if (!p) return;
    var q = inRoom({ x: p.x, z: p.z }), dx = q.x - cam.x, dz = q.z - cam.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.4) return;
    var from = view; view = "inside"; setNote();
    glide({ x: q.x, y: 1.6, z: q.z, yaw: Math.atan2(-dx, -dz), pitch: -0.03, f: fInside(), cy: 0.5 }, from === "section" ? 1.9 : clamp(0.6 + d * 0.09, 0.7, 1.8));
  }
  function look(dx, dy) {
    if (tween) return;
    if (view === "section") { cam.x = clamp(cam.x - dx * 0.03, -9, 9); cam.y = clamp(cam.y + dy * 0.02, 1.6, 6.5); }
    else { cam.yaw += dx / cam.f; cam.pitch = clamp(cam.pitch + dy / cam.f, -0.5, 0.45); }
    dirty = true; kick();
  }
  function walk(metres) {
    if (tween || busy) return;
    if (view === "section") { if (metres > 0) stepInside(); return; }
    var p = inRoom({ x: cam.x + -Math.sin(cam.yaw) * metres, z: cam.z - Math.cos(cam.yaw) * metres });
    cam.x = p.x; cam.z = p.z;
    if (THINGS[view]) { view = "inside"; setNote(); }
    dirty = true; kick();
  }
  canvas.addEventListener("pointerdown", function (e) {
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    var ids = Object.keys(pointers);
    if (ids.length === 1) down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 };
    else { down = null; pinch = 0; }
  });
  canvas.addEventListener("pointermove", function (e) {
    var p = pointers[e.pointerId]; if (!p) return;
    var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    var ids = Object.keys(pointers);
    if (ids.length === 2) { // two fingers: move in and out
      var a = pointers[ids[0]], b = pointers[ids[1]], d = Math.sqrt(Math.pow(a.x - b.x, 2) + Math.pow(a.y - b.y, 2));
      if (pinch) walk((d - pinch) * 0.03);
      pinch = d; return;
    }
    if (!down) return;
    down.moved += Math.abs(dx) + Math.abs(dy);
    if (down.moved > 8) look(dx, dy);
  });
  function lift(e) {
    var had = pointers[e.pointerId]; delete pointers[e.pointerId]; pinch = 0;
    if (had && down && e.type === "pointerup" && down.moved <= 8 && performance.now() - down.t < 600) {
      var r = canvas.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top);
    }
    if (!Object.keys(pointers).length) down = null;
  }
  canvas.addEventListener("pointerup", lift);
  canvas.addEventListener("pointercancel", lift);
  canvas.addEventListener("wheel", function (e) { e.preventDefault(); walk(clamp(-e.deltaY * 0.012, -1.5, 1.5)); }, { passive: false });

  // -- keyboard: arrows or WASD to turn and walk, Escape to step back
  var keys = {};
  var KEYMAP = { ArrowLeft: "l", a: "l", A: "l", ArrowRight: "r", d: "r", D: "r", ArrowUp: "f", w: "f", W: "f", ArrowDown: "b", s: "b", S: "b" };
  document.addEventListener("keydown", function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape" && view !== "section") { stepBack(true); return; }
    var k = KEYMAP[e.key]; if (!k) return;
    e.preventDefault();
    if (still) { // no gliding: one key press is one step
      if (k === "l" || k === "r") { if (view !== "section") { cam.yaw += (k === "l" ? 1 : -1) * 0.26; dirty = true; kick(); } }
      else walk(k === "f" ? 1.5 : -1.5);
      return;
    }
    keys[k] = true; kick();
  });
  document.addEventListener("keyup", function (e) { var k = KEYMAP[e.key]; if (k) keys[k] = false; });
  window.addEventListener("blur", function () { keys = {}; });

  Array.prototype.forEach.call(document.querySelectorAll(".tag"), function (el) {
    tags[el.getAttribute("data-id")] = el;
    el.addEventListener("click", function (e) { visit(el.getAttribute("data-id"), e.detail === 0); });
  });
  way.addEventListener("click", function (e) { if (view === "section") stepInside(); else stepBack(e.detail === 0); });
  actBtn.addEventListener("click", act);
  actLink.addEventListener("click", function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; // a new tab is the visitor's choice: let the link be a link
    e.preventDefault(); act();
  });

  // ---------------------------------------------------------------- sound
  // Off until the visitor turns it on at the sound system. What plays is room
  // tone only: air in a large steel room and wind at the open doors, made from
  // filtered noise. No notes, no interface sounds, no music. The music is Cole's to choose.
  var audio = null;
  function setSound(on) {
    var AC = window.AudioContext || window.webkitAudioContext;
    S.sound = !!on && !!AC;
    if (S.sound && !audio) {
      var ac = new AC(), len = ac.sampleRate * 6, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0), last = 0;
      for (var i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; } // brown noise
      var src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      var air = ac.createBiquadFilter(); air.type = "lowpass"; air.frequency.value = 220;
      var wind = ac.createBiquadFilter(); wind.type = "bandpass"; wind.frequency.value = 480; wind.Q.value = 0.5;
      var windGain = ac.createGain(); windGain.gain.value = 0.35;
      var lfo = ac.createOscillator(); lfo.frequency.value = 0.07; var lfoGain = ac.createGain(); lfoGain.gain.value = 0.22;
      lfo.connect(lfoGain); lfoGain.connect(windGain.gain);
      var master = ac.createGain(); master.gain.value = 0;
      src.connect(air); air.connect(master); src.connect(wind); wind.connect(windGain); windGain.connect(master); master.connect(ac.destination);
      src.start(); lfo.start();
      audio = { ac: ac, master: master };
    }
    if (audio) {
      var now = audio.ac.currentTime;
      if (S.sound && audio.ac.state !== "running") audio.ac.resume();
      audio.master.gain.cancelScheduledValues(now);
      audio.master.gain.setValueAtTime(audio.master.gain.value, now);
      audio.master.gain.linearRampToValueAtTime(S.sound ? 0.5 : 0, now + (S.sound ? 2 : 0.6));
    }
    dirty = true; kick();
  }
  document.addEventListener("visibilitychange", function () {
    if (!audio) return;
    if (document.hidden) audio.ac.suspend(); else if (S.sound) audio.ac.resume();
  });

  // ---------------------------------------------------------------- the loop
  var raf = 0, idle = 0;
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame(now) {
    raf = 0;
    var dt = Math.min(0.05, (now - (lastTime || now)) / 1000); lastTime = now; clock += dt;
    if (tween) { stepTween(dt); dirty = true; }
    if (busy) {
      busy.t = Math.min(1, busy.t + dt / busy.d); S[busy.key] = lerp(busy.from, busy.to, busy.key === "door" ? ease(busy.t) : busy.t); dirty = true;
      if (busy.t >= 1) { var done = busy.done; busy = null; if (done) done(); }
    }
    if (!tween && !still && (keys.l || keys.r || keys.f || keys.b)) {
      if (view !== "section") cam.yaw += ((keys.l ? 1 : 0) - (keys.r ? 1 : 0)) * 1.3 * dt;
      var mv = ((keys.f ? 1 : 0) - (keys.b ? 1 : 0)) * 3.2 * dt; if (mv) walk(mv);
      dirty = true;
    }
    var alive = pose(clock), calm = !dirty && !alive && !tween && !busy && !S.sound;
    idle = calm ? idle + 1 : 0;
    if (dirty || (!still && !(calm && idle % 2))) { render(); dirty = false; }
    if (!document.hidden && (!still || tween || busy || alive)) kick(); else lastTime = 0;
  }
  function resize() {
    var r = canvas.getBoundingClientRect();
    W = Math.max(1, r.width); H = Math.max(1, r.height); DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    lineScale = clamp(Math.min(W, H) / 620, 0.85, 1.25);
    var p = view === "section" ? sectionPose() : THINGS[view] ? stationPose(view) : null;
    tween = null;
    if (p) for (var k in p) cam[k] = p[k]; else cam.f = fInside();
    dirty = true; kick();
  }

  build();
  objs.forEach(function (o) { byId[o.id] = o; });
  setNote();
  resize();
  if (performance.mark) performance.mark("hangar-ready"); // every control is wired from here on
  window.addEventListener("resize", resize);
  if (motionQuery.addEventListener) motionQuery.addEventListener("change", function () { still = motionQuery.matches; dirty = true; kick(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) { dirty = true; kick(); } });
  // Coming back with the browser's back button: put the hammer down, half-close the doors.
  window.addEventListener("pageshow", function (e) { if (e.persisted) { resetLife(); setNote(); kick(); } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { dirty = true; kick(); });

  // For the regression tests and performance measurements only.
  window.__hangar = {
    state: function () { return { view: view, moving: !!tween, busy: !!busy, sound: S.sound, door: S.door, hammer: S.hammer, awake: S.awake, still: still, frames: frames, cam: { x: cam.x, y: cam.y, z: cam.z, yaw: cam.yaw } }; },
    frameTimes: function () { return stats.slice(); },
    where: function (id) { setBasis(); var a = THINGS[id].at, p = toScreen(a[0], a[1], a[2]); return { x: p[0], y: p[1], depth: p[2] }; },
    floor: function (x, z) { setBasis(); var p = toScreen(x, 0, z); return { x: p[0], y: p[1], depth: p[2] }; },
    audio: function () { return audio ? { state: audio.ac.state, gain: audio.master.gain.value } : null; }
  };
})();
