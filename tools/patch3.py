p='js/faces.js'; s=open(p).read()
start = s.index("  function legPath(len) {")
end = s.index("  const novelty = {")
new = r'''function legPath(len) {
    const L = len;            // distance from hip to the sole
    const w = 15;             // half leg width
    const ank = L - 62;       // where the foot starts
    return [
      "M " + (-w) + " 10",
      "L " + (-w - 1) + " " + f2(-ank),
      // heel back
      "C " + (-w - 2) + " " + f2(-ank - 22) + " " + (-w - 16) + " " + f2(-L + 30) + " " + (-w - 30) + " " + f2(-L + 26),
      // sole to the toe (toe points to the left / counter-clockwise side)
      "C " + (-w - 52) + " " + f2(-L + 20) + " " + (-w - 76) + " " + f2(-L + 24) + " " + (-w - 80) + " " + f2(-L + 40),
      "C " + (-w - 83) + " " + f2(-L + 54) + " " + (-w - 66) + " " + f2(-L + 60) + " " + (-w - 50) + " " + f2(-L + 56),
      "L " + (-w + 2) + " " + f2(-L + 44),
      // instep up to the shin on the right side
      "C " + (w - 4) + " " + f2(-L + 38) + " " + (w + 1) + " " + f2(-ank - 6) + " " + (w) + " " + f2(-ank + 14),
      "L " + w + " 10",
      "C " + (w - 4) + " 26 " + (-w + 4) + " 26 " + (-w) + " 10",
      "Z",
    ].join(" ");
  }
'''
s = s[:start] + new + s[end:]
s = s.replace("const mk = (len) => {", "const mk = (len) => {")
s = s.replace("this.hourLeg = mk(236);", "this.hourLeg = mk(262);")
s = s.replace("this.minLeg = mk(318);", "this.minLeg = mk(340);")
open(p,'w').write(s)

p='css/app.css'; s=open(p).read()
old = "  .test-badge { top: calc(var(--sat) + 106px); }"
assert old in s
s = s.replace(old, "  .test-badge { top: calc(var(--sat) + 108px); }\n  .stage { padding-top: calc(var(--sat) + 146px); }\n  body[data-zen=\"1\"] .stage { padding-top: calc(var(--sat) + 10px); }")
open(p,'w').write(s)

p='tests/shots.mjs'; s=open(p).read()
s=s.replace("[...Array(12).keys()]", "[...Array(13).keys()]")
open(p,'w').write(s)
print('ok')
