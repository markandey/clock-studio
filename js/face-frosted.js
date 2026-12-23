/* Clock Studio — 13. Real Time Glass (inspired by Maarten Baas's Schiphol Clock)
   A realistic photographic woman behind a frosted-glass circular dial with a persistent,
   rock-solid wooden studio stool. Between minutes she randomly sits and relaxes, strolls
   casually across the studio, or picks up and relocates the stool to a new spot — driven by
   vendored GSAP timelines and easing — before stepping into tiptoe, standing, or kneeling
   posture to wipe away the previous minute hand with a rag and draw the new one with a marker. */
(function () {
  "use strict";

  const R_BEZEL = 482;
  const R_GLASS = 446;
  const FLOOR_Y = 934;
  const STOOL_FLOOR_Y = 898;
  const STOOL_SLOTS = [360, 500, 640]; // Left, Center, Right inside circular glass
  const DEG = Math.PI / 180;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpPt = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

  /* GSAP easing curves (vendored locally in js/vendor/gsap.min.js for 100% offline PWA). */
  const hasGSAP = typeof window !== "undefined" && !!window.gsap;
  const fallbackEaseInOut = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  };
  const easePower2 = hasGSAP ? window.gsap.parseEase("power2.inOut") : fallbackEaseInOut;
  const easePower3Out = hasGSAP ? window.gsap.parseEase("power3.out") : (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easePower2Out = hasGSAP ? window.gsap.parseEase("power2.out") : (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 2);
  const easeSine = hasGSAP ? window.gsap.parseEase("sine.inOut") : (t) => 0.5 - 0.5 * Math.cos(clamp(t, 0, 1) * Math.PI);

  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return easeSine(t);
  };
  const easeInOut = (t) => easePower2(clamp(t, 0, 1));

  /* Photographic sprite metadata (normalized to identical physical scale).
     Note: walk1, walk2, and carry naturally face/walk toward viewer's LEFT (dir = -1);
     we mirror horizontally (scaleX = -1) whenever she walks RIGHT (dir = +1). */
  const SPRITES = {
    stand: {
      src: "./assets/frosted/stand.webp",
      w: 204.6, h: 808.0,
      shL: [0.1312, 0.2163], shR: [0.8546, 0.2163],
      img: null, ready: false,
    },
    tiptoe: {
      src: "./assets/frosted/tiptoe.webp",
      w: 205.4, h: 846.0,
      shL: [0.1303, 0.2084], shR: [0.8506, 0.2084],
      img: null, ready: false,
    },
    kneel: {
      src: "./assets/frosted/kneel.webp",
      w: 201.3, h: 591.0,
      shL: [0.1254, 0.2870], shR: [0.8601, 0.2870],
      img: null, ready: false,
    },
    sit: {
      src: "./assets/frosted/sit.webp",
      w: 226.8, h: 756.0,
      shL: [0.22, 0.22], shR: [0.78, 0.22],
      img: null, ready: false,
    },
    stool: {
      src: "./assets/frosted/stool.webp",
      w: 203.1, h: 296.0,
      img: null, ready: false,
    },
    walk1: {
      src: "./assets/frosted/walk-1.webp",
      w: 274.8, h: 804.0,
      img: null, ready: false,
    },
    walk2: {
      src: "./assets/frosted/walk-2.webp",
      w: 373.1, h: 804.0,
      img: null, ready: false,
    },
    carry: {
      src: "./assets/frosted/carry-stool.webp",
      w: 347.3, h: 804.0,
      img: null, ready: false,
    },
  };

  function preloadSprites() {
    for (const key of Object.keys(SPRITES)) {
      const sp = SPRITES[key];
      if (sp.img) continue;
      const im = new Image();
      im.decoding = "async";
      im.onload = () => { sp.ready = true; };
      im.src = sp.src;
      sp.img = im;
    }
  }
  preloadSprites();

  /* ======================== DETERMINISTIC PER-MINUTE BEHAVIOR SCHEDULE ======================== */
  /* Precomputes all 1440 minutes of the day once at startup (<0.1ms) so:
     - ~45% of minutes: "sit"  (walk to persistent stool, sit calmly with zero stool sway)
     - ~35% of minutes: "walk" (casual studio stroll behind glass while empty stool stays planted)
     - ~20% of minutes: "move" (walk to stool, pick up & carry stool to a new slot, set down & sit)
     Persistent stool position carries seamlessly from minute to minute AND works instantaneously
     when scrubbing to any HH:MM:SS in Test Time. */
  function hash32(n) {
    let x = (n + 0x9e3779b9) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  }

  const DAY_SCHEDULE = new Array(1440);
  (function buildDaySchedule() {
    let curSlot = 1; // start day with stool at Center (500)
    for (let k = 0; k < 1440; k++) {
      const rMode = (hash32(k * 17 + 31) % 1000) / 1000;
      const mode = rMode < 0.45 ? "sit" : rMode < 0.80 ? "walk" : "move";
      const startSlot = curSlot;
      let endSlot = curSlot;
      if (mode === "move") {
        // Always relocate to a genuinely different slot
        const step = 1 + (hash32(k * 53 + 7) % 2);
        endSlot = (curSlot + step) % STOOL_SLOTS.length;
        curSlot = endSlot;
      }
      // Deterministic studio stroll waypoints for "walk" minutes
      const dirSign = (hash32(k * 29 + 11) & 1) ? 1 : -1;
      const wp1 = 500 + dirSign * (135 + (hash32(k * 41 + 3) % 45));
      const wp2 = 500 - dirSign * (125 + (hash32(k * 67 + 5) % 50));
      const wp3 = 500 + dirSign * (35 + (hash32(k * 89 + 13) % 55));

      DAY_SCHEDULE[k] = {
        mode,
        startSlot,
        endSlot,
        stoolXStart: STOOL_SLOTS[startSlot],
        stoolXEnd: STOOL_SLOTS[endSlot],
        walkWaypoints: [wp1, wp2, wp3],
      };
    }
  })();

  function getMinutePlan(h, m) {
    const idx = (((h % 24) + 24) % 24) * 60 + (((m % 60) + 60) % 60);
    return DAY_SCHEDULE[idx];
  }

  /* Deterministic GSAP-driven multi-leg stroll evaluator (reused per minute key for 60fps & scrub). */
  let cachedWalkKey = "";
  let cachedWalkTl = null;
  const walkProxy = { x: 500, dist: 0, dir: 1, moving: 0 };

  function evalWalkTimeline(minuteKey, startX, waypoints, sec) {
    if (hasGSAP) {
      if (cachedWalkKey !== minuteKey || !cachedWalkTl) {
        cachedWalkKey = minuteKey;
        if (cachedWalkTl) cachedWalkTl.kill();
        const [w1, w2, w3] = waypoints;
        const d1 = Math.abs(w1 - startX);
        const d2 = Math.abs(w2 - w1);
        const d3 = Math.abs(w3 - w2);
        const dir1 = w1 >= startX ? 1 : -1;
        const dir2 = w2 >= w1 ? 1 : -1;
        const dir3 = w3 >= w2 ? 1 : -1;

        const tl = window.gsap.timeline({ paused: true });
        tl.set(walkProxy, { x: startX, dist: 0, dir: dir1, moving: 0 }, 0);

        // Leg 1: stroll from startX -> w1 (2.2s .. 10.2s)
        tl.to(walkProxy, { moving: 1, duration: 0.45, ease: "sine.out" }, 2.2);
        tl.to(walkProxy, { x: w1, dist: d1, duration: 7.8, ease: "power2.inOut" }, 2.2);
        tl.to(walkProxy, { moving: 0, duration: 0.55, ease: "sine.in" }, 9.45);

        // Casual pause glancing at the clock face (10.2s .. 14.5s)
        tl.set(walkProxy, { dir: dir2 }, 14.4);

        // Leg 2: stroll across studio past the empty stool w1 -> w2 (14.5s .. 25.5s)
        tl.to(walkProxy, { moving: 1, duration: 0.45, ease: "sine.out" }, 14.5);
        tl.to(walkProxy, { x: w2, dist: d1 + d2, duration: 10.8, ease: "power2.inOut" }, 14.5);
        tl.to(walkProxy, { moving: 0, duration: 0.55, ease: "sine.in" }, 24.75);

        // Brief pause on opposite side (25.5s .. 30.2s)
        tl.set(walkProxy, { dir: dir3 }, 30.1);

        // Leg 3: stroll casually back toward center w2 -> w3 (30.2s .. 39.2s)
        tl.to(walkProxy, { moving: 1, duration: 0.45, ease: "sine.out" }, 30.2);
        tl.to(walkProxy, { x: w3, dist: d1 + d2 + d3, duration: 8.8, ease: "power2.inOut" }, 30.2);
        tl.to(walkProxy, { moving: 0, duration: 0.55, ease: "sine.in" }, 38.45);

        // Hold calmly until 42.5s approach
        tl.to(walkProxy, { x: w3, duration: 3.5 }, 39.2);
        cachedWalkTl = tl;
      }
      cachedWalkTl.seek(clamp(sec, 0, 42.6), false);
      return {
        x: walkProxy.x,
        dist: walkProxy.dist,
        dir: walkProxy.dir,
        moving: walkProxy.moving,
        endX: waypoints[2],
      };
    }

    // Fallback without GSAP
    const [w1, w2, w3] = waypoints;
    if (sec < 10.0) {
      const p = easePower2(clamp((sec - 2.2) / 7.8, 0, 1));
      return { x: lerp(startX, w1, p), dist: Math.abs(w1 - startX) * p, dir: w1 >= startX ? 1 : -1, moving: Math.sin(p * Math.PI), endX: w3 };
    }
    if (sec < 14.5) return { x: w1, dist: Math.abs(w1 - startX), dir: w2 >= w1 ? 1 : -1, moving: 0, endX: w3 };
    if (sec < 25.3) {
      const p = easePower2(clamp((sec - 14.5) / 10.8, 0, 1));
      return { x: lerp(w1, w2, p), dist: Math.abs(w1 - startX) + Math.abs(w2 - w1) * p, dir: w2 >= w1 ? 1 : -1, moving: Math.sin(p * Math.PI), endX: w3 };
    }
    if (sec < 30.2) return { x: w2, dist: Math.abs(w1 - startX) + Math.abs(w2 - w1), dir: w3 >= w2 ? 1 : -1, moving: 0, endX: w3 };
    if (sec < 39.0) {
      const p = easePower2(clamp((sec - 30.2) / 8.8, 0, 1));
      return { x: lerp(w2, w3, p), dist: Math.abs(w1 - startX) + Math.abs(w2 - w1) + Math.abs(w3 - w2) * p, dir: w3 >= w2 ? 1 : -1, moving: Math.sin(p * Math.PI), endX: w3 };
    }
    return { x: w3, dist: Math.abs(w1 - startX) + Math.abs(w2 - w1) + Math.abs(w3 - w2), dir: w3 >= w2 ? 1 : -1, moving: 0, endX: w3 };
  }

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

    const score = (e) => (e.x - sh.x) * side * 2.4 + (e.y - sh.y) * 1.35;
    const elbow = score(e1) >= score(e2) ? e1 : e2;

    const wrist = rawD > maxD
      ? { x: sh.x + (vx / rawD) * maxD, y: sh.y + (vy / rawD) * maxD }
      : { x: target.x, y: target.y };

    return { shoulder: sh, elbow, wrist };
  }

  /* Convert a vertical working zone Y (0..1000) into normalized { tiptoe, stand, kneel } weights. */
  function workingPostureForY(zoneY) {
    const tiptoe = smoothstep(365, 250, zoneY);
    const kneel = smoothstep(575, 675, zoneY);
    const stand = Math.max(0, 1 - tiptoe - kneel);
    const sum = tiptoe + stand + kneel || 1;
    return {
      tiptoe: tiptoe / sum,
      stand: stand / sum,
      kneel: kneel / sum,
    };
  }

  /* Compute complete deterministic pose, stool state, walking/carrying weights & hand-ink state. */
  function computeSceneState(t) {
    const h = t.h % 12;
    const m = t.m;
    const sec = t.s + t.ms / 1000;
    const contPhase = t.h * 3600 + t.m * 60 + sec;
    const plan = getMinutePlan(t.h, m);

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

    const idealLeanFor = (tx, ty, side) => {
      const lx = clamp((tx - 500) * 0.68 - side * 66, -205, 205);
      const ly = ty < 260
        ? clamp((ty - 260) * 0.14, -18, 0)
        : ty > 660
        ? clamp((ty - 660) * 0.34, 0, 68)
        : 0;
      return { lx, ly };
    };

    const curMinTip = handPoint(mAngleCur, 1, M_LEN, mSeedCur);
    const curMinZonePt = handPoint(mAngleCur, 0.85, M_LEN, mSeedCur);
    const nextMinZonePt = handPoint(mAngleNext, 0.85, M_LEN, mSeedNext);
    const curHourZonePt = handPoint(hAngleCur, 0.85, H_LEN, hSeedCur);
    const nextHourZonePt = handPoint(hAngleNext, 0.85, H_LEN, hSeedNext);

    const startDrawLean = idealLeanFor(curMinTip.x, curMinTip.y, 1);
    const startX = 500 + startDrawLean.lx;

    const estShoulderY = (zY) => {
      const wp = workingPostureForY(zY);
      return wp.tiptoe * 264 + wp.stand * 301 + wp.kneel * 513;
    };
    const idleLeftAt = (lx, ly, zY) => ({
      x: 500 + lx - 86 + Math.sin(contPhase * 0.42) * 4,
      y: estShoulderY(zY) + 224 + ly + Math.cos(contPhase * 0.51) * 4,
    });
    const idleRightAt = (lx, ly, zY) => ({
      x: 500 + lx + 86 + Math.cos(contPhase * 0.38) * 4,
      y: estShoulderY(zY) + 222 + ly + Math.sin(contPhase * 0.47) * 4,
    });

    // Core character & persistent stool state
    let leanX = 0;
    let leanY = 0;
    let leftPress = 0;
    let rightPress = 0;
    let workZoneY = 480;

    // Posture / action weights
    let sitW = 0;
    let walkW = 0;
    let carryW = 0;
    let workW = 1;

    // Walking & carrying kinematics
    let walkDir = 1; // +1 walking right, -1 walking left
    let walkDist = 0;
    let carryLiftY = 0;

    // Persistent stool on floor (ALWAYS visible unless seated or actively carried!)
    let stoolX = plan.stoolXStart;
    let stoolFloorAlpha = 1.0;
    let stoolLiftY = 0;

    let leftTarget = idleLeftAt(0, 0, 480);
    let rightTarget = idleRightAt(0, 0, 480);

    // Helper: where is she standing at sec = 42.5 (end of idle phase)?
    const idleEndX = plan.mode === "walk" ? plan.walkWaypoints[2] : plan.stoolXEnd;

    if (sec < 2.2) {
      // 0.0..2.2s: Pull marker off freshly drawn hand and return to upright stand at startX
      const p = easePower2Out(clamp(sec / 2.2, 0, 1));
      workZoneY = lerp(curMinZonePt.y, 480, p);
      leanX = startDrawLean.lx;
      leanY = lerp(startDrawLean.ly, 0, p);
      workW = 1.0;
      sitW = 0; walkW = 0; carryW = 0;
      stoolX = plan.stoolXStart;
      stoolFloorAlpha = 1.0;

      const endRight = idleRightAt(leanX, leanY, workZoneY);
      const pullOff = { x: curMinTip.x + 18 * p, y: curMinTip.y + 34 * p };
      rightTarget = lerpPt(pullOff, endRight, p);
      rightPress = (1 - smoothstep(0.0, 1.3, sec)) * 0.55;
      leftTarget = idleLeftAt(leanX, leanY, workZoneY);
      leftPress = 0;

      const prevAngle = ((m + 59) % 60) * 6;
      const prevSeed = ((m + 59) % 60) * 2.3 + h * 7.1;
      const fade = 1 - smoothstep(0.0, 2.2, sec);
      if (fade > 0.01) {
        smudge = { angle: prevAngle, len: M_LEN, seed: prevSeed, alpha: fade * 0.45, prog: 1 };
      }
    } else if (sec < 42.5) {
      // 2.2..42.5s: Randomized per-minute between-minute behavior!
      if (plan.mode === "sit") {
        stoolX = plan.stoolXStart;
        const distToStool = Math.abs(stoolX - startX);
        const dirToStool = stoolX >= startX ? 1 : -1;
        const walkDur = clamp(distToStool / 68, 1.6, 4.4);
        const arriveT = 2.2 + walkDur;
        const sitDoneT = arriveT + 1.3;

        if (sec < arriveT) {
          // Walk smoothly from drawing spot over to the stationary stool
          const p = easePower2(clamp((sec - 2.2) / walkDur, 0, 1));
          const curX = lerp(startX, stoolX, p);
          leanX = curX - 500;
          walkDir = dirToStool;
          walkDist = distToStool * p;
          const ramp = smoothstep(2.2, 2.65, sec) * (1 - smoothstep(arriveT - 0.45, arriveT, sec));
          walkW = distToStool > 22 ? ramp : 0;
          workW = 1 - walkW;
          sitW = 0;
          stoolFloorAlpha = 1.0;
        } else if (sec < sitDoneT) {
          // Settle down smoothly onto the stationary stool
          const p = easePower3Out(clamp((sec - arriveT) / (sitDoneT - arriveT), 0, 1));
          leanX = stoolX - 500;
          sitW = p;
          workW = 1 - p;
          walkW = 0;
          stoolFloorAlpha = 1 - p; // crossfades cleanly into sit.webp's identical stool
        } else if (sec < 41.0) {
          // Sitting calmly & relaxing — ZERO stool sway!
          leanX = stoolX - 500;
          sitW = 1.0;
          workW = 0;
          walkW = 0;
          stoolFloorAlpha = 0; // sit.webp renders the stationary stool legs
        } else {
          // 41.0..42.5s: Stand up cleanly from the stool
          const p = easePower2(clamp((sec - 41.0) / 1.5, 0, 1));
          leanX = stoolX - 500;
          sitW = 1 - p;
          workW = p;
          walkW = 0;
          stoolFloorAlpha = p; // empty stool remains planted on the floor!
        }
      } else if (plan.mode === "walk") {
        // Casual studio walk behind frosted glass while empty stool sits solidly on the floor!
        stoolX = plan.stoolXStart;
        stoolFloorAlpha = 1.0;
        const minuteKey = t.h + ":" + m + ":" + Math.round(startX);
        const wk = evalWalkTimeline(minuteKey, startX, plan.walkWaypoints, sec);
        leanX = wk.x - 500;
        walkDir = wk.dir;
        walkDist = wk.dist;
        walkW = clamp(wk.moving, 0, 1);
        workW = 1 - walkW;
        sitW = 0;
        carryW = 0;
      } else {
        // plan.mode === "move": Walk to stool -> pick up -> carry to new slot -> set down -> sit!
        const sx0 = plan.stoolXStart;
        const sx1 = plan.stoolXEnd;
        const dToStool = Math.abs(sx0 - startX);
        const dirToStool = sx0 >= startX ? 1 : -1;
        const dCarry = Math.abs(sx1 - sx0);
        const dirCarry = sx1 >= sx0 ? 1 : -1;

        const walk1Dur = clamp(dToStool / 72, 1.4, 3.8);
        const tArriveStool = 2.2 + walk1Dur;
        const tPickDone = tArriveStool + 1.5;
        const carryDur = clamp(dCarry / 52, 3.6, 6.2);
        const tCarryDone = tPickDone + carryDur;
        const tSetDone = tCarryDone + 1.5;
        const tSitDone = tSetDone + 1.3;

        if (sec < tArriveStool) {
          // Walk to current stool position
          const p = easePower2(clamp((sec - 2.2) / walk1Dur, 0, 1));
          leanX = lerp(startX, sx0, p) - 500;
          walkDir = dirToStool;
          walkDist = dToStool * p;
          const ramp = smoothstep(2.2, 2.6, sec) * (1 - smoothstep(tArriveStool - 0.4, tArriveStool, sec));
          walkW = dToStool > 20 ? ramp : 0;
          workW = 1 - walkW;
          stoolX = sx0;
          stoolFloorAlpha = 1.0;
        } else if (sec < tPickDone) {
          // Pick up the stool off the floor with GSAP easing
          const p = easePower2(clamp((sec - tArriveStool) / (tPickDone - tArriveStool), 0, 1));
          leanX = sx0 - 500;
          walkDir = dirCarry;
          walkDist = dToStool;
          carryW = p;
          workW = 1 - p;
          walkW = 0;
          stoolX = sx0;
          stoolFloorAlpha = 1 - p;
          stoolLiftY = -p * 18;
          carryLiftY = (1 - p) * 10;
        } else if (sec < tCarryDone) {
          // Carry the wooden stool across the studio to its NEW position sx1!
          const p = easePower2(clamp((sec - tPickDone) / carryDur, 0, 1));
          const curX = lerp(sx0, sx1, p);
          leanX = curX - 500;
          walkDir = dirCarry;
          walkDist = dToStool + dCarry * p;
          carryW = 1.0;
          workW = 0;
          walkW = 0;
          sitW = 0;
          stoolX = curX;
          stoolFloorAlpha = 0; // stool is in her hands in carry-stool.webp!
        } else if (sec < tSetDone) {
          // Set the stool firmly down on the studio floor at sx1!
          const p = easePower3Out(clamp((sec - tCarryDone) / (tSetDone - tCarryDone), 0, 1));
          leanX = sx1 - 500;
          walkDir = dirCarry;
          walkDist = dToStool + dCarry;
          carryW = 1 - p;
          workW = p;
          stoolX = sx1;
          stoolFloorAlpha = p;
          stoolLiftY = -(1 - p) * 14;
        } else if (sec < tSitDone) {
          // Sit down on the stool in its new spot sx1!
          const p = easePower3Out(clamp((sec - tSetDone) / (tSitDone - tSetDone), 0, 1));
          leanX = sx1 - 500;
          sitW = p;
          workW = 1 - p;
          stoolX = sx1;
          stoolFloorAlpha = 1 - p;
        } else if (sec < 41.0) {
          // Relax calmly seated at new position sx1 (zero stool sway!)
          leanX = sx1 - 500;
          sitW = 1.0;
          workW = 0;
          stoolX = sx1;
          stoolFloorAlpha = 0;
        } else {
          // Stand up from new stool position sx1 (stool stays planted at sx1!)
          const p = easePower2(clamp((sec - 41.0) / 1.5, 0, 1));
          leanX = sx1 - 500;
          sitW = 1 - p;
          workW = p;
          stoolX = sx1;
          stoolFloorAlpha = p;
        }
      }

      leftTarget = idleLeftAt(leanX, leanY, 480);
      rightTarget = idleRightAt(leanX, leanY, 480);
    } else if (sec < 47.0) {
      // 42.5..47.0s: Walk from idle spot to next hand's working X, then rise/kneel & reach rag
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;

      const firstAngle = updateHour ? hAngleCur : mAngleCur;
      const firstLen = updateHour ? H_LEN : M_LEN;
      const firstSeed = updateHour ? hSeedCur : mSeedCur;
      const tip = handPoint(firstAngle, 1.0, firstLen, firstSeed);
      const zonePt = updateHour ? curHourZonePt : curMinZonePt;
      const targetZoneY = lerp(zonePt.y, tip.y, 0.35);

      const tgtLean = idealLeanFor(tip.x, tip.y, -1);
      const targetX = 500 + tgtLean.lx;
      const moveDist = Math.abs(targetX - idleEndX);
      const moveDir = targetX >= idleEndX ? 1 : -1;

      if (sec < 45.2) {
        const p = easePower2(clamp((sec - 42.5) / 2.7, 0, 1));
        const curX = lerp(idleEndX, targetX, p);
        leanX = curX - 500;
        leanY = lerp(0, tgtLean.ly, smoothstep(44.2, 45.6, sec));
        workZoneY = lerp(480, targetZoneY, smoothstep(44.2, 45.6, sec));
        walkDir = moveDir;
        walkDist = moveDist * p;
        const ramp = smoothstep(42.5, 42.95, sec) * (1 - smoothstep(44.65, 45.2, sec));
        walkW = moveDist > 26 ? ramp : 0;
        workW = 1 - walkW;
      } else {
        const p = easePower2(clamp((sec - 45.2) / 1.8, 0, 1));
        leanX = tgtLean.lx;
        leanY = lerp(tgtLean.ly * 0.45, tgtLean.ly, p);
        workZoneY = lerp(lerp(480, targetZoneY, 0.55), targetZoneY, p);
        walkW = 0;
        workW = 1.0;
      }

      const startL = idleLeftAt(leanX, leanY, workZoneY);
      const reachP = easePower2(clamp((sec - 44.8) / 2.2, 0, 1));
      leftTarget = lerpPt(startL, tip, reachP);
      leftPress = smoothstep(45.8, 47.0, sec);
      rightTarget = idleRightAt(leanX, leanY, workZoneY);
      rightPress = 0;
    } else if (sec < 53.5) {
      // 47.0..53.5s: EXACT existing wiping phase (rag scrubbing + fading wipe smudge)
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      sitW = 0; walkW = 0; carryW = 0; workW = 1.0;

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

        workZoneY = lerp(curMinZonePt.y, basePt.y, 0.35);
        const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
        leanX = tgtLean.lx; leanY = tgtLean.ly;

        leftTarget = ragPt;
        leftPress = 1.0;
        rightTarget = idleRightAt(leanX, leanY, workZoneY);
        rightPress = 0.04;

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
          workZoneY = lerp(curHourZonePt.y, basePt.y, 0.35);
          const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY, workZoneY); rightPress = 0.04;
          hourHand = { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
          smudge = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: 0.9, prog: eraseFrac };
        } else {
          const p = clamp((sec - 50.0) / 3.5, 0, 1);
          const eraseFrac = smoothstep(0, 1, p);
          const u = 1 - eraseFrac;
          const basePt = handPoint(mAngleCur, u, M_LEN, mSeedCur);
          const scrubPerp = Math.sin(p * Math.PI * 8) * 23;
          const ragPt = { x: basePt.x + basePt.px * scrubPerp, y: basePt.y + basePt.py * scrubPerp };
          workZoneY = lerp(curMinZonePt.y, basePt.y, 0.35);
          const tgtLean = idealLeanFor(basePt.x, basePt.y, -1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY, workZoneY); rightPress = 0.04;
          hourHand = null;
          minHand = { angle: mAngleCur, seed: mSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
          smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.95, prog: eraseFrac };
          smudge2 = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: 0.7 * (1 - p * 0.4), prog: 1 };
        }
      }
    } else if (sec < 59.6) {
      // 53.5..59.6s: EXACT existing drawing phase (stroke-by-stroke marker drawing)
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      sitW = 0; walkW = 0; carryW = 0; workW = 1.0;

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
          workZoneY = lerp(curMinZonePt.y, nextMinZonePt.y, ap);
          const hubLean = idealLeanFor(startPt.x, startPt.y, 1);
          const prevLean = idealLeanFor(500, 500, -1);
          leanX = lerp(prevLean.lx, hubLean.lx, ap);
          leanY = lerp(prevLean.ly, hubLean.ly, ap);
          rightTarget = lerpPt(idleRightAt(prevLean.lx, prevLean.ly, workZoneY), startPt, easeInOut(ap));
          rightPress = smoothstep(53.85, 54.3, sec);
          minHand = null;
        } else {
          const dp = clamp((sec - 54.3) / 5.3, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          workZoneY = lerp(nextMinZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          rightTarget = nibPt;
          rightPress = 1.0;
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY, workZoneY), ragDropP);
      } else {
        if (sec < 54.1) {
          const ap = smoothstep(53.5, 54.1, sec);
          const hubPt = handPoint(hAngleNext, 0, H_LEN, hSeedNext);
          workZoneY = lerp(curMinZonePt.y, nextHourZonePt.y, ap);
          const hubLean = idealLeanFor(hubPt.x, hubPt.y, 1);
          leanX = hubLean.lx; leanY = hubLean.ly;
          rightTarget = lerpPt(idleRightAt(leanX, leanY, workZoneY), hubPt, ap);
          rightPress = smoothstep(53.7, 54.1, sec);
          hourHand = null; minHand = null;
        } else if (sec < 56.0) {
          const dp = clamp((sec - 54.1) / 1.9, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(hAngleNext, drawFrac, H_LEN, hSeedNext);
          workZoneY = lerp(nextHourZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          rightTarget = nibPt; rightPress = 1.0;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
          minHand = null;
        } else if (sec < 56.6) {
          const rp = smoothstep(56.0, 56.6, sec);
          const hTip = handPoint(hAngleNext, 1, H_LEN, hSeedNext);
          const mStart = handPoint(mAngleNext, 0, M_LEN, mSeedNext);
          const mid = lerpPt(hTip, mStart, rp);
          workZoneY = lerp(nextHourZonePt.y, nextMinZonePt.y, rp);
          const tgtLean = idealLeanFor(mid.x, mid.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          rightTarget = mid; rightPress = 0.45;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = null;
        } else {
          const dp = clamp((sec - 56.6) / 3.0, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          workZoneY = lerp(nextMinZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = tgtLean.lx; leanY = tgtLean.ly;
          rightTarget = nibPt; rightPress = 1.0;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY, workZoneY), ragDropP);
      }
    } else {
      // 59.6..60.0s: finish stroke
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      sitW = 0; walkW = 0; carryW = 0; workW = 1.0;

      const p = smoothstep(59.6, 60.0, sec);
      const nextTip = handPoint(mAngleNext, 1, M_LEN, mSeedNext);
      workZoneY = lerp(nextMinZonePt.y, nextTip.y, 0.35);
      const tgtLean = idealLeanFor(nextTip.x, nextTip.y, 1);
      leanX = tgtLean.lx; leanY = tgtLean.ly;
      rightTarget = nextTip;
      rightPress = lerp(1.0, 0.55, p);
      leftTarget = idleLeftAt(leanX, leanY, workZoneY);
      leftPress = 0;
      hourHand = updateHour
        ? { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 }
        : { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: 1, smear: 0 };
      minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: 1, smear: 0 };
      smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.45, prog: 1 };
    }

    const wp = workingPostureForY(workZoneY);
    const weights = {
      sit: sitW,
      walk: walkW,
      carry: carryW,
      tiptoe: workW * wp.tiptoe,
      stand: workW * wp.stand,
      kneel: workW * wp.kneel,
      work: workW,
    };

    return {
      leanX, leanY, breath, contPhase, weights,
      walkDir, walkDist, carryLiftY,
      stoolX, stoolFloorAlpha, stoolLiftY,
      leftTarget, rightTarget, leftPress, rightPress,
      hourHand, minHand, smudge, smudge2, H_LEN, M_LEN,
    };
  }

  /* ======================== DRAWING HELPERS (1000x1000 logical space) ======================== */

  function skinGrad(ctx, x1, y1, x2, y2) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, "#ecb894");
    g.addColorStop(0.52, "#d89c74");
    g.addColorStop(1, "#b47650");
    return g;
  }

  function drawLimb(ctx, p1, p2, r1, r2) {
    const vx = p2.x - p1.x;
    const vy = p2.y - p1.y;
    const len = Math.hypot(vx, vy) || 1;
    const nx = -vy / len;
    const ny = vx / len;

    const gx = (p1.x + p2.x) * 0.5;
    const gy = (p1.y + p2.y) * 0.5;
    const rm = Math.max(r1, r2) * 1.45;
    ctx.fillStyle = skinGrad(ctx, gx - rm, gy - rm, gx + rm, gy + rm);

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

    ctx.beginPath();
    ctx.arc(p1.x, p1.y, r1, 0, Math.PI * 2);
    ctx.arc(p2.x, p2.y, r2, 0, Math.PI * 2);
    ctx.fill();
  }

  function computeWorkingShoulders(st) {
    const bx = 500 + st.leanX;
    const by = st.leanY;
    const w = st.weights;
    const wSum = w.tiptoe + w.stand + w.kneel;

    const poseKeys = ["tiptoe", "stand", "kneel"];
    let shLx = 0, shLy = 0, shRx = 0, shRy = 0;

    if (wSum > 0.001) {
      for (const k of poseKeys) {
        const wt = w[k] / wSum;
        if (wt <= 0.0001) continue;
        const sp = SPRITES[k];
        const x0 = bx - sp.w * 0.5;
        const y0 = FLOOR_Y - sp.h + by;
        shLx += wt * (x0 + sp.shL[0] * sp.w);
        shLy += wt * (y0 + sp.shL[1] * sp.h);
        shRx += wt * (x0 + sp.shR[0] * sp.w);
        shRy += wt * (y0 + sp.shR[1] * sp.h);
      }
    } else {
      const sp = SPRITES.stand;
      const x0 = bx - sp.w * 0.5;
      const y0 = FLOOR_Y - sp.h + by;
      shLx = x0 + sp.shL[0] * sp.w;
      shLy = y0 + sp.shL[1] * sp.h;
      shRx = x0 + sp.shR[0] * sp.w;
      shRy = y0 + sp.shR[1] * sp.h;
    }

    const bOff = st.breath * 1.1;
    return {
      shL: { x: shLx, y: shLy - bOff },
      shR: { x: shRx, y: shRy - bOff },
    };
  }

  function drawShoulderBlend(ctx, sh, isLeft) {
    const r = 19;
    const g = ctx.createRadialGradient(sh.x - 4, sh.y - 4, 3, sh.x, sh.y, r);
    if (isLeft) {
      g.addColorStop(0, "rgba(232, 176, 138, 0.92)");
      g.addColorStop(0.6, "rgba(218, 158, 118, 0.55)");
      g.addColorStop(1, "rgba(218, 158, 118, 0)");
    } else {
      g.addColorStop(0, "rgba(214, 152, 112, 0.92)");
      g.addColorStop(0.6, "rgba(198, 134, 96, 0.55)");
      g.addColorStop(1, "rgba(198, 134, 96, 0)");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sh.x, sh.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  /* Draw the persistent, rock-solid wooden studio stool on the floor (ZERO sway, ZERO rock). */
  function drawFloorStool(ctx, st) {
    if (st.stoolFloorAlpha <= 0.004) return;
    const sp = SPRITES.stool;
    if (!sp.ready || !sp.img) return;

    const sx = st.stoolX;
    const sy = STOOL_FLOOR_Y + st.stoolLiftY;

    ctx.save();
    ctx.globalAlpha = st.stoolFloorAlpha;

    // Grounded soft studio contact shadow directly under the 4 wooden legs
    const sg = ctx.createRadialGradient(sx + 8, STOOL_FLOOR_Y - 2, 10, sx + 8, STOOL_FLOOR_Y - 2, 108);
    sg.addColorStop(0, "rgba(42, 34, 28, 0.22)");
    sg.addColorStop(0.55, "rgba(42, 34, 28, 0.09)");
    sg.addColorStop(1, "rgba(42, 34, 28, 0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(sx + 8, STOOL_FLOOR_Y - 2, 108, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rock-solid empty wooden stool (never scales, never sways!)
    ctx.drawImage(sp.img, sx - sp.w * 0.5, sy - sp.h, sp.w, sp.h);
    ctx.restore();
  }

  /* Draw seated pose with 100% stationary wooden stool legs + ultra-subtle upper-torso breathing! */
  function drawSeatedStill(ctx, st, alpha) {
    if (alpha <= 0.004) return;
    const sp = SPRITES.sit;
    if (!sp.ready || !sp.img) return;

    // Anchor sit.webp squarely at stoolX (ZERO horizontal sway!)
    const x0 = st.stoolX - sp.w * 0.5;
    const y0 = FLOOR_Y - sp.h;
    const splitY = y0 + sp.h * 0.54; // right at the wooden seat line

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Lower half (wooden stool + legs + grounded feet): 100% STATIC, ZERO movement!
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 - 10, splitY, sp.w + 20, sp.h * 0.50);
    ctx.clip();
    ctx.drawImage(sp.img, x0, y0, sp.w, sp.h);
    ctx.restore();

    // 2. Upper half (head + shoulders + torso): subtle natural breathing only
    const breathDy = -st.breath * 1.4;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 - 10, y0 - 12, sp.w + 20, sp.h * 0.545 + 14);
    ctx.clip();
    ctx.drawImage(sp.img, x0, y0 + breathDy, sp.w, sp.h);
    ctx.restore();

    ctx.restore();
  }

  /* Draw photographic figure + persistent stool + seamless upper arms onto bodyBuf. */
  function drawPhotoBody(ctx, st, leftIK, rightIK) {
    const bx = 500 + st.leanX;
    const by = st.leanY;
    const w = st.weights;

    // 1. Persistent empty wooden stool sits behind her on the studio floor whenever she's not seated/carrying
    drawFloorStool(ctx, st);

    // 2. Grounded soft floor shadow under the woman
    ctx.save();
    const shadowX = w.sit > 0.5 ? st.stoolX : bx;
    const shadowW = 92 + w.sit * 36 + w.kneel * 18 + w.carry * 32 + w.walk * 16;
    const sg = ctx.createRadialGradient(shadowX + 10, FLOOR_Y - 2, 8, shadowX + 10, FLOOR_Y - 2, shadowW);
    sg.addColorStop(0, "rgba(42, 34, 28, 0.24)");
    sg.addColorStop(0.55, "rgba(42, 34, 28, 0.10)");
    sg.addColorStop(1, "rgba(42, 34, 28, 0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.ellipse(shadowX + 10, FLOOR_Y - 2, shadowW, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Helper for working sprites (tiptoe / stand / kneel)
    const drawWorkSprite = (key, alpha, yOff) => {
      if (alpha <= 0.004) return;
      const sp = SPRITES[key];
      if (!sp.ready || !sp.img) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      const breathScaleY = 1 + st.breath * 0.0028;
      const drawH = sp.h * breathScaleY;
      const drawW = sp.w * (1 - st.breath * 0.0008);
      const x0 = bx - drawW * 0.5;
      const y0 = FLOOR_Y - drawH + yOff;
      ctx.drawImage(sp.img, x0, y0, drawW, drawH);
      ctx.restore();
    };

    // 3. Seated pose (rock-solid stool, zero sway!)
    drawSeatedStill(ctx, st, w.sit);

    // 4. Walking stride animation (2-frame stride blend + realistic footstep vertical bob + directional flip)
    if (w.walk > 0.004) {
      const sp1 = SPRITES.walk1;
      const sp2 = SPRITES.walk2;
      if (sp1.ready && sp2.ready) {
        const stridePhase = (st.walkDist / 145) * Math.PI;
        const w2 = smoothstep(0.30, 0.70, 0.5 - 0.5 * Math.cos(stridePhase));
        const w1 = 1 - w2;
        const bobY = -Math.abs(Math.sin(stridePhase)) * 7.5;
        const flipX = st.walkDir >= 0 ? -1 : 1; // source sprites walk left (-1)

        const drawWalkFrame = (sp, frameAlpha) => {
          if (frameAlpha <= 0.004) return;
          ctx.save();
          ctx.globalAlpha = w.walk * frameAlpha;
          ctx.translate(bx, FLOOR_Y + bobY);
          ctx.scale(flipX, 1);
          ctx.drawImage(sp.img, -sp.w * 0.5, -sp.h, sp.w, sp.h);
          ctx.restore();
        };
        drawWalkFrame(sp1, w1);
        drawWalkFrame(sp2, w2);
      }
    }

    // 5. Carrying the wooden stool across the studio!
    if (w.carry > 0.004) {
      const sp = SPRITES.carry;
      if (sp.ready && sp.img) {
        const stridePhase = (st.walkDist / 150) * Math.PI;
        const bobY = -Math.abs(Math.sin(stridePhase)) * 5.5 + st.carryLiftY;
        const flipX = st.walkDir >= 0 ? -1 : 1;
        ctx.save();
        ctx.globalAlpha = w.carry;
        ctx.translate(bx, FLOOR_Y + bobY);
        ctx.scale(flipX, 1);
        ctx.drawImage(sp.img, -sp.w * 0.5, -sp.h, sp.w, sp.h);
        ctx.restore();
      }
    }

    // 6. Working poses (tiptoe / stand / kneel) + seamless IK upper arms
    if (w.work > 0.004) {
      drawWorkSprite("stand", w.stand, by);
      drawWorkSprite("tiptoe", w.tiptoe, by);
      drawWorkSprite("kneel", w.kneel, by);

      ctx.save();
      ctx.globalAlpha = w.work;
      drawLimb(ctx, leftIK.shoulder, leftIK.elbow, 14.5, 11.8);
      drawShoulderBlend(ctx, leftIK.shoulder, true);

      drawLimb(ctx, rightIK.shoulder, rightIK.elbow, 14.5, 11.8);
      drawShoulderBlend(ctx, rightIK.shoulder, false);
      ctx.restore();
    }
  }

  /* Draw Left Near-Glass Forearm (elbow -> wrist) + Hand + Microfiber Cleaning Rag. */
  function drawLeftArmAndRag(ctx, ik, press) {
    drawLimb(ctx, ik.elbow, ik.wrist, 11.8, 9.6);

    const ang = Math.atan2(ik.wrist.y - ik.elbow.y, ik.wrist.x - ik.elbow.x);

    ctx.save();
    ctx.translate(ik.wrist.x, ik.wrist.y);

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

    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = skinGrad(ctx, -18, -16, 20, 16);
    ctx.beginPath();
    ctx.ellipse(-5, 0, 16, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.rotate(ang * 0.35 + 0.25);
    const sc = 0.88 + press * 0.16;
    ctx.scale(sc, sc);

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

    ctx.fillStyle = skinGrad(ctx, -20, -34, 14, -14);
    ctx.beginPath();
    ctx.ellipse(-10, -24, 8, 4.8, 0.25, 0, Math.PI * 2);
    ctx.ellipse(6, -25, 7.6, 4.5, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  /* Draw Right Near-Glass Forearm (elbow -> wrist) + Hand + Thick Black Chisel-Tip Marker. */
  function drawRightArmAndMarker(ctx, ik, nibPt, press) {
    drawLimb(ctx, ik.elbow, ik.wrist, 11.8, 9.6);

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

    ctx.fillStyle = skinGrad(ctx, -64, -18, -22, 20);
    ctx.beginPath();
    ctx.ellipse(-40, 4, 18, 13, 0.15, 0, Math.PI * 2);
    ctx.fill();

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

    ctx.fillStyle = skinGrad(ctx, -60, -20, -20, 12);
    ctx.beginPath();
    ctx.ellipse(-36, -9.5, 15, 5.5, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-43, 8.5, 13.5, 6, -0.22, 0, Math.PI * 2);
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

    ctx.strokeStyle = "rgba(65, 74, 88, " + (sm.alpha * 0.13).toFixed(3) + ")";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(p0.x + p0.px * 12, p0.y + p0.py * 12);
    ctx.lineTo(p1.x - p1.px * 10, p1.y - p1.py * 10);
    ctx.stroke();
    ctx.restore();
  }

  function buildGrainCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(size, size);
    const d = img.data;
    let seed = 133791;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = 215 + ((seed >>> 24) & 31);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = Math.min(255, v + 3);
      d[i + 3] = 28 + ((seed >>> 18) & 22);
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function buildBezelCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    const scale = size / 1000;
    ctx.scale(scale, scale);

    ctx.save();
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
    ctx.clip();

    const rim = ctx.createRadialGradient(490, 488, R_GLASS - 26, 500, 500, R_GLASS + 6);
    rim.addColorStop(0, "rgba(0, 0, 0, 0)");
    rim.addColorStop(0.76, "rgba(20, 26, 36, 0.06)");
    rim.addColorStop(1, "rgba(15, 20, 30, 0.34)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, 1000, 1000);

    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0;
      const quarter = i % 15 === 0;
      const rad = (i * 6 - 90) * DEG;
      const dx = Math.cos(rad), dy = Math.sin(rad);
      const rOuter = 432;
      const rInner = quarter ? 390 : major ? 398 : 417;
      const lw = quarter ? 8.5 : major ? 6.2 : 2.6;

      ctx.strokeStyle = "rgba(15, 18, 26, 0.16)";
      ctx.lineWidth = lw;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(500 + dx * rInner + 1.6, 500 + dy * rInner + 2.2);
      ctx.lineTo(500 + dx * rOuter + 1.6, 500 + dy * rOuter + 2.2);
      ctx.stroke();

      ctx.strokeStyle = major ? "rgba(22, 26, 34, 0.86)" : "rgba(28, 33, 42, 0.44)";
      ctx.beginPath();
      ctx.moveTo(500 + dx * rInner, 500 + dy * rInner);
      ctx.lineTo(500 + dx * rOuter, 500 + dy * rOuter);
      ctx.stroke();
    }
    ctx.restore();

    const bezGrad = ctx.createLinearGradient(120, 120, 880, 880);
    bezGrad.addColorStop(0, "#eef1f5");
    bezGrad.addColorStop(0.28, "#c7cdd6");
    bezGrad.addColorStop(0.55, "#8b93a0");
    bezGrad.addColorStop(0.82, "#59616e");
    bezGrad.addColorStop(1, "#373d47");

    ctx.strokeStyle = bezGrad;
    ctx.lineWidth = R_BEZEL - R_GLASS;
    ctx.beginPath();
    ctx.arc(500, 500, (R_BEZEL + R_GLASS) * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    const outerChamfer = ctx.createLinearGradient(140, 140, 860, 860);
    outerChamfer.addColorStop(0, "rgba(255, 255, 255, 0.72)");
    outerChamfer.addColorStop(0.45, "rgba(255, 255, 255, 0.12)");
    outerChamfer.addColorStop(1, "rgba(0, 0, 0, 0.52)");
    ctx.strokeStyle = outerChamfer;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(500, 500, R_BEZEL - 1.5, 0, Math.PI * 2);
    ctx.stroke();

    const innerChamfer = ctx.createLinearGradient(160, 160, 840, 840);
    innerChamfer.addColorStop(0, "rgba(18, 22, 30, 0.56)");
    innerChamfer.addColorStop(0.5, "rgba(18, 22, 30, 0.16)");
    innerChamfer.addColorStop(1, "rgba(255, 255, 255, 0.55)");
    ctx.strokeStyle = innerChamfer;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(500, 500, R_GLASS + 1.5, 0, Math.PI * 2);
    ctx.stroke();

    return c;
  }

  /* ======================== FACE DEFINITION ======================== */

  const frostedMarker = {
    id: "frosted-marker",
    name: "Real Time Glass",
    tag: "Kinetic · Frosted Glass",
    bg: "#12151c",
    thumb: '<svg viewBox="0 0 120 120"><defs><radialGradient id="fg_t" cx="38%" cy="32%" r="70%"><stop offset="0%" stop-color="#f7f4ec"/><stop offset="65%" stop-color="#dfd9cd"/><stop offset="100%" stop-color="#b6afa4"/></radialGradient><filter id="fg_b"><feGaussianBlur stdDeviation="1.9"/></filter></defs><circle cx="60" cy="60" r="54" fill="url(#fg_t)" stroke="#7a8290" stroke-width="5"/><g filter="url(#fg_b)" opacity="0.88"><circle cx="58" cy="34" r="9" fill="#d89c74"/><path d="M47 46 C47 41 69 41 69 46 L68 62 L48 62 Z" fill="#e84a3f"/><path d="M48 70 L68 70 L70 84 L46 84 Z" fill="#e84a3f"/><path d="M68 49 Q80 42 86 35" stroke="#d89c74" stroke-width="4.5" stroke-linecap="round" fill="none"/></g><circle cx="60" cy="60" r="50" fill="#f7f9fc" opacity="0.16"/><line x1="60" y1="60" x2="43" y2="45" stroke="#171a22" stroke-width="5" stroke-linecap="round"/><line x1="60" y1="60" x2="87" y2="33" stroke="#171a22" stroke-width="3.6" stroke-linecap="round"/><circle cx="60" cy="60" r="2.6" fill="#171a22"/></svg>',

    getMinutePlan,

    mount(host) {
      preloadSprites();
      host.innerHTML = "";
      this.host = host;
      const c = document.createElement("canvas");
      c.style.cssText = "display:block;flex:0 0 auto;";
      host.appendChild(c);
      this.canvas = c;
      this.ctx = c.getContext("2d");
      this.bodyBuf = document.createElement("canvas");
      this.nearBuf = document.createElement("canvas");
      this.grainBuf = null;
      this.bezelBuf = null;
      this.size = 0;
      this.cssSize = 0;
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

      const { shL, shR } = computeWorkingShoulders(st);
      const gripOffset = { x: 24, y: 34 };
      const rightWristTgt = {
        x: st.rightTarget.x + gripOffset.x,
        y: st.rightTarget.y + gripOffset.y,
      };

      const L1 = 134, L2 = 130;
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
      bgGrad.addColorStop(0.52, "#e8e3d8");
      bgGrad.addColorStop(1, "#c8c1b6");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, 1000, 1000);

      const winGrad = ctx.createLinearGradient(80, 60, 680, 680);
      winGrad.addColorStop(0, "rgba(255, 252, 244, 0.42)");
      winGrad.addColorStop(0.5, "rgba(255, 252, 244, 0.0)");
      winGrad.addColorStop(1, "rgba(40, 45, 58, 0.10)");
      ctx.fillStyle = winGrad;
      ctx.fillRect(0, 0, 1000, 1000);

      // ---- LAYER 2: Persistent Stool + Realistic Photographic Woman behind frosted glass ----
      bctx.clearRect(0, 0, size, size);
      bctx.save();
      bctx.scale(scale, scale);
      drawPhotoBody(bctx, st, leftIK, rightIK);
      bctx.restore();

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = "blur(" + (3.4 * scale).toFixed(1) + "px)";
      ctx.drawImage(this.bodyBuf, 0, 0);
      ctx.restore();

      // ---- LAYER 3: Reaching Forearms, Hands, Rag & Marker (depth-dependent frost clarity!) ----
      if (st.weights.work > 0.01) {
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

          const blurPx = lerp(3.2, 0.9, arm.press) * scale;
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = st.weights.work;
          ctx.filter = "blur(" + blurPx.toFixed(1) + "px)";
          ctx.drawImage(this.nearBuf, 0, 0);
          ctx.restore();
        }
      }

      // ---- LAYER 4: Frosted Glass Surface (translucent milky veil + acid-etched grain + sheen) ----
      ctx.fillStyle = "rgba(246, 248, 252, 0.16)";
      ctx.fillRect(0, 0, 1000, 1000);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.24;
      ctx.drawImage(this.grainBuf, 0, 0);
      ctx.restore();

      const sheen = ctx.createLinearGradient(120, 80, 760, 720);
      sheen.addColorStop(0, "rgba(255, 255, 255, 0.22)");
      sheen.addColorStop(0.28, "rgba(255, 255, 255, 0.07)");
      sheen.addColorStop(0.55, "rgba(255, 255, 255, 0.0)");
      sheen.addColorStop(1, "rgba(18, 24, 38, 0.05)");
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
      this.host = null;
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
