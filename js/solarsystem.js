/* Clock Studio — Solar System watch face (100% offline).
   A tilted 3D perspective orrery inside a dark cosmic, brushed-gold bezel: deep-space starfield,
   a glowing Sun at the centre, and all 8 planets on thin luminous orbit rings (artistic, non-scale
   spacing). Planet positions are the real heliocentric ecliptic longitudes for the active clock
   Date, computed from JPL approximate J2000 Keplerian elements (Kepler's equation solved
   iteratively). Earth shows a rotating saturated globe; the NASA LRO Moon orbits Earth on a small
   lunar ring at its true geocentric ecliptic longitude and shows its real phase with per-pixel
   spherical shading. Every planet is lit by the Sun, so its day side faces the Sun. Bodies and
   orbit arcs are painter-sorted back to front. Three slim shadowed hands show the time. */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (v, m) => ((v % m) + m) % m;
  const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---------------- astronomy ---------------- */
  // JPL "Keplerian Elements for Approximate Positions of the Major Planets" (E. M. Standish),
  // Table 1, valid 1800-2050, mean ecliptic and equinox of J2000.
  // Row: a (au), e, I (deg), L (deg), longitude of perihelion (deg), longitude of ascending node (deg); then rates per century.
  const ELEMENTS = {
    Mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
              [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
    Venus:   [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
              [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
    Earth:   [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
              [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]],
    Mars:    [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
              [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
    Jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
              [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
    Saturn:  [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
              [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
    Uranus:  [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
              [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
    Neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
              [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]],
  };
  const ORDER = ["Mercury", "Venus", "Earth", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune"];

  function julianDay(date) { return date.getTime() / 86400000 + 2440587.5; }

  // Heliocentric ecliptic J2000 rectangular coordinates (au) and longitude/latitude.
  function heliocentric(name, T) {
    const base = ELEMENTS[name][0], rate = ELEMENTS[name][1];
    const a = base[0] + rate[0] * T;
    const e = base[1] + rate[1] * T;
    const I = (base[2] + rate[2] * T) * RAD;
    const L = base[3] + rate[3] * T;
    const peri = base[4] + rate[4] * T;
    const node = base[5] + rate[5] * T;
    const w = (peri - node) * RAD;
    const n = node * RAD;
    let M = L - peri;
    M = mod(M + 180, 360) - 180;
    const Mr = M * RAD;
    let E = Mr + e * Math.sin(Mr);
    for (let k = 0; k < 12; k++) {
      const dE = (E - e * Math.sin(E) - Mr) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-12) break;
    }
    const xp = a * (Math.cos(E) - e);
    const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(n), sn = Math.sin(n), ci = Math.cos(I), si = Math.sin(I);
    const x = (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp;
    const y = (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp;
    const z = (sw * si) * xp + (cw * si) * yp;
    return { x, y, z, r: Math.hypot(x, y, z), lon: mod(Math.atan2(y, x) * DEG, 360), lat: Math.atan2(z, Math.hypot(x, y)) * DEG };
  }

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

  function computeSystem(date) {
    const JD = julianDay(date);
    const T = (JD - 2451545.0) / 36525.0;
    const planets = ORDER.map((name) => Object.assign({ name }, heliocentric(name, T)));
    const moon = moonPosition(T);
    const sunLon = sunLongitude(T);
    const elong = mod(moon.lon - sunLon, 360); // 0 new, 90 first quarter, 180 full, 270 last quarter
    const psi = Math.acos(clamp(Math.cos(moon.lat * RAD) * Math.cos(elong * RAD), -1, 1));
    const illum = (1 + Math.cos(Math.PI - psi)) / 2;
    // Greenwich mean sidereal time -> Earth's rotation (sub-observer longitude as seen from the Sun side is not needed;
    // we rotate the globe with sidereal time so it turns once per sidereal day).
    const gmst = mod(280.46061837 + 360.98564736629 * (JD - 2451545.0), 360);
    return {
      jd: JD, T, planets, gmst,
      moon: { lon: moon.lon, lat: moon.lat, elong, illum, waxing: elong < 180, sunLon, phase: phaseName(elong) },
    };
  }

  /* ---------------- Moon photo (NASA LRO near side, bundled offline) ---------------- */
  const MOON_PHOTO_SRC = "./assets/moon-nearside.webp";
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

  /* ---------------- planet textures (equirectangular, procedural) ---------------- */
  const TEX_W = 512, TEX_H = 256;
  function makeCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

  function noise2(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const h = (a, b) => hash(a * 157.3 + b * 311.7 + seed * 74.7);
    return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
  }
  function fbm(x, y, seed, oct) {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < (oct || 4); i++) { s += amp * noise2(x * f, y * f, seed + i * 13); norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  }
  // Seamless horizontal noise: sample on a cylinder.
  function cyl(u, v, freq, seed, oct) {
    const a = u * TAU;
    return fbm(Math.cos(a) * freq + 10 + Math.sin(a) * freq * 0.0 + 0, v * freq + Math.sin(a) * freq + 10, seed, oct);
  }

  function lonX(lon) { return ((lon + 180) / 360) * TEX_W; }
  function latY(lat) { return ((90 - lat) / 180) * TEX_H; }
  function drawPoly(g, pts, fill) {
    // pts in [lon, lat]; drawn 3 times to wrap across the date line.
    for (const off of [-TEX_W, 0, TEX_W]) {
      g.beginPath();
      pts.forEach((p, i) => { const x = lonX(p[0]) + off, y = latY(p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.closePath();
      g.fillStyle = fill; g.fill();
    }
  }

  const CONTINENTS = {
    northAmerica: [[-168, 66], [-160, 71], [-140, 70], [-128, 70], [-110, 68], [-95, 70], [-85, 73], [-80, 73], [-70, 68], [-62, 60], [-56, 52], [-64, 47], [-70, 42], [-74, 40], [-76, 35], [-81, 31], [-80, 25], [-84, 30], [-89, 29], [-94, 29], [-97, 26], [-97, 22], [-94, 18], [-91, 14], [-87, 13], [-83, 9], [-79, 9], [-83, 13], [-88, 15], [-93, 16], [-97, 16], [-105, 20], [-106, 23], [-110, 24], [-114, 28], [-114, 31], [-117, 33], [-120, 34], [-122, 37], [-124, 40], [-124, 43], [-124, 48], [-128, 51], [-132, 54], [-136, 58], [-140, 60], [-146, 60], [-150, 59], [-153, 58], [-158, 56], [-162, 55], [-165, 60], [-166, 64]],
    greenland: [[-45, 60], [-42, 65], [-30, 68], [-22, 70], [-20, 75], [-18, 80], [-25, 83], [-40, 83], [-55, 82], [-65, 80], [-68, 76], [-60, 72], [-55, 67], [-50, 62]],
    southAmerica: [[-79, 9], [-75, 11], [-71, 12], [-66, 10], [-62, 10], [-60, 8], [-56, 6], [-52, 4], [-50, 0], [-44, -2], [-38, -5], [-35, -6], [-35, -9], [-39, -16], [-40, -20], [-42, -23], [-48, -25], [-48, -28], [-52, -32], [-57, -35], [-58, -38], [-62, -40], [-63, -42], [-65, -45], [-66, -48], [-68, -52], [-68, -55], [-72, -53], [-74, -50], [-74, -46], [-73, -42], [-73, -37], [-72, -32], [-71, -28], [-70, -20], [-71, -17], [-75, -14], [-77, -12], [-79, -7], [-81, -5], [-80, -2], [-79, 1], [-78, 4], [-77, 7]],
    africa: [[-6, 35], [-2, 35], [3, 37], [10, 37], [11, 33], [20, 32], [25, 32], [30, 31], [32, 31], [34, 28], [35, 24], [37, 20], [39, 15], [43, 12], [48, 11], [51, 12], [48, 5], [43, 0], [41, -2], [40, -6], [40, -10], [40, -15], [36, -20], [35, -24], [33, -26], [31, -30], [28, -33], [25, -34], [20, -35], [18, -33], [18, -30], [15, -27], [14, -22], [12, -17], [12, -10], [13, -6], [9, -1], [9, 3], [6, 4], [3, 6], [-2, 5], [-5, 5], [-8, 4], [-10, 6], [-13, 8], [-16, 12], [-17, 15], [-16, 19], [-16, 22], [-14, 26], [-10, 30], [-8, 33]],
    madagascar: [[49, -12], [50, -15], [48, -20], [47, -25], [44, -25], [43, -22], [44, -17], [47, -14]],
    eurasia: [[-9, 37], [-9, 42], [-8, 43], [-2, 43], [-1, 46], [-4, 48], [-1, 49], [2, 51], [4, 52], [7, 53], [8, 54], [8, 57], [10, 57], [8, 58], [5, 59], [5, 62], [8, 63], [10, 64], [12, 65], [14, 68], [16, 69], [20, 70], [25, 71], [28, 71], [30, 70], [33, 69], [40, 68], [44, 68], [48, 68], [55, 69], [60, 70], [66, 72], [69, 73], [73, 72], [76, 73], [80, 73], [86, 74], [90, 75], [100, 76], [105, 77], [110, 76], [113, 74], [120, 73], [128, 73], [130, 71], [135, 72], [140, 72], [145, 72], [150, 71], [160, 70], [162, 69], [170, 70], [170, 67], [178, 66], [180, 65], [180, 64], [173, 64], [170, 60], [163, 58], [162, 56], [158, 53], [156, 51], [143, 50], [142, 46], [140, 46], [138, 45], [135, 44], [132, 43], [130, 42], [128, 38], [129, 35], [126, 34], [126, 37], [125, 39], [122, 39], [121, 41], [118, 39], [119, 37], [120, 34], [121, 32], [122, 30], [120, 27], [119, 25], [116, 23], [113, 22], [110, 21], [109, 19], [109, 14], [107, 11], [105, 9], [104, 9], [102, 12], [100, 13], [99, 10], [99, 7], [100, 8], [98, 8], [98, 12], [97, 16], [95, 16], [94, 18], [92, 21], [90, 22], [89, 22], [87, 21], [85, 20], [82, 17], [80, 15], [80, 13], [80, 10], [79, 9], [78, 8], [77, 8], [76, 10], [74, 14], [73, 17], [72, 21], [70, 21], [69, 22], [67, 24], [66, 25], [62, 25], [60, 25], [57, 25], [57, 27], [54, 26], [52, 27], [50, 28], [50, 30], [48, 30], [49, 28], [51, 27], [50, 26], [48, 28], [48, 30], [48, 30], [44, 38], [42, 37], [36, 36], [35, 33], [34, 31], [34, 28], [35, 29], [33, 28], [32, 30], [28, 31], [27, 37], [28, 37], [26, 38], [27, 40], [26, 40], [24, 38], [23, 37], [22, 37], [21, 38], [20, 39], [19, 40], [19, 42], [16, 43], [14, 42], [13, 41], [16, 41], [18, 40], [17, 39], [16, 38], [15, 38], [16, 39], [14, 41], [12, 42], [10, 43], [10, 44], [8, 44], [7, 43], [5, 43], [3, 42], [3, 42], [0, 40], [-1, 37], [-2, 37], [-5, 36]],
    britain: [[-5, 50], [-3, 51], [1, 51], [2, 52], [0, 53], [-1, 54], [-2, 56], [-3, 58], [-5, 58], [-6, 56], [-5, 55], [-3, 54], [-5, 53], [-4, 52], [-5, 52]],
    ireland: [[-10, 52], [-6, 52], [-6, 54], [-7, 55], [-10, 54]],
    japan: [[131, 31], [132, 34], [135, 34], [137, 35], [140, 36], [141, 38], [142, 41], [141, 43], [140, 42], [139, 38], [137, 37], [135, 36], [133, 34], [131, 33]],
    scandinaviaNote: [],
    sumatra: [[95, 5], [98, 3], [102, 0], [106, -3], [106, -6], [104, -5], [100, -2], [97, 2]],
    borneo: [[109, 2], [112, 3], [116, 6], [119, 5], [117, 1], [116, -3], [114, -4], [110, -3], [109, 0]],
    java: [[105, -6], [110, -7], [114, -8], [114, -9], [110, -8], [106, -7]],
    newGuinea: [[131, -1], [135, -3], [140, -2], [145, -4], [148, -6], [150, -10], [147, -8], [143, -8], [138, -8], [134, -5], [132, -3]],
    australia: [[114, -22], [113, -25], [114, -28], [115, -32], [116, -34], [118, -35], [122, -34], [126, -32], [129, -32], [132, -32], [135, -33], [136, -35], [138, -35], [137, -33], [139, -35], [140, -38], [143, -39], [146, -39], [148, -38], [150, -37], [150, -35], [151, -33], [153, -30], [153, -27], [153, -25], [151, -24], [149, -21], [146, -19], [146, -15], [145, -15], [143, -12], [142, -11], [141, -13], [141, -17], [139, -17], [137, -16], [136, -14], [136, -12], [135, -12], [132, -12], [130, -12], [129, -14], [127, -14], [125, -14], [124, -16], [122, -18], [120, -20], [117, -21]],
    newZealand: [[173, -35], [176, -38], [178, -38], [177, -40], [175, -41], [174, -41], [172, -40], [173, -38], [171, -35]],
    nzSouth: [[172, -41], [174, -41], [173, -43], [171, -44], [169, -46], [167, -46], [166, -45], [168, -44], [170, -43]],
    iceland: [[-24, 65], [-20, 63], [-14, 64], [-13, 65], [-16, 66], [-22, 66]],
    cuba: [[-85, 22], [-82, 23], [-78, 22], [-75, 20], [-78, 21], [-82, 22]],
    arabia: [],
  };

  function buildEarthTexture() {
    const c = makeCanvas(TEX_W, TEX_H), g = c.getContext("2d");
    // Saturated sapphire oceans with subtle depth variation.
    const og = g.createLinearGradient(0, 0, 0, TEX_H);
    og.addColorStop(0, "#0b4fd0"); og.addColorStop(0.5, "#0a5cf2"); og.addColorStop(1, "#0b4fd0");
    g.fillStyle = og; g.fillRect(0, 0, TEX_W, TEX_H);
    const img = g.getImageData(0, 0, TEX_W, TEX_H), d = img.data;
    for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
      const n = cyl(x / TEX_W, y / TEX_H, 3, 5, 3) - 0.5;
      const i = (y * TEX_W + x) * 4;
      d[i] = clamp(d[i] + n * 30, 0, 255); d[i + 1] = clamp(d[i + 1] + n * 40, 0, 255); d[i + 2] = clamp(d[i + 2] + n * 20, 0, 255);
    }
    g.putImageData(img, 0, 0);
    // Land: emerald / olive, with deserts in warm ochre.
    const land = "#1fc24a", landDark = "#179a3a";
    for (const k of Object.keys(CONTINENTS)) {
      const pts = CONTINENTS[k];
      if (!pts.length) continue;
      drawPoly(g, pts, land);
    }
    // Sahara / Arabia / Australia interior warmth
    drawPoly(g, [[-15, 30], [-5, 33], [8, 35], [20, 31], [32, 30], [35, 22], [30, 17], [15, 15], [0, 15], [-12, 17], [-16, 22]], "#d9b24a");
    drawPoly(g, [[36, 30], [42, 31], [50, 28], [56, 25], [58, 20], [52, 14], [45, 13], [40, 18], [35, 27]], "#d6a948");
    drawPoly(g, [[120, -21], [126, -19], [134, -20], [140, -24], [142, -30], [136, -31], [128, -30], [121, -27]], "#c98f3a");
    drawPoly(g, [[55, 40], [70, 45], [90, 44], [105, 42], [100, 36], [80, 36], [62, 36]], "#b8a24e");
    // Tropical rainforest darker greens
    drawPoly(g, [[-74, 2], [-66, 4], [-58, 2], [-52, -2], [-50, -6], [-56, -10], [-64, -10], [-70, -6], [-76, -2]], landDark);
    drawPoly(g, [[10, 2], [18, 4], [28, 2], [30, -4], [24, -6], [14, -4]], landDark);
    // Ice caps
    g.fillStyle = "#f4fbff";
    g.fillRect(0, 0, TEX_W, latY(74));
    g.fillRect(0, latY(-68), TEX_W, TEX_H - latY(-68));
    drawPoly(g, CONTINENTS.greenland, "#eef8ff");
    // Clouds on a separate canvas
    const cc = makeCanvas(TEX_W, TEX_H), cg = cc.getContext("2d");
    const ci = cg.createImageData(TEX_W, TEX_H), cd = ci.data;
    for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
      const u = x / TEX_W, v = y / TEX_H;
      const lat = 90 - v * 180;
      let n = cyl(u, v * 0.55, 4, 21, 5);
      n = n * 0.75 + cyl(u + 0.3, v * 0.8, 9, 33, 3) * 0.25;
      // band structure: ITCZ, mid-latitude storm tracks
      const band = 0.10 * Math.exp(-Math.pow((lat - 5) / 12, 2)) + 0.08 * Math.exp(-Math.pow((Math.abs(lat) - 55) / 12, 2));
      const a = smooth(0.52 - band, 0.70 - band, n);
      const i = (y * TEX_W + x) * 4;
      cd[i] = 255; cd[i + 1] = 255; cd[i + 2] = 255; cd[i + 3] = Math.round(a * 235);
    }
    cg.putImageData(ci, 0, 0);
    return { base: c, clouds: cc };
  }

  function buildGenericTexture(name) {
    const c = makeCanvas(TEX_W, TEX_H), g = c.getContext("2d");
    const img = g.createImageData(TEX_W, TEX_H), d = img.data;
    const put = (x, y, r, gg, b) => { const i = (y * TEX_W + x) * 4; d[i] = clamp(r, 0, 255); d[i + 1] = clamp(gg, 0, 255); d[i + 2] = clamp(b, 0, 255); d[i + 3] = 255; };
    for (let y = 0; y < TEX_H; y++) {
      const v = y / TEX_H, lat = 90 - v * 180;
      for (let x = 0; x < TEX_W; x++) {
        const u = x / TEX_W;
        if (name === "Mercury") {
          const n = cyl(u, v, 6, 3, 5);
          let s = 0.78 + (n - 0.5) * 0.55;
          // craters
          for (let k = 0; k < 26; k++) {
            const cx = hash(k * 3.1 + 1) , cy = 0.12 + hash(k * 5.7 + 2) * 0.76, cr = 0.012 + hash(k * 7.3 + 3) * 0.035;
            let dx = Math.abs(u - cx); if (dx > 0.5) dx = 1 - dx;
            dx *= Math.cos(lat * RAD) * 2;
            const dy = (v - cy) * 1.0 * 2 * 0.5 * 2;
            const dd = Math.hypot(dx, dy * 0.5) / cr;
            if (dd < 1.25) {
              if (dd < 0.8) s *= 0.78; else if (dd < 1.05) s *= 1.22; else s *= 0.92;
            }
          }
          put(x, y, 214 * s, 214 * s, 222 * s);
        } else if (name === "Venus") {
          const swirl = cyl(u + 0.08 * Math.sin(lat * 0.05), v, 3, 9, 4);
          const band = 0.5 + 0.5 * Math.sin(lat * 0.11 + swirl * 5.0);
          const t = clamp(0.35 + 0.5 * swirl + 0.2 * band, 0, 1);
          put(x, y, lerp(232, 255, t), lerp(150, 226, t), lerp(28, 120, t));
        } else if (name === "Mars") {
          const n = cyl(u, v, 4, 11, 5);
          let r = 226, gg = 78, b = 34;
          const dark = smooth(0.46, 0.60, n + 0.08 * Math.sin(u * TAU * 2));
          r = lerp(r, 128, dark * 0.85); gg = lerp(gg, 40, dark * 0.85); b = lerp(b, 24, dark * 0.85);
          const fine = cyl(u, v, 14, 17, 3) - 0.5;
          r += fine * 40; gg += fine * 20; b += fine * 12;
          // polar caps
          const np = smooth(70, 80, lat + (n - 0.5) * 8), sp = smooth(-68, -78, lat - (n - 0.5) * 8);
          const cap = Math.max(np, sp);
          put(x, y, lerp(r, 250, cap), lerp(gg, 252, cap), lerp(b, 255, cap));
        } else if (name === "Jupiter") {
          const turb = cyl(u, v, 5, 23, 4);
          const yy = lat + (turb - 0.5) * 7 + 2.5 * Math.sin(u * TAU * 3 + lat * 0.2);
          const bands = [
            [90, 52, [214, 170, 110]], [52, 40, [246, 226, 180]], [40, 28, [196, 104, 52]], [28, 18, [250, 236, 200]],
            [18, 8, [214, 128, 66]], [8, -4, [252, 240, 210]], [-4, -16, [184, 78, 40]], [-16, -26, [248, 230, 190]],
            [-26, -38, [206, 112, 58]], [-38, -50, [244, 222, 176]], [-50, -90, [206, 160, 104]],
          ];
          let col = [240, 214, 170];
          for (const [a, b, cc] of bands) if (yy <= a && yy > b) { col = cc; break; }
          // blend across band edges
          let r = col[0], gg = col[1], b = col[2];
          const f = (turb - 0.5) * 26;
          r += f; gg += f * 0.8; b += f * 0.6;
          // Great Red Spot around lon -60 (u ~ 0.333), lat -22
          let dl = u * 360 - 180 - (-55); if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
          const q = Math.hypot(dl / 13, (lat + 22) / 6.5);
          if (q < 1.25) {
            const m = smooth(1.25, 0.85, q);
            r = lerp(r, 214, m); gg = lerp(gg, 62, m); b = lerp(b, 38, m);
            if (q < 0.55) { r = lerp(r, 236, 0.5); gg = lerp(gg, 96, 0.5); b = lerp(b, 60, 0.5); }
          }
          put(x, y, r, gg, b);
        } else if (name === "Saturn") {
          const turb = cyl(u, v, 4, 29, 3);
          const yy = lat + (turb - 0.5) * 3;
          const t = 0.5 + 0.5 * Math.sin(yy * 0.16) * 0.6 + 0.5 * Math.sin(yy * 0.41 + 1) * 0.25;
          const r = lerp(222, 255, t), gg = lerp(166, 226, t), b = lerp(70, 150, t);
          put(x, y, r, gg, b);
        } else if (name === "Uranus") {
          const t = 0.5 + 0.5 * Math.sin(lat * 0.06);
          const n = cyl(u, v, 3, 31, 3) - 0.5;
          put(x, y, lerp(40, 120, t) + n * 20, lerp(214, 246, t) + n * 10, lerp(222, 240, t));
        } else if (name === "Neptune") {
          const turb = cyl(u, v, 4, 37, 4);
          const yy = lat + (turb - 0.5) * 5;
          const t = 0.5 + 0.5 * Math.sin(yy * 0.13);
          let r = lerp(18, 52, t), gg = lerp(52, 112, t), b = lerp(200, 250, t);
          // Great Dark Spot
          let dl = u * 360 - 180 - 40; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
          const q = Math.hypot(dl / 16, (lat + 20) / 8);
          if (q < 1.2) { const m = smooth(1.2, 0.7, q); r = lerp(r, 10, m); gg = lerp(gg, 28, m); b = lerp(b, 130, m); }
          // bright methane cloud streak
          const cl = Math.exp(-Math.pow((lat + 42) / 4, 2)) * smooth(0.55, 0.75, turb);
          r = lerp(r, 200, cl); gg = lerp(gg, 226, cl); b = lerp(b, 255, cl);
          put(x, y, r, gg, b);
        }
      }
    }
    g.putImageData(img, 0, 0);
    paintBoldMarkings(g, name);
    return c;
  }


  /* ---------------- bold generated markings (make rotation obvious) ---------------- */
  // Longitude difference in degrees, wrapped to [-180, 180].
  function dLon(a, b) { let d = mod(a - b + 180, 360) - 180; return d; }
  // Paint an elliptical spot centred at (lon, lat) in degrees; radii in degrees. Wraps across the date line.
  function spot(g, lon, lat, rx, ry, fill, rot) {
    for (const off of [-TEX_W, 0, TEX_W]) {
      g.save();
      g.translate(lonX(lon) + off, latY(lat));
      if (rot) g.rotate(rot);
      g.beginPath();
      g.ellipse(0, 0, rx / 360 * TEX_W, ry / 180 * TEX_H, 0, 0, TAU);
      g.fillStyle = fill;
      g.fill();
      g.restore();
    }
  }
  function paintBoldMarkings(g, name) {
    if (name === "Mercury") {
      // dark maria blotches, bright highlands and one bright rayed crater
      const dark = [[-140, 20, 34, 20], [-60, -25, 28, 18], [30, 35, 26, 16], [110, -10, 36, 22], [170, 40, 22, 14], [-10, -50, 24, 12]];
      for (const [lo, la, rx, ry] of dark) spot(g, lo, la, rx, ry, "rgba(70,72,84,0.78)");
      const bright = [[-100, -5, 18, 12], [70, 10, 20, 12], [150, -40, 16, 10], [-20, 55, 18, 9]];
      for (const [lo, la, rx, ry] of bright) spot(g, lo, la, rx, ry, "rgba(245,246,250,0.70)");
      // rayed crater: bright centre with rays
      const rl = -30, ra = 5;
      g.save(); g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 3;
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * TAU;
        g.beginPath(); g.moveTo(lonX(rl), latY(ra));
        g.lineTo(lonX(rl) + Math.cos(a) * 34, latY(ra) + Math.sin(a) * 30); g.stroke();
      }
      g.restore();
      spot(g, rl, ra, 7, 7, "rgba(255,255,255,0.95)");
    } else if (name === "Venus") {
      // bold swirling V-shaped (chevron) cloud streaks, bright ivory over deep amber
      g.lineCap = "round";
      for (let k = 0; k < 6; k++) {
        const lon0 = -180 + k * 60 + 15;
        for (const [w, col] of [[16, "rgba(150,78,8,0.55)"], [9, "rgba(255,250,225,0.88)"]]) {
          for (const off of [-TEX_W, 0, TEX_W]) {
            g.beginPath();
            const x0 = lonX(lon0) + off;
            g.moveTo(x0 - 46, latY(62));
            g.quadraticCurveTo(x0 - 10, latY(20), x0 + 26, latY(0));
            g.quadraticCurveTo(x0 - 10, latY(-20), x0 - 46, latY(-62));
            g.strokeStyle = col; g.lineWidth = w; g.stroke();
          }
        }
      }
    } else if (name === "Mars") {
      const dark = [[-70, -15, 30, 16], [20, 20, 26, 14], [100, -25, 34, 16], [160, 10, 22, 14], [-150, 30, 24, 12]];
      for (const [lo, la, rx, ry] of dark) spot(g, lo, la, rx, ry, "rgba(72,26,18,0.80)");
      const light = [[-20, -35, 20, 12], [60, -5, 18, 12], [140, 35, 18, 10], [-120, -40, 18, 10]];
      for (const [lo, la, rx, ry] of light) spot(g, lo, la, rx, ry, "rgba(255,196,110,0.78)");
      // crisp polar caps
      g.fillStyle = "rgba(255,255,255,0.96)";
      g.fillRect(0, 0, TEX_W, latY(76));
      g.fillRect(0, latY(-74), TEX_W, TEX_H - latY(-74));
    } else if (name === "Jupiter") {
      // Great Red Spot made bolder + white and dark storm ovals + eddies along the bands
      spot(g, -55, -22, 20, 10, "rgba(200,36,20,1)");
      spot(g, -55, -22, 12, 6, "rgba(245,100,62,1)");
      const ovals = [[40, -33, 12, 6, "rgba(255,255,250,0.95)"], [140, -33, 10, 5, "rgba(255,255,250,0.95)"],
                     [-150, 18, 13, 6, "rgba(110,40,22,0.90)"], [90, 30, 12, 5, "rgba(255,250,235,0.92)"],
                     [10, 8, 14, 4, "rgba(120,46,24,0.85)"], [-110, -8, 16, 4, "rgba(255,255,245,0.85)"]];
      for (const [lo, la, rx, ry, col] of ovals) spot(g, lo, la, rx, ry, col);
    } else if (name === "Saturn") {
      const ovals = [[-120, 10, 30, 9, "rgba(255,253,236,0.98)"], [-40, -16, 26, 9, "rgba(128,70,14,0.92)"],
                     [50, 20, 28, 9, "rgba(255,252,228,0.98)"], [130, -4, 32, 8, "rgba(140,78,16,0.90)"],
                     [-160, -30, 22, 8, "rgba(255,255,245,0.95)"], [0, 36, 24, 8, "rgba(140,80,18,0.85)"]];
      for (const [lo, la, rx, ry, col] of ovals) spot(g, lo, la, rx, ry, col);
    } else if (name === "Uranus") {
      // crisp bright storm spot and band streaks (in body latitude; the globe is drawn with the axis tilted)
      spot(g, 20, 20, 24, 14, "rgba(245,255,255,0.98)");
      spot(g, 20, 20, 13, 8, "rgba(255,255,255,1)");
      spot(g, -140, -20, 22, 12, "rgba(8,96,140,0.85)");
      spot(g, 150, 5, 22, 4, "rgba(235,255,255,0.70)");
      spot(g, -60, 45, 26, 4, "rgba(230,255,255,0.65)");
    } else if (name === "Neptune") {
      spot(g, 40, -18, 26, 14, "rgba(2,6,48,0.98)");
      spot(g, 40, -18, 14, 7, "rgba(4,12,70,0.98)");
      const clouds = [[-60, -40, 34, 6], [120, -30, 30, 5.5], [-150, 20, 32, 6], [10, 35, 26, 5], [80, 6, 22, 5]];
      for (const [lo, la, rx, ry] of clouds) spot(g, lo, la, rx, ry, "rgba(235,245,255,0.92)");
    }
  }

  function buildSunTexture() {
    const c = makeCanvas(TEX_W, TEX_H), g = c.getContext("2d");
    const img = g.createImageData(TEX_W, TEX_H), d = img.data;
    for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
      const n = cyl(x / TEX_W, y / TEX_H, 10, 51, 3) - 0.5;
      const i = (y * TEX_W + x) * 4;
      d[i] = clamp(255 + n * 30, 0, 255); d[i + 1] = clamp(196 + n * 50, 0, 255); d[i + 2] = clamp(80 + n * 60, 0, 255); d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // subtle dark sunspot groups and bright active regions (faculae)
    const spots = [[-120, 15, 9], [-112, 12, 6], [20, -18, 10], [28, -15, 5], [140, 22, 7], [-40, -8, 5]];
    for (const [lo, la, r] of spots) { spot(g, lo, la, r * 1.6, r * 1.6, "rgba(200,90,20,0.55)"); spot(g, lo, la, r, r, "rgba(90,30,6,0.85)"); }
    for (const [lo, la, rx, ry] of [[-90, 20, 18, 7], [50, -22, 20, 7], [160, 10, 14, 6], [-10, 30, 16, 6]]) spot(g, lo, la, rx, ry, "rgba(255,250,210,0.55)");
    return c;
  }

  const textures = {};
  function textureFor(name) {
    if (!textures[name]) textures[name] = name === "Earth" ? buildEarthTexture() : name === "Sun" ? buildSunTexture() : buildGenericTexture(name);
    return textures[name];
  }

  /* ---------------- sphere rendering ---------------- */
  // View geometry: camera elevation EL above the ecliptic. squash = sin(EL).
  const EL = 36 * RAD;
  const SIN_EL = Math.sin(EL), COS_EL = Math.cos(EL);

  // Render a lit sphere. light = unit vector toward the Sun in ecliptic coords.
  // opts: rot (texture rotation, deg), clouds (bool), tilt ignored.
  // Sidereal rotation periods in hours; negative = retrograde spin (Venus, Uranus).
  const SPIN_HOURS = {
    Sun: 25.38 * 24, Mercury: 58.65 * 24, Venus: -243.02 * 24, Earth: 23.934, Mars: 24.623,
    Jupiter: 9.925, Saturn: 10.656, Uranus: -17.24, Neptune: 16.11,
  };
  // Body spin angle (deg) at Julian date jd, measured from J2000.0.
  function spinAngle(name, jd) {
    const hours = (jd - 2451545.0) * 24;
    return mod(hours / SPIN_HOURS[name] * 360, 360);
  }
  // Uranus spins on its side: axial tilt ~98°, pole lying close to the ecliptic plane.
  const URANUS_TILT = 98 * RAD;
  const URANUS_POLE_LON = 255 * RAD; // arbitrary but fixed direction of the pole in the ecliptic

  // Per-pixel geometry of a sphere of a given size: independent of rotation and (for lighting) cheap to reuse.
  const geomCache = new Map();
  function sphereGeometry(name, size) {
    const key = name + ":" + size;
    let G = geomCache.get(key);
    if (G) return G;
    const R0 = size / 2;
    const idx = [], lon0 = [], vv = [], exA = [], eyA = [], ezA = [], alpha = [], nzA = [];
    const tilt = name === "Uranus" ? URANUS_TILT : 0;
    // pole axis and two equatorial basis vectors for the body frame
    let P, E1, E2;
    if (tilt) {
      const pl = URANUS_POLE_LON;
      P = [Math.sin(tilt) * Math.cos(pl), Math.sin(tilt) * Math.sin(pl), Math.cos(tilt)];
      E1 = [-Math.sin(pl), Math.cos(pl), 0];
      E2 = [P[1] * E1[2] - P[2] * E1[1], P[2] * E1[0] - P[0] * E1[2], P[0] * E1[1] - P[1] * E1[0]];
    }
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const dx = (px + 0.5 - R0) / (R0 - 1);
        const dy = (py + 0.5 - R0) / (R0 - 1);
        const rr = dx * dx + dy * dy;
        const edge = (1 - Math.sqrt(rr)) * (R0 - 1);
        if (edge < -1) continue;
        const nx = dx, nyUp = -dy;
        const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
        const ex = nx;
        const ey = nyUp * SIN_EL - nz * COS_EL;
        const ez = nyUp * COS_EL + nz * SIN_EL;
        let lon, lat;
        if (tilt) {
          const bz = ex * P[0] + ey * P[1] + ez * P[2];
          const b1 = ex * E1[0] + ey * E1[1] + ez * E1[2];
          const b2 = ex * E2[0] + ey * E2[1] + ez * E2[2];
          lon = Math.atan2(b2, b1) * DEG;
          lat = Math.asin(clamp(bz, -1, 1)) * DEG;
        } else {
          lon = Math.atan2(ey, ex) * DEG;
          lat = Math.asin(clamp(ez, -1, 1)) * DEG;
        }
        idx.push((py * size + px) * 4);
        lon0.push(lon); vv.push((90 - lat) / 180);
        exA.push(ex); eyA.push(ey); ezA.push(ez); nzA.push(nz);
        alpha.push(Math.round(255 * clamp(edge + 0.5, 0, 1)));
      }
    }
    G = { size, n: idx.length, idx: Int32Array.from(idx), lon0: Float32Array.from(lon0), vv: Float32Array.from(vv),
      ex: Float32Array.from(exA), ey: Float32Array.from(eyA), ez: Float32Array.from(ezA), nz: Float32Array.from(nzA), alpha: Uint8ClampedArray.from(alpha) };
    if (geomCache.size > 40) geomCache.clear();
    geomCache.set(key, G);
    return G;
  }

  const texData = {};
  function texPixels(name) {
    if (!texData[name]) {
      const tex = textureFor(name);
      const base = name === "Earth" ? tex.base : tex;
      texData[name] = { bd: base.getContext("2d").getImageData(0, 0, TEX_W, TEX_H).data,
        cd: name === "Earth" ? tex.clouds.getContext("2d").getImageData(0, 0, TEX_W, TEX_H).data : null };
    }
    return texData[name];
  }
  const spritePool = new Map();

  // Render a lit sphere with surface markings rotated by rotDeg about the body's spin axis.
  // The Sun is self-luminous: limb darkening only, no terminator.
  function renderSphere(name, size, light, rotDeg) {
    const G = sphereGeometry(name, size);
    let pool = spritePool.get(name);
    if (!pool || pool.c.width !== size) {
      const c = makeCanvas(size, size), g = c.getContext("2d");
      pool = { c, g, img: g.createImageData(size, size) };
      spritePool.set(name, pool);
    }
    const d = pool.img.data;
    d.fill(0);
    const tp = texPixels(name);
    const bd = tp.bd, cd = tp.cd;
    const isSun = name === "Sun";
    const amb = 0.30;
    const rotU = rotDeg / 360;
    for (let k = 0; k < G.n; k++) {
      const i = G.idx[k];
      let u = (G.lon0[k] + 180) / 360 - rotU;
      u -= Math.floor(u);
      const v = G.vv[k];
      // bilinear sample
      let fx = u * TEX_W - 0.5, fy = v * TEX_H - 0.5;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0;
      const xa = mod(x0, TEX_W), xb = mod(x0 + 1, TEX_W);
      const ya = fy < 0 ? 0 : y0 > TEX_H - 1 ? TEX_H - 1 : y0;
      const yb = Math.min(TEX_H - 1, ya + 1);
      const r0 = (ya * TEX_W) * 4, r1 = (yb * TEX_W) * 4;
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      let r = bd[r0 + xa * 4] * w00 + bd[r0 + xb * 4] * w10 + bd[r1 + xa * 4] * w01 + bd[r1 + xb * 4] * w11;
      let gg = bd[r0 + xa * 4 + 1] * w00 + bd[r0 + xb * 4 + 1] * w10 + bd[r1 + xa * 4 + 1] * w01 + bd[r1 + xb * 4 + 1] * w11;
      let b = bd[r0 + xa * 4 + 2] * w00 + bd[r0 + xb * 4 + 2] * w10 + bd[r1 + xa * 4 + 2] * w01 + bd[r1 + xb * 4 + 2] * w11;
      if (cd) {
        let uc = u + 0.013; uc -= Math.floor(uc);
        let cx0f = uc * TEX_W - 0.5;
        const cx0 = Math.floor(cx0f), ctx_ = cx0f - cx0;
        const ca0 = mod(cx0, TEX_W), cb0 = mod(cx0 + 1, TEX_W);
        const c00 = (1 - ctx_) * (1 - ty), c10 = ctx_ * (1 - ty), c01 = (1 - ctx_) * ty, c11 = ctx_ * ty;
        const cr = cd[r0 + ca0 * 4] * c00 + cd[r0 + cb0 * 4] * c10 + cd[r1 + ca0 * 4] * c01 + cd[r1 + cb0 * 4] * c11;
        const cg = cd[r0 + ca0 * 4 + 1] * c00 + cd[r0 + cb0 * 4 + 1] * c10 + cd[r1 + ca0 * 4 + 1] * c01 + cd[r1 + cb0 * 4 + 1] * c11;
        const cb = cd[r0 + ca0 * 4 + 2] * c00 + cd[r0 + cb0 * 4 + 2] * c10 + cd[r1 + ca0 * 4 + 2] * c01 + cd[r1 + cb0 * 4 + 2] * c11;
        const cal = (cd[r0 + ca0 * 4 + 3] * c00 + cd[r0 + cb0 * 4 + 3] * c10 + cd[r1 + ca0 * 4 + 3] * c01 + cd[r1 + cb0 * 4 + 3] * c11) / 255 * 0.92;
        r = lerp(r, cr, cal); gg = lerp(gg, cg, cal); b = lerp(b, cb, cal);
      }
      let shade;
      if (isSun) {
        shade = 0.55 + 0.45 * Math.pow(G.nz[k], 0.55); // limb darkening
      } else {
        const mu = G.ex[k] * light[0] + G.ey[k] * light[1] + G.ez[k] * light[2];
        const lit = smooth(-0.08, 0.10, mu);
        const diffuse = mu > 0 ? mu : 0;
        const day = 0.62 + 0.42 * Math.pow(diffuse, 0.7);
        shade = lerp(amb, day, lit);
      }
      d[i] = r * shade;
      d[i + 1] = gg * shade;
      d[i + 2] = b * shade;
      d[i + 3] = G.alpha[k];
    }
    pool.g.putImageData(pool.img, 0, 0);
    return pool.c;
  }

  // Moon: NASA near-side photo with Earth-view phase shading (waxing lit on the right).
  let moonCache = { key: "", canvas: null };
  function renderMoon(k, waxing, size) {
    size = clamp(size | 0, 32, 256);
    const key = size + ":" + k.toFixed(3) + ":" + (waxing ? "w" : "n") + ":" + (moonPhoto ? "p" : "f");
    if (moonCache.key === key) return moonCache.canvas;
    const c = makeCanvas(size, size), g = c.getContext("2d");
    if (moonPhoto) { g.imageSmoothingQuality = "high"; g.drawImage(moonPhoto, 0, 0, size, size); }
    else { g.fillStyle = "#b9bcc4"; g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 0.5, 0, TAU); g.fill(); }
    const img = g.getImageData(0, 0, size, size), d = img.data;
    const cosI = 2 * k - 1, sinI = Math.sqrt(Math.max(0, 1 - cosI * cosI));
    const R0 = size / 2, soft = 0.05, earth = 0.08 + 0.07 * (1 - k);
    for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
      const idx = (py * size + px) * 4;
      let x = (px + 0.5 - R0) / (R0 - 0.5);
      const y = (py + 0.5 - R0) / (R0 - 0.5);
      if (!waxing) x = -x;
      const rr = x * x + y * y;
      const z = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
      const mu = x * sinI + z * cosI;
      const lit = smooth(-soft, soft, mu);
      const limb = 0.86 + 0.14 * Math.pow(z, 0.6);
      const shade = lerp(earth, limb, lit);
      if (d[idx + 3] === 0 && rr < 0.96) d[idx + 3] = 255;
      const v0 = d[idx] / 255;
      const lifted = Math.pow(clamp((v0 - 0.05) / 0.53, 0, 1), 0.78);
      const vLit = lerp(v0, lifted, 0.92 * lit) * 255;
      d[idx] = vLit * shade * lerp(0.80, 0.985, lit);
      d[idx + 1] = vLit * shade * lerp(0.86, 0.992, lit);
      d[idx + 2] = Math.min(255, vLit * shade * lerp(1.02, 1.0, lit) + 3 * lit);
    }
    g.putImageData(img, 0, 0);
    moonCache = { key, canvas: c };
    return c;
  }

  /* ---------------- face ---------------- */
  // Artistic orbit radii (fraction of the outer orbit radius) and planet display radii (fraction of dial R).
  const ORBIT = { Mercury: 0.19, Venus: 0.295, Earth: 0.405, Mars: 0.515, Jupiter: 0.645, Saturn: 0.765, Uranus: 0.875, Neptune: 0.975 };
  const PRAD = { Mercury: 0.021, Venus: 0.032, Earth: 0.038, Mars: 0.026, Jupiter: 0.056, Saturn: 0.047, Uranus: 0.037, Neptune: 0.036 };
  const TINT = {
    Mercury: "rgba(205,210,225,", Venus: "rgba(255,196,70,", Earth: "rgba(80,160,255,", Mars: "rgba(255,90,50,",
    Jupiter: "rgba(255,180,100,", Saturn: "rgba(255,205,110,", Uranus: "rgba(90,235,240,", Neptune: "rgba(70,120,255,",
  };

  const solarSystem = {
    id: "solarsystem",
    name: "Solar System",
    kind: "analog",
    bg: "#03040a",
    readout: true,

    mount(host) {
      const wrap = document.createElement("div");
      wrap.className = "ss-wrap";
      const cv = document.createElement("canvas");
      cv.className = "ss-canvas";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label", "Solar System clock: tilted 3D orrery with the Sun, eight planets in their real positions, and the Moon showing its real phase");
      wrap.appendChild(cv);
      host.appendChild(wrap);
      this.wrap = wrap; this.canvas = cv; this.ctx = cv.getContext("2d");
      this.base = null; this.baseKey = "";
      this.sprites = new Map();
      this.ro = new ResizeObserver(() => { this.resize(); if (this.lastT) this.update(this.lastT); });
      this.ro.observe(wrap);
      this.resize();
      loadMoonPhoto(() => { this.moonSpriteKey = ""; if (this.lastT && this.canvas.isConnected) this.update(this.lastT); });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.baseKey = ""; if (this.lastT && this.canvas.isConnected) this.update(this.lastT); });
    },

    unmount() { if (this.ro) this.ro.disconnect(); },

    resize() {
      const r = this.wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.baseKey = ""; this.sprites.clear(); this.moonSpriteKey = "";
    },

    geom() {
      const w = this.w, h = this.h;
      this.cx = w / 2; this.cy = h / 2;
      this.R = Math.max(40, Math.min(w, h) * 0.47);
      this.Ri = this.R * 0.845;            // inner edge of the chapter ring
      this.Ro = this.Ri * 0.93;            // Neptune orbit radius (major axis)
    },

    // Ecliptic -> screen. lon in degrees, rho = radius in px (major axis), z optional.
    project(lonDeg, rho, z) {
      const l = lonDeg * RAD;
      const ex = rho * Math.cos(l), ey = rho * Math.sin(l);
      return this.projectXYZ(ex, ey, z || 0);
    },
    projectXYZ(ex, ey, ez) {
      const depth = -ey * COS_EL + ez * SIN_EL;           // toward viewer
      const ps = 1 + 0.07 * (depth / this.Ro);            // subtle perspective scaling
      return {
        x: this.cx + ex * ps,
        y: this.cy - (ey * SIN_EL + ez * COS_EL) * ps,
        depth, ps,
      };
    },

    /* ---------- static layer: space, starfield, bezel, numerals ---------- */
    renderBase() {
      const key = this.w + "x" + this.h + "@" + this.dpr;
      if (this.baseKey === key && this.base) return;
      const dpr = this.dpr;
      const c = this.base && this.base.width === this.canvas.width && this.base.height === this.canvas.height ? this.base : makeCanvas(this.canvas.width, this.canvas.height);
      const g = c.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { cx, cy, R, Ri } = this;
      const w = this.w, h = this.h;
      // deep space backdrop
      const bg = g.createRadialGradient(cx, cy, R * 0.1, cx, cy, Math.max(w, h) * 0.75);
      bg.addColorStop(0, "#070b1c"); bg.addColorStop(0.55, "#04060f"); bg.addColorStop(1, "#010207");
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      // faint nebula wisps
      const neb = (x, y, r, col) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
      neb(cx - R * 0.5, cy - R * 0.45, R * 0.7, "rgba(70,50,150,0.10)");
      neb(cx + R * 0.55, cy + R * 0.35, R * 0.65, "rgba(20,90,140,0.09)");
      neb(cx + R * 0.2, cy - R * 0.7, R * 0.5, "rgba(140,50,110,0.06)");

      // dial disc clip for stars
      g.save();
      g.beginPath(); g.arc(cx, cy, Ri, 0, TAU); g.clip();
      const disc = g.createRadialGradient(cx, cy - R * 0.1, R * 0.05, cx, cy, Ri);
      disc.addColorStop(0, "#0a1028"); disc.addColorStop(0.7, "#05081a"); disc.addColorStop(1, "#02030a");
      g.fillStyle = disc; g.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
      // starfield: crisp tiny points
      const N = 260;
      for (let i = 0; i < N; i++) {
        const a = hash(i * 1.7 + 0.3) * TAU;
        const rr = Math.sqrt(hash(i * 2.9 + 1.1)) * Ri * 0.99;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        const m = hash(i * 4.3 + 2.2);
        const s = (m > 0.93 ? 1.25 : m > 0.7 ? 0.9 : 0.6) * Math.max(0.8, R / 380);
        const al = 0.35 + 0.6 * hash(i * 5.1 + 3.3);
        const tint = hash(i * 6.7 + 4.4);
        g.fillStyle = tint > 0.85 ? "rgba(190,210,255," + al + ")" : tint < 0.12 ? "rgba(255,220,180," + al + ")" : "rgba(240,244,255," + al + ")";
        g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
        if (m > 0.965) { g.fillStyle = "rgba(200,220,255," + al * 0.18 + ")"; g.beginPath(); g.arc(x, y, s * 3.2, 0, TAU); g.fill(); }
      }
      g.restore();

      // bezel: dark brushed metal with gold trim
      const bez = g.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.6, cx, cy, R * 1.02);
      bez.addColorStop(0, "#3a3f4d"); bez.addColorStop(0.35, "#1d212c"); bez.addColorStop(0.75, "#10131b"); bez.addColorStop(1, "#232733");
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.arc(cx, cy, Ri, 0, TAU, true); g.fillStyle = bez; g.fill("evenodd");
      // brushed streaks
      g.save();
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.arc(cx, cy, Ri, 0, TAU, true); g.clip("evenodd");
      for (let i = 0; i < 220; i++) {
        const a = hash(i * 9.1) * TAU;
        const r0 = Ri + hash(i * 3.7) * (R - Ri);
        g.strokeStyle = "rgba(255,255,255," + (0.015 + 0.04 * hash(i * 2.3)) + ")";
        g.lineWidth = 0.6;
        g.beginPath(); g.arc(cx, cy, r0, a, a + 0.25 + hash(i) * 0.4); g.stroke();
      }
      g.restore();
      // gold trim rings
      const gold = (r0, lw, a0) => {
        const gg = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
        gg.addColorStop(0, "#fff1c2"); gg.addColorStop(0.3, "#d4a94f"); gg.addColorStop(0.55, "#8a6522"); gg.addColorStop(0.8, "#e8c36a"); gg.addColorStop(1, "#7a5a1e");
        g.beginPath(); g.arc(cx, cy, r0, 0, TAU); g.strokeStyle = gg; g.lineWidth = lw; g.globalAlpha = a0 == null ? 1 : a0; g.stroke(); g.globalAlpha = 1;
      };
      gold(R - R * 0.006, Math.max(1, R * 0.008));
      gold(Ri + R * 0.004, Math.max(1, R * 0.006));
      g.beginPath(); g.arc(cx, cy, Ri - R * 0.004, 0, TAU); g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = Math.max(1, R * 0.006); g.stroke();

      // minute ticks & numerals
      const rTickOut = R * 0.985;
      for (let i = 0; i < 60; i++) {
        const a = (i * 6 - 90) * RAD;
        const hour = i % 5 === 0;
        const len = hour ? R * 0.040 : R * 0.020;
        const r1 = Ri + R * 0.012, r2 = r1 + len;
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
        g.strokeStyle = hour ? "rgba(246,222,160,0.95)" : "rgba(220,226,240,0.55)";
        g.lineWidth = hour ? Math.max(1.2, R * 0.006) : Math.max(0.7, R * 0.0028);
        g.stroke();
      }
      void rTickOut;
      const fs = R * 0.074;
      g.font = "600 " + fs.toFixed(1) + "px Inter, system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle";
      const rn = Ri + (R - Ri) * 0.62;
      for (let n = 1; n <= 12; n++) {
        const a = (n * 30 - 90) * RAD;
        const x = cx + Math.cos(a) * rn, y = cy + Math.sin(a) * rn;
        g.lineWidth = Math.max(1.5, R * 0.008); g.strokeStyle = "rgba(0,0,0,0.65)"; g.lineJoin = "round";
        g.strokeText(String(n), x, y + fs * 0.03);
        const tg = g.createLinearGradient(x, y - fs * 0.5, x, y + fs * 0.5);
        tg.addColorStop(0, "#fff4d0"); tg.addColorStop(1, "#d9b25e");
        g.fillStyle = tg;
        g.fillText(String(n), x, y + fs * 0.03);
      }
      // outer drop shadow edge
      g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.strokeStyle = "rgba(0,0,0,0.7)"; g.lineWidth = Math.max(1, R * 0.006); g.stroke();

      this.base = c; this.baseKey = key;
    },

    sprite(name, radiusPx, light, rotDeg) {
      const size = Math.max(12, Math.ceil(radiusPx * 2 * this.dpr) + 2);
      const lq = name === "Sun" ? "sun" : light.map((v) => Math.round(v * 40) / 40).join(",");
      const rq = Math.round(mod(rotDeg, 360) * 2) / 2; // 0.5° steps: smooth, and cacheable between frames
      const key = name + ":" + size + ":" + lq + ":" + rq;
      void key;
      // renderSphere reuses a per-body canvas that is drawn immediately by the caller.
      return renderSphere(name, size, light || [0, 0, 1], rq);
    },

    /* ---------- frame ---------- */
    update(t) {
      this.lastT = t;
      if (!this.w || !this.h) return;
      this.geom();
      this.renderBase();
      const ctx = this.ctx, dpr = this.dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const sys = computeSystem(t.date);
      this.lastSys = sys;
      this.sunJd = sys.jd;
      const { cx, cy, R, Ri, Ro } = this;

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri - R * 0.006, 0, TAU); ctx.clip();

      // bodies
      const bodies = [];
      const byName = {};
      for (const p of sys.planets) {
        const rho = ORBIT[p.name] * Ro;
        const pr = this.project(p.lon, rho, 0);
        const b = { kind: "planet", name: p.name, lon: p.lon, rho, x: pr.x, y: pr.y, depth: pr.depth, ps: pr.ps, r: Math.max(2.5, R * PRAD[p.name]) * pr.ps };
        bodies.push(b); byName[p.name] = b;
      }
      const earth = byName.Earth;
      // Moon: geocentric ecliptic longitude, small orbit around Earth
      const moonRho = Math.max(earth.r * 2.45, R * 0.072);
      const ml = sys.moon.lon * RAD;
      const mOff = this.projectXYZ(earth.rho * Math.cos(earth.lon * RAD) + moonRho * Math.cos(ml), earth.rho * Math.sin(earth.lon * RAD) + moonRho * Math.sin(ml), 0);
      const moon = { kind: "moon", name: "Moon", x: mOff.x, y: mOff.y, depth: mOff.depth, r: Math.max(3, earth.r * 0.50) };

      // draw list with depth sorting
      const items = [];
      // orbit arcs
      const SEG = 6; // degrees per segment
      for (const name of ORDER) {
        const rho = ORBIT[name] * Ro;
        for (let a = 0; a < 360; a += SEG) {
          const p0 = this.project(a, rho), p1 = this.project(a + SEG + 0.4, rho);
          const mid = this.project(a + SEG / 2, rho);
          items.push({ depth: mid.depth, order: 0, draw: () => this.drawOrbitSeg(ctx, p0, p1, mid, name, rho) });
        }
      }
      // lunar orbit ring
      for (let a = 0; a < 360; a += 12) {
        const pt = (ang) => { const q = ang * RAD; return this.projectXYZ(earth.rho * Math.cos(earth.lon * RAD) + moonRho * Math.cos(q), earth.rho * Math.sin(earth.lon * RAD) + moonRho * Math.sin(q), 0); };
        const p0 = pt(a), p1 = pt(a + 12.6), mid = pt(a + 6);
        items.push({ depth: mid.depth, order: 0, draw: () => {
          const front = clamp(0.5 - mid.depth / (2 * moonRho * COS_EL + 1e-6), 0, 1);
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = "rgba(210,220,240," + (0.22 + 0.38 * front).toFixed(3) + ")";
          ctx.lineWidth = Math.max(0.6, R * 0.0022);
          ctx.stroke();
        } });
      }
      items.push({ depth: 0, order: 1, draw: () => this.drawSun(ctx) });
      for (const b of bodies) items.push({ depth: b.depth, order: 2, draw: () => this.drawPlanet(ctx, b, sys) });
      items.push({ depth: moon.depth, order: 2, draw: () => this.drawMoon(ctx, moon, sys) });
      items.sort((a, b) => (a.depth - b.depth) || (a.order - b.order));
      for (const it of items) it.draw();

      ctx.restore();

      this.paintHands(ctx, t);
      // labels and the phase caption sit above the hands so names stay readable when a hand passes
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Ri - R * 0.006, 0, TAU); ctx.clip();
      this.drawLabels(ctx, bodies, moon, earth);
      ctx.restore();
      this.drawCaption(ctx, sys);

      // debug/inspection data
      const lon = {};
      for (const p of sys.planets) lon[p.name] = +p.lon.toFixed(3);
      this.canvas.dataset.longitudes = JSON.stringify(lon);
      const spins = {};
      for (const n of Object.keys(SPIN_HOURS)) spins[n] = +spinAngle(n, sys.jd).toFixed(2);
      this.canvas.dataset.spin = JSON.stringify(spins);
      this.canvas.dataset.moon = sys.moon.phase + " " + Math.round(sys.moon.illum * 100) + "% elong " + sys.moon.elong.toFixed(2);
    },

    drawOrbitSeg(ctx, p0, p1, mid, name, rho) {
      const R = this.R;
      // front arc (near viewer, depth > 0) brighter, back arc softer
      const front = clamp(0.5 + mid.depth / (2 * rho * COS_EL), 0, 1);
      const alpha = 0.16 + 0.50 * Math.pow(front, 1.3);
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = TINT[name] + alpha.toFixed(3) + ")";
      ctx.lineWidth = Math.max(0.7, R * (0.0024 + 0.0022 * front));
      ctx.lineCap = "round";
      ctx.stroke();
      if (front > 0.55) {
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
        ctx.strokeStyle = "rgba(255,255,255," + (0.10 * front).toFixed(3) + ")";
        ctx.lineWidth = Math.max(0.4, R * 0.0012);
        ctx.stroke();
      }
    },

    drawSun(ctx) {
      const { cx, cy, R } = this;
      const rs = R * 0.072;
      // corona
      let g = ctx.createRadialGradient(cx, cy, rs * 0.6, cx, cy, rs * 4.2);
      g.addColorStop(0, "rgba(255,190,80,0.42)"); g.addColorStop(0.25, "rgba(255,150,50,0.16)"); g.addColorStop(0.6, "rgba(255,110,30,0.05)"); g.addColorStop(1, "rgba(255,100,20,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rs * 4.2, 0, TAU); ctx.fill();
      g = ctx.createRadialGradient(cx, cy, rs * 0.8, cx, cy, rs * 1.9);
      g.addColorStop(0, "rgba(255,226,140,0.75)"); g.addColorStop(0.5, "rgba(255,170,60,0.30)"); g.addColorStop(1, "rgba(255,140,40,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, rs * 1.9, 0, TAU); ctx.fill();
      // photosphere
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, rs, 0, TAU); ctx.clip();
      const pg = ctx.createRadialGradient(cx - rs * 0.15, cy - rs * 0.15, rs * 0.05, cx, cy, rs);
      pg.addColorStop(0, "#fffdf2"); pg.addColorStop(0.35, "#ffe9a0"); pg.addColorStop(0.7, "#ffb43c"); pg.addColorStop(0.92, "#f27a14"); pg.addColorStop(1, "#c8500a");
      ctx.fillStyle = pg; ctx.fillRect(cx - rs, cy - rs, rs * 2, rs * 2);
      const sunSpr = this.sprite("Sun", rs, null, spinAngle("Sun", this.sunJd || 2451545.0));
      ctx.globalAlpha = 0.92;
      ctx.drawImage(sunSpr, cx - rs, cy - rs, rs * 2, rs * 2);
      ctx.globalAlpha = 1;
      // granulation
      for (let i = 0; i < 70; i++) {
        const a = hash(i * 3.3) * TAU, rr = Math.sqrt(hash(i * 7.7)) * rs * 0.95;
        const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
        const s = rs * (0.05 + 0.08 * hash(i * 1.9));
        ctx.fillStyle = hash(i * 5.5) > 0.5 ? "rgba(255,250,220,0.16)" : "rgba(220,100,10,0.14)";
        ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // hot core
      const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rs * 0.55);
      cg.addColorStop(0, "rgba(255,255,250,0.85)"); cg.addColorStop(1, "rgba(255,240,190,0)");
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(cx, cy, rs * 0.55, 0, TAU); ctx.fill();
    },

    lightFor(b) {
      // unit vector from the planet toward the Sun (artistic: radial inward), ecliptic frame
      const l = b.lon * RAD;
      return [-Math.cos(l), -Math.sin(l), 0];
    },

    drawPlanet(ctx, b, sys) {
      const R = this.R;
      const light = this.lightFor(b);
      const rot = spinAngle(b.name, sys.jd);
      const spr = this.sprite(b.name, b.r, light, rot);
      // soft atmosphere glow
      const glowCol = { Earth: "rgba(70,150,255,0.35)", Venus: "rgba(255,200,90,0.30)", Uranus: "rgba(90,230,240,0.28)", Neptune: "rgba(60,110,255,0.32)", Mars: "rgba(255,90,50,0.18)", Jupiter: "rgba(255,190,120,0.18)", Saturn: "rgba(255,210,120,0.20)" }[b.name];
      if (glowCol) {
        const gg = ctx.createRadialGradient(b.x, b.y, b.r * 0.9, b.x, b.y, b.r * 1.45);
        gg.addColorStop(0, glowCol); gg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.45, 0, TAU); ctx.fill();
      }
      if (b.name === "Saturn") this.drawRings(ctx, b, "saturn", true);
      if (b.name === "Uranus") this.drawRings(ctx, b, "uranus", true);
      ctx.drawImage(spr, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      // faint limb line so a planet showing its night side keeps a crisp silhouette
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.strokeStyle = "rgba(220,228,245,0.28)"; ctx.lineWidth = Math.max(0.6, R * 0.0018); ctx.stroke();
      if (b.name === "Saturn") this.drawRings(ctx, b, "saturn", false);
      if (b.name === "Uranus") this.drawRings(ctx, b, "uranus", false);
      void R;
    },

    // Ring system. back=true draws the half behind the globe, false the front half.
    drawRings(ctx, b, kind, back) {
      const r = b.r;
      ctx.save();
      ctx.translate(b.x, b.y);
      const sat = kind === "saturn";
      const tilt = sat ? -0.38 : 1.25;
      ctx.rotate(tilt);
      const ext = sat ? r * 2.6 : r * 2.0;
      ctx.beginPath();
      if (back) ctx.rect(-ext, -ext, ext * 2, ext);
      else ctx.rect(-ext, 0, ext * 2, ext);
      ctx.clip();
      // light direction in ring frame: sun is toward centre; approximate ring brightness
      const rings = sat
        ? [[1.25, 1.52, "rgba(214,176,104,0.70)"], [1.52, 1.62, "rgba(60,44,26,0.55)"], [1.62, 2.02, "rgba(246,222,160,0.95)"], [2.02, 2.12, "rgba(250,236,190,0.75)"], [2.14, 2.30, "rgba(206,170,104,0.70)"]]
        : [[1.62, 1.70, "rgba(200,240,245,0.55)"]];
      const flat = sat ? 0.36 : 0.30;
      for (const [r0, r1, col] of rings) {
        const rm = (r0 + r1) / 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * rm, r * rm * flat, 0, 0, TAU);
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(0.6, r * (r1 - r0));
        ctx.stroke();
      }
      ctx.restore();
    },

    drawMoon(ctx, m, sys) {
      const size = Math.max(32, Math.ceil(m.r * 2 * this.dpr) + 2);
      const spr = renderMoon(sys.moon.illum, sys.moon.waxing, size);
      // faint halo
      const gg = ctx.createRadialGradient(m.x, m.y, m.r * 0.9, m.x, m.y, m.r * 1.8);
      gg.addColorStop(0, "rgba(220,226,240,0.22)"); gg.addColorStop(1, "rgba(220,226,240,0)");
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 1.8, 0, TAU); ctx.fill();
      ctx.drawImage(spr, m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
    },

    /* ---------- labels with collision avoidance ---------- */
    drawLabels(ctx, bodies, moon, earth) {
      const { cx, cy, R, Ri } = this;
      const fs = Math.max(8.5, R * 0.027);
      ctx.font = "600 " + fs.toFixed(1) + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const placed = [];
      const obstacles = bodies.map((b) => ({ x: b.x, y: b.y, r: b.r * (b.name === "Saturn" ? 2.3 : b.name === "Uranus" ? 1.7 : 1.15) + 1 }));
      obstacles.push({ x: moon.x, y: moon.y, r: moon.r * 1.3 + 1 });
      obstacles.push({ x: cx, y: cy, r: R * 0.072 * 1.5 });
      // keep clear of lunar orbit
      const order = bodies.slice().sort((a, b) => b.r - a.r);
      const labels = order.map((b) => ({ name: b.name, x: b.x, y: b.y, r: b.r * (b.name === "Saturn" ? 2.25 : b.name === "Uranus" ? 1.65 : 1) }));
      labels.push({ name: "Moon", x: moon.x, y: moon.y, r: moon.r });
      const hits = (rect) => {
        for (const p of placed) if (rect.x < p.x + p.w && rect.x + rect.w > p.x && rect.y < p.y + p.h && rect.y + rect.h > p.y) return true;
        for (const o of obstacles) {
          const nx = clamp(o.x, rect.x, rect.x + rect.w), ny = clamp(o.y, rect.y, rect.y + rect.h);
          if (Math.hypot(o.x - nx, o.y - ny) < o.r) return true;
        }
        // stay inside dial
        const corners = [[rect.x, rect.y], [rect.x + rect.w, rect.y], [rect.x, rect.y + rect.h], [rect.x + rect.w, rect.y + rect.h]];
        for (const [x, y] of corners) if (Math.hypot(x - cx, y - cy) > Ri - R * 0.012) return true;
        return false;
      };
      for (const L of labels) {
        const text = L.name;
        const tw = ctx.measureText(text).width, th = fs * 1.15;
        // preferred direction: outward from centre (radially), then alternatives
        const ang0 = Math.atan2(L.y - cy, L.x - cx);
        const cands = [];
        for (const gap of [0.35, 0.9, 1.6]) {
          for (const da of [0, -0.5, 0.5, -1.0, 1.0, -1.57, 1.57, Math.PI]) {
            const a = ang0 + da;
            const dist = L.r + fs * (0.55 + gap);
            const px = L.x + Math.cos(a) * (dist + (tw / 2) * Math.abs(Math.cos(a)));
            const py = L.y + Math.sin(a) * (dist + (th / 2) * Math.abs(Math.sin(a)));
            cands.push({ px, py, a, dist });
          }
        }
        let chosen = null;
        for (const c of cands) {
          const rect = { x: c.px - tw / 2 - 2, y: c.py - th / 2 - 1, w: tw + 4, h: th + 2 };
          if (!hits(rect)) { chosen = { c, rect }; break; }
        }
        if (!chosen) { const c = cands[0]; chosen = { c, rect: { x: c.px - tw / 2 - 2, y: c.py - th / 2 - 1, w: tw + 4, h: th + 2 } }; }
        placed.push(chosen.rect);
        L.label = { x: chosen.c.px, y: chosen.c.py, text };
      }
      for (const L of labels) {
        const { x, y, text } = L.label;
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(2, fs * 0.28);
        ctx.strokeStyle = "rgba(2,3,8,0.85)";
        ctx.strokeText(text, x, y);
        ctx.fillStyle = text === "Moon" ? "rgba(226,230,240,0.95)" : "rgba(255,244,214,0.97)";
        ctx.fillText(text, x, y);
      }
      void earth;
    },

    /* ---------- moon phase caption ---------- */
    drawCaption(ctx, sys) {
      const { cx, cy, R, Ri } = this;
      const pct = Math.round(sys.moon.illum * 100);
      const text = "MOON  ·  " + sys.moon.phase + "  " + pct + "%";
      const fs = Math.max(8.5, R * 0.028);
      ctx.font = "600 " + fs.toFixed(1) + "px Inter, system-ui, sans-serif";
      const tw = ctx.measureText(text).width;
      const th = fs * 1.05;
      const mr = th * 0.62;
      const padX = fs * 0.7, gap = fs * 0.55;
      const wBox = padX * 2 + mr * 2 + gap + tw, hBox = th * 1.75;
      const yC = cy + Ri - hBox * 0.5 - R * 0.018;
      const x0 = cx - wBox / 2;
      ctx.save();
      roundRect(ctx, x0, yC - hBox / 2, wBox, hBox, hBox / 2);
      ctx.fillStyle = "rgba(4,6,14,0.78)"; ctx.fill();
      ctx.lineWidth = Math.max(0.8, R * 0.0022); ctx.strokeStyle = "rgba(222,184,100,0.55)"; ctx.stroke();
      const mx = x0 + padX + mr;
      const spr = renderMoon(sys.moon.illum, sys.moon.waxing, Math.max(32, Math.ceil(mr * 2 * this.dpr)));
      ctx.drawImage(spr, mx - mr, yC - mr, mr * 2, mr * 2);
      ctx.beginPath(); ctx.arc(mx, yC, mr, 0, TAU); ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,240,205,0.96)";
      ctx.fillText(text, mx + mr + gap, yC + fs * 0.04);
      ctx.restore();
    },

    /* ---------- hands ---------- */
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
      const goldGrad = (len) => {
        const g = ctx.createLinearGradient(-R * 0.02, 0, R * 0.02, 0);
        g.addColorStop(0, "#8a6522"); g.addColorStop(0.35, "#fff0c0"); g.addColorStop(0.6, "#e2b95e"); g.addColorStop(1, "#7a581c");
        void len; return g;
      };
      const rs = R * 0.072;

      // hour hand: skeletonized, starts outside the Sun
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(hr * 30 * Math.PI / 180);
      shadow(9, 4, 0.55);
      skeletonHand(ctx, R * 0.52, rs * 1.25, R * 0.020, R * 0.010, R * 0.008);
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = goldGrad(); ctx.fill("evenodd");
      ctx.globalAlpha = 1;
      noShadow();
      ctx.lineWidth = Math.max(0.8, R * 0.0035); ctx.strokeStyle = "rgba(40,26,6,0.8)"; ctx.stroke();
      ctx.restore();

      // minute hand
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(min * 6 * Math.PI / 180);
      shadow(14, 6, 0.52);
      skeletonHand(ctx, R * 0.80, rs * 1.25, R * 0.018, R * 0.008, R * 0.0075);
      ctx.globalAlpha = 0.84;
      ctx.fillStyle = goldGrad(); ctx.fill("evenodd");
      ctx.globalAlpha = 1;
      noShadow();
      ctx.lineWidth = Math.max(0.8, R * 0.003); ctx.strokeStyle = "rgba(40,26,6,0.8)"; ctx.stroke();
      ctx.restore();

      // second hand: slender, luminous red-gold with counterweight tail outside the Sun
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate(sec * 6 * Math.PI / 180);
      shadow(20, 8, 0.45);
      ctx.beginPath();
      ctx.moveTo(-R * 0.0032, -rs * 1.15);
      ctx.lineTo(R * 0.0032, -rs * 1.15);
      ctx.lineTo(R * 0.0018, -R * 0.90);
      ctx.lineTo(-R * 0.0018, -R * 0.90);
      ctx.closePath();
      ctx.fillStyle = "#ff4a3d"; ctx.fill();
      // tail
      ctx.beginPath();
      ctx.rect(-R * 0.003, rs * 1.15, R * 0.006, R * 0.12);
      ctx.fillStyle = "#ff4a3d"; ctx.fill();
      ctx.beginPath(); ctx.arc(0, rs * 1.15 + R * 0.15, R * 0.016, 0, TAU);
      ctx.lineWidth = R * 0.006; ctx.strokeStyle = "#ff4a3d"; ctx.stroke();
      noShadow();
      ctx.restore();
    },
  };

  // Skeleton hand pointing up: outer outline with an inner cut-out slot (even-odd fill).
  function skeletonHand(ctx, len, start, wBase, wTip, slot) {
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(wTip, -len * 0.93);
    ctx.lineTo(wBase, -start - (len - start) * 0.12);
    ctx.lineTo(wBase * 0.7, -start);
    ctx.lineTo(-wBase * 0.7, -start);
    ctx.lineTo(-wBase, -start - (len - start) * 0.12);
    ctx.lineTo(-wTip, -len * 0.93);
    ctx.closePath();
    // slot
    const s0 = start + (len - start) * 0.22, s1 = len * 0.80;
    ctx.moveTo(-slot * 0.45, -s1);
    ctx.lineTo(slot * 0.45, -s1);
    ctx.lineTo(slot * 0.6, -s0);
    ctx.lineTo(-slot * 0.6, -s0);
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

  window.SOLARSYSTEM_ASTRO = { computeSystem, heliocentric, moonPosition, sunLongitude, phaseName };
  window.CLOCK_FACES = window.CLOCK_FACES || [];
  window.CLOCK_FACES.push(solarSystem);
})();
