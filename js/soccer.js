/* Clock Studio — Soccer watch face (100% offline).
   A genuine 3D soccer ball dial: the 32 panels of a truncated icosahedron (12 pentagons + 20 hexagons)
   are resolved per pixel on the sphere (ray/plane test against the polyhedron's face planes), so the
   panels foreshorten correctly toward the rim. Lit from the fixed upper-left light used by every
   Clock Studio hand shadow. Jersey-back hour numbers, a Ronaldo "Siuuu" tribute printed on the
   curved panels, and three hands that each cast a fixed-direction 3D drop shadow. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------------- truncated icosahedron ---------------- */
  function norm3(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  function buildBall() {
    const phi = (1 + Math.sqrt(5)) / 2;
    const raw = [];
    const even = ([x, y, z]) => [[x, y, z], [z, x, y], [y, z, x]];
    const signed = (a) => {
      const out = [];
      for (const sx of a[0] === 0 ? [1] : [1, -1]) for (const sy of a[1] === 0 ? [1] : [1, -1]) for (const sz of a[2] === 0 ? [1] : [1, -1]) out.push([a[0] * sx, a[1] * sy, a[2] * sz]);
      return out;
    };
    for (const base of [[0, 1, 3 * phi], [1, 2 + phi, 2 * phi], [phi, 2, 2 * phi + 1]]) for (const s of signed(base)) for (const p of even(s)) raw.push(p);
    const uniq = [...new Map(raw.map((v) => [v.map((x) => Math.round(x * 1e6)).join(","), v])).values()];
    const V = uniq.map(norm3);
    let minD = Infinity;
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) minD = Math.min(minD, Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]));
    const adj = V.map(() => []);
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
      if (Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]) < minD * 1.01) { adj[i].push(j); adj[j].push(i); }
    }
    // Walk every face by always taking the sharpest left turn.
    const faces = [], seen = new Set();
    for (let i = 0; i < V.length; i++) for (const j of adj[i]) {
      const cyc = [i]; let prev = i, cur = j;
      while (cur !== i && cyc.length < 8) {
        cyc.push(cur);
        const n = V[cur], p = V[prev], pn = dot(p, n);
        const ref = norm3([p[0] - n[0] * pn, p[1] - n[1] * pn, p[2] - n[2] * pn]);
        const t2 = cross(n, ref);
        let best = -1, bestAng = Infinity;
        for (const k of adj[cur]) {
          if (k === prev) continue;
          const q = V[k], qn = dot(q, n);
          const d = [q[0] - n[0] * qn, q[1] - n[1] * qn, q[2] - n[2] * qn];
          const a = (Math.atan2(dot(d, t2), dot(d, ref)) + TAU) % TAU;
          if (a < bestAng) { bestAng = a; best = k; }
        }
        prev = cur; cur = best;
      }
      const id = [...cyc].sort((a, b) => a - b).join("-");
      if (!seen.has(id)) { seen.add(id); faces.push(cyc); }
    }
    const F = faces.map((cyc) => {
      const c = [0, 0, 0];
      for (const k of cyc) for (let d = 0; d < 3; d++) c[d] += V[k][d];
      const n = norm3(c);
      const pd = dot(n, V[cyc[0]]);
      // Edge boundary planes (through the origin and each edge): inside the face when dot >= 0.
      const edges = cyc.map((k, idx) => {
        const a = V[k], b = V[cyc[(idx + 1) % cyc.length]];
        let m = norm3(cross(a, b));
        if (dot(m, n) < 0) m = [-m[0], -m[1], -m[2]];
        return m;
      });
      return { n, pd, edges, pent: cyc.length === 5, size: cyc.length };
    });
    return F;
  }

  // Orient the ball: central pentagon faces the viewer, one of its vertices points straight up.
  function orientBall(F) {
    const pent = F.find((f) => f.pent);
    const zA = pent.n;                                  // view +z (toward viewer) in ball space
    // a vertex of this pentagon: any vertex on its plane
    return { zA, pent };
  }

  const FACES3D = buildBall();

  /* ---------------- jersey-back numerals (block athletic digits, 100 x 150 box) ---------------- */
  // Each glyph: outer contour + optional counters (holes). Drawn with even-odd fill.
  const C = 13; // chamfer
  function octagon(x0, y0, x1, y1, c) {
    return [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
  }
  const GLYPH = {
    0: { outer: octagon(4, 3, 96, 147, 20), holes: [octagon(31, 31, 69, 119, 9)] },
    1: { outer: [[14, 30], [40, 4], [80, 4], [80, 147], [42, 147], [42, 50], [14, 62]], holes: [] },
    2: { outer: [[5, 44], [5, 24], [24, 3], [77, 3], [96, 24], [96, 62], [50, 116], [96, 116], [96, 147], [4, 147], [4, 112], [58, 56], [58, 34], [42, 34], [42, 48]], holes: [] },
    3: { outer: [[5, 40], [5, 24], [24, 3], [77, 3], [96, 24], [96, 58], [82, 74], [96, 90], [96, 126], [77, 147], [24, 147], [5, 126], [5, 110], [41, 110], [41, 117], [60, 117], [60, 92], [36, 92], [36, 60], [60, 60], [60, 34], [41, 34], [41, 40]], holes: [] },
    4: { outer: [[60, 3], [96, 3], [96, 96], [100, 96], [100, 126], [96, 126], [96, 147], [60, 147], [60, 126], [2, 126], [2, 92]], holes: [[[60, 48], [34, 96], [60, 96]]] },
    5: { outer: [[6, 3], [95, 3], [95, 34], [42, 34], [42, 56], [76, 56], [96, 76], [96, 126], [76, 147], [24, 147], [5, 126], [5, 108], [41, 108], [41, 117], [60, 117], [60, 90], [42, 86], [6, 86]], holes: [] },
    6: { outer: octagon(4, 3, 96, 147, 20), holes: [[[31, 36], [69, 36], [69, 58], [31, 58]], octagon(31, 82, 69, 120, 8)], extra: [] },
    7: { outer: [[4, 3], [96, 3], [96, 32], [62, 147], [22, 147], [56, 34], [4, 34]], holes: [] },
    8: { outer: octagon(4, 3, 96, 147, 20), holes: [octagon(31, 28, 69, 62, 8), octagon(31, 86, 69, 122, 8)] },
    9: { outer: octagon(4, 3, 96, 147, 20), holes: [octagon(31, 30, 69, 68, 8), [[31, 92], [69, 92], [69, 114], [31, 114]]] },
  };
  // 6 and 9 have an open counter: the "bar" side of the counter is closed by the stroke; fine for a block look.
  function glyphContours(str) {
    // returns list of contours in a coordinate system where each digit is 100 wide, gap 14, total height 150
    const out = [];
    const chars = str.split("");
    const W = chars.length * 100 + (chars.length - 1) * 16;
    let x = -W / 2;
    for (const ch of chars) {
      const g = GLYPH[ch];
      const shift = (pts) => pts.map(([px, py]) => [px + x + (ch === "1" ? -8 : 0), py - 75]);
      out.push(shift(g.outer));
      for (const h of g.holes) out.push(shift(h));
      x += 100 + 16;
    }
    return { contours: out, width: W };
  }
  function traceContours(ctx, contours, sx, sy) {
    ctx.beginPath();
    for (const c of contours) {
      c.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x * sx, y * sy); else ctx.lineTo(x * sx, y * sy); });
      ctx.closePath();
    }
  }

  /* ---------------- Ronaldo "Siuuu" celebration silhouette (front view, original drawing) ---------------- */
  // Normalised figure box: x in [-1, 1] (arms), y in [-1, 1] (head top .. feet). y down.
  function ronaldoPath(ctx, cx, cy, s) {
    const X = (x) => cx + x * s, Y = (y) => cy + y * s;
    // Right half, from the crown clockwise down to the crotch; mirrored for the left half.
    const right = [
      [0, -1.0], [0.10, -0.985], [0.145, -0.92], [0.14, -0.84], [0.10, -0.775], [0.065, -0.745],
      [0.07, -0.69], [0.20, -0.665], [0.31, -0.63],
      [0.50, -0.585], [0.70, -0.53], [0.86, -0.49],
      [0.95, -0.475], [1.0, -0.44], [0.985, -0.385], [0.93, -0.365], [0.86, -0.375],
      [0.68, -0.395], [0.50, -0.42], [0.36, -0.445],
      [0.315, -0.36], [0.30, -0.22], [0.285, -0.08], [0.28, 0.02],
      [0.33, 0.06], [0.355, 0.20], [0.36, 0.33],
      [0.44, 0.42], [0.53, 0.52], [0.60, 0.62],
      [0.66, 0.71], [0.70, 0.80], [0.725, 0.88],
      [0.77, 0.92], [0.80, 0.965], [0.75, 1.0], [0.67, 1.0], [0.625, 0.965],
      [0.60, 0.88], [0.555, 0.79], [0.50, 0.70],
      [0.43, 0.60], [0.34, 0.52], [0.24, 0.46], [0.12, 0.42], [0, 0.405],
    ];
    ctx.beginPath();
    ctx.moveTo(X(0), Y(-1.0));
    for (let i = 1; i < right.length; i++) ctx.lineTo(X(right[i][0]), Y(right[i][1]));
    for (let i = right.length - 2; i >= 0; i--) ctx.lineTo(X(-right[i][0]), Y(right[i][1]));
    ctx.closePath();
  }

  /* ---------------- colour helpers ---------------- */
  function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }

  const THEME = {
    dark: {
      bg: "#070b09",
      sky0: "#14201b", sky1: "#0a100d", sky2: "#030504",
      flood: "rgba(214,236,255,", floodA: 0.30,
      stand: "rgba(150,180,165,0.035)",
      pitch: "rgba(34,92,52,0.55)", pitchLine: "rgba(220,240,225,0.10)",
      ground: 0.62,
      print: [16, 22, 40], printA: 0.80, printEdge: [232, 196, 104],
      gold: [236, 200, 110], goldHi: [255, 236, 176],
      tick: [250, 250, 246], tickEdge: [12, 16, 28],
    },
    light: {
      bg: "#e6ebe4",
      sky0: "#f6f8f3", sky1: "#e3e9e1", sky2: "#cfd8cf",
      flood: "rgba(255,255,255,", floodA: 0.85,
      stand: "rgba(60,90,70,0.035)",
      pitch: "rgba(92,150,96,0.38)", pitchLine: "rgba(255,255,255,0.55)",
      ground: 0.34,
      print: [22, 30, 56], printA: 0.74, printEdge: [196, 156, 62],
      gold: [214, 172, 70], goldHi: [255, 232, 160],
      tick: [252, 252, 248], tickEdge: [12, 16, 28],
    },
  };

  // Fixed light: upper-left, toward the viewer. Screen space y is down.
  const L = norm3([-0.48, -0.56, 0.675]);
  const H = norm3([L[0], L[1], L[2] + 1]); // half vector with view (0,0,1)

  function hash2(x, y) {
    let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  const soccer = {
    id: "soccer",
    name: "Soccer",
    kind: "analog",
    bg: "#070b09",
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "soccer-wrap";
      const cv = document.createElement("canvas");
      cv.className = "soccer-canvas";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Soccer ball clock with jersey-back numbers and a Ronaldo tribute");
      wrap.appendChild(cv);
      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.base = null; this.baseKey = "";
      this.mq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;
      this.onScheme = () => { this.baseKey = ""; this.applyBg(); if (this.lastT) this.update(this.lastT); };
      if (this.mq) { if (this.mq.addEventListener) this.mq.addEventListener("change", this.onScheme); else if (this.mq.addListener) this.mq.addListener(this.onScheme); }
      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.applyBg();
      this.resize();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.baseKey = ""; if (this.lastT && this.canvas.isConnected) this.update(this.lastT); });
    },

    unmount() {
      if (this.ro) this.ro.disconnect();
      if (this.mq) { if (this.mq.removeEventListener) this.mq.removeEventListener("change", this.onScheme); else if (this.mq.removeListener) this.mq.removeListener(this.onScheme); }
    },

    isLight() { return !!(this.mq && this.mq.matches); },

    applyBg() {
      const th = this.isLight() ? THEME.light : THEME.dark;
      this.bg = th.bg;
      soccer.bg = th.bg;
      if (document.body.dataset.face === "soccer") {
        const bs = document.body.style;
        bs.setProperty("--face-bg", th.bg);
        if (this.isLight()) { bs.setProperty("--ro-fg", "#151515"); bs.setProperty("--ro-dim", "rgba(20,20,20,.6)"); }
        else { bs.setProperty("--ro-fg", "#eef1f7"); bs.setProperty("--ro-dim", "rgba(238,241,247,.62)"); }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute("content", th.bg);
      }
    },

    resize() {
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.baseKey = "";
    },

    /* ---------- static layer: stadium backdrop, 3D ball, tribute print, ticks, jersey numbers ---------- */
    renderBase() {
      const light = this.isLight();
      const th = light ? THEME.light : THEME.dark;
      const W = this.canvas.width, Hh = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + Hh + (light ? "L" : "D");
      if (this.base && this.baseKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === Hh ? this.base : document.createElement("canvas");
      base.width = W; base.height = Hh;
      this.base = base;
      const ctx = base.getContext("2d", { willReadFrequently: true });
      const w = W / dpr, h = Hh / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const cx = w / 2, cy = h / 2;
      const R = Math.max(40, Math.min(w, h) * 0.455);

      /* --- stadium backdrop --- */
      const sky = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.55, R * 0.1, cx, cy, Math.max(w, h) * 0.8);
      sky.addColorStop(0, th.sky0); sky.addColorStop(0.55, th.sky1); sky.addColorStop(1, th.sky2);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      // floodlight beams from the upper corners
      for (const sx of [-1, 1]) {
        const fx = cx + sx * w * 0.48, fy = -h * 0.05;
        const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.max(w, h) * 0.75);
        g.addColorStop(0, th.flood + th.floodA + ")"); g.addColorStop(0.35, th.flood + th.floodA * 0.35 + ")"); g.addColorStop(1, th.flood + "0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        // lamp cluster
        ctx.save();
        ctx.globalAlpha = light ? 0.35 : 0.55;
        for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
          ctx.beginPath(); ctx.arc(fx - sx * (i * 9 + 10) * (w / 900 + 0.4), fy + 18 + j * 9 + i * 2, 2.2, 0, TAU);
          ctx.fillStyle = light ? "#ffffff" : "#e8f3ff"; ctx.fill();
        }
        ctx.restore();
      }
      // stands: faint rows of seats
      ctx.save();
      ctx.fillStyle = th.stand;
      const rows = 9, top = h * 0.06, bot = h * 0.40;
      for (let r = 0; r < rows; r++) {
        const y = lerp(top, bot, r / rows);
        ctx.fillRect(0, y, w, Math.max(1, h * 0.006));
      }
      ctx.restore();
      // pitch at the bottom with perspective lines
      const py = h * 0.70;
      const pg = ctx.createLinearGradient(0, py, 0, h);
      pg.addColorStop(0, "rgba(0,0,0,0)"); pg.addColorStop(0.25, rgba([0, 0, 0], 0)); pg.addColorStop(1, th.pitch);
      ctx.fillStyle = pg; ctx.fillRect(0, py, w, h - py);
      ctx.save();
      ctx.strokeStyle = th.pitchLine; ctx.lineWidth = Math.max(1, R * 0.006);
      const hz = h * 0.74;
      for (let i = -6; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(cx + i * w * 0.03, hz); ctx.lineTo(cx + i * w * 0.16, h); ctx.stroke(); }
      for (let k = 0; k < 4; k++) { const y = hz + (h - hz) * Math.pow((k + 1) / 4, 1.6); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.beginPath(); ctx.ellipse(cx, h * 0.93, w * 0.16, h * 0.05, 0, 0, TAU); ctx.stroke();
      ctx.restore();

      /* --- grounded drop shadow under the ball (light from upper-left -> shadow lower-right) --- */
      ctx.save();
      const shx = cx + R * 0.07, shy = cy + R * 0.10;
      const gs = ctx.createRadialGradient(shx, shy, R * 0.86, shx, shy, R * 1.20);
      gs.addColorStop(0, rgba([0, 0, 0], th.ground)); gs.addColorStop(0.55, rgba([0, 0, 0], th.ground * 0.35)); gs.addColorStop(1, rgba([0, 0, 0], 0));
      ctx.fillStyle = gs;
      ctx.beginPath(); ctx.arc(shx, shy, R * 1.2, 0, TAU); ctx.fill();
      ctx.restore();

      /* --- the ball, per pixel --- */
      this.paintBall(ctx, W, Hh, dpr, cx, cy, R);

      /* --- thin metallic bezel ring hugging the silhouette --- */
      ctx.save();
      const bw = Math.max(2, R * 0.018);
      const bg = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      bg.addColorStop(0, "#f3f5f7"); bg.addColorStop(0.25, "#a9b1ba"); bg.addColorStop(0.5, "#5d656e"); bg.addColorStop(0.72, "#9aa3ac"); bg.addColorStop(1, "#dfe4e8");
      ctx.beginPath(); ctx.arc(cx, cy, R + bw * 0.5, 0, TAU);
      ctx.strokeStyle = bg; ctx.lineWidth = bw; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R + bw + 0.6, 0, TAU);
      ctx.strokeStyle = light ? "rgba(20,30,25,.35)" : "rgba(0,0,0,.6)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - 0.5, 0, TAU);
      ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();

      /* --- tribute print on the curved panels --- */
      this.paintTribute(ctx, cx, cy, R, th);

      /* --- minute ticks around the outer perimeter --- */
      this.paintTicks(ctx, cx, cy, R, th);

      /* --- jersey-back hour numbers --- */
      this.paintNumbers(ctx, cx, cy, R);

      this.base = base; this.baseKey = key;
      this.cx = cx; this.cy = cy; this.R = R;
    },

    paintBall(ctx, W, Hh, dpr, cx, cy, R) {
      const img = ctx.getImageData(0, 0, W, Hh);
      const D = img.data;
      const F = FACES3D;
      // orientation: map central pentagon normal to +z, and a vertex of it to straight up (screen -y => +y up)
      const pent = F.find((f) => f.pent);
      const fwd = pent.n; // ball-space direction that faces the viewer
      // find a vertex of the central pentagon
      let vtx = null;
      // vertices are not stored; reconstruct from edge plane intersections: use the direction of the
      // meeting point of two adjacent edge planes with the face plane.
      {
        const e0 = pent.edges[0], e1 = pent.edges[1];
        vtx = norm3(cross(e0, e1));
        if (dot(vtx, fwd) < 0) vtx = [-vtx[0], -vtx[1], -vtx[2]];
      }
      // up axis: component of vtx perpendicular to fwd
      const dv = dot(vtx, fwd);
      let up = norm3([vtx[0] - fwd[0] * dv, vtx[1] - fwd[1] * dv, vtx[2] - fwd[2] * dv]);
      const right = cross(up, fwd); // right-handed: right x ... check orientation below
      // screen: x right, y down. view coords: vx = right, vy = up, vz = fwd
      // slight roll so the composition feels dynamic: rotate ball around view axis by ROLL
      const ROLL = 0; // keep vertex up
      const cr = Math.cos(ROLL), sr = Math.sin(ROLL);

      const x0 = Math.max(0, Math.floor((cx - R - 2) * dpr)), x1 = Math.min(W - 1, Math.ceil((cx + R + 2) * dpr));
      const y0 = Math.max(0, Math.floor((cy - R - 2) * dpr)), y1 = Math.min(Hh - 1, Math.ceil((cy + R + 2) * dpr));
      const pxScale = 1 / (R * dpr); // pixel size in ball units

      const white = [253, 252, 248], black = [40, 41, 46];

      for (let py = y0; py <= y1; py++) {
        const sy = (py + 0.5) / dpr;
        for (let px = x0; px <= x1; px++) {
          const sx = (px + 0.5) / dpr;
          let vx = (sx - cx) / R, vy = -(sy - cy) / R;
          const rr = vx * vx + vy * vy;
          const dist = Math.sqrt(rr);
          const cover = clamp((1 - dist) / pxScale + 0.5, 0, 1);
          if (cover <= 0) continue;
          if (ROLL) { const a = vx * cr - vy * sr, b = vx * sr + vy * cr; vx = a; vy = b; }
          const vz = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
          // to ball space
          const bx = right[0] * vx + up[0] * vy + fwd[0] * vz;
          const by = right[1] * vx + up[1] * vy + fwd[1] * vz;
          const bz = right[2] * vx + up[2] * vy + fwd[2] * vz;

          // face hit: smallest t = pd / (n·b)
          let best = -1, bestT = Infinity, secondT = Infinity;
          for (let i = 0; i < F.length; i++) {
            const f = F[i];
            const dn = f.n[0] * bx + f.n[1] * by + f.n[2] * bz;
            if (dn <= 0.05) continue;
            const t = f.pd / dn;
            if (t < bestT) { secondT = bestT; bestT = t; best = i; }
            else if (t < secondT) secondT = t;
          }
          const face = F[best];
          // distance to nearest seam of this face (angular, radians ~ units on unit sphere)
          let seam = Infinity;
          for (let e = 0; e < face.edges.length; e++) {
            const m = face.edges[e];
            const s = m[0] * bx + m[1] * by + m[2] * bz;
            if (s < seam) seam = s;
          }
          seam = Math.asin(clamp(seam, 0, 1));

          // base panel colour + pebble grain
          const g1 = vnoise(bx * 95 + 17, by * 95 + bz * 40);
          const g2 = vnoise(bx * 230 + 5, bz * 230 + by * 90);
          const grain = (g1 - 0.5) * 0.6 + (g2 - 0.5) * 0.4;
          let col;
          if (face.pent) {
            const k = 1 + grain * 0.16;
            col = [black[0] * k + 4, black[1] * k + 4, black[2] * k + 6];
          } else {
            const k = 1 + grain * 0.055;
            col = [white[0] * k, white[1] * k, white[2] * k - 2];
          }

          // spherical lighting (view space normal = (vx, vy, vz) with y up)
          const ndl = vx * L[0] + vy * L[1] + vz * L[2];
          // Bright stadium lighting: strong ambient/hemisphere fill so the white panels stay
          // pearl-white across the dome, with a gentle directional falloff for the 3D curve.
          const wrap = clamp(ndl * 0.5 + 0.5, 0, 1);          // half-Lambert: soft, no hard terminator
          const hemi = clamp(vy * 0.5 + 0.5, 0, 1);           // sky fill from above
          const ndh = Math.max(0, vx * H[0] + vy * H[1] + vz * H[2]);
          const fres = Math.pow(1 - vz, 3);
          const lr = vx * 0.7314 + vy * -0.6820; // toward lower-right (screen), vy is up so -0.682
          let shade, sheen, spec, bounce, limb;
          if (face.pent) {
            // rich matte charcoal: lifted enough that seams and curvature stay visible
            shade = 0.62 + 0.50 * Math.pow(Math.max(0, ndl), 0.9) + 0.06 * hemi;
            sheen = Math.pow(ndh, 6) * 0.14;
            spec = Math.pow(ndh, 42) * 0.50;
            bounce = Math.pow(1 - vz, 2.2) * smooth(-0.1, 0.9, lr) * 0.30;
            limb = 1 - fres * 0.30;
          } else {
            shade = 0.80 + 0.17 * Math.pow(wrap, 1.3) + 0.04 * hemi;
            sheen = Math.pow(ndh, 8) * 0.05;
            spec = Math.pow(ndh, 48) * 0.30;
            bounce = Math.pow(1 - vz, 2.2) * smooth(-0.1, 0.9, lr) * 0.10;
            limb = 1 - fres * 0.16;
          }

          let r = col[0] * shade * limb, g = col[1] * shade * limb, b = col[2] * shade * limb;
          r += 255 * (sheen + spec) + 120 * bounce; g += 252 * (sheen + spec) + 130 * bounce; b += 240 * (sheen + spec) + 150 * bounce;

          // recessed stitched seam grooves: dark groove, bevel highlight on the lit side, occlusion
          const sw = 0.020; // seam half width (radians)
          if (seam < sw * 2.6) {
            const groove = 1 - smooth(sw * 0.25, sw * 1.15, seam);       // 1 inside groove
            const lip = smooth(sw * 0.9, sw * 1.35, seam) * (1 - smooth(sw * 1.35, sw * 2.5, seam)); // bevel band
            const occ = 1 - smooth(sw * 1.0, sw * 2.6, seam);
            const dark = face.pent ? 0.55 : 0.70;
            r *= 1 - groove * dark; g *= 1 - groove * dark; b *= 1 - groove * dark * 0.96;
            r *= 1 - occ * 0.12; g *= 1 - occ * 0.12; b *= 1 - occ * 0.12;
            // bevel catches the light more on the upper-left; approximate with ndl
            const bev = lip * (0.10 + 0.22 * Math.max(0, ndl)) * (face.pent ? 0.7 : 1);
            r += 255 * bev; g += 252 * bev; b += 245 * bev;
            // stitch marks: periodic dots along the seam
            if (groove > 0.3) {
              const st = Math.sin((bx * 3.1 + by * 5.3 + bz * 4.7) * 150);
              if (st > 0.55) { r *= 0.82; g *= 0.82; b *= 0.82; }
            }
          }

          const idx = (py * W + px) * 4;
          // composite over existing backdrop using coverage (edge AA)
          const a0 = D[idx + 3] / 255;
          const outA = cover + a0 * (1 - cover);
          if (outA > 0) {
            D[idx] = (clamp(r, 0, 255) * cover + D[idx] * a0 * (1 - cover)) / outA;
            D[idx + 1] = (clamp(g, 0, 255) * cover + D[idx + 1] * a0 * (1 - cover)) / outA;
            D[idx + 2] = (clamp(b, 0, 255) * cover + D[idx + 2] * a0 * (1 - cover)) / outA;
            D[idx + 3] = outA * 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    },

    /* Map a flat drawing onto the sphere: each point (u,v) of the artwork (ball units, y down)
       is placed at its orthographic projection, and the artwork is modulated by the sphere lighting. */
    sphereWarp(cx, cy, R, ox, oy, drawFn, shadeFn) {
      // Render artwork flat to an offscreen canvas, then warp pixel by pixel.
      const S = Math.ceil(R * this.dpr);
      const art = document.createElement("canvas");
      const AW = S * 2, AH = S * 2;
      art.width = AW; art.height = AH;
      const actx = art.getContext("2d", { willReadFrequently: true });
      actx.setTransform(S / R * 1, 0, 0, S / R, AW / 2, AH / 2); // artwork units: pixels of the dial (CSS px), origin at art centre
      drawFn(actx);
      return { art, AW, AH, scale: S / R };
    },

    paintTribute(ctx, cx, cy, R, th) {
      // Artwork laid out in ball units (R = 1), centred at (ox, oy) below the centre.
      const oy = 0.345;         // centre of the figure, below the dial centre
      const fs = 0.20;          // figure half-height in ball units
      const art = this.sphereWarp(cx, cy, R, 0, oy, (a) => {
        a.save();
        a.translate(0, oy * R);
        // arched RONALDO above the figure
        const text = "RONALDO";
        const rad = R * 0.62;   // arc radius around a centre above the lettering (text bows gently downward)
        const span = 0.80;      // total arc angle (rad)
        a.font = "900 " + (R * 0.105).toFixed(2) + "px 'Archivo Black', 'Arial Black', sans-serif";
        a.textAlign = "center"; a.textBaseline = "middle";
        const widths = [...text].map((ch) => a.measureText(ch).width + R * 0.012);
        const total = widths.reduce((s, x) => s + x, 0);
        let acc = -total / 2;
        [...text].forEach((ch, i) => {
          const mid = acc + widths[i] / 2; acc += widths[i];
          const ang = (mid / total) * span;
          a.save();
          a.translate(Math.sin(ang) * rad, R * 0.275 + (rad - Math.cos(ang) * rad));
          a.rotate(-ang);
          a.lineJoin = "round";
          a.lineWidth = R * 0.016; a.strokeStyle = rgba(th.printEdge, 0.95); a.strokeText(ch, 0, 0);
          a.fillStyle = rgba(th.gold, 0.98); a.fillText(ch, 0, 0);
          a.lineWidth = R * 0.004; a.strokeStyle = rgba(th.goldHi, 0.7); a.strokeText(ch, 0, 0);
          a.restore();
        });
        // silhouette with a thin gold keyline, like a foil print
        ronaldoPath(a, 0, 0, fs * R);
        a.lineJoin = "round";
        a.lineWidth = R * 0.018; a.strokeStyle = rgba(th.printEdge, 0.9); a.stroke();
        a.fillStyle = rgba(th.print, th.printA + 0.15); a.fill();
        // shirt number 7 on the chest (knocked out in gold)
        a.font = "900 " + (R * 0.075).toFixed(2) + "px 'Archivo Black', 'Arial Black', sans-serif";
        a.fillStyle = rgba(th.gold, 0.95);
        a.fillText("7", 0, -fs * R * 0.24);
        a.restore();
      });
      this.warpOntoSphere(cx, cy, R, art, 0.92);
    },

    // Inverse-map: for each dial pixel on the sphere, find the flat artwork coordinate whose
    // orthographic projection lands there (same point), sample it, and modulate by lighting.
    warpOntoSphere(cx, cy, R, art, opacity) {
      const dpr = this.dpr, W = this.canvas.width, Hh = this.canvas.height;
      const src = art.art.getContext("2d").getImageData(0, 0, art.AW, art.AH).data;
      const dstImg = ctx0(this.base);
      const dst = dstImg.data;
      const x0 = Math.max(0, Math.floor((cx - R) * dpr)), x1 = Math.min(W - 1, Math.ceil((cx + R) * dpr));
      const y0 = Math.max(0, Math.floor((cy - R) * dpr)), y1 = Math.min(Hh - 1, Math.ceil((cy + R) * dpr));
      for (let py = y0; py <= y1; py++) {
        const sy = (py + 0.5) / dpr;
        for (let px = x0; px <= x1; px++) {
          const sx = (px + 0.5) / dpr;
          const vx = (sx - cx) / R, vy = -(sy - cy) / R;
          const rr = vx * vx + vy * vy;
          if (rr >= 0.985) continue;
          const vz = Math.sqrt(1 - rr);
          // artwork pixel (orthographic: same x,y)
          const ax = Math.round(art.AW / 2 + vx * R * art.scale - 0.5);
          const ay = Math.round(art.AH / 2 - vy * R * art.scale - 0.5);
          if (ax < 0 || ay < 0 || ax >= art.AW || ay >= art.AH) continue;
          const si = (ay * art.AW + ax) * 4;
          const sa = (src[si + 3] / 255) * opacity;
          if (sa <= 0.003) continue;
          // printed ink follows the surface light, and fades toward the limb with foreshortening
          const ndl = Math.max(0, vx * L[0] + vy * L[1] + vz * L[2]);
          const lum = 0.74 + 0.26 * Math.max(0, ndl); // print lit like the brightened panels
          const fade = smooth(0.985, 0.80, rr);
          const a = sa * fade;
          const di = (py * W + px) * 4;
          for (let k = 0; k < 3; k++) {
            const ink = src[si + k] * lum;
            dst[di + k] = dst[di + k] * (1 - a) + ink * a;
          }
        }
      }
      this.base.getContext("2d", { willReadFrequently: true }).putImageData(dstImg, 0, 0);
    },

    paintTicks(ctx, cx, cy, R, th) {
      ctx.save();
      for (let i = 0; i < 60; i++) {
        const ang = (i * 6 * Math.PI) / 180;
        const hour = i % 5 === 0;
        const rOut = 0.965, rIn = hour ? 0.905 : 0.932;
        const fore = Math.sqrt(1 - Math.pow((rOut + rIn) / 2, 2)); // radial foreshortening
        const dx = Math.sin(ang), dy = -Math.cos(ang);
        const x1 = cx + dx * rIn * R, y1 = cy + dy * rIn * R, x2 = cx + dx * rOut * R, y2 = cy + dy * rOut * R;
        ctx.lineCap = "butt";
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.strokeStyle = rgba(th.tickEdge, 0.9); ctx.lineWidth = (hour ? R * 0.024 : R * 0.013) + R * 0.008; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        ctx.strokeStyle = hour ? "#f2d58a" : rgba(th.tick, 0.96); ctx.lineWidth = hour ? R * 0.024 : R * 0.013; ctx.stroke();
        void fore;
      }
      ctx.restore();
    },

    paintNumbers(ctx, cx, cy, R) {
      const rn = 0.765; // number centre radius (ball units)
      for (let n = 1; n <= 12; n++) {
        const ang = (n * 30 * Math.PI) / 180;
        const ux = Math.sin(ang), uy = -Math.cos(ang);
        const x = cx + ux * rn * R, y = cy + uy * rn * R;
        const fore = Math.sqrt(1 - rn * rn); // radial compression from curvature
        const str = String(n);
        const { contours, width } = glyphContours(str);
        const gh = R * 0.150;                  // glyph height
        const s = gh / 150;
        const gold = n === 7;
        // local lighting at the number position
        const vz = fore, ndl = Math.max(0, ux * rn * L[0] + uy * -rn * L[1] + vz * L[2]);
        const lum = 0.84 + 0.16 * ndl;
        ctx.save();
        ctx.translate(x, y);
        // compress along the radial direction
        ctx.rotate(ang);
        ctx.scale(1, 0.62 + 0.38 * fore);
        ctx.rotate(-ang);
        // slight tangential lean following the surface: none, keep upright for legibility
        const draw = (scaleK, fill, stroke, lw) => {
          ctx.save();
          ctx.scale(scaleK, scaleK);
          traceContours(ctx, contours, s, s);
          if (stroke) { ctx.lineJoin = "round"; ctx.strokeStyle = stroke; ctx.lineWidth = lw / s * s; ctx.stroke(); }
          if (fill) { ctx.fillStyle = fill; ctx.fill("evenodd"); }
          ctx.restore();
        };
        // drop shadow on the leather (lower-right)
        ctx.save();
        ctx.translate(R * 0.008, R * 0.009);
        traceContours(ctx, contours, s, s);
        ctx.lineJoin = "round"; ctx.lineWidth = s * 22; ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,.45)"; ctx.fill("evenodd");
        ctx.restore();
        // bold outer dark navy/black jersey outline
        traceContours(ctx, contours, s, s);
        ctx.lineJoin = "round";
        ctx.lineWidth = s * 24; ctx.strokeStyle = "#0b1024"; ctx.stroke();
        ctx.fillStyle = "#0b1024"; ctx.fill("evenodd");
        // trim ring: gold for 7, white-silver otherwise (double-stroke jersey trim)
        ctx.lineWidth = s * 15; ctx.strokeStyle = gold ? "#e2b64f" : "#f7f7f2"; ctx.stroke();
        // fill
        if (gold) {
          const gg = ctx.createLinearGradient(0, -gh / 2, 0, gh / 2);
          gg.addColorStop(0, "#fff1b8"); gg.addColorStop(0.45, "#f0c75e"); gg.addColorStop(1, "#b8862a");
          ctx.fillStyle = gg;
        } else {
          const gg = ctx.createLinearGradient(0, -gh / 2, 0, gh / 2);
          gg.addColorStop(0, "#ffffff"); gg.addColorStop(1, "#d9dde6");
          ctx.fillStyle = gg;
        }
        ctx.fill("evenodd");
        // inner pinstripe
        ctx.save();
        traceContours(ctx, contours, s, s);
        ctx.clip("evenodd");
        ctx.lineWidth = s * 9; ctx.strokeStyle = gold ? "rgba(90,55,10,.55)" : "rgba(20,34,84,.75)";
        ctx.stroke();
        ctx.restore();
        // surface shading overlay: darken numbers on the shadow side of the ball
        if (lum < 0.97) {
          ctx.save();
          traceContours(ctx, contours, s, s);
          ctx.lineWidth = s * 24; ctx.strokeStyle = rgba([0, 0, 10], (1 - lum) * 0.55); ctx.stroke();
          ctx.fillStyle = rgba([0, 0, 10], (1 - lum) * 0.55); ctx.fill("evenodd");
          ctx.restore();
        }
        ctx.restore();
        void draw; void width;
      }
    },

    /* ---------- hands ---------- */
    update(t) {
      this.lastT = t;
      if (!this.w || !this.h) return;
      this.renderBase();
      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cx = this.cx, cy = this.cy, R = this.R;
      const sec = t.s + (t.ms || 0) / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;

      // shadow distances grow with stack height: hour < minute < second (dial units of 1000 like other faces)
      const k = R / 470;
      const shadow = (dist, blur, alpha) => {
        ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
        ctx.shadowBlur = blur * k * dpr;
        ctx.shadowOffsetX = dist * 0.7314 * k * dpr;
        ctx.shadowOffsetY = dist * 0.6820 * k * dpr;
      };
      const noShadow = () => { ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };

      // HOUR hand: broad sword, brushed steel with gold core
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(hr * 30 * Math.PI / 180);
      shadow(7, 3.0, 0.42);
      sword(ctx, R * 0.50, R * 0.15, R * 0.060, R * 0.030);
      ctx.fillStyle = steel(ctx, R * 0.06); ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "#1a1f2b"; ctx.stroke();
      sword(ctx, R * 0.44, R * 0.05, R * 0.020, R * 0.010);
      ctx.fillStyle = goldFill(ctx, R * 0.5); ctx.fill();
      ctx.restore();

      // MINUTE hand: longer sword
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(min * 6 * Math.PI / 180);
      shadow(12, 5.0, 0.40);
      sword(ctx, R * 0.76, R * 0.17, R * 0.048, R * 0.022);
      ctx.fillStyle = steel(ctx, R * 0.05); ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "#1a1f2b"; ctx.stroke();
      sword(ctx, R * 0.70, R * 0.06, R * 0.015, R * 0.007);
      ctx.fillStyle = goldFill(ctx, R * 0.76); ctx.fill();
      ctx.restore();

      // SECOND hand: slender crimson with counterpoise tail and ring
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(sec * 6 * Math.PI / 180);
      shadow(22, 8.5, 0.36);
      ctx.beginPath();
      ctx.moveTo(-R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.0035, -R * 0.86);
      ctx.lineTo(-R * 0.0035, -R * 0.86);
      ctx.closePath();
      ctx.fillStyle = "#d81f2a"; ctx.fill();
      ctx.beginPath(); ctx.arc(0, R * 0.13, R * 0.030, 0, TAU); ctx.lineWidth = R * 0.014; ctx.strokeStyle = "#d81f2a"; ctx.stroke();
      noShadow();
      ctx.restore();

      // centre cap: domed chrome with gold ring
      ctx.save();
      shadow(4, 2.2, 0.5);
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.050, 0, TAU); ctx.fillStyle = "#c9a24a"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(cx - R * 0.016, cy - R * 0.018, R * 0.004, cx, cy, R * 0.040);
      cap.addColorStop(0, "#ffffff"); cap.addColorStop(0.45, "#cfd5dc"); cap.addColorStop(1, "#5c646e");
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.038, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.012, 0, TAU); ctx.fillStyle = "#1b1f27"; ctx.fill();
      ctx.restore();
    },
  };

  function ctx0(canvas) { return canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height); }

  function sword(ctx, len, tail, wBase, wTip) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(wTip, -len * 0.86);
    ctx.lineTo(wBase, -len * 0.10);
    ctx.lineTo(wBase * 0.8, tail);
    ctx.lineTo(-wBase * 0.8, tail);
    ctx.lineTo(-wBase, -len * 0.10);
    ctx.lineTo(-wTip, -len * 0.86);
    ctx.closePath();
  }
  function steel(ctx, w) {
    const g = ctx.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, "#8d96a1"); g.addColorStop(0.35, "#f7f9fb"); g.addColorStop(0.6, "#d5dbe2"); g.addColorStop(1, "#7b848f");
    return g;
  }
  function goldFill(ctx, len) {
    const g = ctx.createLinearGradient(0, -len, 0, 0);
    g.addColorStop(0, "#f6dc8e"); g.addColorStop(1, "#b98a2e");
    return g;
  }

  window.CLOCK_FACES.push(soccer);
})();
