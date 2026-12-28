/* Clock Studio — "Skeleton Tourbillon" watch face, v2: Grand Complication.
   Openworked mechanical movement on canvas:
   stepped brushed steel + rose-gold bezel, anthracite Côtes de Genève mainplate,
   bold full-length luminous rose-gold hands on the centre motion works,
   and a purpose-built gear train in which every wheel drives a real indication:
     centre   minute wheel (1 rev/h) + hour wheel (1 rev/12 h)  -> main hands
     12       24-hour wheel -> month intermediate -> 12-tooth MONTH star wheel + month hand
     3        hour wheel -> 31-tooth DATE wheel + date hand
     9        hour wheel -> 14-tooth (7-spoke) WEEKDAY wheel + weekday hand
     7:30     24-hour wheel -> 59-tooth double-moon MOON disc behind a rose-gold aperture
     6        going train -> 60-second flying tourbillon cage
   Tooth counts are chosen so the ratios are mechanically exact (e.g. 24 h wheel 59 teeth ->
   moon pinion 8 -> 59-tooth moon disc = 59 days per revolution), and every mesh is phased so
   teeth interlock. Everything is driven deterministically by the active clock time (t.date).
   Static layers (backdrop, case, bezel, dial ring, plate, bridges, subdials) and rotating
   wheels are cached per canvas size. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const FONT = '"Helvetica Neue", Helvetica, Arial, "Segoe UI", sans-serif';
  const SYNODIC = 29.530588853;

  /* ---------------- layout (dial units, case radius = 1000) ---------------- */
  const C = { x: 0, y: 0 };
  const MW_Z = 36, MW_RP = 100;                 // minute wheel & hour wheel (motion works), module 5.78
  const MW_MOD = (2 * MW_RP) / MW_Z;

  // Month train (12 o'clock): hour wheel 36 -> 24h wheel 72 ; 24h pinion 8 -> month intermediate 62 ;
  // intermediate pinion 8 -> month star 12.   2 teeth/day * 8/62 * 8/12 = 2/12 teeth/day = 1 tooth/month.
  const H24 = { x: 0, y: -172, z: 72, rp: 72 };
  const H24_MOD = (2 * H24.rp) / H24.z;
  const MONTH = { x: 0, y: -440, z: 12, rp: 176 };
  const MO_MOD = 15;
  const MO_I = { x: 50.7, y: -225.9, zw: 62, rpw: 50, zp: 8, rpp: 44 };

  // Date (3 o'clock): hour wheel 36 -> date intermediate 62 ; intermediate pinion 8 -> date wheel 31.
  const DATE = { x: 422, y: 0, z: 31, rp: 210 };
  const DATE_MOD = 13;
  const DATE_I = { x: 162, y: 0, zw: 62, rpw: 62, zp: 8, rpp: 50 };

  // Weekday (9 o'clock): hour wheel 36 -> weekday intermediate 72 ; intermediate pinion 7 -> weekday wheel 14.
  const WEEK = { x: -412, y: 0, z: 14, rp: 200 };
  const WEEK_MOD = 15;
  const WEEK_I = { x: -162, y: 0, zw: 72, rpw: 62, zp: 7, rpp: 50 };

  // Moon (lower left): 24h wheel 59 -> moon pinion 8 -> 59-tooth moon disc (1 rev / 59 days).
  const MOON = { x: -292, y: 330, z: 59, rp: 118 };
  const MOON_MOD = (2 * MOON.rp) / MOON.z;
  const MOON_P = { x: -203.2, y: 229.6, z: 8 };

  // Going train down to the tourbillon (6 o'clock).
  const THIRD = { x: 0, y: 172, z: 40, rp: 72 };
  const FOURTH = { x: 0, y: 296, z: 36, rp: 52 };
  const TOURB = { x: 0, y: 476, r: 124 };

  const SUB_R = 140;          // subdial chapter ring radius (month / weekday)
  const DATE_SUB_R = 146;

  function polar(from, dist, deg) { const a = deg * RAD; return { x: from.x + dist * Math.cos(a), y: from.y + dist * Math.sin(a) }; }
  function mod(a, n) { return ((a % n) + n) % n; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---------------- helpers ---------------- */
  function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }

  function gearOutline(ctx, z, rp, m, toothShape) {
    const ra = rp + m * (toothShape === "escape" ? 1.0 : 0.95);
    const rd = rp - m * 1.2;
    const pitch = TAU / z;
    ctx.beginPath();
    for (let i = 0; i < z; i++) {
      const a = i * pitch;
      const P = (r, ang) => [r * Math.cos(ang), r * Math.sin(ang)];
      let p = P(rd, a - pitch * 0.5);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      if (toothShape === "star") {
        // pointed star-wheel teeth (calendar stars)
        p = P(rd, a - pitch * 0.42); ctx.lineTo(p[0], p[1]);
        p = P(ra, a); ctx.lineTo(p[0], p[1]);
        p = P(rd, a + pitch * 0.42); ctx.lineTo(p[0], p[1]);
        continue;
      }
      const rootHalf = pitch * 0.27, tipHalf = pitch * 0.15;
      p = P(rd, a - rootHalf - pitch * 0.04); ctx.lineTo(p[0], p[1]);
      let c1 = P(rp - m * 0.1, a - rootHalf + pitch * 0.02), e1 = P(ra, a - tipHalf);
      ctx.quadraticCurveTo(c1[0], c1[1], e1[0], e1[1]);
      p = P(ra, a + tipHalf); ctx.lineTo(p[0], p[1]);
      let c2 = P(rp - m * 0.1, a + rootHalf - pitch * 0.02), e2 = P(rd, a + rootHalf + pitch * 0.04);
      ctx.quadraticCurveTo(c2[0], c2[1], e2[0], e2[1]);
    }
    ctx.closePath();
  }

  function metalGrad(ctx, r, kind) {
    const g = ctx.createLinearGradient(-r * 0.8, -r, r * 0.8, r);
    if (kind === "brass") {
      g.addColorStop(0, "#fbe9ad"); g.addColorStop(0.28, "#e3bd63"); g.addColorStop(0.5, "#c89a3e");
      g.addColorStop(0.72, "#f1d68a"); g.addColorStop(1, "#8c6522");
    } else if (kind === "rose") {
      g.addColorStop(0, "#fbe3d2"); g.addColorStop(0.3, "#e6b59c"); g.addColorStop(0.55, "#c98f76");
      g.addColorStop(0.78, "#f1c9b3"); g.addColorStop(1, "#8e5844");
    } else {
      g.addColorStop(0, "#f4f6f8"); g.addColorStop(0.3, "#c9cfd6"); g.addColorStop(0.52, "#9aa2ac");
      g.addColorStop(0.75, "#dfe3e8"); g.addColorStop(1, "#666e78");
    }
    return g;
  }

  // Spoked skeleton wheel centred at origin. opts: z, rp, mod, kind, spokes, hub, toothShape
  function drawWheel(ctx, o) {
    const { z, rp, kind, spokes = 5, hub = 0.2 } = o;
    const m = o.mod;
    const ra = rp + m;
    ctx.save();
    if (o.shadow !== false) {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = o.shadowBlur || 12;
      ctx.shadowOffsetX = o.shadowDx || 6;
      ctx.shadowOffsetY = o.shadowDy || 8;
    }
    gearOutline(ctx, z, rp, m, o.toothShape);
    ctx.fillStyle = metalGrad(ctx, ra, kind);
    ctx.fill();
    ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.lineWidth = Math.max(0.6, m * 0.12);
    ctx.strokeStyle = kind === "brass" ? "rgba(80,52,10,0.8)" : kind === "rose" ? "rgba(80,40,25,0.8)" : "rgba(40,46,54,0.8)";
    ctx.stroke();

    const rimIn = o.rimIn != null ? o.rimIn : rp - m * 1.2 - m * 1.35;
    const hubR = o.hubR != null ? o.hubR : rp * hub + m * 0.6;
    if (spokes > 0 && rimIn > hubR + m * 0.6) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      const sw = (TAU / spokes) * (spokes >= 6 ? 0.13 : 0.15);
      for (let i = 0; i < spokes; i++) {
        const a0 = (i / spokes) * TAU + sw, a1 = ((i + 1) / spokes) * TAU - sw;
        ctx.beginPath();
        ctx.arc(0, 0, rimIn, a0, a1);
        ctx.arc(0, 0, hubR, a1, a0, true);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.lineWidth = Math.max(0.6, m * 0.16);
      ctx.strokeStyle = kind === "brass" ? "rgba(255,236,180,0.55)" : "rgba(255,255,255,0.5)";
      ctx.beginPath(); ctx.arc(0, 0, rimIn, 0, TAU); ctx.stroke();
      ctx.strokeStyle = kind === "brass" ? "rgba(90,60,14,0.6)" : "rgba(30,34,40,0.55)";
      ctx.beginPath(); ctx.arc(0, 0, rimIn - m * 0.22, 0, TAU); ctx.stroke();
    }
    // circular brushing on the rim
    ctx.save();
    gearOutline(ctx, z, rp, m, o.toothShape);
    ctx.clip();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(0.5, m * 0.08);
    for (let rr = Math.max(hubR, rimIn) + m * 0.4; rr < rp; rr += m * 0.45) { ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke(); }
    ctx.restore();
    // hub boss
    if (o.hubBoss !== false) {
      const hg = ctx.createRadialGradient(-hubR * 0.35, -hubR * 0.4, hubR * 0.1, 0, 0, hubR);
      hg.addColorStop(0, "#ffffff"); hg.addColorStop(0.5, kind === "brass" ? "#e6c36e" : "#c3c9d0"); hg.addColorStop(1, kind === "brass" ? "#8a6320" : "#5d656f");
      ctx.beginPath(); ctx.arc(0, 0, hubR, 0, TAU); ctx.fillStyle = hg; ctx.fill();
    }
    ctx.restore();
  }

  function drawPinion(ctx, z, m, kind, shadow) {
    const rp = (m * z) / 2;
    const ra = rp + m * 0.9, rd = Math.max(m * 0.6, rp - m * 0.8);
    const pitch = TAU / z;
    ctx.save();
    if (shadow !== false) { ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 5; }
    ctx.beginPath();
    for (let i = 0; i < z; i++) {
      const a = i * pitch;
      const P = (r, ang) => [r * Math.cos(ang), r * Math.sin(ang)];
      let p = P(rd, a - pitch * 0.5);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      p = P(rd, a - pitch * 0.2); ctx.lineTo(p[0], p[1]);
      const t1 = P(ra, a - pitch * 0.1), t2 = P(ra, a + pitch * 0.1), tc = P(ra + m * 0.25, a);
      ctx.lineTo(t1[0], t1[1]);
      ctx.quadraticCurveTo(tc[0], tc[1], t2[0], t2[1]);
      p = P(rd, a + pitch * 0.2); ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.fillStyle = metalGrad(ctx, ra, kind || "steel");
    ctx.fill();
    ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(0.5, m * 0.1);
    ctx.strokeStyle = "rgba(30,34,40,0.75)";
    ctx.stroke();
    ctx.restore();
  }

  function ruby(ctx, x, y, r, chaton) {
    if (chaton !== false) {
      const cg = ctx.createLinearGradient(x - r * 1.5, y - r * 1.5, x + r * 1.5, y + r * 1.5);
      cg.addColorStop(0, "#fff3cf"); cg.addColorStop(0.45, "#d9b25e"); cg.addColorStop(1, "#7d5a1c");
      ctx.beginPath(); ctx.arc(x, y, r * 1.48, 0, TAU); ctx.fillStyle = cg; ctx.fill();
      ctx.lineWidth = Math.max(0.5, r * 0.08); ctx.strokeStyle = "rgba(50,32,6,0.7)"; ctx.stroke();
    }
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.05);
    g.addColorStop(0, "#ff8fb3"); g.addColorStop(0.3, "#f0336f"); g.addColorStop(0.7, "#d91b5c"); g.addColorStop(1, "#6d0a2c");
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(0.5, r * 0.1); ctx.strokeStyle = "rgba(60,4,24,0.8)"; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, TAU); ctx.strokeStyle = "rgba(255,190,215,0.35)"; ctx.lineWidth = Math.max(0.4, r * 0.07); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x - r * 0.36, y - r * 0.4, r * 0.3, r * 0.18, -0.7, 0, TAU); ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fill();
  }

  function bluedScrew(ctx, x, y, r, slotAng) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = r * 0.5; ctx.shadowOffsetX = r * 0.25; ctx.shadowOffsetY = r * 0.3;
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
    g.addColorStop(0, "#7fa6ff"); g.addColorStop(0.35, "#2f55c8"); g.addColorStop(0.8, "#1a2f8a"); g.addColorStop(1, "#0b1650");
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.lineWidth = Math.max(0.5, r * 0.1); ctx.strokeStyle = "rgba(5,10,40,0.9)"; ctx.stroke();
    ctx.save(); ctx.translate(x, y); ctx.rotate(slotAng || 0.5);
    ctx.fillStyle = "rgba(3,6,25,0.9)";
    ctx.fillRect(-r * 0.85, -r * 0.13, r * 1.7, r * 0.26);
    ctx.fillStyle = "rgba(150,180,255,0.35)";
    ctx.fillRect(-r * 0.85, r * 0.1, r * 1.7, r * 0.06);
    ctx.restore();
    ctx.restore();
  }

  function steelScrew(ctx, x, y, r, slotAng) {
    ctx.save();
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.05, x, y, r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.45, "#c5cbd2"); g.addColorStop(1, "#5c636c");
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(0.6, r * 0.16); ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath(); ctx.arc(x, y, r * 0.86, Math.PI * 0.8, Math.PI * 1.7); ctx.stroke();
    ctx.lineWidth = Math.max(0.5, r * 0.08); ctx.strokeStyle = "rgba(20,22,26,0.85)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.save(); ctx.translate(x, y); ctx.rotate(slotAng || 0.3);
    ctx.fillStyle = "rgba(18,20,24,0.9)";
    ctx.fillRect(-r * 0.8, -r * 0.12, r * 1.6, r * 0.24);
    ctx.restore();
    ctx.restore();
  }

  /* ---------------- meshing ----------------
     Canvas angles (radians, clockwise positive on screen). A wheel drawn with rotation ang has
     tooth i at direction ang + i*2π/z. For an external mesh the driven tooth gap must face the
     driver's tooth along the line of centres. */
  function dirAngle(from, to) { return Math.atan2(to.y - from.y, to.x - from.x); }
  function meshWheel(aDriver, zD, zW, driver, driven) {
    const phi = dirAngle(driver, driven);
    return phi + Math.PI + Math.PI / zW - (aDriver - phi) * (zD / zW);
  }
  // pinion on the driven arbor (zP leaves) driven by a wheel (zD)
  function meshPinion(aDriver, zD, zP, driver, driven) {
    const phi = dirAngle(driver, driven);
    return phi + Math.PI + Math.PI / zP - (aDriver - phi) * (zD / zP);
  }
  // wheel (zW) driven by a pinion (zP) whose leaves are offset half a pitch from the wheel's teeth convention
  function meshFromPinion(aArbor, zP, zW, driverArbor, drivenWheel) {
    const phi = dirAngle(driverArbor, drivenWheel);
    const aPin = aArbor + Math.PI / zP;
    return phi + Math.PI + Math.PI / zW - (aPin - phi) * (zP / zW);
  }

  /* ---------------- astronomy: moon phase (Meeus, as in solarsystem.js) ---------------- */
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
    return { lon: mod(lon, 360), lat };
  }
  function sunLongitude(T) {
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD;
    const Cc = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M)
      + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const omega = (125.04 - 1934.136 * T) * RAD;
    return mod(L0 + Cc - 0.00569 - 0.00478 * Math.sin(omega), 360);
  }
  function phaseName(elong) {
    const e = mod(elong, 360);
    if (e < 6 || e >= 354) return "New Moon";
    if (e < 84) return "Waxing Crescent";
    if (e < 96) return "First Quarter";
    if (e < 174) return "Waxing Gibbous";
    if (e < 186) return "Full Moon";
    if (e < 264) return "Waning Gibbous";
    if (e < 276) return "Last Quarter";
    return "Waning Crescent";
  }
  function moonPhase(date) {
    const JD = date.getTime() / 86400000 + 2440587.5;
    const T = (JD - 2451545.0) / 36525.0;
    const moon = moonPosition(T);
    const sunLon = sunLongitude(T);
    const elong = mod(moon.lon - sunLon, 360);
    const psi = Math.acos(clamp(Math.cos(moon.lat * RAD) * Math.cos(elong * RAD), -1, 1));
    const illum = (1 + Math.cos(Math.PI - psi)) / 2;
    return { elong, illum, name: phaseName(elong), age: elong / 360 * SYNODIC };
  }

  /* ---------------- face ---------------- */
  const tourbillon = {
    id: "tourbillon",
    name: "Skeleton Tourbillon",
    kind: "analog",
    bg: "#07080b",
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "tourbillon-wrap";
      wrap.style.cssText = "position:absolute;inset:0;";
      const cv = document.createElement("canvas");
      cv.className = "tourbillon-canvas";
      cv.style.cssText = "width:100%;height:100%;display:block;";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Skeleton Tourbillon grand complication: openworked movement with month, weekday, date and moon-phase gears and a rotating tourbillon cage at 6 o'clock");
      wrap.appendChild(cv);
      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.base = null; this.top = null; this.cacheKey = "";
      this.sprites = new Map();
      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.resize();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.cacheKey = ""; if (this.lastT && this.canvas.isConnected) this.update(this.lastT); });
    },

    unmount() { if (this.ro) this.ro.disconnect(); },

    resize() {
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.cx = w / 2; this.cy = h / 2;
      this.R = Math.max(30, Math.min(w, h) * 0.475);
      this.cacheKey = "";
      this.sprites.clear();
    },

    /* ---------- cached layers ---------- */
    buildCache() {
      const W = this.canvas.width, H = this.canvas.height;
      const key = W + "x" + H + "@" + this.dpr;
      if (this.base && this.cacheKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === H ? this.base : mkCanvas(W, H);
      const top = this.top && this.top.width === W && this.top.height === H ? this.top : mkCanvas(W, H);
      const s = (this.R / 1000) * this.dpr;
      const b = base.getContext("2d");
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, W, H);
      b.setTransform(s, 0, 0, s, this.cx * this.dpr, this.cy * this.dpr);
      this.paintBackdrop(b, W, H);
      this.paintCase(b);
      this.paintPlate(b);
      const t = top.getContext("2d");
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.clearRect(0, 0, W, H);
      t.setTransform(s, 0, 0, s, this.cx * this.dpr, this.cy * this.dpr);
      this.paintBridges(t);
      this.paintSubdials(t);
      this.paintMoonAperture(t);
      this.paintDialRing(t);
      this.base = base; this.top = top; this.cacheKey = key;
      this.sprites.clear();
    },

    paintBackdrop(b, W, H) {
      b.save();
      b.setTransform(1, 0, 0, 1, 0, 0);
      const g = b.createRadialGradient(W * 0.5, H * 0.42, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      g.addColorStop(0, "#16181d"); g.addColorStop(0.6, "#0b0c10"); g.addColorStop(1, "#050507");
      b.fillStyle = g; b.fillRect(0, 0, W, H);
      b.restore();
    },

    paintCase(b) {
      b.save();
      b.shadowColor = "rgba(0,0,0,0.75)"; b.shadowBlur = 60; b.shadowOffsetX = 14; b.shadowOffsetY = 22;
      b.beginPath(); b.arc(0, 0, 1000, 0, TAU); b.fillStyle = "#111"; b.fill();
      b.restore();

      let g = b.createLinearGradient(-700, -700, 700, 700);
      g.addColorStop(0, "#f2f4f6"); g.addColorStop(0.25, "#a7adb5"); g.addColorStop(0.5, "#6d737b"); g.addColorStop(0.72, "#c9ced4"); g.addColorStop(1, "#4b5057");
      b.beginPath(); b.arc(0, 0, 1000, 0, TAU); b.fillStyle = g; b.fill();

      g = b.createLinearGradient(-650, -650, 650, 650);
      g.addColorStop(0, "#e6e9ec"); g.addColorStop(0.3, "#b3b9c0"); g.addColorStop(0.55, "#8b9199"); g.addColorStop(0.8, "#cdd2d7"); g.addColorStop(1, "#6a7078");
      b.beginPath(); b.arc(0, 0, 982, 0, TAU); b.fillStyle = g; b.fill();
      brushedRing(b, 982, 905, 0.10);

      b.save();
      b.shadowColor = "rgba(0,0,0,0.5)"; b.shadowBlur = 14; b.shadowOffsetX = 4; b.shadowOffsetY = 6;
      g = b.createLinearGradient(-600, -600, 600, 600);
      g.addColorStop(0, "#fbe3d2"); g.addColorStop(0.28, "#e6b59c"); g.addColorStop(0.52, "#c98f76"); g.addColorStop(0.76, "#f1c9b3"); g.addColorStop(1, "#8e5844");
      b.beginPath(); b.arc(0, 0, 905, 0, TAU); b.fillStyle = g; b.fill();
      b.restore();
      brushedRing(b, 905, 846, 0.10, true);

      for (let i = 0; i < 6; i++) {
        const a = (i * 60 + 30) * RAD;
        steelScrew(b, 875 * Math.cos(a), 875 * Math.sin(a), 17, a + 0.6);
      }

      g = b.createLinearGradient(-560, -560, 560, 560);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#b9bfc6"); g.addColorStop(0.6, "#7c828a"); g.addColorStop(1, "#d8dce0");
      b.beginPath(); b.arc(0, 0, 846, 0, TAU); b.fillStyle = g; b.fill();
      b.beginPath(); b.arc(0, 0, 832, 0, TAU); b.fillStyle = "#0c0d10"; b.fill();
    },

    paintPlate(b) {
      const Rp = 826;
      b.save();
      b.beginPath(); b.arc(0, 0, Rp, 0, TAU); b.clip();
      const g = b.createRadialGradient(-200, -260, 50, 0, 0, Rp * 1.1);
      g.addColorStop(0, "#3a3e46"); g.addColorStop(0.55, "#272a30"); g.addColorStop(1, "#16181c");
      b.fillStyle = g; b.fillRect(-Rp, -Rp, Rp * 2, Rp * 2);
      b.save();
      b.rotate(-32 * RAD);
      const band = 118;
      for (let i = -12; i <= 12; i++) {
        const y0 = i * band;
        const lg = b.createLinearGradient(0, y0, 0, y0 + band);
        const even = ((i % 2) + 2) % 2 === 0;
        if (even) { lg.addColorStop(0, "rgba(255,255,255,0.075)"); lg.addColorStop(0.5, "rgba(255,255,255,0.02)"); lg.addColorStop(1, "rgba(0,0,0,0.10)"); }
        else { lg.addColorStop(0, "rgba(0,0,0,0.10)"); lg.addColorStop(0.5, "rgba(255,255,255,0.025)"); lg.addColorStop(1, "rgba(255,255,255,0.07)"); }
        b.fillStyle = lg; b.fillRect(-1400, y0, 2800, band);
        b.lineWidth = 1.1;
        for (let k = 0; k < band; k += 5) {
          b.strokeStyle = k % 10 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
          b.beginPath(); b.moveTo(-1400, y0 + k); b.lineTo(1400, y0 + k); b.stroke();
        }
      }
      b.restore();

      const wells = [
        [MONTH.x, MONTH.y, MONTH.rp + 40], [WEEK.x, WEEK.y, WEEK.rp + 40], [DATE.x, DATE.y, DATE.rp + 40],
        [MOON.x, MOON.y, MOON.rp + 30], [TOURB.x, TOURB.y, TOURB.r + 40], [0, 0, 150],
      ];
      for (const [x, y, r] of wells) {
        const wg = b.createRadialGradient(x, y, r * 0.6, x, y, r);
        wg.addColorStop(0, "rgba(0,0,0,0.40)"); wg.addColorStop(0.85, "rgba(0,0,0,0.28)"); wg.addColorStop(1, "rgba(0,0,0,0)");
        b.fillStyle = wg; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
      }

      b.save();
      b.globalAlpha = 0.07;
      for (let y = -Rp; y < Rp; y += 34) {
        for (let x = -Rp + ((Math.round(y / 34) % 2) ? 17 : 0); x < Rp; x += 34) {
          b.beginPath(); b.arc(x, y, 15, 0, TAU); b.strokeStyle = "#fff"; b.lineWidth = 1.2; b.stroke();
        }
      }
      b.restore();

      const ig = b.createRadialGradient(0, 0, Rp * 0.86, 0, 0, Rp);
      ig.addColorStop(0, "rgba(0,0,0,0)"); ig.addColorStop(1, "rgba(0,0,0,0.6)");
      b.fillStyle = ig; b.fillRect(-Rp, -Rp, Rp * 2, Rp * 2);
      b.restore();

      // tourbillon fixed seconds ring
      const ringIn = TOURB.r + 8, ringOut = TOURB.r + 36;
      b.save();
      b.translate(TOURB.x, TOURB.y);
      const rg = b.createLinearGradient(-ringOut, -ringOut, ringOut, ringOut);
      rg.addColorStop(0, "#3b3f47"); rg.addColorStop(0.5, "#23262b"); rg.addColorStop(1, "#15171b");
      b.beginPath(); b.arc(0, 0, ringOut, 0, TAU); b.arc(0, 0, ringIn, 0, TAU, true); b.fillStyle = rg; b.fill();
      b.lineWidth = 2; b.strokeStyle = "rgba(220,226,234,0.35)";
      b.beginPath(); b.arc(0, 0, ringOut, 0, TAU); b.stroke();
      b.strokeStyle = "rgba(0,0,0,0.7)";
      b.beginPath(); b.arc(0, 0, ringIn, 0, TAU); b.stroke();
      for (let i = 0; i < 60; i++) {
        const a = i * 6 * RAD - Math.PI / 2;
        const major = i % 5 === 0;
        b.lineWidth = major ? 3.2 : 1.6;
        b.strokeStyle = major ? "rgba(236,240,246,0.9)" : "rgba(200,206,214,0.55)";
        b.beginPath();
        b.moveTo(Math.cos(a) * (ringOut - 3), Math.sin(a) * (ringOut - 3));
        b.lineTo(Math.cos(a) * (ringOut - (major ? 22 : 12)), Math.sin(a) * (ringOut - (major ? 22 : 12)));
        b.stroke();
      }
      b.restore();
    },

    paintBridges(t) {
      // Month / 24h train cock (12)
      strap(t, [[MO_I.x, MO_I.y], [H24.x, H24.y]], 54, []);
      strap(t, [[H24.x - 70, H24.y + 10], [-150, -150], [-196, -96]], 44, [[-186, -104, 0.4]]);
      // Date train cock (3)
      strap(t, [[DATE_I.x, DATE_I.y], [150, 70], [120, 150]], 46, [[124, 138, -0.3]]);
      // Weekday train cock (9)
      strap(t, [[WEEK_I.x, WEEK_I.y], [-150, 70], [-120, 150]], 46, [[-124, 138, 0.3]]);
      // Moon cock (lower left) over the moon pinion
      strap(t, [[MOON_P.x, MOON_P.y], [-236, 150], [-300, 120]], 42, [[-292, 124, 0.8]]);
      // Going-train / tourbillon bridge: from the third wheel down to the tourbillon upper pivot, with side feet
      strap(t, [[-250, 372], [-150, 330], [0, 322], [150, 330], [250, 372]], 50, [[-236, 366, 0.3], [236, 366, -0.8]]);
      strap(t, [[0, 322], [FOURTH.x, FOURTH.y]], 46, []);
      strap(t, [[0, 322], [TOURB.x, TOURB.y]], 40, []);

      ruby(t, H24.x, H24.y, 15);
      ruby(t, MO_I.x, MO_I.y, 13);
      ruby(t, DATE_I.x, DATE_I.y, 13);
      ruby(t, WEEK_I.x, WEEK_I.y, 13);
      ruby(t, MOON_P.x, MOON_P.y, 11);
      ruby(t, THIRD.x, THIRD.y, 12);
      ruby(t, FOURTH.x, FOURTH.y, 12);
      ruby(t, TOURB.x, TOURB.y, 13);
    },

    // Openworked subdial chapter ring: dark translucent annulus with ticks + labels.
    subdialRing(t, cx, cy, rOut, rIn, ticks, labelFn, title) {
      t.save();
      t.translate(cx, cy);
      t.save();
      t.shadowColor = "rgba(0,0,0,0.6)"; t.shadowBlur = 14; t.shadowOffsetX = 5; t.shadowOffsetY = 7;
      const g = t.createRadialGradient(-rOut * 0.3, -rOut * 0.4, rOut * 0.2, 0, 0, rOut);
      g.addColorStop(0, "rgba(34,37,44,0.94)"); g.addColorStop(1, "rgba(12,13,16,0.94)");
      t.beginPath(); t.arc(0, 0, rOut, 0, TAU); t.arc(0, 0, rIn, 0, TAU, true); t.fillStyle = g; t.fill();
      t.restore();
      // rose-gold outer rim + polished inner bevel
      let rg = t.createLinearGradient(-rOut, -rOut, rOut, rOut);
      rg.addColorStop(0, "#fbe3d2"); rg.addColorStop(0.4, "#d9a488"); rg.addColorStop(0.7, "#f1c9b3"); rg.addColorStop(1, "#8e5844");
      t.lineWidth = 5; t.strokeStyle = rg;
      t.beginPath(); t.arc(0, 0, rOut - 1, 0, TAU); t.stroke();
      t.lineWidth = 3; t.strokeStyle = "rgba(230,236,242,0.55)";
      t.beginPath(); t.arc(0, 0, rIn + 1, 0, TAU); t.stroke();
      labelFn(t, rOut, rIn, ticks);
      if (title) {
        t.font = "700 27px " + FONT;
        t.textAlign = "center"; t.textBaseline = "middle";
        t.fillStyle = "rgba(236,200,180,0.95)";
        t.fillText(title, 0, rIn * 0.62);
      }
      t.restore();
    },

    paintSubdials(t) {
      const ML = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
      // MONTH (12 o'clock) on the 12-tooth star
      this.subdialRing(t, MONTH.x, MONTH.y, SUB_R, 92, 12, (c, rOut, rIn) => {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU - Math.PI / 2;
          c.lineWidth = 3; c.strokeStyle = "rgba(240,226,214,0.9)";
          c.beginPath(); c.moveTo(Math.cos(a) * (rOut - 6), Math.sin(a) * (rOut - 6)); c.lineTo(Math.cos(a) * (rOut - 17), Math.sin(a) * (rOut - 17)); c.stroke();
          c.font = "700 36px " + FONT; c.textAlign = "center"; c.textBaseline = "middle";
          c.fillStyle = "#f6efe8";
          c.fillText(ML[i], Math.cos(a) * (rIn + 24), Math.sin(a) * (rIn + 24));
        }
      }, "MONTH");
      // WEEKDAY (9 o'clock) on the 14-tooth / 7-spoke wheel
      const WL = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      this.subdialRing(t, WEEK.x, WEEK.y, SUB_R, 92, 7, (c, rOut, rIn) => {
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * TAU - Math.PI / 2;
          c.lineWidth = 3.4; c.strokeStyle = i === 0 ? "#ff6b7a" : "rgba(240,226,214,0.9)";
          c.beginPath(); c.moveTo(Math.cos(a) * (rOut - 6), Math.sin(a) * (rOut - 6)); c.lineTo(Math.cos(a) * (rOut - 18), Math.sin(a) * (rOut - 18)); c.stroke();
          c.font = "700 29px " + FONT; c.textAlign = "center"; c.textBaseline = "middle";
          c.fillStyle = i === 0 ? "#ff7a86" : "#f6efe8";
          c.fillText(WL[i], Math.cos(a) * (rIn + 25), Math.sin(a) * (rIn + 25));
        }
      }, "DAY");
      // DATE (3 o'clock) on the 31-tooth wheel
      this.subdialRing(t, DATE.x, DATE.y, DATE_SUB_R, 98, 31, (c, rOut, rIn) => {
        for (let d = 1; d <= 31; d++) {
          const a = ((d - 1) / 31) * TAU - Math.PI / 2;
          const major = d === 1 || d % 5 === 0;
          c.lineWidth = major ? 3.2 : 1.6;
          c.strokeStyle = major ? "rgba(244,232,220,0.95)" : "rgba(210,214,222,0.7)";
          c.beginPath(); c.moveTo(Math.cos(a) * (rOut - 5), Math.sin(a) * (rOut - 5)); c.lineTo(Math.cos(a) * (rOut - (major ? 17 : 11)), Math.sin(a) * (rOut - (major ? 17 : 11))); c.stroke();
        }
        const nums = [1, 5, 10, 15, 20, 25, 30];
        c.font = "700 27px " + FONT; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillStyle = "#f6efe8";
        for (const d of nums) {
          const a = ((d - 1) / 31) * TAU - Math.PI / 2;
          c.fillText(String(d), Math.cos(a) * (rIn + 24), Math.sin(a) * (rIn + 24));
        }
      }, "DATE");
    },

    // Rose-gold moon-phase aperture plate: covers the lower part of the moon disc, opening upward.
    // Rose-gold moon-phase aperture: an annular plate that leaves the 59 teeth of the lunar wheel
    // visible all round, covering the lower half of the disc, with the classic opening above the horizon.
    paintMoonAperture(t) {
      const cx = MOON.x, cy = MOON.y;
      const rRim = MOON.rp - MOON_MOD * 1.25;     // inside the tooth roots
      const rSky = MOON.rp - MOON_MOD * 3.2;      // sky opening radius
      t.save();
      t.translate(cx, cy);
      // full annular plate (rose gold) over the disc, then cut the sky opening
      t.save();
      t.shadowColor = "rgba(0,0,0,0.6)"; t.shadowBlur = 16; t.shadowOffsetX = 6; t.shadowOffsetY = 8;
      const pg = t.createLinearGradient(-rRim, -rRim, rRim, rRim);
      pg.addColorStop(0, "#fbe3d2"); pg.addColorStop(0.35, "#e0aa8e"); pg.addColorStop(0.65, "#c98f76"); pg.addColorStop(1, "#8e5844");
      t.beginPath(); t.arc(0, 0, rRim, 0, TAU); t.fillStyle = pg; t.fill();
      t.restore();
      t.save();
      t.globalCompositeOperation = "destination-out";
      t.beginPath();
      t.arc(0, 0, rSky, Math.PI, TAU, false);
      t.closePath();
      t.fill();
      t.restore();
      // bevelled rim of the plate and of the opening
      t.lineWidth = 3.5; t.strokeStyle = "rgba(255,240,228,0.75)";
      t.beginPath(); t.arc(0, 0, rRim - 2, 0, TAU); t.stroke();
      t.lineWidth = 2.5; t.strokeStyle = "rgba(70,36,22,0.8)";
      t.beginPath(); t.arc(0, 0, rRim, 0, TAU); t.stroke();
      t.lineWidth = 4; t.strokeStyle = "rgba(255,236,222,0.85)";
      t.beginPath(); t.arc(0, 0, rSky, Math.PI, TAU, false); t.stroke();
      t.lineWidth = 3; t.strokeStyle = "rgba(70,36,22,0.75)";
      t.beginPath(); t.moveTo(-rSky, 0); t.lineTo(rSky, 0); t.stroke();
      // brushed grain on the plate
      t.save();
      t.beginPath(); t.arc(0, 0, rRim, 0, Math.PI, false); t.arc(0, 0, rSky, Math.PI, 0, true); t.closePath(); t.clip();
      for (let rr = 4; rr < rRim; rr += 3) { t.strokeStyle = Math.round(rr) % 6 === 0 ? "rgba(255,255,255,0.10)" : "rgba(90,40,20,0.06)"; t.lineWidth = 1; t.beginPath(); t.arc(0, 0, rr, 0, Math.PI); t.stroke(); }
      t.restore();
      bluedScrew(t, -rRim * 0.66, rRim * 0.52, 8.5, 0.4);
      bluedScrew(t, rRim * 0.66, rRim * 0.52, 8.5, -0.6);
      t.font = "700 22px " + FONT; t.textAlign = "center"; t.textBaseline = "middle";
      t.fillStyle = "rgba(60,28,16,0.92)";
      t.fillText("MOON PHASE", 0, rRim * 0.66);
      t.restore();
    },

    // Physically shaped phase shadow on whichever gilded moon is in the aperture.
    drawMoonShading(ctx, M, A) {
      const rd = MOON.rp - MOON_MOD * 1.3;
      const rSky = MOON.rp - MOON_MOD * 3.2;
      const rm = rd * 0.36;
      const elong = M.moon.elong;
      ctx.save();
      ctx.beginPath(); ctx.rect(MOON.x - rSky - 2, MOON.y - rSky - 2, (rSky + 2) * 2, rSky + 2); ctx.clip(); // sky opening only
      for (let k = 0; k < 2; k++) {
        const a = -Math.PI / 2 + k * Math.PI + A.moon;
        const mx = MOON.x + Math.cos(a) * rd * 0.55, my = MOON.y + Math.sin(a) * rd * 0.55;
        if (my - MOON.y > rm * 0.6) continue; // hidden behind the plate
        ctx.save();
        ctx.translate(mx, my);
        ctx.beginPath(); ctx.arc(0, 0, rm, 0, TAU); ctx.clip();
        // shadow: dark limb on the right while waxing, on the left while waning
        const waxing = elong < 180;
        const c = Math.cos(elong * RAD);           // +1 new, -1 full
        ctx.beginPath();
        if (waxing) ctx.arc(0, 0, rm, -Math.PI / 2, Math.PI / 2, true);   // left semicircle dark
        else ctx.arc(0, 0, rm, -Math.PI / 2, Math.PI / 2, false);        // right semicircle dark
        // terminator ellipse
        const rx = Math.abs(c) * rm;
        ctx.ellipse(0, 0, Math.max(0.01, rx), rm, 0, Math.PI / 2, -Math.PI / 2, waxing ? c > 0 : c < 0);
        ctx.closePath();
        ctx.fillStyle = "rgba(7,11,30,0.88)";
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    },

    paintDialRing(t) {
      const rOut = 826, rIn = 690;
      t.save();
      const g = t.createRadialGradient(-200, -260, 100, 0, 0, rOut);
      g.addColorStop(0, "#2b2e34"); g.addColorStop(0.6, "#1d1f24"); g.addColorStop(1, "#121316");
      t.beginPath(); t.arc(0, 0, rOut, 0, TAU); t.arc(0, 0, rIn, 0, TAU, true); t.fillStyle = g; t.fill();
      t.save();
      t.beginPath(); t.arc(0, 0, rOut, 0, TAU); t.arc(0, 0, rIn, 0, TAU, true); t.clip();
      t.lineWidth = 1;
      for (let r = rIn; r < rOut; r += 3) {
        t.strokeStyle = (Math.round(r) % 9 === 0) ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.06)";
        t.beginPath(); t.arc(0, 0, r, 0, TAU); t.stroke();
      }
      t.restore();
      let bg = t.createLinearGradient(-rIn, -rIn, rIn, rIn);
      bg.addColorStop(0, "#e9edf1"); bg.addColorStop(0.5, "#7d848d"); bg.addColorStop(1, "#c9ced4");
      t.lineWidth = 7; t.strokeStyle = bg;
      t.beginPath(); t.arc(0, 0, rIn - 2, 0, TAU); t.stroke();
      t.lineWidth = 2; t.strokeStyle = "rgba(0,0,0,0.7)";
      t.beginPath(); t.arc(0, 0, rIn - 6, 0, TAU); t.stroke();

      for (let i = 0; i < 60; i++) {
        const a = i * 6 * RAD - Math.PI / 2;
        const hour = i % 5 === 0;
        const r1 = rOut - 8, r2 = rOut - (hour ? 34 : 22);
        t.lineWidth = hour ? 6 : 2.6;
        t.strokeStyle = hour ? "#f1e3d6" : "rgba(222,226,232,0.75)";
        t.beginPath(); t.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); t.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); t.stroke();
      }
      t.font = "600 78px " + FONT;
      t.textAlign = "center"; t.textBaseline = "middle";
      const rn = 742;
      for (let n = 1; n <= 12; n++) {
        const a = n * 30 * RAD - Math.PI / 2;
        const x = Math.cos(a) * rn, y = Math.sin(a) * rn;
        const label = String(n);
        t.save();
        t.translate(x, y);
        t.shadowColor = "rgba(0,0,0,0.75)"; t.shadowBlur = 8; t.shadowOffsetX = 5; t.shadowOffsetY = 6;
        t.fillStyle = "#cfd4da"; t.fillText(label, 0, 0);
        t.shadowColor = "rgba(0,0,0,0)"; t.shadowBlur = 0; t.shadowOffsetX = 0; t.shadowOffsetY = 0;
        const mg = t.createLinearGradient(-30, -40, 30, 40);
        mg.addColorStop(0, "#ffffff"); mg.addColorStop(0.35, "#e3e7eb"); mg.addColorStop(0.55, "#a9b0b8"); mg.addColorStop(0.75, "#f4f6f8"); mg.addColorStop(1, "#8b929b");
        t.fillStyle = mg; t.fillText(label, 0, 0);
        t.lineWidth = 1.4; t.strokeStyle = "rgba(255,255,255,0.35)"; t.strokeText(label, -0.8, -0.8);
        t.restore();
      }
      t.restore();
    },

    /* ---------- sprites ---------- */
    sprite(name, extent, draw) {
      let sp = this.sprites.get(name);
      if (sp) return sp;
      const s = (this.R / 1000) * this.dpr;
      const pad = 40;
      const sizeUnits = (extent + pad) * 2;
      const px = Math.ceil(sizeUnits * s);
      const c = mkCanvas(px, px);
      const g = c.getContext("2d");
      g.setTransform(s, 0, 0, s, px / 2, px / 2);
      draw(g);
      sp = { c, half: px / 2, units: sizeUnits / 2 };
      this.sprites.set(name, sp);
      return sp;
    },
    blit(ctx, sp, x, y, ang) {
      ctx.save();
      ctx.translate(x, y);
      if (ang) ctx.rotate(ang);
      ctx.drawImage(sp.c, -sp.units, -sp.units, sp.units * 2, sp.units * 2);
      ctx.restore();
    },

    buildSprites() {
      // centre motion works: brass minute wheel (under), drawn separately from steel hour wheel? both coaxial.
      this.spMinuteWheel = this.sprite("mw", MW_RP + MW_MOD, (g) => {
        drawWheel(g, { z: MW_Z, rp: MW_RP, mod: MW_MOD, kind: "brass", spokes: 5, hub: 0.22 });
      });
      this.spH24 = this.sprite("h24", H24.rp + H24_MOD * 1.2, (g) => {
        drawWheel(g, { z: H24.z, rp: H24.rp, mod: H24_MOD, kind: "steel", spokes: 6, hub: 0.2 });
        // pinion of 8 leaves on top (drives the month intermediate)
        drawPinion(g, 8, (2 * 24) / 8, "brass", false);
      });
      this.spMonthI = this.sprite("moi", MO_I.rpw + 8, (g) => {
        drawWheel(g, { z: MO_I.zw, rp: MO_I.rpw, mod: (2 * MO_I.rpw) / MO_I.zw, kind: "brass", spokes: 5, hub: 0.22 });
        drawPinion(g, MO_I.zp, (2 * MO_I.rpp) / MO_I.zp, "steel", false);
      });
      this.spMonth = this.sprite("month", MONTH.rp + MO_MOD, (g) => {
        drawWheel(g, { z: MONTH.z, rp: MONTH.rp, mod: MO_MOD, kind: "brass", spokes: 6, hub: 0.2, toothShape: "star", rimIn: MONTH.rp - MO_MOD * 2.2 });
      });
      this.spDateI = this.sprite("datei", DATE_I.rpw + 8, (g) => {
        drawWheel(g, { z: DATE_I.zw, rp: DATE_I.rpw, mod: (2 * DATE_I.rpw) / DATE_I.zw, kind: "steel", spokes: 5, hub: 0.22 });
        drawPinion(g, DATE_I.zp, (2 * DATE_I.rpp) / DATE_I.zp, "brass", false);
      });
      this.spDate = this.sprite("date", DATE.rp + DATE_MOD, (g) => {
        drawWheel(g, { z: DATE.z, rp: DATE.rp, mod: DATE_MOD, kind: "brass", spokes: 5, hub: 0.18, rimIn: DATE.rp - DATE_MOD * 2.4 });
      });
      this.spWeekI = this.sprite("weeki", WEEK_I.rpw + 8, (g) => {
        drawWheel(g, { z: WEEK_I.zw, rp: WEEK_I.rpw, mod: (2 * WEEK_I.rpw) / WEEK_I.zw, kind: "brass", spokes: 6, hub: 0.22 });
        drawPinion(g, WEEK_I.zp, (2 * WEEK_I.rpp) / WEEK_I.zp, "steel", false);
      });
      this.spWeek = this.sprite("week", WEEK.rp + WEEK_MOD, (g) => {
        drawWheel(g, { z: WEEK.z, rp: WEEK.rp, mod: WEEK_MOD, kind: "steel", spokes: 7, hub: 0.2, rimIn: WEEK.rp - WEEK_MOD * 2.2 });
      });
      this.spMoonP = this.sprite("moonp", 30, (g) => {
        drawPinion(g, MOON_P.z, (2 * 17) / MOON_P.z, "steel");
      });
      this.spMoon = this.sprite("moon", MOON.rp + MOON_MOD * 1.5, (g) => {
        // 59-tooth lunar wheel carrying the midnight-blue enamelled moon disc
        drawWheel(g, { z: MOON.z, rp: MOON.rp, mod: MOON_MOD, kind: "brass", spokes: 0, hubBoss: false });
        const rd = MOON.rp - MOON_MOD * 1.3;
        const dg = g.createRadialGradient(-rd * 0.3, -rd * 0.3, rd * 0.1, 0, 0, rd);
        dg.addColorStop(0, "#1d2f6b"); dg.addColorStop(0.6, "#12204d"); dg.addColorStop(1, "#070d26");
        g.beginPath(); g.arc(0, 0, rd, 0, TAU); g.fillStyle = dg; g.fill();
        g.lineWidth = 2; g.strokeStyle = "rgba(230,190,120,0.7)"; g.stroke();
        // stars
        let seed = 7;
        const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (let i = 0; i < 46; i++) {
          const a = rnd() * TAU, rr = Math.sqrt(rnd()) * rd * 0.94;
          const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
          const s = 1.2 + rnd() * 2.2;
          g.beginPath(); g.arc(x, y, s, 0, TAU);
          g.fillStyle = rnd() > 0.8 ? "rgba(255,226,160,0.95)" : "rgba(235,240,255,0.85)"; g.fill();
        }
        // two gilded moons opposite each other
        for (let k = 0; k < 2; k++) {
          const a = -Math.PI / 2 + k * Math.PI;
          g.save();
          g.translate(Math.cos(a) * rd * 0.55, Math.sin(a) * rd * 0.55);
          g.rotate(a + Math.PI / 2);
          drawGoldenMoon(g, rd * 0.36);
          g.restore();
        }
      });
      this.spThird = this.sprite("third", THIRD.rp + 8, (g) => {
        drawWheel(g, { z: THIRD.z, rp: THIRD.rp, mod: (2 * THIRD.rp) / THIRD.z, kind: "brass", spokes: 5, hub: 0.2 });
      });
      this.spFourth = this.sprite("fourth", FOURTH.rp + 8, (g) => {
        drawWheel(g, { z: FOURTH.z, rp: FOURTH.rp, mod: (2 * FOURTH.rp) / FOURTH.z, kind: "steel", spokes: 4, hub: 0.24 });
      });
    },

    /* ---------- time model ---------- */
    model(t) {
      const d = t.date instanceof Date ? t.date : new Date();
      const ms = t.ms != null ? t.ms : d.getMilliseconds();
      const sec = t.s + ms / 1000;
      const minute = t.m + sec / 60;
      const hour = (t.h % 12) + minute / 60;
      const sod = t.h * 3600 + t.m * 60 + sec;
      const dayFrac = sod / 86400;
      const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const mp = moonPhase(d);
      return {
        d, sec, minute, hour, sod, dayFrac, dim,
        monthPos: d.getMonth() + ((d.getDate() - 1) + dayFrac) / dim,      // 0..12
        weekPos: d.getDay() + dayFrac,                                     // 0..7
        datePos: (d.getDate() - 1) + dayFrac,                              // 0..31
        moon: mp,
        epochS: d.getTime() / 1000,
      };
    },

    /* Coupled gear angles (radians). Pointer-carrying wheels are aligned so that the hand on the
       arbor points at the indication; driving wheels are phased backwards through the meshes. */
    angles(M) {
      const A = {};
      // centre: minute wheel turns once per hour (clockwise), hour wheel once per 12 h.
      A.minuteWheel = M.minute * 6 * RAD;
      A.hourWheel = M.hour * 30 * RAD;

      // Month star: tooth pitch 30°, one tooth per month -> rotate by monthPos * 30°.
      // The month hand is fixed on the arbor pointing at the tooth that faces 12 at month start.
      A.month = M.d.getMonth() * (TAU / 12);   // stepped: points exactly at the current month
      // intermediate pinion drives the star: invert meshFromPinion
      A.monthI = invertPinionToWheel(A.month, MO_I.zp, MONTH.z, MO_I, MONTH);
      // 24h pinion (8) drives intermediate wheel (62)
      A.h24 = invertWheelToPinion(A.monthI, 8, MO_I.zw, H24, MO_I);

      // Date wheel: 31 teeth, one tooth per day.
      A.date = M.datePos * (TAU / 31);
      A.dateI = invertPinionToWheel(A.date, DATE_I.zp, DATE.z, DATE_I, DATE);

      // Weekday wheel: 14 teeth, 2 teeth per day.
      A.week = M.weekPos * (TAU / 7);
      A.weekI = invertPinionToWheel(A.week, WEEK_I.zp, WEEK.z, WEEK_I, WEEK);

      // Moon disc: one revolution per two synodic months; the displayed moon sits at the top of the
      // aperture at full moon and is hidden below at new moon. Disc angle = (elong - 180°)/2.
      A.moon = (M.moon.elong - 180) / 2 * RAD;
      A.moonP = invertPinionToWheel(A.moon, MOON_P.z, MOON.z, MOON_P, MOON);

      // Going train to the tourbillon: minute wheel (1 rev/h) -> third -> fourth (1 rev/min).
      A.third = meshWheel(A.minuteWheel, MW_Z, THIRD.z, C, THIRD);
      A.fourth = meshWheel(A.third, THIRD.z, FOURTH.z, THIRD, FOURTH);
      return A;
    },

    drawTrain(ctx, A) {
      this.blit(ctx, this.spMoon, MOON.x, MOON.y, A.moon);
      this.blit(ctx, this.spMoonP, MOON_P.x, MOON_P.y, A.moonP);
      this.blit(ctx, this.spMonth, MONTH.x, MONTH.y, A.month);
      this.blit(ctx, this.spWeek, WEEK.x, WEEK.y, A.week);
      this.blit(ctx, this.spDate, DATE.x, DATE.y, A.date);
      this.blit(ctx, this.spMonthI, MO_I.x, MO_I.y, A.monthI);
      this.blit(ctx, this.spH24, H24.x, H24.y, A.h24);
      this.blit(ctx, this.spDateI, DATE_I.x, DATE_I.y, A.dateI);
      this.blit(ctx, this.spWeekI, WEEK_I.x, WEEK_I.y, A.weekI);
      this.blit(ctx, this.spThird, THIRD.x, THIRD.y, A.third);
      this.blit(ctx, this.spFourth, FOURTH.x, FOURTH.y, A.fourth);
      this.blit(ctx, this.spMinuteWheel, 0, 0, A.minuteWheel);
    },

    drawTourbillon(ctx, sec, epochS) {
      const cage = sec * 6 * RAD;
      const cx = TOURB.x, cy = TOURB.y, r = TOURB.r;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 22; ctx.shadowOffsetX = 10; ctx.shadowOffsetY = 14;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(0, 0, r + 5, 0, TAU); ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(10,11,14,0.9)"; ctx.stroke();

      ctx.rotate(cage);
      let g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, "#c5cbd2"); g.addColorStop(0.55, "#858c95"); g.addColorStop(0.8, "#e2e6ea"); g.addColorStop(1, "#5b626b");
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.arc(0, 0, r - 16, 0, TAU, true);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(20,22,26,0.8)";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r - 16, 0, TAU); ctx.stroke();

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i / 3) * TAU);
        ctx.beginPath();
        ctx.moveTo(-13, -(r - 14));
        ctx.quadraticCurveTo(-21, -r * 0.55, -10, -28);
        ctx.lineTo(10, -28);
        ctx.quadraticCurveTo(21, -r * 0.55, 13, -(r - 14));
        ctx.closePath();
        const ag = ctx.createLinearGradient(-20, 0, 20, 0);
        ag.addColorStop(0, "#8d949d"); ag.addColorStop(0.45, "#f3f5f7"); ag.addColorStop(1, "#767d86");
        ctx.fillStyle = ag; ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;

      const osc = Math.sin(TAU * 4 * epochS) * 135 * RAD;
      const rb = r * 0.60;
      ctx.save();
      ctx.rotate(osc);
      ctx.save();
      const breath = 1 + 0.06 * Math.sin(TAU * 4 * epochS);
      ctx.beginPath();
      const turns = 6;
      for (let k = 0; k <= 360; k++) {
        const u = k / 360;
        const a = u * turns * TAU;
        const rr = (7 + u * rb * 0.62) * breath;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 2.2; ctx.strokeStyle = "#3b66d6"; ctx.stroke();
      ctx.lineWidth = 0.9; ctx.strokeStyle = "rgba(180,205,255,0.7)"; ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
      const bg = ctx.createLinearGradient(-rb, -rb, rb, rb);
      bg.addColorStop(0, "#fbe9ad"); bg.addColorStop(0.4, "#d4a94e"); bg.addColorStop(0.7, "#f1d68a"); bg.addColorStop(1, "#8c6522");
      ctx.beginPath(); ctx.arc(0, 0, rb, 0, TAU); ctx.arc(0, 0, rb - 11, 0, TAU, true);
      ctx.fillStyle = bg; ctx.fill();
      ctx.restore();
      ctx.lineWidth = 1.6; ctx.strokeStyle = "rgba(70,46,8,0.8)";
      ctx.beginPath(); ctx.arc(0, 0, rb, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, rb - 11, 0, TAU); ctx.stroke();
      ctx.lineWidth = 8;
      const armG = ctx.createLinearGradient(0, -rb, 0, rb);
      armG.addColorStop(0, "#f6dc8e"); armG.addColorStop(1, "#a87c2a");
      ctx.strokeStyle = armG;
      ctx.beginPath(); ctx.moveTo(0, -rb + 6); ctx.lineTo(0, rb - 6); ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        const x = Math.cos(a) * (rb - 5.5), y = Math.sin(a) * (rb - 5.5);
        ctx.beginPath(); ctx.arc(x, y, 4.6, 0, TAU);
        ctx.fillStyle = i % 3 === 0 ? "#f4f6f8" : "#e0b85a"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(40,30,8,0.8)"; ctx.stroke();
      }
      ctx.restore();

      ruby(ctx, 0, 0, 8, false);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-4, -(r - 18));
      ctx.lineTo(4, -(r - 18));
      ctx.lineTo(1.6, -(r + 26));
      ctx.lineTo(0, -(r + 34));
      ctx.lineTo(-1.6, -(r + 26));
      ctx.closePath();
      const sg = ctx.createLinearGradient(-4, 0, 4, 0);
      sg.addColorStop(0, "#1a2f8a"); sg.addColorStop(0.5, "#5d86ff"); sg.addColorStop(1, "#14266e");
      ctx.fillStyle = sg; ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(0, r - 8, 6, 0, TAU); ctx.fillStyle = "#2a4bb8"; ctx.fill();

      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - Math.PI / 2;
        bluedScrew(ctx, Math.cos(a) * (r - 8), Math.sin(a) * (r - 8), 5.5, a);
      }
      ctx.restore();
    },

    // small pointer hands on the complication arbors (drawn above the subdial rings)
    drawComplicationHands(ctx, A) {
      const ptr = (cx, cy, ang, len, w, color) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 5; ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.moveTo(0, -len);
        ctx.lineTo(w, -len * 0.42);
        ctx.lineTo(w * 0.55, len * 0.28);
        ctx.lineTo(-w * 0.55, len * 0.28);
        ctx.lineTo(-w, -len * 0.42);
        ctx.closePath();
        ctx.fillStyle = color === "blue" ? "#2f55c8" : "#e9c2ad";
        ctx.fill();
        ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        const g = ctx.createLinearGradient(-w, 0, w, 0);
        if (color === "blue") { g.addColorStop(0, "#14266e"); g.addColorStop(0.45, "#7ea0ff"); g.addColorStop(1, "#1a2f8a"); }
        else { g.addColorStop(0, "#8e5844"); g.addColorStop(0.4, "#ffe6d6"); g.addColorStop(1, "#b8755a"); }
        ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 2.4; ctx.strokeStyle = "rgba(10,10,14,0.9)"; ctx.stroke();
        ctx.restore();
        ruby(ctx, cx, cy, 9, true);
      };
      ptr(MONTH.x, MONTH.y, A.month, 118, 13, "blue");
      ptr(WEEK.x, WEEK.y, A.week, 118, 13, "rose");
      ptr(DATE.x, DATE.y, A.date + TAU / 31 * 0, 124, 13, "blue");
    },

    drawHands(ctx, hour, minute, sec, dpr) {
      const k = this.R / 470;
      const shadow = (dist, blur, alpha) => {
        ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
        ctx.shadowBlur = blur * k * dpr;
        ctx.shadowOffsetX = dist * 0.7314 * k * dpr;
        ctx.shadowOffsetY = dist * 0.6820 * k * dpr;
      };
      const noShadow = () => { ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };
      ctx.save();

      const sword = (len, tail, w, slotFrom, slotTo) => {
        // dark bevel outline
        swordPath(ctx, len, tail, w);
        shadow(16, 9, 0.75);
        ctx.fillStyle = "#1a120e"; ctx.fill();
        noShadow();
        // rose-gold body
        swordPath(ctx, len, tail, w);
        const rg = ctx.createLinearGradient(-w, 0, w, 0);
        rg.addColorStop(0, "#7a4634"); rg.addColorStop(0.22, "#f6d3bf"); rg.addColorStop(0.5, "#e2a98d"); rg.addColorStop(0.78, "#fff0e6"); rg.addColorStop(1, "#8a503c");
        ctx.fillStyle = rg; ctx.fill();
        ctx.lineWidth = 5; ctx.strokeStyle = "rgba(28,16,12,0.95)"; ctx.stroke();
        // bright luminous ivory core
        swordPath(ctx, len * 0.93, tail * 0.55, w * 0.56);
        const lg = ctx.createLinearGradient(0, -len, 0, tail);
        lg.addColorStop(0, "#ffffff"); lg.addColorStop(0.5, "#f4ffe9"); lg.addColorStop(1, "#d8f7c8");
        ctx.save();
        ctx.shadowColor = "rgba(190,255,190,0.65)"; ctx.shadowBlur = 12 * k * dpr;
        ctx.fillStyle = lg; ctx.fill();
        ctx.restore();
        // central facet ridge
        ctx.beginPath(); ctx.moveTo(0, -len * 0.97); ctx.lineTo(0, tail * 0.9);
        ctx.lineWidth = 2.4; ctx.strokeStyle = "rgba(120,70,50,0.55)"; ctx.stroke();
        void slotFrom; void slotTo;
      };

      // HOUR hand -> 0.60 R
      ctx.save();
      ctx.rotate(hour * 30 * RAD);
      sword(600, 130, 62);
      ctx.restore();

      // MINUTE hand -> 0.84 R
      ctx.save();
      ctx.rotate(minute * 6 * RAD);
      sword(840, 160, 50);
      ctx.restore();

      // SECOND hand -> 0.86 R, blued steel with crimson tip and counterweight
      ctx.save();
      ctx.rotate(sec * 6 * RAD);
      shadow(24, 10, 0.7);
      ctx.beginPath();
      ctx.moveTo(-7, 250);
      ctx.lineTo(7, 250);
      ctx.lineTo(3.2, -800);
      ctx.lineTo(-3.2, -800);
      ctx.closePath();
      const bl = ctx.createLinearGradient(-7, 0, 7, 0);
      bl.addColorStop(0, "#0e1c5c"); bl.addColorStop(0.45, "#6f95ff"); bl.addColorStop(1, "#14266e");
      ctx.fillStyle = bl; ctx.fill();
      noShadow();
      ctx.lineWidth = 2.5; ctx.strokeStyle = "rgba(4,6,20,0.9)"; ctx.stroke();
      // crimson tip
      ctx.beginPath();
      ctx.moveTo(0, -862);
      ctx.lineTo(6, -820);
      ctx.lineTo(3.4, -740);
      ctx.lineTo(-3.4, -740);
      ctx.lineTo(-6, -820);
      ctx.closePath();
      ctx.fillStyle = "#e0183c"; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(40,0,10,0.9)"; ctx.stroke();
      // counterweight ring
      ctx.beginPath(); ctx.arc(0, 190, 30, 0, TAU); ctx.lineWidth = 12; ctx.strokeStyle = bl; ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(4,6,20,0.8)";
      ctx.beginPath(); ctx.arc(0, 190, 36, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 190, 24, 0, TAU); ctx.stroke();
      ctx.restore();

      // centre cap
      ctx.save();
      shadow(6, 4, 0.7);
      ctx.beginPath(); ctx.arc(0, 0, 36, 0, TAU); ctx.fillStyle = "#c98f76"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(-10, -12, 2, 0, 0, 32);
      cap.addColorStop(0, "#fff1e8"); cap.addColorStop(0.5, "#e0aa8e"); cap.addColorStop(1, "#7a4634");
      ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ruby(ctx, 0, 0, 13, false);
      ctx.restore();
      ctx.restore();
    },

    update(t) {
      this.lastT = t;
      if (!this.w || !this.h) return;
      const hadSprites = this.sprites.size > 0;
      const before = this.cacheKey;
      this.buildCache();
      if (!hadSprites || before !== this.cacheKey || !this.spMonth) this.buildSprites();

      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.base, 0, 0);
      const s = (this.R / 1000) * dpr;
      ctx.setTransform(s, 0, 0, s, this.cx * dpr, this.cy * dpr);

      const M = this.model(t);
      const A = this.angles(M);

      this.drawTrain(ctx, A);
      this.drawTourbillon(ctx, M.sec, M.epochS);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.top, 0, 0);
      ctx.setTransform(s, 0, 0, s, this.cx * dpr, this.cy * dpr);
      this.drawMoonShading(ctx, M, A);
      this.drawComplicationHands(ctx, A);
      this.drawHands(ctx, M.hour, M.minute, M.sec, dpr);

      const d = M.d;
      const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const MO = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      this.canvas.dataset.tourbillon = WD[d.getDay()] + " " + d.getDate() + " " + MO[d.getMonth()] + " " + d.getFullYear()
        + " | moon " + M.moon.name + " " + Math.round(M.moon.illum * 100) + "% elong " + M.moon.elong.toFixed(1) + " age " + M.moon.age.toFixed(2) + "d";
    },
  };

  /* ---------------- utilities ---------------- */
  function swordPath(ctx, len, tail, w) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(w, -len * 0.30);
    ctx.lineTo(w * 0.62, tail);
    ctx.lineTo(-w * 0.62, tail);
    ctx.lineTo(-w, -len * 0.30);
    ctx.closePath();
  }

  function drawGoldenMoon(g, r) {
    const mg = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    mg.addColorStop(0, "#fff6cf"); mg.addColorStop(0.55, "#f0cc6a"); mg.addColorStop(1, "#b8862c");
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = mg; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = "rgba(90,60,10,0.8)"; g.stroke();
    // face: two eyes and smile, plus craters
    g.fillStyle = "rgba(110,72,14,0.75)";
    g.beginPath(); g.arc(-r * 0.32, -r * 0.12, r * 0.08, 0, TAU); g.fill();
    g.beginPath(); g.arc(r * 0.30, -r * 0.12, r * 0.08, 0, TAU); g.fill();
    g.lineWidth = r * 0.07; g.strokeStyle = "rgba(110,72,14,0.75)";
    g.beginPath(); g.arc(0, r * 0.05, r * 0.42, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
    g.fillStyle = "rgba(170,120,40,0.35)";
    g.beginPath(); g.arc(r * 0.35, r * 0.38, r * 0.14, 0, TAU); g.fill();
    g.beginPath(); g.arc(-r * 0.45, r * 0.3, r * 0.1, 0, TAU); g.fill();
  }

  // invert meshFromPinion: given driven wheel angle, find driver arbor angle
  function invertPinionToWheel(aWheel, zP, zW, driverArbor, drivenWheel) {
    const phi = dirAngle(driverArbor, drivenWheel);
    const base = phi + Math.PI + Math.PI / zW;
    const aPin = phi - (aWheel - base) * (zW / zP);
    return aPin - Math.PI / zP;
  }
  // invert meshPinion: pinion (zP) on driven arbor driven by wheel zD; given pinion angle find driver wheel angle
  function invertWheelToPinion(aPinion, zD, zP, driver, driven) {
    const phi = dirAngle(driver, driven);
    const base = phi + Math.PI + Math.PI / zP;
    return phi - (aPinion - base) * (zP / zD);
  }

  function brushedRing(b, rOut, rIn, alpha, warm) {
    b.save();
    b.beginPath(); b.arc(0, 0, rOut, 0, TAU); b.arc(0, 0, rIn, 0, TAU, true); b.clip();
    b.lineWidth = 1.2;
    for (let r = rIn; r < rOut; r += 2.5) {
      const on = Math.round(r * 2) % 5 === 0;
      b.strokeStyle = on ? "rgba(255,255,255," + alpha + ")" : (warm ? "rgba(90,40,20," + alpha * 0.6 + ")" : "rgba(0,0,0," + alpha * 0.6 + ")");
      b.beginPath(); b.arc(0, 0, r, 0, TAU); b.stroke();
    }
    b.restore();
  }

  function smoothPath(p, pts) {
    p.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) { p.lineTo(pts[1][0], pts[1][1]); return; }
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      p.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    p.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }

  function strap(t, pts, width, screws) {
    const stroke = (dx, dy) => { t.save(); t.translate(dx, dy); t.beginPath(); smoothPath(t, pts); t.stroke(); t.restore(); };
    const g = t.createLinearGradient(-500, -500, 500, 500);
    g.addColorStop(0, "#eef1f4"); g.addColorStop(0.35, "#c3c9d0"); g.addColorStop(0.6, "#9aa1aa"); g.addColorStop(0.82, "#d6dade"); g.addColorStop(1, "#6d747d");
    t.save();
    t.lineCap = "round"; t.lineJoin = "round";
    t.shadowColor = "rgba(0,0,0,0.65)"; t.shadowBlur = 24; t.shadowOffsetX = 11; t.shadowOffsetY = 15;
    t.lineWidth = width; t.strokeStyle = "#a6adb5";
    stroke(0, 0);
    t.restore();
    t.save(); t.lineCap = "round"; t.lineJoin = "round";
    t.lineWidth = width + 4; t.strokeStyle = "rgba(18,20,24,0.9)"; stroke(0, 0);
    t.lineWidth = width; t.strokeStyle = g; stroke(0, 0);
    t.lineWidth = Math.max(2, width * 0.10);
    t.strokeStyle = "rgba(255,255,255,0.6)"; stroke(-width * 0.40, -width * 0.40);
    t.strokeStyle = "rgba(50,55,62,0.55)"; stroke(width * 0.40, width * 0.40);
    t.lineWidth = width * 0.74; t.strokeStyle = g; stroke(0, 0);
    t.lineWidth = 1.2;
    for (let k = -3; k <= 3; k++) {
      t.strokeStyle = k % 2 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.07)";
      stroke(k * width * 0.09, -k * width * 0.05);
    }
    t.restore();
    for (const [x, y, a] of screws) bluedScrew(t, x, y, Math.min(15, width * 0.24), a);
  }

  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(tourbillon);
  window.TOURBILLON_FACE = tourbillon;
})();
