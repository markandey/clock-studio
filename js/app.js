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

  /* Saved face index; anything invalid or no longer present (e.g. the removed Novelty Split face,
     formerly index 12 / id "novelty") falls back to face 0 (Swiss Railway). */
  function savedFace() {
    const v = LS.get("face", 0);
    if (typeof v === "string") { const byId = FACES.findIndex((f) => f.id === v); return byId >= 0 ? byId : 0; }
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= FACES.length) return 0;
    return v;
  }

  const state = {
    face: savedFace(),
    fmt: ["both", "12", "24"].includes(LS.get("fmt", "both")) ? LS.get("fmt", "both") : "both",
    primaryPref: LS.get("primary", "12") === "24" ? "24" : "12",
    zen: false,
    mode: "live",        // live | test
    testBase: 0,         // simulated epoch ms at anchor
    anchor: 0,           // performance.now() at anchor
    playing: true,
    speed: 1,
    yearLapse: false,
    yearTod: null,       // locked local time-of-day {h,m,s,ms} while Year Lapse runs
    skyMode: "auto",     // auto | day | night  (Test Time day/night filter)
    current: null,
  };

  /* ---------------- Sundial location time zone ---------------- */
  const MONTHS_UP = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
  function sundialZoneActive() {
    return !!(active && active.id === "sundial" && window.SUNDIAL_ASTRO && window.SUNDIAL_ASTRO.partsForActiveZone);
  }
  // Wall-clock parts for the time the bottom clock should show.
  function displayParts(ms) {
    if (sundialZoneActive()) return window.SUNDIAL_ASTRO.partsForActiveZone(ms);
    const d = new Date(ms);
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds(), year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), tzLabel: null };
  }
  function zonedDateLong(p) {
    const wd = p.weekday || "";
    return (wd + ", " + p.day + " " + MONTHS_UP[p.month - 1] + " " + p.year).toUpperCase();
  }

  /* ---------------- time engine ---------------- */
  const YEAR_LAPSE_DAYS_PER_SEC = 20;
  function lockTimeOfDay(ms, tod) {
    if (tod.zoned && sundialZoneActive()) {
      const A = window.SUNDIAL_ASTRO;
      const p = A.partsForActiveZone(ms);
      // keep the location's calendar date, set its wall-clock time
      let t = A.zonedTimeToMs(p.year, p.month, p.day, tod.h, tod.m, tod.s, tod.ms || 0);
      return t;
    }
    const d = new Date(ms);
    d.setHours(tod.h, tod.m, tod.s, tod.ms || 0);
    return d.getTime();
  }
  function captureTod(ms) {
    if (sundialZoneActive()) {
      const p = window.SUNDIAL_ASTRO.partsForActiveZone(ms);
      return { h: p.h, m: p.m, s: p.s, ms: p.ms, zoned: true };
    }
    const d = new Date(ms);
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds() };
  }
  function addCalendarDays(ms, days) {
    const d = new Date(ms);
    const whole = Math.trunc(days);
    const frac = days - whole;
    d.setDate(d.getDate() + whole);
    return d.getTime() + frac * 86400000;
  }
  function nowMs() {
    if (state.mode === "live") return Date.now();
    if (state.yearLapse) {
      const tod = state.yearTod || captureTod(state.testBase);
      if (!state.playing) return lockTimeOfDay(state.testBase, tod);
      const days = ((performance.now() - state.anchor) / 1000) * YEAR_LAPSE_DAYS_PER_SEC;
      return lockTimeOfDay(addCalendarDays(state.testBase, days), tod);
    }
    if (!state.playing) return state.testBase;
    return state.testBase + (performance.now() - state.anchor) * state.speed;
  }
  function rebase(ms) { state.testBase = ms; state.anchor = performance.now(); }
  function enterTest(ms) {
    if (state.mode !== "test") { state.mode = "test"; state.playing = true; }
    rebase(ms == null ? nowMsSafe() : ms);
    syncTesterUI();
    if (active) renderStep();
  }
  function nowMsSafe() { return state.mode === "live" ? Date.now() : nowMs(); }
  function backToLive() {
    state.mode = "live";
    state.playing = true;
    state.yearLapse = false;
    state.yearTod = null;
    syncTesterUI();
  }
  function speedLabel(speed) {
    if (speed === 3600) return "1h/s";
    if (speed === 14400) return "4h/s";
    if (speed === 86400) return "1d/s";
    if (speed === 604800) return "7d/s";
    return speed + "x";
  }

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

  /* ---------------- Day Only / Night Only filter ---------------- */
  const DAY_MIN_ALT = 2;     // Day Only: frames must have sun altitude >= 2 deg
  const NIGHT_MAX_ALT = -8;  // Night Only: frames must have sun altitude <= -8 deg
  function onSundial() { return !!(active && active.id === "sundial" && window.SUNDIAL_ASTRO && window.SUNDIAL_ASTRO.solarAltitude); }
  function sunAlt(ms) { return window.SUNDIAL_ASTRO.solarAltitude(new Date(ms), FACES.find((f) => f.id === "sundial")); }
  function frameAllowed(ms, mode) {
    if (mode === "auto") return true;
    if (onSundial()) {
      const alt = sunAlt(ms);
      return mode === "day" ? alt >= DAY_MIN_ALT : alt <= NIGHT_MAX_ALT;
    }
    const h = new Date(ms).getHours() + new Date(ms).getMinutes() / 60;
    const daytime = h >= 6 && h < 18;
    return mode === "day" ? daytime : !daytime;
  }
  // Next instant at or after ms that satisfies the filter (scans forward in small steps, up to ~400 days).
  function nextAllowed(ms, mode) {
    if (frameAllowed(ms, mode)) return ms;
    const step = 4 * 60000;
    let t = ms;
    for (let i = 0; i < 400 * 360; i++) {
      t += step;
      if (frameAllowed(t, mode)) {
        // refine to ~1 minute
        let lo = t - step, hi = t;
        while (hi - lo > 60000) { const mid = (lo + hi) / 2; if (frameAllowed(mid, mode)) hi = mid; else lo = mid; }
        return hi;
      }
    }
    return ms;
  }
  function setTod(ms, h, m) { const d = new Date(ms); d.setHours(h, m, 0, 0); return d.getTime(); }
  function applyYearLapseSky() {
    if (!state.yearLapse) return;
    if (state.skyMode === "day") state.yearTod = { h: 12, m: 0, s: 0, ms: 0, zoned: sundialZoneActive() };
    else if (state.skyMode === "night") state.yearTod = { h: 23, m: 30, s: 0, ms: 0, zoned: sundialZoneActive() };
  }
  // Called each frame before drawing: while test playback runs, skip disallowed frames.
  function enforceSkyPlayback() {
    if (state.mode !== "test" || state.skyMode === "auto") return;
    if (state.yearLapse) { applyYearLapseSky(); return; }
    if (!state.playing) return;
    const ms = nowMs();
    if (!frameAllowed(ms, state.skyMode)) rebase(nextAllowed(ms, state.skyMode));
  }
  function setSkyMode(mode) {
    if (!["auto", "day", "night"].includes(mode)) return;
    state.skyMode = mode;
    if (state.mode !== "test") { syncTesterUI(); return; }
    const ms = nowMs();
    if (state.yearLapse) {
      if (mode === "auto") { /* keep current locked time of day */ }
      applyYearLapseSky();
      rebase(ms);
    } else if (mode !== "auto" && !frameAllowed(ms, mode)) {
      let target;
      if (mode === "night") {
        const t2330 = setTod(ms, 23, 30);
        target = (t2330 > ms && frameAllowed(t2330, "night")) ? t2330 : nextAllowed(ms, "night");
      } else {
        // next morning: first allowed instant, then one hour later (sun well up), else noon
        const first = nextAllowed(ms, "day");
        const plus1 = first + 3600000;
        target = frameAllowed(plus1, "day") ? plus1 : first;
      }
      rebase(target);
    } else {
      rebase(ms);
    }
    syncTesterUI();
    if (active) renderStep();
  }

  /* ---------------- render loop ---------------- */
  const readout = $("readout");
  function renderStep() {
    enforceSkyPlayback();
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
      let tt = t, dateText = t.dateLong;
      if (sundialZoneActive()) {
        const zp = window.SUNDIAL_ASTRO.partsForActiveZone(ms);
        tt = { h: zp.h, m: zp.m, s: zp.s };
        dateText = zonedDateLong(zp) + " \u00b7 " + zp.tzLabel;
      }
      if (state.fmt === "both") {
        p.textContent = t12(tt, true); s.textContent = t24(tt, true); s.hidden = false;
      } else if (state.fmt === "12") { p.textContent = t12(tt, true); s.hidden = true; }
      else { p.textContent = t24(tt, true); s.hidden = true; }
      readout.querySelector(".ro-date").textContent = dateText;
    }
    // tester live values
    if (!$("tester").hidden) syncTesterValues(t, ms);
  }
  function render() {
    renderStep();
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
    neon: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#03040a"/><rect x="12" y="18" width="136" height="64" fill="none" stroke="rgba(0,240,255,.5)"/><text x="80" y="60" text-anchor="middle" font-family="Orbitron, sans-serif" font-weight="800" font-size="30" fill="#e8feff" style="filter:drop-shadow(0 0 5px #00e5ff)">21:45</text><g fill="#00e5ff"><rect x="20" y="88" width="8" height="4"/><rect x="31" y="88" width="8" height="4"/><rect x="42" y="88" width="8" height="4"/></g><rect x="53" y="88" width="8" height="4" fill="#ff3fd1"/></svg>',
    soccer: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#070b09"/><defs><radialGradient id="scb" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#d9d9d4"/><stop offset="1" stop-color="#6f7278"/></radialGradient></defs><circle cx="83" cy="53" r="42" fill="#000" opacity=".45"/><circle cx="80" cy="50" r="42" fill="url(#scb)" stroke="#b9c0c8" stroke-width="2"/><polygon points="80,40 90,47 86,59 74,59 70,47" fill="#1e1f23"/><g stroke="#3a3c42" stroke-width="1.2" fill="none"><path d="M80 40 L80 24 M90 47 L106 40 M86 59 L96 74 M74 59 L64 74 M70 47 L54 40"/></g><polygon points="80,12 88,18 85,26 75,26 72,18" fill="#1e1f23" opacity=".8"/><g font-family="Archivo Black, sans-serif" font-size="9" text-anchor="middle" fill="#fff" stroke="#0b1024" stroke-width="1.6" paint-order="stroke"><text x="80" y="23">12</text><text x="108" y="53">3</text><text x="80" y="86">6</text><text x="52" y="53">9</text></g><line x1="80" y1="50" x2="66" y2="36" stroke="#e8ecf0" stroke-width="4"/><line x1="80" y1="50" x2="98" y2="34" stroke="#e8ecf0" stroke-width="3"/><line x1="80" y1="56" x2="80" y2="16" stroke="#d81f2a" stroke-width="1.2"/><circle cx="80" cy="50" r="3" fill="#c9a24a"/></svg>',
    volleyball: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#070a10"/><circle cx="80" cy="50" r="43" fill="#1f6f78" stroke="#c3cad2" stroke-width="3"/><polygon points="52,80 108,80 100,24 60,24" fill="#dca765"/><line x1="56" y1="52" x2="104" y2="52" stroke="#222" stroke-width="3"/><line x1="56" y1="50" x2="104" y2="50" stroke="#fff" stroke-width="1.5"/><circle cx="70" cy="66" r="4" fill="#f4503f"/><circle cx="92" cy="38" r="3.5" fill="#2456d6"/><circle cx="97" cy="60" r="3" fill="#fff" stroke="#1f5fd1"/><line x1="80" y1="50" x2="68" y2="36" stroke="#fff" stroke-width="4"/><line x1="80" y1="50" x2="98" y2="40" stroke="#fff" stroke-width="3"/><line x1="80" y1="56" x2="80" y2="86" stroke="#ff3b30" stroke-width="1.2"/></svg>',
    solarsystem: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#03040a"/><circle cx="80" cy="50" r="43" fill="#070b1c" stroke="#d4a94f" stroke-width="3"/><ellipse cx="80" cy="50" rx="34" ry="20" fill="none" stroke="#5a8cff" stroke-width="1"/><ellipse cx="80" cy="50" rx="24" ry="14" fill="none" stroke="#ffb464" stroke-width="1"/><ellipse cx="80" cy="50" rx="14" ry="8" fill="none" stroke="#50a0ff" stroke-width="1"/><circle cx="80" cy="50" r="6" fill="#ffc247"/><circle cx="104" cy="50" r="3.5" fill="#1f6bff"/><circle cx="58" cy="58" r="4.5" fill="#e0a050"/><circle cx="80" cy="30" r="3" fill="#e04a2a"/></svg>',
    tourbillon: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#0b0c10"/><circle cx="80" cy="50" r="44" fill="#1d1f24" stroke="#d9a488" stroke-width="3"/><circle cx="80" cy="50" r="37" fill="none" stroke="#6b7280" stroke-width="1"/><g fill="#1a1c22" stroke="#d4af6a" stroke-width="1.6"><circle cx="80" cy="27" r="9"/><circle cx="55" cy="50" r="9"/><circle cx="105" cy="50" r="9"/></g><circle cx="66" cy="68" r="7" fill="#12204d" stroke="#d9a488" stroke-width="1.4"/><circle cx="68" cy="66" r="2.6" fill="#f0cc6a"/><circle cx="80" cy="72" r="7" fill="none" stroke="#c9ced6" stroke-width="1.6"/><line x1="80" y1="50" x2="62" y2="36" stroke="#fbe9d6" stroke-width="4.5" stroke-linecap="round"/><line x1="80" y1="50" x2="106" y2="31" stroke="#fbe9d6" stroke-width="3.6" stroke-linecap="round"/><line x1="88" y1="58" x2="50" y2="88" stroke="#5d86ff" stroke-width="1.3"/><circle cx="80" cy="50" r="2.6" fill="#d91b5c"/></svg>',
    cricket: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#070b09"/><circle cx="80" cy="50" r="43" fill="#1b5e32" stroke="#c9a24a" stroke-width="3"/><ellipse cx="80" cy="50" rx="30" ry="18" fill="none" stroke="#f4f1e6" stroke-width="1.2"/><rect x="72" y="38" width="16" height="26" fill="#c8a36a"/><g fill="#1d4ed8"><circle cx="58" cy="40" r="3"/><circle cx="102" cy="42" r="3"/><circle cx="70" cy="62" r="2.6"/></g><g fill="#facc15"><circle cx="66" cy="36" r="2.6"/><circle cx="94" cy="58" r="2.6"/></g><line x1="80" y1="50" x2="66" y2="34" stroke="#fff" stroke-width="3"/><line x1="80" y1="50" x2="98" y2="36" stroke="#fff" stroke-width="2.4"/></svg>',
    moon: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#020306"/><circle cx="80" cy="50" r="44" fill="#010206" stroke="#c9cfd7" stroke-width="1.6"/><circle cx="22" cy="20" r="1" fill="#cfd6e4"/><circle cx="140" cy="80" r="1" fill="#cfd6e4"/><circle cx="136" cy="18" r="0.8" fill="#cfd6e4"/><defs><clipPath id="bmclip"><circle cx="80" cy="50" r="36"/></clipPath></defs><circle cx="80" cy="50" r="36" fill="#1a1c22"/><g clip-path="url(#bmclip)"><circle cx="80" cy="50" r="36" fill="#cfd1d4"/><path d="M80 14 A36 36 0 0 0 80 86 A20 36 0 0 1 80 14 Z" fill="#23252c"/><circle cx="92" cy="38" r="7" fill="#9a9da3"/><circle cx="100" cy="62" r="5" fill="#a4a7ad"/><circle cx="86" cy="70" r="3" fill="#aeb1b6"/></g><line x1="80" y1="50" x2="68" y2="36" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/><line x1="80" y1="50" x2="100" y2="32" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/><line x1="80" y1="56" x2="80" y2="14" stroke="#ff4b3a" stroke-width="1.2"/></svg>',
    terrarium: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#07110c"/><circle cx="80" cy="50" r="43" fill="#163224" stroke="#8fbf7a" stroke-width="3"/><ellipse cx="80" cy="28" rx="28" ry="8" fill="#d7f0c8" opacity=".35"/><circle cx="80" cy="46" r="10" fill="#3f7d3a"/><rect x="76" y="54" width="8" height="12" fill="#6b4a2b"/><circle cx="62" cy="58" r="7" fill="#2f6b32"/><circle cx="98" cy="56" r="8" fill="#4c8a3a"/><circle cx="70" cy="40" r="4" fill="#c2412d"/><circle cx="92" cy="38" r="3.5" fill="#e8c547"/><line x1="80" y1="50" x2="68" y2="36" stroke="#f8fafc" stroke-width="3"/><line x1="80" y1="50" x2="96" y2="34" stroke="#f8fafc" stroke-width="2.4"/></svg>',
    sundial: '<svg viewBox="0 0 160 100"><rect width="160" height="100" fill="#0b0c10"/><circle cx="80" cy="50" r="42" fill="#d9cca8" stroke="#c89e52" stroke-width="3"/><circle cx="80" cy="50" r="30" fill="#06070a" stroke="#b68d46" stroke-width="1.5"/><circle cx="80" cy="50" r="21" fill="none" stroke="rgba(218,174,80,.55)" stroke-width="1.2"/><line x1="80" y1="50" x2="100" y2="30" stroke="#cfa253" stroke-width="2.5" stroke-linecap="round"/><circle cx="80" cy="50" r="3" fill="#e6be6c"/><circle cx="96" cy="34" r="1.4" fill="#fff"/><circle cx="88" cy="42" r="1.1" fill="#fff"/><circle cx="78" cy="51" r="1.1" fill="#fff"/><circle cx="73" cy="57" r="1.2" fill="#fff"/></svg>',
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
    const cur = nowMsSafe();
    let d;
    if (sundialZoneActive()) {
      const A = window.SUNDIAL_ASTRO;
      const p = A.partsForActiveZone(cur);
      d = new Date(A.zonedTimeToMs(p.year, p.month, p.day, h, m, s, 0));
    } else {
      d = new Date(cur);
      d.setHours(h, m, s, 0);
    }
    if (state.yearLapse) state.yearTod = { h, m, s, ms: 0, zoned: sundialZoneActive() };
    enterTest(d.getTime());
  }
  function setTestDate(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || "");
    if (!m) return;
    const curMs = nowMsSafe();
    let next;
    if (sundialZoneActive()) {
      const p = window.SUNDIAL_ASTRO.partsForActiveZone(curMs);
      next = new Date(window.SUNDIAL_ASTRO.zonedTimeToMs(+m[1], +m[2], +m[3], p.h, p.m, p.s, p.ms));
    } else {
      const cur = new Date(curMs);
      next = new Date(cur.getTime());
      next.setFullYear(+m[1], +m[2] - 1, +m[3]);
      next.setHours(cur.getHours(), cur.getMinutes(), cur.getSeconds(), cur.getMilliseconds());
    }
    if (state.yearLapse) state.yearTod = captureTod(cur);
    enterTest(next.getTime());
  }
  function setYearLapse(on) {
    const ms = nowMsSafe();
    if (on) {
      if (state.mode !== "test") state.mode = "test";
      state.yearLapse = true;
      state.yearTod = captureTod(ms);
      applyYearLapseSky();
      state.playing = true;
      rebase(ms);
    } else if (state.yearLapse) {
      state.yearLapse = false;
      rebase(ms);
      state.yearTod = null;
    }
    syncTesterUI();
    if (active) renderStep();
  }
  function nudge(sec) {
    const ms = nowMsSafe();
    enterTest(ms + sec * 1000);
  }
  function syncTesterUI() {
    const isTest = state.mode === "test";
    document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String((b.dataset.mode === "test") === isTest)));
    $("testBadge").hidden = !isTest;
    $("testBadgeText").textContent = isTest
      ? (!state.playing ? "TEST · PAUSED" : state.yearLapse ? "TEST · YEAR" : "TEST · " + speedLabel(state.speed))
      : "TEST";
    const yb = $("yearLapseBtn");
    if (yb) {
      yb.textContent = state.yearLapse ? "Stop Year" : "Year Lapse";
      yb.setAttribute("aria-pressed", String(!!state.yearLapse));
    }
    $("playBtn").textContent = state.playing ? "❚❚ Pause" : "▶ Play";
    document.querySelectorAll("#speedSeg button").forEach((b) => b.setAttribute("aria-checked", String(!state.yearLapse && +b.dataset.speed === state.speed)));
    document.querySelectorAll("#skySeg button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.sky === state.skyMode)));
  }
  let lastInputSync = "";
  function syncTesterValues(t, ms) {
    if (sundialZoneActive()) {
      const zp = window.SUNDIAL_ASTRO.partsForActiveZone(ms);
      t = Object.assign({}, t, { h: zp.h, m: zp.m, s: zp.s });
      const dateEl0 = $("dateIn");
      if (dateEl0 && document.activeElement !== dateEl0) {
        const dv0 = zp.year + "-" + pad(zp.month) + "-" + pad(zp.day);
        if (dateEl0.value !== dv0) dateEl0.value = dv0;
      }
    }
    $("outH").textContent = pad(t.h); $("outM").textContent = pad(t.m); $("outS").textContent = pad(t.s);
    if (document.activeElement !== $("slH")) $("slH").value = t.h;
    if (document.activeElement !== $("slM")) $("slM").value = t.m;
    if (document.activeElement !== $("slS")) $("slS").value = t.s;
    const v = pad(t.h) + ":" + pad(t.m) + ":" + pad(t.s);
    $("testerNow").textContent = v + (state.mode === "test" ? "" : " live");
    if (document.activeElement !== $("timeInput") && v !== lastInputSync) { $("timeInput").value = v; lastInputSync = v; }
    const dateEl = $("dateIn");
    if (dateEl && document.activeElement !== dateEl && !sundialZoneActive()) {
      const dv = t.date.getFullYear() + "-" + pad(t.date.getMonth() + 1) + "-" + pad(t.date.getDate());
      if (dateEl.value !== dv) dateEl.value = dv;
    }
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
    state.yearLapse = false;
    state.yearTod = null;
    state.speed = +b.dataset.speed;
    rebase(ms);
    syncTesterUI();
  });
  $("dateIn").addEventListener("change", () => setTestDate($("dateIn").value));
  $("yearLapseBtn").addEventListener("click", () => setYearLapse(!state.yearLapse));
  $("skySeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sky]"); if (!b) return;
    if (state.mode !== "test") { state.mode = "test"; }
    setSkyMode(b.dataset.sky);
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
    if (e.target.closest("button, input, select, label, .sd-footer")) return;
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
    if (e.target.matches && e.target.matches("input, select, textarea")) return;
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
    setSpeed(x) { const ms = nowMsSafe(); if (state.mode !== "test") state.mode = "test"; state.yearLapse = false; state.yearTod = null; state.speed = x; rebase(ms); syncTesterUI(); },
    setTestDate, setYearLapse, setSkyMode,
    hms: () => hms(nowMs()),
  };

  /* ---------------- service worker ---------------- */
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    // Reload once when an updated worker takes control, so an open page does not keep the old cached build.
    const hadController = !!navigator.serviceWorker.controller;
    let reloadingForUpdate = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || reloadingForUpdate) return;
      reloadingForUpdate = true;
      window.location.reload();
    });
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
