
  /* =====================================================================
     13. NOVELTY SPLIT — playful minimalist line-art clock whose legs are the hands
     ===================================================================== */
  // Leg drawn pointing up from the hip joint at (0,0); foot kicks to the left.
  function legPath(len) {
    const k = len / 300; // scale foot with length a little
    const L = len;
    return [
      "M -17 14",
      "C -21 " + f2(-L * 0.35) + " -22 " + f2(-L * 0.7) + " -20 " + f2(-L + 34),
      "C -20 " + f2(-L + 18) + " -30 " + f2(-L + 10) + " -44 " + f2(-L + 6),
      "L -66 " + f2(-L + 2),
      "C -78 " + f2(-L + 1) + " -80 " + f2(-L + 16) + " -68 " + f2(-L + 20),
      "L -30 " + f2(-L + 30),
      "C -14 " + f2(-L + 36) + " 2 " + f2(-L + 34) + " 12 " + f2(-L + 26),
      "C 19 " + f2(-L + 18) + " 20 " + f2(-L * 0.6) + " 19 " + f2(-L * 0.3),
      "L 17 14",
      "C 10 26 -10 26 -17 14",
      "Z",
    ].join(" ");
  }
  const novelty = {
    id: "novelty", name: "Novelty Split", kind: "analog", bg: "#b3a4b3", readout: true,
    mount(host) {
      const s = dialSvg(host); this.svg = s;
      const TAUPE = "#a68b74", INK = "#141414";
      svg("circle", { cx: 500, cy: 500, r: 470, fill: "#ffffff" }, s);
      // 12-segment bezel: boundaries halfway between numerals
      for (let i = 0; i < 12; i++) {
        const a0 = i * 30 - 15, a1 = i * 30 + 15;
        const R1 = 470, R0 = 372;
        const [x1, y1] = pt(500, 500, R1, a0), [x2, y2] = pt(500, 500, R1, a1);
        const [x3, y3] = pt(500, 500, R0, a1), [x4, y4] = pt(500, 500, R0, a0);
        svg("path", { d: "M" + f2(x1) + " " + f2(y1) + " A" + R1 + " " + R1 + " 0 0 1 " + f2(x2) + " " + f2(y2) + " L" + f2(x3) + " " + f2(y3) + " A" + R0 + " " + R0 + " 0 0 0 " + f2(x4) + " " + f2(y4) + " Z",
          fill: TAUPE, stroke: INK, "stroke-width": 5, "stroke-linejoin": "round" }, s);
      }
      svg("circle", { cx: 500, cy: 500, r: 470, fill: "none", stroke: INK, "stroke-width": 6 }, s);
      svg("circle", { cx: 500, cy: 500, r: 372, fill: "none", stroke: INK, "stroke-width": 5 }, s);
      for (let n = 1; n <= 12; n++) {
        const [x, y] = pt(500, 500, 421, n * 30);
        const tx = svg("text", { x: f2(x), y: f2(y), "text-anchor": "middle", "dominant-baseline": "central", "font-family": "Inter, sans-serif", "font-weight": 600, "font-size": 62, fill: INK }, s);
        tx.textContent = String(n);
      }
      // legs: hour = shorter leg, minute = longer leg
      const mk = (len) => {
        const g = svg("g", {}, s);
        svg("path", { d: legPath(len), fill: "#ffffff", stroke: INK, "stroke-width": 7, "stroke-linejoin": "round", "stroke-linecap": "round" }, g);
        // little toe line
        return g;
      };
      this.hourLeg = mk(236);
      this.minLeg = mk(318);
      // hip joint
      svg("circle", { cx: 500, cy: 500, r: 27, fill: "#ffffff", stroke: INK, "stroke-width": 7 }, s);
      svg("circle", { cx: 500, cy: 500, r: 8, fill: INK }, s);
    },
    update(t) {
      const sec = t.s + t.ms / 1000, min = t.m + sec / 60, hr = (t.h % 12) + min / 60;
      this.hourLeg.setAttribute("transform", "translate(500 500) rotate(" + f2(hr * 30) + ")");
      this.minLeg.setAttribute("transform", "translate(500 500) rotate(" + f2(min * 6) + ")");
    },
  };
