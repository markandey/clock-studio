#!/usr/bin/env python3
import json, os
import cv2
import numpy as np
from PIL import Image

OUT_DIR = "/workspace/clock-app-pwa/assets/frosted"
os.makedirs(OUT_DIR, exist_ok=True)

PATHS = {
    "stool": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/1f677fac68206661e64e319c4cc38c53869d90d4f71cf2a8ad31f0b825814323.jpg",
    "walk-1": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/9244cec6780efd7db3baec0a9bd719c464387bb8041a70bcb11833ed420313ba.jpg",
    "walk-2": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/9bd1f844f70e9c9f7fdeaca2d27b4ffc32460c1294f9c7a1dbc60243a637b672.jpg",
    "walk-3": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/d5d7c74ff07d320d13906136d15fc28310628cac15787b754f81057e148fca74.jpg",
    "carry-stool": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/2ce0f10ed23083004b2e780ebde1fae40120e48f3c540d5038cdc63feb0c12fc.jpg",
}

def remove_white_bg(rgb):
    h, w, _ = rgb.shape
    diff = 255.0 - rgb.astype(np.float32)
    dist = np.sqrt(np.sum(diff * diff, axis=2))
    sat = np.max(rgb, axis=2).astype(np.float32) - np.min(rgb, axis=2).astype(np.float32)
    lum = np.mean(rgb, axis=2).astype(np.float32)

    # Neutral light gray/white studio background & soft floor shadows
    bg_cand = ((dist < 26) | ((lum > 212) & (sat < 14))).astype(np.uint8)

    n_lab, labels, stats, _ = cv2.connectedComponentsWithStats(bg_cand, connectivity=4)
    border_labels = set(np.unique(np.concatenate([
        labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]
    ])))
    border_labels.discard(0)

    # Include border-connected bg AND interior holes (between legs/stool rungs) larger than 40 px
    bg_mask = np.zeros((h, w), dtype=np.uint8)
    for i in range(1, n_lab):
        if i in border_labels or stats[i, cv2.CC_STAT_AREA] > 40:
            bg_mask[labels == i] = 1

    fg_raw = 1 - bg_mask
    n_f, flab, fstats, _ = cv2.connectedComponentsWithStats(fg_raw, connectivity=8)
    main_fg = np.zeros_like(fg_raw)
    for i in range(1, n_f):
        if fstats[i, cv2.CC_STAT_AREA] > 180:
            main_fg[flab == i] = 1

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    dilated = cv2.dilate(main_fg, kernel, iterations=1)
    eroded = cv2.erode(main_fg, kernel, iterations=1)
    band = (dilated - eroded).astype(bool)

    alpha = main_fg.astype(np.float32)
    soft = np.clip((dist - 12.0) / 52.0, 0.0, 1.0)
    alpha[band] = np.minimum(alpha[band] * 0.2 + soft[band] * 0.8, soft[band])
    alpha = cv2.GaussianBlur(alpha, (3, 3), 0.7)
    alpha[eroded > 0] = 1.0
    alpha[dilated == 0] = 0.0

    # Color decontamination (un-blend white background from edge pixels)
    out_rgb = rgb.astype(np.float32).copy()
    edge = (alpha > 0.02) & (alpha < 0.98)
    a_e = np.maximum(alpha[edge], 0.16)[:, None]
    out_rgb[edge] = np.clip((out_rgb[edge] - 255.0 * (1.0 - a_e)) / a_e, 0, 255)

    return np.dstack([out_rgb.astype(np.uint8), np.clip(alpha * 255, 0, 255).astype(np.uint8)])

# Measure stool geometry in existing sit.webp so stool.webp matches its exact logical dimensions!
sit_im = np.array(Image.open(os.path.join(OUT_DIR, "sit.webp")).convert("RGBA"))
sh, sw, _ = sit_im.shape
# In sit.webp, stool seat top is around y = 0.56*h, bottom of legs is around y = 0.935*h
# Let's find wood pixels (warm tan/brown, lower half of sit.webp, near edges)
print(f"sit.webp pixels: {sw}x{sh} -> logical: 226.8x756.0")

meta = {}
previews = []

for name, path in PATHS.items():
    rgb = np.array(Image.open(path).convert("RGB"))
    rgba = remove_white_bg(rgb)

    a = rgba[:, :, 3]
    ys, xs = np.where(a > 8)
    pad = 8
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    cropped = rgba[y0:y1, x0:x1]

    ch, cw, _ = cropped.shape
    target_h = 420 if name == "stool" else 680
    scale = target_h / ch
    target_w = int(round(cw * scale))
    resized = Image.fromarray(cropped, "RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS)

    out_path = os.path.join(OUT_DIR, f"{name}.webp")
    resized.save(out_path, "WEBP", quality=88, method=6)
    size_kb = os.path.getsize(out_path) / 1024.0

    # Logical height in 1000x1000 canvas:
    # stand.webp has logical h = 808.0; walking figures are ~804px tall; stool in sit.webp is ~295px tall (from ~56% to ~95% of 756)
    if name == "stool":
        logical_h = 300.0
    elif name == "carry-stool":
        logical_h = 804.0
    else:
        logical_h = 804.0
    logical_w = round(logical_h * (cw / ch), 1)

    meta[name] = {
        "px_w": target_w, "px_h": target_h,
        "logical_w": logical_w, "logical_h": logical_h,
        "size_kb": round(size_kb, 1),
    }

    panel_w = max(360, target_w + 40)
    panel = Image.new("RGB", (panel_w, 720), (222, 218, 210))
    ox = (panel_w - target_w) // 2
    oy = 700 - target_h
    panel.paste(resized, (ox, oy), resized)
    p_arr = np.array(panel)
    cv2.line(p_arr, (0, 700), (panel_w, 700), (140, 130, 120), 2)
    cv2.putText(p_arr, f"{name} ({size_kb:.0f}KB)", (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.72, (40, 40, 45), 2)
    previews.append(p_arr)

sheet = np.hstack(previews)
Image.fromarray(sheet).save("/tmp/frosted_new_sprites_preview.png")
print(json.dumps(meta, indent=2))
print("Total new KB:", round(sum(v["size_kb"] for v in meta.values()), 1))
