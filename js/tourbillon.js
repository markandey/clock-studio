/* Clock Studio — "Skeleton Tourbillon" watch face.
   Haute-horlogerie openworked mechanical movement rendered on canvas:
   stepped brushed steel + rose-gold bezel, anthracite Côtes de Genève mainplate,
   rhodium bridges with ruby jewels and blued screws, mainspring barrel at 12,
   a coupled brass/steel gear train, and a 60-second tourbillon cage at 6.
   Everything is driven deterministically by the active clock time (t.date).
   Static layers (backdrop, case, bezel, dial ring, plate, bridges) are cached per canvas size. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180;
  const FONT = '"Helvetica Neue", Helvetica, Arial, "Segoe UI", sans-serif';

  /* ---------------- gear train layout (dial units, R = 1000) ----------------
     Each mesh: the driven member's pitch radius + driver pitch radius = centre distance.
     Wheels carry teeth on their rim; pinions are small leaves on the same arbor as a wheel. */
  const MOD = 8.0; // module (tooth size) in dial units
  const pr = (z) => (MOD * z) / 2;
  // angles in dial coords: 0 = +x (3 o'clock), +90 = +y (6 o'clock)
  function polar(from, dist, deg) { const a = deg * RAD; return { x: from.x + dist * Math.cos(a), y: from.y + dist * Math.sin(a) }; }

  /* Wheel-to-wheel train. Barrel (12) -> intermediate wheel -> centre wheel -> third wheel ->
     fourth wheel -> escape wheel. Every mesh is rim-to-rim so teeth visibly interlock. */
  const BARREL = { x: 0, y: -380, z: 44 };
  const LEFT = Object.assign(polar(BARREL, pr(44) + pr(32), 125), { z: 32 });     // intermediate wheel
  const CENTER = Object.assign(polar(LEFT, pr(32) + pr(50), 35), { z: 50 });
  const THIRD = Object.assign(polar(CENTER, pr(50) + pr(38), -20), { z: 38 });
  const FOURTH = Object.assign(polar(THIRD, pr(38) + pr(30), 75), { z: 30 });
  const ESCAPE = Object.assign(polar(FOURTH, pr(30) + pr(16), 165), { z: 16 });

  const TOURB = { x: 0, y: 400, r: 176 };

  /* ---------------- helpers ---------------- */
  function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }

  function gearOutline(ctx, z, rp, mod, toothShape) {
    // involute-like teeth: narrow flat tip, curved flanks, rounded root
    const ra = rp + mod * (toothShape === "escape" ? 1.0 : 0.95);
    const rd = rp - mod * 1.2;
    const pitch = TAU / z;
    ctx.beginPath();
    for (let i = 0; i < z; i++) {
      const a = i * pitch;
      const P = (r, ang) => [r * Math.cos(ang), r * Math.sin(ang)];
      if (toothShape === "escape") {
        // club/ratchet teeth of an escape wheel
        let p = P(rd, a - pitch * 0.5);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
        p = P(rd, a - pitch * 0.12); ctx.lineTo(p[0], p[1]);
        p = P(ra, a + pitch * 0.10); ctx.lineTo(p[0], p[1]);
        p = P(ra * 0.985, a + pitch * 0.2); ctx.lineTo(p[0], p[1]);
        p = P(rd, a + pitch * 0.5); ctx.lineTo(p[0], p[1]);
        continue;
      }
      const rootHalf = pitch * 0.27, tipHalf = pitch * 0.15;
      let p = P(rd, a - pitch * 0.5);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      // root arc to the rising flank
      p = P(rd, a - rootHalf - pitch * 0.04); ctx.lineTo(p[0], p[1]);
      // rising flank (slight curve)
      let c1 = P(rp - mod * 0.1, a - rootHalf + pitch * 0.02), e1 = P(ra, a - tipHalf);
      ctx.quadraticCurveTo(c1[0], c1[1], e1[0], e1[1]);
      // tip
      p = P(ra, a + tipHalf); ctx.lineTo(p[0], p[1]);
      // falling flank
      let c2 = P(rp - mod * 0.1, a + rootHalf - pitch * 0.02), e2 = P(rd, a + rootHalf + pitch * 0.04);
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
      g.addColorStop(0, "#f8dccb"); g.addColorStop(0.3, "#e2ad93"); g.addColorStop(0.55, "#c98a70");
      g.addColorStop(0.78, "#f0c6b0"); g.addColorStop(1, "#8d5642");
    } else {
      g.addColorStop(0, "#f4f6f8"); g.addColorStop(0.3, "#c9cfd6"); g.addColorStop(0.52, "#9aa2ac");
      g.addColorStop(0.75, "#dfe3e8"); g.addColorStop(1, "#666e78");
    }
    return g;
  }

  // Draw a spoked wheel centred at origin in current transform. rims in dial units.
  function drawWheel(ctx, o) {
    const { z, rp, mod, kind, spokes = 5, hub = 0.2, shadow = true } = o;
    const ra = rp + mod;
    ctx.save();
    if (shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = o.shadowBlur || 10;
      ctx.shadowOffsetX = o.shadowDx || 5;
      ctx.shadowOffsetY = o.shadowDy || 6;
    }
    gearOutline(ctx, z, rp, mod, o.toothShape);
    ctx.fillStyle = metalGrad(ctx, ra, kind);
    ctx.fill();
    ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
    ctx.lineWidth = Math.max(0.6, mod * 0.12);
    ctx.strokeStyle = kind === "brass" ? "rgba(80,52,10,0.75)" : "rgba(40,46,54,0.75)";
    ctx.stroke();

    // cut-outs between spokes (skeleton wheel): punch dark holes
    const rimIn = rp - mod * 1.2 - mod * 1.35;       // inner edge of rim
    const hubR = rp * hub + mod * 0.6;
    if (rimIn > hubR + mod) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      const sw = pitchSpokeHalf(spokes);
      for (let i = 0; i < spokes; i++) {
        const a0 = (i / spokes) * TAU + sw, a1 = ((i + 1) / spokes) * TAU - sw;
        ctx.beginPath();
        ctx.arc(0, 0, rimIn, a0, a1);
        ctx.arc(0, 0, hubR, a1, a0, true);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      // inner bevel highlights on the rim and hub edges
      ctx.lineWidth = Math.max(0.6, mod * 0.16);
      ctx.strokeStyle = kind === "brass" ? "rgba(255,236,180,0.55)" : "rgba(255,255,255,0.5)";
      ctx.beginPath(); ctx.arc(0, 0, rimIn, 0, TAU); ctx.stroke();
      ctx.strokeStyle = kind === "brass" ? "rgba(90,60,14,0.6)" : "rgba(30,34,40,0.55)";
      ctx.beginPath(); ctx.arc(0, 0, rimIn - mod * 0.22, 0, TAU); ctx.stroke();
      // circular brushing on rim
      ctx.save();
      gearOutline(ctx, z, rp, mod, o.toothShape);
      ctx.clip();
      ctx.globalAlpha = 0.12;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(0.5, mod * 0.08);
      for (let rr = rimIn + mod * 0.4; rr < rp; rr += mod * 0.45) { ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
    // hub boss
    const hg = ctx.createRadialGradient(-hubR * 0.35, -hubR * 0.4, hubR * 0.1, 0, 0, hubR);
    hg.addColorStop(0, "#ffffff"); hg.addColorStop(0.5, kind === "brass" ? "#e6c36e" : "#c3c9d0"); hg.addColorStop(1, kind === "brass" ? "#8a6320" : "#5d656f");
    ctx.beginPath(); ctx.arc(0, 0, hubR, 0, TAU); ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
  }
  function pitchSpokeHalf(spokes) { return (TAU / spokes) * (spokes >= 6 ? 0.13 : 0.15); }

  function drawPinion(ctx, z, mod, kind) {
    const rp = (mod * z) / 2;
    const ra = rp + mod * 0.9, rd = rp - mod * 0.8;
    const pitch = TAU / z;
    ctx.beginPath();
    for (let i = 0; i < z; i++) {
      const a = i * pitch;
      const P = (r, ang) => [r * Math.cos(ang), r * Math.sin(ang)];
      let p = P(rd, a - pitch * 0.5);
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      p = P(rd, a - pitch * 0.2); ctx.lineTo(p[0], p[1]);
      // rounded leaf tip
      const t1 = P(ra, a - pitch * 0.1), t2 = P(ra, a + pitch * 0.1), tc = P(ra + mod * 0.25, a);
      ctx.lineTo(t1[0], t1[1]);
      ctx.quadraticCurveTo(tc[0], tc[1], t2[0], t2[1]);
      p = P(rd, a + pitch * 0.2); ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.fillStyle = metalGrad(ctx, ra, kind || "steel");
    ctx.fill();
    ctx.lineWidth = Math.max(0.5, mod * 0.1);
    ctx.strokeStyle = "rgba(30,34,40,0.7)";
    ctx.stroke();
  }

  function ruby(ctx, x, y, r, chaton) {
    // gold/steel chaton setting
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
    // polished table facet
    ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, TAU); ctx.strokeStyle = "rgba(255,190,215,0.35)"; ctx.lineWidth = Math.max(0.4, r * 0.07); ctx.stroke();
    // specular highlight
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
    // slot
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
    // chamfer ring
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
      cv.setAttribute("aria-label", "Skeleton Tourbillon clock: openworked mechanical movement with a rotating tourbillon cage at 6 o'clock");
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
      const s = (this.R / 1000) * this.dpr; // device px per dial unit
      const b = base.getContext("2d");
      b.setTransform(1, 0, 0, 1, 0, 0);
      b.clearRect(0, 0, W, H);
      b.setTransform(s, 0, 0, s, this.cx * this.dpr, this.cy * this.dpr);
      this.paintBackdrop(b, W, H, s);
      this.paintCase(b);
      this.paintPlate(b);
      const t = top.getContext("2d");
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.clearRect(0, 0, W, H);
      t.setTransform(s, 0, 0, s, this.cx * this.dpr, this.cy * this.dpr);
      this.paintBridges(t);
      this.paintDialRing(t);
      this.base = base; this.top = top; this.cacheKey = key;
      this.sprites.clear();
    },

    paintBackdrop(b, W, H, s) {
      b.save();
      b.setTransform(1, 0, 0, 1, 0, 0);
      const g = b.createRadialGradient(W * 0.5, H * 0.42, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      g.addColorStop(0, "#16181d"); g.addColorStop(0.6, "#0b0c10"); g.addColorStop(1, "#050507");
      b.fillStyle = g; b.fillRect(0, 0, W, H);
      b.restore();
      void s;
    },

    paintCase(b) {
      // case shadow on backdrop
      b.save();
      b.shadowColor = "rgba(0,0,0,0.75)"; b.shadowBlur = 60; b.shadowOffsetX = 14; b.shadowOffsetY = 22;
      b.beginPath(); b.arc(0, 0, 1000, 0, TAU); b.fillStyle = "#111"; b.fill();
      b.restore();

      // outer polished steel flank
      let g = b.createLinearGradient(-700, -700, 700, 700);
      g.addColorStop(0, "#f2f4f6"); g.addColorStop(0.25, "#a7adb5"); g.addColorStop(0.5, "#6d737b"); g.addColorStop(0.72, "#c9ced4"); g.addColorStop(1, "#4b5057");
      b.beginPath(); b.arc(0, 0, 1000, 0, TAU); b.fillStyle = g; b.fill();

      // stepped brushed steel bezel
      g = b.createLinearGradient(-650, -650, 650, 650);
      g.addColorStop(0, "#e6e9ec"); g.addColorStop(0.3, "#b3b9c0"); g.addColorStop(0.55, "#8b9199"); g.addColorStop(0.8, "#cdd2d7"); g.addColorStop(1, "#6a7078");
      b.beginPath(); b.arc(0, 0, 982, 0, TAU); b.fillStyle = g; b.fill();
      brushedRing(b, 982, 905, 0.10);

      // rose-gold / champagne inner step
      b.save();
      b.shadowColor = "rgba(0,0,0,0.5)"; b.shadowBlur = 14; b.shadowOffsetX = 4; b.shadowOffsetY = 6;
      g = b.createLinearGradient(-600, -600, 600, 600);
      g.addColorStop(0, "#fbe3d2"); g.addColorStop(0.28, "#e6b59c"); g.addColorStop(0.52, "#c98f76"); g.addColorStop(0.76, "#f1c9b3"); g.addColorStop(1, "#8e5844");
      b.beginPath(); b.arc(0, 0, 905, 0, TAU); b.fillStyle = g; b.fill();
      b.restore();
      brushedRing(b, 905, 846, 0.10, true);

      // chamfered screws on the rose-gold step
      for (let i = 0; i < 6; i++) {
        const a = (i * 60 + 30) * RAD;
        const rr = 875;
        steelScrew(b, rr * Math.cos(a), rr * Math.sin(a), 17, a + 0.6);
      }

      // polished steel inner ring / rehaut lip
      g = b.createLinearGradient(-560, -560, 560, 560);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#b9bfc6"); g.addColorStop(0.6, "#7c828a"); g.addColorStop(1, "#d8dce0");
      b.beginPath(); b.arc(0, 0, 846, 0, TAU); b.fillStyle = g; b.fill();
      // dark rehaut wall
      b.beginPath(); b.arc(0, 0, 832, 0, TAU); b.fillStyle = "#0c0d10"; b.fill();
    },

    paintPlate(b) {
      const Rp = 826;
      b.save();
      b.beginPath(); b.arc(0, 0, Rp, 0, TAU); b.clip();
      // anthracite base
      const g = b.createRadialGradient(-200, -260, 50, 0, 0, Rp * 1.1);
      g.addColorStop(0, "#3a3e46"); g.addColorStop(0.55, "#272a30"); g.addColorStop(1, "#16181c");
      b.fillStyle = g; b.fillRect(-Rp, -Rp, Rp * 2, Rp * 2);
      // Côtes de Genève: broad diagonal satin bands with fine grain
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
        // fine grain lines
        b.lineWidth = 1.1;
        for (let k = 0; k < band; k += 5) {
          b.strokeStyle = k % 10 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
          b.beginPath(); b.moveTo(-1400, y0 + k); b.lineTo(1400, y0 + k); b.stroke();
        }
      }
      b.restore();

      // recessed wells under the wheels (darker, with inner shadow) to give depth
      const wells = [
        [BARREL.x, BARREL.y, pr(BARREL.z) + 26],
        [CENTER.x, CENTER.y, pr(CENTER.z) + 22],
        [THIRD.x, THIRD.y, pr(THIRD.z) + 22],
        [FOURTH.x, FOURTH.y, pr(FOURTH.z) + 22],
        [ESCAPE.x, ESCAPE.y, pr(ESCAPE.z) + 20],
        [LEFT.x, LEFT.y, pr(LEFT.z) + 22],
        [TOURB.x, TOURB.y, TOURB.r + 30],
      ];
      for (const [x, y, r] of wells) {
        const wg = b.createRadialGradient(x, y, r * 0.6, x, y, r);
        wg.addColorStop(0, "rgba(0,0,0,0.42)"); wg.addColorStop(0.85, "rgba(0,0,0,0.30)"); wg.addColorStop(1, "rgba(0,0,0,0)");
        b.fillStyle = wg; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
      }

      // perlage dots in open areas (subtle)
      b.save();
      b.globalAlpha = 0.07;
      for (let y = -Rp; y < Rp; y += 34) {
        for (let x = -Rp + ((Math.round(y / 34) % 2) ? 17 : 0); x < Rp; x += 34) {
          b.beginPath(); b.arc(x, y, 15, 0, TAU); b.strokeStyle = "#fff"; b.lineWidth = 1.2; b.stroke();
        }
      }
      b.restore();

      // inner shadow from the rehaut
      const ig = b.createRadialGradient(0, 0, Rp * 0.86, 0, 0, Rp);
      ig.addColorStop(0, "rgba(0,0,0,0)"); ig.addColorStop(1, "rgba(0,0,0,0.6)");
      b.fillStyle = ig; b.fillRect(-Rp, -Rp, Rp * 2, Rp * 2);
      b.restore();

      // tourbillon fixed seconds ring (engraved 60-second scale around the cage)
      const ringIn = TOURB.r + 12, ringOut = TOURB.r + 44;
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
        b.moveTo(Math.cos(a) * (ringOut - 4), Math.sin(a) * (ringOut - 4));
        b.lineTo(Math.cos(a) * (ringOut - (major ? 24 : 14)), Math.sin(a) * (ringOut - (major ? 24 : 14)));
        b.stroke();
      }
      b.restore();
    },

    /* bridges: chamfered rhodium cocks/bridges with jewels and blued screws */
    paintBridges(t) {
      const n = (g, d) => [g.x, g.y - d];
      // Barrel bridge: narrow arched band across the top of the barrel, holding the barrel arbor jewel
      strap(t, [[-262, -604], [-170, -640], [0, -652], [170, -640], [262, -604]], 70, [[-214, -632, 0.4], [214, -632, -0.3]]);
      strap(t, [[0, -640], [BARREL.x, BARREL.y]], 64, []);
      // Intermediate (left) cock
      strap(t, [[LEFT.x, LEFT.y], [-470, -236], [-566, -150]], 62, [[-520, -186, 0.9]]);
      // Centre bridge: from centre arbor down-left to the plate edge
      strap(t, [[CENTER.x, CENTER.y], [-120, 150], [-330, 214], [-520, 190]], 66, [[-470, 196, -0.2], [-250, 200, 1.1]]);
      // Train bridge on the right over third / fourth / escape arbors
      strap(t, [[ESCAPE.x, ESCAPE.y], [FOURTH.x, FOURTH.y], [THIRD.x + 30, THIRD.y - 10], [612, -118]], 64, [[600, -96, 0.7], [FOURTH.x + 62, FOURTH.y + 40, -0.5]]);
      // Tourbillon cock: upper bridge across the top of the cage with arms down to the plate
      strap(t, [[-318, 352], [-262, 236], [-120, 204], [0, 200], [120, 204], [262, 236], [318, 352]], 58, [[-292, 322, 0.3], [292, 322, -0.8]]);
      void n;

      // jewels at the arbors
      ruby(t, BARREL.x, BARREL.y, 22);
      ruby(t, LEFT.x, LEFT.y, 16);
      ruby(t, CENTER.x, CENTER.y, 15);
      ruby(t, THIRD.x, THIRD.y, 16);
      ruby(t, FOURTH.x, FOURTH.y, 15);
      ruby(t, ESCAPE.x, ESCAPE.y, 12);
      // tourbillon upper pivot jewel in the cock
      ruby(t, TOURB.x, TOURB.y, 15);
    },

    paintDialRing(t) {
      // chapter ring: dark anthracite ring carrying applied numerals and minute ticks
      const rOut = 826, rIn = 690;
      t.save();
      const g = t.createRadialGradient(-200, -260, 100, 0, 0, rOut);
      g.addColorStop(0, "#2b2e34"); g.addColorStop(0.6, "#1d1f24"); g.addColorStop(1, "#121316");
      t.beginPath(); t.arc(0, 0, rOut, 0, TAU); t.arc(0, 0, rIn, 0, TAU, true); t.fillStyle = g; t.fill();
      // brushed circular grain
      t.save();
      t.beginPath(); t.arc(0, 0, rOut, 0, TAU); t.arc(0, 0, rIn, 0, TAU, true); t.clip();
      t.lineWidth = 1;
      for (let r = rIn; r < rOut; r += 3) {
        t.strokeStyle = (Math.round(r) % 9 === 0) ? "rgba(255,255,255,0.045)" : "rgba(0,0,0,0.06)";
        t.beginPath(); t.arc(0, 0, r, 0, TAU); t.stroke();
      }
      t.restore();
      // inner polished bevel of the ring (opening onto the movement)
      let bg = t.createLinearGradient(-rIn, -rIn, rIn, rIn);
      bg.addColorStop(0, "#e9edf1"); bg.addColorStop(0.5, "#7d848d"); bg.addColorStop(1, "#c9ced4");
      t.lineWidth = 7; t.strokeStyle = bg;
      t.beginPath(); t.arc(0, 0, rIn - 2, 0, TAU); t.stroke();
      t.lineWidth = 2; t.strokeStyle = "rgba(0,0,0,0.7)";
      t.beginPath(); t.arc(0, 0, rIn - 6, 0, TAU); t.stroke();

      // 60 minute ticks
      for (let i = 0; i < 60; i++) {
        const a = i * 6 * RAD - Math.PI / 2;
        const hour = i % 5 === 0;
        const r1 = rOut - 8, r2 = rOut - (hour ? 34 : 22);
        t.lineWidth = hour ? 6 : 2.6;
        t.strokeStyle = hour ? "#f1e3d6" : "rgba(222,226,232,0.75)";
        t.beginPath(); t.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); t.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); t.stroke();
      }
      // applied metallic numerals 1..12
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

    /* ---------- sprites for rotating parts (rendered once per size) ---------- */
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
      const shadowU = 1000 / Math.max(1, this.R) ; void shadowU;
      this.spBarrel = this.sprite("barrel", pr(BARREL.z) + MOD, (g) => {
        drawWheel(g, { z: BARREL.z, rp: pr(BARREL.z), mod: MOD, kind: "brass", spokes: 0, shadowBlur: 16, shadowDx: 8, shadowDy: 10 });
        // barrel drum cover with mainspring visible through a skeletonised cover
        const rd = pr(BARREL.z) - MOD * 3.2;
        const dg = g.createRadialGradient(-rd * 0.3, -rd * 0.35, rd * 0.1, 0, 0, rd);
        dg.addColorStop(0, "#e9edf1"); dg.addColorStop(0.5, "#aab1b9"); dg.addColorStop(1, "#5f666f");
        g.beginPath(); g.arc(0, 0, rd, 0, TAU); g.fillStyle = dg; g.fill();
        g.lineWidth = 2; g.strokeStyle = "rgba(30,34,40,0.7)"; g.stroke();
        // circular graining
        g.save(); g.beginPath(); g.arc(0, 0, rd, 0, TAU); g.clip();
        for (let r = 6; r < rd; r += 4) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.strokeStyle = r % 8 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.07)"; g.lineWidth = 1.2; g.stroke(); }
        g.restore();
        // open windows showing the blued mainspring coil
        g.save();
        g.beginPath();
        for (let i = 0; i < 4; i++) {
          const a0 = (i / 4) * TAU + 0.22, a1 = ((i + 1) / 4) * TAU - 0.22;
          g.moveTo(Math.cos(a0) * rd * 0.86, Math.sin(a0) * rd * 0.86);
          g.arc(0, 0, rd * 0.86, a0, a1);
          g.arc(0, 0, rd * 0.30, a1, a0, true);
          g.closePath();
        }
        g.clip();
        g.fillStyle = "#0a0c14"; g.fillRect(-rd, -rd, rd * 2, rd * 2);
        // spiral mainspring (blued steel)
        g.beginPath();
        const turns = 5.5;
        for (let k = 0; k <= 400; k++) {
          const u = k / 400;
          const a = u * turns * TAU;
          const r = rd * 0.26 + u * rd * 0.62;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.lineWidth = MOD * 0.55; g.strokeStyle = "#1f3a9a"; g.stroke();
        g.lineWidth = MOD * 0.18; g.strokeStyle = "rgba(140,175,255,0.7)"; g.stroke();
        g.restore();
        // spokes of the cover between windows
        g.lineWidth = 2; g.strokeStyle = "rgba(40,44,50,0.6)";
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU;
          g.beginPath(); g.moveTo(Math.cos(a) * rd * 0.3, Math.sin(a) * rd * 0.3); g.lineTo(Math.cos(a) * rd * 0.86, Math.sin(a) * rd * 0.86); g.stroke();
        }
        // ratchet-like ring marks
        g.beginPath(); g.arc(0, 0, rd * 0.93, 0, TAU); g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 1.6; g.stroke();
      });
      this.spCenter = this.sprite("center", pr(CENTER.z) + MOD, (g) => {
        drawWheel(g, { z: CENTER.z, rp: pr(CENTER.z), mod: MOD, kind: "steel", spokes: 5, hub: 0.16, shadowBlur: 14, shadowDx: 7, shadowDy: 9 });
      });
      this.spThird = this.sprite("third", pr(THIRD.z) + MOD, (g) => {
        drawWheel(g, { z: THIRD.z, rp: pr(THIRD.z), mod: MOD, kind: "brass", spokes: 5, hub: 0.2, shadowBlur: 14, shadowDx: 7, shadowDy: 9 });
      });
      this.spFourth = this.sprite("fourth", pr(FOURTH.z) + MOD, (g) => {
        drawWheel(g, { z: FOURTH.z, rp: pr(FOURTH.z), mod: MOD, kind: "steel", spokes: 4, hub: 0.22, shadowBlur: 14, shadowDx: 7, shadowDy: 9 });
      });
      this.spEscape = this.sprite("escape", pr(ESCAPE.z) + MOD * 1.2, (g) => {
        drawWheel(g, { z: ESCAPE.z, rp: pr(ESCAPE.z), mod: MOD, kind: "steel", spokes: 4, hub: 0.3, toothShape: "escape", shadowBlur: 12, shadowDx: 6, shadowDy: 8 });
      });
      this.spLeft = this.sprite("left", pr(LEFT.z) + MOD, (g) => {
        drawWheel(g, { z: LEFT.z, rp: pr(LEFT.z), mod: MOD, kind: "brass", spokes: 6, hub: 0.2, shadowBlur: 14, shadowDx: 7, shadowDy: 9 });
      });
    },

    /* ---------- frame ---------- */
    update(t) {
      this.lastT = t;
      if (!this.w || !this.h) return;
      const hadSprites = this.sprites.size > 0;
      const before = this.cacheKey;
      this.buildCache();
      if (!hadSprites || before !== this.cacheKey || !this.spBarrel) this.buildSprites();

      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.base, 0, 0);   // base layer is fully opaque, no clear needed
      const s = (this.R / 1000) * dpr;
      ctx.setTransform(s, 0, 0, s, this.cx * dpr, this.cy * dpr);

      // continuous time values from the active clock
      const d = t.date instanceof Date ? t.date : new Date();
      const ms = t.ms != null ? t.ms : d.getMilliseconds();
      const sec = t.s + ms / 1000;
      const minute = t.m + sec / 60;
      const hour = (t.h % 12) + minute / 60;
      const sod = t.h * 3600 + t.m * 60 + sec;          // seconds since local midnight (smooth)
      const epochS = d.getTime() / 1000;

      this.drawTrain(ctx, sod);
      this.drawTourbillon(ctx, sec, epochS);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.top, 0, 0);
      ctx.setTransform(s, 0, 0, s, this.cx * dpr, this.cy * dpr);
      this.drawHands(ctx, hour, minute, sec, dpr);
    },

    /* Coupled gear angles. The centre wheel turns once per hour; every external mesh reverses
       direction and scales speed by the tooth ratio: driven = -(zDriver / zDriven) * driver + phase. */
    angles(sod) {
      const aC = (sod / 3600) * TAU;                        // centre wheel: 1 rev / hour
      const aThird = meshWheel(aC, CENTER.z, THIRD.z, CENTER, THIRD);
      const aFourth = meshWheel(aThird, THIRD.z, FOURTH.z, THIRD, FOURTH);
      const aEscape = meshWheel(aFourth, FOURTH.z, ESCAPE.z, FOURTH, ESCAPE);
      const aLeft = meshWheel(aC, CENTER.z, LEFT.z, CENTER, LEFT);
      const aBarrel = meshWheel(aLeft, LEFT.z, BARREL.z, LEFT, BARREL);
      return { aC, aBarrel, aThird, aFourth, aEscape, aLeft };
    },

    drawTrain(ctx, sod) {
      const A = this.angles(sod);
      this.blit(ctx, this.spBarrel, BARREL.x, BARREL.y, A.aBarrel);
      this.blit(ctx, this.spLeft, LEFT.x, LEFT.y, A.aLeft);
      this.blit(ctx, this.spCenter, CENTER.x, CENTER.y, A.aC);
      this.blit(ctx, this.spThird, THIRD.x, THIRD.y, A.aThird);
      this.blit(ctx, this.spFourth, FOURTH.x, FOURTH.y, A.aFourth);
      this.blit(ctx, this.spEscape, ESCAPE.x, ESCAPE.y, A.aEscape);
    },

    drawTourbillon(ctx, sec, epochS) {
      const cage = sec * 6 * RAD;                 // exactly one turn per minute
      const cx = TOURB.x, cy = TOURB.y, r = TOURB.r;
      ctx.save();
      ctx.translate(cx, cy);

      // cage shadow on the plate
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = 22; ctx.shadowOffsetX = 10; ctx.shadowOffsetY = 14;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.fill();
      ctx.restore();

      // fixed lower ring / carriage seat
      ctx.beginPath(); ctx.arc(0, 0, r + 6, 0, TAU); ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(10,11,14,0.9)"; ctx.stroke();

      ctx.rotate(cage);

      // cage outer rim (polished steel)
      let g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.3, "#c5cbd2"); g.addColorStop(0.55, "#858c95"); g.addColorStop(0.8, "#e2e6ea"); g.addColorStop(1, "#5b626b");
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.arc(0, 0, r - 20, 0, TAU, true);
      ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(20,22,26,0.8)";
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r - 20, 0, TAU); ctx.stroke();

      // three cage arms + balance bridge
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i / 3) * TAU);
        ctx.beginPath();
        ctx.moveTo(-16, -(r - 18));
        ctx.quadraticCurveTo(-26, -r * 0.55, -12, -34);
        ctx.lineTo(12, -34);
        ctx.quadraticCurveTo(26, -r * 0.55, 16, -(r - 18));
        ctx.closePath();
        const ag = ctx.createLinearGradient(-20, 0, 20, 0);
        ag.addColorStop(0, "#8d949d"); ag.addColorStop(0.45, "#f3f5f7"); ag.addColorStop(1, "#767d86");
        ctx.fillStyle = ag; ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;

      // balance wheel: 4 Hz => 8 half-oscillations per second (28,800 vph). Amplitude ~ 260°.
      const osc = Math.sin(TAU * 4 * epochS) * 135 * RAD;
      const rb = r * 0.60;
      ctx.save();
      ctx.rotate(osc);
      // hairspring (spiral) breathes with the balance
      ctx.save();
      const breath = 1 + 0.06 * Math.sin(TAU * 4 * epochS);
      ctx.beginPath();
      const turns = 6;
      for (let k = 0; k <= 360; k++) {
        const u = k / 360;
        const a = u * turns * TAU;
        const rr = (8 + u * rb * 0.62) * breath;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineWidth = 2.4; ctx.strokeStyle = "#3b66d6"; ctx.stroke();
      ctx.lineWidth = 0.9; ctx.strokeStyle = "rgba(180,205,255,0.7)"; ctx.stroke();
      ctx.restore();

      // balance rim with gold timing screws
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 8; ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 4;
      const bg = ctx.createLinearGradient(-rb, -rb, rb, rb);
      bg.addColorStop(0, "#fbe9ad"); bg.addColorStop(0.4, "#d4a94e"); bg.addColorStop(0.7, "#f1d68a"); bg.addColorStop(1, "#8c6522");
      ctx.beginPath(); ctx.arc(0, 0, rb, 0, TAU); ctx.arc(0, 0, rb - 13, 0, TAU, true);
      ctx.fillStyle = bg; ctx.fill();
      ctx.restore();
      ctx.lineWidth = 1.6; ctx.strokeStyle = "rgba(70,46,8,0.8)";
      ctx.beginPath(); ctx.arc(0, 0, rb, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, rb - 13, 0, TAU); ctx.stroke();
      // two arms
      ctx.lineWidth = 9;
      const armG = ctx.createLinearGradient(0, -rb, 0, rb);
      armG.addColorStop(0, "#f6dc8e"); armG.addColorStop(1, "#a87c2a");
      ctx.strokeStyle = armG;
      ctx.beginPath(); ctx.moveTo(0, -rb + 6); ctx.lineTo(0, rb - 6); ctx.stroke();
      // timing screws around the rim
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + Math.PI / 12;
        const x = Math.cos(a) * (rb - 6.5), y = Math.sin(a) * (rb - 6.5);
        ctx.beginPath(); ctx.arc(x, y, 5.2, 0, TAU);
        ctx.fillStyle = i % 3 === 0 ? "#f4f6f8" : "#e0b85a"; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(40,30,8,0.8)"; ctx.stroke();
      }
      ctx.restore();

      // balance staff jewel
      ruby(ctx, 0, 0, 9, false);

      // small-seconds indicator fixed on the cage: blued hand pointing to the fixed seconds ring
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-4, -(r - 22));
      ctx.lineTo(4, -(r - 22));
      ctx.lineTo(1.6, -(r + 34));
      ctx.lineTo(0, -(r + 42));
      ctx.lineTo(-1.6, -(r + 34));
      ctx.closePath();
      const sg = ctx.createLinearGradient(-4, 0, 4, 0);
      sg.addColorStop(0, "#1a2f8a"); sg.addColorStop(0.5, "#5d86ff"); sg.addColorStop(1, "#14266e");
      ctx.fillStyle = sg; ctx.fill();
      ctx.restore();
      // counterweight opposite the pointer
      ctx.beginPath(); ctx.arc(0, r - 10, 7, 0, TAU); ctx.fillStyle = "#2a4bb8"; ctx.fill();

      // cage screws (blued) at arm ends
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU - Math.PI / 2;
        bluedScrew(ctx, Math.cos(a) * (r - 10), Math.sin(a) * (r - 10), 6.5, a);
      }
      ctx.restore();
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
      const U = this.R / 1000; // dial units -> CSS px (hands defined in dial units)
      ctx.save();
      ctx.scale(U, U);

      // HOUR hand: skeleton dauphine
      ctx.save();
      ctx.rotate(hour * 30 * RAD);
      shadow(7, 3.0, 0.5);
      dauphine(ctx, 470, 120, 46);
      ctx.fillStyle = handSteel(ctx, 46); ctx.fill();
      noShadow();
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,22,28,0.85)"; ctx.stroke();
      skeletonSlot(ctx, 400, 150, 20);
      lume(ctx, 440, 300, 16);
      facet(ctx, 470, 120, 46);
      ctx.restore();

      // MINUTE hand: longer skeleton dauphine
      ctx.save();
      ctx.rotate(minute * 6 * RAD);
      shadow(12, 5.0, 0.48);
      dauphine(ctx, 690, 140, 38);
      ctx.fillStyle = handSteel(ctx, 38); ctx.fill();
      noShadow();
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(20,22,28,0.85)"; ctx.stroke();
      skeletonSlot(ctx, 610, 170, 16);
      lume(ctx, 660, 470, 13);
      facet(ctx, 690, 140, 38);
      ctx.restore();

      // SECOND hand: slender blued steel sweep with counterpoise
      ctx.save();
      ctx.rotate(sec * 6 * RAD);
      shadow(22, 8.5, 0.42);
      ctx.beginPath();
      ctx.moveTo(-3.2, 230);
      ctx.lineTo(3.2, 230);
      ctx.lineTo(1.8, -800);
      ctx.lineTo(-1.8, -800);
      ctx.closePath();
      const bl = ctx.createLinearGradient(-4, 0, 4, 0);
      bl.addColorStop(0, "#14266e"); bl.addColorStop(0.45, "#5d86ff"); bl.addColorStop(1, "#1a2f8a");
      ctx.fillStyle = bl; ctx.fill();
      // counterpoise ring
      ctx.beginPath(); ctx.arc(0, 170, 26, 0, TAU); ctx.lineWidth = 9; ctx.strokeStyle = bl; ctx.stroke();
      noShadow();
      ctx.restore();

      // centre cap
      ctx.save();
      shadow(4, 2.2, 0.55);
      ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fillStyle = "#b9bfc6"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(-9, -10, 2, 0, 0, 26);
      cap.addColorStop(0, "#ffffff"); cap.addColorStop(0.5, "#c9cfd6"); cap.addColorStop(1, "#565d66");
      ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ruby(ctx, 0, 0, 11, false);
      ctx.restore();
      ctx.restore();
    },
  };

  /* ---------------- drawing utilities ---------------- */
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

  function bridge(t, pathFn, screws) {
    t.save();
    t.shadowColor = "rgba(0,0,0,0.65)"; t.shadowBlur = 26; t.shadowOffsetX = 12; t.shadowOffsetY = 16;
    t.beginPath(); pathFn(t);
    const g = t.createLinearGradient(-400, -500, 400, 500);
    g.addColorStop(0, "#eef1f4"); g.addColorStop(0.3, "#c3c9d0"); g.addColorStop(0.55, "#9aa1aa"); g.addColorStop(0.8, "#d6dade"); g.addColorStop(1, "#6d747d");
    t.fillStyle = g; t.fill();
    t.restore();
    // brushed grain
    t.save();
    t.beginPath(); pathFn(t); t.clip();
    t.rotate(-20 * RAD);
    for (let y = -1200; y < 1200; y += 4) {
      t.strokeStyle = Math.round(y / 4) % 3 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.05)";
      t.lineWidth = 1.2;
      t.beginPath(); t.moveTo(-1200, y); t.lineTo(1200, y); t.stroke();
    }
    t.restore();
    // chamfer: bright edge on the lit side, dark edge on the shadow side
    t.save();
    t.beginPath(); pathFn(t);
    t.lineWidth = 7; t.strokeStyle = "rgba(255,255,255,0.55)"; t.stroke();
    t.clip();
    t.translate(4, 5);
    t.beginPath(); pathFn(t);
    t.lineWidth = 6; t.strokeStyle = "rgba(70,76,84,0.55)"; t.stroke();
    t.restore();
    t.beginPath(); pathFn(t);
    t.lineWidth = 2; t.strokeStyle = "rgba(25,28,33,0.85)"; t.stroke();
    for (const [x, y, a] of screws) bluedScrew(t, x, y, 15, a);
  }

  // Meshing helpers. Angles in radians, canvas convention.
  // Smooth curve through points (quadratic mid-point smoothing)
  function smoothPath(p, pts) {
    p.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 2) { p.lineTo(pts[1][0], pts[1][1]); return; }
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      p.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    p.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
  }

  // Rhodium bridge/cock as a thick rounded strap along a centre line.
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
    // chamfer: bright edge on the upper-left, darker edge on the lower-right
    t.lineWidth = Math.max(2, width * 0.10);
    t.strokeStyle = "rgba(255,255,255,0.6)"; stroke(-width * 0.40, -width * 0.40);
    t.strokeStyle = "rgba(50,55,62,0.55)"; stroke(width * 0.40, width * 0.40);
    t.lineWidth = width * 0.74; t.strokeStyle = g; stroke(0, 0);
    // brushed grain along the strap
    t.lineWidth = 1.2;
    for (let k = -3; k <= 3; k++) {
      t.strokeStyle = k % 2 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.07)";
      stroke(k * width * 0.09, -k * width * 0.05);
    }
    t.restore();
    for (const [x, y, a] of screws) bluedScrew(t, x, y, Math.min(15, width * 0.24), a);
  }

  function dirAngle(from, to) { return Math.atan2(to.y - from.y, to.x - from.x); }
  // driver wheel (zD) drives a pinion (zP) on the driven arbor
  function meshPinion(aDriver, zD, zP, driver, driven) {
    const phi = dirAngle(driver, driven);          // direction from driver to driven
    // tooth of driver points along phi when aDriver + k*2π/zD = phi
    // gap of pinion faces driver (direction phi+π) : pinion tooth offset by half pitch
    const ratio = zD / zP;
    const base = phi + Math.PI + Math.PI / zP;
    return base - (aDriver - phi) * ratio;
  }
  // driver pinion (zP) on driver arbor drives a wheel (zW)
  function mesh(aDriverArbor, zP, zW, drivenWheel, driverArbor) {
    const phi = dirAngle(driverArbor, drivenWheel);
    const aPin = aDriverArbor + Math.PI / zP;       // pinion leaves offset half a leaf from wheel teeth
    const ratio = zP / zW;
    const base = phi + Math.PI + Math.PI / zW;
    return base - (aPin - phi) * ratio;
  }
  // wheel to wheel
  function meshWheel(aDriver, zD, zW, driver, driven) {
    const phi = dirAngle(driver, driven);
    const ratio = zD / zW;
    const base = phi + Math.PI + Math.PI / zW;
    return base - (aDriver - phi) * ratio;
  }

  function dauphine(ctx, len, tail, w) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(w, -len * 0.22);
    ctx.lineTo(w * 0.55, tail);
    ctx.lineTo(-w * 0.55, tail);
    ctx.lineTo(-w, -len * 0.22);
    ctx.closePath();
  }
  function handSteel(ctx, w) {
    const g = ctx.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, "#7d858f"); g.addColorStop(0.3, "#f8fafb"); g.addColorStop(0.5, "#d3d9df"); g.addColorStop(0.72, "#f1f3f5"); g.addColorStop(1, "#6b737c");
    return g;
  }
  function facet(ctx, len, tail, w) {
    // central ridge highlight
    ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(0, tail);
    ctx.lineWidth = 2.2; ctx.strokeStyle = "rgba(255,255,255,0.8)"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.6, -len * 0.98); ctx.lineTo(w * 0.9, -len * 0.22);
    ctx.lineWidth = 1.4; ctx.strokeStyle = "rgba(40,44,52,0.35)"; ctx.stroke();
    void w;
  }
  function skeletonSlot(ctx, from, to, w) {
    // openworked slot cut through the hand, showing the movement beneath
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.moveTo(0, -from);
    ctx.lineTo(w, -from + (from - to) * 0.18);
    ctx.lineTo(w * 0.7, -to);
    ctx.lineTo(-w * 0.7, -to);
    ctx.lineTo(-w, -from + (from - to) * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(0, -from);
    ctx.lineTo(w, -from + (from - to) * 0.18);
    ctx.lineTo(w * 0.7, -to);
    ctx.lineTo(-w * 0.7, -to);
    ctx.lineTo(-w, -from + (from - to) * 0.18);
    ctx.closePath();
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(30,34,40,0.7)"; ctx.stroke();
  }
  function lume(ctx, tip, base, w) {
    // luminous fill between base and tip along the hand
    const g = ctx.createLinearGradient(0, -tip, 0, -base);
    g.addColorStop(0, "#e9ffe9"); g.addColorStop(1, "#9ff0b0");
    ctx.beginPath();
    ctx.moveTo(0, -tip);
    ctx.lineTo(w * 0.55, -tip + (tip - base) * 0.25);
    ctx.lineTo(w * 0.42, -base);
    ctx.lineTo(-w * 0.42, -base);
    ctx.lineTo(-w * 0.55, -tip + (tip - base) * 0.25);
    ctx.closePath();
    ctx.save();
    ctx.shadowColor = "rgba(150,255,180,0.55)"; ctx.shadowBlur = 10;
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
  }

  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(tourbillon);
  window.TOURBILLON_FACE = tourbillon;
})();
