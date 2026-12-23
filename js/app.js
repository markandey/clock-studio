/* Clock Studio — app controller: time engine, HUD, tester, gestures, PWA registration. */
(function () {
  "use strict";
  const FACES = window.CLOCK_FACES;
  const { t12, t24 } = window.CLOCK_HELPERS;
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const LS = {
    get(k, d) { try { const v = localStorage.getItem("clockstudio." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("clockstudio." + k, JSON.stringify(v)); } catch (e) {} },
  };

  const state = {
    face: Math.min(Math.max(0, LS.get("face", 0) | 0), FACES.length - 1),
    fmt: ["both", "12", "24"].includes(LS.get("fmt", "both")) ? LS.get("fmt", "both") : "both",
    primaryPref: LS.get("primary", "12") === "24" ? "24" : "12",
    zen: false,
    mode: "live",        // live | test
    testBase: 0,         // simulated epoch ms at anchor
    anchor: 0,           // performance.now() at anchor
    playing: true,
    speed: 1,
    current: null,
  };

  /* ---------------- time engine ---------------- */
  function nowMs() {
    if (state.mode === "live") return Date.now();
    if (!state.playing) return state.testBase;
    return state.testBase + (performance.now() - state.anchor) * state.speed;
  }
  function rebase(ms) { state.testBase = ms; state.anchor = performance.now(); }
  function enterTest(ms) {
    if (state.mode !== "test") { state.mode = "test"; state.playing = true; }
    rebase(ms == null ? nowMsSafe() : ms);
    syncTesterUI();
  }
  function nowMsSafe() { return state.mode === "live" ? Date.now() : nowMs(); }
  function backToLive() { state.mode = "live"; state.playing = true; syncTesterUI(); }

  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  let tzName = "";
  try { tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}

  function timeParts(ms) {
    const d = new Date(ms);
    return {
      ms: d.getMilliseconds(), s: d.getSeconds(), m: d.getMinutes(), h: d.getHours(),
      date: d,
      dateLong: DAYS[d.getDay()] + ", " + d.getDate() + " " + MONTHS[d.getMonth()] + " " + d.getFullYear(),
      tz: tzName,
    };
  }
  function hms(ms) { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }

  /* ---------------- faces ---------------- */
  const host = $("faceHost");
  let active = null;
  function showFace(i, dir) {
    i = (i + FACES.length) % FACES.length;
    if (active) { try { active.unmount && active.unmount(); } catch (e) {} }
    host.innerHTML = "";
    state.face = i; LS.set("face", i);
    const f = FACES[i];
    const wrap = document.createElement("div");
    wrap.className = "face face-" + f.id;
    host.appendChild(wrap);
    f.mount(wrap);
    active = f;
    document.body.dataset.face = f.id;
    document.body.style.setProperty("--face-bg", f.bg);
    $("faceName").textContent = f.name;
    document.title = f.name + " — Clock Studio";
    applyTheme(f);
    document.querySelectorAll(".pick").forEach((p, j) => p.setAttribute("aria-current", String(j === i)));
    if (dir) { wrap.animate([{ opacity: 0, transform: "translateX(" + dir * 40 + "px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "ease-out" }); }
    render(true);
  }
  function applyTheme(f) {
    // derive HUD/readout colours from face background luminance
    const c = f.bg.replace("#", "");
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const light = lum > 0.6;
    const bs = document.body.style;
    bs.setProperty("--face-bg", f.bg);
    if (light) {
      bs.setProperty("--ro-fg", "#151515"); bs.setProperty("--ro-dim", "rgba(20,20,20,.6)");
    } else {
      bs.setProperty("--ro-fg", "#eef1f7"); bs.setProperty("--ro-dim", "rgba(238,241,247,.62)");
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", f.bg);
  }

  /* ---------------- render loop ---------------- */
  const readout = $("readout");
  function render() {
    const ms = nowMs();
    const t = timeParts(ms);
    state.current = t;
    const ctx = { fmt: state.fmt, primary: state.fmt === "both" ? state.primaryPref : state.fmt };
    if (active) active.update(t, ctx);
    // readout strip
    const showStrip = !!active.readout;
    readout.classList.toggle("hidden-strip", !showStrip);
    if (showStrip) {
      const p = readout.querySelector(".ro-primary"), s = readout.querySelector(".ro-secondary");
      if (state.fmt === "both") {
        p.textContent = t12(t, true); s.textContent = t24(t, true); s.hidden = false;
      } else if (state.fmt === "12") { p.textContent = t12(t, true); s.hidden = true; }
      else { p.textContent = t24(t, true); s.hidden = true; }
      readout.querySelector(".ro-date").textContent = t.dateLong;
    }
    // tester live values
    if (!$("tester").hidden) syncTesterValues(t, ms);
    requestAnimationFrame(render);
  }

  /* ---------------- format toggle ---------------- */
  function setFmt(fmt) {
    state.fmt = fmt; LS.set("fmt", fmt);
    if (fmt === "12" || fmt === "24") { state.primaryPref = fmt; LS.set("primary", fmt); }
    document.querySelectorAll("#fmtToggle button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.fmt === fmt)));
  }
  $("fmtToggle").addEventListener("click", (e) => { const b = e.target.closest("button[data-fmt]"); if (b) setFmt(b.dataset.fmt); });

  /* ---------------- picker ---------------- */
  const picker = $("picker");
  const THUMBS = {
    swiss: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#fbfbf9"/><circle cx="80" cy="50" r="40" fill="none" stroke="#ddd" stroke-width="1"/><g stroke="#111" stroke-width="5"><line x1="80" y1="12" x2="80" y2="20"/><line x1="80" y1="80" x2="80" y2="88"/><line x1="42" y1="50" x2="50" y2="50"/><line x1="110" y1="50" x2="118" y2="50"/></g><line x1="80" y1="50" x2="62" y2="30" stroke="#111" stroke-width="5"/><line x1="80" y1="50" x2="104" y2="32" stroke="#111" stroke-width="5"/><line x1="80" y1="56" x2="80" y2="20" stroke="#e2231a" stroke-width="2"/><circle cx="80" cy="22" r="4" fill="#e2231a"/></svg>',
    bauhaus: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#f1ece1"/><circle cx="80" cy="50" r="42" fill="#f7f3ea" stroke="#1b1b1b" stroke-width="2"/><circle cx="80" cy="12" r="4" fill="#d7261e"/><circle cx="118" cy="50" r="4" fill="#f2b705"/><circle cx="80" cy="88" r="4" fill="#1f4fa3"/><circle cx="42" cy="50" r="4" fill="#1b1b1b"/><line x1="80" y1="50" x2="66" y2="34" stroke="#1f4fa3" stroke-width="5"/><line x1="80" y1="50" x2="100" y2="26" stroke="#1b1b1b" stroke-width="3"/><line x1="80" y1="58" x2="80" y2="16" stroke="#d7261e" stroke-width="1.5"/></svg>',
    pilot: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#0a0c0f"/><circle cx="80" cy="50" r="42" fill="#14181e" stroke="#3b414a" stroke-width="2"/><g stroke="#cfeecb" stroke-width="4"><line x1="80" y1="11" x2="80" y2="18"/><line x1="80" y1="82" x2="80" y2="89"/><line x1="41" y1="50" x2="48" y2="50"/><line x1="112" y1="50" x2="119" y2="50"/></g><circle cx="80" cy="68" r="10" fill="none" stroke="#4a515b"/><line x1="80" y1="50" x2="64" y2="30" stroke="#cfeecb" stroke-width="5"/><line x1="80" y1="50" x2="102" y2="24" stroke="#cfeecb" stroke-width="4"/><line x1="80" y1="58" x2="80" y2="14" stroke="#ff5a36" stroke-width="1.5"/></svg>',
    flip: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#141416"/><g fill="#26272b"><rect x="22" y="22" width="32" height="56" rx="4"/><rect x="64" y="22" width="32" height="56" rx="4"/><rect x="106" y="22" width="32" height="56" rx="4"/></g><g stroke="#000" stroke-width="1.5"><line x1="22" y1="50" x2="54" y2="50"/><line x1="64" y1="50" x2="96" y2="50"/><line x1="106" y1="50" x2="138" y2="50"/></g><g fill="#ece7dc" font-family="Archivo Black, sans-serif" font-size="34" text-anchor="middle"><text x="38" y="62">1</text><text x="80" y="62">0</text><text x="122" y="62">3</text></g></svg>',
    nixie: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#0c0806"/><g fill="rgba(255,140,40,.12)" stroke="rgba(255,200,140,.3)"><rect x="24" y="12" width="30" height="76" rx="14"/><rect x="65" y="12" width="30" height="76" rx="14"/><rect x="106" y="12" width="30" height="76" rx="14"/></g><g fill="#ffb04a" font-family="Nixie One, serif" font-size="44" text-anchor="middle" style="filter:drop-shadow(0 0 4px #ff7a00)"><text x="39" y="64">2</text><text x="80" y="64">1</text><text x="121" y="64">4</text></g></svg>',
    led: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#050607"/><rect x="14" y="16" width="132" height="68" rx="6" fill="#0d0f11" stroke="#232629"/><g fill="#ff3b2f" font-family="JetBrains Mono, monospace" font-weight="700" font-size="40" text-anchor="middle" style="filter:drop-shadow(0 0 4px #ff3b2f)"><text x="56" y="64">20</text><text x="104" y="64">45</text></g><circle cx="80" cy="40" r="3" fill="#ff3b2f"/><circle cx="80" cy="60" r="3" fill="#ff3b2f"/></svg>',
    editorial: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#f4f0e6"/><text x="6" y="76" font-family="Anton, sans-serif" font-size="78" fill="#111">10:08</text><text x="128" y="40" font-family="Archivo Black, sans-serif" font-size="14" fill="#d7261e">PM</text><line x1="6" y1="88" x2="154" y2="88" stroke="#111" stroke-width="2"/></svg>',
    word: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#050507"/><g font-family="Inter, sans-serif" font-weight="800" font-size="11" text-anchor="middle"><text x="40" y="24" fill="#fff6dc">IT</text><text x="62" y="24" fill="#fff6dc">IS</text><text x="90" y="24" fill="#2a2a31">HALF</text><text x="120" y="24" fill="#2a2a31">TEN</text><text x="56" y="50" fill="#2a2a31">QUARTER</text><text x="112" y="50" fill="#fff6dc">TWENTY</text><text x="50" y="76" fill="#fff6dc">PAST</text><text x="100" y="76" fill="#2a2a31">TO</text><text x="126" y="76" fill="#fff6dc">TEN</text></g></svg>',
    rings: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#070912"/><circle cx="80" cy="50" r="40" fill="none" stroke="#222" stroke-width="6"/><circle cx="80" cy="50" r="30" fill="none" stroke="#222" stroke-width="6"/><circle cx="80" cy="50" r="20" fill="none" stroke="#222" stroke-width="6"/><circle cx="80" cy="50" r="40" fill="none" stroke="#ff8a5c" stroke-width="6" stroke-dasharray="120 260" transform="rotate(-90 80 50)" stroke-linecap="round"/><circle cx="80" cy="50" r="30" fill="none" stroke="#3fb6e0" stroke-width="6" stroke-dasharray="70 200" transform="rotate(-90 80 50)" stroke-linecap="round"/><circle cx="80" cy="50" r="20" fill="none" stroke="#8effb0" stroke-width="6" stroke-dasharray="90 130" transform="rotate(-90 80 50)" stroke-linecap="round"/></svg>',
    binary: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#06080f"/><g>' + binThumb() + '</g></svg>',
    solar: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#05070f"/><circle cx="80" cy="50" r="42" fill="none" stroke="#3d7fd6" stroke-width="7"/><path d="M38 50 A42 42 0 0 0 122 50" fill="none" stroke="#1a1f4a" stroke-width="7"/><circle cx="80" cy="50" r="34" fill="#0b0f1d"/><circle cx="80" cy="8" r="5" fill="#ffd24a"/><circle cx="80" cy="92" r="4" fill="#dfe6f5"/><line x1="80" y1="50" x2="66" y2="34" stroke="#f4f6ff" stroke-width="4"/><line x1="80" y1="50" x2="98" y2="28" stroke="#f4f6ff" stroke-width="3"/></svg>',
    novelty: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#a88fa8"/><g transform="translate(80 50) scale(0.1) translate(-500 -500)"><circle cx="500" cy="500" r="475" fill="#9a8272"/><circle cx="500" cy="500" r="400" fill="#f8f8f6"/><line x1="603.5" y1="113.6" x2="622.9" y2="41.2" stroke="#111" stroke-width="10"/><line x1="782.8" y1="217.2" x2="835.9" y2="164.1" stroke="#111" stroke-width="10"/><line x1="886.4" y1="396.5" x2="958.8" y2="377.1" stroke="#111" stroke-width="10"/><line x1="886.4" y1="603.5" x2="958.8" y2="622.9" stroke="#111" stroke-width="10"/><line x1="782.8" y1="782.8" x2="835.9" y2="835.9" stroke="#111" stroke-width="10"/><line x1="603.5" y1="886.4" x2="622.9" y2="958.8" stroke="#111" stroke-width="10"/><line x1="396.5" y1="886.4" x2="377.1" y2="958.8" stroke="#111" stroke-width="10"/><line x1="217.2" y1="782.8" x2="164.1" y2="835.9" stroke="#111" stroke-width="10"/><line x1="113.6" y1="603.5" x2="41.2" y2="622.9" stroke="#111" stroke-width="10"/><line x1="113.6" y1="396.5" x2="41.2" y2="377.1" stroke="#111" stroke-width="10"/><line x1="217.2" y1="217.2" x2="164.1" y2="164.1" stroke="#111" stroke-width="10"/><line x1="396.5" y1="113.6" x2="377.1" y2="41.2" stroke="#111" stroke-width="10"/><circle cx="500" cy="500" r="475" fill="none" stroke="#111" stroke-width="12"/><circle cx="500" cy="500" r="400" fill="none" stroke="#111" stroke-width="11"/><text x="677.5" y="192.6" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">1</text><text x="807.4" y="322.5" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">2</text><text x="855" y="500" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">3</text><text x="807.4" y="677.5" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">4</text><text x="677.5" y="807.4" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">5</text><text x="500.0" y="855" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">6</text><text x="322.5" y="807.4" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">7</text><text x="192.6" y="677.5" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">8</text><text x="145" y="500.0" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">9</text><text x="192.6" y="322.5" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">10</text><text x="322.5" y="192.6" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">11</text><text x="500.0" y="145" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-weight="600" font-size="55" fill="#1a1a1a">12</text><g id="ns-hour-leg" transform="translate(500 500) rotate(277.5)"><path d="M 57.5 27.8 C 87.2 -7.4 96.5 -46.4 85.4 -83.5 C 76.1 -113.2 61.2 -131.8 53.8 -152.2 C 50.1 -165.2 46.4 -174.5 42.7 -183.8 C 39 -194.9 50.1 -202.3 53.8 -213.4 C 59.4 -228.3 48.3 -241.3 29.7 -243.1 L -46.4 -245 C -68.7 -245 -81.7 -235.7 -79.8 -222.7 C -78 -211.6 -66.8 -206 -53.8 -206 C -37.1 -206 -24.1 -200.5 -16.7 -189.3 C -11.1 -180 -13 -170.8 -18.6 -159.6 C -27.8 -139.2 -39 -115.1 -48.3 -89.1 C -59.4 -55.7 -68.7 -18.6 -59.4 27.8 C -27.8 48.3 27.8 48.3 57.5 27.8 Z" fill="#fafaf7" stroke="#111111" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/><path d="M -52 -219 C -55.7 -228.3 -55.7 -235.7 -50.1 -243.1 M -66.8 -215.3 C -71.5 -224.6 -71.5 -233.9 -66.8 -242.2" fill="none" stroke="#111111" stroke-width="7" stroke-linecap="round"/></g><g id="ns-min-leg" transform="translate(500 500) rotate(90)"><path d="M -48.1 24.1 C -72.2 -8 -80.2 -48.1 -72.2 -88.2 C -65.8 -128.3 -56.1 -160.4 -52.9 -192.5 C -49.7 -216.5 -44.9 -236.6 -43.3 -252.6 C -41.7 -264.6 -40.1 -272.6 -35.3 -280.7 C -32.1 -290.3 -41.7 -298.3 -44.9 -309.5 C -49.7 -324 -40.1 -336.8 -24.1 -338.4 L 48.1 -340 C 69 -340 80.2 -330.4 78.6 -317.5 C 77 -306.3 65.8 -301.5 52.9 -301.5 C 36.9 -301.5 24.1 -296.7 17.6 -285.5 C 12.8 -275.8 14.4 -264.6 19.2 -251.8 C 25.7 -232.5 32.1 -208.5 35.3 -184.4 C 40.1 -144.3 48.1 -104.2 56.1 -64.2 C 64.2 -24.1 67.4 8 49.7 24.1 C 24.1 41.7 -24.1 41.7 -48.1 24.1 Z" fill="#fafaf7" stroke="#111111" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/><path d="M 52.9 -314.3 C 56.1 -324 56.1 -332 51.3 -338.4 M 65.8 -311.1 C 70.6 -320.8 70.6 -330.4 65.8 -337.6" fill="none" stroke="#111111" stroke-width="7" stroke-linecap="round"/></g><circle cx="500" cy="500" r="50" fill="#fafaf7" stroke="#111111" stroke-width="12"/></g></svg>',
    neon: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#03040a"/><rect x="12" y="18" width="136" height="64" fill="none" stroke="rgba(0,240,255,.5)"/><text x="80" y="60" text-anchor="middle" font-family="Orbitron, sans-serif" font-weight="800" font-size="30" fill="#e8feff" style="filter:drop-shadow(0 0 5px #00e5ff)">21:45</text><g fill="#00e5ff"><rect x="20" y="88" width="8" height="4"/><rect x="31" y="88" width="8" height="4"/><rect x="42" y="88" width="8" height="4"/></g><rect x="53" y="88" width="8" height="4" fill="#ff3fd1"/></svg>',
  };
  function binThumb() {
    let out = "";
    const cols = [0, 1, 0, 0, 1, 1]; // decorative
    for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) {
      const on = ((r * 7 + c * 3) % 3) === 0;
      const col = c < 2 ? "#22d3ee" : c < 4 ? "#e879f9" : "#facc15";
      out += '<circle cx="' + (35 + c * 18) + '" cy="' + (17 + r * 20) + '" r="6.5" fill="' + (on ? col : "#1a2030") + '"/>';
    }
    return out;
  }
  function buildPicker() {
    const grid = $("pickerGrid");
    FACES.forEach((f, i) => {
      const b = document.createElement("button");
      b.className = "pick"; b.type = "button"; b.dataset.index = i;
      b.innerHTML = '<span class="thumb">' + (THUMBS[f.id] || "") + '</span><span class="nm">' + (i + 1) + ". " + f.name + "</span>";
      b.setAttribute("aria-label", f.name);
      b.addEventListener("click", () => { showFace(i); togglePicker(false); });
      grid.appendChild(b);
    });
  }
  function togglePicker(open) {
    const o = open == null ? picker.hidden : open;
    picker.hidden = !o;
    if (o) toggleTester(false);
  }
  $("faceBtn").addEventListener("click", () => togglePicker());
  $("pickerClose").addEventListener("click", () => togglePicker(false));
  $("prevFace").addEventListener("click", () => showFace(state.face - 1, -1));
  $("nextFace").addEventListener("click", () => showFace(state.face + 1, 1));

  /* ---------------- tester ---------------- */
  const tester = $("tester");
  function toggleTester(open) {
    const o = open == null ? tester.hidden : open;
    tester.hidden = !o;
    $("testBtn").setAttribute("aria-expanded", String(o));
    if (o) { togglePicker(false); setZen(false); syncTesterUI(); }
  }
  $("testBtn").addEventListener("click", () => toggleTester());
  $("testerClose").addEventListener("click", () => toggleTester(false));

  function setTestHMS(h, m, s) {
    const d = new Date(nowMsSafe());
    d.setHours(h, m, s, 0);
    enterTest(d.getTime());
  }
  function nudge(sec) {
    const ms = nowMsSafe();
    enterTest(ms + sec * 1000);
  }
  function syncTesterUI() {
    const isTest = state.mode === "test";
    document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String((b.dataset.mode === "test") === isTest)));
    $("testBadge").hidden = !isTest;
    $("testBadgeText").textContent = isTest ? (state.playing ? "TEST · " + state.speed + "x" : "TEST · PAUSED") : "TEST";
    $("playBtn").textContent = state.playing ? "❚❚ Pause" : "▶ Play";
    document.querySelectorAll("#speedSeg button").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.speed === state.speed)));
  }
  let lastInputSync = "";
  function syncTesterValues(t, ms) {
    $("outH").textContent = pad(t.h); $("outM").textContent = pad(t.m); $("outS").textContent = pad(t.s);
    if (document.activeElement !== $("slH")) $("slH").value = t.h;
    if (document.activeElement !== $("slM")) $("slM").value = t.m;
    if (document.activeElement !== $("slS")) $("slS").value = t.s;
    const v = pad(t.h) + ":" + pad(t.m) + ":" + pad(t.s);
    $("testerNow").textContent = v + (state.mode === "test" ? "" : " live");
    if (document.activeElement !== $("timeInput") && v !== lastInputSync) { $("timeInput").value = v; lastInputSync = v; }
  }
  document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.mode === "live") backToLive(); else enterTest(nowMsSafe());
  }));
  $("backLive").addEventListener("click", backToLive);
  ["slH", "slM", "slS"].forEach((id) => $(id).addEventListener("input", () => {
    setTestHMS(+$("slH").value, +$("slM").value, +$("slS").value);
  }));
  $("timeInput").addEventListener("input", () => {
    const v = $("timeInput").value; if (!v) return;
    const [h, m, s] = v.split(":").map(Number);
    setTestHMS(h || 0, m || 0, s || 0);
  });
  document.querySelectorAll("[data-nudge]").forEach((b) => b.addEventListener("click", () => nudge(+b.dataset.nudge)));
  $("presets").addEventListener("click", (e) => {
    const b = e.target.closest("[data-preset]"); if (!b) return;
    const [h, m, s] = b.dataset.preset.split(":").map(Number);
    setTestHMS(h, m, s);
  });
  $("playBtn").addEventListener("click", () => {
    const ms = nowMsSafe();
    if (state.mode !== "test") { state.mode = "test"; }
    state.playing = !state.playing;
    rebase(ms);
    syncTesterUI();
  });
  $("speedSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-speed]"); if (!b) return;
    const ms = nowMsSafe();
    if (state.mode !== "test") state.mode = "test";
    state.speed = +b.dataset.speed;
    rebase(ms);
    syncTesterUI();
  });

  /* ---------------- zen & fullscreen ---------------- */
  let zenTimer = 0;
  function setZen(z) {
    state.zen = z; document.body.dataset.zen = z ? "1" : "0";
    const hint = $("zenHint");
    clearTimeout(zenTimer);
    if (z) { hint.hidden = false; hint.classList.remove("fade"); zenTimer = setTimeout(() => hint.classList.add("fade"), 1800); setTimeout(() => { if (hint.classList.contains("fade")) hint.hidden = true; }, 2500); togglePicker(false); }
    else hint.hidden = true;
  }
  $("zenBtn").addEventListener("click", () => setZen(!state.zen));
  function toggleFullscreen() {
    const d = document, el = d.documentElement;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
    } else {
      const ex = d.exitFullscreen || d.webkitExitFullscreen; if (ex) ex.call(d);
    }
  }
  $("fsBtn").addEventListener("click", toggleFullscreen);
  if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) $("fsBtn").hidden = true;

  /* ---------------- gestures & keyboard ---------------- */
  const stage = $("stage");
  let sx = 0, sy = 0, st = 0, pid = null, moved = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, input")) return;
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now(); moved = false;
  });
  stage.addEventListener("pointermove", (e) => { if (pid === e.pointerId && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) moved = true; });
  stage.addEventListener("pointerup", (e) => {
    if (pid !== e.pointerId) return; pid = null;
    const dx = e.clientX - sx, dy = e.clientY - sy, dt = performance.now() - st;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.3 && dt < 800) { showFace(state.face + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); return; }
    if (!moved && dt < 500) {
      if (!picker.hidden) { togglePicker(false); return; }
      if (!tester.hidden) { toggleTester(false); return; }
      setZen(!state.zen);
    }
  });
  stage.addEventListener("pointercancel", () => { pid = null; });

  window.addEventListener("keydown", (e) => {
    if (e.target.matches && e.target.matches("input")) return;
    if (e.key === "ArrowRight") { showFace(state.face + 1, 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { showFace(state.face - 1, -1); e.preventDefault(); }
    else if (e.key === "Escape") { if (!picker.hidden) togglePicker(false); else if (!tester.hidden) toggleTester(false); else if (state.zen) setZen(false); }
    else if (e.key === "f" || e.key === "F") togglePicker();
    else if (e.key === "t" || e.key === "T") toggleTester();
    else if (e.key === "z" || e.key === "Z") setZen(!state.zen);
    else if (e.key === "g" || e.key === "G") toggleFullscreen();
    else if (e.key === "h" || e.key === "H") setFmt(state.fmt === "both" ? "12" : state.fmt === "12" ? "24" : "both");
    else if (/^[1-9]$/.test(e.key)) showFace(+e.key - 1);
    else if (e.key === "0") showFace(9);
  });

  /* ---------------- init ---------------- */
  buildPicker();
  setFmt(state.fmt);
  showFace(state.face);
  syncTesterUI();

  // expose for testing
  window.ClockStudio = {
    state, FACES, showFace, setFmt, enterTest, backToLive, setTestHMS, nowMs,
    setSpeed(x) { const ms = nowMsSafe(); if (state.mode !== "test") state.mode = "test"; state.speed = x; rebase(ms); syncTesterUI(); },
    hms: () => hms(nowMs()),
  };

  /* ---------------- service worker ---------------- */
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).then((reg) => {
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) nw.postMessage({ type: "SKIP_WAITING" });
          });
        });
      }).catch((err) => console.warn("SW registration failed", err));
    });
  }
  const pill = $("offlinePill");
  function netState() { if (!navigator.onLine) { pill.hidden = false; setTimeout(() => { pill.hidden = true; }, 3000); } }
  window.addEventListener("offline", netState);
})();
