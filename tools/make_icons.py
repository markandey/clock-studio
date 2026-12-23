#!/usr/bin/env python3
"""Generate Clock Studio PNG icons (no external deps beyond Pillow)."""
from PIL import Image, ImageDraw
import math, os

OUT = os.path.join(os.path.dirname(__file__), "..", "icons")
os.makedirs(OUT, exist_ok=True)

def draw_icon(size, maskable=False, opaque=False):
    S = size * 4  # supersample
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bg = (11, 13, 20, 255)
    if maskable or opaque:
        d.rectangle([0, 0, S, S], fill=bg)
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=bg)
    # subtle radial tint
    cx = cy = S / 2
    scale = 0.62 if maskable else 0.78  # maskable keeps art inside the safe zone
    R = S * scale / 2
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=(22, 26, 40, 255), outline=(235, 238, 245, 255), width=int(S * 0.028))
    # ticks
    for i in range(60):
        a = math.radians(i * 6 - 90)
        major = i % 5 == 0
        r1 = R * (0.80 if major else 0.88)
        r2 = R * 0.94
        w = int(S * (0.022 if major else 0.008))
        col = (235, 238, 245, 255) if major else (150, 156, 175, 255)
        d.line([cx + r1 * math.cos(a), cy + r1 * math.sin(a), cx + r2 * math.cos(a), cy + r2 * math.sin(a)], fill=col, width=max(w, 1))
    def hand(deg, length, width, col):
        a = math.radians(deg - 90)
        d.line([cx - R * 0.12 * math.cos(a), cy - R * 0.12 * math.sin(a), cx + R * length * math.cos(a), cy + R * length * math.sin(a)], fill=col, width=int(S * width))
    # 10:10 style
    hand(300 + 5 * 0.84, 0.50, 0.040, (245, 247, 252, 255))   # hour -> 10
    hand(60 + 6 * 0.5, 0.72, 0.030, (245, 247, 252, 255))     # minute -> 2
    # red lollipop second hand
    a = math.radians(180 - 90)
    d.line([cx - R * 0.2 * math.cos(a), cy - R * 0.2 * math.sin(a), cx + R * 0.62 * math.cos(a), cy + R * 0.62 * math.sin(a)], fill=(226, 35, 26, 255), width=int(S * 0.016))
    lx, ly, lr = cx + R * 0.70 * math.cos(a), cy + R * 0.70 * math.sin(a), R * 0.085
    d.ellipse([lx - lr, ly - lr, lx + lr, ly + lr], fill=(226, 35, 26, 255))
    pr = R * 0.045
    d.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=(226, 35, 26, 255))
    return img.resize((size, size), Image.LANCZOS)

draw_icon(192).save(os.path.join(OUT, "icon-192.png"))
draw_icon(512).save(os.path.join(OUT, "icon-512.png"))
draw_icon(512, maskable=True).save(os.path.join(OUT, "icon-maskable-512.png"))
draw_icon(192, maskable=True).save(os.path.join(OUT, "icon-maskable-192.png"))
draw_icon(180, opaque=True).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
draw_icon(32).save(os.path.join(OUT, "favicon-32.png"))
print("icons written")
