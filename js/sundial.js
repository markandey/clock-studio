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
      sky: smootherstep(10, -12, altDeg),      // plate / sky crossfade, golden hour -> indigo -> dark
      dayDark: smootherstep(6, -10, altDeg),   // outer solar day dial darkening
      lume: smootherstep(2, -10, altDeg),      // night sidereal dial lume charge-up
      stars: smootherstep(1, -11, altDeg),     // stars emerging / washed away
      uma: smootherstep(1, -8, altDeg),        // brightest stars (Ursa Major) emerge first
      shadow: smootherstep(-1, 8, altDeg),     // pole shadow softens and fades
      sun: smootherstep(-1.5, 4, altDeg),      // sun marker warms and fades out
      golden: smootherstep(-7, -1.5, altDeg) * (1 - smootherstep(3, 11, altDeg)), // warm amber bump around sunset/sunrise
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
      sunriseSolar, sunsetSolar, polar,
      lstDeg, lstHours, subSolarLon,
    };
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

  const URSA_MAJOR_LINES = [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]];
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
      this.loc = defaultLocation();
      this.stoneCanvas = createStonePattern();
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
      this.drawPoleAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, 1);

      // Small sun disc opposite the pole's shadow, on the outer rim track.
      this.drawSunMarker(ctx, cam, astro, goldenFactor);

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

      // 12-Month Concentric Rings (Daytime: r from 0.19 to 0.74, Ring 1 = Jan .. Ring 12 = Dec, current month highlighted!)
      if (skyNight < 0.985) {
        const ringAlpha = 1 - skyNight;
        const rInner = 0.19, rOuter = 0.73;
        const stepR = (rOuter - rInner) / 12;
        for (let m = 1; m <= 12; m++) {
          const rm0 = rInner + (m - 1) * stepR;
          const rm1 = rInner + m * stepR;
          const rMid = (rm0 + rm1) * 0.5;
          const isCur = m === currentMonth;

          if (isCur) {
            // Highlight current month's concentric band in warm inlaid gold/amber
            ctx.beginPath();
            ctx.arc(cx, cy, R * rMid, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(218, 158, 42, " + (0.34 * ringAlpha) + ")";
            ctx.lineWidth = R * stepR * 0.92;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, R * rm0, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(182, 118, 22, " + (0.85 * ringAlpha) + ")";
            ctx.lineWidth = 1.4;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, R * rm1, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(182, 118, 22, " + (0.85 * ringAlpha) + ")";
            ctx.lineWidth = 1.4;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(cx, cy, R * rm1, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(116, 94, 58, " + (0.28 * ringAlpha) + ")";
            ctx.lineWidth = 0.75;
            ctx.stroke();
          }

          // Decimal month number (1..12) along South meridian (fades out completely at night)
          if (numFade > 0.02) {
            const fs = Math.max(7, Math.round(R * 0.036));
            ctx.font = (isCur ? "800 " : "600 ") + fs + "px Inter, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            const ly = cy + R * rMid;
            if (isCur) {
              // Crisp gold badge behind current month numeral
              ctx.fillStyle = "rgba(186, 122, 18, " + (0.95 * numFade) + ")";
              ctx.beginPath();
              ctx.arc(cx, ly, fs * 0.78, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "rgba(255, 250, 236, " + numFade + ")";
            } else {
              ctx.fillStyle = "rgba(86, 68, 40, " + (0.72 * numFade) + ")";
            }
            ctx.fillText(String(m), cx, ly + 0.4);
          }
        }
      }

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

        // Daytime radial hour line across the dial
        if (skyNight < 0.985) {
          const lineA = (1 - skyNight) * 0.48;
          ctx.strokeStyle = "rgba(82, 64, 38, " + lineA + ")";
          ctx.lineWidth = hr === 12 ? 1.4 : 0.9;
          ctx.beginPath();
          ctx.moveTo(cx + dx * R * 0.19, cy - dy * R * 0.19);
          ctx.lineTo(cx + dx * R * 0.77, cy - dy * R * 0.77);
          ctx.stroke();
        }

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

      // Night sidereal hour dial — always visible on its own dark concentric ring,
      // inside the fixed daytime solar hour ring, rotating with the date's sidereal offset.
      {
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.862, 0, Math.PI * 2);
        ctx.arc(cx, cy, R * 0.776, 0, Math.PI * 2, true);
        ctx.fillStyle = "rgba(" + Math.round(lerp(30, 12, lume)) + ", " + Math.round(lerp(28, 15, lume)) + ", " + Math.round(lerp(34, 20, lume)) + ", 0.92)";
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

        const mid = localClockMidnight(t.date);
        const angMid = pointerAng(computeAstronomy(mid, this.loc.lat, this.loc.lon).lstDeg);
        // Day: dimmed matte muted ink (~38% contrast, zero glow). Night: Super-LumiNova phosphor glow.
        const tickMajor = mix3([112, 106, 92], [200, 255, 224], lume);
        const tickMinor = mix3([92, 88, 80], [168, 255, 202], lume);
        const numC = mix3([124, 118, 102], [206, 255, 228], lume);
        const glowPx = lume * Math.max(5, R * 0.034);
        ctx.save();
        for (let h = 0; h < 24; h++) {
          const angH = angMid - h * SIDEREAL_DEG_PER_HOUR * RAD;
          const pTick0 = starPoint(cx, cy, R * 0.842, angH);
          const pTick1 = starPoint(cx, cy, R * 0.858, angH);
          const major = h % 3 === 0;
          ctx.shadowBlur = glowPx * 0.8;
          ctx.shadowColor = rgba([168, 255, 202], 1.0 * lume);
          ctx.strokeStyle = major ? rgba(tickMajor, lerp(0.62, 0.98, lume)) : rgba(tickMinor, lerp(0.5, 0.85, lume));
          ctx.lineWidth = major ? 1.5 : 0.9;
          ctx.beginPath();
          ctx.moveTo(pTick0.x, pTick0.y);
          ctx.lineTo(pTick1.x, pTick1.y);
          ctx.stroke();

          const pNum = starPoint(cx, cy, R * 0.812, angH);
          const fs = Math.max(8, Math.round(R * 0.048));
          ctx.font = (lume > 0.5 ? "700 " : "600 ") + fs + "px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowBlur = glowPx;
          ctx.fillStyle = rgba(numC, lerp(0.7, 1, lume));
          const label = h % 12 === 0 ? 12 : h % 12;
          ctx.fillText(String(label), pNum.x, pNum.y);
          if (lume > 0.35) ctx.fillText(String(label), pNum.x, pNum.y); // second pass deepens the lume core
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

    drawPoleAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, poleLift) {
      const { cx, cy, R } = cam;
      const hemi = this.loc.lat >= 0 ? 1 : -1;
      const styleAngle = clamp(Math.abs(this.loc.lat), 15, 70) * RAD;
      const poleLen = 0.62 * poleLift;
      const tipX = 0;
      const tipY = hemi * poleLen * Math.cos(styleAngle);
      const tipZ = poleLen * Math.sin(styleAngle);

      // 1. Real 3D Cylindrical Pole Shadow (Umbra + Soft Penumbra) projected onto flat dial plate
      const shadowStrength = smootherstep(-1, 8, astro.altDeg) * poleLift;
      if (shadowStrength > 0.003 && sunZ > 0.0005) {
        const sTip = projectShadowPt([tipX, tipY, tipZ], sunX, sunY, sunZ);
        const p0 = cam.project(0, 0, 0);
        const p1 = cam.project(sTip[0], sTip[1], 0);

        const sdx = p1.x - p0.x, sdy = p1.y - p0.y;
        const slen = Math.max(1, Math.hypot(sdx, sdy));
        const px = -sdy / slen, py = sdx / slen;

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.95, 0, Math.PI * 2);
        ctx.clip();

        const lowSunSoft = clamp(1 - astro.altDeg / 40, 0.3, 1.0) + (1 - shadowStrength) * 0.9;
        const baseW = R * 0.022;
        const passes = [
          { tipW: baseW + R * 0.036 * lowSunSoft, alpha: 0.11 * shadowStrength },
          { tipW: baseW + R * 0.020 * lowSunSoft, alpha: 0.17 * shadowStrength },
          { tipW: baseW + R * 0.008 * lowSunSoft, alpha: 0.24 * shadowStrength },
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

      // 2. Turned Circular Antique Brass Base Collar at center
      const pBase = cam.project(0, 0, 0);
      const collarR = R * 0.068;
      // Subtle ambient occlusion under base collar
      ctx.fillStyle = "rgba(18, 14, 10, 0.36)";
      ctx.beginPath();
      ctx.arc(pBase.x - sunX * 2.5, pBase.y + sunY * 2.5, collarR * 1.14, 0, Math.PI * 2);
      ctx.fill();

      const cGrad = ctx.createRadialGradient(
        pBase.x + sunX * collarR * 0.4, pBase.y - sunY * collarR * 0.4, collarR * 0.1,
        pBase.x, pBase.y, collarR
      );
      cGrad.addColorStop(0, "#f0d38c");
      cGrad.addColorStop(0.55, "#a98240");
      cGrad.addColorStop(1, "#553e1b");
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.arc(pBase.x, pBase.y, collarR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(38, 26, 12, 0.7)";
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // 3. Sleek 3D Cylindrical Brushed-Brass Pole rising out of the center along the polar axis
      const pTip = cam.project(tipX, tipY, tipZ);
      const dx = pTip.x - pBase.x, dy = pTip.y - pBase.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len, ny = dx / len; // perpendicular to pole shaft on screen
      const rBase = R * 0.024;
      const rTip = R * 0.019 * pTip.k;

      // Cross-sectional metallic cylinder gradient shifted by sun direction
      const sunSide = clamp(nx * sunX - ny * sunY, -0.7, 0.7);
      const g0x = pBase.x - nx * rBase, g0y = pBase.y - ny * rBase;
      const g1x = pBase.x + nx * rBase, g1y = pBase.y + ny * rBase;
      const poleGrad = ctx.createLinearGradient(g0x, g0y, g1x, g1y);
      const hiStop = clamp(0.5 + sunSide * 0.38, 0.18, 0.82);
      const dLit = lerp(0.52, 1.0, dayFactor);
      poleGrad.addColorStop(0, "rgb(" + Math.round(78 * dLit) + "," + Math.round(58 * dLit) + "," + Math.round(28 * dLit) + ")");
      poleGrad.addColorStop(hiStop, "rgb(" + Math.min(255, Math.round((248 + goldenFactor * 10) * dLit)) + "," + Math.round(220 * dLit) + "," + Math.round(146 * dLit) + ")");
      poleGrad.addColorStop(1, "rgb(" + Math.round(92 * dLit) + "," + Math.round(68 * dLit) + "," + Math.round(34 * dLit) + ")");

      ctx.fillStyle = poleGrad;
      ctx.beginPath();
      ctx.moveTo(pBase.x - nx * rBase, pBase.y - ny * rBase);
      ctx.lineTo(pBase.x + nx * rBase, pBase.y + ny * rBase);
      ctx.lineTo(pTip.x + nx * rTip, pTip.y + ny * rTip);
      ctx.lineTo(pTip.x - nx * rTip, pTip.y - ny * rTip);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(36, 24, 10, 0.55)";
      ctx.lineWidth = 0.85;
      ctx.stroke();

      // Hemispherical Brass Finial Cap at the tip of the pole
      const finR = rTip * 1.15;
      const fGrad = ctx.createRadialGradient(
        pTip.x + sunX * finR * 0.4, pTip.y - sunY * finR * 0.4, finR * 0.1,
        pTip.x, pTip.y, finR
      );
      fGrad.addColorStop(0, "#fff5d2");
      fGrad.addColorStop(0.5, "#d8ac5c");
      fGrad.addColorStop(1, "#6b4f22");
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.arc(pTip.x, pTip.y, finR, 0, Math.PI * 2);
      ctx.fill();
    },


    drawSunMarker(ctx, cam, astro, goldenFactor) {
      const { cx, cy, R } = cam;
      const vis = smootherstep(-1.5, 4, astro.altDeg);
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

      // 2. Same 12-Month Concentric Rings in Night Mode (current month highlighted in subtle gold/amber)
      const starVis = fx.stars;          // faint background constellations
      const umaVis = fx.uma;             // Ursa Major, sightline and arrow emerge first
      const ringVis = skyNight;          // night month rings follow the sky crossfade
      const dialVis = Math.max(umaVis, ringVis * 0.8);
      ctx.shadowBlur = 0;
      if (skyNight > 0.01 || starVis > 0.01) {
        const rInner = 0.15, rOuter = apertureR * 0.95;
        const stepR = (rOuter - rInner) / 12;
        for (let m = 1; m <= 12; m++) {
          const rm0 = rInner + (m - 1) * stepR;
          const rm1 = rInner + m * stepR;
          const rMid = (rm0 + rm1) * 0.5;
          const isCur = m === currentMonth;

          if (isCur) {
            ctx.beginPath();
            ctx.arc(cx, cy, R * rMid, 0, Math.PI * 2);
            ctx.strokeStyle = rgba(mix3([214, 168, 72], [150, 240, 190], lume * 0.7), 0.16 * ringVis);
            ctx.lineWidth = R * stepR * 0.92;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, R * rm0, 0, Math.PI * 2);
            ctx.shadowBlur = lume * Math.max(2, R * 0.012);
            ctx.shadowColor = rgba([168, 255, 202], 0.8 * lume);
            ctx.strokeStyle = rgba(mix3([222, 178, 86], [176, 255, 210], lume), lerp(0.58, 0.85, lume) * ringVis);
            ctx.lineWidth = 1.1;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(cx, cy, R * rm1, 0, Math.PI * 2);
            ctx.shadowBlur = lume * Math.max(2, R * 0.012);
            ctx.shadowColor = rgba([168, 255, 202], 0.8 * lume);
            ctx.strokeStyle = rgba(mix3([222, 178, 86], [176, 255, 210], lume), lerp(0.58, 0.85, lume) * ringVis);
            ctx.lineWidth = 1.1;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(cx, cy, R * rm1, 0, Math.PI * 2);
            ctx.shadowBlur = 0;
            ctx.strokeStyle = "rgba(180, 188, 204, " + (0.11 * ringVis) + ")";
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }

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
        const umaPts = uma.stars.map(projectStar);

        // Faded crisp point dots for the other 11 constellations (no lines, no labels, no glare)
        for (const c of CONSTELLATIONS) {
          if (c.name === "Ursa Major") continue;
          for (const st of c.stars) {
            const p = projectStar(st);
            const dotR = clamp(1.65 - p.mag * 0.16, 0.85, 1.75);
            const op = starVis * clamp(0.36 - p.mag * 0.035, 0.18, 0.36);
            ctx.fillStyle = "rgba(195, 204, 218, " + op + ")";
            ctx.beginPath();
            ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Seasonal midnight markers on each month ring, shifted by the true sidereal position
        // of Dubhe at local midnight for that month.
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
          ctx.strokeStyle = isCur
            ? rgba(mix3([236, 196, 96], [190, 255, 216], lume), lerp(0.95, 1, lume) * ringVis)
            : ("rgba(206, 176, 112, " + (0.55 * ringVis) + ")");
          ctx.lineWidth = isCur ? 2.0 : 1.2;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }

        // Hour ticks on the highlighted current-month ring, aligned with the outer nocturnal numerals
        const angMid = pointerAng(computeAstronomy(localClockMidnight(t.date), this.loc.lat, this.loc.lon).lstDeg);
        const cur0 = rInner + (currentMonth - 1) * stepR;
        const cur1 = rInner + currentMonth * stepR;
        for (let h = 0; h < 24; h++) {
          const angH = angMid - h * SIDEREAL_DEG_PER_HOUR * RAD;
          const p0 = starPoint(cx, cy, R * (cur0 + stepR * 0.12), angH);
          const p1 = starPoint(cx, cy, R * (cur1 - stepR * 0.12), angH);
          ctx.strokeStyle = rgba(mix3([232, 190, 92], [184, 255, 214], lume), (h % 3 === 0 ? lerp(0.9, 1, lume) : 0.55) * ringVis);
          ctx.lineWidth = h % 3 === 0 ? 1.6 : 1.0;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }

        // Hero: Ursa Major at true scale, brighter, with Big Dipper lines (crisp, no glow)
        ctx.shadowBlur = 0;
        ctx.strokeStyle = "rgba(236, 232, 220, " + (0.72 * umaVis) + ")";
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        for (const [i, j] of URSA_MAJOR_LINES) {
          ctx.moveTo(umaPts[i].x, umaPts[i].y);
          ctx.lineTo(umaPts[j].x, umaPts[j].y);
        }
        ctx.stroke();

        // Subtle sightline from Merak through Dubhe toward the pole and onward to the opposite rim
        const merak = umaPts[1], dubhe = umaPts[0];
        let vx = dubhe.x - merak.x, vy = dubhe.y - merak.y;
        const vlen = Math.hypot(vx, vy) || 1;
        vx /= vlen; vy /= vlen;
        // Extend forward from Dubhe through the pole to the rim, and a short tail behind Merak
        const rim = R * apertureR * 0.96;
        const hitRim = (ox, oy, dx, dy) => {
          const fx = ox - cx, fy = oy - cy;
          const bq = fx * dx + fy * dy;
          const cq = fx * fx + fy * fy - rim * rim;
          const disc = Math.max(0, bq * bq - cq);
          return -bq + Math.sqrt(disc);
        };
        const fwd = hitRim(dubhe.x, dubhe.y, vx, vy);
        const back = hitRim(merak.x, merak.y, -vx, -vy);
        ctx.strokeStyle = rgba(mix3([232, 198, 112], [176, 255, 210], lume * 0.8), 0.78 * umaVis);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(merak.x - vx * back, merak.y - vy * back);
        ctx.lineTo(dubhe.x + vx * fwd, dubhe.y + vy * fwd);
        ctx.stroke();

        // Sharp antique-gold arrowhead on the Ursa Major side, pointing outward at the night hour
        const tipX = merak.x - vx * back;
        const tipY = merak.y - vy * back;
        const ax = -vx, ay = -vy;
        const px = -ay, py = ax;
        const aLen = Math.max(9, R * 0.055);
        const aWid = aLen * 0.46;
        // Arrowhead shares the night dial's watch lume: gold by day/dusk, glowing mint at night.
        ctx.save();
        ctx.shadowBlur = lume * Math.max(5, R * 0.036);
        ctx.shadowColor = rgba([168, 255, 202], 0.9 * lume);
        ctx.fillStyle = rgba(mix3([242, 204, 112], [200, 255, 224], lume), 0.98 * umaVis);
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - ax * aLen + px * aWid, tipY - ay * aLen + py * aWid);
        ctx.lineTo(tipX - ax * aLen * 0.72, tipY - ay * aLen * 0.72);
        ctx.lineTo(tipX - ax * aLen - px * aWid, tipY - ay * aLen - py * aWid);
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = rgba(mix3([90, 62, 18], [120, 220, 160], lume), 0.7 * umaVis * (1 - 0.6 * lume));
        ctx.lineWidth = 0.7;
        ctx.stroke();
        ctx.restore();

        ctx.shadowBlur = 0;
        for (const p of umaPts) {
          const dotR = clamp(3.15 - p.mag * 0.28, 1.8, 3.0);
          ctx.fillStyle = "rgba(255, 250, 238, " + umaVis + ")";
          ctx.beginPath();
          ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Night 12-month ring numbers (1–12) along the bottom meridian; current month highlighted
        const monthNumA = ringVis;
        if (monthNumA > 0.02) {
          for (let m = 1; m <= 12; m++) {
            const rm0 = rInner + (m - 1) * stepR;
            const rm1 = rInner + m * stepR;
            const rMid = (rm0 + rm1) * 0.5;
            const isCur = m === currentMonth;
            const fs = Math.max(7, Math.round(R * stepR * 0.78));
            const ly = cy + R * rMid;
            ctx.font = (isCur ? "800 " : "600 ") + fs + "px Inter, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            if (isCur) {
              const tw = Math.max(fs * 1.15, ctx.measureText(String(m)).width + fs * 0.7);
              const th = fs * 1.15;
              ctx.fillStyle = "rgba(214, 164, 58, " + (0.95 * monthNumA) + ")";
              ctx.beginPath();
              ctx.roundRect(cx - tw / 2, ly - th / 2, tw, th, th / 2);
              ctx.fill();
              ctx.fillStyle = "rgba(22, 16, 8, " + monthNumA + ")";
            } else {
              ctx.fillStyle = "rgba(6, 7, 10, " + (0.72 * monthNumA) + ")";
              ctx.fillRect(cx - fs * 0.7, ly - fs * 0.55, fs * 1.4, fs * 1.1);
              ctx.fillStyle = "rgba(196, 168, 112, " + (0.78 * monthNumA) + ")";
            }
            ctx.fillText(String(m), cx, ly + 0.3);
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
  window.SUNDIAL_ASTRO = { computeAstronomy, CONSTELLATIONS, PRESETS };
})();
