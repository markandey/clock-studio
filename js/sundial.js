/* Clock Studio — 3D Astronomical Sundial & Night Star Mirror watch face (100% offline). */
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
    // fallback by timezone offset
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

    // Mean longitude & anomaly (deg)
    const L0 = mod(280.46646 + 36000.76983 * T + 0.0003032 * T * T, 360);
    const M = mod(357.52911 + 35999.05029 * T - 0.0001537 * T * T, 360);
    const Mr = M * RAD;
    const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;

    // Equation of center
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
            + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
            + 0.000289 * Math.sin(3 * Mr);
    const sunTrueLon = L0 + C;
    const omega = 125.04 - 1934.136 * T;
    const lambda = (sunTrueLon - 0.00569 - 0.00478 * Math.sin(omega * RAD)) * RAD;

    // Obliquity of ecliptic
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = (eps0 + 0.00256 * Math.cos(omega * RAD)) * RAD;

    // Declination
    const sinDec = Math.sin(eps) * Math.sin(lambda);
    const dec = Math.asin(clamp(sinDec, -1, 1));

    // Equation of time (minutes)
    const y = Math.tan(eps / 2) * Math.tan(eps / 2);
    const L0r = L0 * RAD;
    const EoT = 4 * DEG * (
      y * Math.sin(2 * L0r)
      - 2 * e * Math.sin(Mr)
      + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r)
      - 0.5 * y * y * Math.sin(4 * L0r)
      - 1.25 * e * e * Math.sin(2 * Mr)
    );

    // Local Solar Time (hours)
    const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 + date.getUTCMilliseconds() / 3600000;
    const solarHours = mod(utcHours + lonDeg / 15 + EoT / 60, 24);
    let Hdeg = (solarHours - 12) * 15;
    if (Hdeg > 180) Hdeg -= 360;
    if (Hdeg < -180) Hdeg += 360;
    const H = Hdeg * RAD;

    // Solar altitude & azimuth (clockwise from True North: 0=N, 90=E, 180=S, 270=W)
    const phi = latDeg * RAD;
    const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
    const alt = Math.asin(clamp(sinAlt, -1, 1));
    const cosAlt = Math.max(1e-6, Math.cos(alt));

    const sinAz = -Math.cos(dec) * Math.sin(H) / cosAlt;
    const cosAz = (Math.sin(dec) - Math.sin(phi) * sinAlt) / (Math.max(1e-6, Math.cos(phi)) * cosAlt);
    const azDeg = mod(Math.atan2(sinAz, cosAz) * DEG, 360);
    const altDeg = alt * DEG;

    // Sunrise / sunset in local solar hours (and approximate civil clock offset)
    const cosH0 = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.max(1e-6, Math.cos(phi) * Math.cos(dec)));
    let sunriseSolar = null, sunsetSolar = null, polar = null;
    if (cosH0 < -1) polar = "day";
    else if (cosH0 > 1) polar = "night";
    else {
      const H0h = (Math.acos(cosH0) * DEG) / 15;
      sunriseSolar = 12 - H0h;
      sunsetSolar = 12 + H0h;
    }

    // Local Sidereal Time (deg & hours)
    const GMST = mod(280.46061837 + 360.98564736629 * n + 0.000387933 * T * T - (T * T * T) / 38710000, 360);
    const lstDeg = mod(GMST + lonDeg, 360);
    const lstHours = lstDeg / 15;

    return {
      JD, decDeg: dec * DEG, EoT, solarHours, Hdeg,
      altDeg, azDeg, alt, az: azDeg * RAD,
      sunriseSolar, sunsetSolar, polar,
      lstDeg, lstHours,
    };
  }

  /* ---------------- 12 Known Northern Hemisphere Constellations (J2000) ----------------
     Strictly ONLY the stars of these 12 constellations — zero random background star clutter.
     Each star: [name, RA_hours, Dec_deg, Vmag, spectralColor]
  */
  const CONSTELLATIONS = [
    {
      name: "Ursa Major",
      stars: [
        ["Dubhe",  11.062, 61.751, 1.79, "#ffd9a8"],
        ["Merak",  11.031, 56.382, 2.37, "#dce8ff"],
        ["Phecda", 11.897, 53.695, 2.44, "#dce8ff"],
        ["Megrez", 12.257, 57.033, 3.31, "#e2ecff"],
        ["Alioth", 12.900, 55.960, 1.77, "#dce8ff"],
        ["Mizar",  13.399, 54.925, 2.23, "#e0ebff"],
        ["Alkaid", 13.792, 49.313, 1.86, "#bfd8ff"],
      ],
      lines: [[0,1],[1,2],[2,3],[3,0],[3,4],[4,5],[5,6]],
    },
    {
      name: "Ursa Minor",
      stars: [
        ["Polaris",  2.530, 89.264, 1.98, "#fff2d6"],
        ["Yildun",  17.537, 86.586, 4.35, "#dce8ff"],
        ["Eps UMi", 16.766, 82.037, 4.21, "#ffe5b8"],
        ["Zeta UMi",15.734, 77.795, 4.29, "#e4eeff"],
        ["Kochab",  14.845, 74.156, 2.08, "#ffc78a"],
        ["Pherkad", 15.345, 71.834, 3.05, "#dce8ff"],
        ["Eta UMi", 16.292, 75.755, 4.95, "#fff4dd"],
      ],
      lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,3]],
    },
    {
      name: "Cassiopeia",
      stars: [
        ["Caph",      0.153, 59.150, 2.27, "#fff4df"],
        ["Schedar",   0.675, 56.537, 2.24, "#ffd199"],
        ["Gamma Cas", 0.945, 60.717, 2.47, "#b8d4ff"],
        ["Ruchbah",   1.430, 60.235, 2.68, "#dfeaff"],
        ["Segin",     1.907, 63.670, 3.38, "#c2dcff"],
      ],
      lines: [[0,1],[1,2],[2,3],[3,4]],
    },
    {
      name: "Orion",
      stars: [
        ["Betelgeuse", 5.919,  7.407, 0.50, "#ff9d66"],
        ["Bellatrix",  5.419,  6.350, 1.64, "#bcd7ff"],
        ["Meissa",     5.586,  9.934, 3.39, "#b8d4ff"],
        ["Mintaka",    5.533, -0.299, 2.23, "#b9d5ff"],
        ["Alnilam",    5.604, -1.202, 1.69, "#b8d4ff"],
        ["Alnitak",    5.679, -1.943, 1.77, "#b9d5ff"],
        ["Saiph",      5.796, -9.670, 2.09, "#bdd8ff"],
        ["Rigel",      5.242, -8.202, 0.13, "#b8d6ff"],
      ],
      lines: [[0,2],[2,1],[0,1],[1,3],[0,5],[3,4],[4,5],[3,7],[5,6],[7,6]],
    },
    {
      name: "Cygnus",
      stars: [
        ["Deneb",   20.691, 45.280, 1.25, "#dceaff"],
        ["Sadr",    20.370, 40.257, 2.23, "#fff1d4"],
        ["Gienah",  20.770, 33.970, 2.48, "#ffdba8"],
        ["Fawaris", 19.750, 45.131, 2.87, "#d6e5ff"],
        ["Albireo", 19.512, 27.960, 3.05, "#ffd596"],
      ],
      lines: [[0,1],[1,4],[2,1],[1,3]],
    },
    {
      name: "Lyra",
      stars: [
        ["Vega",    18.616, 38.784, 0.03, "#cde2ff"],
        ["Eps Lyr", 18.739, 39.670, 4.67, "#e2ecff"],
        ["Zeta Lyr",18.746, 37.605, 4.36, "#e4eeff"],
        ["Sheliak", 18.835, 33.363, 3.52, "#c8dfff"],
        ["Sulafat", 18.982, 32.690, 3.25, "#cfe3ff"],
      ],
      lines: [[0,1],[0,2],[1,2],[2,3],[3,4],[4,2]],
    },
    {
      name: "Aquila",
      stars: [
        ["Altair",    19.846,  8.868, 0.77, "#e4efff"],
        ["Tarazed",   19.771, 10.613, 2.72, "#ffc98c"],
        ["Alshain",   19.922,  6.407, 3.71, "#ffe8bf"],
        ["Delta Aql", 19.425,  3.115, 3.36, "#f5f6ff"],
        ["Theta Aql", 20.188, -0.821, 3.24, "#cfe3ff"],
        ["Lambda Aql",19.104, -4.883, 3.43, "#c9dfff"],
        ["Zeta Aql",  19.090, 13.863, 2.99, "#d8e7ff"],
      ],
      lines: [[1,0],[0,2],[0,3],[3,6],[3,5],[2,4]],
    },
    {
      name: "Perseus",
      stars: [
        ["Mirfak",   3.405, 49.861, 1.79, "#fff0cf"],
        ["Algol",    3.136, 40.956, 2.12, "#cce1ff"],
        ["Gamma Per",3.080, 53.506, 2.93, "#ffe8be"],
        ["Eta Per",  2.845, 55.896, 3.76, "#ffc485"],
        ["Delta Per",3.715, 47.788, 3.01, "#c4dcff"],
        ["Eps Per",  3.964, 40.010, 2.89, "#bcd7ff"],
        ["Zeta Per", 3.902, 31.884, 2.85, "#c1daff"],
      ],
      lines: [[3,2],[2,0],[0,4],[4,5],[5,6],[0,1]],
    },
    {
      name: "Auriga",
      stars: [
        ["Capella",    5.278, 45.998, 0.08, "#ffe7b0"],
        ["Menkalinan", 5.992, 44.947, 1.90, "#dfeaff"],
        ["Theta Aur",  5.995, 37.213, 2.65, "#d8e7ff"],
        ["Elnath",     5.438, 28.608, 1.65, "#c8e0ff"],
        ["Hassaleh",   4.950, 33.166, 2.69, "#ffc688"],
      ],
      lines: [[0,1],[1,2],[2,3],[3,4],[4,0]],
    },
    {
      name: "Gemini",
      stars: [
        ["Castor",  7.577, 31.888, 1.58, "#dceaff"],
        ["Pollux",  7.755, 28.026, 1.14, "#ffd49c"],
        ["Wasat",   7.335, 21.982, 3.53, "#f7f3e8"],
        ["Alhena",  6.629, 16.399, 1.93, "#dfeaff"],
        ["Mebsuta", 6.732, 25.131, 3.06, "#ffd89e"],
        ["Tejat",   6.383, 22.514, 2.87, "#ffb47d"],
        ["Kappa",   7.741, 24.398, 3.57, "#ffe4b5"],
      ],
      lines: [[0,1],[0,4],[4,5],[1,6],[6,2],[2,3]],
    },
    {
      name: "Taurus",
      stars: [
        ["Aldebaran",  4.599, 16.509, 0.86, "#ffad70"],
        ["Ain",        4.477, 19.180, 3.53, "#ffd79c"],
        ["Gamma Tau",  4.330, 15.628, 3.65, "#ffdaa0"],
        ["Zeta Tau",   5.627, 21.143, 3.00, "#c0d9ff"],
        ["Elnath",     5.438, 28.608, 1.65, "#c8e0ff"],
        ["Alcyone",    3.791, 24.105, 2.87, "#c6deff"],
        ["Lambda Tau", 4.011, 12.490, 3.47, "#c3dbff"],
      ],
      lines: [[4,1],[1,2],[2,0],[0,3],[1,5],[2,6]],
    },
    {
      name: "Leo",
      stars: [
        ["Regulus",  10.140, 11.967, 1.36, "#c7dfff"],
        ["Eta Leo",  10.122, 16.763, 3.52, "#e0ebff"],
        ["Algieba",  10.333, 19.842, 2.08, "#ffd498"],
        ["Adhafera", 10.278, 23.417, 3.44, "#fff2d6"],
        ["Rasalas",   9.879, 26.007, 3.88, "#ffd196"],
        ["Zosma",    11.235, 20.524, 2.56, "#e3edff"],
        ["Chertan",  11.237, 15.430, 3.33, "#e4eeff"],
        ["Denebola", 11.818, 14.572, 2.14, "#dfeaff"],
      ],
      lines: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,7],[7,6],[6,0],[5,6]],
    },
  ];

  const ROMANS = {
    4: "IV", 5: "V", 6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X", 11: "XI",
    12: "XII", 13: "I", 14: "II", 15: "III", 16: "IV", 17: "V", 18: "VI", 19: "VII", 20: "VIII",
  };

  /* ---------------- Procedural Material Textures (100% Offline) ---------------- */
  function createStonePattern() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    // Warm carved travertine base
    g.fillStyle = "#dfd4be";
    g.fillRect(0, 0, 256, 256);
    // Subtle mineral strata & veins
    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 42; i++) {
      const y = rand() * 256;
      const h = 1 + rand() * 5;
      g.fillStyle = rand() > 0.5 ? "rgba(165, 146, 114, 0.08)" : "rgba(255, 250, 238, 0.11)";
      g.fillRect(0, y, 256, h);
    }
    // Fine travertine pores & mineral speckles
    for (let i = 0; i < 1600; i++) {
      const x = rand() * 256, y = rand() * 256;
      const w = 0.8 + rand() * 2.4, h = 0.6 + rand() * 1.1;
      const dark = rand() > 0.45;
      g.fillStyle = dark ? ("rgba(96, 82, 60, " + (0.04 + rand() * 0.07) + ")") : ("rgba(255, 252, 244, " + (0.05 + rand() * 0.08) + ")");
      g.fillRect(x, y, w, h);
    }
    return c;
  }

  /* ---------------- 3D Perspective Camera ---------------- */
  function makeCamera(cx, cy, scale, elevDeg, dist, yawDeg) {
    const el = elevDeg * RAD;
    const sinE = Math.sin(el), cosE = Math.cos(el);
    const yw = (yawDeg || 0) * RAD;
    const sinY = Math.sin(yw), cosY = Math.cos(yw);
    const fov = dist;
    return {
      elevDeg,
      yawDeg: yawDeg || 0,
      project(x, y, z) {
        // Rotate world around Z by yawDeg so daytime shows 3/4 sculptural profile of 3D gnomon
        const xr = x * cosY - y * sinY;
        const yr = x * sinY + y * cosY;
        const ry = yr + dist * cosE;
        const rz = z - dist * sinE;
        const depth = ry * cosE - rz * sinE;
        const up = ry * sinE + rz * cosE;
        const k = fov / Math.max(0.4, depth);
        return {
          x: cx + xr * scale * k,
          y: cy - up * scale * k,
          k,
          depth,
        };
      },
    };
  }

  /* ---------------- Shadow Projection onto Z=0 ---------------- */
  function projectShadowPt(p, sunX, sunY, sunZ) {
    const effZ = Math.max(0.068, sunZ); // graceful low-sun length clamp near horizon
    const t = p[2] / effZ;
    return [p[0] - sunX * t, p[1] - sunY * t];
  }

  /* ---------------- Sundial Watch Face ---------------- */
  const sundial = {
    id: "sundial",
    name: "3D Sundial",
    kind: "analog",
    bg: "#101218",
    readout: true,

    mount(host) {
      this.loc = defaultLocation();
      this.stoneCanvas = createStonePattern();
      this.stonePat = null;
      this.lastKey = "";
      this.gpsMsg = "";
      this.gpsTimer = 0;

      // Layout: canvas stage + sleek compact location & telemetry bar
      const root = document.createElement("div");
      root.className = "sd-root";
      root.innerHTML =
        '<div class="sd-canvas-wrap"><canvas class="sd-canvas" aria-label="3D Astronomical Sundial and Night Constellation Mirror"></canvas></div>' +
        '<div class="sd-footer">' +
          '<div class="sd-telemetry" aria-live="off"></div>' +
          '<div class="sd-bar" role="group" aria-label="Sundial location selector">' +
            '<select class="sd-select" aria-label="Choose location preset"></select>' +
            '<button type="button" class="sd-btn sd-gps" title="Use device GPS coordinates">◎ GPS</button>' +
            '<button type="button" class="sd-btn sd-coord-toggle" aria-expanded="false" title="Enter custom latitude and longitude">± Lat/Lon</button>' +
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

      this.populateSelect();

      // Event listeners (all stop propagation so stage Zen-tap isn't triggered)
      this.selectEl.addEventListener("change", () => {
        const val = this.selectEl.value;
        const p = PRESETS.find((x) => x.id === val);
        if (p) {
          this.setLocation({ id: p.id, name: p.name, lat: p.lat, lon: p.lon });
        }
      });

      this.coordToggleBtn.addEventListener("click", () => {
        const open = this.customForm.hidden;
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
        const w = Math.max(200, Math.floor(rect.width));
        const h = Math.max(180, Math.floor(rect.height));
        if (this.w !== w || this.h !== h || this.dpr !== dpr) {
          this.w = w; this.h = h; this.dpr = dpr;
          this.canvas.width = Math.round(w * dpr);
          this.canvas.height = Math.round(h * dpr);
          this.lastKey = "";
        }
      };

      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(this.canvasWrap);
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
    },

    setLocation(loc) {
      this.loc = loc;
      saveLocation(loc);
      this.populateSelect();
      this.lastKey = "";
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
      this.gpsBtn.textContent = "◎ Locating…";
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

    update(t) {
      if (!this.ctx || !this.w) return;
      const astro = computeAstronomy(t.date, this.loc.lat, this.loc.lon);
      const mirrorOpen = smoothstep(1.0, -6.0, astro.altDeg);

      // Update astronomical telemetry line
      const lstH = Math.floor(astro.lstHours);
      const lstM = Math.floor((astro.lstHours - lstH) * 60);
      const solH = Math.floor(astro.solarHours);
      const solM = Math.floor((astro.solarHours - solH) * 60);
      let tele = "";
      if (mirrorOpen >= 0.85) {
        tele = "NIGHT STAR MIRROR · 12 Northern Constellations · LST " + pad2(lstH) + "h " + pad2(lstM) + "m · Sun " + astro.altDeg.toFixed(1) + "°";
      } else if (mirrorOpen > 0.05) {
        tele = "TWILIGHT · Mirror " + Math.round(mirrorOpen * 100) + "% Open · Sun Alt " + astro.altDeg.toFixed(1) + "° · Az " + Math.round(astro.azDeg) + "°";
      } else {
        tele = "SOLAR " + pad2(solH) + ":" + pad2(solM) + " · Sun Alt " + astro.altDeg.toFixed(1) + "° · Az " + Math.round(astro.azDeg) + "°";
      }
      if (this.gpsMsg) tele = this.gpsMsg + " · " + tele;
      if (this.telemetryEl.textContent !== tele) this.telemetryEl.textContent = tele;

      // Render canvas
      this.draw(t, astro, mirrorOpen);
    },

    draw(t, astro, mirrorOpen) {
      const ctx = this.ctx;
      const w = this.w, h = this.h, dpr = this.dpr;
      ctx.save();
      ctx.scale(dpr, dpr);

      if (!this.stonePat) this.stonePat = ctx.createPattern(this.stoneCanvas, "repeat");

      // Smoothly glide camera from 3/4 sculptural daytime angle (elev 31°, yaw -20°) to upright night star mirror (elev 64°, yaw 0°)
      const camT = smoothstep(0.06, 0.96, mirrorOpen);
      const camElev = lerp(31, 64, camT);
      const camYaw = lerp(-20, 0, camT);
      const camDist = 4.7;
      const horizFit = w * 0.435;
      const vertFit = h * (mirrorOpen > 0.5 ? 0.45 : 0.50);
      const scale = Math.min(horizFit, vertFit);
      const cx = w * 0.5;
      const cy = h * lerp(0.56, 0.505, camT);
      const cam = makeCamera(cx, cy, scale, camElev, camDist, camYaw);

      // Sun 3D vector (X=East, Y=North, Z=Up)
      const sunX = Math.cos(astro.alt) * Math.sin(astro.az);
      const sunY = Math.cos(astro.alt) * Math.cos(astro.az);
      const sunZ = Math.sin(astro.alt);

      // Daylight warmth / twilight mood factors
      const dayFactor = smoothstep(-6, 12, astro.altDeg);
      const goldenFactor = clamp(1 - Math.abs(astro.altDeg - 5) / 14, 0, 1) * smoothstep(-4, 1, astro.altDeg);

      /* -------- 1. Atmospheric Observatory Backdrop -------- */
      ctx.clearRect(0, 0, w, h);
      const bgGrad = ctx.createRadialGradient(
        cx + sunX * scale * 0.85 * dayFactor,
        cy - scale * 0.35,
        scale * 0.1,
        cx, cy, Math.max(w, h) * 0.78
      );
      if (mirrorOpen > 0.85) {
        bgGrad.addColorStop(0, "#121a2d");
        bgGrad.addColorStop(0.55, "#0a0e1a");
        bgGrad.addColorStop(1, "#05070d");
      } else {
        const r0 = Math.round(lerp(20, 48 + goldenFactor * 36, dayFactor));
        const g0 = Math.round(lerp(24, 42 + goldenFactor * 16, dayFactor));
        const b0 = Math.round(lerp(42, 36 - goldenFactor * 8, dayFactor));
        bgGrad.addColorStop(0, "rgb(" + r0 + "," + g0 + "," + b0 + ")");
        bgGrad.addColorStop(0.6, "#13151d");
        bgGrad.addColorStop(1, "#090b10");
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      /* -------- 2. Ground Ambient Occlusion Shadow under Plinth -------- */
      const plinthH = 0.155;
      ctx.save();
      ctx.beginPath();
      const NSEG = 96;
      for (let i = 0; i <= NSEG; i++) {
        const a = (i / NSEG) * Math.PI * 2;
        const p = cam.project(Math.cos(a) * 1.13, Math.sin(a) * 1.13, -plinthH - 0.02);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      const aoGrad = ctx.createRadialGradient(cx, cy + scale * 0.14, scale * 0.3, cx, cy + scale * 0.14, scale * 1.18);
      aoGrad.addColorStop(0, "rgba(0,0,0,0.72)");
      aoGrad.addColorStop(0.75, "rgba(0,0,0,0.42)");
      aoGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aoGrad;
      ctx.fill();
      ctx.restore();

      /* -------- 3. 3D Cylindrical Stone & Antique Brass Plinth Side Wall -------- */
      this.drawPlinthWall(ctx, cam, plinthH, sunX, sunY, dayFactor, goldenFactor);

      /* -------- 4. Top Horizontal Dial Plate (Carved Travertine + Outer Brass Bezel) -------- */
      this.drawDialPlate(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, mirrorOpen);

      /* -------- 5. Night Mirror Aperture + 12 Northern Constellations + Mechanical Brass Iris -------- */
      if (mirrorOpen > 0.005) {
        this.drawNightMirrorAndIris(ctx, cam, t, astro, mirrorOpen, scale, sunX, sunY);
      }

      /* -------- 6. Daytime 3D Shadow & Sculpted Antique Bronze Gnomon -------- */
      const gnomonLift = 1 - smoothstep(0.0, 0.58, mirrorOpen);
      if (gnomonLift > 0.01) {
        this.drawGnomonAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, gnomonLift, scale);
      }

      /* -------- 7. Subtle Sun-Angle Glint on Outer Brass Rim -------- */
      if (dayFactor > 0.05) {
        const glintAngle = Math.atan2(sunY, sunX);
        const gp = cam.project(Math.cos(glintAngle) * 1.03, Math.sin(glintAngle) * 1.03, 0.018);
        const gg = ctx.createRadialGradient(gp.x, gp.y, 0, gp.x, gp.y, scale * 0.22);
        gg.addColorStop(0, "rgba(255, 240, 195, " + (0.32 * dayFactor) + ")");
        gg.addColorStop(1, "rgba(255, 220, 150, 0)");
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, scale * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    },

    drawPlinthWall(ctx, cam, plinthH, sunX, sunY, dayFactor, goldenFactor) {
      // Draw camera-facing cylindrical wall (accounting for camera yaw)
      const steps = 72;
      const rOuter = 1.06;
      const rStep = 1.09;
      const startAng = Math.PI - (cam.yawDeg || 0) * RAD;
      for (let i = 0; i < steps; i++) {
        const a0 = startAng + (i / steps) * Math.PI;
        const a1 = startAng + ((i + 1) / steps) * Math.PI;
        const am = (a0 + a1) * 0.5;
        const nx = Math.cos(am), ny = Math.sin(am);
        const ndl = clamp(nx * sunX + ny * sunY, -1, 1);
        const lit = 0.34 + 0.42 * dayFactor * (0.5 + 0.5 * ndl);

        // Lower stone plinth band
        const p00 = cam.project(Math.cos(a0) * rStep, Math.sin(a0) * rStep, -plinthH);
        const p10 = cam.project(Math.cos(a1) * rStep, Math.sin(a1) * rStep, -plinthH);
        const p11 = cam.project(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter, -0.045);
        const p01 = cam.project(Math.cos(a0) * rOuter, Math.sin(a0) * rOuter, -0.045);

        const sr = Math.round((132 + goldenFactor * 22) * lit);
        const sg = Math.round((118 + goldenFactor * 8) * lit);
        const sb = Math.round((98 - goldenFactor * 8) * lit);
        ctx.fillStyle = "rgb(" + sr + "," + sg + "," + sb + ")";
        ctx.beginPath();
        ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
        ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
        ctx.closePath();
        ctx.fill();

        // Upper antique brass bezel rim band
        const b00 = cam.project(Math.cos(a0) * rOuter, Math.sin(a0) * rOuter, -0.048);
        const b10 = cam.project(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter, -0.048);
        const b11 = cam.project(Math.cos(a1) * rOuter, Math.sin(a1) * rOuter, 0.014);
        const b01 = cam.project(Math.cos(a0) * rOuter, Math.sin(a0) * rOuter, 0.014);
        const spec = Math.pow(clamp(ndl, 0, 1), 5) * 0.45 * dayFactor;
        const br = Math.round(clamp((178 * lit + 95 * spec), 24, 248));
        const bg = Math.round(clamp((142 * lit + 76 * spec), 20, 215));
        const bb = Math.round(clamp((78 * lit + 42 * spec), 14, 145));
        ctx.fillStyle = "rgb(" + br + "," + bg + "," + bb + ")";
        ctx.beginPath();
        ctx.moveTo(b00.x, b00.y); ctx.lineTo(b10.x, b10.y);
        ctx.lineTo(b11.x, b11.y); ctx.lineTo(b01.x, b01.y);
        ctx.closePath();
        ctx.fill();
      }
    },

    traceCircle3D(ctx, cam, r, z, segs) {
      const n = segs || 96;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const p = cam.project(Math.cos(a) * r, Math.sin(a) * r, z);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
    },

    drawDialPlate(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, mirrorOpen) {
      const c0 = cam.project(0, 0, 0);
      const rEdge = cam.project(1.06, 0, 0).x - c0.x;

      // 1. Outer raised antique brass bezel ring
      this.traceCircle3D(ctx, cam, 1.06, 0.014, 96);
      const bezelGrad = ctx.createLinearGradient(
        c0.x - rEdge * (0.6 + sunX * 0.4), c0.y - rEdge * 0.5,
        c0.x + rEdge * (0.6 + sunX * 0.4), c0.y + rEdge * 0.5
      );
      const bLit = lerp(0.45, 1.0, dayFactor);
      bezelGrad.addColorStop(0, "rgb(" + Math.round(218 * bLit) + "," + Math.round(182 * bLit) + "," + Math.round(112 * bLit) + ")");
      bezelGrad.addColorStop(0.48, "rgb(" + Math.round(138 * bLit) + "," + Math.round(108 * bLit) + "," + Math.round(58 * bLit) + ")");
      bezelGrad.addColorStop(1, "rgb(" + Math.round(186 * bLit) + "," + Math.round(150 * bLit) + "," + Math.round(86 * bLit) + ")");
      ctx.fillStyle = bezelGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 232, 175, " + (0.28 * bLit) + ")";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 2. Inner recessed travertine stone dial plate
      this.traceCircle3D(ctx, cam, 0.96, 0.0, 96);
      ctx.save();
      ctx.clip();

      // Base stone texture
      ctx.fillStyle = this.stonePat || "#dcd0b8";
      ctx.fillRect(c0.x - rEdge * 1.1, c0.y - rEdge * 1.1, rEdge * 2.2, rEdge * 2.2);

      // Directional daylight + dusk/night lighting tint over the stone
      const sunPt = cam.project(sunX * 0.8, sunY * 0.8, 0);
      const stoneLight = ctx.createRadialGradient(sunPt.x, sunPt.y, rEdge * 0.08, c0.x, c0.y, rEdge * 1.25);
      if (mirrorOpen > 0.7) {
        stoneLight.addColorStop(0, "rgba(22, 28, 46, 0.72)");
        stoneLight.addColorStop(1, "rgba(10, 13, 24, 0.84)");
      } else {
        const warmA = 0.24 * goldenFactor;
        const nightTint = (1 - dayFactor) * 0.58;
        stoneLight.addColorStop(0, "rgba(255, " + Math.round(244 - goldenFactor * 48) + ", " + Math.round(215 - goldenFactor * 90) + ", " + (0.26 * dayFactor + warmA) + ")");
        stoneLight.addColorStop(0.65, "rgba(110, 94, 70, " + (0.10 + nightTint * 0.5) + ")");
        stoneLight.addColorStop(1, "rgba(24, 22, 32, " + (0.28 + nightTint * 0.6) + ")");
      }
      ctx.fillStyle = stoneLight;
      ctx.fillRect(c0.x - rEdge * 1.1, c0.y - rEdge * 1.1, rEdge * 2.2, rEdge * 2.2);

      // Subtle engraved concentric brass rings on the stone plate
      const ringAlpha = lerp(0.45, 0.78, dayFactor);
      for (const rr of [0.95, 0.89, 0.72, 0.68]) {
        this.traceCircle3D(ctx, cam, rr, 0.001, 96);
        ctx.strokeStyle = rr === 0.72 ? ("rgba(155, 120, 62, " + ringAlpha + ")") : ("rgba(110, 86, 48, " + (ringAlpha * 0.65) + ")");
        ctx.lineWidth = rr === 0.72 ? 1.8 : 1.0;
        ctx.stroke();
      }

      // Degree ticks along outer brass chapter border (every 5° / 15°)
      ctx.strokeStyle = "rgba(95, 74, 42, " + (0.65 * ringAlpha) + ")";
      for (let d = 0; d < 360; d += 5) {
        const a = d * RAD;
        const rIn = d % 15 === 0 ? 0.89 : 0.92;
        const p0 = cam.project(Math.cos(a) * rIn, Math.sin(a) * rIn, 0.001);
        const p1 = cam.project(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.001);
        ctx.lineWidth = d % 15 === 0 ? 1.1 : 0.65;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }

      // Latitude-calibrated Solar Hour Lines & Chiseled Roman Numerals
      const hemi = this.loc.lat >= 0 ? 1 : -1;
      const yRoot = -0.22 * hemi;
      const effLatRad = Math.max(12, Math.abs(this.loc.lat)) * RAD;
      const sinPhi = Math.sin(effLatRad);

      // Ray-circle intersection helper from (0, yRoot) along unit dir (dx, dy) to circle of radius R
      const rayToR = (dx, dy, R) => {
        const b = 2 * yRoot * dy;
        const c = yRoot * yRoot - R * R;
        const disc = Math.max(0, b * b - 4 * c);
        const t = (-b + Math.sqrt(disc)) * 0.5;
        return [dx * t, yRoot + dy * t];
      };

      const numAlpha = lerp(0.52, 0.92, dayFactor);
      for (let hr = 4; hr <= 20; hr++) {
        const H = (hr - 12) * 15 * RAD;
        let theta;
        if (Math.abs(hr - 12) === 6) {
          theta = (hr < 12 ? -Math.PI / 2 : Math.PI / 2);
        } else {
          theta = Math.atan(sinPhi * Math.tan(H));
          if (hr < 6) theta -= Math.PI;
          if (hr > 18) theta += Math.PI;
        }
        // In Northern Hemisphere, noon (theta=0) points North (+Y), morning is West (-X), afternoon is East (+X)
        // In Southern Hemisphere, noon points South (-Y), morning is West (-X), afternoon is East (+X)
        const dx = Math.sin(theta);
        const dy = hemi * Math.cos(theta);

        const [x0, y0] = rayToR(dx, dy, mirrorOpen > 0.3 ? 0.72 : 0.20);
        const [x1, y1] = rayToR(dx, dy, 0.72);
        const [x2, y2] = rayToR(dx, dy, 0.89);

        // Inner hour line (fades gracefully when mirror opens)
        if (mirrorOpen < 0.85) {
          const pA = cam.project(x0, y0, 0.001);
          const pB = cam.project(x1, y1, 0.001);
          ctx.strokeStyle = "rgba(86, 66, 38, " + ((1 - mirrorOpen) * 0.58) + ")";
          ctx.lineWidth = hr === 12 ? 1.6 : 1.05;
          ctx.beginPath(); ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y); ctx.stroke();
        }

        // Chapter ring tick
        const pTick0 = cam.project(x1, y1, 0.001);
        const pTick1 = cam.project(x2, y2, 0.001);
        ctx.strokeStyle = "rgba(92, 70, 38, " + (0.45 * numAlpha) + ")";
        ctx.lineWidth = hr === 12 ? 1.6 : 0.9;
        ctx.beginPath(); ctx.moveTo(pTick0.x, pTick0.y); ctx.lineTo(pTick1.x, pTick1.y); ctx.stroke();

        // Roman numeral on chapter ring (skip crowded extreme dawn/dusk beyond 5..19 if too close)
        if (hr >= 5 && hr <= 19) {
          const [nx, ny] = rayToR(dx, dy, 0.805);
          const pn = cam.project(nx, ny, 0.002);
          const pAhead = cam.project(nx - dy * 0.04, ny + dx * 0.04, 0.002);
          const ang = Math.atan2(pAhead.y - pn.y, pAhead.x - pn.x);
          const fontSize = Math.max(8, Math.round(rEdge * 0.078 * pn.k));
          ctx.save();
          ctx.translate(pn.x, pn.y);
          // Keep numerals upright-ish and legible
          let rot = ang;
          if (rot > Math.PI / 2) rot -= Math.PI;
          if (rot < -Math.PI / 2) rot += Math.PI;
          ctx.rotate(rot);
          ctx.font = "700 " + fontSize + "px Georgia, 'Times New Roman', serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = mirrorOpen > 0.65 ? "rgba(218, 192, 138, 0.72)" : ("rgba(56, 42, 24, " + numAlpha + ")");
          ctx.fillText(ROMANS[hr], 0, 0);
          ctx.restore();
        }
      }

      // Inner ornate compass rose & engraved coordinates (visible in daytime)
      if (mirrorOpen < 0.9) {
        const roseA = (1 - mirrorOpen) * 0.72;
        const roseR = 0.24;
        const dirs = 8;
        for (let i = 0; i < dirs; i++) {
          const a = (i / dirs) * Math.PI * 2;
          const len = i % 2 === 0 ? roseR : roseR * 0.62;
          const pTip = cam.project(Math.sin(a) * len, Math.cos(a) * len, 0.001);
          const pL = cam.project(Math.sin(a - 0.26) * 0.045, Math.cos(a - 0.26) * 0.045, 0.001);
          const pR = cam.project(Math.sin(a + 0.26) * 0.045, Math.cos(a + 0.26) * 0.045, 0.001);
          const pC = cam.project(0, 0, 0.001);
          ctx.fillStyle = "rgba(138, 104, 52, " + (roseA * 0.55) + ")";
          ctx.beginPath(); ctx.moveTo(pC.x, pC.y); ctx.lineTo(pL.x, pL.y); ctx.lineTo(pTip.x, pTip.y); ctx.closePath(); ctx.fill();
          ctx.fillStyle = "rgba(74, 54, 28, " + (roseA * 0.65) + ")";
          ctx.beginPath(); ctx.moveTo(pC.x, pC.y); ctx.lineTo(pTip.x, pTip.y); ctx.lineTo(pR.x, pR.y); ctx.closePath(); ctx.fill();
        }

        // Engraved coordinate plaque near South edge of inner plate
        const plaqueY = hemi > 0 ? -0.50 : 0.50;
        const pp = cam.project(0, plaqueY, 0.002);
        const fs = Math.max(8, Math.round(rEdge * 0.048 * pp.k));
        ctx.font = "600 " + fs + "px Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(82, 62, 34, " + (roseA * 0.85) + ")";
        ctx.fillText(formatCoords(this.loc.lat, this.loc.lon), pp.x, pp.y);
      }

      ctx.restore(); // end stone dial clip

      // Cardinal markers (N, E, S, W) inlaid on the outer antique brass bezel
      const cardinals = [
        ["N", 0, 1.005],
        ["E", 1.005, 0],
        ["S", 0, -1.005],
        ["W", -1.005, 0],
      ];
      for (const [lbl, x, y] of cardinals) {
        const p = cam.project(x, y, 0.016);
        const fs = Math.max(9, Math.round(rEdge * 0.062 * p.k));
        ctx.font = "700 " + fs + "px Georgia, serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = lbl === "N" ? "#fff1cc" : "rgba(42, 30, 14, 0.88)";
        if (lbl === "N") {
          ctx.fillStyle = "rgba(32, 22, 10, 0.9)";
          ctx.fillText(lbl, p.x + 0.8, p.y + 0.8);
          ctx.fillStyle = "#ffe8b0";
        }
        ctx.fillText(lbl, p.x, p.y);
      }
    },

    drawGnomonAndShadow(ctx, cam, astro, sunX, sunY, sunZ, dayFactor, goldenFactor, gnomonLift, scale) {
      const hemi = this.loc.lat >= 0 ? 1 : -1;
      const yRoot = -0.22 * hemi;
      const baseLen = 0.60;
      const styleAngle = clamp(Math.abs(this.loc.lat), 15, 70) * RAD;
      // Height of the triangular bronze gnomon tip
      const peakH = Math.min(0.68, baseLen * Math.tan(styleAngle)) * gnomonLift;
      const peakY = yRoot + hemi * baseLen;
      const halfT = 0.022;

      // 3D vertices of sculpted triangular bronze gnomon (with concave ogee back edge)
      const rootPt = [0, yRoot, 0];
      const tipPt = [0, peakY, peakH];
      const backFootPt = [0, peakY, 0];
      // Concave ogee midpoint along the back edge
      const ogeeMid = [0, peakY - hemi * 0.14, peakH * 0.44];

      // 1. Real 3D Shadow Projection onto dial plate (when sun is above horizon)
      if (astro.altDeg > -0.5) {
        const shadowStrength = smoothstep(-0.5, 4.5, astro.altDeg) * gnomonLift;
        const sTip = projectShadowPt(tipPt, sunX, sunY, sunZ);
        const sOgee = projectShadowPt(ogeeMid, sunX, sunY, sunZ);

        // Clip shadow cleanly to the stone dial plate
        ctx.save();
        this.traceCircle3D(ctx, cam, 0.955, 0.002, 96);
        ctx.clip();

        // Multi-pass soft penumbra + darker umbra near gnomon base
        const lowSunSoft = clamp(1 - astro.altDeg / 38, 0.25, 1.0);
        const passes = [
          { spread: 0.040 * lowSunSoft, alpha: 0.10 * shadowStrength },
          { spread: 0.022 * lowSunSoft, alpha: 0.15 * shadowStrength },
          { spread: 0.009 * lowSunSoft, alpha: 0.22 * shadowStrength },
          { spread: 0.0,                alpha: 0.34 * shadowStrength },
        ];

        // Perpendicular to shadow direction for widening penumbra toward the tip
        const sdx = sTip[0] - rootPt[0], sdy = sTip[1] - rootPt[1];
        const slen = Math.max(1e-4, Math.hypot(sdx, sdy));
        const px = -sdy / slen, py = sdx / slen;

        const pRoot = cam.project(rootPt[0], rootPt[1], 0.003);
        const pFoot = cam.project(backFootPt[0], backFootPt[1], 0.003);

        for (const pass of passes) {
          const wTip = pass.spread;
          const pT1 = cam.project(sTip[0] + px * wTip, sTip[1] + py * wTip, 0.003);
          const pT2 = cam.project(sTip[0] - px * wTip, sTip[1] - py * wTip, 0.003);
          const pOg = cam.project(sOgee[0] + px * wTip * 0.5, sOgee[1] + py * wTip * 0.5, 0.003);

          // Gradient fades slightly from crisp dark umbra at base to softer shadow at far tip
          const sGrad = ctx.createLinearGradient(pRoot.x, pRoot.y, (pT1.x + pT2.x) * 0.5, (pT1.y + pT2.y) * 0.5);
          sGrad.addColorStop(0, "rgba(18, 16, 26, " + (pass.alpha * 1.15) + ")");
          sGrad.addColorStop(0.65, "rgba(22, 20, 32, " + (pass.alpha * 0.92) + ")");
          sGrad.addColorStop(1, "rgba(28, 26, 40, " + (pass.alpha * 0.55) + ")");

          ctx.fillStyle = sGrad;
          ctx.beginPath();
          ctx.moveTo(pRoot.x, pRoot.y);
          ctx.lineTo(pT1.x, pT1.y);
          ctx.lineTo(pT2.x, pT2.y);
          ctx.quadraticCurveTo(pOg.x, pOg.y, pFoot.x, pFoot.y);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 2. Sculpted 3D Bronze Gnomon Base Footplate along Meridian
      const footPts = [
        [-0.044, yRoot - hemi * 0.02, 0.005],
        [ 0.044, yRoot - hemi * 0.02, 0.005],
        [ 0.044, peakY + hemi * 0.03, 0.005],
        [-0.044, peakY + hemi * 0.03, 0.005],
      ].map((p) => cam.project(p[0], p[1], p[2]));
      ctx.fillStyle = "rgba(62, 46, 24, 0.92)";
      ctx.beginPath();
      footPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(215, 178, 108, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // 3. 3D Triangular Bronze Fin Faces (painter's order: draw back side first, then spine bevel, then sun/front side)
      // Dynamic shading: East face normal (+1, 0, 0), West face normal (-1, 0, 0)
      const eastLit = clamp(0.28 + 0.68 * dayFactor * (0.45 + 0.55 * sunX), 0.16, 1.0);
      const westLit = clamp(0.28 + 0.68 * dayFactor * (0.45 - 0.55 * sunX), 0.16, 1.0);
      const spineLit = clamp(0.45 + 0.65 * dayFactor * (0.4 + 0.6 * sunZ), 0.25, 1.15);

      const drawFinSide = (xSide, lit) => {
        const pR = cam.project(xSide, yRoot, 0.006);
        const pT = cam.project(xSide, peakY, peakH);
        const pF = cam.project(xSide, peakY, 0.006);
        const pO = cam.project(xSide, ogeeMid[1], ogeeMid[2]);

        const grad = ctx.createLinearGradient(pR.x, pR.y, pT.x, pT.y);
        const r1 = Math.round(clamp((195 + goldenFactor * 30) * lit, 28, 252));
        const g1 = Math.round(clamp((156 + goldenFactor * 12) * lit, 22, 224));
        const b1 = Math.round(clamp((88 - goldenFactor * 10) * lit, 14, 152));
        const r2 = Math.round(r1 * 0.64), g2 = Math.round(g1 * 0.62), b2 = Math.round(b1 * 0.58);
        grad.addColorStop(0, "rgb(" + r2 + "," + g2 + "," + b2 + ")");
        grad.addColorStop(0.55, "rgb(" + r1 + "," + g1 + "," + b1 + ")");
        grad.addColorStop(1, "rgb(" + Math.min(255, Math.round(r1 * 1.14)) + "," + Math.min(242, Math.round(g1 * 1.12)) + "," + Math.min(185, Math.round(b1 * 1.1)) + ")");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(pR.x, pR.y);
        ctx.lineTo(pT.x, pT.y);
        ctx.quadraticCurveTo(pO.x, pO.y, pF.x, pF.y);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(42, 30, 14, 0.65)";
        ctx.lineWidth = 0.9;
        ctx.stroke();

        // Decorative engraved horological ring / oculus on the bronze fin face
        if (peakH > 0.14) {
          const ocY = yRoot + hemi * baseLen * 0.62;
          const ocZ = peakH * 0.30;
          const ocR = Math.min(0.068, peakH * 0.16);
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const op = cam.project(xSide, ocY + Math.cos(a) * ocR, ocZ + Math.sin(a) * ocR);
            if (i === 0) ctx.moveTo(op.x, op.y); else ctx.lineTo(op.x, op.y);
          }
          ctx.closePath();
          ctx.fillStyle = "rgba(38, 28, 14, 0.55)";
          ctx.fill();
          ctx.strokeStyle = "rgba(236, 202, 132, " + (0.45 * lit) + ")";
          ctx.lineWidth = 1.0;
          ctx.stroke();
        }
      };

      // Painter's order for 3D gnomon faces (camera at negative yaw sees East +halfT face in front)
      // Draw far face, then curved back bevel, then near face, then sloping top spine
      drawFinSide(-halfT, westLit);

      // Back concave ogee thickness bevel
      const bSteps = 10;
      ctx.fillStyle = "rgba(92, 70, 36, 0.92)";
      ctx.beginPath();
      for (let i = 0; i <= bSteps; i++) {
        const u = i / bSteps;
        const mu = 1 - u;
        const by = mu * mu * peakY + 2 * mu * u * ogeeMid[1] + u * u * peakY;
        const bz = mu * mu * peakH + 2 * mu * u * ogeeMid[2] + u * u * 0.006;
        const p = cam.project(-halfT, by, bz);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      for (let i = bSteps; i >= 0; i--) {
        const u = i / bSteps;
        const mu = 1 - u;
        const by = mu * mu * peakY + 2 * mu * u * ogeeMid[1] + u * u * peakY;
        const bz = mu * mu * peakH + 2 * mu * u * ogeeMid[2] + u * u * 0.006;
        const p = cam.project(halfT, by, bz);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fill();

      drawFinSide(halfT, eastLit);

      // Sloping top style spine (bright metallic bevel)
      const sL0 = cam.project(-halfT, yRoot, 0.006);
      const sR0 = cam.project(halfT, yRoot, 0.006);
      const sR1 = cam.project(halfT, peakY, peakH);
      const sL1 = cam.project(-halfT, peakY, peakH);
      const spGrad = ctx.createLinearGradient(sL0.x, sL0.y, sL1.x, sL1.y);
      spGrad.addColorStop(0, "rgb(" + Math.round(182 * spineLit) + "," + Math.round(148 * spineLit) + "," + Math.round(86 * spineLit) + ")");
      spGrad.addColorStop(1, "rgb(" + Math.min(255, Math.round(248 * spineLit)) + "," + Math.min(232, Math.round(218 * spineLit)) + "," + Math.min(200, Math.round(154 * spineLit)) + ")");
      ctx.fillStyle = spGrad;
      ctx.beginPath();
      ctx.moveTo(sL0.x, sL0.y); ctx.lineTo(sR0.x, sR0.y);
      ctx.lineTo(sR1.x, sR1.y); ctx.lineTo(sL1.x, sL1.y);
      ctx.closePath();
      ctx.fill();

      // Subtle engraved brass ridge line along the style spine
      ctx.strokeStyle = "rgba(255, 244, 206, " + (0.55 * dayFactor + 0.15) + ")";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      const m0 = cam.project(0, yRoot, 0.007);
      const m1 = cam.project(0, peakY, peakH + 0.002);
      ctx.moveTo(m0.x, m0.y); ctx.lineTo(m1.x, m1.y);
      ctx.stroke();

      // Small decorative brass pin at the gnomon apex
      ctx.fillStyle = "#fff0c4";
      ctx.beginPath();
      ctx.arc(m1.x, m1.y, Math.max(1.6, scale * 0.007), 0, Math.PI * 2);
      ctx.fill();
    },

    drawNightMirrorAndIris(ctx, cam, t, astro, mirrorOpen, scale, sunX, sunY) {
      const apertureR = 0.70;
      const irisOpen = smoothstep(0.12, 0.96, mirrorOpen);
      const holeR = apertureR * irisOpen;

      ctx.save();
      this.traceCircle3D(ctx, cam, apertureR, 0.003, 96);
      ctx.clip();

      // 1. Deep Obsidian & Silvered Celestial Mirror Surface
      const c0 = cam.project(0, 0, 0.002);
      const rPx = Math.abs(cam.project(apertureR, 0, 0.002).x - c0.x);
      const mGrad = ctx.createRadialGradient(c0.x - rPx * 0.16, c0.y - rPx * 0.20, rPx * 0.04, c0.x, c0.y, rPx * 1.08);
      mGrad.addColorStop(0, "#0d1730");
      mGrad.addColorStop(0.55, "#060b19");
      mGrad.addColorStop(0.88, "#03050d");
      mGrad.addColorStop(1, "#010206");
      ctx.fillStyle = mGrad;
      ctx.fillRect(c0.x - rPx * 1.2, c0.y - rPx * 1.2, rPx * 2.4, rPx * 2.4);

      // Subtle engraved celestial declination rings & meridian crosshair inside mirror
      ctx.strokeStyle = "rgba(180, 200, 240, 0.08)";
      ctx.lineWidth = 0.8;
      for (const frac of [0.33, 0.66, 0.92]) {
        this.traceCircle3D(ctx, cam, apertureR * frac, 0.003, 72);
        ctx.stroke();
      }
      // Subtle meridian & prime vertical lines
      const pN = cam.project(0, apertureR, 0.003), pS = cam.project(0, -apertureR, 0.003);
      const pE = cam.project(apertureR, 0, 0.003), pW = cam.project(-apertureR, 0, 0.003);
      ctx.beginPath();
      ctx.moveTo(pN.x, pN.y); ctx.lineTo(pS.x, pS.y);
      ctx.moveTo(pW.x, pW.y); ctx.lineTo(pE.x, pE.y);
      ctx.stroke();

      // 2. Render ONLY the 12 Known Northern Hemisphere Constellations
      const starVis = smoothstep(0.18, 0.82, mirrorOpen);
      if (starVis > 0.01) {
        this.drawConstellations(ctx, cam, t, astro, apertureR * 0.94, starVis, rPx);
      }

      // 3. Curved Polished Glass Mirror Specular Reflection Arc
      ctx.save();
      const reflGrad = ctx.createLinearGradient(c0.x - rPx * 0.7, c0.y - rPx * 0.75, c0.x + rPx * 0.4, c0.y + rPx * 0.5);
      reflGrad.addColorStop(0, "rgba(210, 228, 255, " + (0.11 * starVis) + ")");
      reflGrad.addColorStop(0.32, "rgba(160, 195, 255, " + (0.03 * starVis) + ")");
      reflGrad.addColorStop(0.55, "rgba(255, 255, 255, 0)");
      reflGrad.addColorStop(1, "rgba(130, 170, 240, " + (0.05 * starVis) + ")");
      ctx.fillStyle = reflGrad;
      ctx.fillRect(c0.x - rPx * 1.2, c0.y - rPx * 1.2, rPx * 2.4, rPx * 2.4);
      ctx.restore();

      // 4. True Overlapping 8-Blade Antique Brass Mechanical Iris Diaphragm
      if (irisOpen < 0.995) {
        const blades = 8;
        const step = (Math.PI * 2) / blades;
        const twist = lerp(0.0, 0.72, irisOpen);
        const rOut = apertureR + 0.05;
        const rIn = Math.max(0.002, holeR);
        for (let i = 0; i < blades; i++) {
          const a0 = i * step + twist;
          const a1 = a0 + step * 1.18;
          const aIn0 = a0 + 0.24;
          const aIn1 = a0 + step + 0.24;

          ctx.beginPath();
          for (let s = 0; s <= 8; s++) {
            const a = lerp(a0, a1, s / 8);
            const p = cam.project(Math.cos(a) * rOut, Math.sin(a) * rOut, 0.008);
            if (s === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
          }
          const pLeaf1 = cam.project(Math.cos(aIn1) * rIn, Math.sin(aIn1) * rIn, 0.008);
          const pLeaf0 = cam.project(Math.cos(aIn0) * rIn, Math.sin(aIn0) * rIn, 0.008);
          ctx.lineTo(pLeaf1.x, pLeaf1.y);
          ctx.lineTo(pLeaf0.x, pLeaf0.y);
          ctx.closePath();

          const pG0 = cam.project(Math.cos(a0) * rOut, Math.sin(a0) * rOut, 0.008);
          const shade = 0.70 + 0.30 * Math.cos(a0 - Math.atan2(sunY, sunX));
          const bg = ctx.createLinearGradient(pG0.x, pG0.y, pLeaf1.x, pLeaf1.y);
          bg.addColorStop(0, "rgb(" + Math.round(176 * shade) + "," + Math.round(142 * shade) + "," + Math.round(80 * shade) + ")");
          bg.addColorStop(0.55, "rgb(" + Math.round(126 * shade) + "," + Math.round(98 * shade) + "," + Math.round(52 * shade) + ")");
          bg.addColorStop(1, "rgb(" + Math.round(84 * shade) + "," + Math.round(64 * shade) + "," + Math.round(34 * shade) + ")");
          ctx.fillStyle = bg;
          ctx.fill();
          ctx.strokeStyle = "rgba(24, 18, 8, 0.78)";
          ctx.lineWidth = 1.15;
          ctx.stroke();

          const pRiv = cam.project(Math.cos(a0 + 0.16) * (apertureR - 0.055), Math.sin(a0 + 0.16) * (apertureR - 0.055), 0.009);
          ctx.fillStyle = "rgba(235, 202, 134, 0.55)";
          ctx.beginPath();
          ctx.arc(pRiv.x, pRiv.y, Math.max(1.3, scale * 0.007), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore(); // end mirror aperture clip

      // Ornate raised brass bezel lip around the opened mirror aperture
      this.traceCircle3D(ctx, cam, apertureR, 0.010, 96);
      ctx.strokeStyle = "rgba(218, 182, 110, " + (0.78 * smoothstep(0.05, 0.5, mirrorOpen)) + ")";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      this.traceCircle3D(ctx, cam, apertureR - 0.012, 0.007, 96);
      ctx.strokeStyle = "rgba(18, 14, 8, " + (0.75 * smoothstep(0.05, 0.5, mirrorOpen)) + ")";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    },

    drawConstellations(ctx, cam, t, astro, maxR, starVis, rPx) {
      const phi = this.loc.lat * RAD;
      const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
      const lstDeg = astro.lstDeg;
      const timeSec = t.date.getTime() * 0.001;

      const labelBoxes = [];
      const placedLabels = [];

      // Project all 12 constellations first
      const projConst = CONSTELLATIONS.map((c, ci) => {
        const pts = c.stars.map((st, si) => {
          const raDeg = st[1] * 15;
          const decDeg = st[2];
          const decRad = decDeg * RAD;
          const mag = st[3];
          const col = st[4];

          // Horizontal sky mirror polar projection centered on North Celestial Pole (Polaris)
          // r covers Dec +90° (center) down to Dec -12° (rim)
          const rNorm = clamp((90 - decDeg) / 104, 0, 0.99);
          const ang = (raDeg - lstDeg) * RAD;
          const wx = rNorm * maxR * Math.sin(ang);
          const wy = -rNorm * maxR * Math.cos(ang);
          const p = cam.project(wx, wy, 0.004);

          // Real local altitude to highlight constellations currently above the observer's horizon
          const H = (lstDeg - raDeg) * RAD;
          const sinAlt = sinPhi * Math.sin(decRad) + cosPhi * Math.cos(decRad) * Math.cos(H);
          const above = sinAlt > -0.02;

          return { name: st[0], wx, wy, x: p.x, y: p.y, k: p.k, rNorm, mag, col, above, seed: ci * 31 + si * 17 };
        });
        const aboveCount = pts.filter((p) => p.above).length;
        const visRatio = aboveCount / pts.length;
        return { name: c.name, pts, lines: c.lines, visRatio };
      });

      // Pass 1: Gossamer silver-gold constellation stick lines
      for (const c of projConst) {
        const op = starVis * (c.visRatio > 0.35 ? 0.36 : 0.13);
        ctx.strokeStyle = c.visRatio > 0.35 ? ("rgba(194, 212, 245, " + op + ")") : ("rgba(140, 158, 195, " + op + ")");
        ctx.lineWidth = c.visRatio > 0.35 ? 1.05 : 0.7;
        ctx.beginPath();
        for (const [a, b] of c.lines) {
          const pa = c.pts[a], pb = c.pts[b];
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
        }
        ctx.stroke();
      }

      // Pass 2: Realistic spectral stars with subtle twinkling, optical halos & 4-point diffraction glints
      for (const c of projConst) {
        for (const s of c.pts) {
          const dim = s.above ? 1.0 : 0.34;
          const twinkle = 0.88 + 0.12 * Math.sin(timeSec * (1.8 + (s.seed % 7) * 0.35) + s.seed);
          const alpha = starVis * dim * twinkle;

          // Apparent radius scaled from visual magnitude (0.0 -> ~3.3px, 4.5 -> ~1.1px)
          const baseRad = clamp((3.5 - s.mag * 0.52) * (rPx / 165), 1.0, 4.2);

          // Soft optical halo
          const haloR = baseRad * (s.mag < 1.5 ? 4.6 : 3.0);
          const hg = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, haloR);
          hg.addColorStop(0, s.col);
          hg.addColorStop(0.28, s.col + "66");
          hg.addColorStop(1, "rgba(180,210,255,0)");
          ctx.save();
          ctx.globalAlpha = alpha * (s.mag < 1.5 ? 0.85 : 0.65);
          ctx.fillStyle = hg;
          ctx.beginPath();
          ctx.arc(s.x, s.y, haloR, 0, Math.PI * 2);
          ctx.fill();

          // Bright 1st-magnitude 4-point optical diffraction glint (only for bright above-horizon stars)
          if (s.above && s.mag < 1.9) {
            const spike = baseRad * (s.mag < 0.9 ? 4.8 : 3.1);
            ctx.strokeStyle = s.col;
            ctx.globalAlpha = alpha * 0.58;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(s.x - spike, s.y); ctx.lineTo(s.x + spike, s.y);
            ctx.moveTo(s.x, s.y - spike); ctx.lineTo(s.x, s.y + spike);
            ctx.stroke();
          }

          // Crisp hot star core
          ctx.globalAlpha = clamp(alpha * 1.15, 0, 1);
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(s.x, s.y, Math.max(0.85, baseRad * 0.58), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Pass 3: Crisp, non-overlapping constellation labels (auto-fading near mirror rim)
      const fontSize = clamp(Math.round(rPx * 0.056), 8, 12);
      ctx.font = "600 " + fontSize + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Sort by visibility so above-horizon constellations win label placement priority
      const sorted = projConst.slice().sort((a, b) => b.visRatio - a.visRatio);
      const cCenter = cam.project(0, 0, 0.004);

      for (const c of sorted) {
        let mx = 0, my = 0, mr = 0;
        for (const s of c.pts) { mx += s.x; my += s.y; mr += s.rNorm; }
        mx /= c.pts.length; my /= c.pts.length; mr /= c.pts.length;
        // Fade labels that sit too close to the outer rim
        const rimFade = smoothstep(0.95, 0.78, mr);
        if (rimFade < 0.15) continue;

        const tw = ctx.measureText(c.name).width + 6;
        const th = fontSize + 4;
        // Try clean offsets around constellation centroid, penalizing proximity to bright stars
        const offsets = [[0, -16], [0, 18], [22, -6], [-22, -6], [22, 10], [-22, 10], [0, -28], [0, 28]];
        let chosen = null, bestScore = -1e9;
        for (const [ox, oy] of offsets) {
          const lx = mx + ox, ly = my + oy;
          const distFrac = Math.hypot((lx - cCenter.x) / rPx, (ly - cCenter.y) / (rPx * 0.86));
          if (distFrac > 0.88) continue;
          const box = { x0: lx - tw / 2, y0: ly - th / 2, x1: lx + tw / 2, y1: ly + th / 2 };
          const collides = labelBoxes.some((b) => !(box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1));
          if (collides) continue;
          let minStarD = 999;
          for (const s of c.pts) {
            const d = Math.hypot(lx - s.x, ly - s.y);
            if (d < minStarD) minStarD = d;
          }
          const score = Math.min(minStarD, 24) - Math.hypot(ox, oy) * 0.25;
          if (score > bestScore) { bestScore = score; chosen = { lx, ly, box }; }
        }
        if (chosen) {
          labelBoxes.push(chosen.box);
          placedLabels.push({ name: c.name, x: chosen.lx, y: chosen.ly, alpha: starVis * rimFade * (c.visRatio > 0.35 ? 0.82 : 0.36) });
        }
      }

      for (const l of placedLabels) {
        ctx.fillStyle = "rgba(4, 7, 16, " + (l.alpha * 0.7) + ")";
        ctx.fillText(l.name, l.x + 0.8, l.y + 0.9);
        ctx.fillStyle = "rgba(222, 206, 168, " + l.alpha + ")";
        ctx.fillText(l.name, l.x, l.y);
      }
    },
  };

  window.CLOCK_FACES.push(sundial);
  window.SUNDIAL_ASTRO = { computeAstronomy, CONSTELLATIONS, PRESETS };
})();
