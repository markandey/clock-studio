/* Face 13: Real Time Glass — Photorealistic Frosted-Glass Marker Clock (v4)
   Upgrades:
   1. Photographic IK upper arms, forearms, rag-gripping left hand & marker-gripping right hand
   2. Zero crossfade ghosting (single-body pose switching with GSAP vertical anticipation + head/gaze tracking)
   3. Video-driven 18-frame WebP sprite sheets for sitting (0px locked stool), walking, and carrying the stool
   4. Lively human habits (seeded 2-flick marker shake before drawing, stepping up onto Center stool near 12 o'clock)
   5. Enclosed cylindrical studio room with flat perspective floor, grounded contact shadows,
      Dawn/Day/Golden Hour/Night studio lighting + warm night lamp cone, and glass contact proximity shadows.
*/
(function () {
  const R_BEZEL = 482;
  const R_GLASS = 446;
  const FLOOR_HORIZON_Y = 816; // wall-to-floor seam inside 1000x1000 dial
  const FLOOR_Y = 916;         // standing / walking feet grounded on flat floor plane
  const WALK_STRIDE_PX = 670;  // measured ground travel per full 18-frame walk cycle
  const CARRY_STRIDE_PX = 740; // measured ground travel per full 18-frame carry cycle
  const STOOL_EMPTY_Y = 876;   // slightly recessed empty stool grounded on flat floor
  const STOOL_ACTIVE_Y = 900;  // stool Y when seated or stepping onto it
  const STOOL_SLOTS = [360, 500, 640]; // Left, Center, Right inside circular glass
  const DEG = Math.PI / 180;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpPt = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

  // Use locally bundled GSAP 3.12.7 easing curves for physically weighted human motion
  const hasGSAP = typeof window !== "undefined" && !!window.gsap;
  const fallbackEaseInOut = (t) => {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  };
  const easePower2 = hasGSAP ? window.gsap.parseEase("power2.inOut") : fallbackEaseInOut;
  const easePower3Out = hasGSAP ? window.gsap.parseEase("power3.out") : (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const easePower2Out = hasGSAP ? window.gsap.parseEase("power2.out") : (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 2);
  const easeBackOut = hasGSAP ? window.gsap.parseEase("back.out(1.7)") : easePower3Out;

  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOut = (t) => easePower2(clamp(t, 0, 1));

  /* ======================== PHOTOGRAPHIC SPRITE & SHEET MANIFEST ======================== */
  const SPRITES = {
    stand: {
      src: "./assets/frosted/stand.webp",
      w: 196.6, h: 776.0,
      shL: [0.1312, 0.2163], shR: [0.8546, 0.2163],
      headCut: 0.175,
      img: null, ready: false,
    },
    tiptoe: {
      src: "./assets/frosted/tiptoe.webp",
      w: 197.4, h: 814.0,
      shL: [0.1303, 0.2084], shR: [0.8506, 0.2084],
      headCut: 0.168,
      img: null, ready: false,
    },
    kneel: {
      src: "./assets/frosted/kneel.webp",
      w: 196.0, h: 575.0,
      shL: [0.1254, 0.2870], shR: [0.8601, 0.2870],
      headCut: 0.235,
      img: null, ready: false,
    },
    stool: {
      src: "./assets/frosted/stool.webp",
      w: 194.0, h: 282.0,
      img: null, ready: false,
    },
    // Video-driven 18-frame WebP sprite sheets
    sheetSit: {
      src: "./assets/frosted/sheet-sit.webp",
      frames: 18, fw: 145, fh: 480,
      w: 222.0, h: 735.0,
      img: null, ready: false,
    },
    sheetWalk: {
      src: "./assets/frosted/sheet-walk.webp",
      frames: 18, fw: 177, fh: 480,
      w: 286.0, h: 776.0,
      img: null, ready: false,
    },
    sheetCarry: {
      src: "./assets/frosted/sheet-carry.webp",
      frames: 18, fw: 232, fh: 480,
      w: 375.0, h: 776.0,
      img: null, ready: false,
    },
    // Photographic IK arm & hand sprites
    armUpper: {
      src: "./assets/frosted/arm-upper.webp",
      w: 260, h: 126,
      img: null, ready: false,
    },
    armFore: {
      src: "./assets/frosted/arm-forearm.webp",
      w: 260, h: 97,
      img: null, ready: false,
    },
    handRag: {
      src: "./assets/frosted/hand-rag.webp",
      w: 240, h: 439,
      wristU: 0.604, wristV: 0.94,
      ragU: 0.50, ragV: 0.44,
      img: null, ready: false,
    },
    handMarker: {
      src: "./assets/frosted/hand-marker.webp",
      w: 260, h: 228,
      nibU: 0.0077, nibV: 0.0482,
      wristU: 0.587, wristV: 0.86,
      img: null, ready: false,
    },
    // 10 distinct photographic yoga poses for between-minute relaxation
    yoga01: {
      src: "./assets/frosted/yoga-01.webp",
      name: "Tree Pose",
      w: 283.3, h: 825.0,
      shRx: 78, shRy: 16, shAlpha: 0.80, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga02: {
      src: "./assets/frosted/yoga-02.webp",
      name: "Warrior II",
      w: 640.0, h: 560.0,
      shRx: 215, shRy: 20, shAlpha: 0.78, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga03: {
      src: "./assets/frosted/yoga-03.webp",
      name: "Triangle Pose",
      w: 482.9, h: 740.0,
      shRx: 185, shRy: 19, shAlpha: 0.78, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga04: {
      src: "./assets/frosted/yoga-04.webp",
      name: "Dancer's Pose",
      w: 587.7, h: 770.0,
      shRx: 82, shRy: 16, shAlpha: 0.78, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga05: {
      src: "./assets/frosted/yoga-05.webp",
      name: "Overhead Mountain Stretch",
      w: 164.7, h: 840.0,
      shRx: 72, shRy: 15, shAlpha: 0.82, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga06: {
      src: "./assets/frosted/yoga-06.webp",
      name: "Crescent Lunge",
      w: 430.3, h: 735.0,
      shRx: 155, shRy: 18, shAlpha: 0.80, floorOffY: 0, flipRight: false,
      img: null, ready: false,
    },
    yoga07: {
      src: "./assets/frosted/yoga-07.webp",
      name: "Lotus Meditation",
      w: 381.2, h: 445.0,
      shRx: 155, shRy: 22, shAlpha: 0.88, floorOffY: 2, flipRight: false,
      img: null, ready: false,
    },
    yoga08: {
      src: "./assets/frosted/yoga-08.webp",
      name: "Seated Side Bend",
      w: 545.6, h: 420.0,
      shRx: 205, shRy: 22, shAlpha: 0.86, floorOffY: 2, flipRight: true,
      img: null, ready: false,
    },
    yoga09: {
      src: "./assets/frosted/yoga-09.webp",
      name: "Chair Pose",
      w: 436.2, h: 695.0,
      shRx: 96, shRy: 17, shAlpha: 0.82, floorOffY: 0, flipRight: true,
      img: null, ready: false,
    },
    yoga10: {
      src: "./assets/frosted/yoga-10.webp",
      name: "Side Plank",
      w: 529.2, h: 525.0,
      shRx: 205, shRy: 20, shAlpha: 0.82, floorOffY: 2, flipRight: true,
      img: null, ready: false,
    },
  };

  // Per-pose fit so every limb stays inside the circular glass (r 446) with margin,
  // and clear of the wooden stool: scale about the floor contact, shift away from the stool.
  const YOGA_FIT = {
    yoga01: { s: 0.94, away: 0,  lift: 4 },
    yoga02: { s: 0.84, away: 10, lift: 10 },
    yoga03: { s: 0.86, away: 8,  lift: 8 },
    yoga04: { s: 0.86, away: 6,  lift: 6 },
    yoga05: { s: 0.95, away: 0,  lift: 2 },
    yoga06: { s: 0.86, away: 8,  lift: 8 },
    yoga07: { s: 0.90, away: 10, lift: 8 },
    yoga08: { s: 0.84, away: 14, lift: 10 },
    yoga09: { s: 0.90, away: 6,  lift: 6 },
    yoga10: { s: 0.84, away: 14, lift: 10 },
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
  /* ======================== OUTFIT / MODEL SWITCHER ======================== */
  // Sporty (default) lives in ./assets/frosted/. Each alternate outfit folder holds the same 20 WebP
  // sprites (stool.webp stays shared). Per-outfit stand/tiptoe/kneel geometry comes from each outfit's
  // meta.json (w/h keep flared skirts un-squished; shL/shR anchor the IK arms on the shoulder caps).
  // Yoga display sizes are derived from the source frames so every pose keeps its true aspect ratio
  // and a consistent body scale (standing figure ~800 units tall).
  const OUTFIT_STORE_KEY = "clockStudio.frostedOutfit";
  const OUTFIT_FILE = {"stand": "stand", "tiptoe": "tiptoe", "kneel": "kneel", "sheetSit": "sheet-sit", "sheetWalk": "sheet-walk", "sheetCarry": "sheet-carry", "armUpper": "arm-upper", "armFore": "arm-forearm", "handRag": "hand-rag", "handMarker": "hand-marker", "yoga01": "yoga-01", "yoga02": "yoga-02", "yoga03": "yoga-03", "yoga04": "yoga-04", "yoga05": "yoga-05", "yoga06": "yoga-06", "yoga07": "yoga-07", "yoga08": "yoga-08", "yoga09": "yoga-09", "yoga10": "yoga-10"};
  const OUTFIT_LABELS = { sporty: "Sporty", dress: "Western Dress", indian: "Indian Traditional", bikini: "Bikini" };
  const OUTFIT_META = {
    sporty: null,
    dress: {"stand":{"w":207.7,"h":776.0,"shL":[0.21,0.215],"shR":[0.8114,0.215],"headCut":0.175},"tiptoe":{"w":225.0,"h":814.0,"shL":[0.1789,0.2197],"shR":[0.7825,0.2197],"headCut":0.168},"kneel":{"w":209.7,"h":575.0,"shL":[0.2113,0.2609],"shR":[0.8065,0.2609],"headCut":0.235},"yoga01":{"w":247.4,"h":800.0},"yoga02":{"w":927.8,"h":800.0},"yoga03":{"w":516.6,"h":800.0},"yoga04":{"w":644.7,"h":800.0},"yoga05":{"w":177.9,"h":789.7},"yoga06":{"w":459.1,"h":547.5},"yoga07":{"w":345.5,"h":397.1},"yoga08":{"w":289.2,"h":470.6},"yoga09":{"w":459.1,"h":688.7},"yoga10":{"w":290.4,"h":687.5}},
    indian: {"stand":{"w":267.0,"h":776.0,"shL":[0.264,0.203],"shR":[0.7107,0.203],"headCut":0.175},"tiptoe":{"w":295.7,"h":814.0,"shL":[0.2748,0.2223],"shR":[0.6832,0.2223],"headCut":0.168},"kneel":{"w":233.4,"h":575.0,"shL":[0.2881,0.2604],"shR":[0.7262,0.2604],"headCut":0.235},"yoga01":{"w":297.1,"h":760.7},"yoga02":{"w":462.4,"h":530.6},"yoga03":{"w":462.4,"h":602.3},"yoga04":{"w":441.6,"h":711.0},"yoga05":{"w":235.8,"h":802.3},"yoga06":{"w":293.6,"h":772.3},"yoga07":{"w":314.5,"h":390.8},"yoga08":{"w":248.6,"h":581.5},"yoga09":{"w":462.4,"h":741.0},"yoga10":{"w":307.5,"h":758.4}},
    bikini: {"stand":{"w":194.0,"h":776.0,"shL":[0.2105,0.2379],"shR":[0.8,0.2379],"headCut":0.175},"tiptoe":{"w":202.3,"h":814.0,"shL":[0.1896,0.2306],"shR":[0.7695,0.2306],"headCut":0.168},"kneel":{"w":202.1,"h":575.0,"shL":[0.2649,0.2869],"shR":[0.8065,0.2869],"headCut":0.235},"yoga01":{"w":296.3,"h":807.7},"yoga02":{"w":439.0,"h":582.7},"yoga03":{"w":426.9,"h":601.4},"yoga04":{"w":296.3,"h":770.4},"yoga05":{"w":439.0,"h":770.4},"yoga06":{"w":221.7,"h":704.5},"yoga07":{"w":395.1,"h":412.6},"yoga08":{"w":329.2,"h":431.3},"yoga09":{"w":439.0,"h":711.1},"yoga10":{"w":266.7,"h":805.5}},
  };
  const OUTFIT_KEYS = Object.keys(OUTFIT_FILE);
  // Snapshot of the sporty geometry so switching back restores the exact original values.
  const SPORTY_META = {};
  for (const k of OUTFIT_KEYS) {
    const sp = SPRITES[k];
    SPORTY_META[k] = { w: sp.w, h: sp.h };
    if (sp.shL) { SPORTY_META[k].shL = sp.shL.slice(); SPORTY_META[k].shR = sp.shR.slice(); SPORTY_META[k].headCut = sp.headCut; }
    if (sp.shRx != null) SPORTY_META[k].shRx = sp.shRx;
  }
  function outfitDir(id) { return id === "sporty" ? "./assets/frosted/" : "./assets/frosted/outfits/" + id + "/"; }
  function readStoredOutfit() {
    try { const v = localStorage.getItem(OUTFIT_STORE_KEY); return v && OUTFIT_LABELS[v] ? v : "sporty"; } catch (e) { return "sporty"; }
  }
  let currentOutfit = "sporty";
  let outfitLoadToken = 0;
  const outfitCache = {}; // id -> { imgs, promise }

  function applyOutfit(id, imgs) {
    const meta = id === "sporty" ? SPORTY_META : OUTFIT_META[id];
    for (const k of OUTFIT_KEYS) {
      const sp = SPRITES[k];
      sp.src = outfitDir(id) + OUTFIT_FILE[k] + ".webp";
      sp.img = imgs[k];
      sp.ready = !!(imgs[k] && imgs[k].complete && imgs[k].naturalWidth);
      const m = meta[k];
      if (!m) continue;
      if (k.indexOf("yoga") === 0) {
        sp.shRx = id === "sporty" ? m.shRx : Math.round(SPORTY_META[k].shRx * (m.w / SPORTY_META[k].w) * 10) / 10;
      }
      sp.w = m.w; sp.h = m.h;
      if (m.shL) { sp.shL = m.shL.slice(); sp.shR = m.shR.slice(); sp.headCut = m.headCut; }
    }
    currentOutfit = id;
    WORK_STANCE_CACHE.fill(null);
    scheduleOutfit = null; // schedule is (re)built lazily on next lookup if it was built for another outfit
    try { window.dispatchEvent(new CustomEvent("clockstudio:outfit", { detail: { outfit: id } })); } catch (e) {}
  }

  function loadOutfitImages(id) {
    if (outfitCache[id]) return outfitCache[id];
    const imgs = {};
    const pending = [];
    for (const k of OUTFIT_KEYS) {
      const im = new Image();
      im.decoding = "async";
      pending.push(new Promise((resolve) => {
        im.onload = () => { const done = () => resolve(true); if (im.decode) im.decode().then(done, done); else done(); };
        im.onerror = () => resolve(false);
      }));
      im.src = outfitDir(id) + OUTFIT_FILE[k] + ".webp";
      imgs[k] = im;
    }
    const entry = { imgs, promise: Promise.all(pending).then((oks) => oks.every(Boolean)) };
    outfitCache[id] = entry;
    entry.promise.then((ok) => { if (!ok) delete outfitCache[id]; });
    return entry;
  }

  // Swap only after every sprite of the new outfit is decoded, so the current outfit keeps
  // rendering meanwhile (no blank frames / flicker). Resolves with the active outfit id.
  function setFrostedOutfit(id, persist) {
    id = String(id || "").toLowerCase();
    if (!OUTFIT_LABELS[id]) return Promise.resolve(currentOutfit);
    if (persist !== false) { try { localStorage.setItem(OUTFIT_STORE_KEY, id); } catch (e) {} }
    const token = ++outfitLoadToken;
    if (id === currentOutfit) return Promise.resolve(currentOutfit);
    const entry = loadOutfitImages(id);
    return entry.promise.then((ok) => {
      if (token !== outfitLoadToken) return currentOutfit;
      if (!ok) { console.warn("Outfit failed to load:", id); return currentOutfit; }
      applyOutfit(id, entry.imgs);
      return currentOutfit;
    });
  }
  function getFrostedOutfit() { return currentOutfit; }
  function outfitReady() {
    return OUTFIT_KEYS.every((k) => SPRITES[k].ready);
  }

  // Restore saved outfit on startup (sporty stays on screen until the saved outfit is decoded).

  preloadSprites();
  if (readStoredOutfit() !== "sporty") setFrostedOutfit(readStoredOutfit(), false);

  /* ======================== DETERMINISTIC PER-MINUTE BEHAVIOR SCHEDULE ======================== */
  function hash32(n) {
    let x = (n + 0x9e3779b9) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  }

  const YOGA_KEYS = [
    "yoga01", "yoga02", "yoga03", "yoga04", "yoga05",
    "yoga06", "yoga07", "yoga08", "yoga09", "yoga10",
  ];
  // Alternating standing / floor / athletic sequence so all 10 poses appear regularly across the hour
  const YOGA_ORDER = [0, 6, 1, 7, 2, 8, 3, 9, 4, 5];

  const DAY_SCHEDULE = new Array(1440);
  let scheduleOutfit = "sporty";
  function buildDaySchedule() {
    let curSlot = 1; // start day with stool at Center (500)
    let yogaSeq = 0;
    scheduleOutfit = currentOutfit;
    for (let k = 0; k < 1440; k++) {
      const rMode = (hash32(k * 17 + 31) % 1000) / 1000;
      const mode = rMode < 0.30 ? "yoga" : rMode < 0.60 ? "sit" : rMode < 0.85 ? "walk" : "move";
      const startSlot = curSlot;
      let endSlot = curSlot;
      if (mode === "move") {
        const step = 1 + (hash32(k * 53 + 7) % 2);
        endSlot = (curSlot + step) % STOOL_SLOTS.length;
        curSlot = endSlot;
      }
      const dirSign = (hash32(k * 29 + 11) & 1) ? 1 : -1;
      const wp1 = 500 + dirSign * (135 + (hash32(k * 41 + 3) % 45));
      const wp2 = 500 - dirSign * (125 + (hash32(k * 67 + 5) % 50));
      const wp3 = 500 + dirSign * (35 + (hash32(k * 89 + 13) % 55));

      // ~35% of minutes perform a quick 2-flick marker shake right before drawing
      const shakeMarker = (hash32(k * 73 + 19) % 100) < 35;

      // Pick next yoga pose & open floor spot away from the persistent wooden stool
      const yogaKey = YOGA_KEYS[YOGA_ORDER[yogaSeq % YOGA_ORDER.length]];
      if (mode === "yoga") yogaSeq++;
      const spY = SPRITES[yogaKey];
      const stoolPos = STOOL_SLOTS[startSlot];
      let rawYogaX;
      if (stoolPos < 450) {
        rawYogaX = 590; // stool on Left -> yoga on Center-Right
      } else if (stoolPos > 550) {
        rawYogaX = 410; // stool on Right -> yoga on Center-Left
      } else {
        rawYogaX = dirSign > 0 ? 660 : 340; // stool at Center -> yoga on Left or Right
      }
      // Keep entire yoga pose cleanly inside the circular glass bezel
      const halfW = spY.w * 0.5;
      const minX = Math.max(220, 88 + halfW);
      const maxX = Math.min(780, 912 - halfW);
      const yogaX = clamp(rawYogaX, minX, maxX);

      DAY_SCHEDULE[k] = {
        mode,
        startSlot,
        endSlot,
        stoolXStart: STOOL_SLOTS[startSlot],
        stoolXEnd: STOOL_SLOTS[endSlot],
        walkWaypoints: [wp1, wp2, wp3],
        shakeMarker,
        yogaKey,
        yogaX,
      };
    }
  }

  buildDaySchedule();

  function getMinutePlan(h, m) {
    if (scheduleOutfit !== currentOutfit) { buildDaySchedule(); scheduleOutfit = currentOutfit; }
    const idx = (((h % 24) * 60 + (m % 60)) % 1440 + 1440) % 1440;
    return DAY_SCHEDULE[idx];
  }

  /* ======================== GSAP-DRIVEN WALKING TIMELINE (SCRUBBABLE) ======================== */
  let cachedWalkKey = "";
  let cachedWalkTl = null;
  const walkProxy = { x: 500, dist: 0, dir: 1, moving: 0 };

  function evalWalkTimeline(minuteKey, startX, waypoints, sec) {
    if (!hasGSAP) {
      const segs = [
        { t0: 2.2, t1: 14.0, a: startX, b: waypoints[0] },
        { t0: 14.0, t1: 17.0, a: waypoints[0], b: waypoints[0] },
        { t0: 17.0, t1: 30.0, a: waypoints[0], b: waypoints[1] },
        { t0: 30.0, t1: 33.0, a: waypoints[1], b: waypoints[1] },
        { t0: 33.0, t1: 43.0, a: waypoints[1], b: waypoints[2] },
      ];
      let cum = 0;
      for (const s of segs) {
        const d = Math.abs(s.b - s.a);
        if (sec <= s.t1) {
          const p = clamp((sec - s.t0) / Math.max(0.01, s.t1 - s.t0), 0, 1);
          const ep = easeInOut(p);
          const moving = d > 4 && p > 0.02 && p < 0.98 ? Math.sin(p * Math.PI) : 0;
          return {
            x: lerp(s.a, s.b, ep),
            dist: cum + d * ep,
            dir: s.b >= s.a ? 1 : -1,
            moving,
          };
        }
        cum += d;
      }
      return { x: waypoints[2], dist: cum, dir: 1, moving: 0 };
    }

    if (cachedWalkKey !== minuteKey || !cachedWalkTl) {
      cachedWalkKey = minuteKey;
      const tl = window.gsap.timeline({ paused: true });
      const pts = [startX, waypoints[0], waypoints[1], waypoints[2]];
      const times = [
        { start: 2.2, dur: 11.4, pause: 2.8 },
        { start: 16.4, dur: 13.0, pause: 2.8 },
        { start: 32.2, dur: 10.6, pause: 0.4 },
      ];
      let cumDist = 0;
      tl.set(walkProxy, { x: startX, dist: 0, dir: pts[1] >= pts[0] ? 1 : -1, moving: 0 }, 0);

      for (let i = 0; i < 3; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const d = Math.abs(b - a);
        const dir = b >= a ? 1 : -1;
        const { start, dur } = times[i];
        tl.set(walkProxy, { dir }, start);
        tl.to(walkProxy, { x: b, dist: cumDist + d, duration: dur, ease: "sine.inOut" }, start);
        tl.to(walkProxy, { moving: 1, duration: 0.7, ease: "power2.out" }, start);
        tl.to(walkProxy, { moving: 0, duration: 0.8, ease: "power2.in" }, start + dur - 0.8);
        cumDist += d;
      }
      cachedWalkTl = tl;
    }

    cachedWalkTl.time(clamp(sec, 0, 44), false);
    return {
      x: walkProxy.x,
      dist: walkProxy.dist,
      dir: walkProxy.dir,
      moving: walkProxy.moving,
    };
  }

  /* ======================== HAND GEOMETRY & 2-BONE ARM IK ======================== */
  function handPoint(angleDeg, u, len, seed) {
    const rad = (angleDeg - 90) * DEG;
    const dx = Math.cos(rad);
    const dy = Math.sin(rad);
    const px = -dy;
    const py = dx;
    const r = u * len;
    const wobble =
      (Math.sin(u * Math.PI * 2.4 + seed) * 2.4 +
        Math.sin(u * Math.PI * 5.1 + seed * 1.7) * 1.1) *
      Math.sin(u * Math.PI);
    return {
      x: 500 + dx * r + px * wobble,
      y: 500 + dy * r + py * wobble,
      dx, dy, px, py,
    };
  }

  function solveIK(sh, target, L1, L2, side) {
    const vx = target.x - sh.x;
    const vy = target.y - sh.y;
    const rawD = Math.hypot(vx, vy) || 1;
    const minD = Math.abs(L1 - L2) + 12;
    const maxD = L1 + L2 - 4;
    const d = clamp(rawD, minD, maxD);
    const baseAngle = Math.atan2(vy, vx);
    const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const a = Math.acos(cosA);

    const e1 = { x: sh.x + Math.cos(baseAngle + a) * L1, y: sh.y + Math.sin(baseAngle + a) * L1 };
    const e2 = { x: sh.x + Math.cos(baseAngle - a) * L1, y: sh.y + Math.sin(baseAngle - a) * L1 };

    const score = (e) => (e.x - sh.x) * side * 1.85 + (e.y - sh.y) * 2.55;
    const elbow = score(e1) >= score(e2) ? e1 : e2;

    const wrist = rawD > maxD
      ? { x: sh.x + (vx / rawD) * maxD, y: sh.y + (vy / rawD) * maxD }
      : { x: target.x, y: target.y };

    return { shoulder: sh, elbow, wrist };
  }

  /* ======================== SINGLE-POSE SELECTION (ZERO GHOSTING) ======================== */
  function workingPostureForY(zoneY) {
    if (zoneY < 305) return "tiptoe";
    if (zoneY > 625) return "kneel";
    return "stand";
  }

  // Smooth GSAP vertical anticipation + brief motion blur across pose threshold crossings
  function workingTransitionEffect(zoneY) {
    // Near tiptoe threshold (305) or kneel threshold (625)
    const dTip = Math.abs(zoneY - 305);
    const dKneel = Math.abs(zoneY - 625);
    const d = Math.min(dTip, dKneel);
    if (d >= 26) return { scaleY: 1, offsetY: 0, blur: 0 };
    const p = 1 - d / 26; // 0..1 peaking at exact swap point
    const eased = easePower2Out(p);
    return {
      scaleY: 1 - 0.032 * eased,
      offsetY: 8 * eased,
      blur: 1.5 * eased,
    };
  }

  /* ======================== TIME-OF-DAY STUDIO PALETTE ======================== */
  function lerpRGB(a, b, t) {
    return [
      Math.round(lerp(a[0], b[0], t)),
      Math.round(lerp(a[1], b[1], t)),
      Math.round(lerp(a[2], b[2], t)),
    ];
  }
  function rgbStr(c, alpha) {
    return alpha === undefined
      ? "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"
      : "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + alpha.toFixed(3) + ")";
  }

  const TOD_STOPS = [
    // Night (00:00)
    {
      hr: 0.0,
      wallEdge: [42, 47, 62],
      wallMid: [66, 72, 90],
      floorNear: [52, 56, 70],
      floorFar: [34, 38, 49],
      seam: [16, 18, 26],
      sunAlpha: 0.0,
      sunColor: [255, 210, 150],
      lampAlpha: 0.36,
      bodyTint: [28, 36, 58],
      bodyTintA: 0.28,
    },
    // Late Night (04:45)
    {
      hr: 4.75,
      wallEdge: [46, 51, 66],
      wallMid: [72, 78, 96],
      floorNear: [56, 60, 74],
      floorFar: [36, 40, 52],
      seam: [18, 20, 28],
      sunAlpha: 0.0,
      sunColor: [255, 210, 150],
      lampAlpha: 0.34,
      bodyTint: [30, 38, 60],
      bodyTintA: 0.26,
    },
    // Dawn (06:15) — soft cool-rose morning studio light
    {
      hr: 6.25,
      wallEdge: [184, 174, 182],
      wallMid: [236, 224, 224],
      floorNear: [212, 202, 204],
      floorFar: [176, 166, 172],
      seam: [120, 110, 118],
      sunAlpha: 0.24,
      sunColor: [255, 226, 220],
      lampAlpha: 0.04,
      bodyTint: [238, 205, 210],
      bodyTintA: 0.08,
    },
    // Day (08:30) — bright warm-neutral architectural daylight (matches reference image)
    {
      hr: 8.5,
      wallEdge: [194, 192, 187],
      wallMid: [237, 236, 232],
      floorNear: [217, 215, 210],
      floorFar: [184, 182, 177],
      seam: [132, 130, 125],
      sunAlpha: 0.26,
      sunColor: [255, 253, 248],
      lampAlpha: 0.0,
      bodyTint: [255, 252, 245],
      bodyTintA: 0.0,
    },
    // Afternoon Day (15:45)
    {
      hr: 15.75,
      wallEdge: [196, 192, 185],
      wallMid: [239, 236, 229],
      floorNear: [218, 214, 207],
      floorFar: [185, 181, 174],
      seam: [132, 128, 122],
      sunAlpha: 0.28,
      sunColor: [255, 250, 238],
      lampAlpha: 0.0,
      bodyTint: [255, 248, 235],
      bodyTintA: 0.02,
    },
    // Golden Hour (17:45) — rich warm amber-gold diagonal sunset glow
    {
      hr: 17.75,
      wallEdge: [176, 134, 98],
      wallMid: [244, 218, 184],
      floorNear: [216, 182, 146],
      floorFar: [164, 130, 98],
      seam: [110, 78, 54],
      sunAlpha: 0.44,
      sunColor: [255, 194, 112],
      lampAlpha: 0.05,
      bodyTint: [255, 172, 88],
      bodyTintA: 0.16,
    },
    // Dusk transition (19:30)
    {
      hr: 19.5,
      wallEdge: [76, 74, 92],
      wallMid: [116, 108, 124],
      floorNear: [86, 82, 96],
      floorFar: [56, 54, 68],
      seam: [28, 26, 36],
      sunAlpha: 0.08,
      sunColor: [255, 160, 110],
      lampAlpha: 0.24,
      bodyTint: [48, 48, 74],
      bodyTintA: 0.20,
    },
    // Night (20:30)
    {
      hr: 20.5,
      wallEdge: [42, 47, 62],
      wallMid: [66, 72, 90],
      floorNear: [52, 56, 70],
      floorFar: [34, 38, 49],
      seam: [16, 18, 26],
      sunAlpha: 0.0,
      sunColor: [255, 210, 150],
      lampAlpha: 0.36,
      bodyTint: [28, 36, 58],
      bodyTintA: 0.28,
    },
    // Wrap 24:00
    {
      hr: 24.0,
      wallEdge: [42, 47, 62],
      wallMid: [66, 72, 90],
      floorNear: [52, 56, 70],
      floorFar: [34, 38, 49],
      seam: [16, 18, 26],
      sunAlpha: 0.0,
      sunColor: [255, 210, 150],
      lampAlpha: 0.36,
      bodyTint: [28, 36, 58],
      bodyTintA: 0.28,
    },
  ];

  function getStudioPalette(dayHour) {
    const h = ((dayHour % 24) + 24) % 24;
    let a = TOD_STOPS[0];
    let b = TOD_STOPS[TOD_STOPS.length - 1];
    for (let i = 0; i < TOD_STOPS.length - 1; i++) {
      if (h >= TOD_STOPS[i].hr && h <= TOD_STOPS[i + 1].hr) {
        a = TOD_STOPS[i];
        b = TOD_STOPS[i + 1];
        break;
      }
    }
    const span = Math.max(0.001, b.hr - a.hr);
    const t = smoothstep(0, 1, (h - a.hr) / span);
    return {
      wallEdge: lerpRGB(a.wallEdge, b.wallEdge, t),
      wallMid: lerpRGB(a.wallMid, b.wallMid, t),
      floorNear: lerpRGB(a.floorNear, b.floorNear, t),
      floorFar: lerpRGB(a.floorFar, b.floorFar, t),
      seam: lerpRGB(a.seam, b.seam, t),
      sunAlpha: lerp(a.sunAlpha, b.sunAlpha, t),
      sunColor: lerpRGB(a.sunColor, b.sunColor, t),
      lampAlpha: lerp(a.lampAlpha, b.lampAlpha, t),
      bodyTint: lerpRGB(a.bodyTint, b.bodyTint, t),
      bodyTintA: lerp(a.bodyTintA, b.bodyTintA, t),
    };
  }

  /* ======================== PLANTED WORK STANCE (NO FOOT GLIDING) ======================== */
  // While erasing/drawing, her feet stay planted at ONE stance per stroke. The old code slid her whole
  // body sideways with idealLeanFor(target) as the rag/marker travelled along the hand. Now the stance is
  // fixed at the stroke's mid-reach and the difference is expressed as an upper-body lean (shear pivoted
  // at her planted feet), so her feet stay on exactly the same floor pixels.
  const WORK_STANCE_CACHE = new Array(1440).fill(null);
  const stanceLeanX = (tx, side) => clamp((tx - 500) * 0.68 - side * 66, -205, 205);

  function workStanceFor(idx) {
    idx = ((idx % 1440) + 1440) % 1440;
    if (WORK_STANCE_CACHE[idx]) return WORK_STANCE_CACHE[idx];
    const h24 = Math.floor(idx / 60);
    const m = idx % 60;
    const h = h24 % 12;
    if (scheduleOutfit !== currentOutfit) { buildDaySchedule(); scheduleOutfit = currentOutfit; }
    const plan = DAY_SCHEDULE[idx];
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
    const near12 = (m >= 56 || m <= 3) || (mNext >= 56 || mNext <= 3);
    const canStepOnStool = near12 && plan.stoolXEnd === 500;

    const midX = (ang, len, seed) => handPoint(ang, 0.5, len, seed).x;
    // minute-hand strokes: erase current minute hand (left-hand rag, side -1), draw next (right hand, side +1)
    const minErase = stanceLeanX(midX(mAngleCur, M_LEN, m * 2.3 + h * 7.1), -1);
    const minDraw = stanceLeanX(midX(mAngleNext, M_LEN, mNext * 2.3 + hNext * 7.1), 1);
    let minLean = (minErase + minDraw) * 0.5;
    let hourLean = minLean;
    if (updateHour) {
      const hourErase = stanceLeanX(midX(hAngleCur, H_LEN, h * 11 + hStepCur * 3.7), -1);
      const hourDraw = stanceLeanX(midX(hAngleNext, H_LEN, hNext * 11 + hStepNext * 3.7), 1);
      hourLean = (hourErase + hourDraw) * 0.5;
    }
    if (canStepOnStool) { minLean = 0; hourLean = 0; }
    // Hour-update minutes: if the hour-hand strokes and the minute-hand strokes want very different
    // standing spots, she takes real steps between them (handled in the timeline) instead of gliding.
    const split = updateHour && !canStepOnStool && Math.abs(hourLean - minLean) > 70;
    const res = {
      hourX: 500 + hourLean,
      minX: 500 + minLean,
      split,
      startX: 500 + (updateHour ? hourLean : minLean),
      // Non-split hour-update minutes keep ONE stance (the hour stance) the whole minute, so the
      // next minute must start there too.
      endX: 500 + (split ? minLean : (updateHour ? hourLean : minLean)),
    };
    WORK_STANCE_CACHE[idx] = res;
    return res;
  }

  /* ======================== SCENE STATE COMPUTATION ======================== */
  function computeSceneState(t) {
    const h24 = t.h % 24;
    const h = t.h % 12;
    const m = t.m;
    const sec = t.s + t.ms / 1000;
    const dayHour = h24 + m / 60 + sec / 3600;
    const contPhase = h24 * 3600 + m * 60 + sec;
    const plan = getMinutePlan(h24, m);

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

    const breath = Math.sin(contPhase * 1.3); // calm ~4.8s cycle

    // Upgrade 4b: Stool step-up when minute hand is near 12 o'clock AND stool is at Center (500)
    const near12 = (m >= 56 || m <= 3) || (mNext >= 56 || mNext <= 3);
    const canStepOnStool = near12 && plan.stoolXEnd === 500;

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
    // She begins each minute standing exactly where the previous minute's stroke left her planted.
    const workStance = workStanceFor(h24 * 60 + m);
    const prevWork = workStanceFor(h24 * 60 + m - 1);
    const startX = prevWork.endX;
    const startLeanY = startDrawLean.ly;
    let stepWalk = false; // true while she takes real steps between hour-hand and minute-hand stances

    const estShoulderY = (zY, onStool) => {
      if (onStool) return 212;
      const p = workingPostureForY(zY);
      return p === "tiptoe" ? 268 : p === "kneel" ? 506 : 308;
    };
    const idleLeftAt = (lx, ly, zY, onStool) => ({
      // resting left arm hangs close to her hip/side (was -86: rigid outward "chicken wing")
      x: 500 + lx - 58 + Math.sin(contPhase * 0.42) * 2.5,
      y: estShoulderY(zY, onStool) + 216 + ly + Math.cos(contPhase * 0.51) * 4,
    });
    const idleRightAt = (lx, ly, zY, onStool) => ({
      x: 500 + lx + 86 + Math.cos(contPhase * 0.38) * 4,
      y: estShoulderY(zY, onStool) + 214 + ly + Math.sin(contPhase * 0.47) * 4,
    });

    // Core character & persistent stool state
    let leanX = 0;
    let leanY = 0;
    let leftPress = 0;
    let rightPress = 0;
    let workZoneY = 480;

    // Single-body active pose ("sit" | "walk" | "carry" | "work") — ZERO crossfade ghosting!
    let activeMode = "work";
    let yogaKey = plan.yogaKey || "yoga01";
    let yogaFlip = false;
    let transitionBlur = 0;
    let transitionScaleY = 1.0;
    let transitionOffsetY = 0;

    // Walking & carrying kinematics
    let walkDir = 1;
    let walkDist = 0;
    let walkMoving = false;
    const isMovingP = (p, d) => d > 3 && p > 0.015 && p < 0.985;
    const returnDestX = workStance.startX; // planted stance for this minute's first stroke
    let carryLiftY = 0;
    let onStoolFrac = 0; // 0 = floor, 1 = standing on Center wooden stool

    // Persistent floor stool state
    let stoolX = plan.stoolXStart;
    let stoolFloorAlpha = 1.0;
    let stoolLiftY = 0;

    // Marker shake visual cue
    let markerShakeRot = 0;
    let upperShift = 0;

    let leftTarget = idleLeftAt(0, 0, 480, false);
    let rightTarget = idleRightAt(0, 0, 480, false);

    // Helper: smooth single-body transition cue around a midpoint (no dual-sprite alpha fade!)
    const applySwapTransition = (t0, t1, curSec, poseBefore, poseAfter) => {
      const p = clamp((curSec - t0) / Math.max(0.01, t1 - t0), 0, 1);
      const peak = Math.sin(p * Math.PI); // peaks at 0.5
      transitionScaleY = 1 - 0.045 * peak;
      transitionOffsetY = 12 * peak;
      transitionBlur = 1.6 * peak;
      return p < 0.5 ? poseBefore : poseAfter;
    };

    const minuteKey = h24 + ":" + m;

    // =========================================================================
    // PHASE A: 0.0 .. 44.0s — RANDOMIZED BETWEEN-MINUTE BEHAVIOR
    // =========================================================================
    if (sec < 44.0) {
      if (sec < 1.2) {
        smudge = {
          angle: mAngleCur, len: M_LEN, seed: mSeedCur,
          alpha: (1 - smoothstep(0, 1.2, sec)) * 0.42, prog: 1,
        };
      }

      if (plan.mode === "yoga") {
        stoolX = plan.stoolXStart;
        stoolFloorAlpha = 1.0;
        const yogaX = plan.yogaX;
        yogaKey = plan.yogaKey;
        const spY = SPRITES[yogaKey] || SPRITES.yoga01;
        yogaFlip = !!(spY.flipRight && yogaX > 515);

        const stepBackEnd = 3.5;
        const walkToEnd = 7.5;
        const enterYogaEnd = 8.05;
        const exitYogaStart = 39.95;
        const exitYogaEnd = 40.5;

        if (sec < stepBackEnd) {
          activeMode = sec < 2.95 ? "work" : applySwapTransition(2.95, stepBackEnd, sec, "work", "walk");
          const p = smoothstep(0, stepBackEnd, sec);
          leanX = startX - 500;
          leanY = lerp(startLeanY, 0, p);
          workZoneY = lerp(curMinZonePt.y, 460, p);
          rightTarget = lerpPt(curMinTip, idleRightAt(leanX, leanY, workZoneY, false), easeInOut(p));
          rightPress = (1 - smoothstep(0, 0.8, sec)) * 0.55;
          leftTarget = idleLeftAt(leanX, leanY, workZoneY, false);
          walkDir = yogaX >= startX ? 1 : -1;
        } else if (sec < walkToEnd) {
          activeMode = "walk";
          const p = clamp((sec - stepBackEnd) / (walkToEnd - stepBackEnd), 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(startX, yogaX, ep);
          leanX = curX - 500;
          walkDir = yogaX >= startX ? 1 : -1;
          walkDist = Math.abs(curX - startX);
          walkMoving = isMovingP(p, Math.abs(yogaX - startX));
        } else if (sec < enterYogaEnd) {
          activeMode = applySwapTransition(walkToEnd, enterYogaEnd, sec, "walk", "yoga");
          leanX = yogaX - 500;
          walkDir = yogaX >= startX ? 1 : -1;
          walkDist = Math.abs(yogaX - startX);
        } else if (sec < exitYogaStart) {
          activeMode = "yoga";
          leanX = yogaX - 500;
        } else if (sec < exitYogaEnd) {
          activeMode = applySwapTransition(exitYogaStart, exitYogaEnd, sec, "yoga", "walk");
          leanX = yogaX - 500;
          walkDir = (500 - yogaX) >= 0 ? 1 : -1;
        } else {
          activeMode = "walk";
          const destX = returnDestX;
          const p = clamp((sec - exitYogaEnd) / (44.0 - exitYogaEnd), 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(yogaX, destX, ep);
          leanX = curX - 500;
          walkDir = destX >= yogaX ? 1 : -1;
          walkDist = Math.abs(yogaX - startX) + Math.abs(curX - yogaX);
          walkMoving = isMovingP(p, Math.abs(destX - yogaX));
        }
      } else if (plan.mode === "sit") {
        stoolX = plan.stoolXStart;
        const walkStart = 1.6;
        const walkDur = clamp(Math.abs(stoolX - startX) / 88, 1.2, 4.4);
        const walkEnd = walkStart + walkDur;
        const sitDownEnd = walkEnd + 0.55;
        const standUpStart = 40.6;
        const standUpEnd = 41.15;

        if (sec < walkStart) {
          activeMode = sec < 1.15 ? "work" : applySwapTransition(1.15, walkStart, sec, "work", "walk");
          const p = smoothstep(0, walkStart, sec);
          leanX = startX - 500;
          leanY = lerp(startLeanY, 0, p);
          workZoneY = lerp(curMinZonePt.y, 460, p);
          rightTarget = lerpPt(curMinTip, idleRightAt(leanX, leanY, workZoneY, false), easeInOut(p));
          rightPress = (1 - smoothstep(0, 0.7, sec)) * 0.55;
          leftTarget = idleLeftAt(leanX, leanY, workZoneY, false);
          stoolFloorAlpha = 1.0;
          walkDir = stoolX >= startX ? 1 : -1;
        } else if (sec < walkEnd) {
          activeMode = "walk";
          const p = clamp((sec - walkStart) / walkDur, 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(startX, stoolX, ep);
          leanX = curX - 500;
          walkDir = stoolX >= startX ? 1 : -1;
          walkDist = Math.abs(curX - startX);
          walkMoving = isMovingP(p, Math.abs(stoolX - startX));
          stoolFloorAlpha = 1.0;
        } else if (sec < sitDownEnd) {
          activeMode = applySwapTransition(walkEnd, sitDownEnd, sec, "walk", "sit");
          leanX = stoolX - 500;
          walkDir = stoolX >= startX ? 1 : -1;
          walkDist = Math.abs(stoolX - startX);
          stoolFloorAlpha = activeMode === "sit" ? 0.0 : 1.0;
        } else if (sec < standUpStart) {
          activeMode = "sit";
          leanX = stoolX - 500;
          stoolFloorAlpha = 0.0; // sheet-sit already contains the exact 0px-locked stool
        } else if (sec < standUpEnd) {
          activeMode = applySwapTransition(standUpStart, standUpEnd, sec, "sit", "walk");
          leanX = stoolX - 500;
          walkDir = (500 - stoolX) >= 0 ? 1 : -1;
          stoolFloorAlpha = activeMode === "sit" ? 0.0 : 1.0;
        } else {
          activeMode = "walk";
          const destX = returnDestX;
          const p = clamp((sec - standUpEnd) / (44.0 - standUpEnd), 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(stoolX, destX, ep);
          leanX = curX - 500;
          walkDir = destX >= stoolX ? 1 : -1;
          walkDist = Math.abs(stoolX - startX) + Math.abs(curX - stoolX);
          walkMoving = isMovingP(p, Math.abs(destX - stoolX));
          stoolFloorAlpha = 1.0;
        }
      } else if (plan.mode === "walk") {
        stoolX = plan.stoolXStart;
        stoolFloorAlpha = 1.0;

        if (sec < 1.8) {
          activeMode = sec < 1.25 ? "work" : applySwapTransition(1.25, 1.8, sec, "work", "walk");
          const p = smoothstep(0, 1.8, sec);
          leanX = startX - 500;
          leanY = lerp(startLeanY, 0, p);
          workZoneY = lerp(curMinZonePt.y, 460, p);
          rightTarget = lerpPt(curMinTip, idleRightAt(leanX, leanY, workZoneY, false), easeInOut(p));
          rightPress = (1 - smoothstep(0, 0.7, sec)) * 0.55;
          leftTarget = idleLeftAt(leanX, leanY, workZoneY, false);
          walkDir = plan.walkWaypoints[0] >= startX ? 1 : -1;
        } else {
          const wk = evalWalkTimeline(minuteKey, startX, plan.walkWaypoints, sec);
          leanX = wk.x - 500;
          walkDir = wk.dir;
          walkDist = wk.dist;
          walkMoving = wk.moving > 0.35;
          activeMode = "walk";
        }
      } else {
        // "move": walk to old stool -> pick up & carry to new slot -> set down & sit!
        const xOld = plan.stoolXStart;
        const xNew = plan.stoolXEnd;
        const tWalkToOldEnd = 1.6 + clamp(Math.abs(xOld - startX) / 88, 1.4, 3.8);
        const tPickEnd = tWalkToOldEnd + 0.8;
        const carryDur = clamp(Math.abs(xNew - xOld) / 68, 2.8, 5.2);
        const tCarryEnd = tPickEnd + carryDur;
        const tSetEnd = tCarryEnd + 0.8;
        const tSitEnd = tSetEnd + 0.5;
        const standUpStart = 40.6;
        const standUpEnd = 41.15;

        if (sec < 1.6) {
          activeMode = sec < 1.1 ? "work" : applySwapTransition(1.1, 1.6, sec, "work", "walk");
          const p = smoothstep(0, 1.6, sec);
          leanX = startX - 500;
          leanY = lerp(startLeanY, 0, p);
          workZoneY = lerp(curMinZonePt.y, 460, p);
          rightTarget = lerpPt(curMinTip, idleRightAt(leanX, leanY, workZoneY, false), easeInOut(p));
          rightPress = (1 - smoothstep(0, 0.7, sec)) * 0.55;
          leftTarget = idleLeftAt(leanX, leanY, workZoneY, false);
          stoolX = xOld;
          stoolFloorAlpha = 1.0;
          walkDir = xOld >= startX ? 1 : -1;
        } else if (sec < tWalkToOldEnd) {
          activeMode = "walk";
          const p = clamp((sec - 1.6) / (tWalkToOldEnd - 1.6), 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(startX, xOld, ep);
          leanX = curX - 500;
          walkDir = xOld >= startX ? 1 : -1;
          walkDist = Math.abs(curX - startX);
          walkMoving = isMovingP(p, Math.abs(xOld - startX));
          stoolX = xOld;
          stoolFloorAlpha = 1.0;
        } else if (sec < tPickEnd) {
          activeMode = applySwapTransition(tWalkToOldEnd, tPickEnd, sec, "walk", "carry");
          const p = clamp((sec - tWalkToOldEnd) / (tPickEnd - tWalkToOldEnd), 0, 1);
          leanX = xOld - 500;
          walkDir = xNew >= xOld ? 1 : -1;
          stoolX = xOld;
          stoolLiftY = -28 * easePower2Out(p);
          stoolFloorAlpha = activeMode === "carry" ? 0.0 : 1.0;
        } else if (sec < tCarryEnd) {
          activeMode = "carry";
          const p = clamp((sec - tPickEnd) / carryDur, 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(xOld, xNew, ep);
          leanX = curX - 500;
          walkDir = xNew >= xOld ? 1 : -1;
          walkDist = Math.abs(xOld - startX) + Math.abs(curX - xOld);
          walkMoving = isMovingP(p, Math.abs(xNew - xOld));
          carryLiftY = Math.sin(p * Math.PI) * 5;
          stoolX = curX;
          stoolFloorAlpha = 0.0;
        } else if (sec < tSetEnd) {
          activeMode = applySwapTransition(tCarryEnd, tSetEnd, sec, "carry", "walk");
          const p = clamp((sec - tCarryEnd) / (tSetEnd - tCarryEnd), 0, 1);
          leanX = xNew - 500;
          walkDir = xNew >= xOld ? 1 : -1;
          stoolX = xNew;
          stoolLiftY = -22 * (1 - easePower3Out(p));
          stoolFloorAlpha = activeMode === "carry" ? 0.0 : 1.0;
        } else if (sec < tSitEnd) {
          activeMode = applySwapTransition(tSetEnd, tSitEnd, sec, "walk", "sit");
          leanX = xNew - 500;
          stoolX = xNew;
          stoolFloorAlpha = activeMode === "sit" ? 0.0 : 1.0;
        } else if (sec < standUpStart) {
          activeMode = "sit";
          leanX = xNew - 500;
          stoolX = xNew;
          stoolFloorAlpha = 0.0;
        } else if (sec < standUpEnd) {
          activeMode = applySwapTransition(standUpStart, standUpEnd, sec, "sit", "walk");
          leanX = xNew - 500;
          stoolX = xNew;
          walkDir = (500 - xNew) >= 0 ? 1 : -1;
          stoolFloorAlpha = activeMode === "sit" ? 0.0 : 1.0;
        } else {
          activeMode = "walk";
          const destX = returnDestX;
          const p = clamp((sec - standUpEnd) / (44.0 - standUpEnd), 0, 1);
          const ep = easeInOut(p);
          const curX = lerp(xNew, destX, ep);
          leanX = curX - 500;
          walkDir = destX >= xNew ? 1 : -1;
          walkDist = Math.abs(xOld - startX) + Math.abs(xNew - xOld) + Math.abs(curX - xNew);
          walkMoving = isMovingP(p, Math.abs(destX - xNew));
          stoolX = xNew;
          stoolFloorAlpha = 1.0;
        }
      }
    } else if (sec < 47.0) {
      // =========================================================================
      // PHASE B: 44.0 .. 47.0s — STEP INTO WORKING POSITION (+ STEP UP ON STOOL IF NEAR 12!)
      // =========================================================================
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      const p = clamp((sec - 44.0) / 3.0, 0, 1);
      const ep = easeInOut(p);
      // Walk-mode minutes: finish stepping to the planted work stance by 45.2s, when the work pose takes over
      // (otherwise her feet would jump from the in-progress walk position to the locked stance).
      const pPos = plan.mode === "walk" ? clamp((sec - 44.0) / 1.2, 0, 1) : p;
      const epPos = easeInOut(pPos);
      const firstTip = updateHour
        ? handPoint(hAngleCur, 1, H_LEN, hSeedCur)
        : handPoint(mAngleCur, 1, M_LEN, mSeedCur);
      const firstZoneY = updateHour ? curHourZonePt.y : curMinZonePt.y;
      const tgtLean = idealLeanFor(firstTip.x, firstTip.y, -1);

      // yoga / sit / move already walked back to the planted work stance by 44s; walk mode ends at waypoint 3
      const arrivedX = plan.mode === "walk" ? plan.walkWaypoints[2] : returnDestX;
      const fromX = arrivedX;
      const destX = returnDestX;
      const priorWalkDist = plan.mode === "yoga" ? Math.abs(plan.yogaX - startX) + Math.abs(returnDestX - plan.yogaX)
        : plan.mode === "sit" ? Math.abs(plan.stoolXStart - startX) + Math.abs(returnDestX - plan.stoolXStart)
        : plan.mode === "move" ? Math.abs(plan.stoolXStart - startX) + Math.abs(plan.stoolXEnd - plan.stoolXStart) + Math.abs(returnDestX - plan.stoolXEnd)
        : Math.abs(plan.walkWaypoints[0] - startX) + Math.abs(plan.walkWaypoints[1] - plan.walkWaypoints[0]) + Math.abs(plan.walkWaypoints[2] - plan.walkWaypoints[1]);
      const curX = lerp(fromX, destX, epPos);
      leanX = curX - 500;
      leanY = lerp(0, canStepOnStool ? 0 : tgtLean.ly, ep);
      workZoneY = lerp(460, firstZoneY, ep);

      if (sec < 45.2) {
        activeMode = sec < 44.8 ? "walk" : applySwapTransition(44.8, 45.2, sec, "walk", "work");
        walkDir = destX >= fromX ? 1 : -1;
        walkDist = priorWalkDist + Math.abs(curX - fromX);
        walkMoving = sec < 45.2 && isMovingP(pPos, Math.abs(destX - fromX));
      } else {
        activeMode = "work";
      }

      if (canStepOnStool) {
        onStoolFrac = easePower3Out(clamp((sec - 45.3) / 1.1, 0, 1));
      }

      leftTarget = lerpPt(idleLeftAt(leanX, leanY, workZoneY, onStoolFrac > 0.5), firstTip, smoothstep(45.2, 47.0, sec));
      leftPress = smoothstep(46.0, 47.0, sec);
      rightTarget = idleRightAt(leanX, leanY, workZoneY, onStoolFrac > 0.5);
      rightPress = 0.04;
    } else if (sec < 53.5) {
      // =========================================================================
      // PHASE C: 47.0 .. 53.5s — EXACT WIPING/ERASING PHASE (+ MARKER SHAKE AT 52.8..53.5!)
      // =========================================================================
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      activeMode = "work";
      if (canStepOnStool) onStoolFrac = 1.0;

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
        leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
        leanY = canStepOnStool ? 0 : tgtLean.ly;

        leftTarget = ragPt;
        leftPress = 1.0;
        rightTarget = idleRightAt(leanX, leanY, workZoneY, onStoolFrac > 0.5);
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
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY, workZoneY, onStoolFrac > 0.5); rightPress = 0.04;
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
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
          leftTarget = ragPt; leftPress = 1.0;
          rightTarget = idleRightAt(leanX, leanY, workZoneY, onStoolFrac > 0.5); rightPress = 0.04;
          hourHand = null;
          minHand = { angle: mAngleCur, seed: mSeedCur, uStart: 0, uEnd: Math.max(0, u), smear: 1 };
          smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.95, prog: eraseFrac };
          smudge2 = { angle: hAngleCur, len: H_LEN, seed: hSeedCur, alpha: 0.7 * (1 - p * 0.4), prog: 1 };
        }
      }

      // Upgrade 4a: Seeded snappy 2-flick marker shake (52.8..53.5s) right before drawing!
      if (plan.shakeMarker && sec >= 52.8) {
        const sp = clamp((sec - 52.8) / 0.7, 0, 1);
        const env = Math.sin(sp * Math.PI);
        const flick = Math.sin(sp * Math.PI * 4) * easeBackOut(env);
        rightTarget = {
          x: rightTarget.x + flick * 22,
          y: rightTarget.y - 36 * env + Math.abs(flick) * 14,
        };
        markerShakeRot = flick * 0.42;
      }
    } else if (sec < 59.6) {
      // =========================================================================
      // PHASE D: 53.5 .. 59.6s — EXACT DRAWING PHASE (STROKE-BY-STROKE)
      // =========================================================================
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      activeMode = "work";
      if (canStepOnStool) onStoolFrac = 1.0;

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
          leanX = canStepOnStool ? 0 : lerp(prevLean.lx, hubLean.lx, ap);
          leanY = canStepOnStool ? 0 : lerp(prevLean.ly, hubLean.ly, ap);
          rightTarget = lerpPt(idleRightAt(prevLean.lx, prevLean.ly, workZoneY, onStoolFrac > 0.5), startPt, easeInOut(ap));
          rightPress = smoothstep(53.85, 54.3, sec);
          minHand = null;
        } else {
          const dp = clamp((sec - 54.3) / 5.3, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          workZoneY = lerp(nextMinZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
          rightTarget = nibPt;
          rightPress = 1.0;
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY, workZoneY, onStoolFrac > 0.5), ragDropP);
      } else {
        if (sec < 54.1) {
          const ap = smoothstep(53.5, 54.1, sec);
          const hubPt = handPoint(hAngleNext, 0, H_LEN, hSeedNext);
          workZoneY = lerp(curMinZonePt.y, nextHourZonePt.y, ap);
          const hubLean = idealLeanFor(hubPt.x, hubPt.y, 1);
          leanX = canStepOnStool ? 0 : hubLean.lx;
          leanY = canStepOnStool ? 0 : hubLean.ly;
          rightTarget = lerpPt(idleRightAt(leanX, leanY, workZoneY, onStoolFrac > 0.5), hubPt, ap);
          rightPress = smoothstep(53.7, 54.1, sec);
          hourHand = null; minHand = null;
        } else if (sec < 56.0) {
          const dp = clamp((sec - 54.1) / 1.9, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(hAngleNext, drawFrac, H_LEN, hSeedNext);
          workZoneY = lerp(nextHourZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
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
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
          rightTarget = mid; rightPress = 0.45;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = null;
        } else {
          const dp = clamp((sec - 56.6) / 3.0, 0, 1);
          const drawFrac = easeInOut(dp);
          const nibPt = handPoint(mAngleNext, drawFrac, M_LEN, mSeedNext);
          workZoneY = lerp(nextMinZonePt.y, nibPt.y, 0.35);
          const tgtLean = idealLeanFor(nibPt.x, nibPt.y, 1);
          leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
          leanY = canStepOnStool ? 0 : tgtLean.ly;
          rightTarget = nibPt; rightPress = 1.0;
          hourHand = { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 };
          minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: drawFrac, smear: 0 };
        }
        leftTarget = lerpPt({ x: 500, y: 500 }, idleLeftAt(leanX, leanY, workZoneY, onStoolFrac > 0.5), ragDropP);
      }
    } else {
      // 59.6..60.0s: finish stroke
      stoolX = plan.stoolXEnd;
      stoolFloorAlpha = 1.0;
      activeMode = "work";
      if (canStepOnStool) onStoolFrac = 1.0;

      const p = smoothstep(59.6, 60.0, sec);
      const nextTip = handPoint(mAngleNext, 1, M_LEN, mSeedNext);
      workZoneY = lerp(nextMinZonePt.y, nextTip.y, 0.35);
      const tgtLean = idealLeanFor(nextTip.x, nextTip.y, 1);
      leanX = canStepOnStool ? clamp(tgtLean.lx * 0.25, -24, 24) : tgtLean.lx;
      leanY = canStepOnStool ? 0 : tgtLean.ly;
      rightTarget = nextTip;
      rightPress = lerp(1.0, 0.55, p);
      leftTarget = idleLeftAt(leanX, leanY, workZoneY, onStoolFrac > 0.5);
      leftPress = 0;
      hourHand = updateHour
        ? { angle: hAngleNext, seed: hSeedNext, uStart: 0, uEnd: 1, smear: 0 }
        : { angle: hAngleCur, seed: hSeedCur, uStart: 0, uEnd: 1, smear: 0 };
      minHand = { angle: mAngleNext, seed: mSeedNext, uStart: 0, uEnd: 1, smear: 0 };
      smudge = { angle: mAngleCur, len: M_LEN, seed: mSeedCur, alpha: 0.45, prog: 1 };
    }

    // ---- Planted feet during the working phases (>= 45.2s): lock stance, lean the upper body ----
    // Also covers the first seconds of the next minute, while she is still finishing/holding the stroke.
    if (activeMode === "work" && (sec >= 45.2 || sec < 3.6)) {
      const earlyHold = sec < 3.6;
      // Early in the minute she is still standing where the previous minute's stroke left her (startX).
      let stanceX = earlyHold ? startX : workStance.startX;
      if (workStance.split && !earlyHold) {
        const hourPhase = sec < 50.0 || (sec >= 54.1 && sec < 56.0);
        const minutePhase = (sec >= 50.7 && sec < 53.5) || sec >= 56.6;
        if (hourPhase) {
          stanceX = workStance.hourX;
        } else if (minutePhase) {
          stanceX = workStance.minX;
        } else {
          // real steps between the hour-hand stance and the minute-hand stance
          const a = sec < 53.5 ? 50.0 : (sec < 56.0 ? 53.5 : 56.0);
          const b = sec < 53.5 ? 50.7 : (sec < 56.0 ? 54.1 : 56.6);
          // 53.5..54.1 steps go BACK from the minute-hand stance to the hour-hand stance
          const backToHour = sec >= 53.5 && sec < 56.0;
          const p = clamp((sec - a) / (b - a), 0, 1);
          stanceX = backToHour
            ? lerp(workStance.minX, workStance.hourX, easeInOut(p))
            : lerp(workStance.hourX, workStance.minX, easeInOut(p));
          stepWalk = p > 0.02 && p < 0.98;
          activeMode = "walk";
          walkDir = (workStance.minX >= workStance.hourX ? 1 : -1) * (backToHour ? -1 : 1);
          walkDist = 300 + Math.abs(stanceX - workStance.hourX);
          walkMoving = stepWalk;
        }
      }
      // Early hold: keep the previous stroke's lean, easing upright as she steps back to relax.
      const desiredLean = earlyHold
        ? (canStepOnStool ? clamp(startDrawLean.lx * 0.25, -24, 24) : startDrawLean.lx) * (1 - smoothstep(0.4, 3.0, sec))
        : leanX;
      leanX = stanceX - 500;
      upperShift = canStepOnStool ? desiredLean : desiredLean - leanX;
      if (stepWalk) upperShift = 0;
    }

    // Determine single working posture & any vertical anticipation transition
    const workPose = onStoolFrac > 0.35 ? "stand" : workingPostureForY(workZoneY);
    if (activeMode === "work" && onStoolFrac <= 0.35) {
      const fx = workingTransitionEffect(workZoneY);
      transitionScaleY *= fx.scaleY;
      transitionOffsetY += fx.offsetY;
      transitionBlur = Math.max(transitionBlur, fx.blur);
    }

    // Head gaze target (Upgrade 2b)
    let gazeTarget = { x: 500, y: 420 };
    if (rightPress > 0.25) gazeTarget = rightTarget;
    else if (leftPress > 0.25) gazeTarget = leftTarget;
    else gazeTarget = curMinTip;

    return {
      dayHour,
      leanX, leanY, breath, contPhase,
      activeMode, workPose, onStoolFrac, yogaKey, yogaFlip,
      transitionBlur, transitionScaleY, transitionOffsetY,
      walkDir, walkDist, walkMoving, carryLiftY,
      upperShift,
      stoolX, stoolFloorAlpha, stoolLiftY,
      leftTarget, rightTarget, leftPress, rightPress,
      markerShakeRot, gazeTarget,
      hourHand, minHand, smudge, smudge2, H_LEN, M_LEN,
    };
  }

  /* ======================== ENCLOSED CYLINDRICAL STUDIO ROOM & FLOOR ======================== */
  function drawStudioRoom(ctx, pal) {
    // 1. Curved cylindrical back wall (0 .. FLOOR_HORIZON_Y)
    const wallH = FLOOR_HORIZON_Y;
    const cylGrad = ctx.createLinearGradient(54, 0, 946, 0);
    cylGrad.addColorStop(0.0, rgbStr(pal.wallEdge));
    cylGrad.addColorStop(0.24, rgbStr(pal.wallMid));
    cylGrad.addColorStop(0.50, rgbStr(lerpRGB(pal.wallMid, [255, 255, 255], pal.lampAlpha > 0.15 ? 0.06 : 0.14)));
    cylGrad.addColorStop(0.76, rgbStr(pal.wallMid));
    cylGrad.addColorStop(1.0, rgbStr(pal.wallEdge));
    ctx.fillStyle = cylGrad;
    ctx.fillRect(0, 0, 1000, wallH + 2);

    // Subtle vertical ambient shading on curved wall (slightly cooler/darker near top & baseboard)
    const vWall = ctx.createLinearGradient(0, 54, 0, wallH);
    vWall.addColorStop(0.0, "rgba(20, 24, 34, 0.10)");
    vWall.addColorStop(0.28, "rgba(255, 255, 255, 0.04)");
    vWall.addColorStop(0.84, "rgba(20, 24, 34, 0.02)");
    vWall.addColorStop(1.0, rgbStr(pal.seam, 0.24));
    ctx.fillStyle = vWall;
    ctx.fillRect(0, 0, 1000, wallH + 2);

    // 2. Distinct flat perspective studio floor plane (FLOOR_HORIZON_Y .. 1000)
    const floorGrad = ctx.createLinearGradient(0, wallH, 0, 960);
    floorGrad.addColorStop(0.0, rgbStr(pal.floorFar));
    floorGrad.addColorStop(0.35, rgbStr(pal.floorNear));
    floorGrad.addColorStop(1.0, rgbStr(lerpRGB(pal.floorFar, [0, 0, 0], 0.10)));
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, wallH, 1000, 1000 - wallH);

    // Subtle perspective matte wood/concrete studio floor seams converging gently toward vanishing point
    ctx.save();
    ctx.strokeStyle = rgbStr(pal.seam, 0.11);
    ctx.lineWidth = 1.2;
    const vx = 500, vy = 560;
    for (let i = -5; i <= 5; i++) {
      const xTop = 500 + i * 74;
      const dx = xTop - vx;
      const dy = wallH - vy;
      const scaleBot = (980 - vy) / dy;
      ctx.beginPath();
      ctx.moveTo(xTop, wallH);
      ctx.lineTo(vx + dx * scaleBot, 980);
      ctx.stroke();
    }
    ctx.restore();

    // Soft architectural baseboard / wall-to-floor horizon crease shadow
    const seamGrad = ctx.createLinearGradient(0, wallH - 5, 0, wallH + 10);
    seamGrad.addColorStop(0.0, rgbStr(pal.seam, 0.0));
    seamGrad.addColorStop(0.36, rgbStr(pal.seam, 0.26));
    seamGrad.addColorStop(0.50, rgbStr(pal.seam, 0.18));
    seamGrad.addColorStop(1.0, rgbStr(pal.seam, 0.0));
    ctx.fillStyle = seamGrad;
    ctx.fillRect(0, wallH - 5, 1000, 15);

    // 3. Directional Dawn / Day / Golden Hour diagonal studio skylight / sunset wash
    if (pal.sunAlpha > 0.01) {
      const sunGrad = ctx.createLinearGradient(70, 50, 740, 760);
      sunGrad.addColorStop(0.0, rgbStr(pal.sunColor, pal.sunAlpha));
      sunGrad.addColorStop(0.45, rgbStr(pal.sunColor, pal.sunAlpha * 0.35));
      sunGrad.addColorStop(1.0, rgbStr(pal.sunColor, 0));
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, 1000, 1000);
    }

    // 4. Night warm overhead studio lamp soft diffused glow + floor pool
    if (pal.lampAlpha > 0.01) {
      ctx.save();
      const glow = ctx.createRadialGradient(500, 180, 30, 500, 440, 490);
      glow.addColorStop(0.0, "rgba(255, 232, 186, " + (pal.lampAlpha * 1.05).toFixed(3) + ")");
      glow.addColorStop(0.35, "rgba(255, 214, 156, " + (pal.lampAlpha * 0.56).toFixed(3) + ")");
      glow.addColorStop(0.72, "rgba(255, 198, 136, " + (pal.lampAlpha * 0.16).toFixed(3) + ")");
      glow.addColorStop(1.0, "rgba(255, 190, 120, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1000, 1000);

      ctx.save();
      ctx.translate(500, 882);
      ctx.scale(1, 0.34);
      const pool = ctx.createRadialGradient(0, 0, 18, 0, 0, 290);
      pool.addColorStop(0.0, "rgba(255, 220, 166, " + (pal.lampAlpha * 0.45).toFixed(3) + ")");
      pool.addColorStop(0.6, "rgba(255, 206, 146, " + (pal.lampAlpha * 0.16).toFixed(3) + ")");
      pool.addColorStop(1.0, "rgba(255, 196, 132, 0)");
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.arc(0, 0, 290, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
  }

  /* ======================== PHOTOGRAPHIC LIMB & HAND RENDERING ======================== */
  function skinGradFallback(ctx, x1, y1, x2, y2) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, "#ecb894");
    g.addColorStop(0.52, "#d89c74");
    g.addColorStop(1, "#b47650");
    return g;
  }

  function drawPhotoLimb(ctx, sp, p1, p2, thickness, flipY, ovStart, ovEnd) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy) || 1;
    const ang = Math.atan2(dy, dx);

    if (!sp || !sp.ready) {
      // Fallback only before image finishes decoding
      ctx.save();
      ctx.strokeStyle = skinGradFallback(ctx, p1.x, p1.y, p2.x, p2.y);
      ctx.lineWidth = thickness * 0.72;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const drawLen = len + ovStart + ovEnd;
    ctx.save();
    ctx.translate(p1.x, p1.y);
    ctx.rotate(ang);
    if (flipY) ctx.scale(1, -1);
    ctx.drawImage(sp.img, -ovStart, -thickness * 0.5, drawLen, thickness);
    ctx.restore();
  }

  function computeWorkingBodyRect(st) {
    const sp = SPRITES[st.workPose] || SPRITES.stand;
    const cx = 500 + st.leanX;
    let w = sp.w;
    let h = sp.h;
    let bottomY = FLOOR_Y + st.leanY;
    let kneelDX = 0;

    // Kneeling: raise knees/shins ~22px above the bottom 6 o'clock ticks, and kneel beside
    // (not directly in front of) the wooden stool so its legs don't poke out behind her hips.
    if (st.workPose === "kneel" && st.onStoolFrac < 0.001) {
      bottomY -= 22;
      const rel = cx - st.stoolX;
      const dir = Math.abs(rel) < 6 ? -1 : Math.sign(rel);
      const overlap = clamp(1 - Math.abs(rel) / 150, 0, 1);
      kneelDX = dir * 34 * overlap;
    }

    // Upgrade 4b: Standing ON TOP of the Center wooden stool near 12 o'clock!
    if (st.onStoolFrac > 0.001) {
      const stoolScale = 0.80; // natural perspective & ensures head stays inside top of glass (y ~ 62)
      const seatTopY = STOOL_ACTIVE_Y - 224; // wooden seat top surface (~676)
      const sW = SPRITES.stand.w * stoolScale;
      const sH = SPRITES.stand.h * stoolScale;
      w = lerp(w, sW, st.onStoolFrac);
      h = lerp(h, sH, st.onStoolFrac);
      bottomY = lerp(bottomY, seatTopY + 10, st.onStoolFrac);
    }

    // Apply subtle breathing & GSAP anticipation scaleY
    h *= st.transitionScaleY;
    bottomY += st.transitionOffsetY;
    const breathY = st.breath * 0.5; // very subtle idle breathing

    return {
      sp,
      x: cx + kneelDX - w * 0.5,
      y: bottomY - h + breathY,
      w,
      h,
      cx: cx + kneelDX,
      bottomY,
    };
  }

  // Subtle waist-up lean while her legs and hips stay 100% vertical and planted on the floor.
  // Positive = lean right. Capped at ~+/-3 deg so the shoulders shift only ~10-14px.
  function upperLeanSkew(st) {
    if (!st || st.activeMode !== "work" || !st.upperShift || st.onStoolFrac > 0.35) return 0;
    return clamp(st.upperShift / 1800, -0.055, 0.055);
  }

  // Waist line (fraction of the body rect height, from the top) below which nothing leans.
  // Stand/tiptoe: ~53.5% = just below the shorts, so legs and hips stay vertical.
  // Kneel: ~60% = below the folded thighs/hips, so knees and thighs stay put.
  function waistFracFor(sp) {
    return sp === SPRITES.kneel ? 0.60 : 0.535;
  }

  function computeWorkingShoulders(st) {
    const r = computeWorkingBodyRect(st);
    const sp = r.sp;
    const shL = { x: r.x + r.w * sp.shL[0], y: r.y + r.h * sp.shL[1] };
    const shR = { x: r.x + r.w * sp.shR[0], y: r.y + r.h * sp.shR[1] };
    // Upper-body lean: shoulders move by the same horizontal offset the shear gives them
    const k = upperLeanSkew(st);
    if (k) {
      const waistY = r.y + r.h * waistFracFor(sp);
      shL.x += (waistY - shL.y) * k;
      shR.x += (waistY - shR.y) * k;
    }
    return { shL, shR };
  }

  // Grounded contact shadow on the flat floor plane
  function drawFloorShadow(ctx, cx, y, rx, ry, alpha) {
    if (alpha <= 0.01) return;
    ctx.save();
    const g = ctx.createRadialGradient(cx, y, rx * 0.12, cx, y, rx);
    g.addColorStop(0.0, "rgba(24, 22, 20, " + (alpha * 0.42).toFixed(3) + ")");
    g.addColorStop(0.65, "rgba(24, 22, 20, " + (alpha * 0.16).toFixed(3) + ")");
    g.addColorStop(1.0, "rgba(24, 22, 20, 0)");
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawFloorStool(ctx, st) {
    const sp = SPRITES.stool;
    if (!sp.ready || st.stoolFloorAlpha <= 0.01) return;

    // Empty stool sits slightly recessed on the flat floor plane; comes forward when she steps onto it!
    const isStepUp = st.onStoolFrac > 0.01;
    const scale = isStepUp ? lerp(0.84, 0.86, st.onStoolFrac) : 0.84;
    const w = sp.w * scale;
    const h = sp.h * scale;
    const floorY = isStepUp ? lerp(STOOL_EMPTY_Y, STOOL_ACTIVE_Y, st.onStoolFrac) : STOOL_EMPTY_Y;
    const x = st.stoolX - w * 0.5;
    const y = floorY - h + (st.stoolLiftY || 0);

    ctx.save();
    ctx.globalAlpha = st.stoolFloorAlpha;

    // Grounded soft floor contact shadows under the wooden stool legs
    const shadowAlpha = st.stoolFloorAlpha * clamp(1 - Math.abs(st.stoolLiftY || 0) / 55, 0.25, 1);
    drawFloorShadow(ctx, st.stoolX, floorY - 3, w * 0.52, 16, shadowAlpha * 0.85);

    ctx.drawImage(sp.img, x, y, w, h);
    ctx.restore();
  }

  function drawSpriteSheetFrame(ctx, sp, frameIdx, cx, bottomY, flipX, liftY, scaleY) {
    if (!sp.ready) return;
    const idx = ((frameIdx % sp.frames) + sp.frames) % sp.frames;
    const w = sp.w;
    const h = sp.h * (scaleY || 1);
    const sx = idx * sp.fw;

    ctx.save();
    ctx.translate(cx, bottomY - (liftY || 0));
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(sp.img, sx, 0, sp.fw, sp.fh, -w * 0.5, -h, w, h);
    ctx.restore();
  }

  /* Render single active body sprite (ZERO crossfade ghosting) + photographic upper arms + head gaze tracking */
  function drawPhotoBody(ctx, st, leftIK, rightIK) {
    // 1. Always draw persistent empty wooden stool on the flat floor when she isn't sitting in sheetSit
    drawFloorStool(ctx, st);

    const cx = 500 + st.leanX;

    if (st.activeMode === "sit") {
      // Video-driven 18-frame sitting loop (0px locked stool legs + natural blinking/breathing/glancing)
      const frameIdx = Math.floor((((st.contPhase / 6.0) % 1) + 1) % 1 * SPRITES.sheetSit.frames);
      drawFloorShadow(ctx, st.stoolX, STOOL_ACTIVE_Y + 6, 118, 22, 0.92);
      const sitBottom = STOOL_ACTIVE_Y + 14;
      drawSpriteSheetFrame(ctx, SPRITES.sheetSit, frameIdx, st.stoolX, sitBottom, false, 0, st.transitionScaleY);
      // Ultra-subtle peaceful life: redraw ONLY her upper body (above the seat) with a very slow
      // ~0.18% breathing rise and ~0.6px relaxation sway, anchored at the seat line so the wooden
      // stool, legs and seated contact stay 100% locked (the base frame underneath keeps them).
      const ssp = SPRITES.sheetSit;
      if (ssp.ready) {
        const seatFrac = 0.565; // seat/hip line within the sheet frame
        const hFull = ssp.h * (st.transitionScaleY || 1);
        const seatY = sitBottom - hFull * (1 - seatFrac);
        const breath = Math.sin(st.contPhase * 1.1) * 0.0018;
        const sway = Math.sin(st.contPhase * (2 * Math.PI / 8)) * 0.6;
        const idx = ((frameIdx % ssp.frames) + ssp.frames) % ssp.frames;
        ctx.save();
        ctx.beginPath();
        ctx.rect(st.stoolX - ssp.w, seatY - hFull - 40, ssp.w * 2, hFull + 40 + 3);
        ctx.clip();
        ctx.translate(st.stoolX + sway * 0.5, seatY);
        ctx.scale(1, 1 + breath);
        ctx.drawImage(ssp.img, idx * ssp.fw, 0, ssp.fw, ssp.fh * seatFrac,
          -ssp.w * 0.5, -hFull * seatFrac, ssp.w, hFull * seatFrac);
        ctx.restore();
      }
      return;
    }

    if (st.activeMode === "walk") {
      // Calibrated stride: ~670 dial px of ground travel per 18-frame walk cycle (was 195 => legs cycled
      // ~3.4x too fast and the feet skated). Standing still => feet-together frame 2.
      const frameIdx = st.walkMoving === false ? 2
        : Math.floor((((st.walkDist / WALK_STRIDE_PX) % 1) + 1) % 1 * SPRITES.sheetWalk.frames);
      const flipX = st.walkDir > 0; // source sheet faces left
      drawFloorShadow(ctx, cx, FLOOR_Y - 2, 92, 18, 0.78);
      drawSpriteSheetFrame(ctx, SPRITES.sheetWalk, frameIdx, cx, FLOOR_Y + st.transitionOffsetY, flipX, 0, st.transitionScaleY);
      return;
    }

    if (st.activeMode === "carry") {
      // Calibrated carry stride: ~740 dial px per 18-frame cycle.
      const frameIdx = st.walkMoving === false ? 2
        : Math.floor((((st.walkDist / CARRY_STRIDE_PX) % 1) + 1) % 1 * SPRITES.sheetCarry.frames);
      const flipX = st.walkDir > 0; // source sheet faces left
      drawFloorShadow(ctx, cx, FLOOR_Y - 2, 108, 20, 0.82);
      drawSpriteSheetFrame(ctx, SPRITES.sheetCarry, frameIdx, cx, FLOOR_Y + st.transitionOffsetY, flipX, st.carryLiftY, st.transitionScaleY);
      return;
    }

    if (st.activeMode === "yoga") {
      const spY = SPRITES[st.yogaKey] || SPRITES.yoga01;
      const fit = YOGA_FIT[st.yogaKey] || { s: 1, away: 0, lift: 0 };
      const awayDir = cx >= st.stoolX ? 1 : -1;
      const ycx = cx + awayDir * fit.away;
      const bottomY = FLOOR_Y + (spY.floorOffY || 0) + st.transitionOffsetY - fit.lift;
      drawFloorShadow(ctx, ycx, bottomY - 2, (spY.shRx || 110) * fit.s, (spY.shRy || 18) * fit.s, spY.shAlpha || 0.82);
      if (spY.ready) {
        // Ultra-subtle ~0.3% calm yoga breathing anchored squarely at the floor
        const breathScaleY = 1 + st.breath * 0.003;
        const w = spY.w * fit.s;
        const h = spY.h * fit.s * st.transitionScaleY * breathScaleY;
        ctx.save();
        ctx.translate(ycx, bottomY);
        if (st.yogaFlip) ctx.scale(-1, 1);
        ctx.drawImage(spY.img, -w * 0.5, -h, w, h);
        ctx.restore();
      }
      return;
    }

    // Working posture (stand / tiptoe / kneel / standing on stool)
    const r = computeWorkingBodyRect(st);
    const sp = r.sp;

    // Grounded shadow on floor (or on stool seat when standing on stool)
    if (st.onStoolFrac < 0.5) {
      drawFloorShadow(ctx, r.cx, r.bottomY - 2, r.w * 0.48, 17, 0.86);
    }

    // Photographic upper arms. They are drawn AFTER the torso sprite (below) so an arm that
    // swings across in front of her chest stays visible instead of being hidden by the torso;
    // the backward overlap (ovStart) gives a clean rounded shoulder-cap join for side-hanging arms too.
    const armThick = st.onStoolFrac > 0.35 ? 36 : 42;
    const drawUpperArms = () => {
      drawPhotoLimb(ctx, SPRITES.armUpper, leftIK.shoulder, leftIK.elbow, armThick, true, 18, 20);
      drawPhotoLimb(ctx, SPRITES.armUpper, rightIK.shoulder, rightIK.elbow, armThick, false, 18, 4);
    };

    // Draw working body with subtle Head/Gaze Tracking (Upgrade 2b).
    // Planted-legs lean: legs and hips (waistY .. feet) are drawn untransformed and stay vertical;
    // only the part above the waist gets a very gentle horizontal shear pivoted at (r.cx, waistY).
    // Both halves are drawn onto the body buffer before the frosted blur, so the join stays soft.
    const leanK = upperLeanSkew(st);
    if (sp.ready) {
      const natW = sp.img.naturalWidth || sp.img.width;
      const natH = sp.img.naturalHeight || sp.img.height;
      const cutFrac = sp.headCut || 0.175;
      const cutSrcY = Math.round(natH * cutFrac);
      const cutDstY = r.y + r.h * cutFrac;
      const waistY = r.y + r.h * waistFracFor(sp);
      const overlap = 2.5; // soft join across the waist line, no visible seam

      const drawLower = (c) => {
        c.drawImage(
          sp.img,
          0, cutSrcY - 3, natW, natH - cutSrcY + 3,
          r.x, cutDstY - 3, r.w, r.h - r.h * cutFrac + 3
        );
      };
      const drawUpper = (c) => {
        // Body below neck
        c.drawImage(
          sp.img,
          0, cutSrcY - 3, natW, natH - cutSrcY + 3,
          r.x, cutDstY - 3, r.w, r.h - r.h * cutFrac + 3
        );

        // Head slice above collar — subtly tilts & shifts toward active hand/nib!
        const neckX = r.x + r.w * 0.5;
        const neckY = cutDstY;
        const gx = clamp((st.gazeTarget.x - neckX) / 260, -1, 1);
        const gy = clamp((st.gazeTarget.y - (neckY - 40)) / 300, -1, 1);
        const headTilt = gx * 0.085; // +/- ~4.8 degrees
        const headShiftX = gx * 4.5;
        const headShiftY = gy * 3.2;

        c.save();
        c.translate(neckX + headShiftX, neckY + headShiftY);
        c.rotate(headTilt);
        c.drawImage(
          sp.img,
          0, 0, natW, cutSrcY + 4,
          -r.w * 0.5, -r.h * cutFrac, r.w, r.h * cutFrac + 4
        );
        c.restore();
      };

      if (!leanK) {
        ctx.save();
        drawUpper(ctx);
        ctx.restore();
      } else {
        const big = 2000;
        // Lower half: hips, legs, feet — perfectly vertical, no shear.
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.cx - big, waistY - overlap, big * 2, big);
        ctx.clip();
        drawLower(ctx);
        ctx.restore();

        // Upper half: torso, shoulders, head — gentle waist-pivoted lean.
        ctx.save();
        ctx.beginPath();
        ctx.rect(r.cx - big, waistY + overlap - big, big * 2, big);
        ctx.clip();
        ctx.translate(r.cx, waistY);
        ctx.transform(1, 0, -leanK, 1, 0, 0);
        ctx.translate(-r.cx, -waistY);
        drawUpper(ctx);
        ctx.restore();
      }
    }
    drawUpperArms();
  }

  /* ======================== UPGRADE 1: PHOTOGRAPHIC FOREARMS & HANDS ======================== */
  function drawLeftArmAndRag(ctx, ik, press, onStoolFrac) {
    const foreThick = onStoolFrac > 0.35 ? 32 : 38;
    drawPhotoLimb(ctx, SPRITES.armFore, ik.elbow, ik.wrist, foreThick, true, 16, 12);

    const sp = SPRITES.handRag;
    const ang = Math.atan2(ik.wrist.y - ik.elbow.y, ik.wrist.x - ik.elbow.x);

    if (sp.ready) {
      const h = (onStoolFrac > 0.35 ? 104 : 118) * (0.94 + press * 0.10);
      const w = h * (sp.w / sp.h);
      // In hand-rag.webp, wrist is at bottom (wristU, wristV), rag is toward top (ragU, ragV)
      // Orient so bottom-to-top aligns with forearm direction (ang + PI/2)
      ctx.save();
      ctx.translate(ik.wrist.x, ik.wrist.y);
      ctx.rotate(ang + Math.PI * 0.5 + 0.12);
      ctx.drawImage(sp.img, -w * sp.wristU, -h * sp.wristV + 10, w, h);
      ctx.restore();
    }
  }

  /* Marker hand geometry (hand-marker.webp, 260x228 source px):
     nib tip ~(2, 11); wrist joint on the wrist centre-line ~(146, 181) where the wrist is still
     fully opaque; the wrist continues past it and feathers out toward the bottom edge.
     wristAxisAng = direction of the wrist centre-line pointing OUT of the wrist (down-right, ~64deg). */
  const MARKER_HAND = {
    nibX: 2, nibY: 11,
    wristX: 146, wristY: 181,
    wristAxisAng: Math.atan2(25.5, 12.5),
  };
  const markerHandScale = (onStoolFrac) => (onStoolFrac > 0.35 ? 0.245 : 0.28); // dial units per source px

  function computeMarkerWristFromNib(nibPt, shR, shakeRot) {
    // Approximate wrist position for the IK solve (wrist sits roughly beyond the nib, away from the shoulder)
    const d = Math.hypot(MARKER_HAND.wristX - MARKER_HAND.nibX, MARKER_HAND.wristY - MARKER_HAND.nibY) * 0.28;
    const vx = nibPt.x - shR.x, vy = nibPt.y - shR.y;
    const n = Math.hypot(vx, vy) || 1;
    return { x: nibPt.x + (vx / n) * d, y: nibPt.y + (vy / n) * d };
  }

  function drawRightArmAndMarker(ctx, ik, nibPt, press, shakeRot, onStoolFrac) {
    const sp = SPRITES.handMarker;
    const foreThick = onStoolFrac > 0.35 ? 27 : 31;
    let wristJoin;

    if (!sp.ready) {
      drawPhotoLimb(ctx, SPRITES.armFore, ik.elbow, ik.wrist, foreThick, false, 20, 8);
      return;
    }

    const k = markerHandScale(onStoolFrac) * (0.98 + press * 0.02);
    const w = 260 * k;
    const h = 228 * k;
    // wrist joint relative to the nib, in dial units (unrotated)
    const wxLocal = (MARKER_HAND.wristX - MARKER_HAND.nibX) * k;
    const wyLocal = (MARKER_HAND.wristY - MARKER_HAND.nibY) * k;

    // Closed-form solve: find the rotation where the wrist centre-line, extended outward,
    // passes straight through the elbow, so the forearm flows directly into the wrist.
    // elbow - nib = R(rot) * (v + lambda * u), lambda >= 0
    const axisOut = MARKER_HAND.wristAxisAng;
    const ux = Math.cos(axisOut), uy = Math.sin(axisOut);
    const Ex = ik.elbow.x - nibPt.x, Ey = ik.elbow.y - nibPt.y;
    const Bq = 2 * (wxLocal * ux + wyLocal * uy);
    const Cq = wxLocal * wxLocal + wyLocal * wyLocal - (Ex * Ex + Ey * Ey);
    const disc = Bq * Bq - 4 * Cq;
    let rot;
    if (disc >= 0) {
      const lam = (-Bq + Math.sqrt(disc)) / 2;
      const qx = wxLocal + Math.max(lam, 0) * ux;
      const qy = wyLocal + Math.max(lam, 0) * uy;
      rot = Math.atan2(Ey, Ex) - Math.atan2(qy, qx);
    } else {
      // Elbow closer than the wrist length: aim the wrist straight back at the elbow
      rot = Math.atan2(Ey, Ex) - Math.atan2(wyLocal, wxLocal) + Math.PI;
    }
    rot += 0.08 * clamp(press, 0, 1) + (shakeRot || 0) * 0.6; // subtle natural wrist cock
    {
      const c = Math.cos(rot), s = Math.sin(rot);

      wristJoin = { x: nibPt.x + wxLocal * c - wyLocal * s, y: nibPt.y + wxLocal * s + wyLocal * c };
    }

    // Forearm runs from the elbow to just past the wrist joint, hidden under the opaque wrist
    const foreAng = Math.atan2(wristJoin.y - ik.elbow.y, wristJoin.x - ik.elbow.x);
    // reach well into the hand's wrist (toward the palm) so the forearm sits under the feathered wrist
    const ext = 22 * (k / 0.28);
    const foreEnd = { x: wristJoin.x + Math.cos(foreAng) * ext, y: wristJoin.y + Math.sin(foreAng) * ext };
    // no backward overlap past the elbow: the upper arm already covers the elbow joint, and a
    // backward stub would poke out past the wrist whenever the elbow sits close to the hand
    drawPhotoLimb(ctx, SPRITES.armFore, ik.elbow, foreEnd, foreThick, false, 0, 0);

    ctx.save();
    ctx.translate(nibPt.x, nibPt.y);
    ctx.rotate(rot);
    ctx.drawImage(sp.img, -MARKER_HAND.nibX * k, -MARKER_HAND.nibY * k, w, h);
    ctx.restore();
  }

  /* Frosted-glass diffusion for the working arms/hands (near layer).
     nearBlur: diffusion at the glass contact (hand/rag/marker) — clearly frosted, just a
     touch crisper than the body because the hand is closest to the pane.
     farBlur: diffusion far from the contact (elbow/upper arm), matching the torso blur. */
  function compositeFrostedArm(ctx, nearBuf, softBuf, deepBuf, size, scale, press, contact, transitionBlur) {
    const nearBlur = lerp(3.2, 2.35, press) * scale;
    const farBlur = (3.3 + (transitionBlur || 0)) * scale;
    const sctx = softBuf.getContext("2d");
    const dctx = deepBuf.getContext("2d");

    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.globalCompositeOperation = "source-over";
    sctx.clearRect(0, 0, size, size);
    sctx.filter = "blur(" + nearBlur.toFixed(2) + "px)";
    sctx.drawImage(nearBuf, 0, 0);
    sctx.filter = "none";

    if (farBlur > nearBlur + 0.05) {
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalCompositeOperation = "source-over";
      dctx.clearRect(0, 0, size, size);
      dctx.filter = "blur(" + farBlur.toFixed(2) + "px)";
      dctx.drawImage(nearBuf, 0, 0);
      dctx.filter = "none";

      // depth weight: 0 around the contact point (hand), rising to 1 toward elbow/shoulder
      const cx = contact.x * scale, cy = contact.y * scale;
      const r0 = 58 * scale, r1 = 185 * scale;
      const gFar = dctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      gFar.addColorStop(0, "rgba(0,0,0,0)");
      gFar.addColorStop(0.5, "rgba(0,0,0,0.5)");
      gFar.addColorStop(1, "rgba(0,0,0,1)");
      dctx.globalCompositeOperation = "destination-in";
      dctx.fillStyle = gFar;
      dctx.fillRect(0, 0, size, size);
      dctx.globalCompositeOperation = "source-over";

      const gNear = sctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
      gNear.addColorStop(0, "rgba(0,0,0,0)");
      gNear.addColorStop(0.5, "rgba(0,0,0,0.5)");
      gNear.addColorStop(1, "rgba(0,0,0,1)");
      sctx.globalCompositeOperation = "destination-out";
      sctx.fillStyle = gNear;
      sctx.fillRect(0, 0, size, size);
      sctx.globalCompositeOperation = "source-over";
    }

    // Milky frosted-glass light scatter on the arm pixels only: slightly lifts and pales
    // skin tones, like light diffusing through the etched pane.
    const milkA = lerp(0.12, 0.08, press);
    const contactAmt = clamp((press - 0.5) / 0.5, 0, 1);
    const ccx = contact.x * scale, ccy = contact.y * scale;
    const milkFill = (c) => {
      if (contactAmt > 0.001) {
        // less milky tint right around the pressed hand so the dark nib & fingers survive
        const g = c.createRadialGradient(ccx, ccy, 0, ccx, ccy, 64 * scale);
        g.addColorStop(0, "rgba(244, 246, 250, " + (milkA * (1 - 0.7 * contactAmt)).toFixed(3) + ")");
        g.addColorStop(1, "rgba(244, 246, 250, " + milkA.toFixed(3) + ")");
        return g;
      }
      return "rgba(244, 246, 250, " + milkA.toFixed(3) + ")";
    };
    sctx.globalCompositeOperation = "source-atop";
    sctx.fillStyle = milkFill(sctx);
    sctx.fillRect(0, 0, size, size);
    sctx.globalCompositeOperation = "source-over";

    if (farBlur > nearBlur + 0.05) {
      dctx.globalCompositeOperation = "source-atop";
      dctx.fillStyle = milkFill(dctx);
      dctx.fillRect(0, 0, size, size);
      dctx.globalCompositeOperation = "source-over";
      // merge on the transparent buffer: (1-t) + t recovers the original coverage
      sctx.globalCompositeOperation = "lighter";
      sctx.drawImage(deepBuf, 0, 0);
      sctx.globalCompositeOperation = "source-over";
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(softBuf, 0, 0);
    if (contactAmt > 0.001) {
      // subtle sharper contact pass (~28% opacity, ~0.9px blur) near the pressed hand/marker tip
      ctx.save();
      ctx.beginPath();
      ctx.arc(ccx, ccy, 60 * scale, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.28 * contactAmt;
      ctx.filter = "blur(" + (0.9 * scale).toFixed(2) + "px)";
      ctx.drawImage(nearBuf, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ======================== UPGRADE 5B: GLASS CONTACT PROXIMITY SHADOWS ======================== */
  function drawGlassContactShadow(ctx, pt, press, radius) {
    if (press <= 0.15) return;
    const strength = clamp((press - 0.15) / 0.85, 0, 1);
    const r = radius * (0.72 + 0.38 * strength);
    ctx.save();
    const g = ctx.createRadialGradient(pt.x, pt.y, r * 0.08, pt.x, pt.y, r);
    g.addColorStop(0.0, "rgba(16, 20, 28, " + (0.26 * strength).toFixed(3) + ")");
    g.addColorStop(0.45, "rgba(18, 22, 32, " + (0.12 * strength).toFixed(3) + ")");
    g.addColorStop(1.0, "rgba(18, 22, 32, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ======================== EXACT EXISTING HAND-DRAWN MARKER HANDS & SMUDGE ======================== */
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

    ctx.strokeStyle = "rgba(65, 74, 88, " + (sm.alpha * 0.13).toFixed(3) + ")";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(p0.x + p0.px * 10, p0.y + p0.py * 10);
    ctx.lineTo(p1.x - p1.px * 8, p1.y - p1.py * 8);
    ctx.stroke();
    ctx.restore();
  }

  /* ======================== STATIC CACHED TEXTURES (GRAIN & BEZEL) ======================== */
  function buildGrainCanvas(size) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    const img = g.createImageData(size, size);
    const d = img.data;
    let seed = 133791;
    for (let i = 0; i < d.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = (seed >>> 24);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 28;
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

    // Crisp etched hour/minute markers on outer glass surface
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

  /* ======================== FACE EXPORT ======================== */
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
      this.softBuf = document.createElement("canvas");
      this.deepBuf = document.createElement("canvas");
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
      this.softBuf.width = phys;
      this.softBuf.height = phys;
      this.deepBuf.width = phys;
      this.deepBuf.height = phys;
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
      const pal = getStudioPalette(st.dayHour);

      const { shL, shR } = computeWorkingShoulders(st);
      const rightWristTgt = computeMarkerWristFromNib(st.rightTarget, shR, st.markerShakeRot);

      let L1 = st.onStoolFrac > 0.35 ? 114 : 132;
      let L2 = st.onStoolFrac > 0.35 ? 110 : 128;
      // Relaxed resting left arm: slightly longer effective segments => softer elbow bend
      const leftIdle = clamp(1 - st.leftPress / 0.15, 0, 1);
      L1 *= 1 + 0.07 * leftIdle;
      L2 *= 1 + 0.07 * leftIdle;
      const leftIK = solveIK(shL, st.leftTarget, L1, L2, -1);
      if (leftIdle > 0) {
        // pull the idle elbow inward toward her side so it no longer wings outward
        const tx = leftIK.shoulder.x + (leftIK.wrist.x - leftIK.shoulder.x) * 0.5 - 7;
        leftIK.elbow = { x: lerp(leftIK.elbow.x, tx, 0.55 * leftIdle), y: leftIK.elbow.y };
      }
      L1 = st.onStoolFrac > 0.35 ? 114 : 132;
      L2 = st.onStoolFrac > 0.35 ? 110 : 128;
      const rightIK = solveIK(shR, rightWristTgt, L1, L2, 1);

      ctx.clearRect(0, 0, size, size);

      // ---- LAYER 1: Enclosed Cylindrical Studio Room & Flat Floor (clipped to glass circle) ----
      ctx.save();
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.arc(500, 500, R_GLASS, 0, Math.PI * 2);
      ctx.clip();

      drawStudioRoom(ctx, pal);

      // ---- LAYER 2: Persistent Stool + Single Photographic Woman (video sheets / working body) ----
      bctx.clearRect(0, 0, size, size);
      bctx.save();
      bctx.scale(scale, scale);
      drawPhotoBody(bctx, st, leftIK, rightIK);
      bctx.restore();

      // Apply subtle time-of-day studio lighting tint onto her body
      if (pal.bodyTintA > 0.005) {
        bctx.save();
        bctx.globalCompositeOperation = "source-atop";
        bctx.fillStyle = rgbStr(pal.bodyTint, pal.bodyTintA);
        bctx.fillRect(0, 0, size, size);
        bctx.restore();
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const bodyBlur = (3.3 + st.transitionBlur) * scale;
      ctx.filter = "blur(" + bodyBlur.toFixed(1) + "px)";
      ctx.drawImage(this.bodyBuf, 0, 0);
      ctx.restore();

      // ---- LAYER 3: Photographic Forearms, Hands, Rag & Marker + Glass Contact Proximity Shadows ----
      if (st.activeMode === "work") {
        // Glass contact ambient-occlusion proximity shadows directly behind the frosted glass
        drawGlassContactShadow(ctx, st.leftTarget, st.leftPress, 64);
        drawGlassContactShadow(ctx, st.rightTarget, st.rightPress, 54);

        const arms = [
          {
            side: -1,
            press: st.leftPress,
            draw: (c) => drawLeftArmAndRag(c, leftIK, st.leftPress, st.onStoolFrac),
          },
          {
            side: 1,
            press: st.rightPress,
            draw: (c) => drawRightArmAndMarker(c, rightIK, st.rightTarget, st.rightPress, st.markerShakeRot, st.onStoolFrac),
          },
        ].sort((a, b) => a.press - b.press);

        for (const arm of arms) {
          nctx.clearRect(0, 0, size, size);
          nctx.save();
          nctx.scale(scale, scale);
          arm.draw(nctx);
          nctx.restore();

          if (pal.bodyTintA > 0.005) {
            nctx.save();
            nctx.globalCompositeOperation = "source-atop";
            nctx.fillStyle = rgbStr(pal.bodyTint, pal.bodyTintA * 0.72);
            nctx.fillRect(0, 0, size, size);
            nctx.restore();
          }

          // Frosted-glass depth diffusion: even a hand pressed right against the inner glass
          // stays visibly softened (never a sharp cut-out); the blur deepens smoothly with
          // distance from the glass contact point, wrist -> elbow -> shoulder, up to the
          // same diffusion as her torso.
          const press = clamp(arm.press, 0, 1);
          const contact = arm.side < 0 ? st.leftTarget : st.rightTarget;
          compositeFrostedArm(ctx, this.nearBuf, this.softBuf, this.deepBuf, size, scale, press, contact, st.transitionBlur);
        }
      }

      if (st.activeMode === "work" && st.rightPress > 0.7) {
        // small subtle dark nib-contact dot right at the marker tip, so the nib visibly meets the stroke
        const na = 0.55 * clamp((st.rightPress - 0.7) / 0.3, 0, 1);
        ctx.save();
        ctx.scale(scale, scale);
        const ng = ctx.createRadialGradient(st.rightTarget.x, st.rightTarget.y, 0, st.rightTarget.x, st.rightTarget.y, 6.5);
        ng.addColorStop(0, "rgba(16, 16, 20, " + na.toFixed(3) + ")");
        ng.addColorStop(0.55, "rgba(16, 16, 20, " + (na * 0.45).toFixed(3) + ")");
        ng.addColorStop(1, "rgba(16, 16, 20, 0)");
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(st.rightTarget.x, st.rightTarget.y, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // ---- LAYER 4: Frosted Glass Surface (translucent milky veil + acid-etched grain + sheen) ----
      const veilAlpha = pal.lampAlpha > 0.15 ? 0.09 : 0.15;
      ctx.fillStyle = "rgba(246, 248, 252, " + veilAlpha.toFixed(2) + ")";
      ctx.fillRect(0, 0, 1000, 1000);

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.23;
      ctx.drawImage(this.grainBuf, 0, 0);
      ctx.restore();

      const sheen = ctx.createLinearGradient(120, 80, 760, 720);
      sheen.addColorStop(0, "rgba(255, 255, 255, " + (pal.lampAlpha > 0.15 ? "0.10" : "0.22") + ")");
      sheen.addColorStop(0.28, "rgba(255, 255, 255, 0.06)");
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
  frostedMarker.setOutfit = setFrostedOutfit;
  frostedMarker.getOutfit = getFrostedOutfit;
  frostedMarker.outfitReady = outfitReady;
  frostedMarker.outfits = Object.keys(OUTFIT_LABELS);
})();
