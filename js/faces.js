/* Clock Studio faces. Each face: {id, name, kind: 'analog'|'digital', bg, readout(bool), mount(host), update(t, ctx), unmount?()} */
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const pad = (n) => String(n).padStart(2, "0");
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (cx, cy, r, deg) => [cx + r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
  const f2 = (n) => Math.round(n * 100) / 100;

  function el(tag, attrs, parent, html) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function setText(node, txt) { if (node && node.textContent !== txt) node.textContent = txt; }

  /* Observe host size; cb(w, h) */
  function observe(host, cb) {
    const run = () => { const r = host.getBoundingClientRect(); if (r.width > 0 && r.height > 0) cb(r.width, r.height); };
    const ro = new ResizeObserver(run);
    ro.observe(host);
    run();
    return ro;
  }

  /* Build an SVG that contains a square 0..1000 dial (analog faces) — the SVG fills the host. */
  function dialSvg(host) {
    const s = svg("svg", { class: "fit", viewBox: "0 0 1000 1000", preserveAspectRatio: "xMidYMid meet" }, host);
    return s;
  }

  /* Format helpers. ctx: {fmt: 'both'|'12'|'24', primary: '12'|'24'} */
  function t12(t, secs) { return (t.h % 12 || 12) + ":" + pad(t.m) + (secs ? ":" + pad(t.s) : "") + " " + (t.h < 12 ? "AM" : "PM"); }
  function t24(t, secs) { return pad(t.h) + ":" + pad(t.m) + (secs ? ":" + pad(t.s) : ""); }

  /* =====================================================================
     Fixed-light-source depth (3D hand shadows)
     The light is fixed in dial space (upper-left), so every shadow falls toward the lower-right
     (~133° clockwise from 12) no matter which way a hand points. Each shadow filter therefore
     sits on an UNROTATED wrapper <g> around the rotated hand; putting it on the rotated element
     would spin the shadow with the hand. filterUnits="userSpaceOnUse" spans the whole dial so
     nothing is clipped. Shadow offset/blur grow with the hand's height in the horological stack:
     hour (lowest) < minute < second (highest, floats highest above the dial).
     ===================================================================== */
  const LIGHT_DX = 0.7314, LIGHT_DY = 0.6820; // unit vector toward lower-right (133°)
  function shadowFilter(defs, id, o) {
    const f = svg("filter", { id, filterUnits: "userSpaceOnUse", x: -400, y: -400, width: 1800, height: 1800, "color-interpolation-filters": "sRGB" }, defs);
    const d = o.dist || 0;
    svg("feDropShadow", { dx: f2(d * LIGHT_DX), dy: f2(d * LIGHT_DY), stdDeviation: o.blur || 0, "flood-color": o.color || "#000", "flood-opacity": o.opacity == null ? 0.3 : o.opacity, result: "sh" }, f);
    if (o.rim) {
      // subtle bevel: the hand's upper-left edge catches the light (rim = alpha minus alpha shifted toward lower-right)
      svg("feOffset", { in: "SourceAlpha", dx: f2(o.rim.w * LIGHT_DX), dy: f2(o.rim.w * LIGHT_DY), result: "rimOff" }, f);
      svg("feComposite", { in: "SourceAlpha", in2: "rimOff", operator: "out", result: "rimA" }, f);
      svg("feFlood", { "flood-color": o.rim.color || "#fff", "flood-opacity": o.rim.opacity, result: "rimC" }, f);
      svg("feComposite", { in: "rimC", in2: "rimA", operator: "in", result: "rim" }, f);
      const m = svg("feMerge", {}, f);
      svg("feMergeNode", { in: "sh" }, m); svg("feMergeNode", { in: "SourceGraphic" }, m); svg("feMergeNode", { in: "rim" }, m);
    }
    return f;
  }
  /* Recessed-dial shading: inner shadow from the bezel on the upper-left inside edge and a faint
     reflected light on the lower-right inside edge, so the dial reads as set into its case. */
  function recessFilter(defs, id, o) {
    const f = svg("filter", { id, filterUnits: "userSpaceOnUse", x: -400, y: -400, width: 1800, height: 1800, "color-interpolation-filters": "sRGB" }, defs);
    const edge = (dx, dy, color, op, tag) => {
      svg("feOffset", { in: "SourceAlpha", dx: f2(dx * LIGHT_DX), dy: f2(dy * LIGHT_DY), result: tag + "o" }, f);
      svg("feComposite", { in: "SourceAlpha", in2: tag + "o", operator: "out", result: tag + "a" }, f);
      svg("feGaussianBlur", { in: tag + "a", stdDeviation: o.blur, result: tag + "b" }, f);
      svg("feComposite", { in: tag + "b", in2: "SourceAlpha", operator: "in", result: tag + "c" }, f);
      svg("feFlood", { "flood-color": color, "flood-opacity": op, result: tag + "f" }, f);
      svg("feComposite", { in: tag + "f", in2: tag + "c", operator: "in", result: tag }, f);
    };
    edge(o.dist, o.dist, "#000", o.dark, "dk");          // shadow cast by upper-left bezel onto dial
    edge(-o.dist * 0.7, -o.dist * 0.7, o.lightColor || "#fff", o.light, "lt"); // faint bounce on lower-right
    const m = svg("feMerge", {}, f);
    svg("feMergeNode", { in: "SourceGraphic" }, m); svg("feMergeNode", { in: "dk" }, m); svg("feMergeNode", { in: "lt" }, m);
    return f;
  }
  /* Unrotated wrapper that carries a fixed-direction shadow filter. */
  function shadowWrap(parent, id) { return svg("g", { class: "shadow-wrap", filter: "url(#" + id + ")" }, parent); }

  /* =====================================================================
     1. SWISS RAILWAY
     ===================================================================== */
  const swiss = {
    id: "swiss", name: "Swiss Railway", kind: "analog", bg: "#e9e7e2", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const defs = svg("defs", {}, s);
      shadowFilter(defs, "swShH", { dist: 6, blur: 2.6, opacity: 0.30 });
      shadowFilter(defs, "swShM", { dist: 11, blur: 4.6, opacity: 0.26 });
      shadowFilter(defs, "swShS", { dist: 22, blur: 8.5, opacity: 0.22 });
      shadowFilter(defs, "swShCap", { dist: 3.5, blur: 2, opacity: 0.38 });
      recessFilter(defs, "swRecess", { dist: 14, blur: 9, dark: 0.16, light: 0.55 });
      svg("circle", { cx: 500, cy: 500, r: 492, fill: "#fbfbf9", filter: "url(#swRecess)" }, s);
      svg("circle", { cx: 500, cy: 500, r: 492, fill: "none", stroke: "#d5d3ce", "stroke-width": 3 }, s);
      for (let i = 0; i < 60; i++) {
        const hour = i % 5 === 0;
        const [x1, y1] = pt(500, 500, hour ? 352 : 392, i * 6);
        const [x2, y2] = pt(500, 500, 440, i * 6);
        svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "#111", "stroke-width": hour ? 30 : 9, "stroke-linecap": "butt" }, s);
      }
      // hands
      this.hh = svg("rect", { x: 500 - 21, y: 500 - 270, width: 42, height: 270 + 70, fill: "#111" }, shadowWrap(s, "swShH"));
      this.mh = svg("rect", { x: 500 - 21, y: 500 - 405, width: 42, height: 405 + 90, fill: "#111" }, shadowWrap(s, "swShM"));
      const g = svg("g", {}, shadowWrap(s, "swShS")); this.sh = g;
      svg("line", { x1: 500, y1: 500 + 120, x2: 500, y2: 500 - 330, stroke: "#e2231a", "stroke-width": 11 }, g);
      svg("circle", { cx: 500, cy: 500 - 352, r: 36, fill: "#e2231a" }, g);
      svg("circle", { cx: 500, cy: 500 - 440, r: 0, fill: "none" }, g);
      const capW = shadowWrap(s, "swShCap");
      svg("circle", { cx: 500, cy: 500, r: 14, fill: "#e2231a" }, capW);
      svg("circle", { cx: 497.5, cy: 497.5, r: 5, fill: "#ff8a80", opacity: .55 }, capW);
    },
    update(t) {
      const sec = t.s + t.ms / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      this.hh.setAttribute("transform", "rotate(" + f2(hr * 30) + " 500 500)");
      this.mh.setAttribute("transform", "rotate(" + f2(min * 6) + " 500 500)");
      this.sh.setAttribute("transform", "rotate(" + f2(sec * 6) + " 500 500)");
    },
  };

  /* =====================================================================
     2. BAUHAUS MINIMAL
     ===================================================================== */
  const bauhaus = {
    id: "bauhaus", name: "Bauhaus Minimal", kind: "analog", bg: "#f1ece1", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const defs = svg("defs", {}, s);
      shadowFilter(defs, "bhShH", { dist: 6, blur: 2.6, opacity: 0.28 });
      shadowFilter(defs, "bhShM", { dist: 11, blur: 4.6, opacity: 0.25 });
      shadowFilter(defs, "bhShS", { dist: 22, blur: 8.5, opacity: 0.21 });
      shadowFilter(defs, "bhShCap", { dist: 3.5, blur: 2, opacity: 0.34 });
      recessFilter(defs, "bhRecess", { dist: 14, blur: 9, dark: 0.14, light: 0.5 });
      // geometric composition blocks
      svg("circle", { cx: 500, cy: 500, r: 470, fill: "#f7f3ea", filter: "url(#bhRecess)" }, s);
      svg("circle", { cx: 500, cy: 500, r: 470, fill: "none", stroke: "#1b1b1b", "stroke-width": 6 }, s);
      svg("circle", { cx: 500, cy: 500, r: 300, fill: "none", stroke: "#1b1b1b", "stroke-width": 2, opacity: .25 }, s);
      for (let i = 0; i < 12; i++) {
        const [x, y] = pt(500, 500, 410, i * 30);
        if (i % 3 === 0) svg("circle", { cx: f2(x), cy: f2(y), r: 26, fill: ["#d7261e", "#f2b705", "#1f4fa3", "#1b1b1b"][i / 3] }, s);
        else svg("circle", { cx: f2(x), cy: f2(y), r: 11, fill: "#1b1b1b" }, s);
      }
      // numerals at 12/3/6/9 in geometric type
      [[12, "12"], [3, "3"], [6, "6"], [9, "9"]].forEach(([n, txt]) => {
        const [x, y] = pt(500, 500, 330, n * 30);
        const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 800, "font-size": 64, fill: "#1b1b1b" }, s);
        tx.textContent = txt;
      });
      this.hh = svg("rect", { x: 500 - 17, y: 500 - 240, width: 34, height: 240 + 60, rx: 17, fill: "#1f4fa3" }, shadowWrap(s, "bhShH"));
      this.mh = svg("rect", { x: 500 - 11, y: 500 - 360, width: 22, height: 360 + 70, rx: 11, fill: "#1b1b1b" }, shadowWrap(s, "bhShM"));
      this.sh = svg("line", { x1: 500, y1: 500 + 110, x2: 500, y2: 500 - 430, stroke: "#d7261e", "stroke-width": 5 }, shadowWrap(s, "bhShS"));
      const capW = shadowWrap(s, "bhShCap");
      svg("circle", { cx: 500, cy: 500, r: 22, fill: "#f2b705", stroke: "#1b1b1b", "stroke-width": 5 }, capW);
      svg("circle", { cx: 494, cy: 494, r: 6, fill: "#fff3b0", opacity: .7 }, capW);
    },
    update(t) {
      const sec = t.s + t.ms / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      this.hh.setAttribute("transform", "rotate(" + f2(hr * 30) + " 500 500)");
      this.mh.setAttribute("transform", "rotate(" + f2(min * 6) + " 500 500)");
      this.sh.setAttribute("transform", "rotate(" + f2(sec * 6) + " 500 500)");
    },
  };

  /* =====================================================================
     3. PILOT CHRONOGRAPH
     ===================================================================== */
  const pilot = {
    id: "pilot", name: "Pilot Chronograph", kind: "analog", bg: "#0a0c0f", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const defs = svg("defs", {}, s);
      const rg = svg("radialGradient", { id: "pilotDial", cx: "50%", cy: "45%", r: "60%" }, defs);
      svg("stop", { offset: "0", "stop-color": "#1a1e24" }, rg);
      svg("stop", { offset: "1", "stop-color": "#07080a" }, rg);
      // dark dial: deeper shadows plus a faint lit rim on each hand's upper-left edge for 3D separation
      shadowFilter(defs, "plShH", { dist: 6, blur: 2.6, opacity: 0.85, rim: { w: 2.2, color: "#ffffff", opacity: 0.55 } });
      shadowFilter(defs, "plShM", { dist: 11, blur: 4.6, opacity: 0.8, rim: { w: 2.2, color: "#ffffff", opacity: 0.55 } });
      shadowFilter(defs, "plShS", { dist: 22, blur: 8.5, opacity: 0.7, rim: { w: 1.4, color: "#ffb199", opacity: 0.6 } });
      shadowFilter(defs, "plShSub", { dist: 4, blur: 2, opacity: 0.8, rim: { w: 1.2, color: "#ffb199", opacity: 0.55 } });
      shadowFilter(defs, "plShCap", { dist: 3.5, blur: 2, opacity: 0.85 });
      recessFilter(defs, "plRecess", { dist: 16, blur: 11, dark: 0.75, light: 0.07 });
      svg("circle", { cx: 500, cy: 500, r: 494, fill: "#2a2e35" }, s);
      svg("circle", { cx: 500, cy: 500, r: 478, fill: "url(#pilotDial)", filter: "url(#plRecess)" }, s);
      svg("circle", { cx: 500, cy: 500, r: 478, fill: "none", stroke: "#3b414a", "stroke-width": 3 }, s);
      const LUME = "#cfeecb";
      for (let i = 0; i < 60; i++) {
        const a = i * 6;
        if (i % 5 === 0) {
          const [x1, y1] = pt(500, 500, 392, a), [x2, y2] = pt(500, 500, 452, a);
          svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "#e9eef2", "stroke-width": 16 }, s);
          const [x3, y3] = pt(500, 500, 398, a), [x4, y4] = pt(500, 500, 446, a);
          svg("line", { x1: f2(x3), y1: f2(y3), x2: f2(x4), y2: f2(y4), stroke: LUME, "stroke-width": 8 }, s);
        } else {
          const [x1, y1] = pt(500, 500, 432, a), [x2, y2] = pt(500, 500, 452, a);
          svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "#c9d0d6", "stroke-width": 4 }, s);
        }
      }
      // triangle at 12
      svg("polygon", { points: "470,66 530,66 500,118", fill: LUME, stroke: "#e9eef2", "stroke-width": 4 }, s);
      for (let n = 1; n <= 12; n++) {
        if (n === 12) continue;
        const [x, y] = pt(500, 500, 340, n * 30);
        const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 700, "font-size": 78, fill: LUME, stroke: "#e9eef2", "stroke-width": 1.5 }, s);
        tx.textContent = String(n);
      }
      // 24h subdial at 6
      const sc = [500, 672], sr = 118;
      svg("circle", { cx: sc[0], cy: sc[1], r: sr, fill: "#0d1014", filter: "url(#plRecess)" }, s);
      svg("circle", { cx: sc[0], cy: sc[1], r: sr, fill: "none", stroke: "#4a515b", "stroke-width": 3 }, s);
      for (let i = 0; i < 24; i++) {
        const [x1, y1] = pt(sc[0], sc[1], i % 6 === 0 ? sr - 22 : sr - 12, i * 15);
        const [x2, y2] = pt(sc[0], sc[1], sr - 4, i * 15);
        svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "#c9d0d6", "stroke-width": i % 6 === 0 ? 4 : 2 }, s);
      }
      [0, 6, 12, 18].forEach((n) => {
        const [x, y] = pt(sc[0], sc[1], sr - 40, n * 15);
        const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 600, "font-size": 24, fill: "#c9d0d6" }, s);
        tx.textContent = pad(n);
      });
      this.sub = svg("line", { x1: sc[0], y1: sc[1] + 16, x2: sc[0], y2: sc[1] - sr + 26, stroke: "#ff5a36", "stroke-width": 5 }, shadowWrap(s, "plShSub"));
      svg("circle", { cx: sc[0], cy: sc[1], r: 7, fill: "#ff5a36" }, shadowWrap(s, "plShCap"));
      const brand = svg("text", { x: 500, y: 318, "text-anchor": "middle", "font-family": "Inter, sans-serif", "font-weight": 700, "font-size": 30, fill: "#c9d0d6", "letter-spacing": 8 }, s);
      brand.textContent = "CHRONOGRAPH";
      // hands: sword hands with lume
      this.hh = svg("polygon", { points: "500,215 520,300 512,560 488,560 480,300", fill: LUME, stroke: "#e9eef2", "stroke-width": 5, "stroke-linejoin": "round" }, shadowWrap(s, "plShH"));
      this.mh = svg("polygon", { points: "500,95 516,200 510,565 490,565 484,200", fill: LUME, stroke: "#e9eef2", "stroke-width": 5, "stroke-linejoin": "round" }, shadowWrap(s, "plShM"));
      const g = svg("g", {}, shadowWrap(s, "plShS")); this.sh = g;
      svg("line", { x1: 500, y1: 500 + 120, x2: 500, y2: 500 - 440, stroke: "#ff5a36", "stroke-width": 4 }, g);
      svg("circle", { cx: 500, cy: 500 + 90, r: 14, fill: "none", stroke: "#ff5a36", "stroke-width": 4 }, g);
      const capW = shadowWrap(s, "plShCap");
      svg("circle", { cx: 500, cy: 500, r: 12, fill: "#e9eef2" }, capW);
      svg("circle", { cx: 497, cy: 497, r: 4.5, fill: "#ffffff", opacity: .9 }, capW);
    },
    update(t) {
      const sec = t.s + t.ms / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      this.hh.setAttribute("transform", "rotate(" + f2(hr * 30) + " 500 500)");
      this.mh.setAttribute("transform", "rotate(" + f2(min * 6) + " 500 500)");
      this.sh.setAttribute("transform", "rotate(" + f2(sec * 6) + " 500 500)");
      const h24 = t.h + min / 60;
      this.sub.setAttribute("transform", "rotate(" + f2(h24 * 15) + " 500 672)");
    },
  };

  /* =====================================================================
     4. FLIP CLOCK
     ===================================================================== */
  function flipDigit(parent) {
    const d = el("div", { class: "flip-digit" }, parent);
    const top = el("div", { class: "fd-half top" }, d); const topS = el("span", {}, top, "0");
    const bot = el("div", { class: "fd-half bottom" }, d); const botS = el("span", {}, bot, "0");
    const fTop = el("div", { class: "fd-flap top" }, d); const fTopS = el("span", {}, fTop, "0");
    const fBot = el("div", { class: "fd-flap bottom" }, d); const fBotS = el("span", {}, fBot, "0");
    return { d, topS, botS, fTopS, fBotS, cur: null, timer: 0 };
  }
  function flipSet(fd, v, animate, dur) {
    if (fd.cur === v) {
      // make sure a previously interrupted flip left no stale half behind
      if (!fd.d.classList.contains("flipping") && fd.botS.textContent !== v) fd.botS.textContent = fd.topS.textContent = v;
      return;
    }
    const prev = fd.cur;
    fd.cur = v;
    clearTimeout(fd.timer);
    fd.d.classList.remove("flipping");
    fd.botS.textContent = prev; // settle any interrupted flip before starting the next
    if (prev == null || !animate) {
      fd.topS.textContent = fd.botS.textContent = v;
      return;
    }
    // static top already shows new value; static bottom still shows old until the flap lands
    fd.topS.textContent = v;
    fd.botS.textContent = prev;
    fd.fTopS.textContent = prev;
    fd.fBotS.textContent = v;
    fd.d.style.setProperty("--flipdur", dur + "s");
    void fd.d.offsetWidth;
    fd.d.classList.add("flipping");
    fd.timer = setTimeout(() => { fd.botS.textContent = v; fd.d.classList.remove("flipping"); }, dur * 2000 + 30);
  }

  function sizeFlip(host, wrap, groups, hasAmpm, rows) {
    return observe(host, (w, h) => {
      // groups: number of 2-digit groups; separators
      const seps = groups - 1;
      const ratio = 0.74; // card width / height
      const unitsW = groups * 2 + groups * 0.05 + seps * 0.46 + (hasAmpm ? 0.75 : 0);
      const byW = (w * 0.96) / (unitsW * ratio);
      const byH = (h * 0.86) / (rows * 1.32);
      const ch = Math.max(40, Math.min(byW, byH));
      wrap.style.setProperty("--ch", ch + "px");
      wrap.style.setProperty("--cw", ch * ratio + "px");
    });
  }

  const flip = {
    id: "flip", name: "Flip Clock", kind: "digital", bg: "#141416", readout: false,
    mount(host) {
      const wrap = el("div", { class: "flip-wrap" }, host); this.wrap = wrap;
      const row = el("div", { class: "flip-row" }, wrap);
      this.digits = [];
      const grp = () => { const g = el("div", { class: "flip-group" }, row); this.digits.push(flipDigit(g), flipDigit(g)); };
      const colon = () => { const c = el("div", { class: "flip-colon" }, row); el("i", {}, c); el("i", {}, c); };
      grp(); colon(); grp(); colon(); grp();
      this.ampm = el("div", { class: "flip-ampm" }, row, "AM");
      this.comp = el("div", { class: "flip-companion" }, wrap);
      this.date = el("div", { class: "flip-date" }, wrap);
      this.lastKey = null; this.lastWall = 0;
      this.ro = null;
    },
    update(t, ctx) {
      const showAmpm = ctx.primary === "12";
      if (this.showAmpm !== showAmpm || !this.ro) {
        this.showAmpm = showAmpm;
        if (this.ro) this.ro.disconnect();
        this.ro = sizeFlip(this.wrap.parentElement, this.wrap, 3, showAmpm, ctx.fmt === "both" ? 1.5 : 1.3);
      }
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      const str = hh + pad(t.m) + pad(t.s);
      const key = ctx.primary;
      const animate = this.lastKey === key;
      // speed-aware flip duration
      const now = performance.now();
      const dt = now - this.lastWall; this.lastWall = now;
      const dur = dt < 400 ? Math.max(0.05, dt / 2200) : 0.26;
      for (let i = 0; i < 6; i++) flipSet(this.digits[i], str[i], animate, dur);
      this.lastKey = key;
      this.ampm.hidden = !showAmpm;
      setText(this.ampm, t.h < 12 ? "AM" : "PM");
      this.comp.hidden = ctx.fmt !== "both";
      if (ctx.fmt === "both") this.comp.innerHTML = ctx.primary === "12"
        ? "24H <b>" + t24(t, true) + "</b>"
        : "12H <b>" + t12(t, true) + "</b>";
      setText(this.date, t.dateLong);
    },
    unmount() { if (this.ro) this.ro.disconnect(); this.digits.forEach((d) => clearTimeout(d.timer)); },
  };

  /* =====================================================================
     5. NIXIE TUBE
     ===================================================================== */
  function nixieTube(parent) {
    const tube = el("div", { class: "nixie-tube" }, parent);
    el("div", { class: "nixie-mesh" }, tube);
    const stack = el("div", { class: "nixie-stack" }, tube);
    const spans = [];
    for (let i = 0; i < 10; i++) spans.push(el("span", {}, stack, String(i)));
    return { spans, cur: -1 };
  }
  function nixieSet(tb, v) {
    if (tb.cur === v) return;
    if (tb.cur >= 0) tb.spans[tb.cur].classList.remove("on");
    tb.spans[v].classList.add("on");
    tb.cur = v;
  }
  const nixie = {
    id: "nixie", name: "Nixie Tube", kind: "digital", bg: "#0c0806", readout: false,
    mount(host) {
      const wrap = el("div", { class: "nixie-wrap" }, host); this.wrap = wrap;
      const row = el("div", { class: "nixie-row" }, wrap);
      this.tubes = [];
      const grp = () => { this.tubes.push(nixieTube(row), nixieTube(row)); };
      const colon = () => { const c = el("div", { class: "nixie-colon" }, row); el("i", {}, c); el("i", {}, c); };
      grp(); colon(); grp(); colon(); grp();
      this.ampm = el("div", { class: "nixie-ampm" }, row, "AM");
      this.comp = el("div", { class: "nixie-companion" }, wrap);
      this.ro = observe(host, (w, h) => {
        const ratio = 0.56;
        const units = 6 + 2 * 0.3 + (this.showAmpm ? 0.9 : 0);
        const byW = (w * 0.95) / (units * ratio) * ratio; // tube width
        const tw = Math.min((w * 0.95) / (units + 0.5), h * 0.72 * ratio);
        wrap.style.setProperty("--tw", tw + "px");
        wrap.style.setProperty("--th", tw / ratio + "px");
      });
    },
    update(t, ctx) {
      const showAmpm = ctx.primary === "12";
      if (this.showAmpm !== showAmpm) { this.showAmpm = showAmpm; window.dispatchEvent(new Event("resize")); }
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      const str = hh + pad(t.m) + pad(t.s);
      for (let i = 0; i < 6; i++) nixieSet(this.tubes[i], +str[i]);
      this.ampm.hidden = !showAmpm;
      setText(this.ampm, t.h < 12 ? "AM" : "PM");
      this.comp.hidden = ctx.fmt !== "both";
      if (ctx.fmt === "both") this.comp.innerHTML = ctx.primary === "12"
        ? "<small>24 HOUR</small>" + t24(t, true)
        : "<small>12 HOUR</small>" + t12(t, true);
    },
    unmount() { this.ro.disconnect(); },
  };

  /* =====================================================================
     6. RETRO LED (7-segment)
     ===================================================================== */
  const SEG = { // a b c d e f g
    0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg",
  };
  function segDigitSvg(parent, narrow) {
    // viewBox 0 0 100 180 ; segments as hexagon polygons
    const s = svg("svg", { class: "led-digit" + (narrow ? " narrow" : ""), viewBox: narrow ? "30 0 40 180" : "0 0 100 180" }, parent);
    const T = 15; // thickness
    const horiz = (y) => [[14, y], [14 + T / 2, y - T / 2], [86 - T / 2, y - T / 2], [86, y], [86 - T / 2, y + T / 2], [14 + T / 2, y + T / 2]];
    const vert = (x, y1, y2) => [[x, y1], [x + T / 2, y1 + T / 2], [x + T / 2, y2 - T / 2], [x, y2], [x - T / 2, y2 - T / 2], [x - T / 2, y1 + T / 2]];
    const shapes = {
      a: horiz(12), g: horiz(90), d: horiz(168),
      f: vert(12, 16, 86), b: vert(88, 16, 86),
      e: vert(12, 94, 164), c: vert(88, 94, 164),
    };
    const polys = {};
    for (const k in shapes) {
      // slight italic slant
      const pts = shapes[k].map(([x, y]) => f2(x + (180 - y) * 0.08) + "," + y).join(" ");
      polys[k] = svg("polygon", { points: pts }, s);
    }
    return { s, polys, cur: null };
  }
  function segSet(dg, ch, on, off) {
    if (dg.cur === ch) return;
    dg.cur = ch;
    const lit = ch == null ? "" : SEG[ch] || "";
    for (const k in dg.polys) {
      const isOn = lit.includes(k);
      dg.polys[k].setAttribute("fill", isOn ? on : off);
      if (isOn) dg.polys[k].setAttribute("filter", "url(#ledGlow)"); else dg.polys[k].removeAttribute("filter");
    }
  }
  const led = {
    id: "led", name: "Retro LED", kind: "digital", bg: "#050607", readout: false,
    mount(host) {
      const wrap = el("div", { class: "led-wrap" }, host); this.wrap = wrap;
      const panel = el("div", { class: "led-panel" }, wrap);
      const defsHost = svg("svg", { width: 0, height: 0, style: "position:absolute" }, wrap);
      const defs = svg("defs", {}, defsHost);
      const flt = svg("filter", { id: "ledGlow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
      svg("feGaussianBlur", { stdDeviation: 3.2, result: "b" }, flt);
      const merge = svg("feMerge", {}, flt);
      svg("feMergeNode", { in: "b" }, merge); svg("feMergeNode", { in: "SourceGraphic" }, merge);
      const row = el("div", { class: "led-row" }, panel);
      this.digits = [];
      const grp = () => { this.digits.push(segDigitSvg(row), segDigitSvg(row)); };
      const colon = () => { const c = el("div", { class: "led-colon" }, row); el("i", {}, c); el("i", {}, c); this.colons = (this.colons || []).concat(c); };
      grp(); colon(); grp(); colon(); grp();
      const ap = el("div", { class: "led-ampm" }, row); this.apA = el("span", {}, ap, "AM"); this.apP = el("span", {}, ap, "PM"); this.ampm = ap;
      this.comp = el("div", { class: "led-companion" }, wrap);
      this.date = el("div", { class: "led-date" }, wrap);
      this.ro = observe(host, (w, h) => {
        const ratio = 100 / 180;
        const units = 6 + 2 * 0.44 + (this.showAmpm ? 0.9 : 0);
        const dw = Math.min((w * 0.9) / (units + 1.2), h * 0.66 * ratio);
        wrap.style.setProperty("--dw", dw + "px");
        wrap.style.setProperty("--dh", dw / ratio + "px");
      });
    },
    update(t, ctx) {
      const showAmpm = ctx.primary === "12";
      if (this.showAmpm !== showAmpm) { this.showAmpm = showAmpm; }
      const on = "#ff3b2f", off = "rgba(255, 70, 50, 0.07)";
      this.wrap.style.setProperty("--led-on", on); this.wrap.style.setProperty("--led-off", off);
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      const str = hh + pad(t.m) + pad(t.s);
      for (let i = 0; i < 6; i++) segSet(this.digits[i], str[i], on, off);
      // leading zero ghosted in 12h mode
      if (ctx.primary === "12" && str[0] === "0") { segSet(this.digits[0], " ", on, off); }
      this.ampm.hidden = !showAmpm;
      this.apA.classList.toggle("on", t.h < 12); this.apP.classList.toggle("on", t.h >= 12);
      this.comp.hidden = ctx.fmt !== "both";
      if (ctx.fmt === "both") this.comp.innerHTML = ctx.primary === "12"
        ? "<small>24H</small>" + t24(t, true)
        : "<small>12H</small>" + t12(t, true);
      setText(this.date, t.dateLong);
    },
    unmount() { this.ro.disconnect(); },
  };

  /* =====================================================================
     7. EDITORIAL BIG TYPE
     ===================================================================== */
  const editorial = {
    id: "editorial", name: "Editorial Big Type", kind: "digital", bg: "#f4f0e6", readout: false,
    mount(host) {
      const wrap = el("div", { class: "ed-wrap" }, host); this.wrap = wrap;
      this.lines = [];
      this.ro = observe(host, () => this.layout());
      this.sig = "";
    },
    build(portrait, ctx) {
      const wrap = this.wrap; wrap.innerHTML = ""; this.lines = [];
      const mkLine = () => { const l = el("div", { class: "ed-line" }, wrap); this.lines.push(l); return l; };
      if (portrait) {
        this.hEl = el("span", { class: "ed-num" }, mkLine(), "10");
        const l2 = mkLine();
        this.mEl = el("span", { class: "ed-num" }, l2, "08");
        const meta = el("div", { class: "ed-meta" }, l2);
        this.apEl = el("div", { class: "ed-ampm" }, meta, "AM");
        this.sEl = el("div", { class: "ed-secs" }, meta, "30");
      } else {
        const l = mkLine();
        this.tEl = el("span", { class: "ed-num" }, l, "10:08");
        const meta = el("div", { class: "ed-meta" }, l);
        this.apEl = el("div", { class: "ed-ampm" }, meta, "AM");
        this.sEl = el("div", { class: "ed-secs" }, meta, "30");
      }
      const bar = el("div", { class: "ed-bar" }, wrap); this.bar = el("i", {}, bar);
      this.comp = el("div", { class: "ed-companion" }, wrap);
      this.compL = el("span", { class: "lbl" }, this.comp, "");
      this.compV = el("span", { class: "val" }, this.comp, "");
      this.foot = el("div", { class: "ed-footer" }, wrap);
      this.footD = el("span", {}, this.foot, "");
      this.footF = el("span", {}, this.foot, "");
    },
    layout() {
      if (!this.last) return;
      this.sig = ""; // force rebuild sizing
      this.update(this.last.t, this.last.ctx, true);
    },
    fit(node, targetW, maxH) {
      // scale font-size so the text width == targetW, capped by maxH
      node.style.fontSize = "100px";
      const w = node.getBoundingClientRect().width || 1;
      let size = 100 * targetW / w;
      node.style.fontSize = size + "px";
      const h = node.getBoundingClientRect().height;
      if (maxH && h > maxH) { size *= maxH / h; node.style.fontSize = size + "px"; }
      return size;
    },
    update(t, ctx, relayout) {
      this.last = { t, ctx };
      const host = this.wrap.parentElement;
      const r = host.getBoundingClientRect();
      const portrait = r.height > r.width * 1.05;
      const sig = portrait + "|" + ctx.fmt + "|" + ctx.primary + "|" + Math.round(r.width) + "x" + Math.round(r.height);
      const showAmpm = ctx.primary === "12";
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      if (sig !== this.sig) {
        const rebuild = this.portrait !== portrait || !this.lines.length;
        this.portrait = portrait;
        this.wrap.classList.toggle("portrait", portrait);
        if (rebuild) this.build(portrait, ctx);
        this.sig = sig;
        // sizing
        const W = this.wrap.clientWidth - 2 * parseFloat(getComputedStyle(this.wrap).paddingLeft || 0);
        const H = r.height;
        const rows = portrait ? 2 : 1;
        const reserve = H * (ctx.fmt === "both" ? 0.2 : 0.14);
        const maxLineH = (H - reserve) / rows * 0.96;
        if (portrait) {
          const s1 = this.fit(this.hEl, W * 0.985, maxLineH);
          this.mEl.style.fontSize = s1 + "px";
          // minutes line shares width with meta column
          this.apEl.style.fontSize = s1 * 0.2 + "px";
          this.sEl.style.fontSize = s1 * 0.22 + "px";
          const metaW = Math.max(this.apEl.getBoundingClientRect().width, this.sEl.getBoundingClientRect().width) + W * 0.03;
          const s2 = this.fit(this.mEl, W * 0.985 - metaW, maxLineH);
          const s = Math.min(s1, s2);
          this.hEl.style.fontSize = s + "px"; this.mEl.style.fontSize = s + "px";
          this.apEl.style.fontSize = s * 0.2 + "px"; this.sEl.style.fontSize = s * 0.22 + "px";
          this.comp.style.fontSize = Math.max(14, s * 0.11) + "px";
          this.foot.style.fontSize = Math.max(10, Math.min(s * 0.065, W * 0.034)) + "px";
        } else {
          const metaGuess = W * (showAmpm ? 0.12 : 0.08);
          this.apEl.style.fontSize = "40px"; this.sEl.style.fontSize = "44px";
          let s = this.fit(this.tEl, W * 0.985 - metaGuess, maxLineH);
          this.apEl.style.fontSize = s * 0.2 + "px"; this.sEl.style.fontSize = s * 0.24 + "px";
          const metaW = Math.max(this.apEl.getBoundingClientRect().width, this.sEl.getBoundingClientRect().width) + W * 0.025;
          s = this.fit(this.tEl, W * 0.99 - metaW, maxLineH);
          this.apEl.style.fontSize = s * 0.2 + "px"; this.sEl.style.fontSize = s * 0.24 + "px";
          this.comp.style.fontSize = Math.max(14, Math.min(s * 0.13, H * 0.06)) + "px";
          this.foot.style.fontSize = Math.max(10, Math.min(s * 0.075, H * 0.035)) + "px";
        }
      }
      if (portrait) { setText(this.hEl, hh); setText(this.mEl, pad(t.m)); }
      else setText(this.tEl, hh + ":" + pad(t.m));
      setText(this.sEl, pad(t.s));
      this.apEl.hidden = !showAmpm;
      setText(this.apEl, t.h < 12 ? "AM" : "PM");
      this.bar.style.width = ((t.s + t.ms / 1000) / 60 * 100) + "%";
      this.comp.hidden = ctx.fmt !== "both";
      if (ctx.fmt === "both") {
        setText(this.compL, ctx.primary === "12" ? "24-hour" : "12-hour");
        setText(this.compV, ctx.primary === "12" ? t24(t, true) : t12(t, true));
      }
      setText(this.footD, t.dateLong);
      setText(this.footF, (ctx.primary === "12" ? "12-hour" : "24-hour") + " · " + t.tz);
    },
    unmount() { this.ro.disconnect(); },
  };

  /* =====================================================================
     8. WORD CLOCK
     ===================================================================== */
  const WORD_ROWS = [
    "ITLISASAMPM",
    "ACQUARTERDC",
    "TWENTYFIVEX",
    "HALFSTENFTO",
    "PASTERUNINE",
    "ONESIXTHREE",
    "FOURFIVETWO",
    "EIGHTELEVEN",
    "SEVENTWELVE",
    "TENSEOCLOCK",
  ];
  // word -> [row, col, len]
  const WORDS = {
    IT: [0, 0, 2], IS: [0, 3, 2],
    A: [1, 0, 1], QUARTER: [1, 2, 7],
    TWENTY: [2, 0, 6], MFIVE: [2, 6, 4],
    HALF: [3, 0, 4], MTEN: [3, 5, 3], TO: [3, 9, 2],
    PAST: [4, 0, 4], NINE: [4, 7, 4],
    ONE: [5, 0, 3], SIX: [5, 3, 3], THREE: [5, 6, 5],
    FOUR: [6, 0, 4], FIVE: [6, 4, 4], TWO: [6, 8, 3],
    EIGHT: [7, 0, 5], ELEVEN: [7, 5, 6],
    SEVEN: [8, 0, 5], TWELVE: [8, 5, 6],
    TEN: [9, 0, 3], OCLOCK: [9, 5, 6],
  };
  const HOUR_WORDS = ["TWELVE", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN", "ELEVEN"];
  function wordPhrase(h, m) {
    const five = Math.floor(m / 5);
    const words = ["IT", "IS"];
    let hour = h % 12;
    switch (five) {
      case 0: words.push(HOUR_WORDS[hour], "OCLOCK"); break;
      case 1: words.push("MFIVE", "PAST"); break;
      case 2: words.push("MTEN", "PAST"); break;
      case 3: words.push("QUARTER", "PAST"); break;
      case 4: words.push("TWENTY", "PAST"); break;
      case 5: words.push("TWENTY", "MFIVE", "PAST"); break;
      case 6: words.push("HALF", "PAST"); break;
      case 7: words.push("TWENTY", "MFIVE", "TO"); break;
      case 8: words.push("TWENTY", "TO"); break;
      case 9: words.push("QUARTER", "TO"); break;
      case 10: words.push("MTEN", "TO"); break;
      case 11: words.push("MFIVE", "TO"); break;
    }
    if (five >= 1) { if (five >= 7) hour = (hour + 1) % 12; words.push(HOUR_WORDS[hour]); }
    return { words, dots: m % 5 };
  }
  const word = {
    id: "word", name: "Word Clock", kind: "analog", bg: "#050507", readout: true,
    mount(host) {
      const wrap = el("div", { class: "word-wrap" }, host);
      const grid = el("div", { class: "word-grid" }, wrap); this.grid = grid;
      this.cells = [];
      for (let r = 0; r < 10; r++) for (let c = 0; c < 11; c++) this.cells.push(el("span", {}, grid, WORD_ROWS[r][c]));
      this.dots = ["tl", "tr", "bl", "br"].map((p) => el("i", { class: "word-dot " + p }, grid));
      this.ro = observe(host, (w, h) => { const s = Math.min(w, h) * 0.98; grid.style.setProperty("--ws", s + "px"); });
      this.lastWords = "";
    },
    update(t) {
      const { words, dots } = wordPhrase(t.h, t.m);
      const key = words.join(" ");
      if (key !== this.lastWords) {
        this.lastWords = key;
        this.cells.forEach((c) => c.classList.remove("on"));
        words.forEach((wd) => {
          const [r, c, len] = WORDS[wd];
          for (let i = 0; i < len; i++) this.cells[r * 11 + c + i].classList.add("on");
        });
        this.grid.setAttribute("aria-label", words.map((w) => w.replace(/^M/, "")).join(" "));
      }
      this.dots.forEach((d, i) => d.classList.toggle("on", i < dots));
    },
    unmount() { this.ro.disconnect(); },
  };

  /* =====================================================================
     9. RADIAL RINGS
     ===================================================================== */
  const rings = {
    id: "rings", name: "Radial Rings", kind: "analog", bg: "#070912", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const defs = svg("defs", {}, s);
      const glow = svg("filter", { id: "ringGlow", x: "-20%", y: "-20%", width: "140%", height: "140%" }, defs);
      svg("feGaussianBlur", { stdDeviation: 7, result: "b" }, glow);
      const mg = svg("feMerge", {}, glow); svg("feMergeNode", { in: "b" }, mg); svg("feMergeNode", { in: "SourceGraphic" }, mg);
      const mkGrad = (id, c1, c2) => { const g = svg("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 1 }, defs); svg("stop", { offset: 0, "stop-color": c1 }, g); svg("stop", { offset: 1, "stop-color": c2 }, g); };
      shadowFilter(defs, "rgShDot", { dist: 5, blur: 3, opacity: 0.7 });
      mkGrad("gH", "#ff5f6d", "#ffc371"); mkGrad("gM", "#36d1dc", "#5b86e5"); mkGrad("gS", "#a8ff78", "#78ffd6");
      this.arcs = [];
      const spec = [[440, 34, "gH", 12], [370, 34, "gM", 60], [300, 34, "gS", 60]];
      spec.forEach(([r, w, g, ticks]) => {
        svg("circle", { cx: 500, cy: 500, r, fill: "none", stroke: "rgba(255,255,255,.07)", "stroke-width": w }, s);
        for (let i = 0; i < ticks; i++) {
          const [x1, y1] = pt(500, 500, r - w / 2 + 2, i * 360 / ticks), [x2, y2] = pt(500, 500, r + w / 2 - 2, i * 360 / ticks);
          if (i === 0) continue;
          svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "rgba(7,9,18,.55)", "stroke-width": 2 }, s);
        }
        const C = 2 * Math.PI * r;
        const arc = svg("circle", { cx: 500, cy: 500, r, fill: "none", stroke: "url(#" + g + ")", "stroke-width": w, "stroke-linecap": "round",
          "stroke-dasharray": "0 " + C, transform: "rotate(-90 500 500)", filter: "url(#ringGlow)" }, s);
        const [dx, dy] = pt(500, 500, r, 0);
        const dot = svg("circle", { cx: f2(dx), cy: f2(dy), r: w * 0.22, fill: "#fff", filter: "url(#rgShDot)" }, s);
        this.arcs.push({ arc, C, dot, r });
      });
      // 12 tick at top
      svg("line", { x1: 500, y1: 14, x2: 500, y2: 40, stroke: "#fff", "stroke-width": 6 }, s);
      this.time = svg("text", { x: 500, y: 505, "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 700, "font-size": 128, fill: "#f4f6ff" }, s);
      this.sub = svg("text", { x: 500, y: 600, "text-anchor": "middle", "font-family": "JetBrains Mono, monospace", "font-weight": 500, "font-size": 50, fill: "rgba(244,246,255,.65)" }, s);
      this.ap = svg("text", { x: 500, y: 405, "text-anchor": "middle", "font-family": "Inter, sans-serif", "font-weight": 700, "font-size": 44, fill: "#ffc371", "letter-spacing": 8 }, s);
    },
    update(t, ctx) {
      const frac = [
        ((t.h % 12) + t.m / 60 + t.s / 3600) / 12,
        (t.m + (t.s + t.ms / 1000) / 60) / 60,
        (t.s + t.ms / 1000) / 60,
      ];
      this.arcs.forEach((a, i) => {
        const len = Math.max(0.0001, frac[i]) * a.C;
        a.arc.setAttribute("stroke-dasharray", f2(len) + " " + f2(a.C));
        const [x, y] = pt(500, 500, a.r, frac[i] * 360);
        a.dot.setAttribute("cx", f2(x)); a.dot.setAttribute("cy", f2(y));
      });
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      setText(this.time, hh + ":" + pad(t.m));
      setText(this.sub, pad(t.s) + " s");
      setText(this.ap, ctx.primary === "12" ? (t.h < 12 ? "AM" : "PM") : "24H");
    },
  };

  /* =====================================================================
     10. BINARY BCD
     ===================================================================== */
  const binary = {
    id: "binary", name: "Binary BCD", kind: "analog", bg: "#06080f", readout: true,
    mount(host) {
      const wrap = el("div", { class: "bin-wrap" }, host); this.wrap = wrap;
      const board = el("div", { class: "bin-board" }, wrap); this.board = board;
      this.guides = localStorage.getItem("clockstudio.binguides") !== "0";
      this.build();
      const tg = el("button", { class: "btn small bin-toggle", type: "button" }, wrap, "");
      this.tg = tg;
      const sync = () => { tg.textContent = this.guides ? "Hide guides" : "Show guides"; tg.setAttribute("aria-pressed", String(this.guides)); };
      tg.addEventListener("click", (e) => { e.stopPropagation(); this.guides = !this.guides; localStorage.setItem("clockstudio.binguides", this.guides ? "1" : "0"); this.build(); sync(); this.resize(); this.update(this.lastT, this.lastCtx); });
      sync();
      this.ro = observe(host, () => this.resize());
    },
    build() {
      const b = this.board; b.innerHTML = "";
      const g = this.guides;
      this.cols = 6;
      b.style.setProperty("--bcols", (g ? "auto " : "") + "repeat(6, auto)");
      this.cells = []; // [col][bit 8,4,2,1]
      const bits = [8, 4, 2, 1];
      bits.forEach((bit) => {
        if (g) el("div", { class: "bin-guide" }, b, String(bit));
        for (let c = 0; c < 6; c++) {
          const cell = el("div", { class: "bin-cell" }, b);
          (this.cells[c] = this.cells[c] || [])[bits.indexOf(bit)] = cell;
        }
      });
      this.vals = [];
      if (g) el("div", { class: "bin-guide" }, b, "");
      for (let c = 0; c < 6; c++) this.vals.push(el("div", { class: "bin-val" }, b, "0"));
      if (g) el("div", { class: "bin-guide" }, b, "");
      this.labels = [];
      [["h", "HRS"], ["m", "MIN"], ["s", "SEC"]].forEach(([k, txt]) => {
        const l = el("div", { class: "bin-lbl " + k }, b, txt); l.style.gridColumn = "span 2"; this.labels.push(l);
      });
    },
    resize() {
      const host = this.wrap.parentElement; const r = host.getBoundingClientRect();
      const g = this.guides;
      const cols = 6 + (g ? 0.8 : 0);
      const rows = 6.2;
      const d = Math.min((r.width * 0.94) / (cols * 1.32), (r.height * 0.94) / (rows * 1.3));
      this.board.style.setProperty("--bd", d + "px");
      this.board.style.setProperty("--bg", d * 0.3 + "px");
    },
    update(t, ctx) {
      this.lastT = t; this.lastCtx = ctx;
      const hv = ctx.primary === "12" ? (t.h % 12 || 12) : t.h;
      const digits = [Math.floor(hv / 10), hv % 10, Math.floor(t.m / 10), t.m % 10, Math.floor(t.s / 10), t.s % 10];
      const kinds = ["h", "h", "m", "m", "s", "s"];
      const bits = [8, 4, 2, 1];
      for (let c = 0; c < 6; c++) {
        for (let i = 0; i < 4; i++) {
          const cell = this.cells[c][i];
          const on = (digits[c] & bits[i]) !== 0;
          cell.className = "bin-cell" + (on ? " on " + kinds[c] : "");
          // impossible bits for tens columns (max 2 for hours, 5 for min/sec) still fine
        }
        setText(this.vals[c], String(digits[c]));
      }
      setText(this.labels[0], "HRS" + (ctx.primary === "12" ? (t.h < 12 ? " AM" : " PM") : ""));
    },
    unmount() { this.ro.disconnect(); },
  };

  /* =====================================================================
     11. SOLAR ORBITAL
     ===================================================================== */
  const solar = {
    id: "solar", name: "Solar Orbital", kind: "analog", bg: "#05070f", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const defs = svg("defs", {}, s);
      // day/night ring gradient: midnight at bottom. conic not in SVG; approximate with arc segments
      const glow = svg("filter", { id: "sunGlow", x: "-100%", y: "-100%", width: "300%", height: "300%" }, defs);
      svg("feGaussianBlur", { stdDeviation: 10, result: "b" }, glow);
      const mg = svg("feMerge", {}, glow); svg("feMergeNode", { in: "b" }, mg); svg("feMergeNode", { in: "SourceGraphic" }, mg);
      // dark dial: deep shadows + faint lit rim on the upper-left edge of each hand
      shadowFilter(defs, "soShH", { dist: 6, blur: 2.6, opacity: 0.85, rim: { w: 2.2, color: "#ffffff", opacity: 0.5 } });
      shadowFilter(defs, "soShM", { dist: 11, blur: 4.6, opacity: 0.8, rim: { w: 1.8, color: "#ffffff", opacity: 0.5 } });
      shadowFilter(defs, "soShS", { dist: 22, blur: 8.5, opacity: 0.7, rim: { w: 1.2, color: "#ffe0a8", opacity: 0.6 } });
      shadowFilter(defs, "soShOrb", { dist: 7, blur: 4, opacity: 0.75 });
      shadowFilter(defs, "soShCap", { dist: 3.5, blur: 2, opacity: 0.85 });
      recessFilter(defs, "soRecess", { dist: 16, blur: 11, dark: 0.7, light: 0.06 });
      svg("circle", { cx: 500, cy: 500, r: 494, fill: "#070a14" }, s);
      // 24h ring: 96 segments, colour by sun elevation model (noon top, midnight bottom)
      const R1 = 420, R2 = 480;
      for (let i = 0; i < 144; i++) {
        const a0 = i * 2.5, a1 = a0 + 2.6;
        const hour = ((a0 + 180) / 15) % 24; // angle measured clockwise from top; bottom = 180deg = 00:00
        const elev = Math.sin(((hour - 6) / 12) * Math.PI); // -1 midnight .. 1 noon
        let col;
        if (elev > 0.25) col = mix("#3d7fd6", "#7fc4ff", (elev - 0.25) / 0.75);
        else if (elev > -0.12) col = mix("#e98a4b", "#3d7fd6", (elev + 0.12) / 0.37);
        else col = mix("#0b1030", "#3a2a5a", Math.max(0, (elev + 1) / 0.88));
        const [x1, y1] = pt(500, 500, R2, a0), [x2, y2] = pt(500, 500, R2, a1);
        const [x3, y3] = pt(500, 500, R1, a1), [x4, y4] = pt(500, 500, R1, a0);
        svg("path", { d: "M" + f2(x1) + " " + f2(y1) + " A" + R2 + " " + R2 + " 0 0 1 " + f2(x2) + " " + f2(y2) + " L" + f2(x3) + " " + f2(y3) + " A" + R1 + " " + R1 + " 0 0 0 " + f2(x4) + " " + f2(y4) + " Z", fill: col }, s);
      }
      // 24h numerals
      for (let hh = 0; hh < 24; hh++) {
        const a = hh * 15 + 180;
        const [x, y] = pt(500, 500, 450, a);
        if (hh % 3 === 0) {
          const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 800, "font-size": 30, fill: hh >= 7 && hh <= 17 ? "#0a1a33" : "#e6ecff" }, s);
          tx.textContent = pad(hh);
        } else {
          svg("circle", { cx: f2(x), cy: f2(y), r: 4, fill: hh >= 7 && hh <= 17 ? "rgba(10,26,51,.7)" : "rgba(230,236,255,.7)" }, s);
        }
      }
      // inner analog dial
      svg("circle", { cx: 500, cy: 500, r: 400, fill: "#0b0f1d", filter: "url(#soRecess)" }, s);
      svg("circle", { cx: 500, cy: 500, r: 400, fill: "none", stroke: "rgba(255,255,255,.08)", "stroke-width": 2 }, s);
      for (let i = 0; i < 60; i++) {
        const major = i % 5 === 0;
        const [x1, y1] = pt(500, 500, major ? 356 : 372, i * 6), [x2, y2] = pt(500, 500, 388, i * 6);
        svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: major ? "#dfe6ff" : "rgba(223,230,255,.35)", "stroke-width": major ? 7 : 2.5 }, s);
      }
      for (let n = 1; n <= 12; n++) {
        const [x, y] = pt(500, 500, 318, n * 30);
        const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 600, "font-size": 46, fill: "rgba(223,230,255,.85)" }, s);
        tx.textContent = String(n);
      }
      // sun & moon on the 24h ring
      this.sun = svg("g", { filter: "url(#sunGlow)" }, shadowWrap(s, "soShOrb"));
      for (let i = 0; i < 8; i++) { const a = i * 45; const [x1, y1] = pt(0, 0, 27, a), [x2, y2] = pt(0, 0, 37, a); svg("line", { x1: f2(x1), y1: f2(y1), x2: f2(x2), y2: f2(y2), stroke: "#ffd24a", "stroke-width": 5, "stroke-linecap": "round" }, this.sun); }
      svg("circle", { cx: 0, cy: 0, r: 21, fill: "#ffd24a" }, this.sun);
      this.moon = svg("g", {}, shadowWrap(s, "soShOrb"));
      svg("circle", { cx: 0, cy: 0, r: 20, fill: "#dfe6f5" }, this.moon);
      svg("circle", { cx: 8, cy: -5, r: 17, fill: "#0b0f1d", opacity: .0 }, this.moon);
      svg("circle", { cx: -6, cy: -4, r: 4, fill: "#b9c3da" }, this.moon);
      svg("circle", { cx: 5, cy: 7, r: 3, fill: "#b9c3da" }, this.moon);
      // orbit pointer line
      this.orbit = svg("line", { x1: 500, y1: 500, x2: 500, y2: 60, stroke: "rgba(255,210,74,.0)", "stroke-width": 2 }, s);
      // hands
      this.hh = svg("line", { x1: 500, y1: 560, x2: 500, y2: 250, stroke: "#f4f6ff", "stroke-width": 18, "stroke-linecap": "round" }, shadowWrap(s, "soShH"));
      this.mh = svg("line", { x1: 500, y1: 570, x2: 500, y2: 150, stroke: "#f4f6ff", "stroke-width": 11, "stroke-linecap": "round" }, shadowWrap(s, "soShM"));
      this.sh = svg("line", { x1: 500, y1: 590, x2: 500, y2: 125, stroke: "#ffb347", "stroke-width": 3.5, "stroke-linecap": "round" }, shadowWrap(s, "soShS"));
      const capW = shadowWrap(s, "soShCap");
      svg("circle", { cx: 500, cy: 500, r: 12, fill: "#ffb347" }, capW);
      svg("circle", { cx: 497, cy: 497, r: 4.5, fill: "#ffe6b8", opacity: .8 }, capW);
      this.phase = svg("text", { x: 500, y: 620, "text-anchor": "middle", "font-family": "Inter, sans-serif", "font-weight": 700, "font-size": 30, fill: "rgba(223,230,255,.6)", "letter-spacing": 6 }, s);
    },
    update(t) {
      const sec = t.s + t.ms / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      this.hh.setAttribute("transform", "rotate(" + f2(hr * 30) + " 500 500)");
      this.mh.setAttribute("transform", "rotate(" + f2(min * 6) + " 500 500)");
      this.sh.setAttribute("transform", "rotate(" + f2(sec * 6) + " 500 500)");
      const h24 = t.h + min / 60;
      const a = h24 * 15 + 180; // midnight bottom
      const [sx, sy] = pt(500, 500, 450, a);
      const [mx, my] = pt(500, 500, 450, a + 180);
      this.sun.setAttribute("transform", "translate(" + f2(sx) + " " + f2(sy) + ")");
      this.moon.setAttribute("transform", "translate(" + f2(mx) + " " + f2(my) + ")");
      const isDay = t.h >= 6 && t.h < 18;
      setText(this.phase, t.h >= 5 && t.h < 8 ? "SUNRISE" : t.h >= 8 && t.h < 17 ? "DAYTIME" : t.h >= 17 && t.h < 20 ? "SUNSET" : "NIGHT");
      this.sun.setAttribute("opacity", isDay ? "1" : ".55");
      this.moon.setAttribute("opacity", isDay ? ".55" : "1");
    },
  };
  function mix(c1, c2, k) {
    k = Math.max(0, Math.min(1, k));
    const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const a = p(c1), b = p(c2);
    return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, "0")).join("");
  }

  /* =====================================================================
     12. NEON CYBER
     ===================================================================== */
  const neon = {
    id: "neon", name: "Neon Cyber", kind: "digital", bg: "#03040a", readout: false,
    mount(host) {
      el("div", { class: "neon-grid-bg" }, host);
      el("div", { class: "neon-scan" }, host);
      const wrap = el("div", { class: "neon-wrap" }, host); this.wrap = wrap;
      this.meta = el("div", { class: "neon-meta" }, wrap);
      this.metaL = el("span", {}, this.meta, ""); this.metaR = el("span", {}, this.meta, "");
      const frame = el("div", { class: "neon-frame" }, wrap); this.frame = frame;
      this.time = el("div", { class: "neon-time" }, frame);
      this.comp = el("div", { class: "neon-companion" }, wrap);
      const prog = el("div", { class: "neon-progress" }, wrap); this.segs = [];
      for (let i = 0; i < 60; i++) this.segs.push(el("i", {}, prog));
      this.sig = "";
    },
    update(t, ctx) {
      const host = this.wrap.parentElement; const r = host.getBoundingClientRect();
      const showAmpm = ctx.primary === "12";
      const sig = ctx.fmt + "|" + ctx.primary + "|" + Math.round(r.width) + "x" + Math.round(r.height);
      const hh = ctx.primary === "12" ? pad(t.h % 12 || 12) : pad(t.h);
      if (sig !== this.sig) {
        this.sig = sig;
        this.time.innerHTML = '<span class="hm"></span><span class="sep">:</span><span class="mm"></span><span class="secs"></span>' + (showAmpm ? '<span class="ampm"></span>' : "");
        this.hm = this.time.querySelector(".hm"); this.mm = this.time.querySelector(".mm"); this.ss = this.time.querySelector(".secs"); this.ap = this.time.querySelector(".ampm");
        // fit
        const W = r.width * 0.9;
        this.time.style.fontSize = "100px";
        this.hm.textContent = "00"; this.mm.textContent = "00"; this.ss.textContent = "00"; if (this.ap) this.ap.textContent = "AM";
        const tw = this.time.getBoundingClientRect().width;
        let size = 100 * W / tw;
        const maxH = r.height * 0.5;
        this.time.style.fontSize = size + "px";
        const th = this.time.getBoundingClientRect().height;
        if (th > maxH) size *= maxH / th;
        this.time.style.fontSize = size + "px";
        this.comp.style.fontSize = Math.max(13, size * 0.2) + "px";
        this.meta.style.fontSize = Math.max(10, Math.min(size * 0.09, r.width * 0.03)) + "px";
      }
      setText(this.hm, hh); setText(this.mm, pad(t.m)); setText(this.ss, pad(t.s));
      if (this.ap) setText(this.ap, t.h < 12 ? "AM" : "PM");
      this.comp.hidden = ctx.fmt !== "both";
      if (ctx.fmt === "both") this.comp.innerHTML = ctx.primary === "12" ? "<small>24H</small>" + t24(t, true) : "<small>12H</small>" + t12(t, true);
      this.segs.forEach((sg, i) => { sg.className = i < t.s ? "on" : i === t.s ? "cur" : ""; });
      setText(this.metaL, t.dateLong);
      setText(this.metaR, "SEC " + pad(t.s) + " / 60 · " + t.tz);
    },
  };


  /* =====================================================================
     13. 3D STUDIO GLASS (WebGL Three.js, 100% offline)
     ===================================================================== */
  const studio3d = {
    id: "studio-3d", name: "3D Studio Glass", kind: "analog", bg: "#e6e3dd", readout: true,
    mount(host) {
      this._disposed = false;
      this._lastT = null;
      this._ctrl = null;
      let resolveReady;
      window.__studio3dReady = new Promise((r) => { resolveReady = r; });
      import("./studio3d.js").then(({ Studio3DController }) => {
        if (this._disposed) { resolveReady(); return; }
        this._ctrl = new Studio3DController(host);
        if (this._lastT) this._ctrl.update(this._lastT);
        this._ctrl.readyPromise.then(() => {
          if (!this._disposed && this._lastT) this._ctrl.update(this._lastT);
          resolveReady();
        }, () => resolveReady());
      }, (err) => {
        console.error("Failed to load 3D Studio Glass: " + (err && (err.stack || err.message || err)));
        resolveReady();
      });
    },
    update(t) {
      this._lastT = t;
      if (this._ctrl) this._ctrl.update(t);
    },
    unmount() {
      this._disposed = true;
      if (this._ctrl) { this._ctrl.dispose(); this._ctrl = null; }
      window.__studio3dReady = null;
    },
  };

  window.CLOCK_FACES = [swiss, bauhaus, pilot, flip, nixie, led, editorial, word, rings, binary, solar, neon, studio3d];
  window.CLOCK_HELPERS = { t12, t24, wordPhrase };
})();
