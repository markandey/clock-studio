/* Face 14: Yoga 2 — Video State Graph + Tracked Virtual Ink
   Real AI-generated 480p studio video clips pinned to a single anchor frame at both ends,
   playing hardware-accelerated behind frosted glass with dual-video seamless transitions
   and build-time OpenCV hand-tracked virtual dry-erase marker ink. */
(function () {
  const R_BEZEL = 482;
  const R_GLASS = 446;
  const DEG = Math.PI / 180;
  const H_LEN = 250;
  const M_LEN = 368;

  const SECTOR_CLIPS = [
    "sector-12", // mins 55..04
    "sector-02", // mins 05..14
    "sector-04", // mins 15..24
    "sector-06", // mins 25..34
    "sector-08", // mins 35..44
    "sector-10", // mins 45..54
  ];
  const IDLE_CLIPS = [
    "idle-yoga-1",
    "idle-relax",
    "idle-yoga-2",
    "idle-sit",
  ];
  const ALL_CLIPS = SECTOR_CLIPS.concat(IDLE_CLIPS);
  const DEFAULT_DUR = 5.04;
  const IDLE_PERIOD = 7.2; // serene 0.66x playback for yoga & sitting loops
  const DRAW_START = 48.0;
  const DRAW_END = 59.5;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeInOut = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };

  /* ======================== ASSET PRELOAD (ANCHOR + TRACKS + BLOB CACHE) ======================== */
  const anchorImg = new Image();
  let anchorReady = false;
  anchorImg.onload = () => { anchorReady = true; };
  anchorImg.src = "assets/yoga2/anchor.webp";

  let tracksData = null;
  let assetsStarted = false;
  const blobUrls = Object.create(null);

  function startAssetPreload() {
    if (assetsStarted) return;
    assetsStarted = true;
    fetch("assets/yoga2/tracks.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) tracksData = d; })
      .catch(() => {});

    // Defer background blob preloading slightly so the active clip decodes & seeks at full priority first
    setTimeout(() => {
      let i = 0;
      const next = () => {
        if (i >= ALL_CLIPS.length) return;
        const name = ALL_CLIPS[i++];
        fetch("assets/yoga2/" + name + ".mp4")
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((buf) => {
            if (buf) blobUrls[name] = URL.createObjectURL(new Blob([buf], { type: "video/mp4" }));
          })
          .catch(() => {})
          .finally(() => setTimeout(next, 60));
      };
      next();
    }, 900);
  }

  function clipSrc(name) {
    return blobUrls[name] || ("assets/yoga2/" + name + ".mp4");
  }

  function getTrack(name) {
    if (tracksData && tracksData[name]) return tracksData[name];
    return { duration: DEFAULT_DUR, wipe: [0.9, 2.3], draw: [2.5, 4.2], points: [] };
  }

  function sampleTrackPoint(track, tClip) {
    const pts = track && track.points;
    if (!pts || !pts.length) return { x: 0.5, y: 0.5 };
    if (tClip <= pts[0][0]) return { x: pts[0][1], y: pts[0][2] };
    const last = pts[pts.length - 1];
    if (tClip >= last[0]) return { x: last[1], y: last[2] };
    for (let i = 1; i < pts.length; i++) {
      if (pts[i][0] >= tClip) {
        const a = pts[i - 1], b = pts[i];
        const f = (tClip - a[0]) / Math.max(0.001, b[0] - a[0]);
        return { x: lerp(a[1], b[1], f), y: lerp(a[2], b[2], f) };
      }
    }
    return { x: 0.5, y: 0.5 };
  }

  /* ======================== DETERMINISTIC STATE GRAPH PLANNER ======================== */
  function sectorForMinute(m) {
    // 55..04 -> 0 (12), 05..14 -> 1 (02), 15..24 -> 2 (04), 25..34 -> 3 (06), 35..44 -> 4 (08), 45..54 -> 5 (10)
    const idx = Math.floor(((m + 5) % 60) / 10);
    return SECTOR_CLIPS[idx] || "sector-12";
  }

  function planForTime(t) {
    const sec = t.s + (t.ms || 0) / 1000;
    const totalMin = t.h * 60 + t.m;
    const nextMin = (t.m + 1) % 60;
    const mAngleCur = t.m * 6;
    const mAngleNext = nextMin * 6;
    const hAngleCur = ((t.h % 12) + t.m / 60) * 30;
    const hAngleNext = ((t.h % 12) + (t.m + 1) / 60) * 30;
    const dayHour = t.h + t.m / 60 + sec / 3600;

    if (sec >= DRAW_START && sec < DRAW_END) {
      const clip = sectorForMinute(nextMin);
      const track = getTrack(clip);
      const dur = track.duration || DEFAULT_DUR;
      const span = DRAW_END - DRAW_START;
      const u = clamp((sec - DRAW_START) / span, 0, 1);
      const tClip = u * dur;
      const [w0, w1] = track.wipe || [0.9, 2.3];
      const [d0, d1] = track.draw || [2.5, 4.2];

      let minHand = null;
      let smudge = null;
      let hourAngle = hAngleCur;
      let drawTipU = -1;

      if (tClip < w0) {
        minHand = { angle: mAngleCur, seed: totalMin * 1.37, uStart: 0, uEnd: 1 };
      } else if (tClip <= w1) {
        const wp = easeInOut((tClip - w0) / Math.max(0.1, w1 - w0));
        minHand = { angle: mAngleCur, seed: totalMin * 1.37, uStart: 0, uEnd: Math.max(0, 1 - wp) };
        smudge = { angle: mAngleCur, seed: totalMin * 1.37, len: M_LEN, prog: wp, alpha: Math.sin(wp * Math.PI) * 0.9 };
      } else if (tClip < d0) {
        const fade = clamp(1 - (tClip - w1) / Math.max(0.15, d0 - w1), 0, 1);
        smudge = { angle: mAngleCur, seed: totalMin * 1.37, len: M_LEN, prog: 1, alpha: fade * 0.35 };
      } else if (tClip <= d1) {
        const dp = easeInOut((tClip - d0) / Math.max(0.1, d1 - d0));
        minHand = { angle: mAngleNext, seed: (totalMin + 1) * 1.37, uStart: 0, uEnd: dp };
        hourAngle = lerp(hAngleCur, hAngleNext, dp);
        drawTipU = dp;
      } else {
        minHand = { angle: mAngleNext, seed: (totalMin + 1) * 1.37, uStart: 0, uEnd: 1 };
        hourAngle = hAngleNext;
      }

      // Subtle 1.5-2% camera pan nudge so tracked hand tip visually tracks the drawn stroke
      let panX = 0, panY = 0;
      if (drawTipU >= 0) {
        const hp = sampleTrackPoint(track, tClip);
        const nib = handPoint(mAngleNext, drawTipU, M_LEN, (totalMin + 1) * 1.37);
        const targetNx = nib.x / 1000;
        const targetNy = nib.y / 1000;
        panX = clamp((targetNx - hp.x) * 42, -16, 16);
        panY = clamp((targetNy - hp.y) * 42, -16, 16);
      }

      return {
        mode: "draw",
        clip,
        tClip,
        dur,
        rate: dur / span,
        hourHand: { angle: hourAngle, seed: (t.h * 7 + 3) * 1.13, uStart: 0, uEnd: 1 },
        minHand,
        smudge,
        panX,
        panY,
        dayHour,
      };
    }

    if (sec >= DRAW_END) {
      // Settled on anchor with newly drawn minute hand
      const clip = IDLE_CLIPS[totalMin % IDLE_CLIPS.length];
      return {
        mode: "settle",
        clip,
        tClip: 0,
        dur: DEFAULT_DUR,
        rate: DEFAULT_DUR / IDLE_PERIOD,
        hourHand: { angle: hAngleNext, seed: (t.h * 7 + 3) * 1.13, uStart: 0, uEnd: 1 },
        minHand: { angle: mAngleNext, seed: (totalMin + 1) * 1.37, uStart: 0, uEnd: 1 },
        smudge: null,
        panX: 0,
        panY: 0,
        dayHour,
      };
    }

    // Idle window (0 .. 48s): deterministic minute-based rotation through yoga / sit / relax clips
    const block = Math.floor(sec / 24); // switch idle theme gently halfway through the minute
    const clip = IDLE_CLIPS[(totalMin + block) % IDLE_CLIPS.length];
    const dur = DEFAULT_DUR;
    const cyclePos = (sec % IDLE_PERIOD) / IDLE_PERIOD;
    const tClip = clamp(cyclePos * dur, 0, dur - 0.04);

    return {
      mode: "idle",
      clip,
      tClip,
      dur,
      rate: dur / IDLE_PERIOD,
      hourHand: { angle: hAngleCur, seed: (t.h * 7 + 3) * 1.13, uStart: 0, uEnd: 1 },
      minHand: { angle: mAngleCur, seed: totalMin * 1.37, uStart: 0, uEnd: 1 },
      smudge: null,
      panX: 0,
      panY: 0,
      dayHour,
    };
  }

  /* ======================== HAND-DRAWN MARKER GEOMETRY ======================== */
  function handPoint(angleDeg, u, len, seed) {
    const rad = (angleDeg - 90) * DEG;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const px = -dy;
    const py = dx;
    const dist = u * len;
    const wob = (Math.sin(u * 9.5 + seed) * 1.9 + Math.sin(u * 19.3 + seed * 1.7) * 0.8) * Math.sin(u * Math.PI);
    return {
      x: 500 + dx * dist + px * wob,
      y: 500 + dy * dist + py * wob,
      dx, dy, px, py,
    };
  }

  function drawMarkerHand(ctx, hand, len, baseWidth) {
    if (!hand || hand.uEnd <= hand.uStart + 0.005) return;
    const u0 = hand.uStart;
    const u1 = hand.uEnd;
    const steps = Math.max(8, Math.round((u1 - u0) * 32));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = lerp(u0, u1, i / steps);
      pts.push(handPoint(hand.angle, u, len, hand.seed));
    }

    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const u = lerp(u0, u1, i / steps);
      const w = baseWidth * (0.52 - 0.07 * u + 0.025 * Math.sin(u * 10 + hand.seed));
      leftPts.push({ x: p.x + p.px * w, y: p.y + p.py * w });
      rightPts.push({ x: p.x - p.px * w, y: p.y - p.py * w });
    }

    const traceStroke = () => {
      ctx.beginPath();
      ctx.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i < leftPts.length; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
      const tip = pts[pts.length - 1];
      ctx.lineTo(tip.x + tip.dx * 3, tip.y + tip.dy * 3);
      for (let i = rightPts.length - 1; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
      ctx.closePath();
    };

    ctx.save();
    ctx.translate(2.5, 3.2);
    traceStroke();
    ctx.fillStyle = "rgba(18, 22, 30, 0.16)";
    ctx.fill();
    ctx.restore();

    traceStroke();
    ctx.fillStyle = "#161920";
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = "rgba(56, 62, 74, 0.32)";
    ctx.lineWidth = Math.max(2, baseWidth * 0.18);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawSmudge(ctx, sm, scale) {
    if (!sm || sm.alpha <= 0.01) return;
    const uStart = Math.max(0, 1 - sm.prog);
    const p0 = handPoint(sm.angle, uStart, sm.len, sm.seed);
    const p1 = handPoint(sm.angle, 1.0, sm.len, sm.seed);
    ctx.save();
    ctx.filter = "blur(" + (7.5 * scale).toFixed(1) + "px)";
    ctx.strokeStyle = "rgba(38, 44, 54, " + (sm.alpha * 0.22).toFixed(3) + ")";
    ctx.lineWidth = 44;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.stroke();
    ctx.restore();
  }

  /* ======================== AMBIENT LIGHTING & CACHED TEXTURES ======================== */
  function ambientTintForHour(h) {
    if (h >= 5.5 && h < 8.5) return { fill: "rgba(255, 198, 152, 0.10)", night: 0 };
    if (h >= 8.5 && h < 16.5) return { fill: "rgba(248, 250, 255, 0.03)", night: 0 };
    if (h >= 16.5 && h < 19.5) return { fill: "rgba(255, 174, 110, 0.13)", night: 0.05 };
    return { fill: "rgba(28, 38, 64, 0.22)", night: 0.28 };
  }

  function buildGrainCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    const img = g.createImageData(size, size);
    const d = img.data;
    let seed = 246813;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = seed >>> 24;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 24;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function buildBezelCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const s = size / 1000;
    ctx.scale(s, s);

    ctx.save();
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL, 0, Math.PI * 2);
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2, true);
    const bezelGrad = ctx.createLinearGradient(120, 90, 880, 910);
    bezelGrad.addColorStop(0, "#cfd5df");
    bezelGrad.addColorStop(0.28, "#8c94a3");
    bezelGrad.addColorStop(0.55, "#464c58");
    bezelGrad.addColorStop(0.82, "#788090");
    bezelGrad.addColorStop(1, "#2a2f3a");
    ctx.fillStyle = bezelGrad;
    ctx.fill("evenodd");

    ctx.strokeStyle = "rgba(255, 255, 255, 0.34)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(18, 22, 30, 0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS + 1, 0, Math.PI * 2);
    ctx.stroke();

    const innerRim = ctx.createRadialGradient(500, 500, R_GLASS - 26, 500, 500, R_GLASS);
    innerRim.addColorStop(0, "rgba(18, 22, 30, 0)");
    innerRim.addColorStop(0.75, "rgba(18, 22, 30, 0.14)");
    innerRim.addColorStop(1, "rgba(18, 22, 30, 0.36)");
    ctx.fillStyle = innerRim;
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 60; i++) {
      const a = (i * 6 - 90) * DEG;
      const isMajor = i % 5 === 0;
      const isCard = i % 15 === 0;
      const r1 = R_GLASS - 14;
      const r2 = isCard ? R_GLASS - 54 : isMajor ? R_GLASS - 42 : R_GLASS - 28;
      const w = isCard ? 5.2 : isMajor ? 3.4 : 1.7;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
      ctx.lineWidth = w;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(500 + Math.cos(a) * r1 + 1, 500 + Math.sin(a) * r1 + 1);
      ctx.lineTo(500 + Math.cos(a) * r2 + 1, 500 + Math.sin(a) * r2 + 1);
      ctx.stroke();

      ctx.strokeStyle = isMajor ? "rgba(28, 33, 42, 0.84)" : "rgba(42, 48, 58, 0.56)";
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(500 + Math.cos(a) * r1, 500 + Math.sin(a) * r1);
      ctx.lineTo(500 + Math.cos(a) * r2, 500 + Math.sin(a) * r2);
      ctx.stroke();
    }

    ctx.restore();
    return c;
  }

  /* ======================== DUAL-VIDEO STATE GRAPH ENGINE ======================== */
  function createVideoSlot(host, onSeeked) {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.preload = "auto";
    v.loop = true;
    v.style.cssText = "position:absolute;width:2px;height:2px;opacity:0.001;pointer-events:none;left:0;top:0;";
    if (host) host.appendChild(v);
    const slot = { el: v, clip: null, pendingSeek: null };
    v.addEventListener("loadedmetadata", () => {
      if (slot.pendingSeek != null) {
        const target = clamp(slot.pendingSeek, 0, Math.max(0.01, (v.duration || DEFAULT_DUR) - 0.03));
        slot.pendingSeek = null;
        try { v.currentTime = target; } catch (e) {}
      }
    });
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("loadeddata", onSeeked);
    return slot;
  }

  /* ======================== FACE EXPORT ======================== */
  const yoga2Face = {
    id: "yoga-2",
    name: "Yoga 2",
    kind: "analog",
    tag: "Video State Graph · Frosted Glass",
    bg: "#12151c",
    readout: true,
    thumb: '<svg viewBox="0 0 120 120"><defs><radialGradient id="y2_t" cx="38%" cy="32%" r="70%"><stop offset="0%" stop-color="#f6f7f9"/><stop offset="70%" stop-color="#e3e5ea"/><stop offset="100%" stop-color="#c2c6cf"/></radialGradient><filter id="y2_b"><feGaussianBlur stdDeviation="1.4"/></filter></defs><circle cx="60" cy="60" r="54" fill="url(#y2_t)" stroke="#7a8290" stroke-width="5"/><g filter="url(#y2_b)" opacity="0.92"><circle cx="60" cy="30" r="8" fill="#c98e68"/><path d="M51 40 C51 36 69 36 69 40 L67 57 L53 57 Z" fill="#e6534b"/><path d="M53 60 L67 60 L68 74 L52 74 Z" fill="#e6534b"/><path d="M52 42 Q40 28 54 18 M68 42 Q80 28 66 18" stroke="#c98e68" stroke-width="4" stroke-linecap="round" fill="none"/></g><circle cx="60" cy="60" r="50" fill="#f7f9fc" opacity="0.14"/><line x1="60" y1="60" x2="43" y2="45" stroke="#171a22" stroke-width="5" stroke-linecap="round"/><line x1="60" y1="60" x2="87" y2="33" stroke="#171a22" stroke-width="3.6" stroke-linecap="round"/><circle cx="60" cy="60" r="2.6" fill="#171a22"/></svg>',

    mount(host) {
      startAssetPreload();
      host.innerHTML = "";
      this.host = host;
      const c = document.createElement("canvas");
      c.style.cssText = "display:block;flex:0 0 auto;";
      host.appendChild(c);
      this.canvas = c;
      this.ctx = c.getContext("2d");
      this.grainBuf = null;
      this.bezelBuf = null;
      this.size = 0;
      this.cssSize = 0;
      this.lastT = null;
      this.lastSimSec = null;
      this.lastWallMs = 0;
      this.xfadeStart = 0;
      this.xfadeDur = 220;

      const onFrameReady = () => {
        if (this.lastT && this.canvas) this.renderFrame(this.lastT, this.lastPlan);
      };
      this.slots = [createVideoSlot(host, onFrameReady), createVideoSlot(host, onFrameReady)];
      this.activeIdx = 0;
      this.prevIdx = 1;
      this.lastPlan = null;
    },

    ensureSize() {
      const rect = this.host.getBoundingClientRect();
      const cssSize = Math.max(160, Math.floor(Math.min(rect.width, rect.height)));
      if (cssSize !== this.cssSize) {
        this.cssSize = cssSize;
        this.canvas.style.width = cssSize + "px";
        this.canvas.style.height = cssSize + "px";
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const phys = Math.round(cssSize * dpr);
      if (phys === this.size) return;
      this.size = phys;
      this.canvas.width = phys;
      this.canvas.height = phys;
      this.grainBuf = buildGrainCanvas(phys);
      this.bezelBuf = buildBezelCanvas(phys);
    },

    syncVideo(plan, t) {
      const nowWall = performance.now();
      const simSec = t.h * 3600 + t.m * 60 + t.s + (t.ms || 0) / 1000;
      const dtWall = this.lastWallMs ? (nowWall - this.lastWallMs) / 1000 : 0.016;
      const dtSim = this.lastSimSec != null ? simSec - this.lastSimSec : dtWall;
      this.lastWallMs = nowWall;
      this.lastSimSec = simSec;

      // Detect paused, scrubbed, or high-speed fast-forward (>2.5x)
      const isPaused = Math.abs(dtSim) < 0.0005;
      const isScrubbed = Math.abs(dtSim) > 0.45 && Math.abs(dtSim) < 86000;
      const simSpeed = dtWall > 0.001 ? dtSim / dtWall : 1;
      const isLivePace = !isPaused && !isScrubbed && simSpeed > 0.3 && simSpeed < 2.5;

      let active = this.slots[this.activeIdx];
      if (active.clip !== plan.clip) {
        // Swap to standby slot for smooth 220ms anchor crossfade
        this.prevIdx = this.activeIdx;
        this.activeIdx = 1 - this.activeIdx;
        active = this.slots[this.activeIdx];
        active.clip = plan.clip;
        active.el.src = clipSrc(plan.clip);
        active.el.load();
        active.pendingSeek = plan.tClip;
        this.xfadeStart = nowWall;
      }

      const v = active.el;
      if (v.readyState >= 1) {
        const target = clamp(plan.tClip, 0, Math.max(0.01, (v.duration || plan.dur) - 0.03));
        if (active.pendingSeek != null) {
          active.pendingSeek = null;
          try { v.currentTime = target; } catch (e) {}
        } else if (!isLivePace) {
          if (!v.paused) { try { v.pause(); } catch (e) {} }
          if (!v.seeking && Math.abs(v.currentTime - target) > 0.04) {
            try { v.currentTime = target; } catch (e) {}
          }
        } else {
          const desiredRate = clamp(plan.rate * simSpeed, 0.25, 2.0);
          if (Math.abs(v.playbackRate - desiredRate) > 0.04) {
            try { v.playbackRate = desiredRate; } catch (e) {}
          }
          if (v.paused) {
            const p = v.play();
            if (p && p.catch) p.catch(() => {});
          }
          if (!v.seeking && Math.abs(v.currentTime - target) > 0.38) {
            try { v.currentTime = target; } catch (e) {}
          }
        }
      } else {
        active.pendingSeek = plan.tClip;
      }
    },

    drawVideoSource(ctx, src, panX, panY, alpha) {
      if (alpha <= 0.005) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      // Slight 3% overscan so subtle pan nudge never reveals edges inside circular glass
      const pad = 18;
      const x = 500 - R_GLASS - pad + panX;
      const y = 500 - R_GLASS - pad + panY;
      const wh = (R_GLASS + pad) * 2;
      ctx.drawImage(src, x, y, wh, wh);
      ctx.restore();
    },

    renderFrame(t, plan) {
      if (!this.canvas || !plan) return;
      this.ensureSize();

      const size = this.size;
      const scale = size / 1000;
      const ctx = this.ctx;
      const active = this.slots[this.activeIdx];
      const prev = this.slots[this.prevIdx];

      ctx.clearRect(0, 0, size, size);

      // ---- LAYER 1: Circular Frosted Glass Clip + Real AI Video State Graph ----
      ctx.save();
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
      ctx.clip();

      // Neutral studio backdrop fallback before first frame decodes
      ctx.fillStyle = "#eceef2";
      ctx.fillRect(0, 0, 1000, 1000);

      const xfadeT = clamp((performance.now() - this.xfadeStart) / this.xfadeDur, 0, 1);
      const activeReady = active.el.readyState >= 2;
      const prevReady = prev.el.readyState >= 2 && prev.clip != null;

      ctx.save();
      ctx.filter = "blur(" + (2.0 * scale).toFixed(2) + "px)";

      if (activeReady) {
        if (xfadeT < 1 && prevReady) {
          this.drawVideoSource(ctx, prev.el, 0, 0, 1);
          this.drawVideoSource(ctx, active.el, plan.panX, plan.panY, xfadeT);
        } else {
          this.drawVideoSource(ctx, active.el, plan.panX, plan.panY, 1);
        }
      } else if (prevReady) {
        this.drawVideoSource(ctx, prev.el, 0, 0, 1);
      } else if (anchorReady) {
        this.drawVideoSource(ctx, anchorImg, 0, 0, 1);
      }
      ctx.restore();

      // ---- LAYER 2: Subtle Time-of-Day Ambient Lighting Tint ----
      const amb = ambientTintForHour(plan.dayHour);
      ctx.fillStyle = amb.fill;
      ctx.fillRect(0, 0, 1000, 1000);

      if (amb.night > 0.1) {
        const glow = ctx.createRadialGradient(500, 180, 30, 500, 460, 480);
        glow.addColorStop(0, "rgba(255, 228, 178, 0.16)");
        glow.addColorStop(1, "rgba(255, 210, 150, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, 1000, 1000);
      }

      // ---- LAYER 3: Frosted Glass Surface (Milky Veil + Etched Grain + Specular Sheen) ----
      ctx.fillStyle = "rgba(246, 248, 252, 0.13)";
      ctx.fillRect(0, 0, 1000, 1000);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.20;
      ctx.drawImage(this.grainBuf, 0, 0);
      ctx.restore();

      const sheen = ctx.createLinearGradient(120, 80, 760, 720);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      sheen.addColorStop(0.28, "rgba(255, 255, 255, 0.06)");
      sheen.addColorStop(0.55, "rgba(255, 255, 255, 0.0)");
      sheen.addColorStop(1, "rgba(18, 24, 38, 0.06)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, 1000, 1000);

      // ---- LAYER 4: Synced Virtual Ink (Smudge + Hand-Drawn Marker Hands ON the Glass) ----
      drawSmudge(ctx, plan.smudge, scale);

      ctx.save();
      ctx.filter = "blur(" + (0.55 * scale).toFixed(2) + "px)";
      drawMarkerHand(ctx, plan.hourHand, H_LEN, 25);
      drawMarkerHand(ctx, plan.minHand, M_LEN, 17);
      ctx.restore();

      ctx.save();
      ctx.fillStyle = "rgba(15, 18, 24, 0.18)";
      ctx.beginPath();
      ctx.arc(502, 502.5, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#171b22";
      ctx.beginPath();
      ctx.arc(500, 500, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore(); // end glass clip

      // ---- LAYER 5: Cached 3D Silver Metallic Bezel & 60 Crisp Ticks ----
      ctx.drawImage(this.bezelBuf, 0, 0);
    },

    update(t) {
      if (!this.canvas) return;
      const plan = planForTime(t);
      this.lastT = t;
      this.lastPlan = plan;
      this.syncVideo(plan, t);
      this.renderFrame(t, plan);
    },

    unmount() {
      if (this.slots) {
        this.slots.forEach((s) => {
          try { s.el.pause(); } catch (e) {}
          s.el.removeAttribute("src");
          try { s.el.load(); } catch (e) {}
          if (s.el.parentNode) s.el.parentNode.removeChild(s.el);
        });
      }
      this.slots = null;
      this.host = null;
      this.canvas = null;
      this.ctx = null;
      this.grainBuf = null;
      this.bezelBuf = null;
    },
  };

  window.CLOCK_FACE_YOGA2 = yoga2Face;
})();
