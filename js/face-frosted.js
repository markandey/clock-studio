/* Clock Studio — 13. Real Time Glass (inspired by Maarten Baas's Schiphol Clock)
   A lively animated female figure in a tasteful bikini behind a frosted-glass circular dial,
   continuously wiping away the previous minute hand with a rag and drawing the new one with a thick marker. */
(function () {
  "use strict";

  const R_BEZEL = 482;
  const R_GLASS = 446;
  const DEG = Math.PI / 180;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOut = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  };
  const lerpPt = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

  /* Deterministic organic hand-drawn point along a clock hand (u in [0, 1]). */
  function handPoint(angleDeg, u, len, seed) {
    const rad = (angleDeg - 90) * DEG;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const px = -dy;
    const py = dx;
    const r = -20 + u * (len + 20);
    const env = Math.sin(clamp(u, 0, 1) * Math.PI);
    const wobble = (Math.sin(u * 6.2 + seed * 1.7) * 1.8 + Math.sin(u * 13.5 + seed * 3.1) * 0.75) * env;
    return {
      x: 500 + dx * r + px * wobble,
      y: 500 + dy * r + py * wobble,
      dx, dy, px, py,
    };
  }

  /* Analytical 2-bone Inverse Kinematics (shoulder -> elbow -> wrist).
     side: -1 for left arm (viewer's left), +1 for right arm (viewer's right). */
  function solveIK(sh, target, L1, L2, side) {
    const vx = target.x - sh.x;
    const vy = target.y - sh.y;
    const rawD = Math.hypot(vx, vy) || 0.001;
    const minD = Math.abs(L1 - L2) + 12;
    const maxD = L1 + L2 - 4;
    const d = clamp(rawD, minD, maxD);
    const baseAngle = Math.atan2(vy, vx);
    const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const a = Math.acos(cosA);

    const e1 = { x: sh.x + Math.cos(baseAngle + a) * L1, y: sh.y + Math.sin(baseAngle + a) * L1 };
    const e2 = { x: sh.x + Math.cos(baseAngle - a) * L1, y: sh.y + Math.sin(baseAngle - a) * L1 };

    // Prefer anatomically natural outward & slightly downward elbow
    const score = (e) => (e.y - sh.y) * 2.2 + (e.x - sh.x) * side * 0.65;
    const elbow = score(e1) >= score(e2) ? e1 : e2;

    const wrist = rawD > maxD
      ? { x: sh.x + (vx / rawD) * maxD, y: sh.y + (vy / rawD) * maxD }
      : { x: target.x, y: target.y };

    return { shoulder: sh, elbow, wrist };
  }

  /* Compute complete deterministic pose & hand-ink state from current time t. */
  function computeSceneState(t) {
    const h = t.h % 12;
    const m = t.m;
    const sec = t.s + t.ms / 1000;
    const contPhase = t.h * 3600 + t.m * 60 + sec;

    const hStepCur = Math.floor(m / 10);
    const hAngleCur = (h + hStepCur / 6) * 30;
    const mNext = (m + 1) % 60;
    const hNext = m === 59 ? (h + 1) % 12 : h;
    const hStepNext = Math.floor(mNext / 10);
    const hAngleNext = (hNext + hStepNext / 6) * 30;
    const updateHour = (m % 10 === 9);

    const mAngleCur = m * 6;
    const mAngleNext = mNext * 6;

    const H_LEN = 255;
    const M_LEN = 368;
    const hSeedCur = h * 11 + hStepCur * 3.7;
    const hSeedNext = hNext * 11 + hStepNext * 3.7;
    const mSeedCur = m * 2.3 + h * 7.1;
    const mSeedNext = mNext * 2.3 + hNext * 7.1;

    let hourHand = { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: 1, smear: 0 };
    let minHand = { angle: mAngleCur, seed: mSeedCur, uStart: 0, uEnd: 1, smear: 0 };
    let smudge = null;
    let smudge2 = null;

    const breath = Math.sin(contPhase * 1.45);
    const sway = Math.sin(contPhase * 0.32) * 18 + Math.sin(contPhase * 0.13) * 10;
    const idleShift = Math.sin(contPhase * 0.55) * 8;

    let leanX = sway - 10;
    let leanY = Math.sin(contPhase * 0.64) * 3;
    let twist = sway * 0.004;
    let leftPress = 0;
    let rightPress = 0;
    let lookTarget = { x: 500 + sway * 1.5, y: 420 + Math.sin(contPhase * 0.25) * 40 };

    // Relaxed, natural resting hand positions near waist/hips
    const idleLeftAt = (lx, ly) => ({
      x: 500 + lx - 126 + Math.sin(contPhase * 0.42) * 12,
      y: 642 + ly + Math.cos(contPhase * 0.51) * 10,
    });
    const idleRightAt = (lx, ly) => ({
      x: 500 + lx + 128 + Math.cos(contPhase * 0.38) * 12,
      y: 636 + ly + Math.sin(contPhase * 0.47) * 10,
    });

    let leftTarget = idleLeftAt(leanX, leanY);
    let rightTarget = idleRightAt(leanX, leanY);

    const idealLeanFor = (tx, ty, side) => {
      const lx = clamp((tx - 500) * 0.56 - side * 58, -160, 160);
      const ly = ty > 560
        ? clamp((ty - 560) * 0.46, 0, 148)
        : clamp((ty - 360) * 0.22, -46, 0);
      const tw = clamp(((tx - (500 + lx)) / 260) * 0.22, -0.22, 0.22);
      return { lx, ly, tw };
    };

    const curMinTip = handPoint(mAngleCur, 1, M_LEN, mSeedCur);

    if (sec < 3.5) {
      const p = smoothstep(0.0, 3.5, sec);
      const startLean = idealLeanFor(curMinTip.x, curMinTip.y, 1);
      leanX = lerp(startLean.lx, sway - 10, p);
      leanY = lerp(startLean.ly, 0, p);
      twist = lerp(startLean.tw, 0, p);

      const endRight = idleRightAt(leanX, leanY);
      const pullOff = { x: curMinTip.x + 18 * p, y: curMinTip.y + 34 * p };
      rightTarget = lerpPt(pullOff, endRight, easeInOut(p));
      rightPress = (1 - smoothstep(0.0, 1.4, sec)) * 0.55;

      leftTarget = idleLeftAt(leanX, leanY);
      leftPress = 0;
      lookTarget = lerpPt(curMinTip, { x: 500, y: 450 }, p);

      const prevAngle = ((m + 59) % 60) * 6;
      const prevSeed = ((m + 59) % 60) * 2.3 + h * 7.1;
      const fade = 1 - smoothstep(0.0, 2.4, sec);
      if (fade > 0.01) {
        smudge = { angle: prevAngle, len: M_LEN, seed: prevSeed, alpha: fade * 0.45, prog: 1 };
      }
    } else if (sec < 44.0) {
      const glance = smoothstep(0.4, 0.95, Math.sin(contPhase * 0.21));
      const focusPt = handPoint(mAngleCur, 0.65, M_LEN, mSeedCur);
      lookTarget = lerpPt({ x: 500 + idleShift * 3, y: 430 }, focusPt, glance * 0.7);
      const adjust = smoothstep(19, 21.5, sec) * (1 - smoothstep(24.5, 27, sec));
      leftTarget = {
        x: idleLeftAt(leanX, leanY).x + adjust * 22,
        y: idleLeftAt(leanX, leanY).y - adjust * 44,
      };
      leftPress = adjust * 0.12;
      rightTarget = idleRightAt(leanX, leanY);
      rightPress = 0;
    } else if (sec < 47.0) {
      const p = smoothstep(44.0, 47.0, sec);
      const firstAngle = updateHour ? hAngleCur : mAngleCur;
      const firstLen = updateHour ? H_LEN : M_LEN;
      const firstSeed = updateHour ? hSeedCur : mSeedCur;
      const tip = handPoint(firstAngle, 1.0, firstLen, firstSeed);
      const tgtLean = idealLeanFor(tip.x, tip.y, -1);

      leanX = lerp(sway - 10, tgtLean.lx, p);
      leanY = lerp(0, tgtLean.ly, p);
      twist = lerp(0, tgtLean.tw, p);

      leftTarget = lerpPt(idleLeftAt(sway - 10, 0), tip, easeInOut(p));
      leftPress = smoothstep(45.7, 47.0, sec);

      rightTarget = idleRightAt(leanX, leanY);
      rightPress = 0;
      lookTarget = lerpPt({ x: 500, y: 440 }, tip, p);
    } else if (sec < 53.5) {
      if (!updateHour) {
        const p = clamp((sec - 47.0) / 6.5, 0, 1);
        const eraseFrac = smoothstep(0, 1, p);
        const u = 1 - eraseFrac;
        const basePt = handPoint(mAngleCur, u, M_LEN, mSeedCur);
        const scrubAmp = 24 * Math.sin(clamp(p * 1.08, 0, 1) * Math.PI * 0.92 + 0.15);
        const scrubPerp = Math.sin(p * Math.PI * 11) * scrubAmp;
        const scrubAlong = Math.cos(p * Math.PI * 11) * 10;
        const ragPt = {
          x: basePt.x + basePt.px * scrubPerp + basePt.dx * scrubAlong,
          y: basePt.y + basePt.py * scrubPerp + basePt.dy * scrubAlong,
        };

        const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
        leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;

        leftTarget = ragPt;
        leftPress = 1.0;
        rightTarget = idleRightAt(leanX, leanY);
        rightPress = 0.04;
        lookTarget = ragPt;

        minHand = { angle: mAngleCur, seed: mSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
        smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.95, prog: eraseFrac };
      } else {
        if (sec < 50.0) {
          const p = clamp((sec - 47.0) / 3.0, 0, 1);
          const eraseFrac = smoothstep(0, 1, p);
          const u = 1 - eraseFrac;
          const basePt = handPoint(hAngleCur, u, H_LEN, hSeedCur);
          const scrubPerp = Math.sin(p * Math.PI * 7) * 22;
          const ragPt = { x: basePt.x + basePt.px * scrubPerp, y: basePt.y + basePt.py * scrubPerp };
          const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY); rightPress = 0.04;
          lookTarget = ragPt;
          hourHand = { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
          smudge = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: 0.9, prog: eraseFrac };
        } else {
          const p = clamp((sec - 50.0) / 3.5, 0, 1);
          const eraseFrac = smoothstep(0, 1, p);
          const u = 1 - eraseFrac;
          const basePt = handPoint(mAngleCur, u, M_LEN, mSeedCur);
          const scrubPerp = Math.sin(p * Math.PI * 8) * 23;
          const ragPt = { x: basePt.x + basePt.px * scrubPerp, y: basePt.y + basePt.py * scrubPerp };
          const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY); rightPress = 0.04;
          lookTarget = ragPt;
          hourHand = null;
          minHand = { angle: mAngleCur, seed: mSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
          smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.95, prog: eraseFrac };
          smudge2 = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: 0.7 * (1 - p * 0.4), prog: 1 };
        }
      }
    } else if (sec < 59.6) {
      const smudgeFade = 1 - smoothstep(54.0, 61.5, sec);
      smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: smudgeFade * 0.85, prog: 1 };
      if (updateHour) {
        smudge2 = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: smudgeFade * 0.55, prog: 1 };
      }

      const ragDropP = smoothstep(53.5, 55.2, sec);
      leftPress = 1 - smoothstep(53.5, 54.4, sec);

      if (!updateHour) {
        const startPt = handPoint(mAngleNext, 0, M_LEN, mSeedNext);
        if (sec < 54.3) {
          const ap = smoothstep(53.5, 54.3, sec);
          const hubLean = idealLeanFor(startPt.x, startPt.y, 1);
          const prevLean = idealLeanFor(500, 500, -1);
          leanX = lerp(prevLean.lx, hubLean.lx, ap);
          leanY = lerp(prevLean.ly, hubLean.ly, ap);
          twist = lerp(prevLean.tw, hubLean.tw, ap);
          rightTarget = lerpPt(idleRightAt(prevLean.lx, prevLean.ly), startPt, easeInOut(ap));
          rightPress = smoothstep(53.85, 54.3, sec);
          minHand = null;
          lookTarget = startPt;
        } else {
          const dp = clamp((sec - 54.3) / 5.3, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          rightTarget = nibPt;
          rightPress = 1.0;
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
          lookTarget = nibPt;
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY), ragDropP);
      } else {
        if (sec < 54.1) {
          const ap = smoothstep(53.5, 54.1, sec);
          const hubPt = handPoint(hAngleNext, 0, H_LEN, hSeedNext);
          const hubLean = idealLeanFor(hubPt.x, hubPt.y, 1);
          leanX = hubLean.lx; leanY = hubLean.ly; twist = hubLean.tw;
          rightTarget = lerpPt(idleRightAt(leanX, leanY), hubPt, ap);
          rightPress = smoothstep(53.7, 54.1, sec);
          hourHand = null; minHand = null;
          lookTarget = hubPt;
        } else if (sec < 56.0) {
          const dp = clamp((sec - 54.1) / 1.9, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(hAngleNext, drawFrac, H_LEN, hSeedNext);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          rightTarget = nibPt; rightPress = 1.0;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
          minHand = null;
          lookTarget = nibPt;
        } else if (sec < 56.6) {
          const rp = smoothstep(56.0, 56.6, sec);
          const hTip = handPoint(hAngleNext, 1, H_LEN, hSeedNext);
          const mStart = handPoint(mAngleNext, 0, M_LEN, mSeedNext);
          const mid = lerpPt(hTip, mStart, rp);
          const tgtLean = idealLeanFor(mid.x, mid.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          rightTarget = mid; rightPress = 0.45;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = null;
          lookTarget = mid;
        } else {
          const dp = clamp((sec - 56.6) / 3.0, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
          rightTarget = nibPt; rightPress = 1.0;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
          lookTarget = nibPt;
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY), ragDropP);
      }
    } else {
      const p = smoothstep(59.6, 60.0, sec);
      const nextTip = handPoint(mAngleNext, 1, M_LEN, mSeedNext);
      const tgtLean = idealLeanFor(nextTip.x, nextTip.y, 1);
      leanX = tgtLean.lx; leanY = tgtLean.ly; twist = tgtLean.tw;
      rightTarget = nextTip;
      rightPress = lerp(1.0, 0.55, p);
      leftTarget = idleLeftAt(leanX, leanY);
      leftPress = 0;
      lookTarget = nextTip;
      hourHand = updateHour
        ? { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 }
        : { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: 1, smear: 0 };
      minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: 1, smear: 0 };
      smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.45, prog: 1 };
    }

    return {
      leanX, leanY, twist, breath, contPhase,
      leftTarget, rightTarget, leftPress, rightPress, lookTarget,
      hourHand, minHand, smudge, smudge2, H_LEN, M_LEN,
    };
  }

  /* ======================== DRAWING HELPERS (1000x1000 logical space) ======================== */

  function skinGrad(ctx, x1, y1, x2, y2) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, "#f0c7ab");
    g.addColorStop(0.52, "#dda787");
    g.addColorStop(1, "#bc8162");
    return g;
  }

  /* Smooth, gap-free tapered anatomical limb segment between p1 and p2. */
  function drawLimb(ctx, p1, p2, r1, r2) {
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const len = Math.hypot(vx, vy) || 1;
    const nx = -vy / len;
    const ny = vx / len;

    const gx = (p1.x + p2.x) * 0.5;
    const gy = (p1.y + p2.y) * 0.5;
    const rm = Math.max(r1, r2) * 1.4;
    ctx.fillStyle = skinGrad(ctx, gx - rm, gy - rm, gx + rm, gy + rm);

    // Tapered muscle contour polygon
    ctx.beginPath();
    ctx.moveTo(p1.x + nx * r1, p1.y + ny * r1);
    ctx.quadraticCurveTo(
      gx + nx * (r1 * 0.58 + r2 * 0.46),
      gy + ny * (r1 * 0.58 + r2 * 0.46),
      p2.x + nx * r2,
      p2.y + ny * r2
    );
    ctx.lineTo(p2.x - nx * r2, p2.y - ny * r2);
    ctx.quadraticCurveTo(
      gx - nx * (r1 * 0.58 + r2 * 0.46),
      gy - ny * (r1 * 0.58 + r2 * 0.46),
      p1.x - nx * r1,
      p1.y - ny * r1
    );
    ctx.closePath();
    ctx.fill();

    // Seamless rounded joint caps at both ends (zero arc-winding artifacts!)
    ctx.beginPath();
    ctx.arc(p1.x, p1.y, r1, 0, Math.PI * 2);
    ctx.arc(p2.x, p2.y, r2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* Draw standing female figure torso, legs, bikini, head, hair & soft base arms into bodyBuf. */
  function drawBody(ctx, st, leftIK, rightIK) {
    const bx = 500 + st.leanX;
    const by = st.leanY;
    const br = st.breath;
    const tw = st.twist;

    const shL = leftIK.shoulder;
    const shR = rightIK.shoulder;
    const headX = bx + tw * 26 + (st.lookTarget.x - bx) * 0.035;
    const headY = 286 + by - br * 1.4;
    const headTilt = clamp((st.lookTarget.x - headX) * 0.00055, -0.18, 0.18);
    const hairSway = -st.leanX * 0.06 + Math.sin(st.contPhase * 0.9) * 4;

    // 1. Back hair flowing behind shoulders
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(headTilt * 0.7);
    const hairGrad = ctx.createLinearGradient(-70, -70, 75, 165);
    hairGrad.addColorStop(0, "#463028");
    hairGrad.addColorStop(0.45, "#2b1d19");
    hairGrad.addColorStop(1, "#1c1210");
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(-46, -42);
    ctx.bezierCurveTo(-76, 8, -86 + hairSway * 0.5, 92, -74 + hairSway, 162);
    ctx.quadraticCurveTo(-36 + hairSway, 184, 0 + hairSway * 0.7, 174);
    ctx.quadraticCurveTo(44 + hairSway, 182, 76 + hairSway, 158);
    ctx.bezierCurveTo(88 + hairSway * 0.5, 88, 76, 6, 46, -42);
    ctx.bezierCurveTo(30, -76, -30, -76, -46, -42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 2. Upper arms + base forearms (drawn in bodyBuf so elbows ALWAYS connect seamlessly even when reaching forward!)
    drawLimb(ctx, leftIK.shoulder, leftIK.elbow, 25, 19.5);
    drawLimb(ctx, leftIK.elbow, leftIK.wrist, 19.5, 14);
    drawLimb(ctx, rightIK.shoulder, rightIK.elbow, 25, 19.5);
    drawLimb(ctx, rightIK.elbow, rightIK.wrist, 19.5, 14);

    // 3. Legs / upper thighs
    const hipShift = -st.leanX * 0.04;
    const thighY0 = 720 + by;
    const thighY1 = 980 + by;

    ctx.beginPath();
    ctx.moveTo(bx - 94 + hipShift, thighY0);
    ctx.bezierCurveTo(bx - 102 + hipShift, thighY0 + 90, bx - 94 + hipShift, thighY1 - 60, bx - 84 + hipShift, thighY1);
    ctx.lineTo(bx - 10 + hipShift, thighY1);
    ctx.bezierCurveTo(bx - 8 + hipShift, thighY0 + 130, bx - 6 + hipShift, thighY0 + 55, bx - 2 + hipShift, thighY0 + 42);
    ctx.closePath();
    ctx.fillStyle = skinGrad(ctx, bx - 105, thighY0, bx - 5, thighY0 + 120);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bx + 2 + hipShift, thighY0 + 42);
    ctx.bezierCurveTo(bx + 6 + hipShift, thighY0 + 55, bx + 8 + hipShift, thighY0 + 130, bx + 10 + hipShift, thighY1);
    ctx.lineTo(bx + 84 + hipShift, thighY1);
    ctx.bezierCurveTo(bx + 94 + hipShift, thighY1 - 60, bx + 102 + hipShift, thighY0 + 90, bx + 94 + hipShift, thighY0);
    ctx.closePath();
    ctx.fillStyle = skinGrad(ctx, bx + 5, thighY0, bx + 105, thighY0 + 120);
    ctx.fill();

    // 4. Torso (shoulders -> bust -> slim waist -> graceful hips)
    const waistW = 58;
    const hipW = 95;
    const chestW = 86 + br * 1.4;
    const torsoGrad = skinGrad(ctx, bx - 105, 385 + by, bx + 105, 740 + by);

    ctx.beginPath();
    ctx.moveTo(shL.x, shL.y - 12);
    ctx.bezierCurveTo(shL.x - 12, 445 + by, bx - chestW - 4, 495 + by, bx - waistW, 588 + by);
    ctx.bezierCurveTo(bx - waistW - 14, 636 + by, bx - hipW - 6, 680 + by, bx - hipW + hipShift, 732 + by);
    ctx.quadraticCurveTo(bx + hipShift, 782 + by, bx + hipW + hipShift, 732 + by);
    ctx.bezierCurveTo(bx + hipW + 6, 680 + by, bx + waistW + 14, 636 + by, bx + waistW, 588 + by);
    ctx.bezierCurveTo(bx + chestW + 4, 495 + by, shR.x + 12, 445 + by, shR.x, shR.y - 12);
    ctx.quadraticCurveTo(bx + 38, 376 + by, bx + 20, 368 + by);
    ctx.lineTo(bx - 20, 368 + by);
    ctx.quadraticCurveTo(bx - 38, 376 + by, shL.x, shL.y - 12);
    ctx.closePath();
    ctx.fillStyle = torsoGrad;
    ctx.fill();

    // Subtle anatomical torso shading
    ctx.save();
    ctx.strokeStyle = "rgba(145, 90, 65, 0.24)";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx - 12, 396 + by);
    ctx.quadraticCurveTo(bx - 42, 392 + by, shL.x + 14, shL.y + 4);
    ctx.moveTo(bx + 12, 396 + by);
    ctx.quadraticCurveTo(bx + 42, 392 + by, shR.x - 14, shR.y + 4);
    ctx.stroke();

    ctx.fillStyle = "rgba(140, 86, 62, 0.26)";
    ctx.beginPath();
    ctx.ellipse(bx + tw * 10, 628 + by, 4, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 5. Tasteful Classic Two-Piece Bikini (vibrant coral-red)
    const bikGrad = ctx.createLinearGradient(bx - 95, 445 + by, bx + 95, 765 + by);
    bikGrad.addColorStop(0, "#ef5d54");
    bikGrad.addColorStop(0.5, "#d83e36");
    bikGrad.addColorStop(1, "#a62721");

    ctx.save();
    ctx.strokeStyle = "#c9352e";
    ctx.lineWidth = 8.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx - 38 + tw * 14, 452 + by);
    ctx.quadraticCurveTo(bx - 32 + tw * 10, 405 + by, bx - 16 + tw * 6, 368 + by);
    ctx.moveTo(bx + 38 + tw * 14, 452 + by);
    ctx.quadraticCurveTo(bx + 32 + tw * 10, 405 + by, bx + 16 + tw * 6, 368 + by);
    ctx.stroke();

    ctx.fillStyle = "#b82e28";
    ctx.beginPath();
    ctx.moveTo(bx - 76, 514 + by);
    ctx.quadraticCurveTo(bx, 526 + by, bx + 76, 514 + by);
    ctx.lineTo(bx + 73, 528 + by);
    ctx.quadraticCurveTo(bx, 540 + by, bx - 73, 528 + by);
    ctx.closePath();
    ctx.fill();

    const bustShift = tw * 16;
    ctx.fillStyle = bikGrad;
    ctx.beginPath();
    ctx.moveTo(bx - 38 + bustShift, 442 + by - br * 1.2);
    ctx.bezierCurveTo(bx - 76 + bustShift * 0.5, 466 + by, bx - 84, 502 + by, bx - 76, 522 + by);
    ctx.quadraticCurveTo(bx - 38 + bustShift * 0.5, 536 + by, bx - 3 + bustShift, 520 + by);
    ctx.bezierCurveTo(bx - 8 + bustShift, 488 + by, bx - 18 + bustShift, 460 + by, bx - 38 + bustShift, 442 + by - br * 1.2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bx + 38 + bustShift, 442 + by - br * 1.2);
    ctx.bezierCurveTo(bx + 18 + bustShift, 460 + by, bx + 8 + bustShift, 488 + by, bx + 3 + bustShift, 520 + by);
    ctx.quadraticCurveTo(bx + 38 + bustShift * 0.5, 536 + by, bx + 76, 522 + by);
    ctx.bezierCurveTo(bx + 84, 502 + by, bx + 76 + bustShift * 0.5, 466 + by, bx + 38 + bustShift, 442 + by - br * 1.2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(bx - 92 + hipShift, 672 + by);
    ctx.quadraticCurveTo(bx + hipShift, 686 + by, bx + 92 + hipShift, 672 + by);
    ctx.lineTo(bx + 96 + hipShift, 706 + by);
    ctx.bezierCurveTo(bx + 56 + hipShift, 728 + by, bx + 28 + hipShift, 756 + by, bx + 16 + hipShift, 774 + by);
    ctx.quadraticCurveTo(bx + hipShift, 780 + by, bx - 16 + hipShift, 774 + by);
    ctx.bezierCurveTo(bx - 28 + hipShift, 756 + by, bx - 56 + hipShift, 728 + by, bx - 96 + hipShift, 706 + by);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 195, 185, 0.28)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx - 88 + hipShift, 676 + by);
    ctx.quadraticCurveTo(bx + hipShift, 689 + by, bx + 88 + hipShift, 676 + by);
    ctx.stroke();
    ctx.restore();

    // 6. Neck
    ctx.beginPath();
    ctx.moveTo(headX - 18, headY + 46);
    ctx.quadraticCurveTo(headX - 20, 366 + by, bx - 24, 382 + by);
    ctx.lineTo(bx + 24, 382 + by);
    ctx.quadraticCurveTo(headX + 20, 366 + by, headX + 18, headY + 46);
    ctx.closePath();
    ctx.fillStyle = skinGrad(ctx, headX - 22, headY + 44, headX + 24, 384 + by);
    ctx.fill();

    ctx.fillStyle = "rgba(130, 76, 52, 0.24)";
    ctx.beginPath();
    ctx.ellipse(headX + 2, headY + 54, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // 7. Head & subtle facial features
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(headTilt);

    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.bezierCurveTo(38, -58, 46, -24, 43, 8);
    ctx.bezierCurveTo(40, 38, 18, 58, 0, 60);
    ctx.bezierCurveTo(-18, 58, -40, 38, -43, 8);
    ctx.bezierCurveTo(-46, -24, -38, -58, 0, -58);
    ctx.closePath();
    ctx.fillStyle = skinGrad(ctx, -44, -52, 46, 58);
    ctx.fill();

    const gx = clamp((st.lookTarget.x - headX) * 0.028, -9, 9);
    const gy = clamp((st.lookTarget.y - headY) * 0.018, -5, 7);

    ctx.fillStyle = "rgba(52, 34, 28, 0.58)";
    ctx.beginPath();
    ctx.ellipse(-15 + gx, -4 + gy, 6.2, 3.6, 0, 0, Math.PI * 2);
    ctx.ellipse(15 + gx, -4 + gy, 6.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(58, 36, 28, 0.52)";
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-24 + gx, -14 + gy);
    ctx.quadraticCurveTo(-15 + gx, -18 + gy, -6 + gx, -14 + gy);
    ctx.moveTo(6 + gx, -14 + gy);
    ctx.quadraticCurveTo(15 + gx, -18 + gy, 24 + gx, -14 + gy);
    ctx.stroke();

    ctx.fillStyle = "rgba(155, 100, 74, 0.25)";
    ctx.beginPath();
    ctx.ellipse(gx * 1.15, 12 + gy, 3.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(196, 94, 88, 0.65)";
    ctx.beginPath();
    ctx.ellipse(gx * 0.9, 29 + gy * 0.6, 11.5, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 8. Front hair framing the face
    ctx.fillStyle = hairGrad;
    ctx.beginPath();
    ctx.moveTo(-48, -14);
    ctx.bezierCurveTo(-50, -56, -24, -68, 4, -66);
    ctx.bezierCurveTo(32, -66, 52, -48, 49, -10);
    ctx.bezierCurveTo(44, -26, 28, -42, 8, -44);
    ctx.bezierCurveTo(-16, -42, -38, -28, -48, -14);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 232, 210, 0.16)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-30, -44);
    ctx.quadraticCurveTo(-10, -56, 14, -50);
    ctx.stroke();

    ctx.restore();
  }

  /* Draw Left Near-Glass Forearm + Hand + Crumpled Microfiber Rag (rag pressed in front of palm against glass). */
  function drawLeftArmAndRag(ctx, ik, press) {
    // Draw reaching half of forearm smoothly (blends seamlessly into the blurred base forearm in bodyBuf!)
    const mid = lerpPt(ik.elbow, ik.wrist, 0.35);
    drawLimb(ctx, mid, ik.wrist, 17.5, 14);

    const w = ik.wrist;
    const ang = Math.atan2(w.y - ik.elbow.y, w.x - ik.elbow.x);

    ctx.save();
    ctx.translate(w.x, w.y);

    // Subtle glass contact shadow when pressing rag onto glass
    if (press > 0.25) {
      const a = (press - 0.25) * 0.16;
      const cg = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
      cg.addColorStop(0, "rgba(20, 30, 45, " + a.toFixed(3) + ")");
      cg.addColorStop(1, "rgba(20, 30, 45, 0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hand behind the cloth (slightly visible around edges)
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = skinGrad(ctx, -20, -18, 22, 18);
    ctx.beginPath();
    ctx.ellipse(-6, 0, 19, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crumpled pale sky-blue & white microfiber rag pressed directly against the glass!
    ctx.save();
    ctx.rotate(ang * 0.35 + 0.25);
    const scale = 0.90 + press * 0.16;
    ctx.scale(scale, scale);

    const ragGrad = ctx.createRadialGradient(-8, -10, 4, 4, 4, 44);
    ragGrad.addColorStop(0, "#f5fafe");
    ragGrad.addColorStop(0.55, "#b9d7ee");
    ragGrad.addColorStop(1, "#7ca6ca");
    ctx.fillStyle = ragGrad;

    ctx.beginPath();
    ctx.moveTo(-34, -14);
    ctx.bezierCurveTo(-28, -36, 4, -38, 26, -24);
    ctx.bezierCurveTo(42, -12, 40, 18, 22, 30);
    ctx.bezierCurveTo(4, 38, -22, 34, -34, 18);
    ctx.bezierCurveTo(-42, 6, -40, -6, -34, -14);
    ctx.closePath();
    ctx.fill();

    // Soft natural cloth folds & faint dry-erase ink smudge on cloth
    ctx.strokeStyle = "rgba(62, 98, 134, 0.34)";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-22, -8); ctx.quadraticCurveTo(0, 6, 22, -10);
    ctx.moveTo(-18, 13); ctx.quadraticCurveTo(2, 2, 24, 14);
    ctx.stroke();

    ctx.fillStyle = "rgba(30, 34, 42, 0.16)";
    ctx.beginPath();
    ctx.ellipse(2, 2, 15, 11, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Fingertips gently gripping top edge of cloth
    ctx.fillStyle = skinGrad(ctx, -20, -34, 14, -14);
    ctx.beginPath();
    ctx.ellipse(-10, -24, 9, 5.5, 0.25, 0, Math.PI * 2);
    ctx.ellipse(6, -25, 8.5, 5, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  /* Draw Right Near-Glass Forearm + Hand + Thick Black Chisel-Tip Marker.
     The marker chisel nib sits precisely at nibPt! */
  function drawRightArmAndMarker(ctx, ik, nibPt, press) {
    const mid = lerpPt(ik.elbow, ik.wrist, 0.35);
    drawLimb(ctx, mid, ik.wrist, 17.5, 13.5);

    const mAng = Math.atan2(nibPt.y - ik.wrist.y, nibPt.x - ik.wrist.x);

    ctx.save();
    ctx.translate(nibPt.x, nibPt.y);

    if (press > 0.35) {
      const a = (press - 0.35) * 0.22;
      ctx.fillStyle = "rgba(15, 18, 24, " + a.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(mAng);

    // Back palm / curled lower fingers behind marker barrel
    ctx.fillStyle = skinGrad(ctx, -68, -20, -24, 24);
    ctx.beginPath();
    ctx.ellipse(-42, 5, 22, 16, 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Thick chisel-tip whiteboard marker (nib tip is at x = 0, y = 0)
    ctx.fillStyle = "#111318";
    ctx.beginPath();
    ctx.moveTo(0, -4.5);
    ctx.lineTo(0, 4.5);
    ctx.lineTo(-14, 7.5);
    ctx.lineTo(-14, -7.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#22262e";
    ctx.beginPath();
    ctx.moveTo(-14, -7.5);
    ctx.lineTo(-14, 7.5);
    ctx.lineTo(-32, 10.5);
    ctx.lineTo(-32, -10.5);
    ctx.closePath();
    ctx.fill();

    const barrelGrad = ctx.createLinearGradient(0, -11, 0, 11);
    barrelGrad.addColorStop(0, "#f5f7fa");
    barrelGrad.addColorStop(0.5, "#dce1e8");
    barrelGrad.addColorStop(1, "#9aa3b2");
    ctx.fillStyle = barrelGrad;
    ctx.beginPath();
    ctx.roundRect(-114, -10.5, 82, 21, 4);
    ctx.fill();

    ctx.fillStyle = "#1c2028";
    ctx.fillRect(-114, -10.5, 16, 21);
    ctx.fillStyle = "#d83e36";
    ctx.fillRect(-72, -10.5, 8, 21);

    // Front thumb & index finger wrapping naturally around the marker collar/barrel
    ctx.fillStyle = skinGrad(ctx, -62, -22, -22, 14);
    ctx.beginPath();
    ctx.ellipse(-36, -10, 17, 6.5, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-44, 9, 15, 7, -0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /* Draw an organic hand-drawn black dry-erase marker hand stroke. */
  function drawMarkerHand(ctx, hand, len, baseWidth) {
    if (!hand || hand.uEnd <= hand.uStart + 0.004) return;
    const steps = 42;
    const u0 = hand.uStart;
    const u1 = hand.uEnd;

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
    ctx.translate(2.6, 3.2);
    traceStroke();
    ctx.fillStyle = "rgba(10, 14, 22, 0.16)";
    ctx.fill();
    ctx.restore();

    ctx.save();
    traceStroke();
    if (hand.smear > 0 && u1 < 0.99) {
      const p0 = pts[0];
      const pEnd = pts[pts.length - 1];
      const g = ctx.createLinearGradient(p0.x, p0.y, pEnd.x, pEnd.y);
      g.addColorStop(0, "rgba(22, 25, 31, 0.94)");
      g.addColorStop(0.82, "rgba(22, 25, 31, 0.92)");
      g.addColorStop(1, "rgba(22, 25, 31, 0.35)");
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = "rgba(21, 24, 30, 0.94)";
    }
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
    ctx.lineWidth = baseWidth * 0.22;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  /* Draw soft, realistic dry-erase haze & wispy rag streaks where the cloth just scrubbed. */
  function drawSmudge(ctx, sm, scale) {
    if (!sm || sm.alpha <= 0.01) return;
    const uStart = Math.max(0.04, 1 - sm.prog);
    const p0 = handPoint(sm.angle, uStart, sm.len, sm.seed);
    const pMid = handPoint(sm.angle, (uStart + 1) * 0.5, sm.len, sm.seed);
    const p1 = handPoint(sm.angle, 1.0, sm.len, sm.seed);

    ctx.save();
    ctx.filter = "blur(" + (11 * scale).toFixed(1) + "px)";
    ctx.lineCap = "round";

    // Soft broad charcoal haze cloud along the wiped path
    ctx.strokeStyle = "rgba(32, 36, 46, " + (sm.alpha * 0.14).toFixed(3) + ")";
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.quadraticCurveTo(pMid.x + pMid.px * 10, pMid.y + pMid.py * 10, p1.x, p1.y);
    ctx.stroke();

    // 2 delicate wispy curved rag-sweep trails
    ctx.strokeStyle = "rgba(24, 28, 36, " + (sm.alpha * 0.11).toFixed(3) + ")";
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(p0.x - p0.px * 18, p0.y - p0.py * 18);
    ctx.bezierCurveTo(
      pMid.x + pMid.px * 26, pMid.y + pMid.py * 26,
      pMid.x - pMid.px * 22, pMid.y - pMid.py * 22,
      p1.x + p1.px * 14, p1.y + p1.py * 14
    );
    ctx.stroke();
    ctx.restore();
  }

  /* Build cached frosted-glass micro-grain texture once per resize. */
  function buildGrainCanvas(size) {
    const c = document.createElement("canvas");
    const tile = document.createElement("canvas");
    tile.width = 160;
    tile.height = 160;
    const tctx = tile.getContext("2d");
    const img = tctx.createImageData(160, 160);
    const d = img.data;
    let s = 13379;
    for (let i = 0; i < d.length; i += 4) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const v = (s >>> 24) & 255;
      const shade = v > 128 ? 255 : 210;
      d[i] = shade;
      d[i + 1] = shade;
      d[i + 2] = shade;
      d[i + 3] = (v & 31) + 8;
    }
    tctx.putImageData(img, 0, 0);

    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.save();
    ctx.scale(size / 1000, size / 1000);
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
    ctx.clip();
    const pat = ctx.createPattern(tile, "repeat");
    ctx.fillStyle = pat;
    ctx.fillRect(500 - R_GLASS, 500 - R_GLASS, R_GLASS * 2, R_GLASS * 2);
    ctx.restore();
    return c;
  }

  /* Build cached 3D brushed architectural bezel + razor-sharp front-etched dial ticks. */
  function buildBezelCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    ctx.save();
    ctx.scale(size / 1000, size / 1000);

    // 1. Subtle recessed inner glass edge shadow
    ctx.save();
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = "rgba(10, 14, 22, 0.28)";
    ctx.lineWidth = 22;
    ctx.shadowColor = "rgba(10, 14, 22, 0.35)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 2. Crisp front-surface etched 60-minute & 12-hour tick marks
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0;
      const quarter = i % 15 === 0;
      const rad = (i * 6 - 90) * DEG;
      const dx = Math.cos(rad), dy = Math.sin(rad);
      const rOuter = 432;
      const rInner = quarter ? 390 : major ? 398 : 417;
      const lw = quarter ? 8.5 : major ? 6.2 : 2.6;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(500 + dx * rInner - 1.2, 500 + dy * rInner - 1.2);
      ctx.lineTo(500 + dx * rOuter - 1.2, 500 + dy * rOuter - 1.2);
      ctx.stroke();

      ctx.strokeStyle = major ? "rgba(20, 24, 32, 0.90)" : "rgba(24, 28, 36, 0.48)";
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(500 + dx * rInner, 500 + dy * rInner);
      ctx.lineTo(500 + dx * rOuter, 500 + dy * rOuter);
      ctx.stroke();
    }

    // 3. Outer 3D brushed dark slate/gunmetal bezel ring (fixed upper-left light source)
    ctx.save();
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL, 0, Math.PI * 2);
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2, true);
    ctx.closePath();

    const bezGrad = ctx.createLinearGradient(120, 120, 880, 880);
    bezGrad.addColorStop(0, "#505969");
    bezGrad.addColorStop(0.26, "#2c323e");
    bezGrad.addColorStop(0.58, "#1b1f28");
    bezGrad.addColorStop(0.84, "#13161d");
    bezGrad.addColorStop(1, "#2a303c");
    ctx.fillStyle = bezGrad;
    ctx.fill();

    const outerChamfer = ctx.createLinearGradient(140, 140, 860, 860);
    outerChamfer.addColorStop(0, "rgba(255,255,255,0.42)");
    outerChamfer.addColorStop(0.45, "rgba(255,255,255,0.06)");
    outerChamfer.addColorStop(1, "rgba(0,0,0,0.65)");
    ctx.strokeStyle = outerChamfer;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    const innerChamfer = ctx.createLinearGradient(160, 160, 840, 840);
    innerChamfer.addColorStop(0, "rgba(0,0,0,0.65)");
    innerChamfer.addColorStop(0.5, "rgba(255,255,255,0.08)");
    innerChamfer.addColorStop(1, "rgba(255,255,255,0.34)");
    ctx.strokeStyle = innerChamfer;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS + 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    return c;
  }

  /* ======================== FACE DEFINITION ======================== */
  const frostedMarker = {
    id: "frosted-marker",
    name: "Real Time Glass",
    kind: "analog",
    bg: "#12151c",
    readout: true,

    mount(host) {
      const c = document.createElement("canvas");
      c.className = "frosted-canvas";
      c.setAttribute("aria-label", "Real Time Glass animated clock");
      host.appendChild(c);
      this.canvas = c;
      this.ctx = c.getContext("2d");
      this.size = 0;
      this.bodyBuf = document.createElement("canvas");
      this.nearBuf = document.createElement("canvas");
      this.grainBuf = null;
      this.bezelBuf = null;
    },

    ensureSize() {
      const rect = this.canvas.getBoundingClientRect();
      const cssSize = Math.max(160, Math.round(Math.min(rect.width, rect.height)));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const phys = Math.round(cssSize * dpr);
      if (phys === this.size) return;
      this.size = phys;
      this.canvas.width = phys;
      this.canvas.height = phys;
      this.bodyBuf.width = phys;
      this.bodyBuf.height = phys;
      this.nearBuf.width = phys;
      this.nearBuf.height = phys;
      this.grainBuf = buildGrainCanvas(phys);
      this.bezelBuf = buildBezelCanvas(phys);
    },

    update(t) {
      if (!this.canvas) return;
      this.ensureSize();

      const size = this.size;
      const scale = size / 1000;
      const ctx = this.ctx;
      const bctx = this.bodyBuf.getContext("2d");
      const nctx = this.nearBuf.getContext("2d");

      const st = computeSceneState(t);

      // Compute shoulders & 2-bone IK for both arms
      const bx = 500 + st.leanX;
      const by = st.leanY;
      const shSpan = 90;
      const shL = { x: bx - shSpan + st.twist * 32, y: 394 + by - st.breath * 1.2 };
      const shR = { x: bx + shSpan + st.twist * 32, y: 394 + by - st.breath * 1.2 };

      // Natural pen-grip offset: wrist sits ~44px down-right from the marker nib
      const gripOffset = { x: 26, y: 36 };
      const rightWristTgt = {
        x: st.rightTarget.x + gripOffset.x,
        y: st.rightTarget.y + gripOffset.y,
      };

      const L1 = 178, L2 = 174;
      const leftIK = solveIK(shL, st.leftTarget, L1, L2, -1);
      const rightIK = solveIK(shR, rightWristTgt, L1, L2, 1);

      ctx.clearRect(0, 0, size, size);

      // ---- LAYER 1: Studio Background behind glass (clipped to glass circle) ----
      ctx.save();
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
      ctx.clip();

      const bgGrad = ctx.createRadialGradient(260, 220, 40, 520, 520, 560);
      bgGrad.addColorStop(0, "#f7f4ec");
      bgGrad.addColorStop(0.48, "#e6e0d5");
      bgGrad.addColorStop(1, "#c2bbb0");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1000, 1000);

      const winGrad = ctx.createLinearGradient(80, 60, 680, 680);
      winGrad.addColorStop(0, "rgba(255, 252, 244, 0.45)");
      winGrad.addColorStop(0.5, "rgba(255, 252, 244, 0.0)");
      winGrad.addColorStop(1, "rgba(40, 45, 58, 0.12)");
      ctx.fillStyle = winGrad;
      ctx.fillRect(0, 0, 1000, 1000);

      // ---- LAYER 2: Female figure behind frosted glass (soft frosted blur) ----
      bctx.clearRect(0, 0, size, size);
      bctx.save();
      bctx.scale(scale, scale);
      drawBody(bctx, st, leftIK, rightIK);
      bctx.restore();

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = "blur(" + (7.6 * scale).toFixed(1) + "px)";
      ctx.drawImage(this.bodyBuf, 0, 0);
      ctx.restore();

      // ---- LAYER 3: Reaching Forearms, Hands, Rag & Marker (depth-dependent frost clarity!) ----
      const arms = [
        { side: -1, press: st.leftPress, draw: (c) => drawLeftArmAndRag(c, leftIK, st.leftPress) },
        { side: 1, press: st.rightPress, draw: (c) => drawRightArmAndMarker(c, rightIK, st.rightTarget, st.rightPress) },
      ].sort((a, b) => a.press - b.press);

      for (const arm of arms) {
        nctx.clearRect(0, 0, size, size);
        nctx.save();
        nctx.scale(scale, scale);
        arm.draw(nctx);
        nctx.restore();

        const blurPx = lerp(6.6, 1.35, arm.press) * scale;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.filter = "blur(" + blurPx.toFixed(1) + "px)";
        ctx.drawImage(this.nearBuf, 0, 0);
        ctx.restore();
      }

      // ---- LAYER 4: Frosted Glass Surface (milky veil + acid-etched grain + upper-left sheen) ----
      ctx.fillStyle = "rgba(246, 248, 252, 0.22)";
      ctx.fillRect(0, 0, 1000, 1000);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.28;
      ctx.drawImage(this.grainBuf, 0, 0);
      ctx.restore();

      const sheen = ctx.createLinearGradient(120, 80, 760, 720);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0.24)");
      sheen.addColorStop(0.28, "rgba(255, 255, 255, 0.08)");
      sheen.addColorStop(0.55, "rgba(255, 255, 255, 0.0)");
      sheen.addColorStop(1, "rgba(18, 24, 38, 0.06)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, 1000, 1000);

      // ---- LAYER 5: Wipe Smudges & Hand-Drawn Marker Hands ON the Glass ----
      drawSmudge(ctx, st.smudge2, scale);
      drawSmudge(ctx, st.smudge, scale);

      ctx.save();
      ctx.filter = "blur(" + (0.55 * scale).toFixed(2) + "px)";
      drawMarkerHand(ctx, st.hourHand, st.H_LEN, 25);
      drawMarkerHand(ctx, st.minHand, st.M_LEN, 17);
      ctx.restore();

      // Subtle center hub dot on glass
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

      // ---- LAYER 6: Cached 3D Bezel & Razor-Sharp Front Etched Ticks ----
      ctx.drawImage(this.bezelBuf, 0, 0);
    },

    unmount() {
      this.canvas = null;
      this.ctx = null;
      this.bodyBuf = null;
      this.nearBuf = null;
      this.grainBuf = null;
      this.bezelBuf = null;
    },
  };

  window.CLOCK_FACE_FROSTED = frostedMarker;
})();
