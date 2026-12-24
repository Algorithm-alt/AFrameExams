"""
ALGORITHM HAVEN RESORT - procedural texture & signage generator.

All textures and signs are original works generated for this project.
Run from the project root:  python tools/generate-textures.py
Requires: Pillow, NumPy (development-time only).
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "textures")
os.makedirs(OUT, exist_ok=True)

FONT_DIR = r"C:\Windows\Fonts"
F_SERIF_B = os.path.join(FONT_DIR, "georgiab.ttf")
F_SERIF = os.path.join(FONT_DIR, "georgia.ttf")
F_SANS = os.path.join(FONT_DIR, "segoeui.ttf")
F_SANS_L = os.path.join(FONT_DIR, "segoeuil.ttf")

FOREST = (18, 59, 45)
GOLD = (214, 181, 109)
GOLD_L = (246, 226, 172)
GOLD_D = (176, 140, 74)
IVORY = (245, 240, 230)
TEAL = (38, 59, 66)
WHITE = (255, 255, 255)


# ----------------------------------------------------------------------------
# Noise helpers (periodic via integer-frequency Fourier sums)
# ----------------------------------------------------------------------------
def fnoise(size, maxfreq=4, n=12, seed=0):
    yy, xx = np.mgrid[0:size, 0:size] / float(size)
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size))
    for _ in range(n):
        kx = int(rng.integers(-maxfreq, maxfreq + 1))
        ky = int(rng.integers(-maxfreq, maxfreq + 1))
        if kx == 0 and ky == 0:
            kx = 1
        ph = rng.random() * 2 * math.pi
        amp = 1.0 / math.sqrt(kx * kx + ky * ky)
        out += amp * np.sin(2 * math.pi * (kx * xx + ky * yy) + ph)
    out -= out.min()
    out /= out.max()
    return out


def stretched_noise(size, rows, seed=0):
    rng = np.random.default_rng(seed)
    small = (rng.random((rows, max(8, size // 16))) * 255).astype(np.uint8)
    img = Image.fromarray(small, "L").resize((size, size), Image.Resampling.BICUBIC)
    return np.asarray(img).astype(np.float32) / 255.0


def save_rgb(arr, name):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    Image.fromarray(arr, "RGB").save(os.path.join(OUT, name), optimize=True)
    print("  wrote", name, Image.fromarray(arr, "RGB").size)


# ----------------------------------------------------------------------------
# Seamless surface textures
# ----------------------------------------------------------------------------
def tex_grass():
    s = 512
    rng = np.random.default_rng(11)
    soft = fnoise(s, maxfreq=3, n=10, seed=2)
    mid = fnoise(s, maxfreq=12, n=24, seed=5)
    fine = fnoise(s, maxfreq=42, n=40, seed=9)
    grain = rng.normal(0, 0.5, (s, s))
    base = np.array([104, 132, 72], dtype=np.float32)
    var = (soft - 0.5) * 22 + (mid - 0.5) * 34 + (fine - 0.5) * 30 + grain * 9
    arr = base[None, None, :] + var[:, :, None] * np.array([0.85, 1.0, 0.55])
    # warm dry patches
    patch = np.clip((soft - 0.62) * 2.2, 0, 1)
    arr += patch[:, :, None] * np.array([26, 14, -10])
    save_rgb(arr, "grass.png")


def tex_paving():
    s = 512
    tiles = 4
    cell = s // tiles
    rng = np.random.default_rng(21)
    yy, xx = np.mgrid[0:s, 0:s]
    tx = xx // cell
    ty = yy // cell
    tile_tone = rng.normal(0, 8, (tiles, tiles))[ty, tx]
    base = np.array([205, 191, 167], dtype=np.float32)
    grain = fnoise(s, maxfreq=30, n=30, seed=31) - 0.5
    stain = fnoise(s, maxfreq=5, n=12, seed=32) - 0.5
    arr = base[None, None, :] + tile_tone[:, :, None] + grain[:, :, None] * 26 + stain[:, :, None] * 18
    # mortar joints
    lx = xx % cell
    ly = yy % cell
    joint = (lx < 5) | (ly < 5) | (lx > cell - 3) | (ly > cell - 3)
    arr[joint] = arr[joint] * 0.62 + np.array([34, 30, 26])
    # subtle bevel highlight
    bevel = ((lx >= 5) & (lx < 9)) | ((ly >= 5) & (ly < 9))
    arr[bevel] += 10
    save_rgb(arr, "paving.png")


def tex_plaster():
    s = 256
    soft = fnoise(s, maxfreq=3, n=8, seed=41)
    fine = fnoise(s, maxfreq=26, n=25, seed=42)
    base = np.array([244, 238, 226], dtype=np.float32)
    arr = base[None, None, :] + (soft[:, :, None] - 0.5) * 14 + (fine[:, :, None] - 0.5) * 12
    save_rgb(arr, "plaster.png")


def tex_concrete():
    s = 256
    soft = fnoise(s, maxfreq=4, n=10, seed=51)
    fine = fnoise(s, maxfreq=30, n=26, seed=52)
    base = np.array([198, 193, 183], dtype=np.float32)
    arr = base[None, None, :] + (soft[:, :, None] - 0.5) * 22 + (fine[:, :, None] - 0.5) * 18
    save_rgb(arr, "concrete.png")


def tex_wood():
    s = 512
    planks = 6
    ph = s // planks
    rng = np.random.default_rng(61)
    yy, xx = np.mgrid[0:s, 0:s]
    py = np.minimum(yy // ph, planks - 1)
    tone = rng.normal(0, 10, planks)[py]
    grain = stretched_noise(s, 40, seed=62) - 0.5
    grain2 = stretched_noise(s, 140, seed=63) - 0.5
    wave = np.sin((yy / 7.0) + grain[0:1, :] * 0 + stretched_noise(s, 6, seed=64) * 14)
    base = np.array([168, 113, 68], dtype=np.float32)
    arr = base[None, None, :] + tone[:, :, None] + grain[:, :, None] * 46 + grain2[:, :, None] * 26 + wave[:, :, None] * 8
    seam = (yy % ph) < 3
    arr[seam] = arr[seam] * 0.55
    hi = ((yy % ph) >= 3) & ((yy % ph) < 6)
    arr[hi] += 12
    save_rgb(arr, "wood.png")


def tex_thatch():
    s = 512
    rnd = random.Random(71)
    img = Image.new("RGB", (s, s), (172, 128, 72))
    d = ImageDraw.Draw(img)
    for _ in range(5200):
        x = rnd.uniform(-20, s + 20)
        y = rnd.uniform(0, s)
        ln = rnd.uniform(10, 30)
        ang = rnd.uniform(-0.55, 0.55) + math.pi / 2
        dx = math.cos(ang) * ln
        dy = math.sin(ang) * ln
        tone = rnd.randint(-42, 40)
        col = (
            max(0, min(255, 178 + tone)),
            max(0, min(255, 136 + int(tone * 0.8))),
            max(0, min(255, 78 + int(tone * 0.55))),
        )
        d.line([(x, y), (x + dx, y + dy)], fill=col, width=rnd.choice([1, 1, 2, 2, 3]))
    for band in range(0, s, 74):
        d.rectangle([0, band, s, band + 5], fill=(110, 82, 48))
    arr = np.asarray(img.filter(ImageFilter.GaussianBlur(0.4))).astype(np.float32)
    # tile horizontally for seam tolerance
    noise = fnoise(s, maxfreq=5, n=12, seed=72) - 0.5
    arr += noise[:, :, None] * 18
    save_rgb(arr, "thatch.png")


def tex_leaf():
    s = 256
    rnd = random.Random(81)
    img = Image.new("RGB", (s, s), (48, 96, 50))
    d = ImageDraw.Draw(img)
    for _ in range(380):
        x = rnd.uniform(0, s)
        y = rnd.uniform(0, s)
        r = rnd.uniform(5, 15)
        g = rnd.randint(70, 135)
        col = (int(g * 0.42), g, int(g * 0.40))
        for ox in (-s, 0, s):
            if -r < x + ox < s + r:
                d.ellipse([x + ox - r, y - r * 0.6, x + ox + r, y + r * 0.6], fill=col)
    arr = np.asarray(img.filter(ImageFilter.GaussianBlur(1.0))).astype(np.float32)
    noise = fnoise(s, maxfreq=25, n=20, seed=82) - 0.5
    arr += noise[:, :, None] * 22
    save_rgb(arr, "leaf.png")


def tex_pool_tiles():
    s = 256
    tiles = 8
    cell = s // tiles
    rng = np.random.default_rng(91)
    yy, xx = np.mgrid[0:s, 0:s]
    tx = xx // cell
    ty = yy // cell
    tone = rng.normal(0, 12, (tiles, tiles))[ty, tx]
    base = np.array([64, 158, 188], dtype=np.float32)
    arr = base[None, None, :] + tone[:, :, None] * np.array([0.7, 1.0, 1.0])
    grout = ((xx % cell) < 2) | ((yy % cell) < 2)
    arr[grout] = np.array([188, 219, 226])
    hi = ((xx % cell) == 2) | ((yy % cell) == 2)
    arr[hi] += 14
    save_rgb(arr, "pool-tiles.png")


def tex_water_normal():
    s = 256
    yy, xx = np.mgrid[0:s, 0:s] / float(s)
    rng = np.random.default_rng(101)
    h = np.zeros((s, s))
    for _ in range(9):
        kx = int(rng.integers(1, 7))
        ky = int(rng.integers(1, 7))
        if rng.random() < 0.5:
            kx = -kx
        ph = rng.random() * 2 * math.pi
        amp = 1.0 / (0.6 + 0.25 * math.hypot(kx, ky))
        h += amp * np.sin(2 * math.pi * (kx * xx + ky * yy) + ph)
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 3.2
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 3.2
    nz = np.ones_like(h)
    ln = np.sqrt(dx * dx + dy * dy + nz * nz)
    nx, ny, nz = -dx / ln, -dy / ln, nz / ln
    arr = np.stack([(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255], axis=-1)
    save_rgb(arr, "water-normal.png")


# ----------------------------------------------------------------------------
# Sky & clouds
# ----------------------------------------------------------------------------
def vgrad(w, h, stops):
    """Vertical gradient. stops = [(v, (r,g,b)), ...]"""
    arr = np.zeros((h, w, 3), dtype=np.float32)
    for y in range(h):
        v = y / float(h - 1)
        for i in range(len(stops) - 1):
            a, ca = stops[i]
            b, cb = stops[i + 1]
            if a <= v <= b:
                t = (v - a) / max(1e-6, b - a)
                arr[y, :, :] = np.array(ca) * (1 - t) + np.array(cb) * t
                break
    return arr


def tex_sky_day():
    w, h = 2048, 1024
    arr = vgrad(
        w,
        h,
        [
            (0.00, (24, 74, 136)),
            (0.18, (52, 119, 178)),
            (0.34, (120, 180, 216)),
            (0.46, (204, 228, 238)),
            (0.50, (238, 244, 238)),
            (0.56, (206, 222, 214)),
            (1.00, (150, 178, 160)),
        ],
    )
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    # Sun glow (soft warm light)
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    sx, sy = int(w * 0.70), int(h * 0.20)
    for r, c in [(360, (28, 24, 14)), (200, (70, 58, 34)), (90, (120, 104, 70))]:
        gd.ellipse([sx - r, sy - r, sx + r, sy + r], fill=c)
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    img = Image.fromarray(np.clip(np.asarray(img).astype(np.float32) + np.asarray(glow).astype(np.float32), 0, 255).astype(np.uint8))
    # Baked soft cumulus bands near horizon
    clouds = Image.new("L", (w, h), 0)
    cd = ImageDraw.Draw(clouds)
    rnd = random.Random(111)
    for band in range(26):
        v = rnd.uniform(0.26, 0.475)
        yy = int(v * h)
        cx = rnd.uniform(80, w - 80)
        ww = rnd.uniform(90, 320)
        hh = rnd.uniform(10, 34) * (1.25 - v)
        for ox in (-w, 0, w):
            for _ in range(rnd.randint(3, 7)):
                ex = cx + ox + rnd.uniform(-ww * 0.5, ww * 0.5)
                ey = yy + rnd.uniform(-hh, hh)
                erx = rnd.uniform(ww * 0.25, ww * 0.7)
                ery = rnd.uniform(hh * 0.5, hh * 1.3)
                cd.ellipse([ex - erx, ey - ery, ex + erx, ey + ery], fill=rnd.randint(60, 120))
    clouds = clouds.filter(ImageFilter.GaussianBlur(7))
    ca = np.asarray(clouds).astype(np.float32) / 255.0
    ia = np.asarray(img).astype(np.float32)
    ia = ia * (1 - ca[:, :, None] * 0.78) + np.array([252, 250, 245])[None, None, :] * (ca[:, :, None] * 0.78)
    save_rgb(ia, "sky-day.png")


def tex_sky_night():
    w, h = 2048, 1024
    arr = vgrad(
        w,
        h,
        [
            (0.00, (3, 7, 20)),
            (0.22, (7, 14, 36)),
            (0.40, (16, 28, 60)),
            (0.50, (30, 46, 82)),
            (0.56, (14, 22, 38)),
            (1.00, (5, 9, 18)),
        ],
    )
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    rnd = random.Random(121)
    for _ in range(900):
        x = rnd.randint(0, w - 1)
        y = int(rnd.random() ** 1.4 * h * 0.5)
        b = rnd.randint(120, 255)
        tint = rnd.choice([(b, b, b), (b, b, min(255, b + 20)), (min(255, b), b, min(255, b + 10))])
        r = 1 if rnd.random() < 0.86 else 2
        d.ellipse([x - r, y - r, x + r, y + r], fill=tint)
    # Moon with halo
    mx, my = int(w * 0.67), int(h * 0.21)
    glow = Image.new("RGB", (w, h), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r, c in [(150, (22, 30, 54)), (80, (50, 62, 92)), (42, (110, 124, 152))]:
        gd.ellipse([mx - r, my - r, mx + r, my + r], fill=c)
    glow = glow.filter(ImageFilter.GaussianBlur(26))
    ia = np.asarray(img).astype(np.float32) + np.asarray(glow).astype(np.float32)
    img = Image.fromarray(np.clip(ia, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    d.ellipse([mx - 24, my - 24, mx + 24, my + 24], fill=(232, 236, 244))
    d.ellipse([mx - 10, my - 30, mx + 30, my + 8], fill=(30, 42, 72))
    save_rgb(np.asarray(img).astype(np.float32), "sky-night.png")


def tex_cloud():
    w, h = 256, 128
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    rnd = random.Random(131)
    blobs = []
    for _ in range(16):
        cx = rnd.uniform(50, w - 50)
        cy = rnd.uniform(52, 84)
        rx = rnd.uniform(26, 58)
        ry = rnd.uniform(14, 28)
        blobs.append((cx, cy, rx, ry, rnd.randint(110, 190)))
    for cx, cy, rx, ry, a in blobs:
        d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(255, 255, 255, a))
    img = img.filter(ImageFilter.GaussianBlur(7))
    # fade edges to guarantee transparency at borders
    px = np.asarray(img).astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.clip(np.minimum(xx, w - 1 - xx) / 34.0, 0, 1) * np.clip(np.minimum(yy, h - 1 - yy) / 26.0, 0, 1)
    px[:, :, 3] *= edge
    Image.fromarray(np.clip(px, 0, 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "cloud.png"), optimize=True)
    print("  wrote cloud.png")


def tex_leaf_big():
    w, h = 256, 512
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    pts_l, pts_r = [], []
    for i in range(0, 61):
        t = i / 60.0
        y = 14 + t * (h - 40)
        half = math.sin(math.pi * (t ** 0.78)) * (w * 0.40)
        pts_l.append((w / 2 - half, y))
        pts_r.append((w / 2 + half, y))
    poly = pts_l + pts_r[::-1]
    d.polygon(poly, fill=(46, 104, 54, 255))
    # lighter half for a folded leaf look
    d.polygon([(w / 2, 14)] + pts_l[::-1] + [(w / 2, h - 26)], fill=(64, 132, 66, 255))
    # veins
    for i in range(1, 16):
        t = i / 16.0
        y = 14 + t * (h - 40)
        half = math.sin(math.pi * (t ** 0.78)) * (w * 0.38)
        d.line([(w / 2, y), (w / 2 - half, y - half * 0.42)], fill=(110, 170, 96, 200), width=2)
        d.line([(w / 2, y), (w / 2 + half, y - half * 0.42)], fill=(96, 152, 86, 200), width=2)
    d.line([(w / 2, 14), (w / 2, h - 26)], fill=(150, 198, 118, 255), width=4)
    img = img.filter(ImageFilter.GaussianBlur(0.6))
    img.save(os.path.join(OUT, "leaf-big.png"), optimize=True)
    print("  wrote leaf-big.png")


# ----------------------------------------------------------------------------
# Signage helpers
# ----------------------------------------------------------------------------
def spaced_text(draw, cx, cy, text, font, fill, spacing=0.0, anchor_mid=True):
    widths = [draw.textlength(ch, font=font) for ch in text]
    total = sum(widths) + spacing * max(0, len(text) - 1)
    x = cx - total / 2 if anchor_mid else cx
    for ch, w in zip(text, widths):
        draw.text((x, cy), ch, font=font, fill=fill, anchor="lm")
        x += w + spacing
    return total


def gold_text_image(mask_img, top=GOLD_L, bottom=GOLD_D):
    w, h = mask_img.size
    grad = np.zeros((h, w, 4), dtype=np.uint8)
    m = np.asarray(mask_img).astype(np.float32) / 255.0
    for y in range(h):
        t = y / float(h - 1)
        c = np.array(top) * (1 - t) + np.array(bottom) * t
        grad[y, :, 0:3] = c.astype(np.uint8)
        grad[y, :, 3] = (m[y] * 255).astype(np.uint8)
    return Image.fromarray(grad, "RGBA")


def make_sign(filename, w, h, main, sub=None, main_size=84, sub_size=26, spacing=10, sub_spacing=8, line_ornament=True):
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    # auto-fit main line inside the sign width
    f_main = ImageFont.truetype(F_SERIF_B, main_size)
    while main_size > 20:
        tw = sum(md.textlength(ch, font=f_main) for ch in main) + spacing * max(0, len(main) - 1)
        if tw <= w * 0.88:
            break
        main_size -= 2
        f_main = ImageFont.truetype(F_SERIF_B, main_size)
    y_main = int(h * (0.44 if sub else 0.52))
    spaced_text(md, w / 2, y_main, main, f_main, 255, spacing)
    if sub:
        f_sub = ImageFont.truetype(F_SANS, sub_size)
        sub_sp = sub_spacing
        while sub_sp > 1:
            sw = sum(md.textlength(ch, font=f_sub) for ch in sub) + sub_sp * max(0, len(sub) - 1)
            if sw <= w * 0.8:
                break
            sub_sp -= 1
        spaced_text(md, w / 2, int(h * 0.79), sub, f_sub, 255, sub_sp)
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sh_mask = mask.filter(ImageFilter.GaussianBlur(3))
    sh_px = np.asarray(sh_mask).astype(np.float32)
    sh_arr = np.zeros((h, w, 4), dtype=np.uint8)
    sh_arr[:, :, 0:3] = (8, 16, 12)
    sh_arr[:, :, 3] = np.clip(sh_px * 0.55, 0, 130).astype(np.uint8)
    sh = Image.fromarray(sh_arr, "RGBA")
    gold = gold_text_image(mask)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(sh, (0, 3))
    out.alpha_composite(gold, (0, 0))
    d = ImageDraw.Draw(out)
    if line_ornament:
        ly = int(h * 0.63) if sub else int(h * 0.70)
        d.line([(w * 0.22, ly), (w * 0.44, ly)], fill=GOLD + (220,), width=2)
        d.line([(w * 0.56, ly), (w * 0.78, ly)], fill=GOLD + (220,), width=2)
        d.regular_polygon((w / 2, ly, 6), 4, rotation=45, fill=GOLD + (255,))
    path = os.path.join(OUT, filename)
    out.save(path, optimize=True)
    print("  wrote", filename, out.size)


def make_directory_board():
    w, h = 768, 1024
    img = Image.new("RGB", (w, h), FOREST)
    d = ImageDraw.Draw(img)
    # borders
    d.rectangle([26, 26, w - 26, h - 26], outline=GOLD, width=3)
    d.rectangle([38, 38, w - 38, h - 38], outline=(120, 100, 60), width=1)
    # header
    f_k = ImageFont.truetype(F_SANS, 22)
    f_t = ImageFont.truetype(F_SERIF_B, 54)
    f_s = ImageFont.truetype(F_SERIF, 30)
    f_b = ImageFont.truetype(F_SANS, 24)
    f_n = ImageFont.truetype(F_SANS_L, 36)
    spaced_text(d, w / 2, 96, "ALGORITHM HAVEN", f_k, GOLD, 7)
    d.line([(w * 0.3, 126), (w * 0.7, 126)], fill=GOLD, width=1)
    spaced_text(d, w / 2, 184, "RESORT DIRECTORY", f_t, IVORY, 4)
    spaced_text(d, w / 2, 246, "WELCOME TO THE HAVEN", f_k, GOLD, 5)
    items = [
        ("01", "Grand Reception", "Arrival · Concierge · Resort information"),
        ("02", "Pool & Poolside", "Swimming pool · Sun deck · Pool bar · Spa"),
        ("03", "Tropical Garden", "Fountains · Promenade · Pergola lounge"),
        ("04", "The Canopy Restaurant", "Open-air dining · Bar · Private tables"),
        ("05", "Luxury Villas", "Garden Villa & Lagoon Villa · Private terraces"),
        ("06", "Conference Centre", "Meetings · Presentations · Events"),
        ("07", "Fitness Centre", "Gym · Cardio · Strength · Wellness"),
    ]
    y = 330
    for num, title, sub in items:
        d.text((78, y), num, font=f_n, fill=GOLD)
        d.line([(140, y + 4), (140, y + 62)], fill=GOLD, width=1)
        d.text((166, y - 2), title, font=f_s, fill=IVORY)
        d.text((166, y + 38), sub, font=f_b, fill=(196, 200, 186))
        d.line([(78, y + 84), (w - 78, y + 84)], fill=(58, 92, 76), width=1)
        y += 86 if (num not in ("01", "02", "03")) else 92
    spaced_text(d, w / 2, h - 70, "WWW.ALGORITHMHAVEN.EXAMPLE", f_k, GOLD, 4)
    img.save(os.path.join(OUT, "sign-directory.png"), optimize=True)
    print("  wrote sign-directory.png")


def make_board(filename, w, h, title, subtitle, lines, accent=GOLD):
    img = Image.new("RGB", (w, h), IVORY)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 172], fill=FOREST)
    d.rectangle([20, 20, w - 20, h - 20], outline=FOREST, width=3)
    f_k = ImageFont.truetype(F_SANS, 22)
    f_t = ImageFont.truetype(F_SERIF_B, 46)
    f_b = ImageFont.truetype(F_SANS, 26)
    f_bl = ImageFont.truetype(F_SANS_L, 25)
    spaced_text(d, w / 2, 56, "ALGORITHM HAVEN", f_k, accent, 6)
    spaced_text(d, w / 2, 112, title, f_t, IVORY, 3)
    spaced_text(d, w / 2, 214, subtitle, f_k, (120, 100, 60), 4)
    y = 282
    for ln in lines:
        if ln.startswith("# "):
            spaced_text(d, 68, y, ln[2:], f_k, FOREST, 2, anchor_mid=False)
            y += 48
        else:
            # small gold diamond bullet
            d.regular_polygon((72, y + 2, 7), 4, rotation=45, fill=accent)
            # wrap long lines
            words = ln.split()
            cur = ""
            for wd in words:
                trial = (cur + " " + wd).strip()
                if d.textlength(trial, font=f_bl) > w - 140:
                    d.text((98, y - 14), cur, font=f_bl, fill=TEAL)
                    y += 38
                    cur = wd
                else:
                    cur = trial
            d.text((98, y - 14), cur, font=f_bl, fill=TEAL)
            y += 54
        d.line([(68, y - 18), (w - 68, y - 18)], fill=(212, 200, 176), width=1)
        y += 14
    spaced_text(d, w / 2, h - 56, "YOUR SANCTUARY AWAITS", f_k, (120, 100, 60), 4)
    img.save(os.path.join(OUT, filename), optimize=True)
    print("  wrote", filename)


def make_art():
    w, h = 640, 800
    img = Image.new("RGB", (w, h), FOREST)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, h], fill=(20, 62, 52))
    d.ellipse([-160, 340, 420, 920], fill=TEAL)
    d.ellipse([180, 60, 860, 740], fill=(28, 78, 68))
    d.rectangle([0, 540, w, h], fill=(15, 46, 38))
    # sun disc
    d.ellipse([300, 150, 560, 410], fill=GOLD)
    d.ellipse([340, 190, 520, 370], fill=(232, 200, 130))
    # horizon lines
    for i, y in enumerate([560, 596, 638, 690]):
        d.line([(40, y), (w - 40, y)], fill=(60, 104, 88), width=3 - (i > 2))
    # palm silhouettes
    for px in (150, 480):
        d.line([(px, 600), (px - 26, 430)], fill=(9, 30, 24), width=12)
        for ang in (-155, -130, -100, -70, -40, -15):
            rad = math.radians(ang)
            ex = px - 26 + math.cos(rad) * 110
            ey = 430 + math.sin(rad) * 80
            d.line([(px - 26, 430), (ex, ey)], fill=(9, 30, 24), width=8)
    d.rectangle([14, 14, w - 14, h - 14], outline=GOLD, width=3)
    d.rectangle([28, 28, w - 28, h - 28], outline=(120, 100, 60), width=1)
    img.save(os.path.join(OUT, "art-haven.png"), optimize=True)
    print("  wrote art-haven.png")


def make_presentation():
    w, h = 1024, 576
    arr = vgrad(w, h, [(0.0, (12, 44, 38)), (0.55, (24, 66, 58)), (1.0, (38, 59, 66))])
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    d.rectangle([22, 22, w - 22, h - 22], outline=GOLD, width=3)
    d.rectangle([34, 34, w - 34, h - 34], outline=(120, 100, 60), width=1)
    for r, c in [(210, (30, 82, 70)), (150, (42, 98, 82))]:
        d.ellipse([w - 150 - r, 80 - r, w - 150 + r, 80 + r], fill=c)
    d.ellipse([w - 150 - 66, 80 - 66, w - 150 + 66, 80 + 66], fill=GOLD)
    for i in range(5):
        y = 388 + i * 30
        d.line([(70, y), (w - 70, y)], fill=(64, 112, 96), width=2)
    f_k = ImageFont.truetype(F_SANS, 24)
    f_t = ImageFont.truetype(F_SERIF_B, 62)
    f_s = ImageFont.truetype(F_SANS, 26)
    spaced_text(d, w / 2, 178, "ALGORITHM HAVEN", f_k, GOLD, 8)
    spaced_text(d, w / 2, 260, "CONFERENCE & EVENTS", f_t, IVORY, 4)
    spaced_text(d, w / 2, 336, "MEET  ·  GATHER  ·  CELEBRATE", f_s, GOLD_L, 6)
    spaced_text(d, w / 2, 507, "YOUR SANCTUARY FOR IDEAS", f_k, GOLD, 5)
    img.save(os.path.join(OUT, "sign-presentation.png"), optimize=True)
    print("  wrote sign-presentation.png")


def main():
    print("Generating textures into", OUT)
    tex_grass()
    tex_paving()
    tex_plaster()
    tex_concrete()
    tex_wood()
    tex_thatch()
    tex_leaf()
    tex_pool_tiles()
    tex_water_normal()
    tex_sky_day()
    tex_sky_night()
    tex_cloud()
    tex_leaf_big()

    make_sign("sign-logo.png", 1024, 220, "ALGORITHM HAVEN", "RESORT  &  WELLNESS", main_size=92, sub_size=26, spacing=10)
    make_sign("sign-gate.png", 1024, 256, "ALGORITHM HAVEN", "R E S O R T", main_size=88, sub_size=30, spacing=10)
    make_sign("sign-reception.png", 1024, 200, "GRAND RECEPTION", "WELCOME HOME", main_size=74, sub_size=24, spacing=8)
    make_sign("sign-pool.png", 1024, 200, "POOL & POOLSIDE", "DIVE INTO THE HAVEN", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-garden.png", 1024, 200, "TROPICAL GARDEN", "A WALK THROUGH PARADISE", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-pergola.png", 1024, 200, "THE PERGOLA", "GARDEN LOUNGE", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-dining.png", 1024, 200, "THE CANOPY", "RESTAURANT & BAR", main_size=82, sub_size=26, spacing=9)
    make_sign("sign-villas.png", 1024, 200, "HAVEN VILLAS", "PRIVATE TROPICAL STAYS", main_size=78, sub_size=25, spacing=8)
    make_sign("sign-garden-villa.png", 768, 180, "GARDEN VILLA", "SUITE 01", main_size=62, sub_size=22, spacing=6)
    make_sign("sign-lagoon-villa.png", 768, 180, "LAGOON VILLA", "SUITE 02", main_size=62, sub_size=22, spacing=6)
    make_sign("sign-conference.png", 1024, 200, "CONFERENCE & EVENTS", "MEET · GATHER · CELEBRATE", main_size=66, sub_size=23, spacing=6)
    make_sign("sign-fitness.png", 1024, 200, "FITNESS & WELLNESS", "MOVE · RESTORE · THRIVE", main_size=70, sub_size=24, spacing=7)

    make_directory_board()
    make_presentation()
    make_board(
        "sign-pool-info.png",
        640,
        900,
        "POOL & POOLSIDE",
        "HOURS & GUEST INFORMATION",
        [
            "# OPENING HOURS",
            "Every day, 07:00 - 22:00",
            "Poolside service from 09:00",
            "# GUEST INFORMATION",
            "Fresh towels are available at the poolside bar.",
            "Please shower before entering the pool.",
            "Children must be supervised by an adult at all times.",
            "Glass and food are not permitted in the water.",
            "The spa feature is a quiet relaxation area.",
        ],
    )
    make_board(
        "sign-dining-info.png",
        640,
        900,
        "THE CANOPY",
        "RESTAURANT & BAR INFORMATION",
        [
            "# DINING HOURS",
            "Breakfast 07:00 - 10:30",
            "Lunch 12:00 - 15:00 · Dinner 18:00 - 22:30",
            "# THE EXPERIENCE",
            "Open-air tropical dining beneath a thatched roof.",
            "Island tasting menus and wood-fired specialities.",
            "Signature cocktails from the canopy bar.",
            "Private tables for two and family gatherings.",
        ],
    )
    make_board(
        "sign-villas-info.png",
        640,
        900,
        "LUXURY VILLAS",
        "ACCOMMODATION INFORMATION",
        [
            "# PRIVATE STAYS",
            "Garden Villa · Garden-facing suite & veranda",
            "Lagoon Villa · Two-level suite & balcony",
            "# IN EACH VILLA",
            "King bed, lounge and open-air living area.",
            "Private terrace with daybed and dining set.",
            "Rain shower, robes and 24-hour concierge.",
            "Try the villa door for a closer look inside.",
        ],
    )
    make_board(
        "sign-conference-info.png",
        640,
        900,
        "CONFERENCE CENTRE",
        "MEETINGS & EVENTS INFORMATION",
        [
            "# FACILITIES",
            "Seating for 32 with a presentation screen.",
            "Welcome foyer and dedicated event host.",
            "# SERVICES",
            "Board meetings, workshops and retreats.",
            "Audio-visual support and high-speed Wi-Fi.",
            "Tailored catering from The Canopy kitchen.",
            "Garden receptions on the events forecourt.",
        ],
    )
    make_board(
        "sign-fitness-info.png",
        640,
        900,
        "FITNESS & WELLNESS",
        "GYM & WELLNESS INFORMATION",
        [
            "# OPENING HOURS",
            "Daily 06:00 - 22:00",
            "# TRAINING",
            "Cardio deck with treadmills and spin bikes.",
            "Strength zone with dumbbells and benches.",
            "Welcome desk, towels and chilled water.",
            "Wellness garden for stretching and quiet rest.",
        ],
    )
    make_art()
    print("Done. Files:", len(os.listdir(OUT)))


if __name__ == "__main__":
    main()
