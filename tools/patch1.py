p='css/app.css'; s=open(p).read()
old = "@media (max-width: 560px) {\n  .face-btn { min-width: 0; max-width: 38vw; }"
assert old in s
s=s.replace(old, """@media (max-width: 700px) {
  .hud { flex-wrap: wrap; justify-content: center; row-gap: 6px; }
  .hud-left { flex: 1 1 auto; justify-content: space-between; }
  .hud-right { flex: 1 1 auto; justify-content: space-between; }
  .stage { padding-top: calc(var(--sat) + 104px); }
  .test-badge { top: calc(var(--sat) + 106px); }
  body[data-zen="1"] .stage { padding-top: calc(var(--sat) + 10px); }
}
@media (max-width: 560px) {
  .face-btn { min-width: 0; max-width: 60vw; }""")
old2 = "padding: 0 1.5cqw; gap: 1cqh; }"
assert old2 in s
s=s.replace(old2, old2 + """
.ed-wrap.portrait .ed-line + .ed-line { margin-top: 1.6cqh; }
.ed-footer span { white-space: nowrap; }
.ed-footer { gap: 1em; flex-wrap: wrap; }""",1)
open(p,'w').write(s)

p='js/faces.js'; s=open(p).read()
old3 = """        this.portrait = portrait;
        if (rebuild) this.build(portrait, ctx);"""
assert old3 in s
s=s.replace(old3, """        this.portrait = portrait;
        this.wrap.classList.toggle("portrait", portrait);
        if (rebuild) this.build(portrait, ctx);""")
old4 = '''this.foot.style.fontSize = Math.max(10, s * 0.065) + "px";'''
assert old4 in s
s=s.replace(old4, '''this.foot.style.fontSize = Math.max(10, Math.min(s * 0.065, W * 0.034)) + "px";''')
open(p,'w').write(s)
print("patched")
