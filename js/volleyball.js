/* Clock Studio — Volleyball Player watch face (100% offline).
   A perspective indoor volleyball court inside a circular dial: varnished maple floor, teal apron,
   white court lines, and a net with posts and red/white antennas. Two teams of three women players
   rally across the net, driven deterministically by the clock time. At the end of every minute
   (56s–60s) one team wins the rally with a spike, and the stadium scoreboard adds exactly one point
   when the minute clicks over at :00. Sets reset at 25. Three hands cast fixed upper-left-lit
   3D drop shadows toward the lower-right. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const easeOut = (t) => 1 - (1 - t) * (1 - t);
  function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  const THEME = {
    dark: {
      bg: "#070a10",
      hall0: "#1a2436", hall1: "#0d1320", hall2: "#05070c",
      stand: "rgba(160,185,220,0.05)",
      apron: ["#1f6f78", "#175a64", "#0f424b"],
      bezel: ["#f4f7fa", "#aab4bf", "#59626d", "#9aa4ae", "#e3e8ec"],
      ring: ["#1b2331", "#0d121b"],
      num: "#f6f3ea", numEdge: "rgba(0,0,0,.55)",
      tick: "rgba(246,243,234,.85)", tickMinor: "rgba(246,243,234,.45)",
      ground: 0.6,
    },
    light: {
      bg: "#e8edf1",
      hall0: "#f7f9fb", hall1: "#e4eaf0", hall2: "#cdd6df",
      stand: "rgba(40,60,90,0.05)",
      apron: ["#2a8a92", "#1f727c", "#175c66"],
      bezel: ["#ffffff", "#b8c1cb", "#6a737e", "#a6afb9", "#e9edf1"],
      ring: ["#26303f", "#141a25"],
      num: "#fbf8f0", numEdge: "rgba(0,0,0,.5)",
      tick: "rgba(250,248,240,.9)", tickMinor: "rgba(250,248,240,.5)",
      ground: 0.32,
    },
  };

  const TEAM = {
    home: { jersey: "#f4503f", jerseyDark: "#b8301f", trim: "#ffffff", shorts: "#1d2230", hair: "#3a2214", skin: "#f1c39c", name: "HOME", accent: "#ff6a55" },
    away: { jersey: "#2456d6", jerseyDark: "#163a9c", trim: "#f2c43a", shorts: "#f2c43a", hair: "#1c1410", skin: "#c98d62", name: "AWAY", accent: "#5b86ff" },
  };

  /* ---------------- scoring: deterministic from minutes elapsed today ---------------- */
  // Winner of the rally that ends minute m of the day (0-based). Keeps the two teams close.
  function winnerOf(m, home, away) {
    const r = hash(m * 7 + 3);
    const diff = home - away;
    let pHome = 0.52;
    if (diff >= 4) pHome = 0.28; else if (diff >= 2) pHome = 0.40;
    else if (diff <= -4) pHome = 0.76; else if (diff <= -2) pHome = 0.64;
    return r < pHome ? "home" : "away";
  }
  // Score after 'done' completed rallies (minutes) today.
  function scoreAfter(done) {
    let home = 0, away = 0, set = 1, hs = 0, as = 0, last = null, setEnded = null;
    for (let m = 0; m < done; m++) {
      const w = winnerOf(m, home, away);
      if (w === "home") home++; else away++;
      last = w;
      setEnded = null;
      if ((home >= 25 || away >= 25) && Math.abs(home - away) >= 2) {
        setEnded = { home, away, winner: home > away ? "home" : "away", set };
        if (home > away) hs++; else as++;
        home = 0; away = 0; set++;
      }
    }
    return { home, away, set, hs, as, last, setEnded };
  }
  const scoreCache = new Map();
  function scoreFor(done) {
    let s = scoreCache.get(done);
    if (!s) { s = scoreAfter(done); if (scoreCache.size > 3000) scoreCache.clear(); scoreCache.set(done, s); }
    return s;
  }

  const volleyball = {
    id: "volleyball",
    name: "Volleyball Player",
    kind: "analog",
    bg: "#070a10",
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "vb-wrap";
      const cv = document.createElement("canvas");
      cv.className = "vb-canvas";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Volleyball court clock with players rallying and a scoreboard that adds a point every minute");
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
      volleyball.bg = th.bg;
      if (document.body.dataset.face === "volleyball") {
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

    /* ---------- projection: court coords (u across -1..1 sideline to sideline, v depth 0 near .. 1 far) ---------- */
    geom() {
      const w = this.w, h = this.h;
      const cx = w / 2, cy = h / 2;
      const R = Math.max(40, Math.min(w, h) * 0.455);
      this.cx = cx; this.cy = cy; this.R = R;
      // dial interior radius (inside chapter ring)
      const Ri = R * 0.80; this.Ri = Ri;
      return { cx, cy, R, Ri };
    },

    project(u, v) {
      const { cx, cy, R } = this;
      // perspective: far edge compressed
      const k = 1.55;
      const p = (v * (1 + k)) / (1 + k * v) * 0 + (1 - Math.pow(1 - v, 1.0)) ;
      const pp = v / (1 + 0.55 * (1 - v)) / (1 / 1.0) ; // unused
      void p; void pp;
      const t = v * 1.45 / (1 + 0.45 * v); // 0..1, faster near, slower far
      const yNear = cy + R * 0.66, yFar = cy - R * 0.50;
      const hwNear = R * 0.74, hwFar = R * 0.46;
      const y = lerp(yNear, yFar, t);
      const hw = lerp(hwNear, hwFar, t);
      const s = hw / hwNear; // perspective scale
      return { x: cx + u * hw, y, s, t };
    },

    /* ---------- static layer ---------- */
    renderBase() {
      const light = this.isLight();
      const th = light ? THEME.light : THEME.dark;
      const W = this.canvas.width, Hh = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + Hh + (light ? "L" : "D");
      if (this.base && this.baseKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === Hh ? this.base : document.createElement("canvas");
      base.width = W; base.height = Hh;
      this.base = base; this.baseKey = key;
      const ctx = base.getContext("2d");
      const w = W / dpr, h = Hh / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { cx, cy, R, Ri } = this.geom();

      // arena backdrop
      const sky = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.5, R * 0.1, cx, cy, Math.max(w, h) * 0.8);
      sky.addColorStop(0, th.hall0); sky.addColorStop(0.55, th.hall1); sky.addColorStop(1, th.hall2);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = th.stand;
      for (let r = 0; r < 8; r++) { const y = h * 0.05 + r * h * 0.035; ctx.fillRect(0, y, w, Math.max(1, h * 0.006)); }
      for (const sx of [-1, 1]) {
        const fx = cx + sx * w * 0.46, fy = -h * 0.04;
        const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, Math.max(w, h) * 0.7);
        g.addColorStop(0, light ? "rgba(255,255,255,.8)" : "rgba(210,230,255,.26)"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }

      // grounded shadow of the dial
      ctx.save();
      const shx = cx + R * 0.06, shy = cy + R * 0.09;
      const gs = ctx.createRadialGradient(shx, shy, R * 0.9, shx, shy, R * 1.18);
      gs.addColorStop(0, "rgba(0,0,0," + th.ground + ")"); gs.addColorStop(0.55, "rgba(0,0,0," + th.ground * 0.35 + ")"); gs.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gs; ctx.beginPath(); ctx.arc(shx, shy, R * 1.18, 0, TAU); ctx.fill();
      ctx.restore();

      // bezel
      const bw = R * 0.055;
      const bg = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      th.bezel.forEach((c, i) => bg.addColorStop(i / (th.bezel.length - 1), c));
      ctx.beginPath(); ctx.arc(cx, cy, R - bw * 0.5, 0, TAU); ctx.lineWidth = bw; ctx.strokeStyle = bg; ctx.stroke();

      // chapter ring
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw, 0, TAU); ctx.clip();
      const rg = ctx.createRadialGradient(cx, cy, Ri, cx, cy, R - bw);
      rg.addColorStop(0, th.ring[1]); rg.addColorStop(1, th.ring[0]);
      ctx.fillStyle = rg; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      // accent pinstripes: coral and royal blue
      ctx.beginPath(); ctx.arc(cx, cy, Ri + R * 0.012, 0, TAU); ctx.lineWidth = R * 0.008; ctx.strokeStyle = "#f4503f"; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw - R * 0.008, 0, TAU); ctx.lineWidth = R * 0.006; ctx.strokeStyle = "#3d6bea"; ctx.stroke();

      // ticks
      for (let i = 0; i < 60; i++) {
        const a = i * 6 * Math.PI / 180;
        const major = i % 5 === 0;
        const r1 = R - bw - R * 0.022, r0 = r1 - (major ? R * 0.045 : R * 0.024);
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
        ctx.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
        ctx.lineWidth = major ? Math.max(1.5, R * 0.012) : Math.max(1, R * 0.005);
        ctx.strokeStyle = major ? th.tick : th.tickMinor;
        ctx.lineCap = "round";
        ctx.stroke();
      }
      // numerals
      ctx.font = "800 " + (R * 0.105).toFixed(2) + "px 'Inter', system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (let n = 1; n <= 12; n++) {
        const a = n * 30 * Math.PI / 180;
        const rr = Ri + (R - bw - Ri) * 0.50;
        const x = cx + Math.sin(a) * rr, y = cy - Math.cos(a) * rr;
        ctx.lineWidth = R * 0.012; ctx.strokeStyle = th.numEdge; ctx.lineJoin = "round";
        ctx.strokeText(String(n), x, y);
        ctx.fillStyle = th.num; ctx.fillText(String(n), x, y);
      }
      ctx.restore();

      // interior: apron + court, clipped to inside of chapter ring
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.clip();
      const ap = ctx.createLinearGradient(cx, cy - Ri, cx, cy + Ri);
      ap.addColorStop(0, th.apron[0]); ap.addColorStop(0.5, th.apron[1]); ap.addColorStop(1, th.apron[2]);
      ctx.fillStyle = ap; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
      // apron sheen from upper-left
      const ash = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.5, 0, cx - R * 0.4, cy - R * 0.5, R * 1.4);
      ash.addColorStop(0, "rgba(255,255,255,.16)"); ash.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = ash; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);

      this.paintCourt(ctx);
      // inner rim shadow
      const rim = ctx.createRadialGradient(cx, cy, Ri * 0.9, cx, cy, Ri);
      rim.addColorStop(0, "rgba(0,0,0,0)"); rim.addColorStop(1, "rgba(0,0,0,.38)");
      ctx.fillStyle = rim; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
      ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.stroke();
    },

    courtPath(ctx, u0, v0, u1, v1) {
      const a = this.project(u0, v0), b = this.project(u1, v0), c = this.project(u1, v1), d = this.project(u0, v1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.closePath();
    },

    paintCourt(ctx) {
      const R = this.R;
      // free zone margin around the 18x9 court: court spans u -1..1, v 0..1; apron extends beyond
      // shadow under court edge
      ctx.save();
      this.courtPath(ctx, -1.0, 0, 1.0, 1);
      ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = R * 0.03; ctx.shadowOffsetX = R * 0.012; ctx.shadowOffsetY = R * 0.018;
      ctx.fillStyle = "#c98a4b"; ctx.fill();
      ctx.restore();

      ctx.save();
      this.courtPath(ctx, -1, 0, 1, 1);
      ctx.clip();
      // base wood
      const wg = ctx.createLinearGradient(0, this.project(0, 1).y, 0, this.project(0, 0).y);
      wg.addColorStop(0, "#d9a463"); wg.addColorStop(0.5, "#e6b473"); wg.addColorStop(1, "#d29a55");
      ctx.fillStyle = wg; ctx.fillRect(this.cx - R, this.cy - R, 2 * R, 2 * R);
      // planks running along the court length (depth), alternating tones
      const planks = 18;
      for (let i = 0; i < planks; i++) {
        const u0 = -1 + (2 * i) / planks, u1 = -1 + (2 * (i + 1)) / planks;
        const tone = hash(i * 3 + 1);
        this.courtPath(ctx, u0, 0, u1, 1);
        ctx.fillStyle = "rgba(" + (tone > 0.5 ? "255,226,170," : "120,66,20,") + (0.05 + tone * 0.10).toFixed(3) + ")";
        ctx.fill();
        // plank seam
        const a = this.project(u0, 0), b = this.project(u0, 1);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = "rgba(90,48,14,.28)"; ctx.lineWidth = Math.max(0.6, R * 0.0025); ctx.stroke();
        // grain streaks
        for (let g = 0; g < 3; g++) {
          const uu = lerp(u0, u1, 0.25 + g * 0.25 + (hash(i * 11 + g) - 0.5) * 0.1);
          const p0 = this.project(uu, hash(i + g * 5) * 0.3), p1 = this.project(uu + 0.004, 0.5 + hash(i * 2 + g) * 0.5);
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = "rgba(110,60,18,.13)"; ctx.lineWidth = Math.max(0.5, R * 0.002); ctx.stroke();
        }
      }
      // staggered board ends (cross joints)
      for (let i = 0; i < planks; i++) {
        const u0 = -1 + (2 * i) / planks, u1 = -1 + (2 * (i + 1)) / planks;
        for (let j = 0; j < 3; j++) {
          const v = (j + hash(i * 13 + j * 7)) / 3;
          const a = this.project(u0, v), b = this.project(u1, v);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = "rgba(90,48,14,.22)"; ctx.lineWidth = Math.max(0.5, R * 0.002); ctx.stroke();
        }
      }
      // specular arena sheen: broad soft band from upper-left toward lower-right
      const s0 = this.project(-1, 1), s1 = this.project(1, 0);
      const sh = ctx.createLinearGradient(s0.x, s0.y, s1.x, s1.y);
      sh.addColorStop(0, "rgba(255,250,230,.34)"); sh.addColorStop(0.35, "rgba(255,250,230,.10)");
      sh.addColorStop(0.55, "rgba(255,255,255,.22)"); sh.addColorStop(0.7, "rgba(255,250,230,.05)"); sh.addColorStop(1, "rgba(80,40,10,.10)");
      ctx.fillStyle = sh; ctx.fillRect(this.cx - R, this.cy - R, 2 * R, 2 * R);
      ctx.restore();

      // court lines
      const lw = Math.max(1.2, R * 0.008);
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,.95)"; ctx.lineWidth = lw; ctx.lineJoin = "round";
      const line = (u0, v0, u1, v1, width, color) => {
        const a = this.project(u0, v0), b = this.project(u1, v1);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.lineWidth = width || lw; ctx.strokeStyle = color || "rgba(255,255,255,.95)"; ctx.stroke();
      };
      // boundaries
      line(-1, 0, 1, 0); line(-1, 1, 1, 1); line(-1, 0, -1, 1); line(1, 0, 1, 1);
      // attack lines 3m from centre: court is 18m long, so 3/18 = 1/6 of length from centre
      line(-1, 0.5 - 1 / 6, 1, 0.5 - 1 / 6);
      line(-1, 0.5 + 1 / 6, 1, 0.5 + 1 / 6);
      // centre line under the net
      line(-1, 0.5, 1, 0.5, lw * 0.8, "rgba(255,255,255,.75)");
      ctx.restore();
    },

    /* ---------- net ---------- */
    paintNet(ctx, bounce) {
      const R = this.R;
      const L = this.project(-1.13, 0.5), Rr = this.project(1.13, 0.5);
      const s = L.s;
      const netH = R * 0.20 * s;
      const depth = R * 0.075 * s;
      const sag = bounce * R * 0.012;
      const top = L.y - netH + sag;
      ctx.save();
      // posts
      for (const P of [L, Rr]) {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = R * 0.01; ctx.shadowOffsetX = R * 0.008; ctx.shadowOffsetY = R * 0.01;
        const pw = R * 0.016;
        const g = ctx.createLinearGradient(P.x - pw, 0, P.x + pw, 0);
        g.addColorStop(0, "#5b6470"); g.addColorStop(0.4, "#e3e8ee"); g.addColorStop(1, "#6c7580");
        ctx.fillStyle = g;
        ctx.fillRect(P.x - pw / 2, P.y - netH - R * 0.05, pw, netH + R * 0.05);
        ctx.restore();
        ctx.fillStyle = "rgba(0,0,0,.25)";
        ctx.beginPath(); ctx.ellipse(P.x, P.y, R * 0.022, R * 0.008, 0, 0, TAU); ctx.fill();
      }
      // mesh
      ctx.beginPath();
      ctx.moveTo(L.x, top + depth * 0.0);
      ctx.quadraticCurveTo((L.x + Rr.x) / 2, top + sag * 1.5, Rr.x, top);
      ctx.lineTo(Rr.x, top + depth);
      ctx.quadraticCurveTo((L.x + Rr.x) / 2, top + depth + sag * 1.5, L.x, top + depth);
      ctx.closePath();
      ctx.fillStyle = "rgba(20,24,32,.28)"; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.strokeStyle = "rgba(235,240,245,.55)"; ctx.lineWidth = Math.max(0.5, R * 0.0018);
      const cols = 46;
      for (let i = 0; i <= cols; i++) {
        const x = lerp(L.x, Rr.x, i / cols);
        ctx.beginPath(); ctx.moveTo(x, top - 2); ctx.lineTo(x, top + depth + 2); ctx.stroke();
      }
      const rows = 6;
      for (let j = 0; j <= rows; j++) {
        const y = top + (depth * j) / rows;
        ctx.beginPath(); ctx.moveTo(L.x, y); ctx.quadraticCurveTo((L.x + Rr.x) / 2, y + sag * 1.5, Rr.x, y); ctx.stroke();
      }
      ctx.restore();
      // bottom cable
      ctx.beginPath(); ctx.moveTo(L.x, top + depth); ctx.quadraticCurveTo((L.x + Rr.x) / 2, top + depth + sag * 1.5, Rr.x, top + depth);
      ctx.strokeStyle = "rgba(240,240,240,.8)"; ctx.lineWidth = Math.max(0.8, R * 0.003); ctx.stroke();
      // white top tape
      ctx.beginPath(); ctx.moveTo(L.x, top); ctx.quadraticCurveTo((L.x + Rr.x) / 2, top + sag * 1.5, Rr.x, top);
      ctx.strokeStyle = "#fbfbf8"; ctx.lineWidth = Math.max(1.5, R * 0.012 * s); ctx.stroke();
      // antennas: red/white stripes, at sidelines
      for (const u of [-1, 1]) {
        const P = this.project(u, 0.5);
        const aw = Math.max(1.2, R * 0.009);
        const aTop = P.y - netH - R * 0.075;
        const seg = (P.y - netH + R * 0.02 - aTop) / 6;
        for (let k = 0; k < 6; k++) {
          ctx.fillStyle = k % 2 === 0 ? "#e0242b" : "#ffffff";
          ctx.fillRect(P.x - aw / 2, aTop + k * seg, aw, seg + 0.3);
        }
      }
      ctx.restore();
      return { netTopY: top, netH };
    },

    /* ---------- players ---------- */
    // pose: {crouch 0..1, jump 0..1 (height fraction), arms: ready|up|dig|spike|celebrate|serve, lean}
    drawPlayer(ctx, u, v, team, pose, num, hero) {
      const R = this.R;
      const P = this.project(u, v);
      const H = R * 0.32 * P.s * (hero ? 1.08 : 1);
      const T = TEAM[team];
      const jump = (pose.jump || 0) * H * 0.55;
      const crouch = pose.crouch || 0;
      const x = P.x, gy = P.y;
      // ground shadow (lower-right of the light)
      ctx.save();
      const shr = H * (0.30 - 0.08 * (pose.jump || 0));
      ctx.fillStyle = "rgba(40,20,5," + (0.34 - 0.14 * (pose.jump || 0)).toFixed(3) + ")";
      ctx.beginPath(); ctx.ellipse(x + H * 0.10 + jump * 0.2, gy + H * 0.03, shr, shr * 0.30, 0, 0, TAU); ctx.fill();
      ctx.restore();

      const y = gy - jump;
      const hipY = y - H * (0.46 - 0.16 * crouch);
      const shY = hipY - H * (0.30 - 0.05 * crouch);
      const headR = H * 0.105;
      const headY = shY - headR * 1.25;
      const legW = H * 0.075, armW = H * 0.06;
      const skin = T.skin;
      const back = team === "home"; // near team seen from behind

      ctx.save();
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      // legs
      const spread = H * (0.09 + 0.08 * crouch);
      const kneeY = (hipY + y) / 2 + H * 0.02 * crouch;
      for (const sd of [-1, 1]) {
        const fx = x + sd * spread * 1.25, fy = y - (pose.jump ? H * 0.05 * pose.jump * (sd > 0 ? 1 : 0.3) : 0);
        const kx = x + sd * spread * (1.1 + crouch * 0.5);
        ctx.strokeStyle = skin; ctx.lineWidth = legW;
        ctx.beginPath(); ctx.moveTo(x + sd * spread * 0.4, hipY); ctx.lineTo(kx, kneeY); ctx.lineTo(fx, fy - H * 0.02); ctx.stroke();
        // knee pad
        ctx.fillStyle = team === "home" ? "#1b1f2a" : "#f4f4f0";
        ctx.beginPath(); ctx.arc(kx, kneeY, legW * 0.72, 0, TAU); ctx.fill();
        // shoe
        ctx.fillStyle = "#f7f7f5";
        ctx.beginPath(); ctx.ellipse(fx + sd * H * 0.02, fy - H * 0.005, legW * 0.95, legW * 0.5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = team === "home" ? T.jersey : T.trim; ctx.lineWidth = Math.max(0.6, legW * 0.18);
        ctx.beginPath(); ctx.moveTo(fx - legW * 0.6, fy + legW * 0.25); ctx.lineTo(fx + legW * 0.8, fy + legW * 0.25); ctx.stroke();
      }
      // shorts
      ctx.fillStyle = T.shorts;
      ctx.beginPath();
      ctx.moveTo(x - H * 0.13, hipY - H * 0.06);
      ctx.lineTo(x + H * 0.13, hipY - H * 0.06);
      ctx.lineTo(x + H * 0.15, hipY + H * 0.07);
      ctx.lineTo(x + H * 0.02, hipY + H * 0.06);
      ctx.lineTo(x, hipY + H * 0.01);
      ctx.lineTo(x - H * 0.02, hipY + H * 0.06);
      ctx.lineTo(x - H * 0.15, hipY + H * 0.07);
      ctx.closePath(); ctx.fill();

      // arms
      const arms = pose.arms || "ready";
      const shW = H * 0.15;
      const armPath = (sd) => {
        const sx = x + sd * shW, sy = shY + H * 0.03;
        let ex, ey, hx, hy;
        if (arms === "up" || arms === "celebrate") { ex = sx + sd * H * 0.10; ey = sy - H * 0.16; hx = sx + sd * H * 0.08; hy = sy - H * 0.36; }
        else if (arms === "dig") { ex = sx + sd * H * 0.02; ey = sy + H * 0.16; hx = x + sd * H * 0.03; hy = sy + H * 0.30; }
        else if (arms === "spike") {
          if (sd === (pose.hitSide || 1)) { ex = sx + sd * H * 0.08; ey = sy - H * 0.22; hx = sx + sd * H * 0.02; hy = sy - H * 0.42; }
          else { ex = sx + sd * H * 0.16; ey = sy - H * 0.06; hx = sx + sd * H * 0.24; hy = sy - H * 0.16; }
        } else if (arms === "serve") {
          if (sd === 1) { ex = sx + H * 0.12; ey = sy - H * 0.12; hx = sx + H * 0.10; hy = sy - H * 0.34; }
          else { ex = sx - H * 0.16; ey = sy + H * 0.04; hx = sx - H * 0.30; hy = sy + H * 0.02; }
        } else { ex = sx + sd * H * 0.10; ey = sy + H * 0.12; hx = sx + sd * H * 0.06; hy = sy + H * 0.24; }
        return { sx, sy, ex, ey, hx, hy };
      };
      const drawArm = (sd) => {
        const a = armPath(sd);
        ctx.strokeStyle = skin; ctx.lineWidth = armW;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(a.ex, a.ey); ctx.lineTo(a.hx, a.hy); ctx.stroke();
        // sleeve cap
        ctx.strokeStyle = T.jersey; ctx.lineWidth = armW * 1.25;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(lerp(a.sx, a.ex, 0.45), lerp(a.sy, a.ey, 0.45)); ctx.stroke();
      };
      drawArm(-1);
      // torso
      const tg = ctx.createLinearGradient(x - shW, 0, x + shW, 0);
      tg.addColorStop(0, T.jersey); tg.addColorStop(0.55, T.jersey); tg.addColorStop(1, T.jerseyDark);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(x - shW, shY);
      ctx.quadraticCurveTo(x, shY - H * 0.04, x + shW, shY);
      ctx.lineTo(x + H * 0.125, hipY - H * 0.04);
      ctx.lineTo(x - H * 0.125, hipY - H * 0.04);
      ctx.closePath(); ctx.fill();
      // trim
      ctx.strokeStyle = T.trim; ctx.lineWidth = Math.max(0.8, H * 0.018);
      ctx.beginPath(); ctx.moveTo(x - H * 0.125, hipY - H * 0.055); ctx.lineTo(x + H * 0.125, hipY - H * 0.055); ctx.stroke();
      if (back) {
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 " + (H * 0.17).toFixed(1) + "px 'Archivo Black', 'Arial Black', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(num), x, (shY + hipY) / 2 + H * 0.01);
      } else {
        ctx.fillStyle = T.trim;
        ctx.font = "800 " + (H * 0.13).toFixed(1) + "px 'Archivo Black', 'Arial Black', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(num), x, (shY + hipY) / 2 + H * 0.02);
      }
      drawArm(1);
      // neck
      ctx.strokeStyle = skin; ctx.lineWidth = armW * 0.9;
      ctx.beginPath(); ctx.moveTo(x, shY); ctx.lineTo(x, headY + headR * 0.6); ctx.stroke();
      // ponytail (behind head for far team, visible swinging for near team)
      const swing = Math.sin((pose.t || 0) * 5 + num) * H * 0.03 + (pose.jump || 0) * H * 0.05;
      ctx.strokeStyle = T.hair; ctx.lineWidth = headR * 0.75;
      ctx.beginPath();
      ctx.moveTo(x + headR * 0.2, headY - headR * 0.4);
      ctx.quadraticCurveTo(x + headR * 1.6, headY + headR * 0.2 - swing, x + headR * 1.3 + swing, headY + headR * 2.3 - (pose.jump || 0) * H * 0.12);
      ctx.stroke();
      // head
      ctx.fillStyle = skin;
      ctx.beginPath(); ctx.arc(x, headY, headR, 0, TAU); ctx.fill();
      // hair
      ctx.fillStyle = T.hair;
      ctx.beginPath(); ctx.arc(x, headY - headR * 0.08, headR * 1.02, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
      if (back) {
        ctx.beginPath(); ctx.arc(x, headY, headR * 1.0, Math.PI * 1.05, Math.PI * 1.95); ctx.lineTo(x + headR * 0.9, headY + headR * 0.55); ctx.quadraticCurveTo(x, headY + headR * 0.9, x - headR * 0.9, headY + headR * 0.55); ctx.closePath(); ctx.fill();
      } else {
        // face hints
        ctx.fillStyle = "rgba(40,20,10,.75)";
        ctx.beginPath(); ctx.arc(x - headR * 0.35, headY + headR * 0.1, headR * 0.11, 0, TAU); ctx.arc(x + headR * 0.35, headY + headR * 0.1, headR * 0.11, 0, TAU); ctx.fill();
      }
      // hair tie
      ctx.fillStyle = T.trim;
      ctx.beginPath(); ctx.arc(x + headR * 0.75, headY - headR * 0.35, headR * 0.22, 0, TAU); ctx.fill();
      if (hero) {
        // captain band on the hero's arm
        ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = armW * 0.5;
        const a = armPath(-1);
        ctx.beginPath(); ctx.moveTo(lerp(a.sx, a.ex, 0.55) - armW * 0.6, lerp(a.sy, a.ey, 0.55)); ctx.lineTo(lerp(a.sx, a.ex, 0.55) + armW * 0.6, lerp(a.sy, a.ey, 0.55)); ctx.stroke();
      }
      ctx.restore();
    },

    /* ---------- ball ---------- */
    drawBall(ctx, x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.05);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.7, "#eef1f5"); g.addColorStop(1, "#b9c1cc");
      ctx.fillStyle = g; ctx.fillRect(-r, -r, 2 * r, 2 * r);
      // panel swirls: blue and yellow curved panels
      const panel = (ang, color) => {
        ctx.save(); ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(-r * 0.15, -r * 1.05);
        ctx.bezierCurveTo(r * 0.55, -r * 0.7, r * 0.35, r * 0.2, r * 0.95, r * 0.55);
        ctx.lineTo(r * 1.1, r * 0.1);
        ctx.bezierCurveTo(r * 0.6, -r * 0.1, r * 0.75, -r * 0.75, r * 0.25, -r * 1.1);
        ctx.closePath();
        ctx.fillStyle = color; ctx.fill();
        ctx.restore();
      };
      panel(0, "#1f5fd1"); panel(TAU / 3, "#f5c832"); panel((2 * TAU) / 3, "#1f5fd1");
      panel(Math.PI, "#f5c832"); panel(Math.PI + TAU / 3, "#1f5fd1");
      // seams
      ctx.strokeStyle = "rgba(40,50,70,.45)"; ctx.lineWidth = Math.max(0.5, r * 0.06);
      for (let k = 0; k < 3; k++) {
        ctx.save(); ctx.rotate((k * TAU) / 3);
        ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.45, 0, 0, r); ctx.stroke();
        ctx.restore();
      }
      // shading
      const sh = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.2, r * 0.2, r * 0.25, r * 1.2);
      sh.addColorStop(0, "rgba(255,255,255,.25)"); sh.addColorStop(0.6, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,20,.35)");
      ctx.fillStyle = sh; ctx.fillRect(-r, -r, 2 * r, 2 * r);
      ctx.restore();
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.strokeStyle = "rgba(30,40,60,.55)"; ctx.lineWidth = Math.max(0.6, r * 0.07); ctx.stroke();
    },

    /* ---------- rally choreography ---------- */
    // Returns ball state and player poses at time within the minute.
    choreograph(tsec, minuteIndex) {
      const sc = scoreFor(minuteIndex);          // score before this minute's point
      const upcoming = winnerOf(minuteIndex, sc.home, sc.away); // who wins the rally ending this minute
      const players = {
        home: [
          { role: "hero", u: -0.42, v: 0.36, num: 7 },
          { role: "setter", u: 0.22, v: 0.40, num: 3 },
          { role: "libero", u: 0.30, v: 0.12, num: 1 },
        ],
        away: [
          { role: "hero", u: 0.42, v: 0.64, num: 10 },
          { role: "setter", u: -0.20, v: 0.60, num: 5 },
          { role: "libero", u: -0.28, v: 0.88, num: 2 },
        ],
      };
      const poses = {};
      for (const tm of ["home", "away"]) for (const p of players[tm]) poses[tm + p.role] = { arms: "ready", crouch: 0.15, jump: 0, t: tsec };

      // contact points: {t, team, role, kind}
      // Build rally segments across 0..56, then finale 56..60.
      const segs = [];
      const period = 7.0; // one full exchange: A spike -> B dig -> B set -> B spike -> A dig -> A set -> (A spike)
      const startSide = minuteIndex % 2 === 0 ? "away" : "home";
      const other = (s) => (s === "home" ? "away" : "home");
      // positions
      const spot = (team, role) => {
        const p = players[team].find((q) => q.role === role);
        return { u: p.u, v: p.v };
      };
      const contactH = { serve: 0.9, dig: 0.45, set: 1.25, spike: 1.75 };
      let t0 = 0;
      let side = startSide; // side currently attacking (the side that will spike next)
      // serve at start
      const serveFrom = spot(side, "libero");
      let prev = { t: 0, u: serveFrom.u, v: team_back(side), h: 1.0, kind: "serve", team: side, role: "libero" };
      segs.push(prev);
      let guard = 0;
      while (prev.t < 56 && guard++ < 40) {
        const recv = other(prev.team);
        // dig by receiver libero
        const dSpot = spot(recv, "libero");
        const dig = { t: prev.t + 1.5, u: dSpot.u, v: dSpot.v, h: contactH.dig, kind: "dig", team: recv, role: "libero", peak: 1.3 };
        // set by receiver setter
        const sSpot = spot(recv, "setter");
        const set = { t: dig.t + 1.2, u: sSpot.u * 0.8, v: recv === "home" ? 0.43 : 0.57, h: contactH.set, kind: "set", team: recv, role: "setter", peak: 1.9 };
        // spike by receiver hero
        const hSpot = spot(recv, "hero");
        const spike = { t: set.t + 1.3, u: hSpot.u, v: recv === "home" ? 0.44 : 0.56, h: contactH.spike, kind: "spike", team: recv, role: "hero", peak: 2.2 };
        segs.push(dig, set, spike);
        prev = spike;
      }
      void t0; void period; void side;
      // finale: at 56 the last spike is dug? Simpler: from last contact before 56, the losing side's spike is set up and the winner spikes at ~57.6 landing at ~58.4.
      // Trim segments to those before 55.2, then append finale.
      const kept = segs.filter((c) => c.t <= 55.0);
      const lastKept = kept[kept.length - 1];
      const loser = other(upcoming);
      // loser digs the previous ball
      const fd = spot(loser, "libero");
      const fdig = { t: Math.max(lastKept.t + 1.0, 55.6), u: fd.u, v: fd.v, h: 0.45, kind: "dig", team: loser, role: "libero", peak: 1.0 };
      if (fdig.t > 56.3) fdig.t = 56.3;
      const fset = { t: 56.9, u: spot(upcoming, "setter").u * 0.8, v: upcoming === "home" ? 0.43 : 0.57, h: 1.3, kind: "set", team: upcoming, role: "setter", peak: 2.0 };
      const fspike = { t: 57.9, u: spot(upcoming, "hero").u, v: upcoming === "home" ? 0.44 : 0.56, h: 1.85, kind: "wspike", team: upcoming, role: "hero", peak: 2.4 };
      const land = { t: 58.6, u: -spot(loser, "libero").u * 0.6 + 0.1, v: loser === "home" ? 0.22 : 0.78, h: 0.0, kind: "land", team: loser, role: null, peak: 0.0 };
      const dead = { t: 60.0, u: land.u + 0.08, v: land.v + (loser === "home" ? -0.06 : 0.06), h: 0.0, kind: "dead", team: loser, role: null, peak: 0.35 };
      const all = kept.concat([fdig, fset, fspike, land, dead]);
      // ensure monotonic times
      for (let i = 1; i < all.length; i++) if (all[i].t <= all[i - 1].t) all[i].t = all[i - 1].t + 0.3;

      // find segment
      let i = 0;
      while (i < all.length - 2 && tsec >= all[i + 1].t) i++;
      const a = all[i], b = all[i + 1];
      const p = clamp((tsec - a.t) / (b.t - a.t), 0, 1);
      let ball;
      if (a.kind === "land" || a.kind === "dead") {
        // bounce after landing
        const bp = p;
        ball = { u: lerp(a.u, b.u, bp), v: lerp(a.v, b.v, bp), h: Math.abs(Math.sin(bp * Math.PI * 1.0)) * (a.kind === "land" ? 0.45 : 0.2) * (1 - bp) , landed: true };
      } else {
        const peak = b.peak || 1.2;
        const hgt = lerp(a.h, b.h, p) + 4 * Math.max(0, peak - Math.max(a.h, b.h)) * p * (1 - p) * 0.9 + (b.kind === "spike" || b.kind === "wspike" ? 0 : 0);
        let uu = lerp(a.u, b.u, p), vv = lerp(a.v, b.v, p);
        if (b.kind === "spike" || b.kind === "wspike") {
          // spikes travel fast and flat: ease-in
        }
        ball = { u: uu, v: vv, h: hgt };
      }
      ball.rot = tsec * 3.2;
      ball.cross = (a.v - 0.5) * (b.v - 0.5) < 0 ? Math.abs(p - 0.5) : 9;

      // poses: react near contacts
      for (const c of all) {
        if (!c.role) continue;
        const dt = tsec - c.t;
        const key = c.team + c.role;
        const ps = poses[key];
        if (!ps) continue;
        if (c.kind === "dig" && dt > -0.6 && dt < 0.5) {
          const k = 1 - Math.abs(dt + 0.05) / 0.6;
          ps.crouch = Math.max(ps.crouch, 0.3 + 0.7 * clamp(k, 0, 1));
          ps.arms = "dig";
        } else if (c.kind === "set" && dt > -0.5 && dt < 0.4) {
          ps.arms = "up"; ps.crouch = 0.25;
        } else if ((c.kind === "spike" || c.kind === "wspike" || c.kind === "serve") && dt > -0.7 && dt < 0.45) {
          const k = clamp(1 - Math.abs(dt + 0.1) / 0.65, 0, 1);
          ps.jump = Math.max(ps.jump, Math.sin(k * Math.PI / 2) * (c.kind === "wspike" ? 1.25 : 1));
          ps.arms = dt > -0.35 ? (c.kind === "serve" ? "serve" : "spike") : "up";
          ps.crouch = dt < -0.45 ? 0.6 : 0.05;
        }
      }
      // block: opposing hero jumps with a spike
      for (const c of all) {
        if (c.kind !== "spike" && c.kind !== "wspike") continue;
        const dt = tsec - c.t;
        if (dt > -0.5 && dt < 0.4 && c.kind === "spike") {
          const blk = poses[other(c.team) + "hero"];
          if (blk.arms === "ready") { blk.jump = Math.max(blk.jump, clamp(1 - Math.abs(dt + 0.05) / 0.5, 0, 1) * 0.8); blk.arms = "up"; }
        }
      }
      // celebration after landing
      let celebrate = null;
      if (tsec >= 58.7) {
        celebrate = upcoming;
        for (const p of players[upcoming]) { const ps = poses[upcoming + p.role]; ps.arms = "celebrate"; ps.crouch = 0; ps.jump = 0.12 * Math.abs(Math.sin((tsec - 58.7) * 6)); }
        for (const p of players[loser]) { const ps = poses[loser + p.role]; ps.arms = "ready"; ps.crouch = 0.35; }
      }
      // move players slightly toward ball when it's on their side (subtle)
      return { ball, poses, players, celebrate, upcoming, land, landed: tsec >= land.t, sinceLand: tsec - land.t, all };
    },

    /* ---------- frame ---------- */
    update(t) {
      this.lastT = t;
      if (!this.w || !this.h) return;
      this.geom();
      this.renderBase();
      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { cx, cy, R, Ri } = this;
      const sec = t.s + (t.ms || 0) / 1000;
      const minuteIndex = t.h * 60 + t.m;
      const ch = this.choreograph(sec, minuteIndex);

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.clip();

      // net bounce shortly after the ball crosses the net plane
      let bounce = 0;
      for (const c of ch.all) {
        // crossing time approx midpoint between contacts on opposite sides
      }
      const ball = ch.ball;
      // compute crossing: scan segments
      for (let i = 0; i < ch.all.length - 1; i++) {
        const a = ch.all[i], b = ch.all[i + 1];
        if ((a.v - 0.5) * (b.v - 0.5) < 0) {
          const f = (0.5 - a.v) / (b.v - a.v);
          const tc = lerp(a.t, b.t, f);
          const dt = sec - tc;
          if (dt >= 0 && dt < 0.6) bounce = Math.max(bounce, Math.sin((dt / 0.6) * Math.PI * 3) * (1 - dt / 0.6));
        }
      }

      // far team (away)
      const drawTeam = (tm) => {
        const list = ch.players[tm].slice().sort((p, q) => q.v - p.v);
        for (const p of list) this.drawPlayer(ctx, p.u, p.v, tm, ch.poses[tm + p.role], p.num, p.role === "hero");
      };
      drawTeam("away");

      // ball shadow + ball, if ball is on far side draw before net? Draw net, then near team, then ball always on top for visibility.
      const bp = this.project(ball.u, ball.v);
      const br = R * 0.046 * bp.s;
      const ballY = bp.y - ball.h * R * 0.11 * bp.s;
      const drawBallShadow = () => {
        ctx.save();
        const k = clamp(ball.h / 2, 0, 1);
        ctx.fillStyle = "rgba(40,20,5," + (0.38 - 0.22 * k).toFixed(3) + ")";
        ctx.beginPath(); ctx.ellipse(bp.x + br * 0.6, bp.y + br * 0.2, br * (1.0 - 0.3 * k), br * (0.38 - 0.1 * k), 0, 0, TAU); ctx.fill();
        ctx.restore();
      };
      drawBallShadow();
      this.paintNet(ctx, bounce);
      drawTeam("home");

      // impact ring
      if (ch.landed && ch.sinceLand < 0.9) {
        const lp = this.project(ch.land.u, ch.land.v);
        const k = ch.sinceLand / 0.9;
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255," + (0.9 * (1 - k)).toFixed(3) + ")";
        ctx.lineWidth = Math.max(1, R * 0.008 * (1 - k));
        ctx.beginPath(); ctx.ellipse(lp.x, lp.y, R * (0.02 + 0.12 * easeOut(k)) * lp.s, R * (0.008 + 0.045 * easeOut(k)) * lp.s, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "rgba(255,220,120," + (0.7 * (1 - k)).toFixed(3) + ")";
        ctx.beginPath(); ctx.ellipse(lp.x, lp.y, R * (0.01 + 0.07 * easeOut(k)) * lp.s, R * (0.004 + 0.026 * easeOut(k)) * lp.s, 0, 0, TAU); ctx.stroke();
        // dust pops
        for (let d = 0; d < 7; d++) {
          const ang = -Math.PI + (d / 6) * Math.PI + (hash(d) - 0.5) * 0.3;
          const dist = R * 0.08 * easeOut(k) * (0.6 + hash(d + 9) * 0.6);
          ctx.fillStyle = "rgba(255,244,220," + (0.8 * (1 - k)).toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(lp.x + Math.cos(ang) * dist, lp.y + Math.sin(ang) * dist * 0.6 - R * 0.02 * k, R * 0.008 * (1 - k * 0.5), 0, TAU); ctx.fill();
        }
        ctx.restore();
      }

      this.drawBall(ctx, bp.x, ballY, br, ball.rot);

      // scoreboard
      this.paintScoreboard(ctx, t, minuteIndex, ch);

      ctx.restore();

      this.paintHands(ctx, t);
    },

    paintScoreboard(ctx, t, minuteIndex, ch) {
      const { cx, cy, R } = this;
      const sec = t.s + (t.ms || 0) / 1000;
      const done = minuteIndex; // rallies completed before this minute
      let sc = scoreFor(done);
      let home = sc.home, away = sc.away, set = sc.set;
      let setLabel = "SET " + set;
      // show finished set score for first 3 s after a set ends
      if (sc.setEnded && sec < 3.0) {
        home = sc.setEnded.home; away = sc.setEnded.away; set = sc.setEnded.set;
        setLabel = "SET " + set + " · " + (sc.setEnded.winner === "home" ? "HOME" : "AWAY");
      }
      const flashTeam = sec < 2.2 && sc.last ? sc.last : null;
      const flashK = flashTeam ? 0.5 + 0.5 * Math.cos(sec * Math.PI * 3) : 0;

      const bw = R * 0.50, bh = R * 0.125;
      const bx = cx - bw / 2, by = cy - R * 0.735;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.5)"; ctx.shadowBlur = R * 0.02; ctx.shadowOffsetX = R * 0.008; ctx.shadowOffsetY = R * 0.012;
      roundRect(ctx, bx, by, bw, bh, bh * 0.22);
      const sg = ctx.createLinearGradient(0, by, 0, by + bh);
      sg.addColorStop(0, "#2a3140"); sg.addColorStop(0.15, "#0c0f16"); sg.addColorStop(1, "#05070b");
      ctx.fillStyle = sg; ctx.fill();
      ctx.restore();
      roundRect(ctx, bx, by, bw, bh, bh * 0.22);
      ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "#c9a24a"; ctx.stroke();

      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const midY = by + bh * 0.60;
      // set label
      ctx.font = "700 " + (bh * 0.24).toFixed(1) + "px 'Inter', system-ui, sans-serif";
      ctx.fillStyle = "#f2c43a";
      ctx.fillText(setLabel + "   SETS " + sc.hs + "–" + sc.as, cx, by + bh * 0.22);

      const numFont = "800 " + (bh * 0.50).toFixed(1) + "px 'Archivo Black', 'Arial Black', sans-serif";
      const labFont = "800 " + (bh * 0.24).toFixed(1) + "px 'Inter', system-ui, sans-serif";
      // HOME label + score
      ctx.font = labFont; ctx.fillStyle = TEAM.home.accent; ctx.textAlign = "left";
      ctx.fillText("HOME", bx + bw * 0.05, midY);
      ctx.font = labFont; ctx.fillStyle = TEAM.away.accent; ctx.textAlign = "right";
      ctx.fillText("AWAY", bx + bw * 0.95, midY);
      ctx.font = numFont; ctx.textAlign = "center";
      const hx = cx - bw * 0.13, ax = cx + bw * 0.13;
      const drawScore = (val, x, team) => {
        const fl = flashTeam === team;
        ctx.save();
        if (fl) {
          ctx.shadowColor = TEAM[team].accent; ctx.shadowBlur = R * 0.04 * (0.4 + flashK);
          ctx.fillStyle = flashK > 0.5 ? "#ffffff" : "#ffe08a";
        } else ctx.fillStyle = "#ffe9a8";
        const scale = fl ? 1 + 0.18 * flashK : 1;
        ctx.translate(x, midY); ctx.scale(scale, scale);
        ctx.fillText(String(val), 0, 0);
        ctx.restore();
      };
      drawScore(home, hx, "home");
      drawScore(away, ax, "away");
      ctx.fillStyle = "rgba(255,255,255,.7)"; ctx.font = numFont;
      ctx.fillText(":", cx, midY - bh * 0.02);

      // +1 floating badge during celebration and just after the minute flips
      let badgeTeam = null, bk = 0;
      if (sec >= 58.7) { badgeTeam = ch.upcoming; bk = clamp((sec - 58.7) / 0.3, 0, 1); }
      else if (sec < 1.6 && sc.last) { badgeTeam = sc.last; bk = 1 - sec / 1.6; }
      if (badgeTeam) {
        const rise = sec >= 58.7 ? (sec - 58.7) * R * 0.02 : (1.6 - sec) * 0 + sec * R * 0.03;
        const px = badgeTeam === "home" ? hx : ax;
        const py = by + bh + R * 0.045 - rise;
        ctx.save();
        ctx.globalAlpha = clamp(bk, 0, 1);
        ctx.font = "800 " + (R * 0.06).toFixed(1) + "px 'Archivo Black', 'Arial Black', sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = R * 0.012; ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineJoin = "round";
        ctx.strokeText("+1", px, py);
        ctx.fillStyle = badgeTeam === "home" ? "#ff7a66" : "#7ea0ff";
        ctx.fillText("+1", px, py);
        ctx.restore();
      }
      this.canvas.dataset.score = "SET " + set + " HOME " + home + " AWAY " + away;
    },

    paintHands(ctx, t) {
      const { cx, cy, R, dpr } = this;
      const sec = t.s + (t.ms || 0) / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      const k = R / 470;
      const shadow = (dist, blur, alpha) => {
        ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
        ctx.shadowBlur = blur * k * dpr;
        ctx.shadowOffsetX = dist * 0.7314 * k * dpr;
        ctx.shadowOffsetY = dist * 0.6820 * k * dpr;
      };
      const noShadow = () => { ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };

      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(hr * 30 * Math.PI / 180);
      shadow(8, 3.2, 0.5);
      hand(ctx, R * 0.50, R * 0.14, R * 0.034, R * 0.018);
      ctx.fillStyle = "#f8f9fb"; ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.007); ctx.strokeStyle = "#141a26"; ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(min * 6 * Math.PI / 180);
      shadow(13, 5.0, 0.48);
      hand(ctx, R * 0.74, R * 0.16, R * 0.026, R * 0.012);
      ctx.fillStyle = "#f8f9fb"; ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "#141a26"; ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(sec * 6 * Math.PI / 180);
      shadow(22, 8.5, 0.42);
      ctx.beginPath();
      ctx.moveTo(-R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.0035, -R * 0.86);
      ctx.lineTo(-R * 0.0035, -R * 0.86);
      ctx.closePath();
      ctx.fillStyle = "#ff3b30"; ctx.fill();
      ctx.beginPath(); ctx.arc(0, R * 0.13, R * 0.028, 0, TAU); ctx.lineWidth = R * 0.012; ctx.strokeStyle = "#ff3b30"; ctx.stroke();
      noShadow();
      ctx.restore();

      ctx.save();
      shadow(4, 2.2, 0.5);
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.046, 0, TAU); ctx.fillStyle = "#c9a24a"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(cx - R * 0.016, cy - R * 0.018, R * 0.004, cx, cy, R * 0.038);
      cap.addColorStop(0, "#ffffff"); cap.addColorStop(0.45, "#cfd5dc"); cap.addColorStop(1, "#5c646e");
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.036, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.011, 0, TAU); ctx.fillStyle = "#1b1f27"; ctx.fill();
      ctx.restore();
    },
  };

  function team_back(side) { return side === "home" ? 0.06 : 0.95; }

  function hand(ctx, len, tail, wBase, wTip) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(wTip, -len * 0.9);
    ctx.lineTo(wBase, -len * 0.08);
    ctx.lineTo(wBase * 0.8, tail);
    ctx.lineTo(-wBase * 0.8, tail);
    ctx.lineTo(-wBase, -len * 0.08);
    ctx.lineTo(-wTip, -len * 0.9);
    ctx.closePath();
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  window.CLOCK_FACES.push(volleyball);
})();
