#!/usr/bin/env python3
import json, os
import cv2
import numpy as np
from PIL import Image

OUT_DIR = "/workspace/clock-app-pwa/assets/frosted"
os.makedirs(OUT_DIR, exist_ok=True)

PATHS = {
    "stand": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/6b95fa1f8bc65aa94ea5b4396e59a342c92a415000478c6cb0a61312ce297d3f.jpg",
    "tiptoe": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/504044fea35ca365fe94a8a006b534bedc9d0adeea4248d5ab21148c16b55963.jpg",
    "kneel": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/986ce48b8ffecf3ed02348379c4b29f17b6a6feab52b2bc5e08d66bc182b8492.jpg",
    "sit": "/cursor/stores/user/grok-bot/agents/a169404a-814f-4ea2-a8fa-47cdaa43007b/assets/57630ce1a2c912d14fe954a4f9433785bd725c7170a336b3f8485724016c739d.jpg",
}

ARM_CUT = {
    "stand": {
        "shL": (331, 250), "shR": (535, 250),
        "armpitY": 272, "topL": 344, "topR": 522, "waistY": 442, "hipEndY": 520,
    },
    "tiptoe": {
        "shL": (339, 232), "shR": (527, 232),
        "armpitY": 253, "topL": 351, "topR": 516, "waistY": 412, "hipEndY": 485,
    },
    "kneel": {
        "shL": (317, 330), "shR": (569, 330),
        "armpitY": 358, "topL": 333, "topR": 554, "waistY": 568, "hipEndY": 655,
    },
}

def remove_white_bg(rgb):
    h, w, _ = rgb.shape
    diff = 255.0 - rgb.astype(np.float32)
    dist = np.sqrt(np.sum(diff * diff, axis=2))
    sat = np.max(rgb, axis=2).astype(np.float32) - np.min(rgb, axis=2).astype(np.float32)
    lum = np.mean(rgb, axis=2).astype(np.float32)

    # Neutral light gray/white studio background & soft studio floor shadows
    # Skin/wood/hair/coral/rag all have higher saturation or much lower luminance!
    bg_cand = ((dist < 26) | ((lum > 212) & (sat < 14))).astype(np.uint8)

    n_lab, labels, stats, _ = cv2.connectedComponentsWithStats(bg_cand, connectivity=4)
    border_labels = set(np.unique(np.concatenate([
        labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]
    ])))
    border_labels.discard(0)

    bg_mask = np.zeros((h, w), dtype=np.uint8)
    for i in range(1, n_lab):
        if i in border_labels or stats[i, cv2.CC_STAT_AREA] > 60:
            bg_mask[labels == i] = 1

    fg_raw = 1 - bg_mask
    n_f, flab, fstats, _ = cv2.connectedComponentsWithStats(fg_raw, connectivity=8)
    main_fg = np.zeros_like(fg_raw)
    for i in range(1, n_f):
        if fstats[i, cv2.CC_STAT_AREA] > 200:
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

def trim_hanging_arms(rgba, cfg):
    """Smoothly erase the hanging arms & forearms below the rounded deltoid shoulder cap."""
    h, w, _ = rgba.shape
    yy, xx = np.mgrid[0:h, 0:w]
    shLx, shLy = cfg["shL"]
    shRx, shRy = cfg["shR"]
    apY = cfg["armpitY"]
    topL, topR = cfg["topL"], cfg["topR"]
    hipEndY = cfg["hipEndY"]

    r = rgba[:, :, 0].astype(np.int32)
    g = rgba[:, :, 1].astype(np.int32)
    b = rgba[:, :, 2].astype(np.int32)
    # Coral clothing mask (keep all coral shorts & top 100% untouched!)
    is_coral = (r > 195) & (r - g > 108) & (r - b > 112)
    # Slightly dilate coral mask so we don't nibble its anti-aliased edge
    is_coral = cv2.dilate(is_coral.astype(np.uint8), np.ones((5, 5), np.uint8), iterations=1) > 0

    # Rounded shoulder deltoid cap centered at (shL, shR)
    cap_r = (topR - topL) * 0.145
    in_cap_L = ((xx - (shLx + 5))**2 + (yy - (shLy - 3))**2) < (cap_r**2)
    in_cap_R = ((xx - (shRx - 5))**2 + (yy - (shRy - 3))**2) < (cap_r**2)

    # Erase any non-coral pixels outside the torso core (topL+2 .. topR-2) from armpitY-10 down to hipEndY,
    # except inside the rounded shoulder deltoid caps!
    in_y_band = (yy >= apY - 12) & (yy <= hipEndY)
    erase_L = in_y_band & (xx < topL + 3) & (~in_cap_L) & (~is_coral)
    erase_R = in_y_band & (xx > topR - 3) & (~in_cap_R) & (~is_coral)

    erase = (erase_L | erase_R).astype(np.float32)
    erase = cv2.GaussianBlur(erase, (7, 7), 1.8)
    # Never erase coral pixels
    erase[is_coral] = 0.0

    alpha = rgba[:, :, 3].astype(np.float32) * (1.0 - erase)
    out = rgba.copy()
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return out

meta = {}
previews = []

for name, path in PATHS.items():
    rgb = np.array(Image.open(path).convert("RGB"))
    rgba = remove_white_bg(rgb)
    if name in ARM_CUT:
        rgba = trim_hanging_arms(rgba, ARM_CUT[name])

    a = rgba[:, :, 3]
    ys, xs = np.where(a > 8)
    pad = 8
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(rgba.shape[0], int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(rgba.shape[1], int(xs.max()) + pad + 1)
    cropped = rgba[y0:y1, x0:x1]

    ch, cw, _ = cropped.shape
    target_h = 680
    scale = target_h / ch
    target_w = int(round(cw * scale))
    resized = Image.fromarray(cropped, "RGBA").resize((target_w, target_h), Image.Resampling.LANCZOS)

    out_path = os.path.join(OUT_DIR, f"{name}.webp")
    resized.save(out_path, "WEBP", quality=88, method=6)
    size_kb = os.path.getsize(out_path) / 1024.0

    entry = {"w": target_w, "h": target_h, "size_kb": round(size_kb, 1)}
    if name in ARM_CUT:
        shLx, shLy = ARM_CUT[name]["shL"]
        shRx, shRy = ARM_CUT[name]["shR"]
        entry["shL"] = [round((shLx - x0) / cw, 4), round((shLy - y0) / ch, 4)]
        entry["shR"] = [round((shRx - x0) / cw, 4), round((shRy - y0) / ch, 4)]
        entry["shSpanNorm"] = round((shRx - shLx) / cw, 4)
        entry["shSpanOrigPx"] = shRx - shLx
        entry["origCropH"] = ch
        entry["origCropW"] = cw
    else:
        entry["origCropH"] = ch
        entry["origCropW"] = cw
    meta[name] = entry

    panel = Image.new("RGB", (340, 720), (230, 224, 213))
    ox = (340 - target_w) // 2
    oy = 20
    panel.paste(resized, (ox, oy), resized)
    p_arr = np.array(panel)
    if "shL" in entry:
        for key in ["shL", "shR"]:
            px = int(round(ox + entry[key][0] * target_w))
            py = int(round(oy + entry[key][1] * target_h))
            cv2.drawMarker(p_arr, (px, py), (220, 30, 30), cv2.MARKER_CROSS, 18, 2)
    cv2.putText(p_arr, f"{name} ({size_kb:.0f}KB)", (12, 710), cv2.FONT_HERSHEY_SIMPLEX, 0.65, (40, 40, 45), 2)
    previews.append(p_arr)

sheet = np.hstack(previews)
Image.fromarray(sheet).save("/tmp/frosted_sprites_preview3.png")
print(json.dumps(meta, indent=2))
print("Total KB:", round(sum(v["size_kb"] for v in meta.values()), 1))
