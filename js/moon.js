/* Clock Studio — Big Moon watch face (100% offline).
   A big, realistic Moon (NASA LRO near-side photo, bundled offline, upscaled with high-quality
   resampling and subtle sharpening/contrast) fills most of the round dial against deep black space
   with a few faint crisp point stars. The Moon shows its correct live phase for the active clock
   Date: the same Meeus elongation / illuminated-fraction calculation as the Solar System face.
   The terminator is computed per pixel on the sphere with a soft penumbral edge; waxing phases are
   lit on the right, waning on the left (Northern-hemisphere view), and the dark side keeps a very
   faint earthshine so the whole disc stays visible. A small readout near 6 o'clock shows the phase
   name, illuminated percentage and moon age. Bold classic silver/luminous hands with dark outlines
   and lower-right drop shadows sit in front, inside a thin silver ring with 1–12 numerals and
   60 minute ticks that carry dark halos so they stay legible over bright and dark lunar terrain. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const BG = "#020306";
  const MOON_PHOTO_SRC = "./assets/moon-nearside.webp";
  const SYNODIC = 29.530588853;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (v, m) => ((v % m) + m) % m;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------------- astronomy (same as js/solarsystem.js) ---------------- */
  function julianDay(date) { return date.getTime() / 86400000 + 2440587.5; }

  // Moon geocentric ecliptic longitude/latitude (Meeus, Astronomical Algorithms ch. 47, truncated series).
  function moonPosition(T) {
    const Lp = mod(218.3164477 + 481267.88123421 * T, 360);
    const D = mod(297.8501921 + 445267.1114034 * T, 360);
    const M = mod(357.5291092 + 35999.0502909 * T, 360);
    const Mp = mod(134.9633964 + 477198.8675055 * T, 360);
    const F = mod(93.2720950 + 483202.0175233 * T, 360);
    const r = RAD;
    const lon = Lp
      + 6.288774 * Math.sin(Mp * r) + 1.274027 * Math.sin((2 * D - Mp) * r) + 0.658314 * Math.sin(2 * D * r)
      + 0.213618 * Math.sin(2 * Mp * r) - 0.185116 * Math.sin(M * r) - 0.114332 * Math.sin(2 * F * r)
      + 0.058793 * Math.sin((2 * D - 2 * Mp) * r) + 0.057066 * Math.sin((2 * D - M - Mp) * r) + 0.053322 * Math.sin((2 * D + Mp) * r)
      + 0.045758 * Math.sin((2 * D - M) * r) - 0.040923 * Math.sin((M - Mp) * r) - 0.034720 * Math.sin(D * r)
      - 0.030383 * Math.sin((M + Mp) * r) + 0.015327 * Math.sin((2 * D - 2 * F) * r) - 0.012528 * Math.sin((Mp + 2 * F) * r)
      + 0.010980 * Math.sin((Mp - 2 * F) * r) + 0.010675 * Math.sin((4 * D - Mp) * r) + 0.010034 * Math.sin(3 * Mp * r)
      + 0.008548 * Math.sin((4 * D - 2 * Mp) * r);
    const lat = 5.128122 * Math.sin(F * r) + 0.280602 * Math.sin((Mp + F) * r) + 0.277693 * Math.sin((Mp - F) * r)
      + 0.173237 * Math.sin((2 * D - F) * r) + 0.055413 * Math.sin((2 * D - Mp + F) * r) + 0.046271 * Math.sin((2 * D - Mp - F) * r)
      + 0.032573 * Math.sin((2 * D + F) * r) + 0.017198 * Math.sin((2 * Mp + F) * r) + 0.009266 * Math.sin((2 * D + Mp - F) * r)
      + 0.008822 * Math.sin((2 * Mp - F) * r);
    return { lon: mod(lon, 360), lat, D, Mp };
  }

  // Apparent geocentric ecliptic longitude of the Sun (Meeus ch. 25, low precision).
  function sunLongitude(T) {
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
      + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const omega = (125.04 - 1934.136 * T) * RAD;
    return mod(L0 + C - 0.00569 - 0.00478 * Math.sin(omega), 360);
  }

  function phaseName(elong) {
    const e = mod(elong, 360);
    if (e < 6 || e >= 354) return "NEW MOON";
    if (e < 84) return "WAXING CRESCENT";
    if (e < 96) return "FIRST QUARTER";
    if (e < 174) return "WAXING GIBBOUS";
    if (e < 186) return "FULL MOON";
    if (e < 264) return "WANING GIBBOUS";
    if (e < 276) return "LAST QUARTER";
    return "WANING CRESCENT";
  }

  function moonPhase(date) {
    const JD = julianDay(date);
    const T = (JD - 2451545.0) / 36525.0;
    const moon = moonPosition(T);
    const sunLon = sunLongitude(T);
    const elong = mod(moon.lon - sunLon, 360); // 0 new, 90 first quarter, 180 full, 270 last quarter
    const psi = Math.acos(clamp(Math.cos(moon.lat * RAD) * Math.cos(elong * RAD), -1, 1));
    const illum = (1 + Math.cos(Math.PI - psi)) / 2;
    return { jd: JD, elong, illum, waxing: elong < 180, phase: phaseName(elong), age: elong / 360 * SYNODIC };
  }

  /* ---------------- Moon photo ---------------- */
  let moonPhoto = null, moonPhotoState = "idle", moonPhotoWaiters = [];
  function loadMoonPhoto(cb) {
    if (moonPhotoState === "ready" || moonPhotoState === "error") { if (cb) cb(); return; }
    if (cb) moonPhotoWaiters.push(cb);
    if (moonPhotoState === "loading" || typeof Image === "undefined") return;
    moonPhotoState = "loading";
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || 512; c.height = img.naturalHeight || 512;
      c.getContext("2d").drawImage(img, 0, 0);
      moonPhoto = c; moonPhotoState = "ready";
      const w = moonPhotoWaiters; moonPhotoWaiters = []; w.forEach((f) => f());
    };
    img.onerror = () => { moonPhotoState = "error"; const w = moonPhotoWaiters; moonPhotoWaiters = []; w.forEach((f) => f()); };
    img.src = MOON_PHOTO_SRC;
  }

  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }

  // High-quality upscale: successive ~1.6x steps with high-quality smoothing, then a subtle
  // unsharp mask and contrast lift so craters and maria stay crisp when the Moon is large.
  function buildMoonTexture(size) {
    const out = makeCanvas(size, size);
    const g = out.getContext("2d");
    if (!moonPhoto) {
      // fallback: plain grey disc with a few soft maria
      const grd = g.createRadialGradient(size * 0.4, size * 0.38, size * 0.05, size * 0.5, size * 0.5, size * 0.5);
      grd.addColorStop(0, "#d5d6d8"); grd.addColorStop(1, "#8d9096");
      g.fillStyle = grd; g.fillRect(0, 0, size, size);
      g.fillStyle = "rgba(70,72,80,0.45)";
      [[0.40, 0.36, 0.13], [0.60, 0.33, 0.10], [0.33, 0.52, 0.11], [0.66, 0.55, 0.08]].forEach((m) => {
        g.beginPath(); g.arc(m[0] * size, m[1] * size, m[2] * size, 0, TAU); g.fill();
      });
      return out;
    }
    let cur = moonPhoto;
    let cw = cur.width;
    while (cw * 1.6 < size) {
      const nw = Math.round(cw * 1.6);
      const c = makeCanvas(nw, nw), cg = c.getContext("2d");
      cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = "high";
      cg.drawImage(cur, 0, 0, nw, nw);
      cur = c; cw = nw;
    }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(cur, 0, 0, size, size);

    // unsharp mask (3x3 blur) + gentle contrast
    const img = g.getImageData(0, 0, size, size), d = img.data;
    const n = size * size;
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i++) lum[i] = d[i * 4];
    const blur = new Float32Array(n);
    for (let y = 0; y < size; y++) {
      const y0 = Math.max(0, y - 1), y1 = Math.min(size - 1, y + 1);
      for (let x = 0; x < size; x++) {
        const x0 = Math.max(0, x - 1), x1 = Math.min(size - 1, x + 1);
        let s = 0;
        for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) s += lum[yy * size + xx];
        blur[y * size + x] = s / ((y1 - y0 + 1) * (x1 - x0 + 1));
      }
    }
    const amount = 0.85, contrast = 1.12;
    for (let i = 0; i < n; i++) {
      let v = lum[i] + amount * (lum[i] - blur[i]);
      v = (v - 118) * contrast + 118;
      v = clamp(v, 0, 255);
      const k = i * 4;
      // keep the photo's slight colour neutrality
      const r0 = d[k], gg = d[k + 1], b0 = d[k + 2];
      const base = Math.max(1, r0);
      d[k] = v; d[k + 1] = clamp(v * (gg / base), 0, 255); d[k + 2] = clamp(v * (b0 / base), 0, 255);
    }
    g.putImageData(img, 0, 0);
    return out;
  }

  /* ---------------- face ---------------- */
  const moonFace = {
    id: "moon",
    name: "Big Moon",
    kind: "analog",
    bg: BG,
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "moon-wrap";
      wrap.style.cssText = "position:absolute;inset:0;overflow:hidden;background:" + BG + ";";
      const cv = document.createElement("canvas");
      cv.className = "moon-canvas";
      cv.style.cssText = "width:100%;height:100%;display:block;";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Big Moon clock: a large realistic Moon showing its correct live phase, with classic hands in front");
      wrap.appendChild(cv);
      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.mounted = true;
      this.base = null; this.baseKey = "";
      this.tex = null; this.texKey = "";
      this.phaseLayer = null; this.phaseKey = "";
      this.top = null; this.topKey = "";
      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.resize();
      loadMoonPhoto(() => {
        if (!this.mounted) return;
        this.texKey = ""; this.phaseKey = "";
        if (this.lastT && this.canvas && this.canvas.isConnected) this.update(this.lastT);
      });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => {
        if (!this.mounted) return;
        this.topKey = "";
        if (this.lastT && this.canvas && this.canvas.isConnected) this.update(this.lastT);
      });
    },

    unmount() {
      this.mounted = false;
      if (this.ro) this.ro.disconnect();
      this.base = null; this.tex = null; this.phaseLayer = null; this.top = null;
      this.canvas = null; this.wrap = null; this.ctx = null;
    },

    resize() {
      if (!this.wrap || !this.canvas) return;
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.baseKey = ""; this.texKey = ""; this.phaseKey = ""; this.topKey = "";
    },

    geom() {
      const w = this.w, h = this.h;
      this.cx = w / 2; this.cy = h / 2;
      this.R = Math.max(40, Math.min(w, h) * 0.47);
      this.Rm = this.R * 0.925; // Moon radius: fills most of the dial; numerals and ticks overlap the limb
    },

    /* ---------- background: deep space + faint crisp stars + outer dial disc ---------- */
    renderBase() {
      const W = this.canvas.width, H = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + H;
      if (this.base && this.baseKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === H ? this.base : makeCanvas(W, H);
      if (base.width !== W || base.height !== H) { base.width = W; base.height = H; }
      this.base = base; this.baseKey = key;
      const ctx = base.getContext("2d");
      const w = W / dpr, h = H / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.geom();
      const { cx, cy, R } = this;

      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, w, h);
      // very subtle deep-space gradient
      const sg = ctx.createRadialGradient(cx, cy, R * 0.6, cx, cy, Math.max(w, h) * 0.8);
      sg.addColorStop(0, "#070a14"); sg.addColorStop(1, "#010204");
      ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);

      // dial disc: pure deep black space behind the Moon
      const dg = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
      dg.addColorStop(0, "#03050b"); dg.addColorStop(0.8, "#020308"); dg.addColorStop(1, "#000104");
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = dg; ctx.fill();

      // faint crisp point stars (no glare), mostly in the ring and corners
      const stars = [];
      for (let i = 0; i < 140; i++) {
        const x = hash(i * 3 + 11) * w, y = hash(i * 3 + 12) * h;
        const dx = (x - cx) / R, dy = (y - cy) / R;
        const rr = Math.hypot(dx, dy);
        if (rr < 0.875) continue; // hidden behind the Moon
        stars.push({ x, y, b: hash(i * 7 + 5), s: hash(i * 5 + 3) });
      }
      for (const st of stars) {
        const rad = (0.45 + st.s * 0.75) * Math.max(0.8, R / 420);
        const a = 0.22 + st.b * 0.5;
        ctx.beginPath(); ctx.arc(st.x, st.y, rad, 0, TAU);
        ctx.fillStyle = "rgba(" + (st.b > 0.8 ? "214,226,255" : "235,238,245") + "," + a.toFixed(3) + ")";
        ctx.fill();
      }
    },

    /* ---------- Moon texture at the current device size ---------- */
    ensureTexture() {
      const size = Math.max(64, Math.ceil(this.Rm * 2 * this.dpr));
      const key = size + ":" + (moonPhoto ? "p" : "f");
      if (this.tex && this.texKey === key) return;
      this.tex = buildMoonTexture(size);
      this.texKey = key;
      this.phaseKey = "";
    },

    /* ---------- phased Moon layer (transparent outside the disc) ---------- */
    ensurePhase(p, minuteKey) {
      this.ensureTexture();
      const size = this.tex.width;
      const key = this.texKey + ":" + minuteKey;
      if (this.phaseLayer && this.phaseKey === key) return;
      const c = this.phaseLayer && this.phaseLayer.width === size ? this.phaseLayer : makeCanvas(size, size);
      if (c.width !== size || c.height !== size) { c.width = size; c.height = size; }
      const g = c.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, size, size);
      g.drawImage(this.tex, 0, 0);
      const img = g.getImageData(0, 0, size, size), d = img.data;

      const k = p.illum, waxing = p.waxing;
      // Sun direction in view space: phase angle i from full; cos i = 2k - 1.
      const cosI = 2 * k - 1, sinI = Math.sqrt(Math.max(0, 1 - cosI * cosI));
      const R0 = size / 2;
      const soft = 0.045;                 // soft penumbral terminator
      const earth = 0.085 + 0.05 * (1 - k); // faint earthshine, a touch stronger near new moon
      const aa = 1.6 / R0;                // limb antialiasing width
      for (let py = 0; py < size; py++) {
        const y = (py + 0.5 - R0) / (R0 - 1);
        for (let px = 0; px < size; px++) {
          const idx = (py * size + px) * 4;
          let x = (px + 0.5 - R0) / (R0 - 1);
          const rr = x * x + y * y;
          if (rr >= 1 + aa * 2) { d[idx + 3] = 0; continue; }
          if (!waxing) x = -x;
          const z = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
          const mu = x * sinI + z * cosI;  // cosine of incidence angle
          const lit = smooth(-soft, soft, mu);
          const limb = 0.90 + 0.10 * Math.pow(z, 0.5);
          const shade = lerp(earth, limb, lit);
          const alpha = 1 - smooth(1 - aa, 1 + aa, Math.sqrt(rr));
          d[idx] = d[idx] * shade;
          d[idx + 1] = d[idx + 1] * shade * lerp(0.97, 1, lit);
          d[idx + 2] = Math.min(255, d[idx + 2] * shade * lerp(1.12, 1.0, lit) + 4 * (1 - lit));
          d[idx + 3] = 255 * alpha;
        }
      }
      g.putImageData(img, 0, 0);
      this.phaseLayer = c; this.phaseKey = key;
    },

    /* ---------- top layer: thin silver ring, ticks, numerals ---------- */
    renderTop() {
      const W = this.canvas.width, H = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + H;
      if (this.top && this.topKey === key) return;
      const top = this.top && this.top.width === W && this.top.height === H ? this.top : makeCanvas(W, H);
      if (top.width !== W || top.height !== H) { top.width = W; top.height = H; }
      this.top = top; this.topKey = key;
      const ctx = top.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W / dpr, H / dpr);
      this.geom();
      const { cx, cy, R } = this;
      const u = R / 400; // scale unit

      // thin silver bezel ring with a dark outer edge
      ctx.beginPath(); ctx.arc(cx, cy, R + 1.5 * u, 0, TAU);
      ctx.lineWidth = 5 * u; ctx.strokeStyle = "rgba(0,0,0,0.85)"; ctx.stroke();
      const ring = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      ring.addColorStop(0, "#f4f6f9"); ring.addColorStop(0.35, "#aeb5bf"); ring.addColorStop(0.6, "#e3e7ec"); ring.addColorStop(1, "#7d848e");
      ctx.beginPath(); ctx.arc(cx, cy, R + 1.5 * u, 0, TAU);
      ctx.lineWidth = 3 * u; ctx.strokeStyle = ring; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - 1.5 * u, 0, TAU);
      ctx.lineWidth = 1 * u; ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.stroke();

      // 60 minute ticks (hour ticks longer/bolder), with dark halos for legibility
      for (let i = 0; i < 60; i++) {
        const a = i * 6 * RAD - Math.PI / 2;
        const hour = i % 5 === 0;
        const r1 = R - 5 * u, r0 = R - (hour ? 20 : 12) * u;
        const x0 = cx + Math.cos(a) * r0, y0 = cy + Math.sin(a) * r0;
        const x1 = cx + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
        ctx.lineCap = "butt";
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.lineWidth = (hour ? 4.2 : 2.6) * u; ctx.strokeStyle = "rgba(0,0,0,0.72)"; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.lineWidth = (hour ? 2.4 : 1.2) * u; ctx.strokeStyle = hour ? "#f2f4f7" : "rgba(226,230,236,0.9)"; ctx.stroke();
      }

      // 1–12 numerals
      ctx.font = "600 " + (30 * u).toFixed(2) + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const rn = R - 40 * u;
      for (let n = 1; n <= 12; n++) {
        const a = n * 30 * RAD - Math.PI / 2;
        const x = cx + Math.cos(a) * rn, y = cy + Math.sin(a) * rn + 1 * u;
        const label = String(n);
        ctx.lineJoin = "round";
        ctx.lineWidth = 5 * u; ctx.strokeStyle = "rgba(0,0,0,0.78)";
        ctx.strokeText(label, x, y);
        ctx.fillStyle = "#f4f6f9";
        ctx.fillText(label, x, y);
      }
    },

    /* ---------- phase readout near 6 o'clock ---------- */
    drawReadout(p) {
      const ctx = this.ctx;
      const { cx, cy, R } = this;
      const u = R / 400;
      const pct = Math.round(p.illum * 100);
      const line1 = p.phase + "  ·  " + pct + "%";
      const line2 = "MOON AGE  " + p.age.toFixed(1) + " DAYS";
      const y = cy + R * 0.60;
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "600 " + (17 * u).toFixed(2) + "px Inter, system-ui, sans-serif";
      const w1 = ctx.measureText(line1).width;
      ctx.font = "500 " + (11.5 * u).toFixed(2) + "px Inter, system-ui, sans-serif";
      const w2 = ctx.measureText(line2).width;
      const pw = Math.max(w1, w2) + 30 * u, ph = 50 * u;
      // subtle dark glass pill so the text reads over bright terrain
      ctx.beginPath();
      const rx = pw / 2, ry = ph / 2, rad = ph / 2;
      ctx.moveTo(cx - rx + rad, y - ry);
      ctx.arcTo(cx + rx, y - ry, cx + rx, y + ry, rad);
      ctx.arcTo(cx + rx, y + ry, cx - rx, y + ry, rad);
      ctx.arcTo(cx - rx, y + ry, cx - rx, y - ry, rad);
      ctx.arcTo(cx - rx, y - ry, cx + rx, y - ry, rad);
      ctx.closePath();
      ctx.fillStyle = "rgba(3,5,10,0.62)"; ctx.fill();
      ctx.lineWidth = 1 * u; ctx.strokeStyle = "rgba(220,226,236,0.35)"; ctx.stroke();

      ctx.font = "600 " + (17 * u).toFixed(2) + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#f3f5f8";
      ctx.fillText(line1, cx, y - 9 * u);
      ctx.font = "500 " + (11.5 * u).toFixed(2) + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = "rgba(206,214,226,0.9)";
      ctx.fillText(line2, cx, y + 12 * u);
      ctx.restore();
      if (this.canvas) this.canvas.dataset.moon = p.phase + " " + pct + "% age " + p.age.toFixed(1) + "d elong " + p.elong.toFixed(2);
    },

    /* ---------- classic hands ---------- */
    drawHands(t) {
      const ctx = this.ctx, dpr = this.dpr;
      const { cx, cy, R } = this;
      const u = R / 400;
      const ms = t.ms || 0;
      const sec = t.s + ms / 1000;
      const minute = t.m + sec / 60;
      const hour = (t.h % 12) + minute / 60;

      const shadow = (dist, blur, alpha) => {
        ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
        ctx.shadowBlur = blur * u * dpr;
        ctx.shadowOffsetX = dist * 0.7314 * u * dpr;
        ctx.shadowOffsetY = dist * 0.6820 * u * dpr;
      };
      const noShadow = () => { ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };

      // baton hand with a pointed tip: dark outline body + luminous core
      const baton = (len, tail, w, tip) => {
        const path = (L, T, Wd, inset) => {
          ctx.beginPath();
          ctx.moveTo(0, -L);
          ctx.lineTo(Wd, -L + tip);
          ctx.lineTo(Wd * 0.82, T);
          ctx.lineTo(-Wd * 0.82, T);
          ctx.lineTo(-Wd, -L + tip);
          ctx.closePath();
          void inset;
        };
        path(len, tail, w);
        shadow(9 * u / u * 1, 7, 0.7);
        ctx.fillStyle = "#0b0d12"; ctx.fill();
        noShadow();
        // silver body
        const sg = ctx.createLinearGradient(-w, 0, w, 0);
        sg.addColorStop(0, "#6d7480"); sg.addColorStop(0.25, "#f7f9fb"); sg.addColorStop(0.5, "#c9cfd7"); sg.addColorStop(0.78, "#ffffff"); sg.addColorStop(1, "#5f6670");
        ctx.fillStyle = sg; ctx.fill();
        ctx.lineWidth = 2.2 * u; ctx.strokeStyle = "rgba(8,10,14,0.95)"; ctx.lineJoin = "round"; ctx.stroke();
        // luminous core
        ctx.beginPath();
        ctx.moveTo(0, -len + tip * 0.55 + 3 * u);
        ctx.lineTo(w * 0.52, -len + tip + 2 * u);
        ctx.lineTo(w * 0.42, tail - 5 * u);
        ctx.lineTo(-w * 0.42, tail - 5 * u);
        ctx.lineTo(-w * 0.52, -len + tip + 2 * u);
        ctx.closePath();
        const lg = ctx.createLinearGradient(0, -len, 0, tail);
        lg.addColorStop(0, "#ffffff"); lg.addColorStop(0.55, "#eefbf0"); lg.addColorStop(1, "#d4f3cf");
        ctx.fillStyle = lg; ctx.fill();
      };

      ctx.save();
      ctx.translate(cx, cy);

      // HOUR
      ctx.save();
      ctx.rotate(hour * 30 * RAD);
      baton(R * 0.56, R * 0.13, 15 * u, 34 * u);
      ctx.restore();

      // MINUTE
      ctx.save();
      ctx.rotate(minute * 6 * RAD);
      baton(R * 0.84, R * 0.15, 11.5 * u, 44 * u);
      ctx.restore();

      // SECOND: slim silver with a warm red accent tip and counterweight
      ctx.save();
      ctx.rotate(sec * 6 * RAD);
      shadow(12, 6, 0.65);
      ctx.beginPath();
      ctx.moveTo(-2.2 * u, R * 0.22);
      ctx.lineTo(2.2 * u, R * 0.22);
      ctx.lineTo(1.3 * u, -R * 0.80);
      ctx.lineTo(-1.3 * u, -R * 0.80);
      ctx.closePath();
      ctx.fillStyle = "#eef1f5"; ctx.fill();
      noShadow();
      ctx.lineWidth = 1.1 * u; ctx.strokeStyle = "rgba(6,8,12,0.9)"; ctx.stroke();
      // accent tip
      ctx.beginPath();
      ctx.moveTo(-1.4 * u, -R * 0.80);
      ctx.lineTo(1.4 * u, -R * 0.80);
      ctx.lineTo(1.1 * u, -R * 0.90);
      ctx.lineTo(-1.1 * u, -R * 0.90);
      ctx.closePath();
      ctx.fillStyle = "#ff4b3a"; ctx.fill();
      // counterweight ring
      ctx.beginPath(); ctx.arc(0, R * 0.16, 7 * u, 0, TAU);
      ctx.lineWidth = 3 * u; ctx.strokeStyle = "#e6eaef"; ctx.stroke();
      ctx.lineWidth = 1 * u; ctx.strokeStyle = "rgba(6,8,12,0.85)";
      ctx.beginPath(); ctx.arc(0, R * 0.16, 8.6 * u, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, R * 0.16, 5.4 * u, 0, TAU); ctx.stroke();
      ctx.restore();

      // centre cap
      shadow(4, 3, 0.7);
      ctx.beginPath(); ctx.arc(0, 0, 11 * u, 0, TAU); ctx.fillStyle = "#0b0d12"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(-3 * u, -4 * u, 1, 0, 0, 10 * u);
      cap.addColorStop(0, "#ffffff"); cap.addColorStop(0.55, "#c5cbd3"); cap.addColorStop(1, "#5d646e");
      ctx.beginPath(); ctx.arc(0, 0, 9 * u, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 3.2 * u, 0, TAU); ctx.fillStyle = "#1a1d23"; ctx.fill();
      ctx.restore();
    },

    update(t) {
      this.lastT = t;
      if (!this.canvas || !this.w || !this.h) return;
      this.geom();
      this.renderBase();
      const date = t.date instanceof Date ? t.date : new Date();
      const p = moonPhase(date);
      // recompute the phase layer at most once per clock minute
      const minuteKey = Math.floor(date.getTime() / 60000);
      this.ensurePhase(p, minuteKey);
      this.renderTop();

      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.base, 0, 0);
      const { cx, cy, Rm } = this;
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
      ctx.drawImage(this.phaseLayer, (cx - Rm) * dpr, (cy - Rm) * dpr, Rm * 2 * dpr, Rm * 2 * dpr);
      ctx.drawImage(this.top, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawReadout(p);
      this.drawHands(t);
    },
  };

  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(moonFace);
  window.BIGMOON_ASTRO = { moonPhase, moonPosition, sunLongitude, phaseName };
})();
