import cv2, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw

ASSET_DIR = "assets/yoga2"
OUT_JSON = os.path.join(ASSET_DIR, "tracks.json")
DBG_DIR = "verify-out/yoga2-all12"
os.makedirs(DBG_DIR, exist_ok=True)

SECTORS = [
    ("sector-12", 0),
    ("sector-12h", 15),
    ("sector-01", 30),
    ("sector-01h", 45),
    ("sector-02", 60),
    ("sector-02h", 75),
    ("sector-03", 90),
    ("sector-03h", 105),
    ("sector-04", 120),
    ("sector-04h", 135),
    ("sector-05", 150),
    ("sector-05h", 165),
    ("sector-06", 180),
    ("sector-06h", 195),
    ("sector-07", 210),
    ("sector-07h", 225),
    ("sector-08", 240),
    ("sector-08h", 255),
    ("sector-09", 270),
    ("sector-09h", 285),
    ("sector-10", 300),
    ("sector-10h", 315),
    ("sector-11", 330),
    ("sector-11h", 345),
]

KF_PINNED = {name for name, _ in SECTORS}

anchor_pil = Image.open(os.path.join(ASSET_DIR, "anchor.webp")).convert("RGB").resize((480, 480), Image.Resampling.LANCZOS)
anchor_bgr = cv2.cvtColor(np.array(anchor_pil), cv2.COLOR_RGB2BGR)
anchor_lab = cv2.cvtColor(anchor_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)

H_IDX, W_IDX = np.indices((480, 480))
KERNEL_3 = np.ones((3, 3), np.uint8)
KERNEL_5 = np.ones((5, 5), np.uint8)
KERNEL_17 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17))
KERNEL_31 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))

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
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, KERNEL_3)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, KERNEL_5)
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

def point_to_segment_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay
    seg_len2 = vx * vx + vy * vy
    if seg_len2 < 1.0:
        return np.hypot(px - ax, py - ay)
    t = np.clip(((px - ax) * vx + (py - ay) * vy) / seg_len2, 0.0, 1.0)
    cx = ax + t * vx
    cy = ay + t * vy
    return np.hypot(px - cx, py - cy)

def build_head_hair_mask(gray, hsv, torso_x, torso_y, crouching):
    # Find her actual dark hair blob above her torso centroid
    tx = torso_x * 480.0
    ty = torso_y * 480.0
    dark_hair = (
        (gray < 78) &
        (hsv[:, :, 1] < 120) &
        (np.abs(W_IDX - tx) < 85.0) &
        (H_IDX < ty - 20.0) &
        (H_IDX > max(0.0, ty - 210.0))
    ).astype(np.uint8) * 255
    dark_hair = cv2.morphologyEx(dark_hair, cv2.MORPH_CLOSE, KERNEL_5)
    num, labels, stats, centroids = cv2.connectedComponentsWithStats(dark_hair, connectivity=8)
    head_mask = np.zeros((480, 480), dtype=np.uint8)
    best_i = -1
    best_area = 0
    for i in range(1, num):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area > best_area:
            best_area = area
            best_i = i
    if best_i > 0 and best_area >= 120:
        hcx, hcy = float(centroids[best_i][0]), float(centroids[best_i][1])
        # Exclude the entire hair blob dilated + face oval right below/around hair
        head_mask[labels == best_i] = 255
        head_mask = cv2.dilate(head_mask, KERNEL_31)
        cv2.ellipse(head_mask, (int(hcx), int(hcy + 16)), (44, 54), 0, 0, 360, 255, -1)
    else:
        hcx = tx
        hcy = (torso_y - (0.20 if crouching else 0.26)) * 480.0
        cv2.ellipse(head_mask, (int(hcx), int(hcy)), (46, 58), 0, 0, 360, 255, -1)
    return head_mask > 0

def find_marker_hand(bgr, fg_diff, rag_xy, deg, prev_pt=None, is_draw_phase=False):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    b = bgr[:, :, 0].astype(np.int16)
    g = bgr[:, :, 1].astype(np.int16)
    r = bgr[:, :, 2].astype(np.int16)

    outfit = (
        ((hsv[:, :, 0] <= 12) | (hsv[:, :, 0] >= 165)) &
        (hsv[:, :, 1] >= 95) & (hsv[:, :, 2] >= 75)
    )
    oy, ox = np.where(outfit)
    torso_y = float(np.median(oy)) / 480.0 if len(oy) > 50 else 0.44
    torso_x = float(np.median(ox)) / 480.0 if len(ox) > 50 else 0.46
    crouching = torso_y > 0.50

    sh_x = torso_x * 480.0
    sh_y = (torso_y - (0.06 if crouching else 0.14)) * 480.0

    blue = (
        (hsv[:, :, 0] >= 90) & (hsv[:, :, 0] <= 135) &
        (hsv[:, :, 1] >= 25) & ((b - r) >= 10)
    )
    skin = (
        (hsv[:, :, 0] >= 4) & (hsv[:, :, 0] <= 26) &
        (hsv[:, :, 1] >= 40) & (hsv[:, :, 1] <= 145) &
        (hsv[:, :, 2] >= 65) & (~outfit) & (~blue)
    )

    head_mask = build_head_hair_mask(gray, hsv, torso_x, torso_y, crouching)

    # Rag exclusion: 90px (0.1875 normalized) circle around blue rag + forearm corridor for skin fallback,
    # and 45px around blue rag for dark marker barrel so crossing hands near center still track the black marker!
    rag_excl_skin = np.zeros((480, 480), dtype=bool)
    rag_excl_marker = np.zeros((480, 480), dtype=bool)
    if rag_xy is not None:
        rx_px, ry_px = rag_xy[0] * 480.0, rag_xy[1] * 480.0
        dist_rag = np.hypot(W_IDX - rx_px, H_IDX - ry_px)
        rag_excl_skin |= (dist_rag <= 90.0)
        rag_excl_marker |= (dist_rag <= 45.0)
        rag_sh_x = sh_x + (18.0 if rx_px >= sh_x else -18.0)
        rag_sh_y = sh_y
        if math.hypot(rx_px - rag_sh_x, ry_px - rag_sh_y) > 45.0:
            dist_arm = point_to_segment_dist(W_IDX, H_IDX, rag_sh_x, rag_sh_y, rx_px, ry_px)
            rag_excl_skin |= (dist_arm <= 30.0)
            rag_excl_marker |= (dist_arm <= 26.0)

    # Exclude lower legs/feet/stool-legs unless reaching downward sectors
    very_low_sector = deg in (150, 180, 210)
    lower_sector = deg in (120, 150, 180, 210, 240)
    if very_low_sector:
        y_valid = H_IDX < int(0.95 * 480)
    elif lower_sector:
        y_valid = H_IDX < int(0.78 * 480)
    else:
        y_valid = H_IDX < int(min(0.63, torso_y + 0.16) * 480)

    rad = math.radians(deg - 90.0)
    vx, vy = math.cos(rad), math.sin(rad)

    # --- PRIMARY DETECTOR: Dark marker barrel/tip adjacent to skin ---
    # Must be genuinely dark, near skin, NOT head/hair, NOT near rag, AND either moving (fg_diff > 14) or near rest marker position
    skin_near = cv2.dilate(skin.astype(np.uint8) * 255, KERNEL_17) > 0
    near_rest_m = np.hypot(W_IDX - REST_MX * 480.0, H_IDX - REST_MY * 480.0) < 70.0
    # Anatomical arm reach around her shoulders (max ~205px in 480px frame)
    arm_reach = np.hypot(W_IDX - sh_x, H_IDX - sh_y) <= 215.0
    # Wooden stool is bottom-right warm brown; exclude stool pixels from skin so stool cannot bridge to body
    stool_zone = (W_IDX > int(0.66 * 480)) & (H_IDX > int(0.52 * 480))
    stool_brown = stool_zone & (fg_diff < 28.0)
    skin_clean = skin & (~stool_brown)

    # Connected-to-body mask: marker hand MUST be on the same connected component as her coral-red outfit
    # (prevents jumping to disconnected stool, wall edges, or background shadows!)
    body_union = cv2.dilate(((outfit | skin_clean).astype(np.uint8) * 255), KERNEL_17)
    bnum, blabels = cv2.connectedComponents(body_union, connectivity=8)
    outfit_labels = np.unique(blabels[outfit])
    outfit_labels = outfit_labels[outfit_labels > 0]
    on_body = np.isin(blabels, outfit_labels) if len(outfit_labels) > 0 else np.ones((480, 480), dtype=bool)
    on_body = cv2.dilate(on_body.astype(np.uint8) * 255, KERNEL_17) > 0

    skin_near = cv2.dilate(skin_clean.astype(np.uint8) * 255, KERNEL_17) > 0
    fg_ok = np.where(stool_zone, fg_diff > 28.0, (fg_diff > 10.0) | near_rest_m)

    # Local-contrast dark marker barrel/tip detector (catches thin 2-4px black marker in 480p H.264)
    local_bg = cv2.GaussianBlur(gray, (15, 15), 0).astype(np.int16)
    local_dark = (local_bg - gray.astype(np.int16)) >= 22
    # Exclude narrow inner-thigh shadow gap below shorts for non-lower sectors
    thigh_gap = np.zeros((480, 480), dtype=bool)
    if not lower_sector:
        thigh_gap = (np.abs(W_IDX - sh_x) < 34.0) & (H_IDX > int((torso_y + 0.08) * 480))

    dark_marker = (
        ((gray < 108) & local_dark) &
        (hsv[:, :, 1] < 85) &
        (~outfit) & (~blue) & (~head_mask) & (~rag_excl_marker) & (~thigh_gap) & y_valid &
        arm_reach & on_body & skin_near & fg_ok
    ).astype(np.uint8) * 255
    dark_marker = cv2.morphologyEx(dark_marker, cv2.MORPH_CLOSE, KERNEL_3)

    num, labels, stats, centroids = cv2.connectedComponentsWithStats(dark_marker, connectivity=8)
    best_marker = None
    best_m_score = -1e9
    for i in range(1, num):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < 5 or area > 750:
            continue
        w_box = int(stats[i, cv2.CC_STAT_WIDTH])
        h_box = int(stats[i, cv2.CC_STAT_HEIGHT])
        cx, cy = float(centroids[i][0]), float(centroids[i][1])
        aspect = max(w_box, h_box) / max(1.0, min(w_box, h_box))
        comp = (labels == i)
        mean_dark = float(255.0 - gray[comp].mean())
        mean_fg = float(fg_diff[comp].mean())
        proj = (cx - 240.0) * vx + (cy - 240.0) * vy
        dist_sh = math.hypot(cx - sh_x, cy - sh_y)

        # Penalize huge blob shadows under limbs
        if area > 350 and aspect < 1.6:
            continue

        sc = mean_dark * 0.55 + min(area, 90) * 0.45 + min(aspect, 4.5) * 16.0 + min(mean_fg, 35.0) * 0.7
        if is_draw_phase:
            sc += proj * 0.85 + dist_sh * 0.55
        else:
            sc += dist_sh * 0.15
        if prev_pt is not None:
            dprev = math.hypot(cx - prev_pt[0] * 480.0, cy - prev_pt[1] * 480.0)
            sc -= dprev * (0.65 if not is_draw_phase else 0.35)
            if dprev > 70.0:
                sc -= (dprev - 70.0) * 3.5
        if sc > best_m_score:
            best_m_score = sc
            cys, cxs = np.where(comp)
            if is_draw_phase and len(cxs) >= 4:
                cproj = (cxs - sh_x) * vx + (cys - sh_y) * vy
                tip_idx = int(np.argmax(cproj))
                tx, ty = float(cxs[tip_idx]), float(cys[tip_idx])
                best_marker = (0.4 * cx + 0.6 * tx, 0.4 * cy + 0.6 * ty, area)
            else:
                best_marker = (cx, cy, area)

    if best_marker is not None:
        return (best_marker[0] / 480.0, best_marker[1] / 480.0, min(1.0, best_marker[2] / 35.0))

    # --- FALLBACK DETECTOR: Moving skin hand outside 90px rag exclusion + rag arm + head ---
    moving = (fg_diff > 18.0) & (~outfit) & (~blue) & (~head_mask) & (~rag_excl_skin) & y_valid & arm_reach & on_body & (~stool_brown)
    cand = (moving & skin_clean).astype(np.uint8) * 255
    cand = cv2.morphologyEx(cand, cv2.MORPH_OPEN, KERNEL_3)
    cand = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, KERNEL_5)

    ys, xs = np.where(cand > 0)
    if len(xs) < 20:
        return None

    torso_core = (np.abs(xs - sh_x) < 28) & (ys > (torso_y - 0.10) * 480.0) & (ys < (torso_y + 0.16) * 480.0)
    valid = ~torso_core
    if valid.sum() >= 20:
        xs, ys = xs[valid], ys[valid]

    dist_sh = np.hypot(xs - sh_x, ys - sh_y)
    proj = (xs - 240.0) * vx + (ys - 240.0) * vy
    score = dist_sh * 0.70 + proj * (0.65 if is_draw_phase else 0.20)
    if prev_pt is not None:
        dist_prev = np.hypot(xs - prev_pt[0] * 480.0, ys - prev_pt[1] * 480.0)
        score = score - dist_prev * 0.55 - np.maximum(0.0, dist_prev - 70.0) * 3.0

    k = max(10, int(len(score) * 0.10))
    top_idx = np.argpartition(score, -k)[-k:]
    mx = float(np.median(xs[top_idx])) / 480.0
    my = float(np.median(ys[top_idx])) / 480.0
    return (mx, my, min(1.0, len(xs) / 220.0))


def detect_body_anchors(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    b = bgr[:, :, 0].astype(np.int16)
    g = bgr[:, :, 1].astype(np.int16)
    r = bgr[:, :, 2].astype(np.int16)

    coral = (
        ((hsv[:, :, 0] <= 11) | (hsv[:, :, 0] >= 166)) &
        (hsv[:, :, 1] >= 110) & (hsv[:, :, 2] >= 80) &
        ((r - g) >= 52) & ((r - b) >= 52)
    ).astype(np.uint8) * 255
    coral = cv2.morphologyEx(coral, cv2.MORPH_OPEN, KERNEL_5)
    coral = cv2.morphologyEx(coral, cv2.MORPH_CLOSE, KERNEL_5)

    num, labels, stats, centroids = cv2.connectedComponentsWithStats(coral, connectivity=8)
    clean = np.zeros_like(coral)
    comps = []
    for i in range(1, num):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area >= 420:
            clean[labels == i] = 255
            comps.append((float(centroids[i][1]), float(centroids[i][0]), area, i))
    ys, xs = np.where(clean > 0)
    if len(xs) < 60:
        return (0.53, 0.25, 0.41, 0.25, 0.47, 0.14, 0.47, 0.40)

    tx = float(np.median(xs)) / 480.0
    ty = float(np.median(ys)) / 480.0

    comps.sort(key=lambda c: c[0])
    if len(comps) >= 2 and comps[0][0] < comps[1][0] - 18:
        bra_mask = (labels == comps[0][3])
        bys, bxs = np.where(bra_mask)
    else:
        y_min = float(np.percentile(ys, 2))
        y_max = float(np.percentile(ys, 98))
        bra_cut = y_min + (y_max - y_min) * 0.42
        m = ys <= bra_cut
        bxs, bys = xs[m], ys[m]

    bra_cx = float(np.median(bxs))
    bra_top = float(np.percentile(bys, 8))
    bra_x_lo = float(np.percentile(bxs, 4))
    bra_x_hi = float(np.percentile(bxs, 96))
    bra_w = max(24.0, bra_x_hi - bra_x_lo)

    rsx = (bra_x_lo - max(3.0, min(10.0, bra_w * 0.08))) / 480.0
    lsx = (bra_x_hi + max(3.0, min(10.0, bra_w * 0.08))) / 480.0
    sh_y = (bra_top + 4.0) / 480.0

    dark_hair = (
        (gray < 82) & (hsv[:, :, 1] < 120) &
        (np.abs(W_IDX - bra_cx) < 70.0) &
        (H_IDX < bra_top - 4.0) &
        (H_IDX > max(0.0, bra_top - 115.0))
    )
    hys, hxs = np.where(dark_hair)
    if len(hxs) > 40:
        hx = float(np.median(hxs)) / 480.0
        hy = (float(np.median(hys)) + 10.0) / 480.0
    else:
        hx = bra_cx / 480.0
        hy = max(0.08, sh_y - 0.10)

    return (lsx, sh_y, rsx, sh_y, hx, hy, tx, ty)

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

only_sectors = set(sys.argv[1:]) if len(sys.argv) > 1 else None
tracks = json.load(open(OUT_JSON)) if (only_sectors and os.path.exists(OUT_JSON)) else {}

for name, deg in SECTORS:
    if only_sectors and name not in only_sectors:
        continue
    path = os.path.join(ASSET_DIR, f"{name}.mp4")
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    nframes = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    dur = nframes / fps

    times = []
    rxs, rys = [], []
    mxs, mys = [], []
    lsxs, lsys, rsxs, rsys, hxs, hys, txs, tys = [], [], [], [], [], [], [], []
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

        is_draw_phase = (t >= 2.55 and t <= 4.35)
        mhand = find_marker_hand(frame, fg_diff, (rx, ry), deg, prev_pt=prev_m, is_draw_phase=is_draw_phase)
        if mhand is not None:
            mx, my, _ = mhand
            prev_m = (mx, my)
        else:
            mx, my = prev_m[0], prev_m[1]

        times.append(t)
        rxs.append(rx); rys.append(ry)
        mxs.append(mx); mys.append(my)
        lsx, lsy, rsx, rsy, hx, hy, tx, ty = detect_body_anchors(frame)
        lsxs.append(lsx); lsys.append(lsy); rsxs.append(rsx); rsys.append(rsy)
        hxs.append(hx); hys.append(hy); txs.append(tx); tys.append(ty)

    cap.release()

    times = np.array(times)
    rxs = smooth_series(np.array(rxs), 5)
    rys = smooth_series(np.array(rys), 5)
    mxs = smooth_series(np.array(mxs), 5)
    mys = smooth_series(np.array(mys), 5)
    lsxs = smooth_series(np.array(lsxs), 7)
    lsys = smooth_series(np.array(lsys), 7)
    rsxs = smooth_series(np.array(rsxs), 7)
    rsys = smooth_series(np.array(rsys), 7)
    hxs = smooth_series(np.array(hxs), 7)
    hys = smooth_series(np.array(hys), 7)
    txs = smooth_series(np.array(txs), 7)
    tys = smooth_series(np.array(tys), 7)

    rad = math.radians(deg - 90.0)
    vx, vy = math.cos(rad), math.sin(rad)

    if name in KF_PINNED:
        w_mask = (times >= 1.05) & (times <= 2.35)
        rag_proj = (rxs - 0.5) * vx + (rys - 0.5) * vy
        w_idx = np.where(w_mask)[0]
        if len(w_idx) >= 4:
            peak_i = w_idx[int(np.argmax(rag_proj[w_idx]))]
            after = w_idx[w_idx >= peak_i]
            end_i = after[int(np.argmin(np.abs(rag_proj[after])))] if len(after) >= 3 else w_idx[-1]
            w0 = float(times[peak_i])
            w1 = float(times[end_i])
            if w1 - w0 < 0.55:
                w0, w1 = 1.20, 2.15
        else:
            w0, w1 = 1.20, 2.15

        d_mask = (times >= 2.60) & (times <= 4.10)
        m_proj = (mxs - 0.5) * vx + (mys - 0.5) * vy
        d_idx = np.where(d_mask)[0]
        if len(d_idx) >= 4:
            max_p = float(np.max(m_proj[d_idx]))
            near_peak = d_idx[m_proj[d_idx] >= max_p - 0.015]
            peak_i = int(near_peak[-1]) if len(near_peak) > 0 else d_idx[int(np.argmax(m_proj[d_idx]))]
            before = d_idx[d_idx <= peak_i]
            start_i = before[int(np.argmin(m_proj[before]))] if len(before) >= 3 else d_idx[0]
            d0 = float(times[start_i])
            d1 = float(times[peak_i])
            if d1 - d0 < 0.55:
                d0, d1 = 2.80, 3.80
        else:
            d0, d1 = 2.80, 3.80
        w_peak = float(np.hypot(rxs - REST_RX, rys - REST_RY)[w_mask].max())
        d_peak = float(np.hypot(mxs - REST_MX, mys - REST_MY)[d_mask].max())
    else:
        w_mask = (times >= 0.40) & (times <= 2.45)
        rag_disp = np.hypot(rxs - REST_RX, rys - REST_RY)
        m_disp = np.hypot(mxs - REST_MX, mys - REST_MY)
        w_rag_peak = float(rag_disp[w_mask].max())
        w_m_peak = float(m_disp[w_mask].max())
        if w_rag_peak < 0.12 and w_m_peak > 0.18:
            w_src = m_disp; w_peak = w_m_peak
            for i in range(len(times)):
                if times[i] <= 2.45:
                    rxs[i], rys[i] = mxs[i], mys[i]
        else:
            w_src = rag_disp; w_peak = w_rag_peak
        w_thresh = max(0.08, w_peak * 0.42)
        w_active = np.where(w_mask & (w_src >= w_thresh))[0]
        if len(w_active) >= 4:
            w0, w1 = float(times[w_active[0]]), float(times[w_active[-1]])
            if w1 - w0 < 0.65:
                mid = 0.5 * (w0 + w1)
                w0, w1 = max(0.45, mid - 0.45), min(2.45, mid + 0.45)
        else:
            w0, w1 = 0.85, 2.20

        d_min_t = max(w1 + 0.12, 2.45)
        d_mask = (times >= d_min_t) & (times <= 4.50)
        d_m_peak = float(m_disp[d_mask].max())
        d_rag_peak = float(rag_disp[d_mask].max())
        if d_rag_peak > d_m_peak * 1.25 and d_rag_peak > 0.25:
            d_src = rag_disp; d_peak = d_rag_peak
            for i in range(len(times)):
                if times[i] >= d_min_t:
                    mxs[i], mys[i] = rxs[i], rys[i]
        else:
            d_src = m_disp; d_peak = d_m_peak
        d_thresh = max(0.08, d_peak * 0.42)
        d_active = np.where(d_mask & (d_src >= d_thresh))[0]
        if len(d_active) >= 4:
            d0, d1 = float(times[d_active[0]]), float(times[d_active[-1]])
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
            round(float(lsxs[i]), 3),
            round(float(lsys[i]), 3),
            round(float(rsxs[i]), 3),
            round(float(rsys[i]), 3),
            round(float(hxs[i]), 3),
            round(float(hys[i]), 3),
            round(float(txs[i]), 3),
            round(float(tys[i]), 3),
        ])

    entry = {
        "deg": deg,
        "duration": round(dur, 3),
        "wipe": [round(w0, 2), round(w1, 2)],
        "draw": [round(d0, 2), round(d1, 2)],
        "points": pts,
    }
    if name in KF_PINNED:
        entry["kfPinned"] = True
    tracks[name] = entry
    print(f"{name:9s} deg={deg:3d} kf={name in KF_PINNED} wipe=[{w0:.2f}, {w1:.2f}] (peak={w_peak:.2f}) draw=[{d0:.2f}, {d1:.2f}] (peak={d_peak:.2f})")

with open(OUT_JSON, "w") as f:
    json.dump(tracks, f, separators=(",", ":"))
print("Wrote", OUT_JSON, os.path.getsize(OUT_JSON), "bytes")

if not only_sectors:
    sample_ts = [0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.2, 3.6, 4.0, 4.4]
    tw, th = 160, 160
    sheet = Image.new("RGB", (len(sample_ts) * tw, len(SECTORS) * (th + 20)), (18, 20, 26))
    draw = ImageDraw.Draw(sheet)
    for r, (name, deg) in enumerate(SECTORS):
        tr = tracks[name]; pts = tr["points"]; w0, w1 = tr["wipe"]; d0, d1 = tr["draw"]
        cap = cv2.VideoCapture(os.path.join(ASSET_DIR, f"{name}.mp4"))
        fps = cap.get(cv2.CAP_PROP_FPS) or 24.0; nframes = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        for c, t in enumerate(sample_ts):
            fidx = min(nframes - 1, max(0, int(round(t * fps))))
            cap.set(cv2.CAP_PROP_POS_FRAMES, fidx)
            ok, frame = cap.read()
            if not ok: continue
            im = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)).resize((tw, th), Image.Resampling.LANCZOS)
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
    dbg_path = os.path.join(DBG_DIR, "tracker_sheet.png")
    sheet.save(dbg_path)
    print("Saved debug sheet:", dbg_path)
