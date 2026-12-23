p='js/faces.js'; s=open(p).read()
start = s.index("function legPath(len) {")
end = s.index("  const novelty = {")
new = r'''function legPath(len) {
    const L = len;     // hip -> sole
    const w = 21;      // half width of the leg
    return [
      "M " + (-w) + " 6",
      "L " + (-w) + " " + f2(-L + 58),
      // heel, rounded
      "C " + (-w) + " " + f2(-L + 30) + " " + (-w - 6) + " " + f2(-L + 14) + " " + (-w - 22) + " " + f2(-L + 12),
      // top of the foot running out to the toe (toe on the left side)
      "L " + (-w - 62) + " " + f2(-L + 10),
      "C " + (-w - 84) + " " + f2(-L + 10) + " " + (-w - 90) + " " + f2(-L + 30) + " " + (-w - 84) + " " + f2(-L + 44),
      // toe tip down to the sole
      "C " + (-w - 80) + " " + f2(-L + 4 - 4) * 1 + " " + (-w - 70) + " " + (-L) + " " + (-w - 52) + " " + (-L),
      "L " + (w - 8) + " " + (-L),
      // sole back to the ankle, then up the outer shin
      "C " + (w + 2) + " " + (-L) + " " + w + " " + f2(-L + 12) + " " + w + " " + f2(-L + 30),
      "L " + w + " 6",
      "C " + w + " 24 " + (-w) + " 24 " + (-w) + " 6",
      "Z",
    ].join(" ");
  }
'''
# simplify the awkward expression
new = new.replace('"C " + (-w - 80) + " " + f2(-L + 4 - 4) * 1 + " " + (-w - 70) + " " + (-L) + " " + (-w - 52) + " " + (-L),', '"C " + (-w - 80) + " " + (-L) + " " + (-w - 70) + " " + (-L) + " " + (-w - 52) + " " + (-L),')
s = s[:start] + new + s[end:]
open(p,'w').write(s)

p='css/app.css'; s=open(p).read()
s = s.replace("  .test-badge { top: calc(var(--sat) + 108px); }", "  .test-badge { top: calc(var(--sat) + 150px); }")
s = s.replace("  .stage { padding-top: calc(var(--sat) + 146px); }", "  .stage { padding-top: calc(var(--sat) + 184px); }")
open(p,'w').write(s)
print('ok')
