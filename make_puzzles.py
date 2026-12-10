"""
K-Findy photo pipeline: turns each photo into a set of ready-made, checked differences.

Run once on a computer (not in the game). For every photo it:
  1. finds separate objects with Segment Anything (a cup, a sign, a fruit),
  2. makes three versions of each object: missing (background painted back in by LaMa),
     a different colour, and an obviously different size,
  3. saves every edited object as a small patch, packed into one sheet per photo.

The game then draws a photo and lays a few patches on top. Answers are the patches'
own boxes, so they are exact. Usage:
  python make_puzzles.py segment  <photos_dir> <work_dir>          # step 1, slow
  python make_puzzles.py edit     <work_dir>                       # step 2, slow
  python make_puzzles.py review   <work_dir>                       # proof sheets to check by eye
  python make_puzzles.py pack     <work_dir> <public_dir> <json>   # step 3, applies rejects.json
"""
import json, math, os, re, sys, time
import numpy as np
import cv2

MODELS = os.environ.get('KFINDY_MODELS', '/home/claude/models')
HERE = os.path.dirname(os.path.abspath(__file__))

def unescape(name):
    """Zips made on a Mac store some characters as #Uxxxx (e.g. Riverside#U2019s = Riverside’s)."""
    return re.sub(r'#U([0-9A-Fa-f]{4})', lambda m: chr(int(m.group(1), 16)), name)

def slug(name):
    s = re.sub(r'[’\']', '', unescape(name).lower())
    s = re.sub(r'[^a-z0-9]+', '-', s).strip('-')
    return re.sub(r'^(a|the)-', '', s)

def title_of(name):
    t = unescape(os.path.splitext(name)[0]).replace('NIght', 'Night').replace(' Find-It Scene', '')
    return t[:1].upper() + t[1:]

def load_rgb(path):
    return cv2.cvtColor(cv2.imread(path, cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)

def save_rgb(path, rgb):
    cv2.imwrite(path, cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))

# ---------------------------------------------------------------- step 1
SAM_WIDTH = 1024

def segment(photos_dir, work):
    import torch
    from torchvision.models.detection import maskrcnn_resnet50_fpn_v2, MaskRCNN_ResNet50_FPN_V2_Weights
    from segment_anything import sam_model_registry
    torch.set_num_threads(os.cpu_count() or 2)
    detector = maskrcnn_resnet50_fpn_v2(weights=MaskRCNN_ResNet50_FPN_V2_Weights.COCO_V1).eval()
    sam = sam_model_registry['vit_b'](checkpoint=os.path.join(MODELS, 'sam_vit_b.pth'))
    only = os.environ.get('KF_ONLY')
    side = int(os.environ.get('KF_POINTS', 34))
    for name in sorted(os.listdir(photos_dir)):
        if not name.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')): continue
        pid = slug(os.path.splitext(name)[0])
        if only and only not in pid: continue
        out = os.path.join(work, pid)
        if os.path.exists(os.path.join(out, 'candidates.npz')): continue
        os.makedirs(out, exist_ok=True)
        img = load_rgb(os.path.join(photos_dir, name))
        H, W = img.shape[:2]
        k = SAM_WIDTH / W
        small = cv2.resize(img, (SAM_WIDTH, round(H * k)), interpolation=cv2.INTER_AREA)
        t0 = time.time()
        # People are never changed: a blue hand or a missing leg is creepy, not fun.
        with torch.no_grad():
            r = detector([torch.from_numpy(small.transpose(2, 0, 1).astype(np.float32) / 255)])[0]
        people = np.zeros(small.shape[:2], bool)
        things = []
        for box, label, score, m in zip(r['boxes'].numpy(), r['labels'].numpy(), r['scores'].numpy(), r['masks'].numpy()):
            if label == 1 and score > 0.3: people |= m[0] > 0.35
            elif label != 1 and score > 0.5: things.append(box)
        if os.environ.get('KF_CROWD'):
            # Crowded photos: only the people's cores are off limits, so things they hold or sit beside can still change.
            people = cv2.erode(people.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
        else:
            people = cv2.dilate(people.astype(np.uint8), np.ones((11, 11), np.uint8)).astype(bool)
        raw = find_masks(sam, small, people, side)
        np.savez_compressed(os.path.join(out, 'raw.npz'), q=np.array([r[0] for r in raw]), low=np.array([r[1] for r in raw]),
                            people=people, things=np.array(things).reshape(-1, 4))
        cands = pick_candidates(small, expand(raw, small.shape[:2]), people, things, int(os.environ.get('KF_LIMIT', 20)))
        full = []
        for c in cands:
            c.pop('seg')
            seg = cv2.resize(c.pop('logits'), (W, H), interpolation=cv2.INTER_LINEAR) > 0
            c['bbox'] = bbox_of(seg); c['area'] = int(seg.sum()); full.append(seg)
        np.savez_compressed(os.path.join(out, 'candidates.npz'), masks=np.array(full, dtype=bool).reshape(len(full), H, W))
        meta = {'id': pid, 'title': title_of(name), 'source': name, 'width': W, 'height': H,
                'candidates': cands}
        json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'), indent=1)
        save_rgb(os.path.join(out, 'original.png'), img)
        print(f'{pid}: {int(people.mean() * 100)}% people -> {len(cands)} candidates in {time.time() - t0:.0f}s', flush=True)

def find_masks(sam, small, people, side):
    """A lean Segment Anything sweep: prompt a grid of points (skipping people), keep confident,
    stable masks, judged at low resolution so it stays quick on a laptop CPU."""
    import torch
    from segment_anything import SamPredictor
    pred = SamPredictor(sam)
    pred.set_image(small)
    h, w = small.shape[:2]
    g = (np.arange(side) + 0.5) / side
    pts = np.array([[x * w, y * h] for y in g for x in g if not people[min(h - 1, int(y * h)), min(w - 1, int(x * w))]])
    long = 1024
    sc = long / max(h, w)
    vh, vw = int(round(h * sc / 4)), int(round(w * sc / 4))
    lo, hi = min(0.0007, float(os.environ.get('KF_MINAREA', 0.0008)) * 0.85) * vh * vw, 0.022 * vh * vw
    found = []
    with torch.no_grad():
        for i in range(0, len(pts), 64):
            p = torch.as_tensor(pred.transform.apply_coords(pts[i:i + 64], (h, w)), dtype=torch.float32)[:, None, :]
            lab = torch.ones(p.shape[:2], dtype=torch.int)
            sparse, dense = sam.prompt_encoder(points=(p, lab), boxes=None, masks=None)
            low, iou = sam.mask_decoder(image_embeddings=pred.features, image_pe=sam.prompt_encoder.get_dense_pe(),
                                        sparse_prompt_embeddings=sparse, dense_prompt_embeddings=dense, multimask_output=True)
            low = low[:, :, :vh, :vw]
            stab = (low > 1).sum((2, 3)).float() / (low > -1).sum((2, 3)).clamp(min=1).float()
            area = (low > 0).sum((2, 3))
            for b in range(low.shape[0]):
                for k in range(3):
                    a = int(area[b, k])
                    if iou[b, k] > 0.84 and stab[b, k] > 0.88 and lo <= a <= hi:
                        found.append((float(iou[b, k] * stab[b, k]), low[b, k].numpy()))
    found.sort(key=lambda f: -f[0])
    kept, sigs = [], []
    for q, lg in found:
        m = lg > 0
        ys, xs = np.where(m)
        bb = (xs.min(), ys.min(), xs.max(), ys.max())
        n = len(xs)
        dup = False
        for obb, om, on in sigs:
            if bb[0] > obb[2] or obb[0] > bb[2] or bb[1] > obb[3] or obb[1] > bb[3]: continue
            inter = (m & om).sum()
            if inter > 0.8 * min(n, on) and inter > 0.6 * max(n, on): dup = True; break
        if dup: continue
        sigs.append((bb, m, n))
        kept.append((q, lg.astype(np.float16)))
    return kept

def expand(raw, shape):
    h, w = shape
    out = []
    for q, lg in raw:
        logits = cv2.resize(lg.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR)
        seg = logits > 0
        ys, xs = np.where(seg)
        if len(xs) == 0: continue
        out.append({'segmentation': seg, 'logits': logits, 'area': int(seg.sum()), 'predicted_iou': q, 'stability_score': 1.0,
                    'bbox': [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]})
    return out

def repick(photos_dir, work):
    """Re-choose candidates from cached masks (after tuning the filters), without running the models again."""
    only = os.environ.get('KF_ONLY')
    for pid in sorted(os.listdir(work)):
        d = os.path.join(work, pid)
        if (only and only not in pid) or not os.path.exists(os.path.join(d, 'raw.npz')): continue
        meta = json.load(open(os.path.join(d, 'meta.json')))
        img = load_rgb(os.path.join(d, 'original.png'))
        H, W = img.shape[:2]
        small = cv2.resize(img, (SAM_WIDTH, round(H * SAM_WIDTH / W)), interpolation=cv2.INTER_AREA)
        raw = np.load(os.path.join(d, 'raw.npz'))
        cands = pick_candidates(small, expand(list(zip(raw['q'], raw['low'])), small.shape[:2]), raw['people'], [list(b) for b in raw['things']], int(os.environ.get('KF_LIMIT', 20)))
        full = []
        for c in cands:
            c.pop('seg')
            seg = cv2.resize(c.pop('logits'), (W, H), interpolation=cv2.INTER_LINEAR) > 0
            c['bbox'] = bbox_of(seg); c['area'] = int(seg.sum()); full.append(seg)
        np.savez_compressed(os.path.join(d, 'candidates.npz'), masks=np.array(full, dtype=bool).reshape(len(full), H, W))
        meta['candidates'] = cands
        json.dump(meta, open(os.path.join(d, 'meta.json'), 'w'), indent=1)
        for f in ('variants.json',):
            if os.path.exists(os.path.join(d, f)): os.remove(os.path.join(d, f))
        print(f'{pid}: {len(cands)} candidates', flush=True)

def add(work, pid, *specs):
    """Point the segmenter at objects the sweep missed (big ones, or ones in a crowd).
    Each spec is one object: x,y in the photo's own pixels; join several points with + to pin down
    one object; add :0, :1 or :2 to take SAM's small, medium or large mask instead of its favourite.
    New objects are appended, so the ids already reviewed in rejects.json keep their meaning."""
    from segment_anything import sam_model_registry, SamPredictor
    d = os.path.join(work, pid)
    meta = json.load(open(os.path.join(d, 'meta.json')))
    img = load_rgb(os.path.join(d, 'original.png'))
    H, W = img.shape[:2]
    k = SAM_WIDTH / W
    small = cv2.resize(img, (SAM_WIDTH, round(H * k)), interpolation=cv2.INTER_AREA)
    pred = SamPredictor(sam_model_registry['vit_b'](checkpoint=os.path.join(MODELS, 'sam_vit_b.pth')))
    pred.set_image(small)
    masks = list(np.load(os.path.join(d, 'candidates.npz'))['masks'])
    n = len(meta['candidates'])
    for spec in specs:
        pts, _, pick = spec.partition(':')
        p = np.array([[float(v) * k for v in xy.split(',')] for xy in pts.split('+')])
        logits, iou, _ = pred.predict(point_coords=p, point_labels=np.ones(len(p)), multimask_output=True, return_logits=True)
        choice = int(pick) if pick else int(np.argmax(iou))
        seg = cv2.resize(logits[choice], (W, H), interpolation=cv2.INTER_LINEAR) > 0
        cid = f'o{n:02d}'
        n += 1
        meta['candidates'].append({'id': cid, 'bbox': bbox_of(seg), 'area': int(seg.sum()), 'score': round(float(iou[choice]), 4),
                                   'contrast': round(contrast(img, seg), 1), 'known': False, 'added': spec})
        masks.append(seg)
        sizes = [f'{(l > 0).mean() * 100:.1f}%' for l in logits]
        print(f'{pid}: {cid} from {spec}: masks {sizes} of the picture, took :{choice}', flush=True)
    np.savez_compressed(os.path.join(d, 'candidates.npz'), masks=np.array(masks, dtype=bool))
    json.dump(meta, open(os.path.join(d, 'meta.json'), 'w'), indent=1)
    if os.path.exists(os.path.join(d, 'variants.json')): os.remove(os.path.join(d, 'variants.json'))

def skin_share(img, seg):
    ycc = cv2.cvtColor(img, cv2.COLOR_RGB2YCrCb)[seg].astype(int)
    hue = cv2.cvtColor(img, cv2.COLOR_RGB2HSV)[seg][:, 0].astype(int)
    skin = (ycc[:, 1] >= 150) & (ycc[:, 1] <= 200) & (ycc[:, 2] >= 72) & (ycc[:, 2] <= 112) & (ycc[:, 0] > 85) & (hue <= 22)
    return float(skin.mean()) if len(ycc) else 1.0

def contrast(img, seg):
    lab = cv2.cvtColor(img, cv2.COLOR_RGB2LAB).astype(np.float32)
    ring = cv2.dilate(seg.astype(np.uint8), np.ones((11, 11), np.uint8)).astype(bool) & ~seg
    if ring.sum() < 20: return 0.0
    return float(np.linalg.norm(lab[seg].mean(0) - lab[ring].mean(0)))

def pick_candidates(img, masks, people, things, limit=20):
    H, W = img.shape[:2]; A = H * W
    found = []
    for m in masks:
        x, y, w, h = [int(v) for v in m['bbox']]
        area = int(m['area'])
        if not (float(os.environ.get('KF_MINAREA', 0.0008)) * A <= area <= 0.02 * A): continue
        if w < 18 or h < 18 or max(w, h) / min(w, h) > 3.5: continue
        if area / (w * h) < 0.32: continue
        if x < 2 or y < 2 or x + w > W - 2 or y + h > H - 2: continue
        seg = m['segmentation']
        if (seg & people).sum() > (0.3 if os.environ.get('KF_CROWD') else 0.1) * area: continue
        if skin_share(img, seg) > float(os.environ.get('KF_SKIN', 0.45)): continue
        c = contrast(img, seg)
        if c < 10: continue
        known = any(x >= b[0] - 12 and y >= b[1] - 12 and x + w <= b[2] + 12 and y + h <= b[3] + 12 and area > 0.3 * (b[2] - b[0]) * (b[3] - b[1]) for b in things)
        score = m['predicted_iou'] * m['stability_score'] * min(1.6, c / 30) * (1 + 0.25 * min(1, area / (0.005 * A))) * (1.3 if known else 1)
        found.append({'seg': seg, 'logits': m['logits'], 'area': area, 'score': round(float(score), 4), 'contrast': round(c, 1), 'known': known, 'bbox': [x, y, w, h]})
    found.sort(key=lambda c: -c['score'])
    chosen = []
    for c in found:
        x, y, w, h = c['bbox']; pad = 10
        if any(x - pad < o['bbox'][0] + o['bbox'][2] and o['bbox'][0] < x + w + pad and
               y - pad < o['bbox'][1] + o['bbox'][3] and o['bbox'][1] < y + h + pad for o in chosen):
            continue
        chosen.append(c)
        if len(chosen) == limit: break
    for i, c in enumerate(chosen): c['id'] = f'o{i:02d}'
    return chosen

# ---------------------------------------------------------------- step 2
class Lama:
    def __init__(self):
        import torch
        torch.set_num_threads(os.cpu_count() or 2)
        self.torch = torch
        self.model = torch.jit.load(os.path.join(MODELS, 'big-lama.pt'), map_location='cpu').eval()

    def __call__(self, rgb, mask):
        """rgb HxWx3 uint8, mask HxW bool -> inpainted HxWx3 uint8 (same size)."""
        h, w = mask.shape
        ph, pw = (8 - h % 8) % 8, (8 - w % 8) % 8
        rgb_p = np.pad(rgb, ((0, ph), (0, pw), (0, 0)), mode='symmetric')
        m_p = np.pad(mask.astype(np.float32), ((0, ph), (0, pw)), mode='symmetric')
        t = self.torch
        img = t.from_numpy(rgb_p.transpose(2, 0, 1).astype(np.float32) / 255)[None]
        msk = t.from_numpy((m_p > 0.5).astype(np.float32))[None, None]
        with t.no_grad():
            out = self.model(img, msk)[0].permute(1, 2, 0).numpy()
        return np.clip(out * 255, 0, 255).astype(np.uint8)[:h, :w]

def feather(mask, sigma):
    m = mask.astype(np.float32)
    return cv2.GaussianBlur(m, (0, 0), sigma) if sigma > 0 else m

def blend(base, top, alpha):
    a = alpha[..., None]
    return (base.astype(np.float32) * (1 - a) + top.astype(np.float32) * a).round().astype(np.uint8)

def bbox_of(mask):
    ys, xs = np.where(mask)
    return [int(xs.min()), int(ys.min()), int(xs.max() - xs.min() + 1), int(ys.max() - ys.min() + 1)]

def remove_object(img, seg, lama):
    H, W = seg.shape
    area = seg.sum()
    r = int(max(5, 0.09 * math.sqrt(area)))
    grown = cv2.dilate(seg.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))).astype(bool)
    x, y, w, h = bbox_of(grown)
    m = int(max(56, 0.9 * max(w, h)))
    x0, y0, x1, y1 = max(0, x - m), max(0, y - m), min(W, x + w + m), min(H, y + h + m)
    crop, cm = img[y0:y1, x0:x1], grown[y0:y1, x0:x1]
    scale = min(1.0, 560 / max(crop.shape[:2]))
    if scale < 1:
        small = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        sm = cv2.resize(cm.astype(np.uint8), (small.shape[1], small.shape[0]), interpolation=cv2.INTER_NEAREST).astype(bool)
        filled = cv2.resize(lama(small, sm), (crop.shape[1], crop.shape[0]), interpolation=cv2.INTER_CUBIC)
    else:
        filled = lama(crop, cm)
    out = img.copy()
    alpha = np.clip(feather(cm, 2.0) * 1.15, 0, 1)
    out[y0:y1, x0:x1] = blend(crop, filled, alpha)
    return out, grown

HUES = [150, 200, 110, 250]

def recolor_object(img, seg, k):
    hsv = cv2.cvtColor(img, cv2.COLOR_RGB2HSV_FULL).astype(np.float32)
    px = hsv[seg]
    s_mean, v_mean = px[:, 1].mean() / 255, px[:, 2].mean() / 255
    out_hsv = hsv.copy()
    turn = HUES[k % len(HUES)] / 360 * 256
    if s_mean > 0.22:
        out_hsv[..., 0] = (hsv[..., 0] + turn) % 256
        out_hsv[..., 1] = np.clip(hsv[..., 1] * 1.12 + 10, 0, 255)
    elif v_mean > 0.38:
        out_hsv[..., 0] = (20 + turn * 1.3) % 256
        out_hsv[..., 1] = np.clip(140 + hsv[..., 1] * 0.4, 0, 255)
        out_hsv[..., 2] = hsv[..., 2] * 0.93
    else:
        return None
    rec = cv2.cvtColor(out_hsv.astype(np.uint8), cv2.COLOR_HSV2RGB_FULL)
    alpha = np.clip(feather(seg, 0.9), 0, 1) * seg.astype(np.float32) + feather(seg, 0.9) * (~seg)
    return blend(img, rec, np.clip(alpha, 0, 1))

def resize_object(img, seg, removed):
    H, W = seg.shape
    x, y, w, h = bbox_of(seg)
    cx, cy = x + w / 2, y + h / 2
    grow = 1.6
    nw, nh = w * grow, h * grow
    fits = cx - nw / 2 >= 4 and cy - nh / 2 >= 4 and cx + nw / 2 <= W - 4 and cy + nh / 2 <= H - 4
    s = grow if fits else 0.6
    base = img if s > 1 else removed
    pad = 3
    x0, y0, x1, y1 = max(0, x - pad), max(0, y - pad), min(W, x + w + pad), min(H, y + h + pad)
    cut, a = img[y0:y1, x0:x1], feather(seg[y0:y1, x0:x1], 0.7)
    interp = cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA
    cw, ch = max(1, round((x1 - x0) * s)), max(1, round((y1 - y0) * s))
    cut_s, a_s = cv2.resize(cut, (cw, ch), interpolation=interp), np.clip(cv2.resize(a, (cw, ch), interpolation=cv2.INTER_LINEAR), 0, 1)
    nx0, ny0 = int(round(cx - cw / 2)), int(round(cy - ch / 2))
    out = base.copy()
    sx0, sy0 = max(0, -nx0), max(0, -ny0)
    dx0, dy0 = max(0, nx0), max(0, ny0)
    dx1, dy1 = min(W, nx0 + cw), min(H, ny0 + ch)
    out[dy0:dy1, dx0:dx1] = blend(out[dy0:dy1, dx0:dx1], cut_s[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0], a_s[sy0:sy0 + dy1 - dy0, sx0:sx0 + dx1 - dx0])
    new_box = [dx0, dy0, dx1 - dx0, dy1 - dy0]
    return out, s, new_box

def change_region(a, b, thresh=10):
    d = np.abs(a.astype(np.int16) - b.astype(np.int16)).max(2) > thresh
    if not d.any(): return None, 0.0
    return bbox_of(d), float(d.sum())

def union(a, b):
    x0, y0 = min(a[0], b[0]), min(a[1], b[1])
    x1, y1 = max(a[0] + a[2], b[0] + b[2]), max(a[1] + a[3], b[1] + b[3])
    return [x0, y0, x1 - x0, y1 - y0]

def edit(work):
    lama = Lama()
    only = os.environ.get('KF_ONLY')
    for pid in sorted(os.listdir(work)):
        d = os.path.join(work, pid)
        if only and only not in pid: continue
        if not os.path.exists(os.path.join(d, 'candidates.npz')) or os.path.exists(os.path.join(d, 'variants.json')): continue
        meta = json.load(open(os.path.join(d, 'meta.json')))
        masks = np.load(os.path.join(d, 'candidates.npz'))['masks']
        img = load_rgb(os.path.join(d, 'original.png'))
        H, W = img.shape[:2]
        os.makedirs(os.path.join(d, 'edits'), exist_ok=True)
        t0, variants = time.time(), []
        for k, (cand, seg) in enumerate(zip(meta['candidates'], masks)):
            box = bbox_of(seg)
            removed, grown = remove_object(img, seg, lama)
            outs = [('remove', removed, box)]
            rec = recolor_object(img, seg, k)
            if rec is not None: outs.append(('recolor', rec, box))
            sized, s, new_box = resize_object(img, seg, removed)
            outs.append(('resize', sized, union(box, new_box)))
            for kind, out, answer in outs:
                region, changed = change_region(img, out)
                if region is None or changed < 0.25 * seg.sum(): continue
                lab_a, lab_b = cv2.cvtColor(img, cv2.COLOR_RGB2LAB).astype(np.float32), cv2.cvtColor(out, cv2.COLOR_RGB2LAB).astype(np.float32)
                strength = float(np.linalg.norm(lab_a[seg] - lab_b[seg], axis=1).mean())
                m = 8
                px0, py0 = max(0, region[0] - m), max(0, region[1] - m)
                px1, py1 = min(W, region[0] + region[2] + m), min(H, region[1] + region[3] + m)
                vid = f"{cand['id']}-{kind}"
                save_rgb(os.path.join(d, 'edits', vid + '.png'), out[py0:py1, px0:px1])
                variants.append({'id': vid, 'object': cand['id'], 'kind': kind, 'answer': [int(v) for v in answer],
                                 'patch': [px0, py0, px1 - px0, py1 - py0], 'strength': round(strength, 1),
                                 **({'scale': s} if kind == 'resize' else {})})
        json.dump(variants, open(os.path.join(d, 'variants.json'), 'w'), indent=1)
        print(f'{pid}: {len(variants)} variants in {time.time() - t0:.0f}s', flush=True)

# ---------------------------------------------------------------- review
def review(work):
    from PIL import Image, ImageDraw
    only = os.environ.get('KF_ONLY')
    for pid in sorted(os.listdir(work)):
        d = os.path.join(work, pid)
        if only and only not in pid: continue
        if not os.path.exists(os.path.join(d, 'variants.json')): continue
        img = Image.open(os.path.join(d, 'original.png')).convert('RGB')
        variants = json.load(open(os.path.join(d, 'variants.json')))
        by_obj = {}
        for v in variants: by_obj.setdefault(v['object'], []).append(v)
        cell, cols = 200, 4
        rows = (len(by_obj) + 1) // 2
        sheet = Image.new('RGB', (2 * cols * cell + 24, rows * (cell + 16)), 'white')
        dr = ImageDraw.Draw(sheet)
        for n, (oid, vs) in enumerate(sorted(by_obj.items())):
            r, ox = n // 2, (n % 2) * (cols * cell + 24)
            ax = min(v['patch'][0] for v in vs); ay = min(v['patch'][1] for v in vs)
            bx = max(v['patch'][0] + v['patch'][2] for v in vs); by = max(v['patch'][1] + v['patch'][3] for v in vs)
            side = max(bx - ax, by - ay); cx, cy = (ax + bx) / 2, (ay + by) / 2
            win = (int(cx - side / 2), int(cy - side / 2), int(cx + side / 2), int(cy + side / 2))
            def cellify(im):
                c = im.crop(win); c.thumbnail((cell, cell)); return c
            sheet.paste(cellify(img), (ox, r * (cell + 16)))
            dr.text((ox + 4, r * (cell + 16) + cell + 2), oid, fill='black')
            for v in vs:
                col = {'remove': 1, 'recolor': 2, 'resize': 3}[v['kind']]
                ed = img.copy(); ed.paste(Image.open(os.path.join(d, 'edits', v['id'] + '.png')).convert('RGB'), tuple(v['patch'][:2]))
                sheet.paste(cellify(ed), (ox + col * cell, r * (cell + 16)))
                dr.text((ox + col * cell + 4, r * (cell + 16) + cell + 2), f"{oid} {v['kind']}", fill='black')
        sheet.save(os.path.join(work, f'review-{pid}.jpg'), quality=80)
        print('review', pid, len(by_obj), 'objects')

# ---------------------------------------------------------------- step 3
def pack(work, public_dir, json_out):
    from PIL import Image, ImageFilter
    rejects = json.load(open(os.path.join(HERE, 'rejects.json'))) if os.path.exists(os.path.join(HERE, 'rejects.json')) else {}
    os.makedirs(public_dir, exist_ok=True)
    photos = []
    for pid in sorted(os.listdir(work)):
        d = os.path.join(work, pid)
        if not os.path.exists(os.path.join(d, 'variants.json')): continue
        meta = json.load(open(os.path.join(d, 'meta.json')))
        bad = set(rejects.get(pid, []))
        variants = [v for v in json.load(open(os.path.join(d, 'variants.json')))
                    if v['id'] not in bad and v['object'] not in bad and v['strength'] >= 9]
        Image.open(os.path.join(d, 'original.png')).convert('RGB').save(os.path.join(public_dir, f'{pid}.webp'), quality=84, method=6)
        # shelf-pack the patches into one sheet; 3px clear gutters, edges faded to blend invisibly
        gut, width = 3, 1536
        x = y = shelf = 0
        placed = []
        for v in sorted(variants, key=lambda v: -v['patch'][3]):
            w, h = v['patch'][2], v['patch'][3]
            if x + w + gut > width: x, y, shelf = 0, y + shelf + gut, 0
            placed.append((v, x, y)); x += w + gut; shelf = max(shelf, h)
        atlas = Image.new('RGBA', (width, max(1, y + shelf)), (0, 0, 0, 0))
        objects = {}
        for v, ax, ay in placed:
            p = Image.open(os.path.join(d, 'edits', v['id'] + '.png')).convert('RGBA')
            fade = Image.new('L', p.size, 0)
            inner = Image.new('L', (max(1, p.size[0] - 8), max(1, p.size[1] - 8)), 255)
            fade.paste(inner, (4, 4)); fade = fade.filter(ImageFilter.GaussianBlur(2))
            p.putalpha(fade)
            atlas.paste(p, (ax, ay))
            objects.setdefault(v['object'], []).append({'kind': v['kind'], 'box': v['answer'], 'at': v['patch'], 'from': [ax, ay]})
        atlas.save(os.path.join(public_dir, f'{pid}-edits.webp'), quality=88, method=6)
        photos.append({'id': pid, 'title': meta['title'], 'width': meta['width'], 'height': meta['height'],
                       'atlas': [atlas.size[0], atlas.size[1]],
                       'objects': [{'id': oid, 'variants': vs} for oid, vs in sorted(objects.items())]})
        print(f'pack {pid}: {len(objects)} objects, {sum(len(v) for v in objects.values())} variants')
    json.dump(photos, open(json_out, 'w'), separators=(',', ':'))

if __name__ == '__main__':
    cmd, *args = sys.argv[1:]
    {'segment': segment, 'repick': repick, 'add': add, 'edit': edit, 'review': review, 'pack': pack}[cmd](*args)
