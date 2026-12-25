/* Clock Studio — Astronomical Sundial & Night Star Mirror watch face (100% offline). */
(function () {
  "use strict";

  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const mod = (x, m) => ((x % m) + m) % m;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  // Quintic smootherstep: zero slope and zero curvature at both ends, so every
  // day <-> night ramp eases in and out with no visible kink. e0/e1 may descend.
  const smootherstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  const mix3 = (a, b, t) => [Math.round(lerp(a[0], b[0], t)), Math.round(lerp(a[1], b[1], t)), Math.round(lerp(a[2], b[2], t))];
  const rgba = (c, a) => "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")";

  /* Day <-> night factors, all driven by the real solar altitude over wide twilight arcs. */
  function twilightFactors(altDeg) {
    return {
      sky: smootherstep(14, -16, altDeg),      // plate / sky crossfade, golden hour -> indigo -> dark
      dayDark: smootherstep(10, -14, altDeg),  // outer solar day dial + pole darkening
      lume: smootherstep(6, -14, altDeg),      // night lume charge-up (glow in the dark)
      stars: smootherstep(2, -15, altDeg),     // faint stars emerging / washed away
      uma: smootherstep(4, -11, altDeg),       // brightest stars (Ursa Major) emerge first
      shadow: smootherstep(-2, 10, altDeg),    // pole shadow softens and fades
      sun: smootherstep(-2, 6, altDeg),        // sun marker warms and fades out
      golden: smootherstep(-9, -2, altDeg) * (1 - smootherstep(3, 14, altDeg)), // warm amber bump around sunset/sunrise
      moon: smootherstep(10, -6, altDeg),      // moon emblem fades in as daylight fades
    };
  }
  const pad2 = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");

  /* ---------------- Location Presets ---------------- */
  const PRESETS = [
    { id: "mau",       name: "Mau / New Delhi, IN", lat: 25.94,  lon: 83.56,   tz: ["Asia/Kolkata", "Asia/Calcutta"] },
    { id: "sf",        name: "San Francisco, US",   lat: 37.77,  lon: -122.42, tz: ["America/Los_Angeles"] },
    { id: "nyc",       name: "New York, US",        lat: 40.71,  lon: -74.01,  tz: ["America/New_York"] },
    { id: "london",    name: "London, UK",          lat: 51.51,  lon: -0.13,   tz: ["Europe/London"] },
    { id: "tokyo",     name: "Tokyo, JP",           lat: 35.68,  lon: 139.65,  tz: ["Asia/Tokyo"] },
    { id: "cairo",     name: "Cairo, EG",           lat: 30.04,  lon: 31.24,   tz: ["Africa/Cairo"] },
    { id: "reykjavik", name: "Reykjavik, IS",       lat: 64.15,  lon: -21.94,  tz: ["Atlantic/Reykjavik"] },
    { id: "sydney",    name: "Sydney, AU",          lat: -33.87, lon: 151.21,  tz: ["Australia/Sydney", "Australia/Melbourne"] },
  ];

  const LS_KEY = "clockstudio.sundial.loc";
  function defaultLocation() {
    try {
      const saved = localStorage.getItem(LS_KEY);
      if (saved) {
        const o = JSON.parse(saved);
        if (o && typeof o.lat === "number" && typeof o.lon === "number" && isFinite(o.lat) && isFinite(o.lon)) {
          return { id: o.id || "custom", name: o.name || formatCoords(o.lat, o.lon), lat: clamp(o.lat, -89.9, 89.9), lon: clamp(o.lon, -180, 180) };
        }
      }
    } catch (e) {}
    let tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    const byTz = PRESETS.find((p) => p.tz.includes(tz));
    if (byTz) return { id: byTz.id, name: byTz.name, lat: byTz.lat, lon: byTz.lon };
    const offsetLon = -(new Date().getTimezoneOffset() / 60) * 15;
    let best = PRESETS[0], bestD = 999;
    for (const p of PRESETS) {
      const d = Math.abs(p.lon - offsetLon);
      if (d < bestD) { bestD = d; best = p; }
    }
    return { id: best.id, name: best.name, lat: best.lat, lon: best.lon };
  }
  function saveLocation(loc) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(loc)); } catch (e) {}
  }
  function formatCoords(lat, lon) {
    return Math.abs(lat).toFixed(2) + "°" + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(2) + "°" + (lon >= 0 ? "E" : "W");
  }

  /* ---------------- Astronomical Solar & Sidereal Engine ---------------- */
  function computeAstronomy(date, latDeg, lonDeg) {
    const JD = date.getTime() / 86400000 + 2440587.5;
    const n = JD - 2451545.0;
    const T = n / 36525.0;

    const L0 = mod(280.46646 + 36000.76983 * T + 0.0003032 * T * T, 360);
    const M = mod(357.52911 + 35999.05029 * T - 0.0001537 * T * T, 360);
    const Mr = M * RAD;
    const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;

    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
            + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
            + 0.000289 * Math.sin(3 * Mr);
    const sunTrueLon = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = (sunTrueLon - 0.00569 - 0.00478 * Math.sin(omega * RAD)) * RAD;

    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = (eps0 + 0.00256 * Math.cos(omega * RAD)) * RAD;

    const sinDec = Math.sin(eps) * Math.sin(lambda);
    const dec = Math.asin(clamp(sinDec, -1, 1));
    const sunRa = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));

    const y = Math.tan(eps / 2) * Math.tan(eps / 2);
    const L0r = L0 * RAD;
    const EoT = 4 * DEG * (
      y * Math.sin(2 * L0r)
      - 2 * e * Math.sin(Mr)
      + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
      - 0.5 * y * y * Math.sin(4 * L0r)
      - 1.25 * e * e * Math.sin(2 * Mr)
    );

    const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 + date.getUTCMilliseconds() / 3600000;
    const solarHours = mod(utcHours + lonDeg / 15 + EoT / 60, 24);
    let Hdeg = (solarHours - 12) * 15;
    if (Hdeg > 180) Hdeg -= 360;
    if (Hdeg < -180) Hdeg += 360;
    const H = Hdeg * RAD;

    const phi = latDeg * RAD;
    const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
    const alt = Math.asin(clamp(sinAlt, -1, 1));
    const cosAlt = Math.max(1e-6, Math.cos(alt));

    const sinAz = -Math.cos(dec) * Math.sin(H) / cosAlt;
    const cosAz = (Math.sin(dec) - Math.sin(phi) * sinAlt) / (Math.max(1e-6, Math.cos(phi)) * cosAlt);
    const azDeg = mod(Math.atan2(sinAz, cosAz) * DEG, 360);
    const altDeg = alt * DEG;

    const cosH0 = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.max(1e-6, Math.cos(phi) * Math.cos(dec)));
    let sunriseSolar = null, sunsetSolar = null, polar = null;
    if (cosH0 < -1) polar = "day";
    else if (cosH0 > 1) polar = "night";
    else {
      const H0h = (Math.acos(cosH0) * DEG) / 15;
      sunriseSolar = 12 - H0h;
      sunsetSolar = 12 + H0h;
    }

    const GMST = mod(280.46061837 + 360.98564736629 * n + 0.000387933 * T * T - (T * T * T) / 38710000, 360);
    const lstDeg = mod(GMST + lonDeg, 360);
    const lstHours = lstDeg / 15;
    // Subsolar longitude for world map day/night terminator
    const subSolarLon = mod(180 - (utcHours * 15 + EoT / 4) + 180, 360) - 180;

    return {
      JD, decDeg: dec * DEG, EoT, solarHours, Hdeg,
      altDeg, azDeg, alt, az: azDeg * RAD,
      sunLonDeg: mod(lambda * DEG, 360), sunRa,
      sunriseSolar, sunsetSolar, polar,
      lstDeg, lstHours, subSolarLon,
    };
  }


  /* ---------------- Moon: low-precision Meeus position, phase & high-res texture (offline) ---------------- */
  function computeMoon(date, latDeg, lonDeg, astro) {
    const JD = date.getTime() / 86400000 + 2440587.5;
    const T = (JD - 2451545.0) / 36525.0;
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
    const distKm = 385000.56 - 20905.355 * Math.cos(Mp * r) - 3699.111 * Math.cos((2 * D - Mp) * r) - 2955.968 * Math.cos(2 * D * r)
      - 569.925 * Math.cos(2 * Mp * r) + 246.158 * Math.cos((2 * D - 2 * Mp) * r) - 204.586 * Math.cos((2 * D - M) * r);

    const eps = (23.4392911 - 0.0130042 * T) * r;
    const lam = lon * r, bet = lat * r;
    const ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
    const dec = Math.asin(clamp(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam), -1, 1));

    const H = (astro.lstDeg * r) - ra;
    const phi = latDeg * r;
    const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
    const alt = Math.asin(clamp(sinAlt, -1, 1));
    const cosAlt = Math.max(1e-6, Math.cos(alt));
    const sinAz = -Math.cos(dec) * Math.sin(H) / cosAlt;
    const cosAz = (Math.sin(dec) - Math.sin(phi) * sinAlt) / (Math.max(1e-6, Math.cos(phi)) * cosAlt);
    const azDeg = mod(Math.atan2(sinAz, cosAz) * DEG, 360);
    // Topocentric altitude correction (horizontal parallax)
    const hp = Math.asin(clamp(6378.14 / distKm, -1, 1));
    const altTopo = alt * DEG - hp * DEG * Math.cos(alt);

    // Phase: elongation from the Sun, illuminated fraction, waxing/waning
    const sunLon = Math.atan2(Math.cos(eps) * Math.sin(astro.sunLambda ?? 0), Math.cos(astro.sunLambda ?? 0));
    const elong = mod(lon - (astro.sunLonDeg ?? 0), 360); // 0 new, 90 first quarter, 180 full, 270 last quarter
    const psi = Math.acos(clamp(Math.cos(bet) * Math.cos(elong * r), -1, 1));
    const illum = (1 + Math.cos(Math.PI - psi)) / 2;
    // Position angle of the bright limb (from north toward east)
    const sunRa = astro.sunRa ?? 0, sunDec = astro.decDeg * RAD;
    const chi = Math.atan2(Math.cos(sunDec) * Math.sin(sunRa - ra),
      Math.sin(sunDec) * Math.cos(dec) - Math.cos(sunDec) * Math.sin(dec) * Math.cos(sunRa - ra));
    // Parallactic angle: rotates celestial north toward the zenith
    const q = Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(dec) - Math.sin(dec) * Math.cos(H));
    return { raDeg: mod(ra * DEG, 360), decDeg: dec * DEG, altDeg: altTopo, azDeg, illum, elong, waxing: elong < 180, chi, q, distKm, lonDeg: lon, latDeg: lat,
      sunAzDeg: astro.azDeg, sunAltDeg: astro.altDeg };
  }

  // Real NASA LRO near-side mosaic (public domain), pre-cropped to the limb with an anti-aliased
  // circular alpha mask. Loaded once, cached in memory; the procedural texture is only a fallback
  // if the photo cannot be loaded.
  const MOON_PHOTO_SRC = "./assets/moon-nearside.webp";
  let moonPhoto = null;
  let moonPhotoState = "idle";
  function loadMoonPhoto() {
    if (moonPhotoState !== "idle" || typeof Image === "undefined") return;
    moonPhotoState = "loading";
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || 512;
      c.height = img.naturalHeight || 512;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      moonPhoto = c;
      moonPhotoState = "ready";
    };
    img.onerror = () => { moonPhotoState = "error"; };
    img.src = MOON_PHOTO_SRC;
  }

  // High-resolution near-side lunar texture, rendered once to an offscreen canvas.
  // Procedural and fully offline: albedo map in selenographic coordinates (north up, east right),
  // with the real maria outlines, named craters with rim highlights and floor shadows,
  // Tycho / Copernicus / Kepler ray systems, highland crater fields and subtle limb shading.
  function createMoonTexture(size) {
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const g = c.getContext("2d");
    const img = g.createImageData(size, size);
    const data = img.data;
    const hash = (x, y) => {
      let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
    const vnoise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = hash(xi, yi), b = hash(xi + 1, yi), cc = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return lerp(lerp(a, b, u), lerp(cc, d, u), v);
    };
    const fbm = (x, y, oct) => {
      let s = 0, amp = 0.5, f = 1, norm = 0;
      for (let i = 0; i < oct; i++) { s += amp * vnoise(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.07; }
      return s / norm;
    };
    // Near-side maria as unions of lobes: [lon, lat, radius deg, elongation, rotation]
    // darkness is per mare.
    const maria = [
      { dark: 0.50, lobes: [[-16, 33, 16.5, 1.08, 0.2], [-24, 38, 9, 1.2, 0.4], [-8, 27, 8, 1.1, 0], [-20, 24, 7, 1.3, 0.6], [-30, 30, 6, 1, 0]] }, // Imbrium
      { dark: 0.52, lobes: [[18, 28, 9.5, 1.0, 0], [22, 22, 5, 1.2, 0.5], [13, 33, 5, 1, 0]] }, // Serenitatis
      { dark: 0.50, lobes: [[31, 8.5, 8.5, 1.25, 0.35], [24, 11, 5, 1.1, 0], [36, 4, 5, 1, 0], [28, 15, 4.5, 1.2, 0.8]] }, // Tranquillitatis
      { dark: 0.60, lobes: [[59.5, 17, 7.2, 1.25, 0.1]] }, // Crisium
      { dark: 0.44, lobes: [[51.5, -7.5, 8.5, 1.35, 0.25], [48, 1, 4.5, 1.2, 0], [55, -14, 4, 1, 0]] }, // Fecunditatis
      { dark: 0.46, lobes: [[35.5, -15.5, 4.6, 1.0, 0], [34, -21, 3, 1, 0]] }, // Nectaris
      { dark: 0.42, lobes: [[-57, 19, 15, 1.7, 0.15], [-62, 5, 12, 1.3, 0], [-52, 33, 9, 1.2, 0.3], [-45, 10, 7, 1.3, 0.5], [-68, 30, 7, 1, 0], [-40, 18, 5, 1, 0], [-58, -8, 7, 1.2, 0]] }, // Procellarum
      { dark: 0.42, lobes: [[-17, -21, 9.5, 1.15, 0], [-12, -14, 5, 1.2, 0.4], [-22, -28, 5, 1, 0]] }, // Nubium
      { dark: 0.50, lobes: [[-38.6, -24, 5.2, 1.05, 0]] }, // Humorum
      { dark: 0.40, lobes: [[-1, 56, 7, 3.2, 0.05], [-22, 57, 6, 2.6, -0.1], [20, 55, 6, 2.8, 0.1], [36, 52, 4, 2.0, 0.3], [-38, 55, 4, 2.0, -0.2]] }, // Frigoris
      { dark: 0.40, lobes: [[23, 13, 4, 1.2, 0]] }, // Vaporum
      { dark: 0.36, lobes: [[-3, 12, 3.5, 1.1, 0]] }, // Sinus Medii
      { dark: 0.36, lobes: [[15, -3, 3.5, 1.4, 0.3]] }, // Asperitatis
      { dark: 0.34, lobes: [[-31, 8, 5, 1.3, 0.2]] }, // Insularum
      { dark: 0.38, lobes: [[40, 47, 3.5, 1.3, 0]] }, // Somniorum
      { dark: 0.46, lobes: [[69, -15, 4, 1.2, 0]] }, // Smythii edge
      { dark: 0.42, lobes: [[-35, -15, 4, 1.4, 0.5]] }, // Cognitum
    ];
    // Craters: [lon, lat, radius deg, depth, rim brightness, rays, darkFloor]
    const craters = [
      [-11.2, -43.3, 2.9, 0.42, 0.75, 1.0, 0],   // Tycho
      [-20.0, 9.7, 3.1, 0.36, 0.6, 0.7, 0],     // Copernicus
      [-38.0, 8.1, 1.5, 0.3, 0.5, 0.55, 0],     // Kepler
      [-47.4, 23.7, 1.5, 0.3, 0.9, 0.6, 0],     // Aristarchus
      [-9.4, 51.6, 3.3, 0.3, 0.3, 0, 1],        // Plato
      [-3.7, -9.2, 1.9, 0.28, 0.3, 0, 0],       // Alphonsus
      [-4.5, -13.3, 1.6, 0.26, 0.28, 0, 0],     // Arzachel
      [-2.4, -5.4, 2.2, 0.26, 0.28, 0, 0],      // Ptolemaeus
      [44.4, -16.7, 2.3, 0.28, 0.35, 0.15, 0],  // Langrenus
      [49.0, 1.5, 1.6, 0.24, 0.25, 0, 0],       // Taruntius
      [17.5, 51.0, 2.2, 0.26, 0.28, 0, 0],      // Aristoteles
      [11.3, 49.0, 1.8, 0.24, 0.25, 0, 0],      // Eudoxus
      [-58.0, -43.0, 2.6, 0.26, 0.3, 0.1, 0.5], // Schickard
      [-1.0, -33.1, 2.2, 0.26, 0.25, 0, 0],     // Maginus
      [-15.6, -29.8, 2.0, 0.24, 0.25, 0, 0],    // Pitatus
      [4.0, -43.0, 2.4, 0.26, 0.25, 0, 0],      // Clavius area
      [-4.0, -58.4, 3.6, 0.28, 0.28, 0, 0],     // Clavius
      [21.5, -43.1, 2.2, 0.24, 0.25, 0, 0],     // Maurolycus
      [32.0, -27.0, 1.8, 0.22, 0.22, 0, 0],
      [-30.0, 40.0, 2.0, 0.24, 0.25, 0, 0],
      [-9.0, -21.0, 1.6, 0.22, 0.22, 0, 0],     // Walter
      [60.0, -32.0, 2.0, 0.24, 0.25, 0, 0],     // Petavius
      [69.0, -5.0, 2.0, 0.22, 0.25, 0, 0],
      [-43.0, -8.0, 1.8, 0.22, 0.22, 0, 0],     // Gassendi
      [-39.5, -29.5, 1.6, 0.22, 0.22, 0, 0],
      [15.0, 40.0, 1.6, 0.22, 0.22, 0, 0],
      [-28.0, -3.0, 1.5, 0.2, 0.2, 0, 0],
      [8.0, -30.0, 1.7, 0.22, 0.22, 0, 0],
      [-52.0, -30.0, 1.8, 0.22, 0.22, 0, 0],
      [25.0, -20.0, 1.6, 0.22, 0.22, 0, 0],
      [-15.0, 45.0, 1.6, 0.22, 0.22, 0, 0],
      [-70.0, -20.0, 2.0, 0.22, 0.22, 0, 0],
      [5.0, 20.0, 1.3, 0.2, 0.2, 0, 0],
      [-25.0, -50.0, 2.0, 0.22, 0.22, 0, 0],
      [12.0, -60.0, 2.2, 0.22, 0.22, 0, 0],
      [40.0, -50.0, 2.0, 0.22, 0.22, 0, 0],
      [-45.0, -55.0, 2.0, 0.22, 0.22, 0, 0],
      [55.0, 30.0, 1.4, 0.2, 0.2, 0, 0],
    ];
    const LX = -0.62, LY = 0.62; // texture light from upper left (albedo relief only)
    const R0 = size / 2;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const x = (px + 0.5 - R0) / R0;
        const y = -(py + 0.5 - R0) / R0; // north up
        const rr = x * x + y * y;
        const idx = (py * size + px) * 4;
        if (rr > 1.02) { data[idx + 3] = 0; continue; }
        const z = Math.sqrt(Math.max(0, 1 - rr));
        const lat = Math.asin(clamp(y, -1, 1)) * DEG;
        const lon = Math.atan2(x, z) * DEG;
        const cosLat = Math.cos(lat * RAD);

        // Maria: warped union of lobes, fairly crisp shorelines
        let mare = 0;
        const warpA = (fbm(lon * 0.09 + 11, lat * 0.09 + 5, 4) - 0.5);
        const warpB = (fbm(lon * 0.21 + 31, lat * 0.21 + 17, 3) - 0.5);
        for (const m of maria) {
          for (const L of m.lobes) {
            let dl = lon - L[0];
            if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
            dl *= cosLat;
            const db = lat - L[1];
            if (Math.abs(dl) > L[2] * L[3] * 1.8 + 4 || Math.abs(db) > L[2] * L[3] * 1.8 + 4) continue;
            const ca = Math.cos(L[4]), sa = Math.sin(L[4]);
            const u = (dl * ca + db * sa) / L[3];
            const v = (-dl * sa + db * ca);
            const d = Math.sqrt(u * u + v * v) / L[2];
            const dw = d + warpA * 0.34 + warpB * 0.16;
            const cov = 1 - smootherstep(0.86, 1.08, dw);
            if (cov > 0) mare = Math.max(mare, m.dark * cov);
          }
        }
        const mareN = clamp(mare / 0.5, 0, 1);

        // Albedo base: highlands bright, maria dark basalt
        const nFine = fbm(lon * 0.9 + 40, lat * 0.9 + 40, 5);
        const nMid = fbm(lon * 0.22 + 7, lat * 0.22 + 3, 4);
        const nCoarse = fbm(lon * 0.06 + 3, lat * 0.06 + 9, 3);
        let highland = 0.80 + (nCoarse - 0.5) * 0.10 + (nMid - 0.5) * 0.14 + (nFine - 0.5) * 0.12;
        // southern highlands slightly brighter and rougher
        highland += clamp((-lat - 20) / 60, 0, 1) * 0.04;
        const basalt = 0.40 + (nMid - 0.5) * 0.06 + (nFine - 0.5) * 0.05;
        let albedo = lerp(highland, basalt, mareN);

        // Highland crater field (suppressed inside maria) + small mare craterlets
        const cell = 1.7;
        const gx = Math.floor(lon / cell), gy = Math.floor(lat / cell);
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const cxg = gx + ox, cyg = gy + oy;
          const h1 = hash(cxg * 1.7 + 3, cyg * 2.3 + 9), h2 = hash(cxg * 3.1 + 5, cyg * 1.3 + 1), h3 = hash(cxg * 0.7 + 8, cyg * 4.1 + 2);
          const dens = 0.30 + 0.55 * (1 - mareN);
          if (h3 > dens) continue;
          const clon = (cxg + h1) * cell, clat = (cyg + h2) * cell;
          const crad = 0.16 + Math.pow(h3, 2.2) * 0.62;
          const dx = (lon - clon) * cosLat, dy = lat - clat;
          const d = Math.sqrt(dx * dx + dy * dy) / crad;
          if (d < 1.7) {
            const nx = dx / Math.max(d * crad, 1e-3) * crad, ny = dy / Math.max(d * crad, 1e-3) * crad;
            const lightDir = clamp((dx * LX + dy * LY) / Math.max(Math.sqrt(dx * dx + dy * dy), 1e-3), -1, 1);
            if (d < 0.8) albedo *= 1 - 0.20 * (1 - d / 0.8) * (0.55 - 0.45 * lightDir);
            else {
              const rim = 1 - Math.abs(d - 1.0) / 0.7;
              if (rim > 0) albedo *= 1 + 0.16 * rim * lightDir + 0.04 * rim;
            }
          }
        }
        // micro grain
        albedo *= 1 + (hash(px * 0.37 + 1.3, py * 0.53 + 2.1) - 0.5) * 0.05;

        // Named craters: floor shadow, bright rim, central peak hint, rays
        for (const cr of craters) {
          let dl = lon - cr[0];
          if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
          dl *= cosLat;
          const db = lat - cr[1];
          const dist = Math.sqrt(dl * dl + db * db);
          const d = dist / cr[2];
          if (d < 1.6) {
            const lightDir = dist > 1e-4 ? clamp((dl * LX + db * LY) / dist, -1, 1) : 0;
            if (cr[6] > 0 && d < 0.85) albedo *= 1 - 0.32 * cr[6];
            if (d < 0.78) {
              albedo *= 1 - cr[3] * (1 - d / 0.78) * (0.5 - 0.5 * lightDir);
              if (d < 0.16) albedo *= 1.12; // central peak
            } else {
              const rim = 1 - Math.abs(d - 1.0) / 0.6;
              if (rim > 0) albedo *= 1 + cr[4] * 0.55 * rim * (0.55 + 0.45 * lightDir);
            }
            // ejecta blanket just outside
            if (d > 1.05 && d < 1.6) albedo += 0.05 * cr[4] * (1 - (d - 1.05) / 0.55);
          }
          if (cr[5] > 0 && dist > cr[2] * 1.15) {
            const ang = Math.atan2(db, dl);
            const rays = fbm(Math.cos(ang) * 4.5 + cr[0] * 0.3, Math.sin(ang) * 4.5 + cr[1] * 0.3, 3);
            const streak = Math.pow(clamp((rays - 0.40) / 0.35, 0, 1), 1.3);
            const reach = cr[5] > 0.9 ? 48 : 26;
            const fall = Math.exp(-dist / reach) * (1 - smootherstep(reach * 1.2, reach * 2.2, dist));
            albedo += cr[5] * 0.20 * streak * fall;
            // bright halo close to Tycho
            if (cr[5] > 0.9 && dist < cr[2] * 3.2) albedo += 0.10 * (1 - dist / (cr[2] * 3.2));
          }
        }

        // Subtle spherical limb shading (full-moon photometry is fairly flat)
        const limb = 0.80 + 0.20 * Math.pow(z, 0.45);
        const v = clamp(albedo * limb, 0, 1.2);
        const base = 236 * v;
        data[idx] = Math.min(255, base * 1.0);
        data[idx + 1] = Math.min(255, base * 0.982);
        data[idx + 2] = Math.min(255, base * 0.945);
        const edge = clamp((1.004 - Math.sqrt(rr)) * R0, 0, 1);
        data[idx + 3] = Math.round(255 * edge);
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  // Horizon twilight wash on the dark sky disc. The sky disc is treated as the horizon dome:
  // the rim point in the Sun's azimuth is where the Sun sits below the horizon. Returns a sampler
  // giving 0..1 wash at a screen point, plus the drawing parameters.
  function horizonWashModel(altDeg, skyNight) {
    // Strength: faint deep-night navy band -> brighter, wider wash through astronomical/nautical/civil twilight.
    const rise = smootherstep(-34, -1.5, altDeg);
    const strength = lerp(0.48, 1.0, rise);
    // Reach inward from the sun-side rim (fraction of aperture radius).
    const reach = lerp(0.42, 1.25, smootherstep(-32, -1, altDeg));
    // Angular spread around the Sun's azimuth (radians, half width where it fades out).
    const spread = lerp(1.25, 2.25, smootherstep(-30, -2, altDeg));
    // Warm tint close to the horizon near sunrise/sunset; cool navy deeper in the night.
    const warm = smootherstep(-15, -3, altDeg);
    return { strength: strength * skyNight, reach, spread, warm, rise };
  }
  function horizonWashAt(model, cx, cy, apR, sunAzDeg, x, y) {
    if (model.strength <= 0.002) return 0;
    const dx = x - cx, dy = y - cy;
    const rn = Math.hypot(dx, dy) / apR;
    const az = Math.atan2(dx, -dy);
    let dAz = az - sunAzDeg * RAD;
    dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
    const ang = smootherstep(model.spread, model.spread * 0.15, Math.abs(dAz));
    const rad = smootherstep(1 - model.reach, 1.02, rn);
    return clamp(model.strength * ang * rad, 0, 1);
  }

  // Composite the lunar photo with physically curved phase shading into a cached offscreen canvas.
  let moonPhaseCache = { key: "", canvas: null };
  function renderMoonPhase(tex, k, size) {
    size = Math.min(512, Math.max(64, size | 0));
    const key = (tex ? (tex === moonPhoto ? "photo" : "proc") : "none") + ":" + size + ":" + k.toFixed(4);
    if (moonPhaseCache.key === key && moonPhaseCache.canvas) return moonPhaseCache.canvas;
    const c = moonPhaseCache.canvas && moonPhaseCache.canvas.width === size ? moonPhaseCache.canvas : document.createElement("canvas");
    c.width = size; c.height = size;
    const g = c.getContext("2d");
    g.clearRect(0, 0, size, size);
    if (tex) {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = "high";
      g.drawImage(tex, 0, 0, size, size);
    } else {
      g.fillStyle = "#9a9ca3";
      g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2); g.fill();
    }
    const img = g.getImageData(0, 0, size, size);
    const d = img.data;
    const cosI = 2 * k - 1;                       // cos of Sun-Moon-observer phase angle
    const sinI = Math.sqrt(Math.max(0, 1 - cosI * cosI));
    const R0 = size / 2;
    const soft = 0.045;                           // penumbra width in cosine units
    // Earthshine is strongest on a thin crescent (Earth nearly "full" as seen from the Moon).
    const earth = 0.075 + 0.075 * (1 - k);
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const idx = (py * size + px) * 4;
        if (d[idx + 3] === 0) continue;
        const x = (px + 0.5 - R0) / (R0 - 0.5);
        const y = (py + 0.5 - R0) / (R0 - 0.5);
        const rr = x * x + y * y;
        const z = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
        const mu = x * sinI + z * cosI;            // cosine of solar incidence on the sphere
        const lit = smootherstep(-soft, soft, mu);
        // Slight limb darkening toward the edge for a spherical look, plus gentle shading near the terminator.
        const limb = 0.86 + 0.14 * Math.pow(z, 0.6);
        const term = 0.72 + 0.28 * smootherstep(0, 0.35, mu);
        const shade = lerp(earth, limb * term, lit);
        // Sunlit side: lift the mid-grey LRO albedo to luminous silver-white with a highlight curve,
        // keeping maria as clean cool charcoal and preserving crater detail. Blended in by "lit"
        // so the night side stays deep and dark with only faint earthshine.
        const v0 = d[idx] / 255;
        const lifted = Math.pow(clamp((v0 - 0.05) / (0.58 - 0.05), 0, 1), 0.78);
        const vLit = lerp(v0, lifted, 0.92 * lit) * 255;
        d[idx] = vLit * shade * lerp(0.80, 0.985, lit);
        d[idx + 1] = vLit * shade * lerp(0.86, 0.992, lit);
        d[idx + 2] = Math.min(255, vLit * shade * lerp(1.02, 1.0, lit) + 3 * lit);
      }
    }
    g.putImageData(img, 0, 0);
    moonPhaseCache = { key, canvas: c };
    return c;
  }

  /* ---------------- 12 Known Northern Hemisphere Constellations (J2000) ----------------
     Ursa Minor is the bright time-marker constellation; the other 11 are drawn as subtle faded crisp point dots.
     Each star: [name, RA_hours, Dec_deg, Vmag]
  */
  const CONSTELLATIONS = [
    {
      name: "Ursa Major",
      stars: [
        ["Dubhe", 11.062, 61.751, 1.79], ["Merak", 11.031, 56.382, 2.37],
        ["Phecda", 11.897, 53.695, 2.44], ["Megrez", 12.257, 57.033, 3.31],
        ["Alioth", 12.900, 55.960, 1.77], ["Mizar", 13.399, 54.925, 2.23],
        ["Alkaid", 13.792, 49.313, 1.86],
      ],
    },
    {
      name: "Ursa Minor",
      stars: [
        ["Polaris", 2.530, 89.264, 1.98], ["Yildun", 17.537, 86.586, 4.35],
        ["Eps UMi", 16.766, 82.037, 4.21], ["Zeta UMi", 15.734, 77.795, 4.29],
        ["Kochab", 14.845, 74.156, 2.08], ["Pherkad", 15.345, 71.834, 3.05],
        ["Eta UMi", 16.292, 75.755, 4.95],
      ],
    },
    {
      name: "Cassiopeia",
      stars: [
        ["Caph", 0.153, 59.150, 2.27], ["Schedar", 0.675, 56.537, 2.24],
        ["Gamma Cas", 0.945, 60.717, 2.47], ["Ruchbah", 1.430, 60.235, 2.68],
        ["Segin", 1.907, 63.670, 3.38],
      ],
    },
    {
      name: "Orion",
      stars: [
        ["Betelgeuse", 5.919, 7.407, 0.50], ["Bellatrix", 5.419, 6.350, 1.64],
        ["Meissa", 5.586, 9.934, 3.39], ["Mintaka", 5.533, -0.299, 2.23],
        ["Alnilam", 5.604, -1.202, 1.69], ["Alnitak", 5.679, -1.943, 1.77],
        ["Saiph", 5.796, -9.670, 2.09], ["Rigel", 5.242, -8.202, 0.13],
      ],
    },
    {
      name: "Cygnus",
      stars: [
        ["Deneb", 20.691, 45.280, 1.25], ["Sadr", 20.370, 40.257, 2.23],
        ["Gienah", 20.770, 33.970, 2.48], ["Fawaris", 19.750, 45.131, 2.87],
        ["Albireo", 19.512, 27.960, 3.05],
      ],
    },
    {
      name: "Lyra",
      stars: [
        ["Vega", 18.616, 38.784, 0.03], ["Eps Lyr", 18.739, 39.670, 4.67],
        ["Zeta Lyr", 18.746, 37.605, 4.36], ["Sheliak", 18.835, 33.363, 3.52],
        ["Sulafat", 18.982, 32.690, 3.25],
      ],
    },
    {
      name: "Aquila",
      stars: [
        ["Altair", 19.846, 8.868, 0.77], ["Tarazed", 19.771, 10.613, 2.72],
        ["Alshain", 19.922, 6.407, 3.71], ["Delta Aql", 19.425, 3.115, 3.36],
        ["Theta Aql", 20.188, -0.821, 3.24], ["Lambda Aql", 19.104, -4.883, 3.43],
        ["Zeta Aql", 19.090, 13.863, 2.99],
      ],
    },
    {
      name: "Perseus",
      stars: [
        ["Mirfak", 3.405, 49.861, 1.79], ["Algol", 3.136, 40.956, 2.12],
        ["Gamma Per", 3.080, 53.506, 2.93], ["Eta Per", 2.845, 55.896, 3.76],
        ["Delta Per", 3.715, 47.788, 3.01], ["Eps Per", 3.964, 40.010, 2.89],
        ["Zeta Per", 3.902, 31.884, 2.85],
      ],
    },
    {
      name: "Auriga",
      stars: [
        ["Capella", 5.278, 45.998, 0.08], ["Menkalinan", 5.992, 44.947, 1.90],
        ["Theta Aur", 5.995, 37.213, 2.65], ["Elnath", 5.438, 28.608, 1.65],
        ["Hassaleh", 4.950, 33.166, 2.69],
      ],
    },
    {
      name: "Gemini",
      stars: [
        ["Castor", 7.577, 31.888, 1.58], ["Pollux", 7.755, 28.026, 1.14],
        ["Wasat", 7.335, 21.982, 3.53], ["Alhena", 6.629, 16.399, 1.93],
        ["Mebsuta", 6.732, 25.131, 3.06], ["Tejat", 6.383, 22.514, 2.87],
        ["Kappa", 7.741, 24.398, 3.57],
      ],
    },
    {
      name: "Taurus",
      stars: [
        ["Aldebaran", 4.599, 16.509, 0.86], ["Ain", 4.477, 19.180, 3.53],
        ["Gamma Tau", 4.330, 15.628, 3.65], ["Zeta Tau", 5.627, 21.143, 3.00],
        ["Elnath", 5.438, 28.608, 1.65], ["Alcyone", 3.791, 24.105, 2.87],
        ["Lambda Tau", 4.011, 12.490, 3.47],
      ],
    },
    {
      name: "Leo",
      stars: [
        ["Regulus", 10.140, 11.967, 1.36], ["Eta Leo", 10.122, 16.763, 3.52],
        ["Algieba", 10.333, 19.842, 2.08], ["Adhafera", 10.278, 23.417, 3.44],
        ["Rasalas", 9.879, 26.007, 3.88], ["Zosma", 11.235, 20.524, 2.56],
        ["Chertan", 11.237, 15.430, 3.33], ["Denebola", 11.818, 14.572, 2.14],
      ],
    },
  ];


  // Brightest 50 stars that fall inside the polar sky dome (Dec >= -11.92),
  // J2000 RA in hours, Dec in degrees, visual magnitude V, and B-V colour index.
  // Source: HYG database. The Sun is excluded. Ursa Major and Orion members are
  // listed here for the ranking, but drawn only by their hero figures.
  const BRIGHT_STARS = [
    ["Arcturus", 14.2610, 19.182, -0.05, 1.239],
    ["Vega", 18.6156, 38.784, 0.03, -0.001],
    ["Capella", 5.2782, 45.998, 0.08, 0.795],
    ["Rigel", 5.2423, -8.202, 0.18, -0.030],
    ["Procyon", 7.6550, 5.225, 0.40, 0.432],
    ["Betelgeuse", 5.9195, 7.407, 0.45, 1.500],
    ["Altair", 19.8464, 8.868, 0.76, 0.221],
    ["Aldebaran", 4.5987, 16.509, 0.87, 1.538],
    ["Spica", 13.4199, -11.161, 0.98, -0.235],
    ["Pollux", 7.7553, 28.026, 1.16, 0.991],
    ["Deneb", 20.6905, 45.280, 1.25, 0.092],
    ["Regulus", 10.1395, 11.967, 1.36, -0.087],
    ["Castor", 7.5766, 31.888, 1.58, 0.034],
    ["Bellatrix", 5.4189, 6.350, 1.64, -0.224],
    ["Elnath", 5.4382, 28.607, 1.65, -0.130],
    ["Alnilam", 5.6036, -1.202, 1.69, -0.184],
    ["Alnitak", 5.6793, -1.943, 1.74, -0.199],
    ["Alioth", 12.9005, 55.960, 1.76, -0.022],
    ["Mirfak", 3.4054, 49.861, 1.79, 0.481],
    ["Dubhe", 11.0622, 61.751, 1.81, 1.061],
    ["Alkaid", 13.7924, 49.313, 1.85, -0.099],
    ["Menkalinan", 5.9921, 44.947, 1.90, 0.077],
    ["Alhena", 6.6285, 16.399, 1.93, 0.001],
    ["Polaris", 2.5297, 89.264, 1.97, 0.636],
    ["Alphard", 9.4598, -8.659, 1.99, 1.440],
    ["Hamal", 2.1196, 23.462, 2.01, 1.151],
    ["Algieba", 10.3329, 19.841, 2.01, 1.128],
    ["Alpheratz", 0.1398, 29.090, 2.07, -0.038],
    ["Mirach", 1.1622, 35.621, 2.07, 1.576],
    ["Saiph", 5.7959, -9.670, 2.07, -0.168],
    ["Kochab", 14.8451, 74.156, 2.07, 1.465],
    ["Rasalhague", 17.5822, 12.560, 2.08, 0.155],
    ["Algol", 3.1361, 40.956, 2.09, -0.003],
    ["Almach", 2.0650, 42.330, 2.10, 1.370],
    ["Denebola", 11.8177, 14.572, 2.14, 0.090],
    ["Gamma Cas", 0.9451, 60.717, 2.15, -0.046],
    ["Alphecca", 15.5781, 26.715, 2.22, 0.032],
    ["Mizar", 13.3987, 54.925, 2.23, 0.057],
    ["Sadr", 20.3705, 40.257, 2.23, 0.673],
    ["Schedar", 0.6751, 56.537, 2.24, 1.170],
    ["Eltanin", 17.9434, 51.489, 2.24, 1.521],
    ["Mintaka", 5.5334, -0.299, 2.25, -0.175],
    ["Caph", 0.1529, 59.150, 2.28, 0.380],
    ["Merak", 11.0307, 56.382, 2.34, 0.033],
    ["Izar", 14.7498, 27.074, 2.35, 0.966],
    ["Enif", 21.7364, 9.875, 2.38, 1.520],
    ["Phecda", 11.8972, 53.695, 2.41, 0.044],
    ["Scheat", 23.0629, 28.083, 2.44, 1.655],
    ["Alderamin", 21.3096, 62.586, 2.45, 0.257],
    ["Gienah", 20.7702, 33.970, 2.48, 1.021],
  ];
  const HERO_STAR_NAMES = new Set([
    "Dubhe", "Merak", "Phecda", "Megrez", "Alioth", "Mizar", "Alkaid",
    "Betelgeuse", "Bellatrix", "Meissa", "Mintaka", "Alnilam", "Alnitak", "Saiph", "Rigel",
  ]);
  const HERO_BV = {
    Dubhe: 1.061, Merak: 0.033, Phecda: 0.044, Megrez: 0.077, Alioth: -0.022, Mizar: 0.057, Alkaid: -0.099,
    Betelgeuse: 1.500, Bellatrix: -0.224, Meissa: -0.160, Mintaka: -0.175, Alnilam: -0.184, Alnitak: -0.199, Saiph: -0.168, Rigel: -0.030,
  };
  // Exaggerated spectral colours, crisp fills, no halo.
  function starColor(bv) {
    if (bv < -0.15) return [78, 146, 255];
    if (bv < 0.00) return [112, 184, 255];
    if (bv < 0.30) return [156, 226, 255];
    if (bv < 0.58) return [255, 240, 132];
    if (bv < 0.90) return [255, 198, 48];
    if (bv < 1.40) return [255, 138, 32];
    return [255, 72, 36];
  }

  // Naked-eye planets, JPL approximate Keplerian elements (1800-2050), mean ecliptic J2000.
  // Each row: a, e, I, L, peri, node, then century rates.
  const PLANET_ELEMENTS = {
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
  };
  const PLANET_COLOR = {
    Mercury: [206, 220, 232],
    Venus: [255, 232, 156],
    Mars: [220, 58, 32],
    Jupiter: [240, 184, 78],
    Saturn: [232, 190, 78],
  };
  function heliocentricXYZ(name, T) {
    const base = PLANET_ELEMENTS[name][0], rate = PLANET_ELEMENTS[name][1];
    const a = base[0] + rate[0] * T;
    const e = base[1] + rate[1] * T;
    const I = (base[2] + rate[2] * T) * RAD;
    const L = base[3] + rate[3] * T;
    const peri = base[4] + rate[4] * T;
    const node = base[5] + rate[5] * T;
    const w = (peri - node) * RAD;
    const n = node * RAD;
    let M = mod(L - peri + 180, 360) - 180;
    const Mr = M * RAD;
    let E = Mr;
    for (let k = 0; k < 10; k++) E = E - (E - e * Math.sin(E) - Mr) / (1 - e * Math.cos(E));
    const xp = a * (Math.cos(E) - e);
    const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
    const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(n), sn = Math.sin(n), ci = Math.cos(I), si = Math.sin(I);
    return {
      x: (cw * cn - sw * sn * ci) * xp + (-sw * cn - cw * sn * ci) * yp,
      y: (cw * sn + sw * cn * ci) * xp + (-sw * sn + cw * cn * ci) * yp,
      z: (sw * si) * xp + (cw * si) * yp,
    };
  }
  function computePlanets(date) {
    const JD = date.getTime() / 86400000 + 2440587.5;
    const T = (JD - 2451545.0) / 36525.0;
    const earth = heliocentricXYZ("Earth", T);
    const eps = 23.4392911 * RAD;
    const out = [];
    for (const name of ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"]) {
      const h = heliocentricXYZ(name, T);
      const x = h.x - earth.x, y = h.y - earth.y, z = h.z - earth.z;
      const ye = y * Math.cos(eps) - z * Math.sin(eps);
      const ze = y * Math.sin(eps) + z * Math.cos(eps);
      const raDeg = mod(Math.atan2(ye, x) * DEG, 360);
      const decDeg = Math.atan2(ze, Math.hypot(x, ye)) * DEG;
      out.push({ name, raDeg, decDeg, color: PLANET_COLOR[name] });
    }
    return out;
  }


  function planetRadius(name, R) {
    if (name === "Jupiter") return Math.max(7.2, R * 0.026);
    if (name === "Saturn") return Math.max(6.0, R * 0.021);
    if (name === "Mars") return Math.max(5.6, R * 0.019);
    if (name === "Venus") return Math.max(6.0, R * 0.021);
    return Math.max(4.6, R * 0.015);
  }
  function planetExtent(name, R) {
    const r = planetRadius(name, R);
    return name === "Saturn" ? r * 2.35 : r;
  }
  function limbShade(ctx, r) {
    const g = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.15, 0, 0, r);
    g.addColorStop(0, "rgba(255,255,255,0.18)");
    g.addColorStop(0.62, "rgba(255,255,255,0)");
    g.addColorStop(1, "rgba(12, 8, 10, 0.42)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function drawDetailedPlanet(ctx, name, x, y, R, alpha) {
    const r = planetRadius(name, R);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.shadowBlur = 0;
    const ringTilt = -0.42;
    if (name === "Saturn") {
      ctx.save();
      ctx.rotate(ringTilt);
      ctx.beginPath();
      ctx.rect(-r * 2.6, -r * 2.6, r * 5.2, r * 2.6);
      ctx.clip();
      ctx.strokeStyle = "rgba(232, 206, 140, 0.95)";
      ctx.lineWidth = Math.max(1.1, r * 0.28);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.15, r * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(168, 132, 72, 0.85)";
      ctx.lineWidth = Math.max(0.6, r * 0.10);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.72, r * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    if (name === "Jupiter") {
      ctx.fillStyle = "#f3e2c0";
      ctx.fillRect(-r, -r, r * 2, r * 2);
      const bands = [
        [-0.92, 0.22, "#e7d3a4"],
        [-0.62, 0.20, "#c9844a"],
        [-0.34, 0.16, "#f6ead0"],
        [-0.12, 0.22, "#b85a38"],
        [0.16, 0.18, "#f0dcb4"],
        [0.40, 0.20, "#c46a3c"],
        [0.66, 0.22, "#e8d2a6"],
      ];
      for (const [y0, h, col] of bands) {
        ctx.fillStyle = col;
        ctx.fillRect(-r, y0 * r, r * 2, h * r);
      }
      ctx.fillStyle = "#c44732";
      ctx.beginPath();
      ctx.ellipse(r * 0.28, r * 0.28, r * 0.22, r * 0.13, -0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (name === "Saturn") {
      ctx.fillStyle = "#e2c27a";
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = "#c9a25a";
      ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.22);
      ctx.fillStyle = "#f0dca4";
      ctx.fillRect(-r, -r * 0.55, r * 2, r * 0.16);
      ctx.fillStyle = "#d2ae68";
      ctx.fillRect(-r, r * 0.28, r * 2, r * 0.18);
    } else if (name === "Mars") {
      ctx.fillStyle = "#c4452c";
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = "rgba(92, 32, 24, 0.72)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.22, r * 0.08, r * 0.38, r * 0.22, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(r * 0.32, r * 0.28, r * 0.26, r * 0.16, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4f7fb";
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.72, r * 0.34, r * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (name === "Venus") {
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, "#fff6dc");
      g.addColorStop(0.55, "#f3ddb0");
      g.addColorStop(1, "#e0bc78");
      ctx.fillStyle = g;
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeStyle = "rgba(214, 176, 110, 0.45)";
      ctx.lineWidth = Math.max(0.6, r * 0.10);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.12, r * 0.72, r * 0.22, 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(r * 0.05, r * 0.28, r * 0.62, r * 0.16, -0.25, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#c5ccd4";
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.fillStyle = "rgba(92, 100, 112, 0.7)";
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.1, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.28, r * 0.22, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.05, -r * 0.38, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(150, 158, 168, 0.55)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.05, r * 0.35, r * 0.34, r * 0.16, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    limbShade(ctx, r);
    ctx.restore();
    if (name === "Saturn") {
      ctx.save();
      ctx.rotate(ringTilt);
      ctx.beginPath();
      ctx.rect(-r * 2.6, 0, r * 5.2, r * 2.6);
      ctx.clip();
      ctx.strokeStyle = "rgba(244, 222, 164, 0.98)";
      ctx.lineWidth = Math.max(1.2, r * 0.30);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 2.15, r * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(186, 146, 78, 0.9)";
      ctx.lineWidth = Math.max(0.6, r * 0.10);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.72, r * 0.56, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  const URSA_MAJOR_LINES = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]];
  // Orion figure, indices into its star list:
  // 0 Betelgeuse, 1 Bellatrix, 2 Meissa, 3 Mintaka, 4 Alnilam, 5 Alnitak, 6 Saiph, 7 Rigel
  const ORION_LINES = [
    [1, 0],          // shoulders: Bellatrix - Betelgeuse
    [2, 1], [2, 0],  // head: Meissa to both shoulders
    [1, 3], [0, 5],  // torso sides: shoulders down to the belt ends
    [3, 4], [4, 5],  // belt: Mintaka - Alnilam - Alnitak
    [3, 7], [5, 6],  // legs: Mintaka - Rigel, Alnitak - Saiph
  ];

  // Display exaggeration so the two hero figures read clearly on a phone.
  // Ursa Major is scaled about the Merak-Dubhe midpoint so the pointer
  // sightline, and therefore the seasonal angle, stays unchanged.
  const UMA_DISPLAY_SCALE = 1.70;
  const ORION_DISPLAY_SCALE = 1.70;
  const MOON_DISPLAY_SCALE = 1.55;
  function dilateAbout(pts, ox, oy, k) {
    return pts.map((p) => ({
      ...p,
      x: ox + (p.x - ox) * k,
      y: oy + (p.y - oy) * k,
    }));
  }
  function enlargeOrion(pts, cx, cy, apR) {
    const belt = pts[4] || pts[0];
    let out = dilateAbout(pts, belt.x, belt.y, ORION_DISPLAY_SCALE);
    const limit = apR - Math.max(3.2, apR * 0.018);
    let maxR = 0;
    for (const q of out) maxR = Math.max(maxR, Math.hypot(q.x - cx, q.y - cy));
    if (maxR > limit && maxR > 0) {
      const pull = (maxR - limit);
      const br = Math.hypot(belt.x - cx, belt.y - cy) || 1;
      const nx = (belt.x - cx) / br, ny = (belt.y - cy) / br;
      out = out.map((q) => ({ ...q, x: q.x - nx * pull, y: q.y - ny * pull }));
    }
    return out;
  }

  const DUBHE_RA_DEG = 11.062 * 15;

  // Star projection: ang = ra - lst, screen point (cx + r*sin(ang), cy + r*cos(ang)).
  // As LST advances, ang decreases, so the sky (and Ursa Major's arrow) sweeps CLOCKWISE.
  // The night hour ring uses this same convention: hour h sits at angMidnight - h * sidereal deg per hour.
  // The gold arrow is the rim point of the Merak→Dubhe line extended past Merak.
  // That rim angle is a constant -1.841° from Dubhe's own projected angle.
  const ARROW_ANG_OFFSET = -1.841 * RAD;
  // Sidereal degrees per clock hour (360.98564736629 / 24).
  const SIDEREAL_DEG_PER_HOUR = 15.041068640262;
  function pointerAng(lstDeg) {
    return (DUBHE_RA_DEG - lstDeg) * RAD + ARROW_ANG_OFFSET;
  }
  function localClockMidnight(date) {
    const d = new Date(date.getTime());
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function starPoint(cx, cy, r, ang) {
    return { x: cx + r * Math.sin(ang), y: cy + r * Math.cos(ang) };
  }

  /* ---------------- Simplified Offline World Continents (lon, lat polygons) ---------------- */
  const CONTINENTS = [
    // North America
    [[-168,66],[-162,70],[-140,70],[-124,70],[-95,72],[-80,68],[-64,60],[-55,52],[-66,44],[-76,35],[-81,25],[-83,30],[-90,29],[-97,26],[-96,19],[-88,16],[-83,10],[-78,8],[-84,11],[-93,15],[-105,20],[-112,24],[-117,32],[-124,41],[-125,49],[-136,57],[-152,60],[-164,60]],
    // Greenland
    [[-52,60],[-44,60],[-34,68],[-20,76],[-22,82],[-42,83],[-58,78],[-56,68]],
    // South America
    [[-78,9],[-72,11],[-62,10],[-50,1],[-35,-6],[-38,-14],[-41,-22],[-48,-28],[-54,-35],[-62,-40],[-67,-54],[-74,-52],[-74,-40],[-71,-28],[-71,-18],[-81,-5],[-79,3]],
    // Europe
    [[-9,37],[-9,43],[-2,43],[-5,48],[2,51],[8,54],[10,58],[5,61],[12,66],[22,70],[32,70],[42,66],[48,58],[42,48],[38,45],[29,41],[24,38],[18,40],[15,38],[12,44],[6,43],[0,39],[-5,36]],
    // UK & Ireland
    [[-6,50],[1,51],[0,54],[-3,58],[-6,57],[-5,53]],
    // Africa
    [[-17,15],[-13,28],[-6,36],[10,37],[16,32],[25,31],[33,31],[39,21],[43,12],[51,11],[41,-2],[40,-14],[34,-26],[28,-33],[18,-34],[14,-22],[12,-10],[9,4],[2,6],[-8,5],[-15,10]],
    // Madagascar
    [[44,-25],[47,-25],[50,-15],[48,-12],[44,-18]],
    // Asia
    [[28,41],[36,36],[35,31],[43,13],[56,22],[60,25],[67,25],[72,20],[77,8],[80,14],[88,22],[95,16],[100,6],[104,2],[105,10],[109,13],[108,21],[116,23],[122,31],[120,38],[126,38],[129,35],[131,42],[140,46],[142,54],[158,56],[168,62],[178,66],[160,70],[135,72],[105,76],[75,72],[60,68],[48,66],[42,54],[46,44],[38,42]],
    // Japan
    [[130,31],[136,34],[141,38],[144,44],[141,44],[139,39],[133,35]],
    // SE Asia / Indonesia
    [[96,5],[105,-6],[115,-8],[126,-8],[119,-2],[108,2],[100,4]],
    // Australia
    [[114,-22],[122,-17],[131,-12],[136,-12],[142,-11],[146,-18],[153,-26],[150,-37],[140,-38],[132,-32],[122,-34],[115,-34],[113,-26]],
    // New Zealand
    [[167,-46],[172,-43],[177,-37],[174,-36],[170,-42]],
  ];

  /* ---------------- Procedural Stone Texture (100% Offline) ---------------- */
  function createStonePattern() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#e1d6c1";
    g.fillRect(0, 0, 256, 256);
    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 40; i++) {
      const y = rand() * 256;
      g.fillStyle = rand() > 0.5 ? "rgba(165, 146, 114, 0.07)" : "rgba(255, 250, 238, 0.10)";
      g.fillRect(0, y, 256, 1 + rand() * 4);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * 256, y = rand() * 256;
      g.fillStyle = rand() > 0.45
        ? ("rgba(96, 82, 60, " + (0.04 + rand() * 0.06) + ")")
        : ("rgba(255, 252, 244, " + (0.04 + rand() * 0.07) + ")");
      g.fillRect(x, y, 0.8 + rand() * 2.2, 0.6 + rand() * 1.1);
    }
    return c;
  }

  /* ---------------- Flat Face-On Top-Down Projection with Natural Vertical Pole Depth ---------------- */
  function makeFlatCamera(cx, cy, R) {
    const camDist = 5.2;
    return {
      cx, cy, R,
      // World (x, y, z): x=East (+right), y=North (+up on screen), z=height above dial plate
      project(x, y, z) {
        const k = camDist / Math.max(0.8, camDist - (z || 0));
        return {
          x: cx + x * R * k,
          y: cy - y * R * k,
          k,
        };
      },
    };
  }

  function projectShadowPt(p, sunX, sunY, sunZ) {
    const effZ = Math.max(0.072, sunZ);
    const t = p[2] / effZ;
    return [p[0] - sunX * t, p[1] - sunY * t];
  }

  /* ---------------- Sundial Watch Face ---------------- */
  const sundial = {
    id: "sundial",
    name: "3D Sundial",
    kind: "analog",
    bg: "#0b0c10",
    readout: true,

    mount(host) {
      activeSundialFace = this;
      this.loc = defaultLocation();
      this.stoneCanvas = createStonePattern();
      loadMoonPhoto();
      this.stonePat = null;
      this.gpsMsg = "";
      this.gpsTimer = 0;
      this.mapOpen = false;
      this.lastAstro = null;

      const root = document.createElement("div");
      root.className = "sd-root";
      root.innerHTML =
        '<div class="sd-canvas-wrap"><canvas class="sd-canvas" aria-label="Astronomical Sundial and Night Star Mirror"></canvas></div>' +
        '<div class="sd-footer">' +
          '<div class="sd-map-sheet" hidden role="dialog" aria-label="Interactive world map location picker">' +
            '<div class="sd-map-head">' +
              '<span class="sd-map-title">Tap anywhere on globe</span>' +
              '<span class="sd-map-coords mono"></span>' +
              '<button type="button" class="sd-btn sd-map-close" aria-label="Close map">✕</button>' +
            '</div>' +
            '<div class="sd-map-canvas-wrap"><canvas class="sd-map-canvas" width="560" height="280"></canvas></div>' +
          '</div>' +
          '<div class="sd-telemetry" aria-live="off"></div>' +
          '<div class="sd-bar" role="group" aria-label="Sundial location selector">' +
            '<select class="sd-select" aria-label="Choose location preset"></select>' +
            '<button type="button" class="sd-btn sd-map-toggle" aria-expanded="false" title="Pick location with a single tap on the globe">🌐 Map</button>' +
            '<button type="button" class="sd-btn sd-gps" title="Use device GPS coordinates">◎ GPS</button>' +
            '<button type="button" class="sd-btn sd-coord-toggle" aria-expanded="false" title="Enter custom latitude and longitude">± Lat</button>' +
          '</div>' +
          '<form class="sd-custom" hidden>' +
            '<label><span>Lat</span><input type="number" class="sd-lat" step="0.01" min="-89.9" max="89.9" required></label>' +
            '<label><span>Lon</span><input type="number" class="sd-lon" step="0.01" min="-180" max="180" required></label>' +
            '<button type="submit" class="sd-btn sd-apply">Set</button>' +
          '</form>' +
        '</div>';
      host.appendChild(root);

      this.root = root;
      this.canvasWrap = root.querySelector(".sd-canvas-wrap");
      this.canvas = root.querySelector(".sd-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.telemetryEl = root.querySelector(".sd-telemetry");
      this.selectEl = root.querySelector(".sd-select");
      this.gpsBtn = root.querySelector(".sd-gps");
      this.coordToggleBtn = root.querySelector(".sd-coord-toggle");
      this.customForm = root.querySelector(".sd-custom");
      this.latInput = root.querySelector(".sd-lat");
      this.lonInput = root.querySelector(".sd-lon");
      this.mapToggleBtn = root.querySelector(".sd-map-toggle");
      this.mapSheet = root.querySelector(".sd-map-sheet");
      this.mapCloseBtn = root.querySelector(".sd-map-close");
      this.mapCoordsEl = root.querySelector(".sd-map-coords");
      this.mapCanvas = root.querySelector(".sd-map-canvas");
      this.mapCtx = this.mapCanvas.getContext("2d");

      this.populateSelect();

      this.selectEl.addEventListener("change", () => {
        const p = PRESETS.find((x) => x.id === this.selectEl.value);
        if (p) this.setLocation({ id: p.id, name: p.name, lat: p.lat, lon: p.lon });
      });

      this.mapToggleBtn.addEventListener("click", () => this.toggleMap(!this.mapOpen));
      this.mapCloseBtn.addEventListener("click", () => this.toggleMap(false));

      // Single-tap / click anywhere on the interactive globe/map
      const pickFromMap = (clientX, clientY) => {
        const rect = this.mapCanvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const u = clamp((clientX - rect.left) / rect.width, 0, 1);
        const v = clamp((clientY - rect.top) / rect.height, 0, 1);
        const lon = Number(((u * 360) - 180).toFixed(2));
        const lat = Number((90 - v * 180).toFixed(2));
        const clat = clamp(lat, -85, 85);
        this.setLocation({ id: "map", name: "Map (" + formatCoords(clat, lon) + ")", lat: clat, lon });
        this.drawWorldMap();
      };
      this.mapCanvas.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        pickFromMap(e.clientX, e.clientY);
      });

      this.coordToggleBtn.addEventListener("click", () => {
        const open = this.customForm.hidden;
        if (open && this.mapOpen) this.toggleMap(false);
        this.customForm.hidden = !open;
        this.coordToggleBtn.setAttribute("aria-expanded", String(open));
        if (open) {
          this.latInput.value = this.loc.lat.toFixed(2);
          this.lonInput.value = this.loc.lon.toFixed(2);
        }
        this.resize();
      });

      this.customForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const lat = parseFloat(this.latInput.value);
        const lon = parseFloat(this.lonInput.value);
        if (isFinite(lat) && isFinite(lon)) {
          const clat = clamp(lat, -89.9, 89.9);
          const clon = clamp(lon, -180, 180);
          this.setLocation({ id: "custom", name: "Custom (" + formatCoords(clat, clon) + ")", lat: clat, lon: clon });
          this.customForm.hidden = true;
          this.coordToggleBtn.setAttribute("aria-expanded", "false");
          this.resize();
        }
      });

      this.gpsBtn.addEventListener("click", () => this.requestGPS());

      this.resize = () => {
        const rect = this.canvasWrap.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const w = Math.max(180, Math.floor(rect.width));
        const h = Math.max(160, Math.floor(rect.height));
        if (this.w !== w || this.h !== h || this.dpr !== dpr) {
          this.w = w; this.h = h; this.dpr = dpr;
          this.canvas.width = Math.round(w * dpr);
          this.canvas.height = Math.round(h * dpr);
        }
      };

      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.canvasWrap);
      this.resize();
    },

    toggleMap(open) {
      this.mapOpen = !!open;
      this.mapSheet.hidden = !this.mapOpen;
      this.mapToggleBtn.setAttribute("aria-expanded", String(this.mapOpen));
      if (this.mapOpen) {
        this.customForm.hidden = true;
        this.coordToggleBtn.setAttribute("aria-expanded", "false");
        this.drawWorldMap();
      }
      this.resize();
    },

    populateSelect() {
      const sel = this.selectEl;
      sel.innerHTML = "";
      for (const p of PRESETS) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.name + " (" + formatCoords(p.lat, p.lon) + ")";
        sel.appendChild(opt);
      }
      if (!PRESETS.some((p) => p.id === this.loc.id)) {
        const opt = document.createElement("option");
        opt.value = this.loc.id;
        opt.textContent = this.loc.name;
        sel.appendChild(opt);
      }
      sel.value = this.loc.id;
      if (this.mapCoordsEl) this.mapCoordsEl.textContent = formatCoords(this.loc.lat, this.loc.lon);
    },

    setLocation(loc) {
      this.loc = loc;
      saveLocation(loc);
      this.populateSelect();
      if (this.mapOpen) this.drawWorldMap();
    },

    showGpsStatus(msg) {
      this.gpsMsg = msg;
      clearTimeout(this.gpsTimer);
      this.gpsTimer = setTimeout(() => { this.gpsMsg = ""; }, 4200);
    },

    requestGPS() {
      if (!("geolocation" in navigator)) {
        this.showGpsStatus("GPS unavailable");
        return;
      }
      this.gpsBtn.disabled = true;
      this.gpsBtn.textContent = "◎ …";
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.gpsBtn.disabled = false;
          this.gpsBtn.textContent = "◎ GPS";
          const lat = clamp(pos.coords.latitude, -89.9, 89.9);
          const lon = clamp(pos.coords.longitude, -180, 180);
          this.setLocation({ id: "gps", name: "GPS (" + formatCoords(lat, lon) + ")", lat, lon });
          this.showGpsStatus("GPS locked");
        },
        (err) => {
          this.gpsBtn.disabled = false;
          this.gpsBtn.textContent = "◎ GPS";
          this.showGpsStatus(err && err.code === 1 ? "GPS permission denied" : "GPS unavailable");
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    },

    unmount() {
      if (this.ro) this.ro.disconnect();
      clearTimeout(this.gpsTimer);
    },

    drawWorldMap() {
      const ctx = this.mapCtx;
      const W = this.mapCanvas.width, H = this.mapCanvas.height;
      const toX = (lon) => ((lon + 180) / 360) * W;
      const toY = (lat) => ((90 - lat) / 180) * H;

      // Clean dark ocean background
      const ocean = ctx.createLinearGradient(0, 0, 0, H);
      ocean.addColorStop(0, "#0b111c");
      ocean.addColorStop(0.5, "#0e1624");
      ocean.addColorStop(1, "#0a0f19");
      ctx.fillStyle = ocean;
      ctx.fillRect(0, 0, W, H);

      // Subtle lat/lon graticule
      ctx.strokeStyle = "rgba(190, 168, 120, 0.10)";
      ctx.lineWidth = 1;
      for (let lon = -150; lon <= 150; lon += 30) {
        const x = toX(lon);
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
      for (let lat = -60; lat <= 60; lat += 30) {
        const y = toY(lat);
        ctx.strokeStyle = lat === 0 ? "rgba(210, 178, 114, 0.22)" : "rgba(190, 168, 120, 0.10)";
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }

      // Continents
      ctx.fillStyle = "#2b323e";
      ctx.strokeStyle = "rgba(208, 178, 120, 0.38)";
      ctx.lineWidth = 1.1;
      for (const poly of CONTINENTS) {
        ctx.beginPath();
        poly.forEach(([lon, lat], i) => {
          const x = toX(lon), y = toY(lat);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Live day/night terminator overlay
      if (this.lastAstro) {
        const dec = this.lastAstro.decDeg * RAD;
        const subLon = this.lastAstro.subSolarLon;
        ctx.fillStyle = "rgba(2, 4, 10, 0.45)";
        ctx.beginPath();
        const nightNorth = dec < 0;
        ctx.moveTo(0, nightNorth ? 0 : H);
        for (let px = 0; px <= W; px += 6) {
          const lon = (px / W) * 360 - 180;
          const ha = (lon - subLon) * RAD;
          const tanLat = Math.abs(Math.sin(dec)) < 1e-4 ? 0 : -Math.cos(ha) / Math.tan(dec);
          const lat = clamp(Math.atan(tanLat) * DEG, -89.5, 89.5);
          ctx.lineTo(px, toY(lat));
        }
        ctx.lineTo(W, nightNorth ? 0 : H);
        ctx.closePath();
        ctx.fill();
      }

      // Preset reference dots
      ctx.fillStyle = "rgba(218, 186, 122, 0.48)";
      for (const p of PRESETS) {
        ctx.beginPath();
        ctx.arc(toX(p.lon), toY(p.lat), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Active location brass pin
      const px = toX(this.loc.lon), py = toY(this.loc.lat);
      ctx.strokeStyle = "rgba(245, 206, 122, 0.75)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#f2c66d";
      ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#16120a";
      ctx.beginPath(); ctx.arc(px, py, 1.5, 0, Math.PI * 2); ctx.fill();

      if (this.mapCoordsEl) this.mapCoordsEl.textContent = formatCoords(this.loc.lat, this.loc.lon);
    },

    update(t) {
      if (!this.ctx || !this.w) return;
      const astro = computeAstronomy(t.date, this.loc.lat, this.loc.lon);
      this.lastAstro = astro;
      this.lastMoon = computeMoon(t.date, this.loc.lat, this.loc.lon, astro);
      const fx = twilightFactors(astro.altDeg);
      const alt = astro.altDeg;

      const lstH = Math.floor(astro.lstHours);
      const lstM = Math.floor((astro.lstHours - lstH) * 60);
      const solH = Math.floor(astro.solarHours);
      const solM = Math.floor((astro.solarHours - solH) * 60);
      let tele = "";
      if (alt <= -10) {
        tele = "NIGHT SKY · Ursa Major · LST " + pad2(lstH) + "h " + pad2(lstM) + "m · Sun " + alt.toFixed(1) + "°";
      } else if (alt < 0.5) {
        tele = "TWILIGHT · Sun " + alt.toFixed(1) + "° · LST " + pad2(lstH) + "h " + pad2(lstM) + "m";
      } else {
        tele = "SOLAR " + pad2(solH) + ":" + pad2(solM) + " · Sun Alt " + alt.toFixed(1) + "° · Az " + Math.round(astro.azDeg) + "°";
      }
      if (this.gpsMsg) tele = this.gpsMsg + " · " + tele;
      if (this.telemetryEl.textContent !== tele) this.telemetryEl.textContent = tele;

      this.draw(t, astro, fx);
      if (this.mapOpen) this.drawWorldMap();
    },

    draw(t, astro, fx) {
      const ctx = this.ctx;
      const w = this.w, h = this.h, dpr = this.dpr;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (!this.stonePat) this.stonePat = ctx.createPattern(this.stoneCanvas, "repeat");

      // Flat face-on circular dial (zero 3D tilt!) filling the stage cleanly
      const R = Math.min(w, h) * 0.455;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const cam = makeFlatCamera(cx, cy, R);

      const sunX = Math.cos(astro.alt) * Math.sin(astro.az);
      const sunY = Math.cos(astro.alt) * Math.cos(astro.az);
      const sunZ = Math.sin(astro.alt);

      const dayFactor = 1 - fx.sky;
      const goldenFactor = fx.golden;
      const currentMonth = t.date.getMonth() + 1; // 1..12

      // 1. Clean Dark Background
      ctx.fillStyle = "#0b0c10";
      ctx.fillRect(0, 0, w, h);

      // Subtle soft shadow behind circular brass case
      const caseShadow = ctx.createRadialGradient(cx, cy + R * 0.03, R * 0.85, cx, cy + R * 0.03, R * 1.16);
      caseShadow.addColorStop(0, "rgba(0,0,0,0.68)");
      caseShadow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = caseShadow;
      ctx.beginPath();
      ctx.arc(cx, cy + R * 0.03, R * 1.16, 0, Math.PI * 2);
      ctx.fill();

      // 2. Flat Face-On Circular Sundial Plate (Outer Brass Bezel + Carved Travertine + Decimal 1-12 + 12-Month Rings)
      this.drawDialPlate(ctx, cam, t, astro, sunX, sunY, dayFactor, goldenFactor, fx, currentMonth);

      // 3. Nighttime Plain Dark Mirror + 12-Month Rings + Ursa Minor Time Marker + 11 Faded Constellations + 8-Blade Brass Iris
      if (fx.sky > 0.002) {
        this.drawNightMirrorAndIris(ctx, cam, t, astro, fx, currentMonth, sunX, sunY);
      }

      // 4. Daytime Sleek 3D Cylindrical Brass Pole + Real 3D Shadow
      // The brass pole stays in place day and night; only its shadow follows daylight.
      // Unified 12-month rings & markings (same geometry day and night)

      // 4. Daytime Sleek 3D Cylindrical Brass Pole + Real 3D Shadow
      // The brass pole stays in place day and night; only its shadow follows daylight.
      this.drawPoleAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, 1, fx);


      // Small sun disc opposite the pole's shadow, on the outer rim track.
      this.drawSunMarker(ctx, cam, astro, goldenFactor, fx);

      // Moon phase emblem on the outer rim at the Moon's true azimuth.
      if (this.lastMoon) this.drawMoonMarker(ctx, cam, this.lastMoon, fx);

      // Night pointer on top of everything inside the sky aperture.
      if (fx.sky > 0.002 || fx.uma > 0.002) this.drawNightArrow(ctx, cam, t, astro, fx);

      if (fx.sky > 0.002) this.drawSkyLabels(ctx, cam, t, astro, fx);

      ctx.restore();
    },

    drawDialPlate(ctx, cam, t, astro, sunX, sunY, dayFactor, goldenFactor, fx, currentMonth) {
      const { cx, cy, R } = cam;
      const skyNight = fx.sky;
      // Daytime month numbers fade as the night sky washes over the plate.
      const numFade = 1 - skyNight;
      const dayDark = fx.dayDark;
      const lume = fx.lume;

      // Outer Antique Brushed Brass Bezel
      const bLit = lerp(0.46, 1.0, dayFactor);
      const bezelGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      bezelGrad.addColorStop(0, "rgb(" + Math.round(212 * bLit) + "," + Math.round(176 * bLit) + "," + Math.round(108 * bLit) + ")");
      bezelGrad.addColorStop(0.5, "rgb(" + Math.round(134 * bLit) + "," + Math.round(106 * bLit) + "," + Math.round(58 * bLit) + ")");
      bezelGrad.addColorStop(1, "rgb(" + Math.round(186 * bLit) + "," + Math.round(150 * bLit) + "," + Math.round(86 * bLit) + ")");
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.03, 0, Math.PI * 2);
      ctx.fillStyle = bezelGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 232, 178, " + (0.24 * bLit) + ")";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Inner Recessed Dial Face (Travertine in day, plain dark slate-obsidian rim at night)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * 0.96, 0, Math.PI * 2);
      ctx.clip();

      if (skyNight < 0.995) {
        ctx.fillStyle = this.stonePat || "#dfd4be";
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);

        const sunPt = cam.project(sunX * 0.7, sunY * 0.7, 0);
        const lightGrad = ctx.createRadialGradient(sunPt.x, sunPt.y, R * 0.08, cx, cy, R * 1.2);
        const warmA = 0.24 * goldenFactor;
        lightGrad.addColorStop(0, "rgba(255, " + Math.round(244 - goldenFactor * 48) + ", " + Math.round(216 - goldenFactor * 88) + ", " + (0.24 * dayFactor + warmA) + ")");
        lightGrad.addColorStop(0.7, "rgba(95, 82, 62, " + (0.08 + (1 - dayFactor) * 0.35) + ")");
        lightGrad.addColorStop(1, "rgba(22, 20, 28, " + (0.24 + (1 - dayFactor) * 0.45) + ")");
        ctx.fillStyle = lightGrad;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
      // Day dial darkens smoothly (+6° -> -10°) into deep shadowed bronze/charcoal at night,
      // staying subtly visible as a physical dark ring.
      if (dayDark > 0.002) {
        ctx.fillStyle = "rgba(24, 20, 17, " + (0.9 * dayDark) + ")";
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }

      // Outer brass hairline rings
      ctx.strokeStyle = "rgba(155, 122, 66, " + lerp(0.45, 0.72, dayFactor) + ")";
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.945, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, R * 0.77, 0, Math.PI * 2); ctx.stroke();

      // 12-Month concentric rings are drawn once, in one unified geometry, by drawUnifiedMonthRings().

      // Latitude-calibrated Solar Hour Lines & Decimal 1..12 Markings on Chapter Ring
      const hemi = this.loc.lat >= 0 ? 1 : -1;
      const effLatRad = Math.max(12, Math.abs(this.loc.lat)) * RAD;
      const sinPhi = Math.sin(effLatRad);

      for (let hr = 5; hr <= 19; hr++) {
        const H = (hr - 12) * 15 * RAD;
        let theta;
        if (Math.abs(hr - 12) === 6) {
          theta = hr < 12 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          theta = Math.atan(sinPhi * Math.tan(H));
          if (hr < 6) theta -= Math.PI;
          if (hr > 18) theta += Math.PI;
        }
        const dx = Math.sin(theta);
        const dy = hemi * Math.cos(theta);


        // Outer chapter ring tick: crisp in daylight, muted dark bronze at night
        const tickC = mix3([88, 68, 38], [112, 90, 58], dayDark);
        ctx.strokeStyle = rgba(tickC, lerp(0.7, 0.3, dayDark));
        ctx.lineWidth = hr === 12 ? 1.6 : 1.0;
        ctx.beginPath();
        ctx.moveTo(cx + dx * R * 0.942, cy - dy * R * 0.942);
        ctx.lineTo(cx + dx * R * 0.958, cy - dy * R * 0.958);
        ctx.stroke();

        // Daytime solar hour numerals — always visible on the outer chapter ring
        {
          const decNum = hr === 12 ? 12 : (hr > 12 ? hr - 12 : hr);
          const nx = cx + dx * R * 0.912;
          const ny = cy - dy * R * 0.912;
          const fs = Math.max(9, Math.round(R * 0.062));
          ctx.font = "700 " + fs + "px Inter, Georgia, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          // Day: dark engraved ink on sunlit travertine. Night: muted low-contrast bronze, no glow.
          const numC = mix3([44, 33, 18], [104, 84, 54], dayDark);
          ctx.shadowBlur = 0;
          ctx.fillStyle = rgba(numC, lerp(1, 0.62, dayDark));
          ctx.fillText(String(decNum), nx, ny);
        }
      }

      // Fine engraved graduations on the daytime hour track.
      // Subdivisions use the same hour-angle formula as the hour marks:
      // theta = atan(sin(lat) * tan(H)), H = (solar hour - 12) * 15°.
      {
        const tickC = mix3([78, 58, 32], [108, 86, 54], dayDark);
        const solarTheta = (hr) => {
          const H = (hr - 12) * 15 * RAD;
          let theta;
          if (Math.abs(hr - 12) === 6) {
            theta = hr < 12 ? -Math.PI / 2 : Math.PI / 2;
          } else {
            theta = Math.atan(sinPhi * Math.tan(H));
            if (hr < 6) theta -= Math.PI;
            if (hr > 18) theta += Math.PI;
          }
          return theta;
        };
        for (let m = 5 * 60; m <= 19 * 60; m += 5) {
          if (m % 60 === 0) continue;
          const hr = m / 60;
          const theta = solarTheta(hr);
          const dx = Math.sin(theta);
          const dy = hemi * Math.cos(theta);
          const half = m % 30 === 0;
          const quarter = m % 15 === 0;
          // Inner edge of the daytime hour track, just outside the night ring.
          const inner0 = R * 0.866;
          const inner1 = R * (half ? 0.888 : quarter ? 0.880 : 0.874);
          ctx.strokeStyle = rgba(tickC, lerp(half ? 0.62 : quarter ? 0.46 : 0.32, half ? 0.28 : 0.16, dayDark));
          ctx.lineWidth = half ? 0.9 : quarter ? 0.7 : 0.5;
          ctx.beginPath();
          ctx.moveTo(cx + dx * inner0, cy - dy * inner0);
          ctx.lineTo(cx + dx * inner1, cy - dy * inner1);
          ctx.stroke();
          // Outer edge of the daytime hour track.
          const outer1 = R * 0.956;
          const outer0 = R * (half ? 0.940 : quarter ? 0.946 : 0.950);
          ctx.strokeStyle = rgba(tickC, lerp(half ? 0.58 : quarter ? 0.42 : 0.28, half ? 0.26 : 0.14, dayDark));
          ctx.lineWidth = half ? 0.8 : 0.5;
          ctx.beginPath();
          ctx.moveTo(cx + dx * outer0, cy - dy * outer0);
          ctx.lineTo(cx + dx * outer1, cy - dy * outer1);
          ctx.stroke();
        }
      }

      // Night sidereal hour dial — always visible on its own dark concentric ring,
      // inside the fixed daytime solar hour ring, rotating with the date's sidereal offset.
      {
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.862, 0, Math.PI * 2);
        ctx.arc(cx, cy, R * 0.776, 0, Math.PI * 2, true);
        // Ring band itself crossfades with the plate: dark slate by day, deeper at night (geometry fixed).
        const band = mix3([30, 28, 34], [12, 15, 20], fx.sky);
        ctx.fillStyle = rgba(band, 0.92);
        ctx.fill("evenodd");
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.862, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(196, 160, 92, 0.55)";
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.776, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(196, 160, 92, 0.45)";
        ctx.lineWidth = 1.0;
        ctx.stroke();

        const angMid = this.fixedNightRingAngle(t);
        // Day: dimmed matte muted ink (~38% contrast, zero glow). Night: Super-LumiNova phosphor glow.
        // Day engraving colour adapts to the ring: muted on the daytime slate, faint on the night slate.
        const tickMajor = mix3([150, 146, 136], [200, 255, 224], lume);
        const tickMinor = mix3([132, 128, 120], [168, 255, 202], lume);
        const numC = mix3([160, 156, 146], [206, 255, 228], lume);
        const glowPx = lume * Math.max(5, R * 0.034);
        ctx.save();
        for (let h = 0; h < 24; h++) {
          const angH = angMid - h * SIDEREAL_DEG_PER_HOUR * RAD;
          const pTick0 = starPoint(cx, cy, R * 0.842, angH);
          const pTick1 = starPoint(cx, cy, R * 0.858, angH);
          const major = h % 3 === 0;
          ctx.shadowBlur = glowPx * 0.8;
          ctx.shadowColor = rgba([168, 255, 202], 1.0 * lume);
          ctx.strokeStyle = major ? rgba(tickMajor, lerp(0.16, 0.98, lume)) : rgba(tickMinor, lerp(0.11, 0.85, lume));
          ctx.lineWidth = major ? 1.5 : 0.9;
          ctx.beginPath();
          ctx.moveTo(pTick0.x, pTick0.y);
          ctx.lineTo(pTick1.x, pTick1.y);
          ctx.stroke();

          const pNum = starPoint(cx, cy, R * 0.812, angH);
          const fs = Math.max(8, Math.round(R * 0.048));
          ctx.font = "600 " + fs + "px Inter, system-ui, sans-serif"; // same weight day and night
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowBlur = glowPx;
          ctx.fillStyle = rgba(numC, lerp(0.17, 1, lume));
          const label = h % 12 === 0 ? 12 : h % 12;
          ctx.fillText(String(label), pNum.x, pNum.y);
          if (lume > 0.35) ctx.fillText(String(label), pNum.x, pNum.y); // second pass deepens the lume core
        }
        // Ultra-fine half-hour and quarter-hour lume ticks on the fixed night ring.
        for (let q = 0; q < 24 * 4; q++) {
          if (q % 4 === 0) continue;
          const h = q / 4;
          const angH = angMid - h * SIDEREAL_DEG_PER_HOUR * RAD;
          const half = q % 2 === 0;
          const r0 = R * (half ? 0.846 : 0.850);
          const r1 = R * 0.858;
          const p0 = starPoint(cx, cy, r0, angH);
          const p1 = starPoint(cx, cy, r1, angH);
          ctx.shadowBlur = glowPx * (half ? 0.55 : 0.3);
          ctx.shadowColor = rgba([168, 255, 202], 0.9 * lume);
          ctx.strokeStyle = rgba(tickMinor, lerp(half ? 0.10 : 0.06, half ? 0.72 : 0.42, lume));
          ctx.lineWidth = half ? 0.7 : 0.45;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore(); // end dial clip

      // Subtle N / E / S / W compass markers on outer brass bezel (fade subtly at night, keeping bezel ultra-clean)
      const cardA = lerp(0.35, 0.85, dayFactor);
      const cardinals = [["N", 0, 0.995], ["E", 0.995, 0], ["S", 0, -0.995], ["W", -0.995, 0]];
      const cfs = Math.max(8, Math.round(R * 0.048));
      ctx.font = "700 " + cfs + "px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const [lbl, x, y] of cardinals) {
        ctx.fillStyle = lbl === "N" ? ("rgba(255, 240, 200, " + cardA + ")") : ("rgba(38, 28, 14, " + cardA + ")");
        ctx.fillText(lbl, cx + x * R, cy - y * R);
      }
    },

    drawPoleAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, poleLift, fx) {
      // Night: shadowed dark antique bronze under faint moonlight (follows the day-dial darkening curve).
      const poleDark = fx ? fx.dayDark : 0;
      const shade = (hex) => {
        const n = parseInt(hex.slice(1), 16);
        const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
        const night = [Math.round(c[0] * 0.34 + 10), Math.round(c[1] * 0.32 + 9), Math.round(c[2] * 0.30 + 8)];
        return "rgb(" + mix3(c, night, poleDark).join(",") + ")";
      };
      const { cx, cy, R } = cam;
      const hemi = this.loc.lat >= 0 ? 1 : -1;
      const styleAngle = clamp(Math.abs(this.loc.lat), 15, 70) * RAD;
      const poleLen = 0.62 * poleLift;
      const tipX = 0;
      const tipY = hemi * poleLen * Math.cos(styleAngle);
      const tipZ = poleLen * Math.sin(styleAngle);

      // 1. Real 3D Cylindrical Pole Shadow (Umbra + Soft Penumbra) projected onto flat dial plate
      const shadowStrength = (fx ? fx.shadow : smootherstep(-1, 8, astro.altDeg)) * poleLift;
      if (shadowStrength > 0.003 && sunZ > 0.0005) {
        const sTip = projectShadowPt([tipX, tipY, tipZ], sunX, sunY, sunZ);
        const p0 = { x: cx, y: cy };
        const p1 = cam.project(sTip[0], sTip[1], 0);

        const sdx = p1.x - p0.x, sdy = p1.y - p0.y;
        const slen = Math.max(1, Math.hypot(sdx, sdy));
        const px = -sdy / slen, py = sdx / slen;

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.95, 0, Math.PI * 2);
        ctx.clip();

        const lowSunSoft = clamp(1 - astro.altDeg / 40, 0.3, 1.0) + (1 - shadowStrength) * 0.9;
        const baseW = R * 0.0115; // slender needle shadow matching the thin pole
        const passes = [
          { tipW: baseW + R * 0.0187 * lowSunSoft, alpha: 0.11 * shadowStrength },
          { tipW: baseW + R * 0.0104 * lowSunSoft, alpha: 0.17 * shadowStrength },
          { tipW: baseW + R * 0.0042 * lowSunSoft, alpha: 0.24 * shadowStrength },
          { tipW: baseW * 0.95,                   alpha: 0.36 * shadowStrength },
        ];

        for (const pass of passes) {
          const sGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
          sGrad.addColorStop(0, "rgba(18, 15, 22, " + (pass.alpha * 1.15) + ")");
          sGrad.addColorStop(0.7, "rgba(22, 19, 28, " + (pass.alpha * 0.85) + ")");
          sGrad.addColorStop(1, "rgba(26, 24, 34, " + (pass.alpha * 0.48) + ")");

          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(p0.x + px * baseW, p0.y + py * baseW);
          ctx.lineTo(p1.x + px * pass.tipW, p1.y + py * pass.tipW);
          ctx.arc(p1.x, p1.y, pass.tipW, Math.atan2(py, px), Math.atan2(-py, -px), false);
          ctx.lineTo(p0.x - px * baseW, p0.y - py * baseW);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Top-down brass pin: slim circular collar + centered pinhead at (cx, cy). No tilted rod.
      const collarR = R * 0.028;
      const pinR = Math.max(2.4, R * 0.0125); // pinhead sized to the thin shadow
      // Soft contact shadow, centered so it does not read as a second stick.
      ctx.fillStyle = "rgba(18, 14, 10, " + (0.28 * (1 - 0.55 * poleDark)) + ")";
      ctx.beginPath();
      ctx.arc(cx, cy, collarR * 1.12, 0, Math.PI * 2);
      ctx.fill();

      const cGrad = ctx.createRadialGradient(
        cx + sunX * collarR * 0.28, cy - sunY * collarR * 0.28, collarR * 0.15,
        cx, cy, collarR
      );
      cGrad.addColorStop(0, shade("#e6c57a"));
      cGrad.addColorStop(0.62, shade("#a98240"));
      cGrad.addColorStop(1, shade("#553e1b"));
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, collarR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(38, 26, 12, " + (0.7 * (1 - 0.35 * poleDark)) + ")";
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // 3. Raised metallic pinhead, perfectly centered (looking straight down the vertical pin).
      const fGrad = ctx.createRadialGradient(
        cx + sunX * pinR * 0.35, cy - sunY * pinR * 0.35, pinR * 0.08,
        cx, cy, pinR
      );
      fGrad.addColorStop(0, shade("#fff6d6"));
      fGrad.addColorStop(0.45, shade("#e0b45e"));
      fGrad.addColorStop(1, shade("#6a4c1e"));
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, pinR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(48, 32, 12, " + (0.55 * (1 - 0.3 * poleDark)) + ")";
      ctx.lineWidth = 0.7;
      ctx.stroke();
    },


    drawSunMarker(ctx, cam, astro, goldenFactor, fx) {
      const { cx, cy, R } = cam;
      const vis = fx ? fx.sun : smootherstep(-1.5, 4, astro.altDeg);
      if (vis <= 0.01) return;
      // Horizontal sun direction: azimuth from north, clockwise. Opposite the shadow.
      const dx = Math.sin(astro.az);
      const dy = Math.cos(astro.az);
      const rr = R * 0.995;
      const sx = cx + dx * rr;
      const sy = cy - dy * rr;
      const day = smootherstep(-1.5, 14, astro.altDeg);
      const amber = clamp(goldenFactor * 0.8 + (1 - day) * 0.9, 0, 1);
      const cr = 255;
      const cg = Math.round(lerp(168, 214, day) - amber * 18);
      const cb = Math.round(lerp(64, 96, day) - amber * 10);
      const discR = Math.max(4.2, R * 0.028);

      ctx.save();
      ctx.globalAlpha = vis;
      const halo = ctx.createRadialGradient(sx, sy, discR * 0.4, sx, sy, discR * 2.3);
      halo.addColorStop(0, "rgba(" + cr + "," + cg + "," + cb + ",0.42)");
      halo.addColorStop(1, "rgba(" + cr + "," + cg + "," + cb + ",0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, discR * 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(" + cr + "," + Math.min(255, cg + 12) + "," + cb + ",0.9)";
      ctx.lineWidth = Math.max(1, R * 0.006);
      ctx.lineCap = "round";
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const r0 = discR * 1.32, r1 = discR * (i % 2 === 0 ? 1.85 : 1.68);
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(a) * r0, sy + Math.sin(a) * r0);
        ctx.lineTo(sx + Math.cos(a) * r1, sy + Math.sin(a) * r1);
        ctx.stroke();
      }

      const disc = ctx.createRadialGradient(sx - discR * 0.3, sy - discR * 0.35, discR * 0.1, sx, sy, discR);
      disc.addColorStop(0, "rgb(255, 248, 214)");
      disc.addColorStop(0.55, "rgb(" + cr + "," + Math.min(255, cg + 16) + "," + Math.min(255, cb + 20) + ")");
      disc.addColorStop(1, "rgb(" + Math.round(cr * 0.86) + "," + Math.round(cg * 0.78) + "," + Math.round(cb * 0.7) + ")");
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(sx, sy, discR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(120, 78, 18, 0.55)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    },


    // ONE unified set of 12 concentric month rings, labels, midnight markers and current-month
    // hour ticks, drawn identically (same geometry) by day and by night. Only colour, alpha and
    // glow interpolate smoothly with the twilight factors.
    drawUnifiedMonthRings(ctx, cam, t, astro, fx, currentMonth) {
      const { cx, cy, R } = cam;
      const apertureR = 0.77;
      const sky = fx.sky;
      const lume = fx.lume;
      const rInner = 0.15, rOuter = apertureR * 0.95;
      const stepR = (rOuter - rInner) / 12;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * apertureR, 0, Math.PI * 2);
      ctx.clip();
      ctx.shadowBlur = 0;

      // Engraved ring colour: warm brown ink on sunlit stone -> faint cool grey on the night sky
      const engrave = mix3([104, 84, 52], [180, 188, 204], sky);
      const engraveA = lerp(0.46, 0.13, sky);
      // Luminous coating: faint matte engraving in daylight -> pale mint Super-LumiNova at night
      const coat = mix3(mix3([120, 96, 52], [150, 150, 140], sky * (1 - lume)), [184, 255, 214], lume);
      const coatA = lerp(0.20, 0.92, lume);
      const glowPx = lume * Math.max(3, R * 0.016);

      for (let m = 1; m <= 12; m++) {
        const rm0 = rInner + (m - 1) * stepR;
        const rm1 = rInner + m * stepR;
        const rMid = (rm0 + rm1) * 0.5;
        const isCur = m === currentMonth;
        // All 12 month circles share one faint reference style: no highlighted current-month band,
        // so nothing bright sits at the aperture edge where the night arrow points.
        ctx.beginPath();
        ctx.arc(cx, cy, R * rm1, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(engrave, engraveA);
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
      // Outermost month circle (month 12 outer edge)
      ctx.beginPath();
      ctx.arc(cx, cy, R * rOuter, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(engrave, engraveA);
      ctx.lineWidth = 0.75;
      ctx.stroke();
      // Outermost boundary ring (month 12 outer edge is rOuter; month 1 inner edge)
      ctx.beginPath();
      ctx.arc(cx, cy, R * rInner, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(engrave, engraveA);
      ctx.lineWidth = 0.75;
      ctx.stroke();

      // Seasonal midnight markers on each month ring
      const year = t.date.getFullYear();
      for (let m = 1; m <= 12; m++) {
        const rm0 = rInner + (m - 1) * stepR;
        const rm1 = rInner + m * stepR;
        const sampleDay = m === currentMonth ? t.date : new Date(year, m - 1, 15, 12, 0, 0, 0);
        const sample = localClockMidnight(sampleDay);
        const angM = pointerAng(computeAstronomy(sample, this.loc.lat, this.loc.lon).lstDeg);
        const p0 = starPoint(cx, cy, R * rm0, angM);
        const p1 = starPoint(cx, cy, R * rm1, angM);
        const isCur = m === currentMonth;
        if (isCur) {
          ctx.shadowBlur = 0;
          ctx.strokeStyle = rgba(mix3([120, 96, 56], [206, 176, 112], sky), lerp(0.55, 0.7, sky));
          ctx.lineWidth = 1.4;
        } else {
          ctx.shadowBlur = 0;
          ctx.strokeStyle = rgba(mix3([120, 96, 56], [206, 176, 112], sky), lerp(0.42, 0.55, sky));
          ctx.lineWidth = 1.2;
        }
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;

      // Hour ticks on the current-month ring, aligned with the nocturnal hour numerals
      const angMid = pointerAng(computeAstronomy(localClockMidnight(t.date), this.loc.lat, this.loc.lon).lstDeg);
      const cur0 = rInner + (currentMonth - 1) * stepR;
      const cur1 = rInner + currentMonth * stepR;
      for (let h = 0; h < 24; h++) {
        const angH = angMid - h * SIDEREAL_DEG_PER_HOUR * RAD;
        const p0 = starPoint(cx, cy, R * (cur0 + stepR * 0.12), angH);
        const p1 = starPoint(cx, cy, R * (cur1 - stepR * 0.12), angH);
        const major = h % 3 === 0;
        ctx.shadowBlur = 0;
        ctx.strokeStyle = rgba(coat, (major ? lerp(0.30, 0.62, lume) : lerp(0.18, 0.38, lume)));
        ctx.lineWidth = major ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.restore();
    },

    // Month numerals 1-12 along the bottom meridian, drawn after the pole so the collar never hides them.
    drawUnifiedMonthLabels(ctx, cam, fx, currentMonth) {
      const { cx, cy, R } = cam;
      const apertureR = 0.77;
      const sky = fx.sky;
      const lume = fx.lume;
      const rInner = 0.15, rOuter = apertureR * 0.95;
      const stepR = (rOuter - rInner) / 12;
      ctx.save();
      ctx.shadowBlur = 0;
      for (let m = 1; m <= 12; m++) {
        const rMid = rInner + (m - 0.5) * stepR;
        const isCur = m === currentMonth;
        const fs = Math.max(7, Math.round(R * stepR * 0.78));
        const ly = cy + R * rMid;
        ctx.font = (isCur ? "800 " : "600 ") + fs + "px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const tw = Math.max(fs * 1.15, ctx.measureText(String(m)).width + fs * 0.7);
        const th = fs * 1.15;
        if (isCur) {
          // Current-month badge: gold by day, luminous mint-gold at night, same pill shape
          const badge = mix3([186, 122, 18], [214, 164, 58], sky);
          ctx.fillStyle = rgba(badge, lerp(0.92, 0.95, sky));
          ctx.beginPath();
          ctx.roundRect(cx - tw / 2, ly - th / 2, tw, th, th / 2);
          ctx.fill();
          ctx.fillStyle = rgba(mix3([255, 250, 236], [22, 16, 8], sky), 1);
        } else {
          const back = mix3([236, 228, 210], [6, 7, 10], sky);
          ctx.fillStyle = rgba(back, lerp(0.55, 0.72, sky));
          ctx.fillRect(cx - fs * 0.7, ly - fs * 0.55, fs * 1.4, fs * 1.1);
          ctx.fillStyle = rgba(mix3([86, 68, 40], [196, 168, 112], sky), lerp(0.85, 0.8, sky));
        }
        ctx.fillText(String(m), cx, ly + 0.3);
      }
      ctx.restore();
    },

    // Clean high-resolution astronomical Moon emblem on the outer bezel rim at the Moon's true azimuth.
    // Fixed night hour ring: calibrated once per year so that on Jan 1 at 00:00 local time
    // (location zone) the raw Ursa Major pointer sits on hour 0. Never rotates with time or date.
    fixedNightRingAngle(t) {
      const year = t.date.getFullYear();
      const key = year + ":" + this.loc.lat.toFixed(3) + ":" + this.loc.lon.toFixed(3);
      if (this._fixedRingKey === key) return this._fixedRingAng;
      let jan1;
      if (window.SUNDIAL_ASTRO && window.SUNDIAL_ASTRO.zonedTimeToMs) {
        jan1 = new Date(window.SUNDIAL_ASTRO.zonedTimeToMs(year, 1, 1, 0, 0, 0, 0));
      } else {
        jan1 = new Date(year, 0, 1, 0, 0, 0, 0);
      }
      this._fixedRingKey = key;
      this._fixedRingAng = pointerAng(computeAstronomy(jan1, this.loc.lat, this.loc.lon).lstDeg);
      return this._fixedRingAng;
    },

    // Local clock time (location zone) in hours, 0..24.
    localClockHours(t) {
      if (window.SUNDIAL_ASTRO && window.SUNDIAL_ASTRO.partsForActiveZone) {
        const p = window.SUNDIAL_ASTRO.partsForActiveZone(t.date.getTime());
        return p.h + p.m / 60 + p.s / 3600;
      }
      return t.date.getHours() + t.date.getMinutes() / 60 + t.date.getSeconds() / 3600;
    },

    drawMoonMarker(ctx, cam, moon, fx) {
      const { cx, cy, R } = cam;
      const nightIn = fx.moon;
      if (nightIn <= 0.01) return;
      const above = smootherstep(-8, 2, moon.altDeg);
      const vis = nightIn * lerp(0.42, 1, above);
      if (vis <= 0.01) return;
      loadMoonPhoto();
      if (!moonPhoto && moonPhotoState === "error" && !this.moonTex) this.moonTex = createMoonTexture(1024);

      // Place the Moon inside the sky dome at its true equatorial position, using the same polar
      // projection as the 12 constellations: ang = RA - LST, radius from declination.
      const apertureR = 0.77;
      const apR = R * apertureR;
      const discR = Math.max(5.6, R * 0.036) * MOON_DISPLAY_SCALE;
      const maxStarR = apR * 0.93;
      const rNorm = clamp((90 - moon.decDeg) / 104, 0, 0.98);
      const mAng = (moon.raDeg - this.lastAstro.lstDeg) * RAD;
      let mr = rNorm * maxStarR;
      // Keep the disc inside the aperture (softly clamp near the rim).
      const rMax = apR - discR * 1.15;
      let rimFade = 1;
      if (mr > rMax) {
        rimFade = 1 - 0.35 * smootherstep(rMax, rMax + discR * 2.5, mr);
        mr = rMax;
      }
      const mx = cx + mr * Math.sin(mAng);
      const my = cy + mr * Math.cos(mAng);
      // Local horizon-wash fading, same model as the stars.
      const washM = horizonWashModel(this.lastAstro.altDeg, fx.sky);
      const washFadeM = 1 - 0.94 * horizonWashAt(washM, cx, cy, apR, this.lastAstro.azDeg, mx, my);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, apR - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = vis * washFadeM * rimFade;
      const visMoon = ctx.globalAlpha;
      ctx.shadowBlur = 0;
      // Soft moonlit halo
      const halo = ctx.createRadialGradient(mx, my, discR * 0.8, mx, my, discR * 2.1);
      halo.addColorStop(0, "rgba(200, 214, 240, " + (0.26 * (0.3 + 0.7 * moon.illum)) + ")");
      halo.addColorStop(1, "rgba(200, 214, 240, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(mx, my, discR * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(mx, my);
      // Polar sky projection: celestial north points from the Moon toward the pole (centre);
      // celestial east is the direction of increasing RA. chi is the bright-limb position angle
      // measured from north toward east, so the bright limb faces the Sun.
      {
        const nx = -Math.sin(mAng), ny = -Math.cos(mAng);
        const ex = Math.cos(mAng), ey = -Math.sin(mAng);
        const lx = nx * Math.cos(moon.chi) + ex * Math.sin(moon.chi);
        const ly = ny * Math.cos(moon.chi) + ey * Math.sin(moon.chi);
        ctx.rotate(Math.atan2(ly, lx));
      }

      const tex = moonPhoto || this.moonTex;
      // Lit portion: bright limb is the +x semicircle (after rotation). Per-pixel spherical lighting
      // gives the true curved terminator (ellipse in projection), with a soft penumbra, gentle
      // spherical limb shading and faint bluish earthshine on the night side.
      const k = clamp(moon.illum, 0, 1);
      const phaseCanvas = renderMoonPhase(tex, k, Math.max(64, Math.ceil(discR * 2 * (this.dpr || 1) * 1.5)));
      ctx.drawImage(phaseCanvas, -discR, -discR, discR * 2, discR * 2);

      ctx.beginPath();
      ctx.arc(0, 0, discR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(210, 216, 230, 0.45)";
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.restore();
    },


    // Ursa Major sightline and night arrow, drawn last so rings, pole and labels never hide the arrow tip.

    drawSkyLabels(ctx, cam, t, astro, fx) {
      const { cx, cy, R } = cam;
      const vis = Math.max(fx.stars, fx.uma * 0.85);
      if (vis <= 0.02) { window.__skyLabels = []; return; }
      const apertureR = 0.77;
      const apR = R * apertureR;
      const maxStarR = apR * 0.93;
      const lstDeg = astro.lstDeg;
      const wash = horizonWashModel(astro.altDeg, fx.sky);
      const washFade = (x, y) => 1 - 0.94 * horizonWashAt(wash, cx, cy, apR, astro.azDeg, x, y);
      const project = (raDeg, decDeg) => {
        const rNorm = (90 - decDeg) / 104;
        if (rNorm < 0 || rNorm > 0.98) return null;
        const ang = (raDeg - lstDeg) * RAD;
        return { x: cx + rNorm * maxStarR * Math.sin(ang), y: cy + rNorm * maxStarR * Math.cos(ang) };
      };
      const fs = Math.max(8, Math.round(R * 0.030));
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, apR - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.font = "600 " + fs + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.shadowBlur = 0;

      const boxes = [];
      const addBox = (x, y, w, h) => boxes.push({ x, y, w, h });
      const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      const segDist = (px, py, x1, y1, x2, y2) => {
        const dx = x2 - x1, dy = y2 - y1;
        const L2 = dx * dx + dy * dy || 1;
        let u = ((px - x1) * dx + (py - y1) * dy) / L2;
        u = clamp(u, 0, 1);
        return Math.hypot(px - (x1 + dx * u), py - (y1 + dy * u));
      };
      const boxHitsSeg = (b, seg) => {
        const pts = [
          [b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h],
          [b.x + b.w / 2, b.y + b.h / 2],
        ];
        return pts.some((p) => segDist(p[0], p[1], seg[0], seg[1], seg[2], seg[3]) < 5);
      };
      addBox(cx - R * 0.055, cy - R * 0.055, R * 0.11, R * 0.11);
      if (this._degLabel) {
        const d = this._degLabel;
        addBox(d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
      }
      const bodies = [];
      const planets = computePlanets(t.date);
      for (const pl of planets) {
        const p = project(pl.raDeg, pl.decDeg);
        if (!p) continue;
        const ext = planetExtent(pl.name, R);
        bodies.push({ kind: "planet", name: pl.name, x: p.x, y: p.y, r: ext });
        addBox(p.x - ext, p.y - ext, ext * 2, ext * 2);
      }
      if (this.lastMoon && fx.moon > 0.01) {
        const discR = Math.max(5.6, R * 0.036) * MOON_DISPLAY_SCALE;
        const rNorm = clamp((90 - this.lastMoon.decDeg) / 104, 0, 0.98);
        const mAng = (this.lastMoon.raDeg - lstDeg) * RAD;
        let mr = rNorm * maxStarR;
        const rMax = apR - discR * 1.15;
        if (mr > rMax) mr = rMax;
        const mx = cx + mr * Math.sin(mAng);
        const my = cy + mr * Math.cos(mAng);
        addBox(mx - discR * 1.15, my - discR * 1.15, discR * 2.3, discR * 2.3);
      }

      const rendered = [];
      const tryLabel = (name, x, y, bodyR, op) => {
        if (op < 0.05) return false;
        const tw = ctx.measureText(name).width;
        const th = fs + 2;
        const gap = bodyR + 3;
        const cands = [
          [x + gap, y - th / 2],
          [x - gap - tw, y - th / 2],
          [x - tw / 2, y - gap - th],
          [x - tw / 2, y + gap],
          [x + gap * 0.7, y - gap - th],
          [x - gap * 0.7 - tw, y + gap],
          [x + gap, y - gap - th],
          [x - gap - tw, y - gap - th],
          [x + gap, y + gap],
          [x - gap - tw, y + gap],
          [x + gap * 1.6, y - th / 2],
          [x - gap * 1.6 - tw, y - th / 2],
          [x - tw / 2, y - gap - th * 2.1],
          [x - tw / 2, y + gap + th * 1.1],
        ];
        const ix = cx - x, iy = cy - y;
        const il = Math.hypot(ix, iy) || 1;
        const ux = ix / il, uy = iy / il;
        for (const dist of [gap + 2, gap + th + 2, gap + th * 2.2]) {
          cands.push([x + ux * dist - tw / 2, y + uy * dist - th / 2]);
          cands.push([x + ux * dist - tw / 2 + uy * (tw * 0.6), y + uy * dist - th / 2 - ux * (tw * 0.6)]);
          cands.push([x + ux * dist - tw / 2 - uy * (tw * 0.6), y + uy * dist - th / 2 + ux * (tw * 0.6)]);
        }
        for (const [lx, ly] of cands) {
          const box = { x: lx - 1, y: ly, w: tw + 2, h: th };
          const corners = [[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]];
          if (corners.some((c) => Math.hypot(c[0] - cx, c[1] - cy) > apR - 3)) continue;
          if (boxes.some((b) => hit(box, b))) continue;
          if ((this._ptrSegs || []).some((seg) => boxHitsSeg(box, seg))) continue;
          ctx.fillStyle = "rgba(226, 232, 240, " + (0.82 * op) + ")";
          ctx.fillText(name, lx, ly + th / 2);
          boxes.push(box);
          rendered.push(name);
          return true;
        }
        return false;
      };

      bodies.sort((a, b) => Math.hypot(b.x - cx, b.y - cy) - Math.hypot(a.x - cx, a.y - cy));
      for (const b of bodies) {
        const op = vis * washFade(b.x, b.y);
        tryLabel(b.name, b.x, b.y, b.r, op);
      }

      const priority = ["Arcturus", "Vega", "Capella", "Betelgeuse", "Rigel", "Procyon", "Aldebaran", "Altair", "Deneb", "Regulus", "Sirius"];
      let starLabels = 0;
      for (const name of priority) {
        if (starLabels >= 6) break;
        const st = BRIGHT_STARS.find((s) => s[0] === name);
        if (!st) continue;
        let p;
        if (name === "Betelgeuse" || name === "Rigel") {
          const orion = CONSTELLATIONS.find((c) => c.name === "Orion");
          const raw = orion.stars.map((star) => {
            const raDeg = star[1] * 15;
            const decDeg = star[2];
            const rNorm = clamp((90 - decDeg) / 104, 0, 0.98);
            const ang = (raDeg - lstDeg) * RAD;
            return { name: star[0], x: cx + rNorm * maxStarR * Math.sin(ang), y: cy + rNorm * maxStarR * Math.cos(ang), mag: star[3] };
          });
          const oPts = enlargeOrion(raw, cx, cy, apR);
          p = oPts.find((q) => q.name === name);
        } else {
          p = project(st[1] * 15, st[2]);
        }
        if (!p) continue;
        if (Math.hypot(p.x - cx, p.y - cy) > apR - fs * 1.6) continue;
        const op = vis * washFade(p.x, p.y);
        if (tryLabel(name, p.x, p.y, Math.max(3.2, R * 0.012), op)) starLabels++;
      }
      window.__skyLabels = rendered;
      ctx.restore();
    },

    drawNightArrow(ctx, cam, t, astro, fx) {
      const { cx, cy, R } = cam;
      const apertureR = 0.77;
      const umaVis = fx.uma;
      const lume = fx.lume;
      this._degLabel = null;
      this._ptrSegs = null;
      if (umaVis <= 0.01) return;
      const lstDeg = astro.lstDeg;
      const maxStarR = R * apertureR * 0.93;
      const projectStar = (st) => {
        const raDeg = st[1] * 15;
        const decDeg = st[2];
        const rNorm = clamp((90 - decDeg) / 104, 0, 0.98);
        const ang = (raDeg - lstDeg) * RAD;
        return { x: cx + rNorm * maxStarR * Math.sin(ang), y: cy + rNorm * maxStarR * Math.cos(ang) };
      };
      const uma = CONSTELLATIONS.find((c) => c.name === "Ursa Major");
      const umaRaw = uma.stars.map(projectStar);
      const polarisStar = CONSTELLATIONS.find((c) => c.name === "Ursa Minor").stars[0];
      const polarisPt = projectStar(polarisStar);
      const umaPts = dilateAbout(umaRaw, polarisPt.x, polarisPt.y, UMA_DISPLAY_SCALE);
      // Put the two pointer stars back on the original Merak-Dubhe sightline so
      // enlarging the figure does not change the seasonal angle.
      {
        const m0 = umaRaw[1], d0 = umaRaw[0];
        let lx = d0.x - m0.x, ly = d0.y - m0.y;
        const ll = Math.hypot(lx, ly) || 1;
        lx /= ll; ly /= ll;
        for (const idx of [0, 1]) {
          const q = umaPts[idx];
          const along = (q.x - m0.x) * lx + (q.y - m0.y) * ly;
          umaPts[idx] = { ...q, x: m0.x + lx * along, y: m0.y + ly * along };
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * apertureR, 0, Math.PI * 2);
      ctx.clip();
      ctx.shadowBlur = 0;

      // Sightline Merak -> Dubhe -> Polaris. v points from the pointer stars toward Polaris
      // and continues through the centre to the far side of the night hour ring.
      const merak = umaPts[1], dubhe = umaPts[0];
      let vx = dubhe.x - merak.x, vy = dubhe.y - merak.y;
      const vlen = Math.hypot(vx, vy) || 1;
      vx /= vlen; vy /= vlen;
      const rim = R * 0.776; // inner edge of the night hour ring
      const hitRim = (ox, oy, dx, dy) => {
        const fx0 = ox - cx, fy0 = oy - cy;
        const bq = fx0 * dx + fy0 * dy;
        const cq = fx0 * fx0 + fy0 * fy0 - rim * rim;
        const disc = Math.max(0, bq * bq - cq);
        return -bq + Math.sqrt(disc);
      };
      const fwd = hitRim(dubhe.x, dubhe.y, vx, vy);
      const farX = dubhe.x + vx * fwd;
      const farY = dubhe.y + vy * fwd;
      // Screen angle convention of starPoint: x = cx + r sin(ang), y = cy + r cos(ang).
      // The continuation through Polaris, on the far side from Ursa Major.
      const thetaCont = Math.atan2(farX - cx, farY - cy);
      // The same sightline on the Ursa Major side. On Jan 1 this end coincides with local time.
      const back = hitRim(merak.x, merak.y, -vx, -vy);
      const rawTipX = merak.x - vx * back;
      const rawTipY = merak.y - vy * back;
      const thetaRaw = Math.atan2(rawTipX - cx, rawTipY - cy);
      this._ptrSegs = [
        [merak.x, merak.y, cx, cy],
        [cx, cy, farX, farY],
      ];

      // Corrected time direction on the fixed ring.
      const fixed0 = this.fixedNightRingAngle(t);
      const H = this.localClockHours(t);
      const thetaTime = fixed0 - H * SIDEREAL_DEG_PER_HOUR * RAD;
      let delta = thetaTime - thetaRaw;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta)); // -pi..pi
      const deltaDeg = delta * DEG;
      // The fixed night ring is labeled 1..12 twice, so the same hour sits 180 degrees away.
      // Measure the seasonal shift on the continuation side, beyond Polaris from Ursa Major.
      const thetaFarRaw = thetaRaw + Math.PI;
      const thetaFarTime = thetaTime + Math.PI;

      const lumeCol = mix3([214, 176, 96], [176, 255, 210], lume);
      const glowPx = lume * Math.max(4, R * 0.03);

      // 1. Shaded seasonal-shift wedge between the sightline and the corrected time direction.
      if (Math.abs(delta) > 0.002) {
        const wg = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, rim);
        wg.addColorStop(0, rgba(lumeCol, 0.04 * umaVis));
        wg.addColorStop(1, rgba(lumeCol, 0.20 * umaVis));
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 48)));
        for (let i = 0; i <= steps; i++) {
          const a = thetaFarRaw + delta * (i / steps);
          const p = starPoint(cx, cy, rim, a);
          ctx.lineTo(p.x, p.y);
        }
        ctx.closePath();
        ctx.fill();
      }

      // 2. Pointer arrow: Merak -> Dubhe -> North Star, arrowhead stopping just shy of the centre.
      const hubGap = Math.max(7, R * 0.034);
      const toCx = cx - merak.x, toCy = cy - merak.y;
      const merakToCenter = Math.hypot(toCx, toCy) || 1;
      const tipDist = Math.max(hubGap, merakToCenter - hubGap);
      const tipX = merak.x + vx * tipDist;
      const tipY = merak.y + vy * tipDist;
      const aLen = Math.max(7, R * 0.038);
      const aWid = aLen * 0.48;
      const baseX = tipX - vx * aLen, baseY = tipY - vy * aLen;
      ctx.strokeStyle = rgba(mix3([200, 176, 120], [150, 214, 184], lume * 0.8), 0.72 * umaVis);
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(merak.x, merak.y);
      ctx.lineTo(baseX, baseY);
      ctx.stroke();
      const px = -vy, py = vx;
      ctx.fillStyle = rgba(mix3([220, 196, 130], [186, 255, 216], lume), 0.92 * umaVis);
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX + px * aWid, baseY + py * aWid);
      ctx.lineTo(tipX - vx * aLen * 0.72, tipY - vy * aLen * 0.72);
      ctx.lineTo(baseX - px * aWid, baseY - py * aWid);
      ctx.closePath();
      ctx.fill();

      // 3. Continuation of that sightline straight through Polaris to the far rim.
      ctx.strokeStyle = rgba(mix3([200, 176, 120], [150, 214, 184], lume * 0.8), 0.55 * umaVis);
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx + vx * hubGap, cy + vy * hubGap);
      ctx.lineTo(farX, farY);
      ctx.stroke();

      // 4. Measurement arc between the sightline and the corrected time direction.
      const arcR = R * apertureR * 0.50;
      if (Math.abs(delta) > 0.002) {
        ctx.strokeStyle = rgba(lumeCol, 0.75 * umaVis);
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        const steps = Math.max(2, Math.ceil(Math.abs(delta) / (Math.PI / 48)));
        for (let i = 0; i <= steps; i++) {
          const a = thetaFarRaw + delta * (i / steps);
          const p = starPoint(cx, cy, arcR, a);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        if (Math.abs(deltaDeg) >= 30) {
          const sgn = Math.sign(delta);
          for (let d = 15; d < Math.abs(deltaDeg) - 1; d += 15) {
            const a = thetaFarRaw + sgn * d * RAD;
            const p0 = starPoint(cx, cy, arcR - R * 0.012, a);
            const p1 = starPoint(cx, cy, arcR + R * 0.012, a);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        }
      }
      {
        const shown = Math.abs(deltaDeg) < 0.5 ? 0 : deltaDeg;
        const label = (shown > 0 ? "+" : shown < 0 ? "\u2212" : "") + Math.abs(Math.round(shown)) + "\u00b0";
        const midA = thetaFarRaw + delta / 2;
        const lr = Math.abs(delta) > 0.35 ? arcR + R * 0.045 : arcR + R * 0.05;
        const lp = starPoint(cx, cy, Math.abs(delta) > 2.6 ? arcR * 0.62 : lr, midA);
        const fs = Math.max(9, Math.round(R * 0.040));
        ctx.font = "700 " + fs + "px Inter, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowBlur = glowPx * 0.6;
        ctx.shadowColor = rgba([168, 255, 202], 0.8 * lume);
        ctx.fillStyle = rgba(mix3([236, 214, 160], [206, 255, 228], lume), 0.95 * umaVis);
        ctx.fillText(label, lp.x, lp.y);
        this._degLabel = { x: lp.x, y: lp.y, w: ctx.measureText(label).width + 6, h: fs + 4 };
        ctx.shadowBlur = 0;
      }

      // 5. Corrected time line from the pole to the fixed ring, with glowing arrowhead.
      const tip = starPoint(cx, cy, rim, thetaFarTime);
      if (this._ptrSegs) this._ptrSegs.push([cx, cy, tip.x, tip.y]);
      const dirx = Math.sin(thetaFarTime), diry = Math.cos(thetaFarTime);
      const tLen = Math.max(9, R * 0.055);
      const tWid = tLen * 0.46;
      const tBaseX = tip.x - dirx * tLen, tBaseY = tip.y - diry * tLen;
      ctx.save();
      ctx.shadowBlur = glowPx;
      ctx.shadowColor = rgba([168, 255, 202], 0.9 * lume);
      ctx.strokeStyle = rgba(mix3([232, 198, 112], [176, 255, 210], lume * 0.8), 0.9 * umaVis);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tBaseX, tBaseY);
      ctx.stroke();
      const qx = -diry, qy = dirx;
      ctx.fillStyle = rgba(mix3([242, 204, 112], [200, 255, 224], lume), 0.98 * umaVis);
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tBaseX + qx * tWid, tBaseY + qy * tWid);
      ctx.lineTo(tip.x - dirx * tLen * 0.72, tip.y - diry * tLen * 0.72);
      ctx.lineTo(tBaseX - qx * tWid, tBaseY - qy * tWid);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.restore();
    },

    drawNightMirrorAndIris(ctx, cam, t, astro, fx, currentMonth, sunX, sunY) {
      const { cx, cy, R } = cam;
      const apertureR = 0.77;
      const skyNight = fx.sky;
      const lume = fx.lume;

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R * apertureR, 0, Math.PI * 2);
      ctx.clip();
      // Smooth daylight <-> night crossfade instead of a mechanical shutter.
      ctx.shadowBlur = 0;

      // 1. Plain Flat Deep Dark Background (zero nebula wash, zero glare), washing in over +10° -> -12°
      ctx.globalAlpha = skyNight;
      ctx.fillStyle = "#06070a";
      ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      // Indigo dusk tint around -4° .. -8°, settling back to plain dark by -12°
      const dusk = Math.sin(Math.PI * clamp((skyNight - 0.3) / 0.68, 0, 1));
      if (dusk > 0.01) {
        ctx.fillStyle = "rgba(22, 28, 58, " + (0.5 * dusk) + ")";
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
      // Warm amber sunset / sunrise glow over the dimming plate around +2° .. -3°
      ctx.globalAlpha = 1;
      const amberDusk = fx.golden * Math.sin(Math.PI * skyNight);
      if (amberDusk > 0.01) {
        const ag = ctx.createRadialGradient(cx, cy, R * 0.05, cx, cy, R * apertureR);
        ag.addColorStop(0, "rgba(240, 146, 56, " + (0.62 * amberDusk) + ")");
        ag.addColorStop(1, "rgba(206, 108, 38, " + (0.50 * amberDusk) + ")");
        ctx.fillStyle = ag;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
      }

      // 1b. Shifting horizon twilight wash on the Sun's side of the dark sky rim.
      const apR = R * apertureR;
      const wash = horizonWashModel(astro.altDeg, skyNight);
      if (wash.strength > 0.004) {
        const sa = astro.azDeg * RAD;
        const hx = cx + Math.sin(sa) * apR;
        const hy = cy - Math.cos(sa) * apR;
        const reachPx = apR * wash.reach;
        ctx.save();
        ctx.globalAlpha = 1;
        // Cool twilight / navy body of the wash
        const wg = ctx.createRadialGradient(hx, hy, 0, hx, hy, reachPx);
        const cool = mix3([34, 48, 92], [96, 124, 184], wash.rise);
        const aMax = lerp(0.58, 0.86, wash.rise) * skyNight;
        wg.addColorStop(0, rgba(cool, aMax));
        wg.addColorStop(0.35, rgba(cool, aMax * 0.62));
        wg.addColorStop(0.7, rgba(mix3(cool, [40, 52, 96], 0.5), aMax * 0.24));
        wg.addColorStop(1, rgba(cool, 0));
        ctx.fillStyle = wg;
        ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        // Warm horizon glow right at the rim near sunrise / sunset
        if (wash.warm > 0.01) {
          const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, reachPx * 0.62);
          const wa = 0.62 * wash.warm * skyNight;
          hg.addColorStop(0, "rgba(244, 164, 92, " + wa + ")");
          hg.addColorStop(0.4, "rgba(214, 128, 96, " + (wa * 0.45) + ")");
          hg.addColorStop(1, "rgba(180, 110, 110, 0)");
          ctx.fillStyle = hg;
          ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        }
        // Soft horizon arc: a thin luminous curve hugging the sun-side rim
        ctx.beginPath();
        ctx.arc(cx, cy, apR * 0.985, 0, Math.PI * 2);
        const arcG = ctx.createRadialGradient(hx, hy, 0, hx, hy, apR * lerp(0.9, 1.6, wash.rise));
        const arcC = mix3([70, 88, 140], [250, 196, 130], wash.warm);
        arcG.addColorStop(0, rgba(arcC, lerp(0.30, 0.75, wash.rise) * skyNight));
        arcG.addColorStop(1, rgba(arcC, 0));
        ctx.strokeStyle = arcG;
        ctx.lineWidth = Math.max(1.2, R * 0.006);
        ctx.stroke();
        ctx.restore();
      }
      const washFade = (x, y) => 1 - 0.94 * horizonWashAt(wash, cx, cy, apR, astro.azDeg, x, y);

      // 2. Same 12-Month Concentric Rings in Night Mode (current month highlighted in subtle gold/amber)
      const starVis = fx.stars;          // faint background constellations
      const umaVis = fx.uma;             // Ursa Major, sightline and arrow emerge first
      const ringVis = skyNight;          // night month rings follow the sky crossfade
      const dialVis = Math.max(umaVis, ringVis * 0.8);
      ctx.shadowBlur = 0;
      if (skyNight > 0.01 || starVis > 0.01) {
        // 3. One rigid sidereal sky: all 12 constellations share the same J2000 polar projection.
        const lstDeg = astro.lstDeg;
        const maxStarR = R * apertureR * 0.93;
        const projectStar = (st) => {
          const raDeg = st[1] * 15;
          const decDeg = st[2];
          const rNorm = clamp((90 - decDeg) / 104, 0, 0.98);
          const ang = (raDeg - lstDeg) * RAD;
          return {
            name: st[0],
            x: cx + rNorm * maxStarR * Math.sin(ang),
            y: cy + rNorm * maxStarR * Math.cos(ang),
            mag: st[3],
            rNorm,
          };
        };

        ctx.shadowBlur = 0;
        const uma = CONSTELLATIONS.find((c) => c.name === "Ursa Major");
        const umaRaw = uma.stars.map(projectStar);
      const polarisStar = CONSTELLATIONS.find((c) => c.name === "Ursa Minor").stars[0];
      const polarisPt = projectStar(polarisStar);
      const umaPts = dilateAbout(umaRaw, polarisPt.x, polarisPt.y, UMA_DISPLAY_SCALE);
      // Put the two pointer stars back on the original Merak-Dubhe sightline so
      // enlarging the figure does not change the seasonal angle.
      {
        const m0 = umaRaw[1], d0 = umaRaw[0];
        let lx = d0.x - m0.x, ly = d0.y - m0.y;
        const ll = Math.hypot(lx, ly) || 1;
        lx /= ll; ly /= ll;
        for (const idx of [0, 1]) {
          const q = umaPts[idx];
          const along = (q.x - m0.x) * lx + (q.y - m0.y) * ly;
          umaPts[idx] = { ...q, x: m0.x + lx * along, y: m0.y + ly * along };
        }
      }

        // Brightest sky stars, minus those already drawn in Ursa Major and Orion.
        // Crisp coloured point dots, no glare.
        for (const st of BRIGHT_STARS) {
          if (HERO_STAR_NAMES.has(st[0])) continue;
          const p = projectStar(st);
          const dotR = clamp(2.95 - p.mag * 0.48, 1.35, 3.15);
          const op = Math.max(starVis, umaVis * 0.85) * clamp(0.98 - Math.max(0, p.mag) * 0.06, 0.72, 0.98) * washFade(p.x, p.y);
          if (op < 0.004) continue;
          ctx.fillStyle = rgba(starColor(st[4]), op);
          ctx.beginPath();
          ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Orion stars, enlarged, with exaggerated spectral colour.
        {
          const orion = CONSTELLATIONS.find((c) => c.name === "Orion");
          const oPts = enlargeOrion(orion.stars.map(projectStar), cx, cy, R * apertureR);
          for (const p of oPts) {
            const dotR = clamp(3.35 - p.mag * 0.28, 1.9, 3.35);
            const op = Math.max(starVis, umaVis * 0.9) * clamp(0.96 - p.mag * 0.04, 0.7, 0.96) * washFade(p.x, p.y);
            if (op < 0.004) continue;
            ctx.fillStyle = rgba(starColor(HERO_BV[p.name] ?? 0), op);
            ctx.beginPath();
            ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Orion: thin tracing lines of the classic hourglass, belt and head; slightly clearer than
        // the other background constellations, dimmer than Ursa Major. Crisp, no glare.
        {
          const orion = CONSTELLATIONS.find((c) => c.name === "Orion");
          if (orion) {
            const oPts = enlargeOrion(orion.stars.map(projectStar), cx, cy, R * apertureR);
            ctx.shadowBlur = 0;
            ctx.lineWidth = 0.9;
            ctx.lineCap = "round";
            for (const [i, j] of ORION_LINES) {
              const f = washFade((oPts[i].x + oPts[j].x) / 2, (oPts[i].y + oPts[j].y) / 2);
              const op = 0.52 * starVis * f;
              if (op < 0.004) continue;
              ctx.strokeStyle = "rgba(206, 216, 232, " + op + ")";
              ctx.beginPath();
              ctx.moveTo(oPts[i].x, oPts[i].y);
              ctx.lineTo(oPts[j].x, oPts[j].y);
              ctx.stroke();
            }
          }
        }

        // Hero: Ursa Major at true scale, brighter, with Big Dipper lines (crisp, no glow)
        ctx.shadowBlur = 0;
        ctx.lineWidth = 1.05;
        for (const [i, j] of URSA_MAJOR_LINES) {
          const f = washFade((umaPts[i].x + umaPts[j].x) / 2, (umaPts[i].y + umaPts[j].y) / 2);
          ctx.strokeStyle = "rgba(236, 232, 220, " + (0.72 * umaVis * f) + ")";
          ctx.beginPath();
          ctx.moveTo(umaPts[i].x, umaPts[i].y);
          ctx.lineTo(umaPts[j].x, umaPts[j].y);
          ctx.stroke();
        }

        ctx.shadowBlur = 0;
        for (const p of umaPts) {
          const dotR = clamp(4.15 - p.mag * 0.32, 2.4, 3.9);
          ctx.fillStyle = rgba(starColor(HERO_BV[p.name] ?? 0), umaVis * washFade(p.x, p.y));
          ctx.beginPath();
          ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Detailed miniature planets inside the same polar sky projection.
        {
          const planets = computePlanets(t.date);
          const planetVis = Math.max(starVis, umaVis * 0.9);
          for (const pl of planets) {
            const rNorm = (90 - pl.decDeg) / 104;
            if (rNorm < 0 || rNorm > 0.98) continue;
            const ang = (pl.raDeg - lstDeg) * RAD;
            const px = cx + rNorm * maxStarR * Math.sin(ang);
            const py = cy + rNorm * maxStarR * Math.cos(ang);
            const op = planetVis * 0.98 * washFade(px, py);
            if (op < 0.004) continue;
            drawDetailedPlanet(ctx, pl.name, px, py, R, op);
          }
        }

      }

      ctx.restore(); // end mirror aperture clip

      // Crisp brass bezel lip around mirror aperture
      ctx.beginPath();
      ctx.arc(cx, cy, R * apertureR, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(210, 174, 106, " + (0.76 * skyNight) + ")";
      ctx.lineWidth = 2.0;
      ctx.stroke();
    },
  };

  window.CLOCK_FACES.push(sundial);
  /* ---------------- Offline time-zone resolver for the selected sundial location ---------------- */
  const TZ_ABBR = {
    "Asia/Kolkata": "IST", "Asia/Calcutta": "IST", "Asia/Tokyo": "JST", "Atlantic/Reykjavik": "GMT",
    "Australia/Sydney|660": "AEDT", "Australia/Sydney|600": "AEST", "Africa/Cairo|120": "EET", "Africa/Cairo|180": "EEST",
    "Europe/Paris|60": "CET", "Europe/Paris|120": "CEST",
  };
  // Non-whole-hour zones for arbitrary map / custom coordinates: [name, offsetMin, latMin, latMax, lonMin, lonMax]
  const HALF_HOUR_ZONES = [
    { name: "Nepal", offsetMin: 345, lat: [26.3, 30.5], lon: [80.0, 88.3] },
    { name: "India / Sri Lanka", offsetMin: 330, lat: [5.5, 36.0], lon: [68.0, 97.5] },
    { name: "Iran", offsetMin: 210, lat: [25.0, 40.0], lon: [44.0, 63.4] },
    { name: "Afghanistan", offsetMin: 270, lat: [29.3, 38.6], lon: [60.4, 74.9] },
    { name: "Myanmar", offsetMin: 390, lat: [9.5, 28.6], lon: [92.1, 101.2] },
    { name: "Central Australia", offsetMin: 570, lat: [-38.2, -10.9], lon: [128.9, 141.1] },
    { name: "Newfoundland", offsetMin: -210, lat: [46.5, 60.5], lon: [-67.9, -52.5] },
  ];
  function offsetLabel(min) {
    const sign = min < 0 ? "\u2212" : "+";
    const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    return "UTC" + sign + h + (m ? ":" + String(m).padStart(2, "0") : "");
  }
  function browserTimeZone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; }
  }
  function browserOffsetMin(date) { return -date.getTimezoneOffset(); }
  function validTZ(tz) {
    if (!tz) return false;
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; }
  }
  // Active sundial face instance (for its current location).
  let activeSundialFace = null;
  function activeLocation() {
    if (activeSundialFace && activeSundialFace.loc) return activeSundialFace.loc;
    return defaultLocation();
  }
  function zoneOffsetMin(tz, date) {
    // offset of IANA zone at instant, via formatted parts
    const p = zonedParts(date.getTime(), tz);
    const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.h, p.m, p.s);
    return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  }
  const partsCache = new Map();
  function zonedParts(ms, tz) {
    let fmt = partsCache.get(tz);
    if (!fmt) {
      fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "long", timeZoneName: "short" });
      partsCache.set(tz, fmt);
    }
    const o = {};
    for (const part of fmt.formatToParts(new Date(ms))) o[part.type] = part.value;
    let h = +o.hour; if (h === 24) h = 0;
    return { year: +o.year, month: +o.month, day: +o.day, h, m: +o.minute, s: +o.second, weekday: o.weekday, tzName: o.timeZoneName };
  }
  function getActiveTimeZone() {
    const loc = activeLocation();
    const preset = PRESETS.find((p) => p.id === loc.id);
    if (preset && preset.tz && validTZ(preset.tz[0])) {
      const tz = preset.tz[0];
      return { tz, offsetMin: zoneOffsetMin(tz, new Date()), label: TZ_ABBR[tz] || null, source: "preset", location: loc };
    }
    if (loc.id === "gps") {
      const tz = browserTimeZone();
      if (validTZ(tz)) return { tz, offsetMin: browserOffsetMin(new Date()), label: TZ_ABBR[tz] || null, source: "gps", location: loc };
      return { tz: null, offsetMin: browserOffsetMin(new Date()), label: null, source: "gps", location: loc };
    }
    for (const z of HALF_HOUR_ZONES) {
      if (loc.lat >= z.lat[0] && loc.lat <= z.lat[1] && loc.lon >= z.lon[0] && loc.lon <= z.lon[1]) {
        return { tz: null, offsetMin: z.offsetMin, label: offsetLabel(z.offsetMin), source: "box", location: loc };
      }
    }
    const off = Math.round(loc.lon / 15) * 60;
    return { tz: null, offsetMin: off, label: offsetLabel(off), source: "nautical", location: loc };
  }
  const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function partsForActiveZone(ms) {
    const z = getActiveTimeZone();
    const date = new Date(ms);
    let p;
    if (z.tz) {
      p = zonedParts(ms, z.tz);
      const off = zoneOffsetMin(z.tz, date);
      let label = z.label || TZ_ABBR[z.tz + "|" + zoneOffsetMin(z.tz, date)] || null;
      if (!label) {
        const n = p.tzName || "";
        label = /^[A-Z]{2,5}$/.test(n) ? n : offsetLabel(off);
      }
      p.offsetMin = off;
      p.tzLabel = label;
    } else {
      const d = new Date(ms + z.offsetMin * 60000);
      p = { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), h: d.getUTCHours(), m: d.getUTCMinutes(), s: d.getUTCSeconds(), weekday: WEEKDAYS[d.getUTCDay()], offsetMin: z.offsetMin, tzLabel: z.label || offsetLabel(z.offsetMin) };
    }
    p.ms = date.getMilliseconds();
    p.tz = z.tz;
    return p;
  }
  // Convert a wall-clock time in the active zone to an instant (ms).
  function zonedTimeToMs(year, month, day, h, m, s, msec) {
    const z = getActiveTimeZone();
    const target = Date.UTC(year, month - 1, day, h, m, s || 0, msec || 0);
    if (!z.tz) return target - z.offsetMin * 60000;
    let guess = target;
    for (let i = 0; i < 3; i++) {
      const off = zoneOffsetMin(z.tz, new Date(guess));
      guess = target - off * 60000;
    }
    return guess;
  }

  window.SUNDIAL_ASTRO = {
    computeAstronomy, computePlanets, CONSTELLATIONS, BRIGHT_STARS, PRESETS,
    // Solar altitude (deg) at an instant for the sundial's active location.
    getActiveTimeZone,
    partsForActiveZone,
    zonedTimeToMs,
    solarAltitude(date, face) {
      const loc = (face && face.loc) ? face.loc : defaultLocation();
      return computeAstronomy(date, loc.lat, loc.lon).altDeg;
    },
  };
})();
