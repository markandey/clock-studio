#!/usr/bin/env python3
"""Generate sw.js from sw.template.js with an embedded precache list and a content hash version."""
import hashlib, json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
INCLUDE_DIRS = ["css", "js", "icons", "fonts", "assets"]
INCLUDE_FILES = ["index.html", "manifest.webmanifest"]

assets = ["./", "./index.html"]
for f in INCLUDE_FILES:
    if f != "index.html":
        assets.append("./" + f)
for d in INCLUDE_DIRS:
    for base, _, files in os.walk(os.path.join(ROOT, d)):
        for fn in sorted(files):
            rel = os.path.relpath(os.path.join(base, fn), ROOT).replace(os.sep, "/")
            assets.append("./" + rel)
assets = sorted(set(assets), key=lambda a: (a != "./", a))

h = hashlib.sha256()
for a in assets:
    p = os.path.join(ROOT, "index.html" if a == "./" else a[2:])
    h.update(a.encode())
    with open(p, "rb") as fh:
        h.update(fh.read())
tpl_path = os.path.join(ROOT, "sw.template.js")
tpl = open(tpl_path).read()
h.update(tpl.encode())
version = h.hexdigest()[:12]

out = tpl.replace("__VERSION__", version).replace("__ASSETS__", json.dumps(assets, indent=2))
open(os.path.join(ROOT, "sw.js"), "w").write(out)
print("sw.js version", version, "assets", len(assets))
