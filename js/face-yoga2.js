/* Face 14: Yoga 2 — 12-Sector Video State Graph + Hand-Locked Virtual Ink
   Real AI-generated 480p studio video clips pinned to a single anchor frame at both ends,
   playing hardware-accelerated behind frosted glass with dual-video seamless transitions,
   per-frame blue-rag & marker-hand tracking, position-driven erase/draw, and smooth
   zoom+pan spatial alignment so her filmed hand meets the clock ink. */
(function () {
  const R_BEZEL = 482;
  const R_GLASS = 446;
  const BASE_PAD = 18;
  const BASE_WH = (R_GLASS + BASE_PAD) * 2; // 928
  const DEG = Math.PI / 180;
  const H_LEN = 250;
  const M_LEN = 368;

  const SECTOR_CLIPS = [
    "sector-12", // mins 58..02 (0 deg)
    "sector-01", // mins 03..07 (30 deg)
    "sector-02", // mins 08..12 (60 deg)
    "sector-03", // mins 13..17 (90 deg)
    "sector-04", // mins 18..22 (120 deg)
    "sector-05", // mins 23..27 (150 deg)
    "sector-06", // mins 28..32 (180 deg)
    "sector-07", // mins 33..37 (210 deg)
    "sector-08", // mins 38..42 (240 deg)
    "sector-09", // mins 43..47 (270 deg)
    "sector-10", // mins 48..52 (300 deg)
    "sector-11", // mins 53..57 (330 deg)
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
  const ACTIVE_ZOOM = 1.14; // +14% zoom during wipe/draw -> 83px safe pan margin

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
  let tracksListeners = [];
  let assetsStarted = false;
  const blobUrls = Object.create(null);

  function startAssetPreload() {
    if (assetsStarted) return;
    assetsStarted = true;
    fetch("assets/yoga2/tracks.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          tracksData = d;
          tracksListeners.forEach((fn) => { try { fn(); } catch (e) {} });
        }
      })
      .catch(() => {});

    // Background blob preloading of remaining clips after initial paint
    setTimeout(() => {
      let i = 0;
      const next = () => {
        if (i >= ALL_CLIPS.length) return;
        const name = ALL_CLIPS[i++];
        if (blobUrls[name] || blobInFlight[name]) { setTimeout(next, 10); return; }
        fetchClipBlob(name).finally(() => setTimeout(next, 50));
      };
      next();
    }, 900);
  }

  const blobInFlight = Object.create(null);
  function fetchClipBlob(name) {
    if (blobUrls[name]) return Promise.resolve(blobUrls[name]);
    if (blobInFlight[name]) return blobInFlight[name];
    blobInFlight[name] = fetch("assets/yoga2/" + name + ".mp4")
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((buf) => {
        if (buf) blobUrls[name] = URL.createObjectURL(new Blob([buf], { type: "video/mp4" }));
        return blobUrls[name] || null;
      })
      .catch(() => null);
    return blobInFlight[name];
  }

  function clipSrc(name) {
    return blobUrls[name] || ("assets/yoga2/" + name + ".mp4");
  }

  function getTrack(name) {
    if (tracksData && tracksData[name]) return tracksData[name];
    return { duration: DEFAULT_DUR, wipe: [0.7, 2.2], draw: [2.5, 4.3], points: [] };
  }

  // Sample per-frame tracked rag (rx, ry) and marker hand (mx, my) at clip time tClip
  function sampleTrackHands(track, tClip) {
    const pts = track && track.points;
    if (!pts || !pts.length) return { rx: 0.5, ry: 0.5, mx: 0.5, my: 0.5 };
    if (tClip <= pts[0][0]) {
      const p = pts[0];
      return { rx: p[1], ry: p[2], mx: p[3] != null ? p[3] : p[1], my: p[4] != null ? p[4] : p[2] };
    }
    const last = pts[pts.length - 1];
    if (tClip >= last[0]) {
      return { rx: last[1], ry: last[2], mx: last[3] != null ? last[3] : last[1], my: last[4] != null ? last[4] : last[2] };
    }
    for (let i = 1; i < pts.length; i++) {
      if (pts[i][0] >= tClip) {
        const a = pts[i - 1], b = pts[i];
        const f = (tClip - a[0]) / Math.max(0.001, b[0] - a[0]);
        const amx = a[3] != null ? a[3] : a[1];
        const amy = a[4] != null ? a[4] : a[2];
        const bmx = b[3] != null ? b[3] : b[1];
        const bmy = b[4] != null ? b[4] : b[2];
        return {
          rx: lerp(a[1], b[1], f),
          ry: lerp(a[2], b[2], f),
          mx: lerp(amx, bmx, f),
          my: lerp(amy, bmy, f),
        };
      }
    }
    return { rx: 0.5, ry: 0.5, mx: 0.5, my: 0.5 };
  }

  /* ======================== POSITION-DRIVEN STROKE INTEGRATION ======================== */
  // Deterministically integrates the tracked hand's actual physical movement along [t0, t1]
  // projected onto the clock hand ray (angleDeg), returning swept progress in [0, 1] at tCur
  // plus whether the filmed stroke runs inward (tip->center) or outward (center->tip).
  function computeHandStrokeProgress(track, t0, t1, tCur, which, angleDeg) {
    if (tCur <= t0) return { prog: 0, tipToCenter: which === "rag" };
    if (tCur >= t1) return { prog: 1, tipToCenter: which === "rag" };

    const pts = track && track.points;
    if (!pts || pts.length < 3) {
      const lin = clamp((tCur - t0) / Math.max(0.05, t1 - t0), 0, 1);
      return { prog: easeInOut(lin), tipToCenter: which === "rag" };
    }

    const rad = (angleDeg - 90) * DEG;
    const vx = Math.cos(rad);
    const vy = Math.sin(rad);
    const ix = which === "rag" ? 1 : 3;
    const iy = which === "rag" ? 2 : 4;

    // Sample uniformly across [t0, t1] so arc-length & radial projection are exact and deterministic
    const N = 24;
    let totalArc = 0;
    let curArc = 0;
    let prevX = null, prevY = null;
    let startProj = 0, endProj = 0;
    let minProj = 1e9, maxProj = -1e9;
    let curProj = 0;

    for (let k = 0; k <= N; k++) {
      const tk = t0 + ((t1 - t0) * k) / N;
      const h = sampleTrackHands(track, tk);
      const hx = ix === 1 ? h.rx : h.mx;
      const hy = iy === 2 ? h.ry : h.my;
      const proj = (hx - 0.5) * vx + (hy - 0.5) * vy;

      if (k === 0) startProj = proj;
      if (k === N) endProj = proj;
      if (proj < minProj) minProj = proj;
      if (proj > maxProj) maxProj = proj;

      if (prevX !== null) {
        const step = Math.hypot(hx - prevX, hy - prevY);
        // Weight motion along the hand axis + lateral sweep
        totalArc += step;
        if (tk <= tCur) {
          curArc = totalArc;
        } else if (tk - (t1 - t0) / N < tCur) {
          const frac = clamp((tCur - (tk - (t1 - t0) / N)) / Math.max(0.001, (t1 - t0) / N), 0, 1);
          curArc = totalArc - step * (1 - frac);
        }
      }
      prevX = hx;
      prevY = hy;
    }

    const hNow = sampleTrackHands(track, tCur);
    const curX = ix === 1 ? hNow.rx : hNow.mx;
    const curY = iy === 2 ? hNow.ry : hNow.my;
    curProj = (curX - 0.5) * vx + (curY - 0.5) * vy;

    // Arc-length progress driven purely by her actual physical hand speed (pauses when hand pauses!)
    const arcProg = totalArc > 0.02
      ? clamp(curArc / totalArc, 0, 1)
      : easeInOut((tCur - t0) / Math.max(0.05, t1 - t0));

    // Radial projection progress along the minute hand ray
    const projSpan = maxProj - minProj;
    let tipToCenter = which === "rag";
    if (which === "rag" && projSpan > 0.08) {
      // If rag starts further out than it ends, she wipes tip->center; otherwise center->tip
      tipToCenter = startProj >= endProj - 0.02;
    }

    // Blend 75% actual hand arc-length sweep + 25% radial reach progress, monotonic via swept max
    let radProg = arcProg;
    if (projSpan > 0.08) {
      radProg = tipToCenter
        ? clamp((maxProj - curProj) / projSpan, 0, 1)
        : clamp((curProj - minProj) / projSpan, 0, 1);
    }

    const prog = clamp(arcProg * 0.78 + radProg * 0.22, 0, 1);
    return { prog, tipToCenter };
  }

  /* ======================== DETERMINISTIC STATE GRAPH PLANNER ======================== */
  function sectorForMinute(m) {
    // 12 sectors, 5 minutes (30 deg) each -> max +/-15 deg from exact minute hand!
    const idx = Math.floor(((m + 2.5) % 60) / 5) % 12;
    return SECTOR_CLIPS[idx] || "sector-12";
  }

  // Compute hand-locked ink state + zoom/pan alignment for a given video timestamp tVid
  function computeDrawState(plan, tVid) {
    const track = getTrack(plan.clip);
    const [w0, w1] = track.wipe || [0.7, 2.2];
    const [d0, d1] = track.draw || [2.5, 4.3];
    const { mAngleCur, mAngleNext, hAngleCur, hAngleNext, totalMin } = plan;

    let minHand = null;
    let smudge = null;
    let contactTip = null;
    let hourAngle = hAngleCur;
    let alignTarget = null;
    let alignHand = null;
    let alignStrength = 0;

    // Per-sector steady target zoom: horizontal sectors (3/9) zoom slightly closer (1.58x)
    // so her shoulder-height reach meets the center-height 3:00/9:00 clock hands cleanly with zero edge clipping.
    const sectorDeg = track.deg != null ? track.deg : (mAngleNext % 360);
    const horizFactor = Math.abs(Math.sin(sectorDeg * DEG)); // 0 at 12/6, 1 at 3/9
    const targetZoom = track.kfPinned ? 1.18 : lerp(1.22, 1.58, horizFactor * horizFactor);

    // Smooth zoom envelope: ramps in 0.38s before wipe, holds steady through draw, eases back to 1.0 by anchor end
    const envIn = easeInOut((tVid - (w0 - 0.38)) / 0.38);
    const envOut = 1 - easeInOut((tVid - (d1 + 0.04)) / 0.38);
    const zoomEnv = clamp(Math.min(envIn, envOut), 0, 1);
    const zoom = lerp(1.0, targetZoom, zoomEnv);

    const hands = sampleTrackHands(track, tVid);

    if (tVid < w0) {
      minHand = { angle: mAngleCur, seed: totalMin * 1.37, uStart: 0, uEnd: 1 };
      // Gentle pre-align toward rag start point
      const pre = easeInOut((tVid - (w0 - 0.32)) / 0.32);
      if (pre > 0.01) {
        const st = computeHandStrokeProgress(track, w0, w1, w0 + 0.01, "rag", mAngleCur);
        alignTarget = handPoint(mAngleCur, st.tipToCenter ? 0.92 : 0.12, M_LEN, totalMin * 1.37);
        alignHand = { x: hands.rx, y: hands.ry };
        alignStrength = pre * 0.85;
      }
    } else if (tVid <= w1) {
      const st = computeHandStrokeProgress(track, w0, w1, tVid, "rag", mAngleCur);
      const wp = st.prog;
      const edgeU = st.tipToCenter ? Math.max(0, 1 - wp) : Math.min(1, wp);
      minHand = st.tipToCenter
        ? { angle: mAngleCur, seed: totalMin * 1.37, uStart: 0, uEnd: edgeU }
        : { angle: mAngleCur, seed: totalMin * 1.37, uStart: edgeU, uEnd: 1 };

      const edgePt = handPoint(mAngleCur, edgeU, M_LEN, totalMin * 1.37);
      smudge = {
        angle: mAngleCur,
        seed: totalMin * 1.37,
        len: M_LEN,
        edgeU,
        tipToCenter: st.tipToCenter,
        alpha: Math.sin(clamp(wp, 0.05, 0.95) * Math.PI) * 0.92,
      };
      alignTarget = edgePt;
      alignHand = { x: hands.rx, y: hands.ry };
      alignStrength = 1.0;
    } else if (tVid < d0) {
      const gap = Math.max(0.12, d0 - w1);
      const gFrac = clamp((tVid - w1) / gap, 0, 1);
      smudge = {
        angle: mAngleCur,
        seed: totalMin * 1.37,
        len: M_LEN,
        edgeU: 0,
        tipToCenter: true,
        alpha: (1 - gFrac) * 0.32,
      };
      // Smoothly transition pan from wipe end toward draw start
      const startPt = handPoint(mAngleNext, 0.08, M_LEN, (totalMin + 1) * 1.37);
      alignTarget = startPt;
      alignHand = { x: hands.mx, y: hands.my };
      alignStrength = easeInOut(gFrac) * 0.85;
    } else if (tVid <= d1) {
      const st = computeHandStrokeProgress(track, d0, d1, tVid, "marker", mAngleNext);
      const dp = st.prog;
      minHand = { angle: mAngleNext, seed: (totalMin + 1) * 1.37, uStart: 0, uEnd: dp };
      hourAngle = lerp(hAngleCur, hAngleNext, dp);
      const tipPt = handPoint(mAngleNext, dp, M_LEN, (totalMin + 1) * 1.37);
      contactTip = { x: tipPt.x, y: tipPt.y, alpha: Math.sin(clamp(dp, 0.04, 0.96) * Math.PI) };
      alignTarget = tipPt;
      alignHand = { x: hands.mx, y: hands.my };
      alignStrength = 1.0;
    } else {
      minHand = { angle: mAngleNext, seed: (totalMin + 1) * 1.37, uStart: 0, uEnd: 1 };
      hourAngle = hAngleNext;
      // Smoothly release pan back to (0, 0) as she returns to anchor
      const post = 1 - easeInOut((tVid - d1) / 0.38);
      if (post > 0.01) {
        alignTarget = handPoint(mAngleNext, 0.95, M_LEN, (totalMin + 1) * 1.37);
        alignHand = { x: hands.mx, y: hands.my };
        alignStrength = post * 0.85;
      }
    }

    // Compute safe pan (panX, panY) that brings her filmed hand directly onto alignTarget
    let panX = 0, panY = 0;
    if (alignTarget && alignHand && alignStrength > 0.005) {
      const drawnWH = BASE_WH * zoom;
      const baseHandX = 500 + (alignHand.x - 0.5) * drawnWH;
      const baseHandY = 500 + (alignHand.y - 0.5) * drawnWH;
      const rawPanX = (alignTarget.x - baseHandX) * alignStrength;
      const rawPanY = (alignTarget.y - baseHandY) * alignStrength;

      // Exact safe margin so video edges can NEVER enter the circular R_GLASS clip
      const safeMargin = Math.max(0, drawnWH * 0.5 - R_GLASS - 4);
      const dist = Math.hypot(rawPanX, rawPanY);
      if (dist > safeMargin && dist > 0.001) {
        const s = safeMargin / dist;
        panX = rawPanX * s;
        panY = rawPanY * s;
      } else {
        panX = rawPanX;
        panY = rawPanY;
      }
    }

    return {
      hourHand: { angle: hourAngle, seed: (plan.hour * 7 + 3) * 1.13, uStart: 0, uEnd: 1 },
      minHand,
      smudge,
      contactTip,
      panX,
      panY,
      zoom,
    };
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

      return {
        mode: "draw",
        clip,
        tClip,
        dur,
        rate: dur / span,
        hour: t.h,
        totalMin,
        mAngleCur,
        mAngleNext,
        hAngleCur,
        hAngleNext,
        dayHour,
      };
    }

    if (sec >= DRAW_END) {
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
        contactTip: null,
        panX: 0,
        panY: 0,
        zoom: 1.0,
        dayHour,
      };
    }

    const block = Math.floor(sec / 24);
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
      contactTip: null,
      panX: 0,
      panY: 0,
      zoom: 1.0,
      dayHour,
    };
  }

  /* ======================== VIRTUAL DRY-ERASE MARKER INK ======================== */
  function handPoint(angleDeg, u, len, seed) {
    const a = (angleDeg - 90) * DEG;
    const ux = Math.cos(a), uy = Math.sin(a);
    const px = -uy, py = ux;
    const r = u * len;
    const wob =
      Math.sin(u * 13.7 + seed * 1.7) * 1.55 +
      Math.sin(u * 29.3 + seed * 3.1) * 0.72 +
      Math.cos(u * 7.1 - seed) * 0.85;
    return { x: 500 + ux * r + px * wob, y: 500 + uy * r + py * wob };
  }

  function drawMarkerHand(ctx, spec, len, width) {
    if (!spec) return;
    const u0 = clamp(spec.uStart, 0, 1);
    const u1 = clamp(spec.uEnd, 0, 1);
    if (u1 - u0 < 0.012) return;

    const steps = Math.max(8, Math.round((u1 - u0) * 32));
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = u0 + ((u1 - u0) * i) / steps;
      pts.push(handPoint(spec.angle, u, len, spec.seed));
    }

    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft glass drop shadow
    ctx.strokeStyle = "rgba(18, 22, 30, 0.16)";
    ctx.lineWidth = width + 4.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x + 2, pts[0].y + 2.5);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x + 2, pts[i].y + 2.5);
    ctx.stroke();

    // Main dry-erase black ink
    ctx.strokeStyle = "rgba(22, 26, 33, 0.94)";
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();

    // Felt-tip streaky core
    ctx.strokeStyle = "rgba(62, 68, 78, 0.28)";
    ctx.lineWidth = Math.max(3, width * 0.44);
    ctx.beginPath();
    ctx.moveTo(pts[0].x - 1, pts[0].y - 1);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x - 1, pts[i].y - 1);
    ctx.stroke();

    ctx.restore();
  }

  function drawSmudge(ctx, smudge, scale) {
    if (!smudge || smudge.alpha <= 0.01) return;
    const p = handPoint(smudge.angle, smudge.edgeU, smudge.len, smudge.seed);
    ctx.save();
    ctx.filter = "blur(" + (7.5 * scale).toFixed(2) + "px)";

    // Wipe haze right at the rag's contact point on the erasing edge
    const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 46);
    g.addColorStop(0, "rgba(70, 78, 92, " + (smudge.alpha * 0.34).toFixed(3) + ")");
    g.addColorStop(0.55, "rgba(180, 195, 215, " + (smudge.alpha * 0.16).toFixed(3) + ")");
    g.addColorStop(1, "rgba(70, 78, 92, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 46, 0, Math.PI * 2);
    ctx.fill();

    // Faint wiped trail behind the rag
    const trailStart = smudge.tipToCenter ? smudge.edgeU : 0;
    const trailEnd = smudge.tipToCenter ? 1 : smudge.edgeU;
    if (trailEnd - trailStart > 0.04) {
      const pA = handPoint(smudge.angle, trailStart, smudge.len, smudge.seed);
      const pB = handPoint(smudge.angle, trailEnd, smudge.len, smudge.seed);
      ctx.strokeStyle = "rgba(55, 62, 74, " + (smudge.alpha * 0.16).toFixed(3) + ")";
      ctx.lineWidth = 28;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawContactTip(ctx, tip) {
    if (!tip || tip.alpha <= 0.02) return;
    ctx.save();
    const g = ctx.createRadialGradient(tip.x, tip.y, 2, tip.x, tip.y, 20);
    g.addColorStop(0, "rgba(18, 22, 30, " + (tip.alpha * 0.38).toFixed(3) + ")");
    g.addColorStop(1, "rgba(18, 22, 30, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ======================== AMBIENT TIME-OF-DAY TINT ======================== */
  function ambientTintForHour(dayHour) {
    const h = ((dayHour % 24) + 24) % 24;
    if (h >= 8 && h <= 16.5) return { fill: "rgba(255, 255, 255, 0)", night: 0 };
    if (h > 5.5 && h < 8) {
      const f = Math.sin(((h - 5.5) / 2.5) * Math.PI);
      return { fill: "rgba(255, 198, 138, " + (f * 0.14).toFixed(3) + ")", night: (1 - (h - 5.5) / 2.5) * 0.25 };
    }
    if (h > 16.5 && h < 19.5) {
      const f = Math.sin(((h - 16.5) / 3.0) * Math.PI);
      return { fill: "rgba(255, 162, 102, " + (f * 0.18).toFixed(3) + ")", night: ((h - 16.5) / 3.0) * 0.35 };
    }
    return { fill: "rgba(24, 34, 58, 0.22)", night: 0.45 };
  }

  /* ======================== CACHED FROSTED GRAIN & 3D BEZEL ======================== */
  function buildGrainCanvas(size) {
    const c = document.createElement("canvas");
    const dim = Math.min(256, Math.max(128, Math.round(size * 0.35)));
    c.width = dim;
    c.height = dim;
    const g = c.getContext("2d");
    const img = g.createImageData(dim, dim);
    const d = img.data;
    let s = 1337;
    for (let i = 0; i < d.length; i += 4) {
      s = (s * 16807) % 2147483647;
      const v = (s & 255);
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 16;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function buildBezelCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const scale = size / 1000;
    ctx.save();
    ctx.scale(scale, scale);

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL, 0, Math.PI * 2);
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2, true);
    ctx.fillStyle = "#5a606c";
    ctx.fill("evenodd");
    ctx.restore();

    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL, 0, Math.PI * 2);
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2, true);
    const bezelGrad = ctx.createLinearGradient(160, 120, 840, 880);
    bezelGrad.addColorStop(0, "#eef1f6");
    bezelGrad.addColorStop(0.2, "#b8bfcb");
    bezelGrad.addColorStop(0.45, "#59606e");
    bezelGrad.addColorStop(0.65, "#cfd4de");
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
    const applyPendingSeek = () => {
      if (slot.pendingSeek != null && v.readyState >= 1) {
        const target = clamp(slot.pendingSeek, 0, Math.max(0.01, (v.duration || DEFAULT_DUR) - 0.03));
        if (Math.abs(v.currentTime - target) <= 0.04) {
          if (v.readyState >= 2) slot.pendingSeek = null;
          return;
        }
        if (!v.seeking) {
          try { v.currentTime = target; } catch (e) {}
        }
      }
    };
    v.addEventListener("loadedmetadata", applyPendingSeek);
    v.addEventListener("loadeddata", () => { applyPendingSeek(); onSeeked(); });
    v.addEventListener("canplay", () => { applyPendingSeek(); onSeeked(); });
    v.addEventListener("seeked", () => {
      if (slot.pendingSeek != null && Math.abs(v.currentTime - slot.pendingSeek) <= 0.06) {
        slot.pendingSeek = null;
      }
      onSeeked();
    });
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
      this.onFrameReady = onFrameReady;
      tracksListeners.push(onFrameReady);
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

      const isPaused = Math.abs(dtSim) < 0.0005;
      const isScrubbed = Math.abs(dtSim) > 0.45 && Math.abs(dtSim) < 86000;
      const simSpeed = dtWall > 0.001 ? dtSim / dtWall : 1;
      const isLivePace = !isPaused && !isScrubbed && simSpeed > 0.3 && simSpeed < 2.5;
      this.isLivePace = isLivePace;

      let active = this.slots[this.activeIdx];
      if (active.clip !== plan.clip) {
        try { active.el.pause(); } catch (e) {}
        this.prevIdx = this.activeIdx;
        this.activeIdx = 1 - this.activeIdx;
        active = this.slots[this.activeIdx];
        active.clip = plan.clip;
        active.pendingSeek = plan.tClip;
        active.el.src = clipSrc(plan.clip);
        active.el.load();
        // Kick Chromium's muted media pipeline so cold/backgrounded slots decode immediately instead of deferring
        const kp = active.el.play();
        if (kp && kp.then) {
          kp.then(() => {
            if (!this.isLivePace) { try { active.el.pause(); } catch (e) {} }
          }).catch(() => {});
        }
        this.xfadeStart = nowWall;
        return; // wait for loadedmetadata/loadeddata of the NEW clip before seeking
      }

      const v = active.el;
      if (v.readyState >= 1) {
        const target = clamp(plan.tClip, 0, Math.max(0.01, (v.duration || plan.dur) - 0.03));
        if (active.pendingSeek != null) {
          active.pendingSeek = null;
          try { v.currentTime = target; } catch (e) {}
        } else if (!isLivePace) {
          if (!v.paused) { try { v.pause(); } catch (e) {} }
          if (!v.seeking && Math.abs(v.currentTime - target) > 0.03) {
            try { v.currentTime = target; } catch (e) {}
          }
        } else {
          const desiredRate = clamp(plan.rate * simSpeed, 0.25, 2.0);
          if (Math.abs(v.playbackRate - desiredRate) > 0.03) {
            try { v.playbackRate = desiredRate; } catch (e) {}
          }
          if (v.paused) {
            const p = v.play();
            if (p && p.catch) p.catch(() => {});
          }
          if (!v.seeking && Math.abs(v.currentTime - target) > 0.22) {
            try { v.currentTime = target; } catch (e) {}
          }
        }
      } else {
        active.pendingSeek = plan.tClip;
      }
    },

    drawVideoSource(ctx, src, panX, panY, zoom, alpha) {
      if (alpha <= 0.005) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const wh = BASE_WH * (zoom || 1);
      const x = 500 - wh * 0.5 + panX;
      const y = 500 - wh * 0.5 + panY;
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

      const activeReady = active.el.readyState >= 2;
      const prevReady = prev.el.readyState >= 2 && prev.clip != null;

      // Lock ink & pan to the ACTUAL displayed video timestamp whenever active sector clip is ready!
      let drawState;
      if (plan.mode === "draw") {
        let tVid = plan.tClip;
        if (activeReady && active.clip === plan.clip && !active.el.seeking) {
          const cur = active.el.currentTime;
          if (Math.abs(cur - plan.tClip) < 0.75) {
            tVid = cur;
          }
        }
        drawState = computeDrawState(plan, tVid);
      } else {
        drawState = plan;
      }

      ctx.clearRect(0, 0, size, size);

      // ---- LAYER 1: Circular Frosted Glass Clip + Real AI Video State Graph ----
      ctx.save();
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = "#eceef2";
      ctx.fillRect(0, 0, 1000, 1000);

      const xfadeT = this.isLivePace ? clamp((performance.now() - this.xfadeStart) / this.xfadeDur, 0, 1) : 1;

      ctx.save();
      ctx.filter = "blur(" + (2.0 * scale).toFixed(2) + "px)";

      if (activeReady) {
        if (xfadeT < 1 && prevReady) {
          this.drawVideoSource(ctx, prev.el, 0, 0, 1.0, 1);
          this.drawVideoSource(ctx, active.el, drawState.panX, drawState.panY, drawState.zoom, xfadeT);
        } else {
          this.drawVideoSource(ctx, active.el, drawState.panX, drawState.panY, drawState.zoom, 1);
        }
      } else if (prevReady) {
        this.drawVideoSource(ctx, prev.el, 0, 0, 1.0, 1);
      } else if (anchorReady) {
        this.drawVideoSource(ctx, anchorImg, 0, 0, 1.0, 1);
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

      // ---- LAYER 3: Frosted Glass Milkiness, Etched Grain & Soft Specular Sheen ----
      ctx.fillStyle = "rgba(246, 248, 252, 0.12)";
      ctx.fillRect(0, 0, 1000, 1000);

      if (this.grainBuf) {
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.drawImage(this.grainBuf, 0, 0, 1000, 1000);
        ctx.restore();
      }

      const sheen = ctx.createLinearGradient(140, 100, 860, 900);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0.18)");
      sheen.addColorStop(0.32, "rgba(255, 255, 255, 0.04)");
      sheen.addColorStop(0.68, "rgba(255, 255, 255, 0)");
      sheen.addColorStop(1, "rgba(18, 24, 38, 0.06)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, 1000, 1000);

      // ---- LAYER 4: Hand-Locked Virtual Ink (Smudge + Hand-Drawn Marker Hands ON the Glass) ----
      drawSmudge(ctx, drawState.smudge, scale);

      ctx.save();
      ctx.filter = "blur(" + (0.55 * scale).toFixed(2) + "px)";
      drawMarkerHand(ctx, drawState.hourHand, H_LEN, 25);
      drawMarkerHand(ctx, drawState.minHand, M_LEN, 17);
      ctx.restore();

      drawContactTip(ctx, drawState.contactTip);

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
      if (this.onFrameReady) {
        tracksListeners = tracksListeners.filter((fn) => fn !== this.onFrameReady);
        this.onFrameReady = null;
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
