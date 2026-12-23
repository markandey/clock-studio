
import cv2, json, math, os
import numpy as np
from PIL import Image, ImageDraw

ASSET_DIR = "assets/yoga2"
OUT_JSON = os.path.join(ASSET_DIR, "tracks.json")
DBG_DIR = "verify-out/yoga2-inspect"
os.makedirs(DBG_DIR, exist_ok=True)

SECTORS = [
    ("sector-12", 0),
    ("sector-01", 30),
    ("sector-02", 60),
    ("sector-03", 90),
    ("sector-04", 120),
    ("sector-05", 150),
    ("sector-06", 180),
    ("sector-07", 210),
    ("sector-08", 240),
    ("sector-09", 270),
    ("sector-10", 300),
    ("sector-11", 330),
]

anchor_pil = Image.open(os.path.join(ASSET_DIR, "anchor.webp")).convert("RGB").resize((480, 480), Image.Resampling.LANCZOS)
anchor_bgr = cv2.cvtColor(np.array(anchor_pil), cv2.COLOR_RGB2BGR)
anchor_lab = cv2.cvtColor(anchor_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

H_IDX, W_IDX = np.indices((480, 480))

def find_blue_rag(bgr, prev_pt=None, prefer_moving=None):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    b = bgr[:, :, 0].astype(np.int16)
    g = bgr[:, :, 1].astype(np.int16)
    r = bgr[:, :, 2].astype(np.int16)
    mask = (
        (hsv[:, :, 0] >= 92) & (hsv[:, :, 0] <= 132) &
        (hsv[:, :, 1] >= 28) & (hsv[:, :, 2] >= 95) &
        ((b - r) >= 12) & ((b - g) >= 2)
    ).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    num, labels, stats, centroids = cv2.connectedComponentsWithStats(mask, connectivity=8)
    best = None
    best_score = -1.0
    for i in range(1, num):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < 25 or area > 4500:
            continue
        cx, cy = float(centroids[i][0]), float(centroids[i][1])
        score = float(area)
        if prev_pt is not None:
            dist = math.hypot(cx - prev_pt[0], cy - prev_pt[1])
            score *= math.exp(-dist / 140.0)
        if prefer_moving is not None:
            comp_mask = (labels == i)
            mov = float(prefer_moving[comp_mask].mean())
            score *= (0.4 + mov * 1.6)
        if score > best_score:
            best_score = score
            best = (cx, cy, area)
    if best is None:
        return None
    return (best[0] / 480.0, best[1] / 480.0, min(1.0, best[2] / 180.0))

rest_rag = find_blue_rag(anchor_bgr)
REST_RX, REST_RY = (rest_rag[0], rest_rag[1]) if rest_rag else (0.60, 0.55)
REST_MX, REST_MY = 0.37, 0.50

def find_marker_hand(bgr, fg_diff, rag_xy, deg, prev_pt=None):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    b = bgr[:, :, 0].astype(np.int16)
    g = bgr[:, :, 1].astype(np.int16)
    r = bgr[:, :, 2].astype(np.int16)

    outfit = (
        ((hsv[:, :, 0] <= 12) | (hsv[:, :, 0] >= 165)) &
        (hsv[:, :, 1] >= 95) & (hsv[:, :, 2] >= 75)
    )
    # Dynamically detect whether she is currently crouching based on outfit centroid y
    oy, ox = np.where(outfit)
    torso_y = float(np.median(oy)) / 480.0 if len(oy) > 50 else 0.44
    torso_x = float(np.median(ox)) / 480.0 if len(ox) > 50 else 0.46
    crouching = torso_y > 0.52

    blue = (
        (hsv[:, :, 0] >= 90) & (hsv[:, :, 0] <= 135) &
        (hsv[:, :, 1] >= 25) & ((b - r) >= 10)
    )
    skin = (
        (hsv[:, :, 0] >= 4) & (hsv[:, :, 0] <= 26) &
        (hsv[:, :, 1] >= 22) & (hsv[:, :, 1] <= 145) &
        (hsv[:, :, 2] >= 65) & (~outfit) & (~blue)
    )
    moving = (fg_diff > 18.0) & (~outfit) & (~blue)

    if crouching:
        moving = moving & (H_IDX > int(0.35 * 480))
    else:
        # Standing: exclude lower legs & knees (y > 0.62)
        moving = moving & (H_IDX < int(0.62 * 480))

    if rag_xy is not None:
        rx_px, ry_px = rag_xy[0] * 480.0, rag_xy[1] * 480.0
        dist_rag = np.hypot(W_IDX - rx_px, H_IDX - ry_px)
        moving = moving & (dist_rag > 38.0)

    cand = (moving & skin).astype(np.uint8) * 255
    cand = cv2.morphologyEx(cand, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    cand = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    ys, xs = np.where(cand > 0)
    if len(xs) < 25:
        return None

    sh_x = torso_x * 480.0
    sh_y = (torso_y - (0.04 if crouching else 0.14)) * 480.0

    # Exclude head/neck/torso core when standing
    if not crouching:
        head_core = (np.abs(xs - sh_x) < 26) & (ys > (torso_y - 0.34) * 480.0) & (ys < (torso_y + 0.14) * 480.0)
        # Keep above-head reaches (y < 0.16)
        valid = (~head_core) | (ys < 0.16 * 480.0)
        if valid.sum() >= 20:
            xs, ys = xs[valid], ys[valid]

    dx = xs - sh_x
    dy = ys - sh_y
    dist_sh = np.hypot(dx, dy)

    rad = math.radians(deg - 90.0)
    vx, vy = math.cos(rad), math.sin(rad)
    proj = (xs - 240.0) * vx + (ys - 240.0) * vy

    # Strong distal reach score (prefer outstretched hand tip over shoulder/chest)
    score = dist_sh * 0.85 + proj * 0.35
    if prev_pt is not None:
        dist_prev = np.hypot(xs - prev_pt[0] * 480.0, ys - prev_pt[1] * 480.0)
        score = score - dist_prev * 0.15

    k = max(10, int(len(score) * 0.10))
    top_idx = np.argpartition(score, -k)[-k:]
    mx = float(np.median(xs[top_idx])) / 480.0
    my = float(np.median(ys[top_idx])) / 480.0
    conf = min(1.0, len(xs) / 220.0)
    return (mx, my, conf)

def smooth_series(arr, win=5):
    n = len(arr)
    out = np.copy(arr)
    half = win // 2
    for i in range(n):
        a = max(0, i - half)
        b = min(n, i + half + 1)
        out[i] = np.median(arr[a:b])
    out2 = np.copy(out)
    for i in range(1, n - 1):
        out2[i] = 0.25 * out[i - 1] + 0.5 * out[i] + 0.25 * out[i + 1]
    return out2

tracks = {}

for name, deg in SECTORS:
    path = os.path.join(ASSET_DIR, f"{name}.mp4")
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    nframes = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    dur = nframes / fps

    times = []
    rxs, rys = [], []
    mxs, mys = [], []
    prev_rag_px = (REST_RX * 480.0, REST_RY * 480.0)
    prev_m = (REST_MX, REST_MY)

    for fidx in range(nframes):
        ok, frame = cap.read()
        if not ok:
            break
        t = fidx / fps
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB).astype(np.float32)
        fg_diff = np.linalg.norm(lab - anchor_lab, axis=2)
        mov_prob = np.clip((fg_diff - 10.0) / 25.0, 0.0, 1.0)

        rag = find_blue_rag(frame, prev_pt=prev_rag_px, prefer_moving=mov_prob)
        if rag is not None:
            rx, ry, _ = rag
            prev_rag_px = (rx * 480.0, ry * 480.0)
        else:
            rx, ry = prev_rag_px[0] / 480.0, prev_rag_px[1] / 480.0

        mhand = find_marker_hand(frame, fg_diff, (rx, ry), deg, prev_pt=prev_m)
        if mhand is not None:
            mx, my, _ = mhand
            prev_m = (mx, my)
        else:
            mx, my = prev_m[0], prev_m[1]

        times.append(t)
        rxs.append(rx); rys.append(ry)
        mxs.append(mx); mys.append(my)

    cap.release()

    times = np.array(times)
    rxs = smooth_series(np.array(rxs), 5)
    rys = smooth_series(np.array(rys), 5)
    mxs = smooth_series(np.array(mxs), 5)
    mys = smooth_series(np.array(mys), 5)

    # First-half wipe detection: check if blue rag moved; if not (e.g. sector-10, 11), use active moving hand!
    w_mask = (times >= 0.40) & (times <= 2.45)
    rag_disp = np.hypot(rxs - REST_RX, rys - REST_RY)
    m_disp = np.hypot(mxs - REST_MX, mys - REST_MY)
    w_rag_peak = float(rag_disp[w_mask].max())
    w_m_peak = float(m_disp[w_mask].max())

    if w_rag_peak < 0.12 and w_m_peak > 0.18:
        # In this clip she wiped with her right hand while blue rag stayed at hip
        w_src = m_disp
        w_peak = w_m_peak
        for i in range(len(times)):
            if times[i] <= 2.45:
                rxs[i], rys[i] = mxs[i], mys[i]
    else:
        w_src = rag_disp
        w_peak = w_rag_peak

    w_thresh = max(0.08, w_peak * 0.42)
    w_active = np.where(w_mask & (w_src >= w_thresh))[0]
    if len(w_active) >= 4:
        w0 = float(times[w_active[0]])
        w1 = float(times[w_active[-1]])
        if w1 - w0 < 0.65:
            mid = 0.5 * (w0 + w1)
            w0, w1 = max(0.45, mid - 0.45), min(2.45, mid + 0.45)
    else:
        w0, w1 = 0.85, 2.20

    # Second-half draw detection: check if marker hand moved; if blue rag did the second reach (e.g. sector-04), use it!
    d_min_t = max(w1 + 0.12, 2.45)
    d_mask = (times >= d_min_t) & (times <= 4.50)
    d_m_peak = float(m_disp[d_mask].max())
    d_rag_peak = float(rag_disp[d_mask].max())

    if d_rag_peak > d_m_peak * 1.25 and d_rag_peak > 0.25:
        d_src = rag_disp
        d_peak = d_rag_peak
        for i in range(len(times)):
            if times[i] >= d_min_t:
                mxs[i], mys[i] = rxs[i], rys[i]
    else:
        d_src = m_disp
        d_peak = d_m_peak

    d_thresh = max(0.08, d_peak * 0.42)
    d_active = np.where(d_mask & (d_src >= d_thresh))[0]
    if len(d_active) >= 4:
        d0 = float(times[d_active[0]])
        d1 = float(times[d_active[-1]])
        if d1 - d0 < 0.65:
            mid = 0.5 * (d0 + d1)
            d0, d1 = max(d_min_t, mid - 0.45), min(4.50, mid + 0.45)
    else:
        d0, d1 = max(w1 + 0.18, 2.65), 4.25

    pts = []
    for i in range(0, len(times), 2):
        pts.append([
            round(float(times[i]), 3),
            round(float(rxs[i]), 4),
            round(float(rys[i]), 4),
            round(float(mxs[i]), 4),
            round(float(mys[i]), 4),
        ])

    tracks[name] = {
        "deg": deg,
        "duration": round(dur, 3),
        "wipe": [round(w0, 2), round(w1, 2)],
        "draw": [round(d0, 2), round(d1, 2)],
        "points": pts,
    }
    print(f"{name:9s} deg={deg:3d} wipe=[{w0:.2f}, {w1:.2f}] (peak={w_peak:.2f}) draw=[{d0:.2f}, {d1:.2f}] (peak={d_peak:.2f})")

with open(OUT_JSON, "w") as f:
    json.dump(tracks, f, separators=(",", ":"))
print("Wrote", OUT_JSON, os.path.getsize(OUT_JSON), "bytes")

# Render debug contact sheet
sample_ts = [0.6, 1.0, 1.4, 1.8, 2.2, 2.7, 3.2, 3.7, 4.2]
tw, th = 160, 160
sheet = Image.new("RGB", (len(sample_ts) * tw, len(SECTORS) * (th + 20)), (18, 20, 26))
draw = ImageDraw.Draw(sheet)

for r, (name, deg) in enumerate(SECTORS):
    tr = tracks[name]
    pts = tr["points"]
    cap = cv2.VideoCapture(os.path.join(ASSET_DIR, f"{name}.mp4"))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    nframes = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    w0, w1 = tr["wipe"]
    d0, d1 = tr["draw"]

    for c, t in enumerate(sample_ts):
        fidx = min(nframes - 1, max(0, int(round(t * fps))))
        cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
        ok, frame = cap.read()
        if not ok: continue
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        im = Image.fromarray(rgb).resize((tw, th), Image.Resampling.LANCZOS)
        y0 = r * (th + 20)
        sheet.paste(im, (c * tw, y0 + 20))

        p = min(pts, key=lambda q: abs(q[0] - t))
        rx, ry, mx, my = p[1], p[2], p[3], p[4]

        phase = "W" if w0 <= t <= w1 else ("D" if d0 <= t <= d1 else "-")
        col = (80, 230, 255) if phase == "W" else ((255, 110, 110) if phase == "D" else (180, 185, 195))
        draw.text((c * tw + 3, y0 + 3), f"{name[-2:]} {t:.1f}s [{phase}]", fill=col)

        cr = 7 if phase == "W" else 4
        cx, cy = c * tw + rx * tw, y0 + 20 + ry * th
        draw.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), outline=(0, 240, 255), width=2)

        mr = 7 if phase == "D" else 4
        mxp, myp = c * tw + mx * tw, y0 + 20 + my * th
        draw.ellipse((mxp - mr, myp - mr, mxp + mr, myp + mr), outline=(255, 50, 50), width=2)
    cap.release()

dbg_path = os.path.join(DBG_DIR, "tracker_debug_sheet_v2.png")
sheet.save(dbg_path)
print("Saved debug sheet:", dbg_path)
