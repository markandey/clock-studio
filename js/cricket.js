/* Clock Studio — Cricket Stadium watch face (100% offline).
   A generated high-resolution, pure top-down (bird's-eye) floodlit cricket stadium video plays
   inside a circular dial, clipped to the inner edge of a metallic dark-green / gold bezel with
   1–12 numerals and 60 minute ticks. While the video is still loading (readyState < 2) a poster
   frame is drawn instead. A broadcast-style scoreboard pill near 6 o'clock shows RUNS/WKTS and
   OVERS, derived deterministically from the clock time: one delivery every 10 seconds, so one over
   per minute and a 50-over innings every 50 minutes. Three hands (luminous white/gold hour and
   minute, crimson leather-ball second) cast lower-right 3D drop shadows from a fixed upper-left light. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const VIDEO_SRC = "assets/cricket-stadium.mp4";
  const POSTER_SRC = "assets/cricket-stadium-poster.webp";

  function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------------- deterministic cricket scoring ---------------- */
  // Outcome of delivery number b (absolute, counted from local midnight in 10-second steps).
  function delivery(b) {
    const r = hash(b * 3 + 17), w = hash(b * 5 + 91);
    let runs = 0;
    if (r < 0.30) runs = 0;
    else if (r < 0.64) runs = 1;
    else if (r < 0.76) runs = 2;
    else if (r < 0.79) runs = 3;
    else if (r < 0.93) runs = 4;
    else runs = 6;
    const wicket = w < 0.034 ? 1 : 0;
    return { runs: wicket ? 0 : runs, wicket };
  }

  const INNINGS_BALLS = 300; // 50 overs
  const cache = new Map();   // inningsKey -> array of {runs, wkts} after k deliveries
  function inningsTable(startBall, key) {
    let t = cache.get(key);
    if (t) return t;
    t = [{ runs: 0, wkts: 0, balls: 0 }];
    let runs = 0, wkts = 0;
    for (let k = 1; k <= INNINGS_BALLS; k++) {
      if (wkts < 10) {
        const d = delivery(startBall + k - 1);
        runs += d.runs; wkts += d.wicket;
      }
      t.push({ runs, wkts, balls: k });
    }
    if (cache.size > 64) cache.clear();
    cache.set(key, t);
    return t;
  }

  // Score at a given local time-of-day in seconds (may be fractional).
  function scoreAt(daySec) {
    const ballFloat = daySec / 10;
    const done = Math.floor(ballFloat);           // completed deliveries today
    const innings = Math.floor(done / INNINGS_BALLS);
    const startBall = innings * INNINGS_BALLS;
    const k = done - startBall;                   // deliveries completed in this innings
    const table = inningsTable(startBall, innings);
    // if all out earlier, freeze at the moment the 10th wicket fell
    let kk = k;
    while (kk > 0 && table[kk - 1].wkts >= 10) kk--;
    const s = table[kk];
    const ballsShown = kk;
    return {
      runs: s.runs, wkts: s.wkts,
      overs: Math.floor(ballsShown / 6), balls: ballsShown % 6,
      innings,
      allOut: s.wkts >= 10,
    };
  }

  const cricket = {
    id: "cricket",
    name: "Cricket Stadium",
    kind: "analog",
    bg: "#040806",
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "cricket-wrap";
      wrap.style.cssText = "position:absolute;inset:0;overflow:hidden;";
      const cv = document.createElement("canvas");
      cv.className = "cricket-canvas";
      cv.style.cssText = "width:100%;height:100%;display:block;";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Cricket stadium clock: top-down floodlit cricket match with a live scoreboard");
      wrap.appendChild(cv);

      const video = document.createElement("video");
      video.muted = true; video.defaultMuted = true;
      video.loop = true; video.playsInline = true; video.autoplay = true;
      video.preload = "auto";
      video.setAttribute("muted", ""); video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", ""); video.setAttribute("aria-hidden", "true");
      video.disablePictureInPicture = true;
      video.style.cssText = "position:absolute;width:2px;height:2px;opacity:0;pointer-events:none;left:-10px;top:-10px;";
      video.poster = POSTER_SRC;
      video.src = VIDEO_SRC;
      wrap.appendChild(video);

      const poster = new Image();
      poster.decoding = "async";
      poster.src = POSTER_SRC;

      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.video = video; this.poster = poster;
      this.base = null; this.baseKey = "";
      this.mounted = true;

      poster.onload = () => { if (this.mounted && this.lastT) this.update(this.lastT); };
      const kick = () => { if (this.mounted && this.lastT) this.update(this.lastT); };
      video.addEventListener("loadeddata", kick);
      video.addEventListener("canplay", kick);
      this.tryPlay();

      this.onVis = () => { if (!document.hidden) this.tryPlay(); };
      document.addEventListener("visibilitychange", this.onVis);

      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.resize();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.baseKey = ""; if (this.mounted && this.lastT && this.canvas.isConnected) this.update(this.lastT); });
    },

    unmount() {
      this.mounted = false;
      if (this.ro) this.ro.disconnect();
      if (this.onVis) document.removeEventListener("visibilitychange", this.onVis);
      if (this.video) {
        try { this.video.pause(); } catch (e) {}
        this.video.removeAttribute("src");
        try { this.video.load(); } catch (e) {}
      }
      this.video = null; this.poster = null; this.base = null;
    },

    tryPlay() {
      const v = this.video;
      if (!v || !v.paused) return;
      try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    },

    resize() {
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.baseKey = "";
    },

    geom() {
      const w = this.w, h = this.h;
      const cx = w / 2, cy = h / 2;
      const R = Math.max(40, Math.min(w, h) * 0.455);
      this.cx = cx; this.cy = cy; this.R = R;
      this.Ri = R * 0.80;
    },

    /* ---------- static layer: backdrop, bezel, chapter ring ---------- */
    renderBase() {
      const W = this.canvas.width, Hh = this.canvas.height, dpr = this.dpr;
      const key = W + "x" + Hh;
      if (this.base && this.baseKey === key) return;
      const base = this.base && this.base.width === W && this.base.height === Hh ? this.base : document.createElement("canvas");
      base.width = W; base.height = Hh;
      this.base = base; this.baseKey = key;
      const ctx = base.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = W / dpr, h = Hh / dpr;
      const { cx, cy, R, Ri } = this;

      // night backdrop with faint floodlight glow from upper-left
      const bg = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.45, R * 0.1, cx, cy, Math.max(w, h) * 0.8);
      bg.addColorStop(0, "#0e1a14"); bg.addColorStop(0.55, "#070d0a"); bg.addColorStop(1, "#020403");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

      // grounded shadow of the dial (lower-right)
      const shx = cx + R * 0.06, shy = cy + R * 0.09;
      const gs = ctx.createRadialGradient(shx, shy, R * 0.9, shx, shy, R * 1.18);
      gs.addColorStop(0, "rgba(0,0,0,.65)"); gs.addColorStop(0.55, "rgba(0,0,0,.22)"); gs.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gs; ctx.beginPath(); ctx.arc(shx, shy, R * 1.18, 0, TAU); ctx.fill();

      // metallic bezel: dark green enamel with gold edges
      const bw = R * 0.06;
      const bez = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      bez.addColorStop(0.00, "#f6e3a1");
      bez.addColorStop(0.12, "#b8913f");
      bez.addColorStop(0.30, "#1f5a3a");
      bez.addColorStop(0.50, "#0c2c1c");
      bez.addColorStop(0.70, "#1d5436");
      bez.addColorStop(0.88, "#8a6a2c");
      bez.addColorStop(1.00, "#e9cf86");
      ctx.beginPath(); ctx.arc(cx, cy, R - bw * 0.5, 0, TAU); ctx.lineWidth = bw; ctx.strokeStyle = bez; ctx.stroke();
      // gold hairlines on bezel edges
      ctx.beginPath(); ctx.arc(cx, cy, R - R * 0.004, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "rgba(246,227,161,.85)"; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw + R * 0.003, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.005); ctx.strokeStyle = "rgba(233,207,134,.75)"; ctx.stroke();
      // brushed highlight on the upper-left of the bezel
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw * 0.5, Math.PI * 0.95, Math.PI * 1.55); ctx.lineWidth = bw * 0.55;
      ctx.strokeStyle = "rgba(255,255,255,.10)"; ctx.stroke();
      ctx.restore();

      // chapter ring: deep green with gold tint
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw, 0, TAU); ctx.clip();
      const rg = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, Ri * 0.6, cx, cy, R - bw);
      rg.addColorStop(0, "#123d27"); rg.addColorStop(0.6, "#0a2618"); rg.addColorStop(1, "#05140c");
      ctx.fillStyle = rg; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);

      // gold pinstripes
      ctx.beginPath(); ctx.arc(cx, cy, Ri + R * 0.010, 0, TAU); ctx.lineWidth = R * 0.007; ctx.strokeStyle = "#d4af55"; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R - bw - R * 0.008, 0, TAU); ctx.lineWidth = R * 0.004; ctx.strokeStyle = "rgba(212,175,85,.55)"; ctx.stroke();

      // 60 minute ticks
      for (let i = 0; i < 60; i++) {
        const a = i * 6 * Math.PI / 180;
        const major = i % 5 === 0;
        const r1 = R - bw - R * 0.022, r0 = r1 - (major ? R * 0.040 : R * 0.022);
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
        ctx.lineTo(cx + Math.sin(a) * r1, cy - Math.cos(a) * r1);
        ctx.lineWidth = major ? Math.max(1.5, R * 0.011) : Math.max(1, R * 0.0045);
        ctx.strokeStyle = major ? "#f3dc95" : "rgba(243,220,149,.55)";
        ctx.lineCap = "round";
        ctx.stroke();
      }

      // numerals 1–12
      ctx.font = "800 " + (R * 0.108).toFixed(2) + "px 'Inter', system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      for (let n = 1; n <= 12; n++) {
        const a = n * 30 * Math.PI / 180;
        const rr = Ri + (R - bw - Ri) * 0.52;
        const x = cx + Math.sin(a) * rr, y = cy - Math.cos(a) * rr;
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,.7)"; ctx.shadowBlur = R * 0.012 * dpr;
        ctx.shadowOffsetX = R * 0.004 * dpr; ctx.shadowOffsetY = R * 0.005 * dpr;
        ctx.lineWidth = R * 0.012; ctx.strokeStyle = "rgba(3,12,7,.85)"; ctx.lineJoin = "round";
        ctx.strokeText(String(n), x, y);
        ctx.restore();
        const ng = ctx.createLinearGradient(x, y - R * 0.055, x, y + R * 0.055);
        ng.addColorStop(0, "#fff8dc"); ng.addColorStop(0.5, "#f1d98e"); ng.addColorStop(1, "#c9a24a");
        ctx.fillStyle = ng; ctx.fillText(String(n), x, y);
      }
      ctx.restore();

      // interior fallback fill (under the video)
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.clip();
      ctx.fillStyle = "#0d3a1f"; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
      ctx.restore();
    },

    update(t) {
      this.lastT = t;
      if (!this.w || !this.h || !this.canvas) return;
      this.geom();
      this.renderBase();
      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { cx, cy, R, Ri } = this;

      // ---- stadium video (or poster) clipped to the inner dial ----
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.clip();
      const v = this.video;
      let src = null, sw = 0, sh = 0;
      if (v && v.readyState >= 2 && v.videoWidth > 0) {
        src = v; sw = v.videoWidth; sh = v.videoHeight;
        if (v.paused) this.tryPlay();
      } else if (this.poster && this.poster.complete && this.poster.naturalWidth > 0) {
        src = this.poster; sw = this.poster.naturalWidth; sh = this.poster.naturalHeight;
      }
      if (src) {
        // cover the dial circle with a centered square crop of the source
        const side = Ri * 2;
        const s = Math.min(sw, sh);
        try { ctx.drawImage(src, (sw - s) / 2, (sh - s) / 2, s, s, cx - Ri, cy - Ri, side, side); } catch (e) {}
        this.canvas.dataset.video = src === v ? "playing" : "poster";
      }
      // subtle radial vignette so the bezel and markers pop
      const vg = ctx.createRadialGradient(cx, cy, Ri * 0.55, cx, cy, Ri);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(0.78, "rgba(0,4,2,.18)");
      vg.addColorStop(1, "rgba(0,4,2,.62)");
      ctx.fillStyle = vg; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
      // faint upper-left sheen (glass)
      const shn = ctx.createRadialGradient(cx - Ri * 0.55, cy - Ri * 0.6, 0, cx - Ri * 0.55, cy - Ri * 0.6, Ri * 1.2);
      shn.addColorStop(0, "rgba(255,255,255,.07)"); shn.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shn; ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);

      this.paintScoreboard(ctx, t);
      ctx.restore();

      // inner rim line
      ctx.beginPath(); ctx.arc(cx, cy, Ri, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.006); ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, Ri + R * 0.003, 0, TAU); ctx.lineWidth = Math.max(1, R * 0.003); ctx.strokeStyle = "rgba(233,207,134,.35)"; ctx.stroke();

      this.paintHands(ctx, t);
    },

    paintScoreboard(ctx, t) {
      const { cx, cy, R, Ri } = this;
      const daySec = t.h * 3600 + t.m * 60 + t.s + (t.ms || 0) / 1000;
      const sc = scoreAt(daySec);
      const label = sc.runs + "/" + sc.wkts;
      const overs = sc.overs + "." + sc.balls + " OV";

      const pw = Ri * 0.70, ph = Ri * 0.135;
      const px = cx - pw / 2, py = cy + Ri * 0.50 - ph / 2;
      const rad = ph / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = R * 0.03 * this.dpr;
      ctx.shadowOffsetX = R * 0.012 * this.dpr; ctx.shadowOffsetY = R * 0.014 * this.dpr;
      roundRect(ctx, px, py, pw, ph, rad);
      const pg = ctx.createLinearGradient(px, py, px, py + ph);
      pg.addColorStop(0, "rgba(10,26,18,.90)"); pg.addColorStop(1, "rgba(3,10,6,.92)");
      ctx.fillStyle = pg; ctx.fill();
      ctx.shadowColor = "rgba(0,0,0,0)"; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
      roundRect(ctx, px, py, pw, ph, rad);
      ctx.lineWidth = Math.max(1, R * 0.005); ctx.strokeStyle = "rgba(222,188,100,.85)"; ctx.stroke();

      // live dot
      const dx = px + ph * 0.55, dy = py + ph / 2;
      ctx.beginPath(); ctx.arc(dx, dy, ph * 0.11, 0, TAU); ctx.fillStyle = "#ff3b30"; ctx.fill();

      ctx.textBaseline = "middle";
      const fs = ph * 0.50;
      ctx.font = "800 " + fs.toFixed(2) + "px 'Inter', system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(label, dx + ph * 0.28, dy + fs * 0.04);

      ctx.textAlign = "right";
      ctx.font = "700 " + (fs * 0.86).toFixed(2) + "px 'Inter', system-ui, sans-serif";
      ctx.fillStyle = "#f1d98e";
      ctx.fillText(overs, px + pw - ph * 0.45, dy + fs * 0.04);
      ctx.restore();

      this.canvas.dataset.score = label + " · " + overs;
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

      // hour hand: luminous white/gold
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(hr * 30 * Math.PI / 180);
      shadow(9, 3.4, 0.55);
      hand(ctx, R * 0.48, R * 0.13, R * 0.036, R * 0.020);
      ctx.fillStyle = "#fbf6e4"; ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.008); ctx.strokeStyle = "#8a6a2c"; ctx.stroke();
      // lume inlay
      hand(ctx, R * 0.43, -R * 0.02, R * 0.020, R * 0.010);
      ctx.fillStyle = "#fffdf2"; ctx.fill();
      ctx.restore();

      // minute hand
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(min * 6 * Math.PI / 180);
      shadow(14, 5.2, 0.52);
      hand(ctx, R * 0.72, R * 0.15, R * 0.027, R * 0.012);
      ctx.fillStyle = "#fbf6e4"; ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.007); ctx.strokeStyle = "#8a6a2c"; ctx.stroke();
      hand(ctx, R * 0.67, -R * 0.02, R * 0.014, R * 0.006);
      ctx.fillStyle = "#fffdf2"; ctx.fill();
      ctx.restore();

      // second hand: crimson leather-ball red with a gold seam ring near the tail
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(sec * 6 * Math.PI / 180);
      shadow(22, 8.5, 0.45);
      ctx.beginPath();
      ctx.moveTo(-R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.006, R * 0.20);
      ctx.lineTo(R * 0.0032, -R * 0.84);
      ctx.lineTo(-R * 0.0032, -R * 0.84);
      ctx.closePath();
      ctx.fillStyle = "#d8202a"; ctx.fill();
      // counterweight: small cricket ball
      ctx.beginPath(); ctx.arc(0, R * 0.14, R * 0.030, 0, TAU); ctx.fillStyle = "#b5171f"; ctx.fill();
      noShadow();
      ctx.lineWidth = Math.max(1, R * 0.004); ctx.strokeStyle = "#f3dc95";
      ctx.beginPath(); ctx.moveTo(-R * 0.026, R * 0.14); ctx.quadraticCurveTo(0, R * 0.125, R * 0.026, R * 0.14); ctx.stroke();
      ctx.restore();

      // centre cap
      ctx.save();
      shadow(4, 2.2, 0.55);
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.046, 0, TAU); ctx.fillStyle = "#c9a24a"; ctx.fill();
      noShadow();
      const cap = ctx.createRadialGradient(cx - R * 0.016, cy - R * 0.018, R * 0.004, cx, cy, R * 0.038);
      cap.addColorStop(0, "#fffbe8"); cap.addColorStop(0.45, "#e3c878"); cap.addColorStop(1, "#7a5c22");
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.036, 0, TAU); ctx.fillStyle = cap; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.011, 0, TAU); ctx.fillStyle = "#1a1206"; ctx.fill();
      ctx.restore();
    },
  };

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

  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(cricket);
})();
