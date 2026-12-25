/* Clock Studio — Living Terrarium watch face (100% offline).
   A high-resolution looping video of a lush glass botanical terrarium (moss, ferns, miniature bonsai,
   jewel-toned foliage, sunbeams) plays inside a circular dial, clipped to the inner bezel. A poster
   frame is drawn instantly while the video loads, and stays as the fallback if the video cannot play.
   A smooth time-of-day lighting shift follows the active clock hour: golden-rose dawn (5–8),
   sunlit emerald day (8–17), amber-copper dusk (17–20), and cool moonlit night (20–5) with drifting
   warm bioluminescent firefly motes. Warm brushed-bronze / dark botanical glass bezel, curved glass
   dome highlight, ivory/gold 1–12 markers and 60 fine ticks. Three leaf-inspired dauphine hands
   (luminous ivory/gold hour & minute, slender warm-gold seconds) cast lower-right 3D drop shadows
   from the fixed upper-left light. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const VIDEO_SRC = "./assets/living-terrarium.mp4";
  const POSTER_SRC = "./assets/living-terrarium-poster.webp";
  const BG = "#070b08";

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------------- time-of-day lighting ----------------
     Keyframes around the 24h clock (hour, weights). Weights: dawn, day, dusk, night, fireflies. */
  const KEYS = [
    { h: 0.0,  dawn: 0, day: 0, dusk: 0, night: 1 },
    { h: 4.4,  dawn: 0, day: 0, dusk: 0, night: 1 },
    { h: 6.3,  dawn: 1, day: 0, dusk: 0, night: 0 },
    { h: 8.6,  dawn: 0, day: 1, dusk: 0, night: 0 },
    { h: 16.2, dawn: 0, day: 1, dusk: 0, night: 0 },
    { h: 18.4, dawn: 0, day: 0, dusk: 1, night: 0 },
    { h: 20.6, dawn: 0, day: 0, dusk: 0, night: 1 },
    { h: 24.0, dawn: 0, day: 0, dusk: 0, night: 1 },
  ];
  function lighting(hour) {
    const h = ((hour % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && h > KEYS[i + 1].h) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = smooth(a.h, b.h, h);
    const w = {
      dawn: lerp(a.dawn, b.dawn, t),
      day: lerp(a.day, b.day, t),
      dusk: lerp(a.dusk, b.dusk, t),
      night: lerp(a.night, b.night, t),
    };
    const sum = w.dawn + w.day + w.dusk + w.night || 1;
    w.dawn /= sum; w.day /= sum; w.dusk /= sum; w.night /= sum;
    return w;
  }

  const FIREFLIES = [];
  for (let i = 0; i < 26; i++) {
    FIREFLIES.push({
      x: hash(i * 3 + 1), y: 0.18 + hash(i * 3 + 2) * 0.74,
      r: 0.006 + hash(i * 3 + 3) * 0.009,
      sx: 0.05 + hash(i * 5 + 7) * 0.09, sy: 0.04 + hash(i * 5 + 11) * 0.07,
      px: hash(i * 7 + 5) * TAU, py: hash(i * 7 + 9) * TAU,
      blink: 0.35 + hash(i * 11 + 3) * 0.6, bp: hash(i * 13 + 1) * TAU,
      drift: (hash(i * 17 + 2) - 0.5) * 0.012,
    });
  }

  const terrarium = {
    id: "terrarium",
    name: "Living Terrarium",
    kind: "analog",
    bg: BG,
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "terrarium-wrap";
      wrap.style.cssText = "position:absolute;inset:0;overflow:hidden;background:" + BG + ";";
      const cv = document.createElement("canvas");
      cv.className = "terrarium-canvas";
      cv.style.cssText = "width:100%;height:100%;display:block;";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Living Terrarium clock: a looping glass botanical terrarium whose lighting follows the time of day, with bronze bezel and leaf-shaped hands");
      wrap.appendChild(cv);
      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.base = null; this.baseKey = "";
      this.mounted = true;

      // Poster: instant first draw and fallback.
      const img = new Image();
      img.decoding = "async";
      img.onload = () => { this.posterReady = true; };
      img.src = POSTER_SRC;
      this.poster = img;

      // Offscreen looping video.
      const v = document.createElement("video");
      v.muted = true; v.defaultMuted = true;
      v.loop = true;
      v.playsInline = true;
      v.autoplay = true;
      v.preload = "auto";
      v.setAttribute("muted", "");
      v.setAttribute("playsinline", "");
      v.setAttribute("webkit-playsinline", "");
      v.setAttribute("aria-hidden", "true");
      v.style.cssText = "position:absolute;width:2px;height:2px;left:-10px;top:-10px;opacity:0;pointer-events:none;";
      v.src = VIDEO_SRC;
      wrap.appendChild(v);
      this.video = v;
      this.videoFailed = false;
      v.addEventListener("error", () => { this.videoFailed = true; });
      this.tryPlay();

      this.onVisible = () => { if (!document.hidden && this.mounted) this.tryPlay(); };
      document.addEventListener("visibilitychange", this.onVisible);

      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.resize();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.baseKey = ""; if (this.lastT && this.canvas && this.canvas.isConnected) this.update(this.lastT); });
    },

    tryPlay() {
      const v = this.video;
      if (!v || this.videoFailed) return;
      try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    },

    unmount() {
      this.mounted = false;
      if (this.ro) this.ro.disconnect();
      if (this.onVisible) document.removeEventListener("visibilitychange", this.onVisible);
      const v = this.video;
      if (v) { try { v.pause(); } catch (e) {} v.removeAttribute("src"); try { v.load(); } catch (e) {} }
      this.video = null; this.poster = null; this.base = null; this.canvas = null; this.wrap = null;
    },

    resize() {
      if (!this.wrap || !this.canvas) return;
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.baseKey = "";
    },

    geom() {
      const w = this.w, h = this.h;
      this.cx = w / 2; this.cy = h / 2;
      this.R = Math.max(40, Math.min(w, h) * 0.455);
      this.Ri = this.R * 0.775; // inner edge of the chapter ring (numerals sit on the ring)
    },

    /* ---------- static layer: backdrop + bezel + markers ---------- */
    renderBase() {
      const W = this.canvas.width, H = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + H;
      if (this.base && this.baseKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === H ? this.base : document.createElement("canvas");
      base.width = W; base.height = H;
      this.base = base; this.baseKey = key;
      const ctx = base.getContext("2d");
      const w = W / dpr, h = H / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.geom();
      const { cx, cy, R, Ri } = this;

      // deep botanical backdrop
      const bg = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.35, R * 0.1, cx, cy, Math.max(w, h) * 0.75);
      bg.addColorStop(0, "#14201a"); bg.addColorStop(0.55, "#0b120e"); bg.addColorStop(1, "#040705");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      // outer drop shadow of the case
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.75)"; ctx.shadowBlur = R * 0.08; ctx.shadowOffsetX = R * 0.015; ctx.shadowOffsetY = R * 0.03;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = "#1a120a"; ctx.fill();
      ctx.restore();

      // brushed bronze bezel: angular bands of warm metal lit from upper-left
      const bez = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      bez.addColorStop(0.00, "#f3dca6");
      bez.addColorStop(0.12, "#c9a061");
      bez.addColorStop(0.28, "#8a6534");
      bez.addColorStop(0.42, "#d9b373");
      bez.addColorStop(0.55, "#6e4e26");
      bez.addColorStop(0.70, "#b98f4e");
      bez.addColorStop(0.86, "#5a3e1d");
      bez.addColorStop(1.00, "#3a2812");
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = bez; ctx.fill();

      // fine brushed streaks (radial hairlines)
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.arc(cx, cy, R * 0.905, 0, TAU, true); ctx.clip("evenodd");
      for (let i = 0; i < 360; i++) {
        const a = (i / 360) * TAU + hash(i) * 0.01;
        const light = hash(i * 3 + 1) > 0.5;
        ctx.strokeStyle = light ? "rgba(255,236,190," + (0.04 + hash(i * 5) * 0.08).toFixed(3) + ")" : "rgba(40,24,8," + (0.05 + hash(i * 7) * 0.1).toFixed(3) + ")";
        ctx.lineWidth = Math.max(0.6, R * 0.0022);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R * 0.905, cy + Math.sin(a) * R * 0.905);
        ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        ctx.stroke();
      }
      ctx.restore();

      // polished outer lip highlight
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.992, 0, TAU);
      ctx.lineWidth = Math.max(1, R * 0.006);
      const lip = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      lip.addColorStop(0, "rgba(255,244,214,0.85)"); lip.addColorStop(0.5, "rgba(190,150,80,0.35)"); lip.addColorStop(1, "rgba(30,18,6,0.8)");
      ctx.strokeStyle = lip; ctx.stroke();

      // dark botanical glass chapter ring
      const chap = ctx.createLinearGradient(cx - R * 0.9, cy - R * 0.9, cx + R * 0.9, cy + R * 0.9);
      chap.addColorStop(0, "#1d2a20"); chap.addColorStop(0.45, "#0e1611"); chap.addColorStop(1, "#070b08");
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.905, 0, TAU); ctx.fillStyle = chap; ctx.fill();
      // thin bronze pinstripe between bezel and chapter ring
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.905, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.005); ctx.strokeStyle = "rgba(226,190,120,0.55)"; ctx.stroke();

      // 60 fine ticks + hour ticks
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU - Math.PI / 2;
        const hour = i % 5 === 0;
        const r1 = R * 0.895, r0 = hour ? R * 0.866 : R * 0.880;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.lineWidth = hour ? Math.max(1.4, R * 0.0075) : Math.max(0.7, R * 0.0028);
        ctx.strokeStyle = hour ? "#f1d99a" : "rgba(236,222,186,0.62)";
        ctx.lineCap = "butt";
        ctx.stroke();
      }

      // crisp ivory/gold numerals 1–12
      const fs = R * 0.092;
      ctx.font = "700 " + fs.toFixed(2) + "px 'Cormorant Garamond', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const rNum = (Ri + R * 0.866) / 2;
      for (let n = 1; n <= 12; n++) {
        const a = (n / 12) * TAU - Math.PI / 2;
        const x = cx + Math.cos(a) * rNum, y = cy + Math.sin(a) * rNum;
        const label = String(n);
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = R * 0.012; ctx.shadowOffsetX = R * 0.004; ctx.shadowOffsetY = R * 0.005;
        const g = ctx.createLinearGradient(x, y - fs * 0.55, x, y + fs * 0.55);
        g.addColorStop(0, "#fff8e6"); g.addColorStop(0.55, "#f3e3b8"); g.addColorStop(1, "#d8b46a");
        ctx.fillStyle = g;
        ctx.fillText(label, x, y + fs * 0.04);
        ctx.restore();
      }

      // inner bronze rim around the glass
      const rim = ctx.createLinearGradient(cx - Ri, cy - Ri, cx + Ri, cy + Ri);
      rim.addColorStop(0, "#f0d49a"); rim.addColorStop(0.5, "#8c6733"); rim.addColorStop(1, "#3e2a12");
      ctx.beginPath(); ctx.arc(cx, cy, Ri + R * 0.012, 0, TAU); ctx.lineWidth = Math.max(1.2, R * 0.012); ctx.strokeStyle = rim; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, Ri + R * 0.001, 0, TAU); ctx.lineWidth = Math.max(0.8, R * 0.003); ctx.strokeStyle = "rgba(0,0,0,0.65)"; ctx.stroke();
    },

    /* ---------- video / poster inside the dial ---------- */
    drawScene(hourF, animT) {
      const ctx = this.ctx;
      const { cx, cy, R, Ri } = this;
      const v = this.video;
      let src = null, sw = 0, sh = 0;
      if (v && !this.videoFailed && v.readyState >= 2 && v.videoWidth > 0) {
        src = v; sw = v.videoWidth; sh = v.videoHeight;
        if (v.paused) this.tryPlay();
      } else if (this.poster && this.poster.complete && this.poster.naturalWidth > 0) {
        src = this.poster; sw = this.poster.naturalWidth; sh = this.poster.naturalHeight;
      }

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.clip();

      // fallback botanical gradient if nothing is decoded yet
      const fb = ctx.createRadialGradient(cx, cy - Ri * 0.2, Ri * 0.1, cx, cy, Ri * 1.1);
      fb.addColorStop(0, "#3f6b3a"); fb.addColorStop(0.6, "#1f4226"); fb.addColorStop(1, "#0b1d10");
      ctx.fillStyle = fb; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);

      if (src) {
        // cover the circle with a centered square crop
        const side = Ri * 2;
        const s = Math.min(sw, sh);
        const sx = (sw - s) / 2, sy = (sh - s) / 2;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        try { ctx.drawImage(src, sx, sy, s, s, cx - Ri, cy - Ri, side, side); } catch (e) {}
      }

      this.drawLighting(hourF, animT);

      // inner shadow where the glass meets the bezel (depth)
      const ish = ctx.createRadialGradient(cx, cy, Ri * 0.86, cx, cy, Ri);
      ish.addColorStop(0, "rgba(0,0,0,0)"); ish.addColorStop(1, "rgba(0,0,0,0.55)");
      ctx.fillStyle = ish; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);

      this.drawGlass();
      ctx.restore();
    },

    drawLighting(hourF, animT) {
      const ctx = this.ctx;
      const { cx, cy, Ri } = this;
      const L = lighting(hourF);
      const box = [cx - Ri, cy - Ri, Ri * 2, Ri * 2];

      // DAY: crisp natural sunlit emerald vibrancy (gentle lift, slight warmth at the top)
      if (L.day > 0.001) {
        ctx.save();
        ctx.globalCompositeOperation = "soft-light";
        ctx.globalAlpha = 0.22 * L.day;
        ctx.fillStyle = "#b8ffb0";
        ctx.fillRect.apply(ctx, box);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const sun = ctx.createRadialGradient(cx + Ri * 0.35, cy - Ri * 0.75, 0, cx + Ri * 0.35, cy - Ri * 0.75, Ri * 1.3);
        sun.addColorStop(0, "rgba(255,246,214," + (0.16 * L.day).toFixed(3) + ")");
        sun.addColorStop(1, "rgba(255,246,214,0)");
        ctx.fillStyle = sun; ctx.fillRect.apply(ctx, box);
        ctx.restore();
      }

      // DAWN: soft golden-rose sunrise glow from the upper right
      if (L.dawn > 0.001) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.55 * L.dawn;
        ctx.fillStyle = "#ffd2c4";
        ctx.fillRect.apply(ctx, box);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const g = ctx.createLinearGradient(cx + Ri, cy - Ri, cx - Ri * 0.6, cy + Ri);
        g.addColorStop(0, "rgba(255,196,140," + (0.42 * L.dawn).toFixed(3) + ")");
        g.addColorStop(0.45, "rgba(255,150,150," + (0.22 * L.dawn).toFixed(3) + ")");
        g.addColorStop(1, "rgba(120,70,110," + (0.10 * L.dawn).toFixed(3) + ")");
        ctx.fillStyle = g; ctx.fillRect.apply(ctx, box);
        ctx.restore();
      }

      // DUSK: warm amber-copper sunset wash, low sun from the left
      if (L.dusk > 0.001) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.62 * L.dusk;
        ctx.fillStyle = "#ffb27a";
        ctx.fillRect.apply(ctx, box);
        ctx.restore();
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const g = ctx.createLinearGradient(cx - Ri, cy + Ri * 0.2, cx + Ri, cy - Ri * 0.6);
        g.addColorStop(0, "rgba(255,140,60," + (0.36 * L.dusk).toFixed(3) + ")");
        g.addColorStop(0.5, "rgba(214,96,48," + (0.20 * L.dusk).toFixed(3) + ")");
        g.addColorStop(1, "rgba(110,50,70," + (0.12 * L.dusk).toFixed(3) + ")");
        ctx.fillStyle = g; ctx.fillRect.apply(ctx, box);
        ctx.restore();
        // gentle dusk darkening
        ctx.fillStyle = "rgba(40,16,20," + (0.10 * L.dusk).toFixed(3) + ")";
        ctx.fillRect.apply(ctx, box);
      }

      // NIGHT: deep cool moonlit forest tint
      if (L.night > 0.001) {
        ctx.save();
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.92 * L.night;
        ctx.fillStyle = "#4f6f9c";
        ctx.fillRect.apply(ctx, box);
        ctx.restore();
        ctx.fillStyle = "rgba(4,10,26," + (0.34 * L.night).toFixed(3) + ")";
        ctx.fillRect.apply(ctx, box);
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        const moon = ctx.createRadialGradient(cx - Ri * 0.45, cy - Ri * 0.7, 0, cx - Ri * 0.45, cy - Ri * 0.7, Ri * 1.4);
        moon.addColorStop(0, "rgba(170,200,255," + (0.20 * L.night).toFixed(3) + ")");
        moon.addColorStop(1, "rgba(120,160,230,0)");
        ctx.fillStyle = moon; ctx.fillRect.apply(ctx, box);
        ctx.restore();

        // drifting warm bioluminescent firefly motes
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < FIREFLIES.length; i++) {
          const f = FIREFLIES[i];
          const fx = f.x + Math.sin(animT * f.sx + f.px) * 0.08 + animT * f.drift;
          const fy = f.y + Math.cos(animT * f.sy + f.py) * 0.06;
          const x = cx - Ri + (((fx % 1) + 1) % 1) * Ri * 2;
          const y = cy - Ri + fy * Ri * 2;
          const dx = (x - cx) / Ri, dy = (y - cy) / Ri;
          if (dx * dx + dy * dy > 0.9) continue;
          const pulse = 0.5 + 0.5 * Math.sin(animT * f.blink * 2.2 + f.bp);
          const a = L.night * (0.18 + 0.82 * pulse * pulse);
          const rr = Ri * f.r * (2.6 + pulse * 1.2);
          const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
          g.addColorStop(0, "rgba(255,236,160," + (0.95 * a).toFixed(3) + ")");
          g.addColorStop(0.25, "rgba(255,206,90," + (0.55 * a).toFixed(3) + ")");
          g.addColorStop(1, "rgba(255,180,60,0)");
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
    },

    /* curved glass dome highlight */
    drawGlass() {
      const ctx = this.ctx;
      const { cx, cy, Ri } = this;
      ctx.save();
      // broad soft dome sheen from upper-left
      const dome = ctx.createRadialGradient(cx - Ri * 0.42, cy - Ri * 0.55, Ri * 0.05, cx - Ri * 0.2, cy - Ri * 0.3, Ri * 1.25);
      dome.addColorStop(0, "rgba(255,255,255,0.16)");
      dome.addColorStop(0.35, "rgba(255,255,255,0.05)");
      dome.addColorStop(0.7, "rgba(255,255,255,0)");
      dome.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = dome; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);

      // crescent reflection near the upper-left rim
      ctx.beginPath();
      ctx.ellipse(cx - Ri * 0.30, cy - Ri * 0.62, Ri * 0.62, Ri * 0.22, -0.55, 0, TAU);
      const cr = ctx.createLinearGradient(cx - Ri * 0.7, cy - Ri * 0.9, cx + Ri * 0.1, cy - Ri * 0.3);
      cr.addColorStop(0, "rgba(255,255,255,0.20)");
      cr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = cr; ctx.fill();

      // faint lower-right rim bounce
      ctx.beginPath();
      ctx.arc(cx, cy, Ri * 0.965, Math.PI * 0.08, Math.PI * 0.42);
      ctx.lineWidth = Ri * 0.018;
      ctx.strokeStyle = "rgba(255,240,210,0.10)";
      ctx.stroke();
      ctx.restore();
    },

    /* ---------- hands ---------- */
    drawHands(t) {
      const ctx = this.ctx, dpr = this.dpr;
      const { cx, cy, R } = this;
      const sec = t.s + (t.ms || 0) / 1000;
      const min = t.m + sec / 60;
      const hr = (t.h % 12) + min / 60;
      const k = R / 470;
      const shadow = (dist, blur, alpha) => {
        ctx.shadowColor = "rgba(0,0,0," + alpha + ")";
        ctx.shadowBlur = blur * k * dpr;
        ctx.shadowOffsetX = dist * 0.7314 * k * dpr;
        ctx.shadowOffsetY = dist * 0.6820 * k * dpr;
      };
      const noShadow = () => { ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0; };

      // hour hand — luminous ivory/gold leaf dauphine
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(hr * 30 * Math.PI / 180);
      shadow(9, 4.0, 0.62);
      leafHand(ctx, R * 0.50, R * 0.13, R * 0.040);
      ctx.fillStyle = "#fbf3dc"; ctx.fill();
      noShadow();
      facet(ctx, R * 0.50, R * 0.13, R * 0.040, "#fffdf4", "#d9b56a");
      ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "rgba(70,46,14,0.85)"; ctx.stroke();
      ctx.restore();

      // minute hand — longer luminous ivory/gold leaf dauphine
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(min * 6 * Math.PI / 180);
      shadow(14, 5.5, 0.58);
      leafHand(ctx, R * 0.74, R * 0.15, R * 0.031);
      ctx.fillStyle = "#fbf3dc"; ctx.fill();
      noShadow();
      facet(ctx, R * 0.74, R * 0.15, R * 0.031, "#fffdf4", "#d9b56a");
      ctx.lineWidth = Math.max(1, R * 0.005); ctx.strokeStyle = "rgba(70,46,14,0.85)"; ctx.stroke();
      ctx.restore();

      // second hand — slender warm gold with a small leaf counterweight
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(sec * 6 * Math.PI / 180);
      shadow(22, 8.5, 0.5);
      ctx.beginPath();
      ctx.moveTo(-R * 0.0055, R * 0.20);
      ctx.lineTo(R * 0.0055, R * 0.20);
      ctx.lineTo(R * 0.0028, -R * 0.80);
      ctx.lineTo(-R * 0.0028, -R * 0.80);
      ctx.closePath();
      const sg = ctx.createLinearGradient(-R * 0.006, 0, R * 0.006, 0);
      sg.addColorStop(0, "#fff1c2"); sg.addColorStop(0.5, "#f0c766"); sg.addColorStop(1, "#b8862f");
      ctx.fillStyle = sg; ctx.fill();
      // leaf counterweight
      ctx.save(); ctx.translate(0, R * 0.135); ctx.rotate(Math.PI);
      leafHand(ctx, R * 0.075, R * 0.0, R * 0.022);
      ctx.fillStyle = "#e8b955"; ctx.fill();
      ctx.restore();
      noShadow();
      ctx.restore();

      // centre cap: bronze ring + ivory dome
      ctx.save();
      shadow(4, 2.4, 0.6);
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.046, 0, TAU); ctx.fillStyle = "#b98a3e"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(cx - R * 0.016, cy - R * 0.018, R * 0.004, cx, cy, R * 0.036);
      cap.addColorStop(0, "#fffdf6"); cap.addColorStop(0.5, "#f1dfb0"); cap.addColorStop(1, "#a87a34");
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.034, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.010, 0, TAU); ctx.fillStyle = "#3a2710"; ctx.fill();
      ctx.restore();
    },

    update(t) {
      this.lastT = t;
      if (!this.canvas || !this.w || !this.h) return;
      this.geom();
      this.renderBase();
      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const hourF = t.h + t.m / 60 + (t.s + (t.ms || 0) / 1000) / 3600;
      // firefly motion follows real elapsed time blended with clock seconds so it drifts even when paused,
      // but stays deterministic for a given clock time.
      const animT = (t.date ? t.date.getTime() / 1000 : hourF * 3600);
      this.drawScene(hourF, animT % 100000);
      this.drawHands(t);
    },
  };

  /* leaf-inspired dauphine: pointed tip, gently swelling shoulders, tapered tail */
  function leafHand(ctx, len, tail, w) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.bezierCurveTo(w * 0.55, -len * 0.86, w, -len * 0.62, w, -len * 0.40);
    ctx.bezierCurveTo(w, -len * 0.18, w * 0.42, -tail * 0.2, w * 0.30, tail);
    ctx.lineTo(-w * 0.30, tail);
    ctx.bezierCurveTo(-w * 0.42, -tail * 0.2, -w, -len * 0.18, -w, -len * 0.40);
    ctx.bezierCurveTo(-w, -len * 0.62, -w * 0.55, -len * 0.86, 0, -len);
    ctx.closePath();
  }
  /* two-tone facet: bright left half, warmer gold right half, split along the centre ridge */
  function facet(ctx, len, tail, w, left, right) {
    ctx.save();
    leafHand(ctx, len, tail, w);
    ctx.clip();
    ctx.fillStyle = left;
    ctx.fillRect(-w * 1.2, -len * 1.05, w * 1.2, len * 1.05 + tail * 1.2);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, right); g.addColorStop(1, "#a87a34");
    ctx.fillStyle = g;
    ctx.fillRect(0, -len * 1.05, w * 1.2, len * 1.05 + tail * 1.2);
    ctx.restore();
    // outline path restored for stroking by caller
    leafHand(ctx, len, tail, w);
  }

  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(terrarium);
})();
