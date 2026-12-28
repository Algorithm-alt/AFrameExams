"""
ALGORITHM OASIS RESORT - procedural texture & signage generator.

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
# v4.9 surface set: world-space mapped materials (see js/materials.js)
#
# These are tiled by size in metres, not per object, so each one is drawn for a
# known real-world tile (noted per function) and is seamless in both directions.
# Grain, boards, thatch strands and tile courses run along the texture's u axis
# (image x) unless noted; the shader turns u along each part's long axis.
# Colour maps are neutral-to-light so the material presets can tint them.
# ----------------------------------------------------------------------------
def save_jpg(arr, name, quality=90):
    arr = np.clip(arr, 0, 255).astype(np.uint8)
    mode = "L" if arr.ndim == 2 else "RGB"
    Image.fromarray(arr, mode).save(os.path.join(OUT, name), quality=quality, optimize=True, progressive=True)
    print("  wrote", name, arr.shape[1], "x", arr.shape[0])


def pnoise(s, fx, fy, n, seed):
    """Periodic noise with separate maximum frequencies along x and y."""
    yy, xx = np.mgrid[0:s, 0:s] / float(s)
    rng = np.random.default_rng(seed)
    out = np.zeros((s, s))
    for _ in range(n):
        kx = int(rng.integers(-fx, fx + 1))
        ky = int(rng.integers(-fy, fy + 1))
        if kx == 0 and ky == 0:
            ky = 1
        out += np.sin(2 * math.pi * (kx * xx + ky * yy) + rng.random() * 2 * math.pi) / math.sqrt(kx * kx + ky * ky)
    out -= out.min()
    return out / max(1e-9, out.max())


def gblur(a, sigma, axes=(0, 1)):
    """Gaussian blur that wraps around the edges (keeps textures seamless)."""
    if sigma <= 0:
        return a
    r = int(math.ceil(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    for axis in axes:
        a = sum(w * np.roll(a, i, axis) for i, w in zip(range(-r, r + 1), k))
    return a


def streaks(s, length, seed):
    """Fibres along x: random noise averaged over `length` pixels, wrapping."""
    r = np.random.default_rng(seed).random((s, s))
    c = np.cumsum(np.concatenate([r, r[:, :length]], 1), 1)
    out = (c[:, length:] - c[:, :-length]) / length
    out = gblur(out, 0.6, axes=(0,))
    return (out - out.mean()) / (out.std() + 1e-9)


def normal_map(h, strength):
    """Tangent-space normal map (OpenGL convention, +v = up the image)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    nx, ny, nz = -dx, dy, np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([(nx / ln * 0.5 + 0.5) * 255, (ny / ln * 0.5 + 0.5) * 255, (nz / ln * 0.5 + 0.5) * 255], -1)


def timber_rgb(s, seed, base=(184, 130, 84), rings=22):
    """Continuous timber grain along x: warped growth lines, fibres and soft figure."""
    yy = np.mgrid[0:s, 0:s][0] / float(s)
    # Mostly straight growth lines that drift slowly (low x frequency), plus long fibres.
    warp = pnoise(s, 1, 2, 10, seed + 1) * 0.55 + pnoise(s, 2, 5, 16, seed + 2) * 0.12
    ring = 0.5 + 0.5 * np.sin(2 * math.pi * (yy * rings + warp))
    late = gblur(ring ** 10, 0.5, axes=(0,))
    fib = streaks(s, 96, seed + 3) * 0.7 + streaks(s, 24, seed + 5) * 0.3
    figure = pnoise(s, 1, 3, 10, seed + 4) - 0.5
    f = 1.0 - 0.16 * late + 0.06 * fib + 0.09 * figure
    rgb = np.array(base, dtype=np.float32)[None, None, :] * f[:, :, None]
    rgb[:, :, 2] -= late * 10  # late wood is a little warmer
    return rgb


def tex_timber():
    """Solid timber for posts, beams and furniture. Tile: 2.0 m along the grain x 0.5 m."""
    save_jpg(timber_rgb(512, 600), "timber.jpg")


def tex_boards():
    """Floor, deck and ceiling boards: 8 boards per tile with staggered butt joints.
    Tile: 3.2 m along the boards x 1.6 m (0.2 m boards)."""
    s, boards = 512, 8
    bh = s // boards
    rng = np.random.default_rng(610)
    base = timber_rgb(s, 611, base=(196, 146, 98), rings=30)
    out = np.zeros_like(base)
    height = np.ones((s, s), dtype=np.float32)
    xx = np.arange(s)
    for b in range(boards):
        view, hview = out[b * bh:(b + 1) * bh], height[b * bh:(b + 1) * bh]
        joints = np.sort(rng.integers(0, s, int(rng.integers(1, 3))))
        rel = np.sort((joints - joints[0]) % s)
        xr = (xx - joints[0]) % s
        seg = np.searchsorted(rel, xr, side="right") - 1
        for k in range(len(rel)):
            # Each board length is cut from a different part of the timber.
            shifted = np.roll(base, (int(rng.integers(0, s)), int(rng.integers(0, s))), (0, 1))[b * bh:(b + 1) * bh]
            mask = seg == k
            block = shifted[:, mask] * (1.0 + rng.normal(0, 0.05))
            block[:, :, 0] += rng.normal(0, 4)
            view[:, mask] = block
        for j in rel:
            near = np.minimum((xr - j) % s, (j - xr) % s) < 1.5
            view[:, near] *= 0.5
            hview[:, near] = 0.0
    seam = (np.arange(s) % bh) < 2
    out[seam] *= 0.42
    height[seam] = 0.0
    out[(np.arange(s) % bh) == 2] *= 1.06
    save_jpg(out, "boards.jpg")
    save_jpg(normal_map(gblur(height, 0.8), 2.4), "boards-normal.jpg", 92)


def tex_stone():
    """Coursed limestone ashlar. Tile: 2.4 m x 1.2 m (four 0.3 m courses)."""
    s, courses = 512, 4
    ch = s // courses
    rng = np.random.default_rng(620)
    yy, xx = np.mgrid[0:s, 0:s]
    grit = gblur(rng.normal(0, 1, (s, s)), 0.7)
    cloud = pnoise(s, 6, 6, 30, 621) - 0.5
    rgb = np.zeros((s, s, 3), dtype=np.float32)
    dist = np.full((s, s), 99.0)
    for c in range(courses):
        y0 = c * ch
        rows = slice(y0, y0 + ch)
        lengths, total = [], 0
        while total < s:
            lengths.append(int(rng.integers(110, 210)))
            total += lengths[-1]
        joints = (np.cumsum([0] + lengths[:-1]) * s / total + rng.integers(0, s)).astype(int) % s
        joints = np.sort(joints)
        x = np.arange(s)
        d_joint = np.min(np.abs(((x[None, :] - joints[:, None]) + s // 2) % s - s // 2), axis=0)
        seg = np.searchsorted(joints, x, side="right") % len(joints)
        tones = rng.normal(0, 7, len(joints))
        tints = rng.normal(0, 3, len(joints))
        block_tone = tones[seg]
        ly = yy[rows] - y0
        d_course = np.minimum(ly, ch - 1 - ly)
        dist[rows] = np.minimum(d_course, d_joint[None, :])
        base = np.array([222, 211, 190], dtype=np.float32)
        rgb[rows] = base[None, None, :] + block_tone[None, :, None]
        rgb[rows, :, 0] += tints[seg][None, :]
    rgb += grit[:, :, None] * 5 + cloud[:, :, None] * 16
    mortar = dist < 2.5
    rgb[mortar] = np.array([186, 178, 164]) + grit[mortar][:, None] * 3
    edge = (dist >= 2.5) & (dist < 6)
    rgb[edge] *= (0.9 + 0.1 * (dist[edge] - 2.5) / 3.5)[:, None]
    height = np.clip((dist - 2.5) / 4.0, 0, 1) * 0.8 + 0.2 * (gblur(rng.random((s, s)), 1.5))
    save_jpg(rgb, "stone.jpg")
    save_jpg(normal_map(height, 3.0), "stone-normal.jpg", 92)


def tex_marble():
    """Honed warm-white stone in 0.8 m tiles with soft veins. Tile: 1.6 m x 1.6 m."""
    s = 512
    yy, xx = np.mgrid[0:s, 0:s] / float(s)
    # Irregular vein network (ridged noise), softly broken up, over a faint cloudy ground.
    n = pnoise(s, 4, 4, 34, 630) * 0.72 + pnoise(s, 10, 10, 44, 631) * 0.28
    ridge = 1.0 - np.abs(2.0 * n - 1.0)
    breakup = np.clip(pnoise(s, 3, 3, 14, 633) * 1.8 - 0.4, 0, 1)
    veins = gblur(ridge ** 16 * breakup, 0.7) * 0.95
    haze = gblur(ridge ** 4, 2.5) * 0.22
    cloud = pnoise(s, 4, 4, 24, 632) - 0.5
    rgb = np.array([240, 235, 226], dtype=np.float32)[None, None, :] + cloud[:, :, None] * 9
    rgb -= (veins + haze)[:, :, None] * np.array([58, 58, 56])
    px = np.mgrid[0:s, 0:s]
    tile = (px[0] // 256) * 2 + px[1] // 256
    rgb += np.array([0, 3, -4, 2])[tile][:, :, None]
    joint = ((px[0] % 256) < 2) | ((px[1] % 256) < 2)
    rgb[joint] = np.array([204, 198, 188])
    save_jpg(rgb, "marble.jpg")


def tex_roof_tiles():
    """Flat overlapping roof tiles, courses along u. Tile: 2.0 m along the eave x 1.0 m
    (four 0.25 m courses of 0.25 m tiles). Down-slope is towards the top of the image."""
    s, courses, per = 512, 4, 8
    ch, tw = s // courses, s // per
    rng = np.random.default_rng(640)
    yy, xx = np.mgrid[0:s, 0:s]
    course = yy // ch
    t = (yy % ch) / float(ch)            # 0 at the exposed butt, 1 under the next course
    xs = (xx + (course % 2) * tw // 2) % s
    tile = course * per + xs // tw
    tone = rng.normal(0, 9, courses * per)[tile]
    grit = gblur(rng.normal(0, 1, (s, s)), 0.8)
    rgb = np.array([212, 216, 212], dtype=np.float32)[None, None, :] + tone[:, :, None] + grit[:, :, None] * 4
    rgb *= (1.0 - 0.1 * t)[:, :, None]                      # older, shaded upper part
    shadow = np.clip((t - 0.86) / 0.14, 0, 1)                # under the butt of the next course
    rgb *= (1.0 - 0.38 * shadow)[:, :, None]
    rgb[t < 0.035] *= 1.12                                   # butt edge catches the light
    gap = (xs % tw) < 3
    rgb[gap] *= 0.55
    height = (1.0 - t) * 0.7 + grit * 0.02
    height[gap] -= 0.25
    save_jpg(rgb, "roof-tiles.jpg")
    save_jpg(normal_map(gblur(height, 0.7), 6.0), "roof-tiles-normal.jpg", 92)


def tex_roof_seam():
    """Standing-seam metal: ribs every 0.5 m running down the slope (along v).
    Tile: 2.0 m along the eave x 2.0 m."""
    s, seams = 512, 4
    p = s // seams
    rng = np.random.default_rng(650)
    yy, xx = np.mgrid[0:s, 0:s]
    lx = xx % p
    down = streaks(s, 64, 651).T                               # faint rolling marks down the slope
    oil = pnoise(s, 8, 1, 14, 652) - 0.5                       # panel waviness across
    rgb = np.array([206, 211, 211], dtype=np.float32)[None, None, :] + down[:, :, None] * 2.5 + oil[:, :, None] * 9
    rgb[(lx >= 0) & (lx < 3)] += 30
    rgb[(lx >= 3) & (lx < 5)] += 12
    rgb[(lx >= 5) & (lx < 9)] -= 34
    rgb[(lx >= 9) & (lx < 14)] -= 12
    height = np.where(lx < 6, 1.0 - np.abs(lx - 2.5) / 3.5, 0.0) + oil * 0.05
    save_jpg(rgb, "roof-seam.jpg")
    save_jpg(normal_map(gblur(height, 0.8), 5.0), "roof-seam-normal.jpg", 92)


def tex_thatch_straw():
    """Layered alang-alang thatch: strands run down the slope, courses along u with the
    butts towards the top of the image (down-slope). Tile: 3.0 m x 1.5 m (4 courses)."""
    s, courses = 512, 4
    ch = s // courses
    rnd = random.Random(660)
    w, h = s * 3, s * 2 + ch
    img = Image.new("RGB", (w, h), (120, 92, 58))
    d = ImageDraw.Draw(img)
    hgt = Image.new("L", (w, h), 0)
    dh = ImageDraw.Draw(hgt)
    for c in range(h // ch):
        y0 = c * ch
        for _ in range(4200):
            x = rnd.uniform(0, w)
            y = y0 + rnd.uniform(0, 10)
            ln = rnd.uniform(70, 170)
            ang = math.pi / 2 + rnd.uniform(-0.13, 0.13)
            tone = rnd.randint(-38, 30)
            grey = rnd.random() < 0.22
            col = (150 + tone, 136 + tone, 112 + tone) if grey else (192 + tone, 152 + int(tone * 0.85), 96 + int(tone * 0.6))
            width = rnd.choice([1, 1, 2, 2, 2, 3])
            end = (x + math.cos(ang) * ln, y + math.sin(ang) * ln)
            d.line([(x, y), end], fill=col, width=width)
            dh.line([(x, y), end], fill=int(140 + rnd.uniform(0, 110)), width=width)
    crop = (s, s, 2 * s, 2 * s)
    rgb = np.asarray(img.crop(crop)).astype(np.float32)
    hh = np.asarray(hgt.crop(crop)).astype(np.float32) / 255.0
    t = (np.arange(s) % ch) / float(ch)
    shade = np.clip((t - 0.84) / 0.16, 0, 1)
    rgb *= (1.0 - 0.45 * shade)[:, None, None]
    rgb[(np.arange(s) % ch) < 4] *= 1.1
    rgb += (pnoise(s, 3, 3, 14, 661)[:, :, None] - 0.5) * 18
    height = hh * 0.35 + (1.0 - t)[:, None] * 0.65
    save_jpg(rgb, "thatch-straw.jpg")
    save_jpg(normal_map(gblur(height, 0.6), 5.0), "thatch-straw-normal.jpg", 92)


def tex_slats():
    """Vertical timber battens with shadow gaps (louvres, screens, transoms).
    Tile: 1.2 m x 1.2 m, 0.15 m pitch. Battens run along v."""
    s, n = 512, 8
    p = s // n
    rng = np.random.default_rng(670)
    grain = np.transpose(timber_rgb(s, 671, base=(186, 134, 88), rings=26), (1, 0, 2))
    xx = np.mgrid[0:s, 0:s][1]
    lx = xx % p
    tone = rng.normal(0, 0.06, n)[xx // p]
    rgb = grain * (1.0 + tone)[:, :, None]
    gap = lx >= p - 14
    rgb[gap] = np.array([46, 37, 30])
    rgb[(lx < 3)] *= 1.12
    rgb[(lx >= p - 18) & (lx < p - 14)] *= 0.72
    height = np.where(gap, 0.0, 1.0)
    save_jpg(rgb, "slats.jpg")
    save_jpg(normal_map(gblur(height, 1.0), 2.5), "slats-normal.jpg", 92)


def tex_grass_fine():
    """Lawn detail with no low frequencies, so the tile never reads as stripes.
    Tile: 3.2 m. Large-scale variation comes from macro.jpg in the shader."""
    s = 512
    rng = np.random.default_rng(680)
    mid = pnoise(s, 14, 14, 40, 681) - 0.5
    fine = gblur(rng.normal(0, 1, (s, s)), 0.9)
    blades = streaks(s, 7, 682).T * 0.6 + streaks(s, 5, 683) * 0.4
    var = mid * 20 + fine * 9 + blades * 7
    base = np.array([100, 132, 70], dtype=np.float32)
    rgb = base[None, None, :] + var[:, :, None] * np.array([0.8, 1.0, 0.55])
    save_jpg(rgb, "grass-fine.jpg", 88)


def tex_macro():
    """Smooth large-scale variation (grayscale) blended over lawns, paving and plaster."""
    s = 256
    m = pnoise(s, 4, 4, 18, 690) * 0.7 + pnoise(s, 9, 9, 24, 691) * 0.3
    save_jpg(m * 255, "macro.jpg", 92)


def tex_fabric():
    """Upholstery weave (neutral, tinted per material). Tile: 0.3 m, 48 warp and weft
    threads, with slubs and a soft mottle so large cushions never look flat."""
    s, n = 256, 48
    rng = np.random.default_rng(700)
    yy, xx = np.mgrid[0:s, 0:s]
    p = s / n
    u, v = (xx % p) / p, (yy % p) / p
    over = ((xx // p + yy // p) % 2).astype(np.float32)          # plain weave
    warp = np.sin(math.pi * u) ** 0.6
    weft = np.sin(math.pi * v) ** 0.6
    thread = over * warp + (1 - over) * weft
    slub = streaks(s, 40, 701) * 0.5 + streaks(s, 40, 702).T * 0.5
    mottle = pnoise(s, 3, 3, 12, 703) - 0.5
    f = 0.86 + 0.12 * thread + 0.03 * slub + 0.06 * mottle
    rgb = np.array([236, 232, 224], dtype=np.float32)[None, None, :] * f[:, :, None]
    save_jpg(rgb, "fabric.jpg", 90)
    save_jpg(normal_map(gblur(thread + 0.15 * slub, 0.6), 1.6), "fabric-normal.jpg", 92)


def tex_rattan():
    """Hand-woven rattan cane (chairs, pendants, screens). Tile: 0.24 m.
    Wide flat strands over and under in a 2/2 basket weave with dark gaps."""
    s, n = 256, 8
    p = s // n
    rng = np.random.default_rng(710)
    yy, xx = np.mgrid[0:s, 0:s]
    cx, cy = xx // p, yy // p
    lx, ly = (xx % p) / p, (yy % p) / p
    horiz = ((cx // 2 + cy // 2) % 2) == 0
    across = np.where(horiz, ly, lx)
    along = np.where(horiz, lx, ly)
    strand = np.clip(1.0 - np.abs(across - 0.5) * 2.4, 0, 1) ** 0.5
    fib = np.where(horiz, streaks(s, 20, 711), streaks(s, 20, 712).T)
    tone = rng.normal(0, 0.06, (n, n))[cy, cx]
    f = (0.55 + 0.45 * strand) * (1.0 + tone + 0.04 * fib) * (0.92 + 0.08 * np.sin(math.pi * along))
    rgb = np.array([214, 178, 124], dtype=np.float32)[None, None, :] * f[:, :, None]
    rgb[strand < 0.15] = np.array([70, 52, 34])
    save_jpg(rgb, "rattan.jpg", 90)
    save_jpg(normal_map(gblur(strand + 0.3 * (1 - np.abs(along - 0.5)), 0.7), 3.0), "rattan-normal.jpg", 92)


def furnishings():
    print("Generating v4.9 furnishing set into", OUT)
    tex_fabric()
    tex_rattan()


def tex_foliage():
    """Dense broadleaf foliage for shrubs, hedges and tree canopies (neutral green,
    tinted per material). Thousands of pointed leaves are painted back to front with
    wrap-around copies (seamless); each leaf is lit along its length with a darker
    midrib, and deep shadow shows between them. The height map (later leaves sit
    higher) drives the normal map. Tile: about 0.8 m on shrubs."""
    s = 512
    rng = np.random.default_rng(760)
    col = Image.new("RGB", (s, s), (18, 34, 16))
    hgt = Image.new("L", (s, s), 0)
    dc, dh = ImageDraw.Draw(col), ImageDraw.Draw(hgt)
    n = 2600
    for i in range(n):
        cx, cy = rng.random() * s, rng.random() * s
        ln = rng.uniform(16, 34)
        wd = ln * rng.uniform(0.32, 0.46)
        a = rng.uniform(0, 2 * math.pi)
        ca, sa = math.cos(a), math.sin(a)
        depth = i / n
        # Leaf colour: deep to fresh green with a little yellow and blue variation.
        g = 70 + 120 * depth ** 0.8 + rng.normal(0, 12)
        r = g * rng.uniform(0.42, 0.62)
        b = g * rng.uniform(0.25, 0.42)
        # Outline: pointed at both ends, widest a third of the way along.
        pts = []
        for t in np.linspace(0, 1, 9):
            w = wd * 0.5 * math.sin(math.pi * t) * (1.15 - 0.3 * t)
            pts.append((t * ln, w))
        for t in np.linspace(1, 0, 9)[1:-1]:
            w = wd * 0.5 * math.sin(math.pi * t) * (1.15 - 0.3 * t)
            pts.append((t * ln, -w))
        for ox in (-s, 0, s):
            for oy in (-s, 0, s):
                x0, y0 = cx + ox, cy + oy
                if x0 + ln < -2 or x0 - ln > s + 2 or y0 + ln < -2 or y0 - ln > s + 2:
                    continue
                poly = [(x0 + px * ca - py * sa, y0 + px * sa + py * ca) for px, py in pts]
                dc.polygon(poly, fill=(int(r), int(g), int(b)))
                dh.polygon(poly, fill=int(40 + 215 * depth))
                # Sunlit upper half and midrib.
                tip = (x0 + ln * 0.92 * ca, y0 + ln * 0.92 * sa)
                dc.line([(x0 + 2 * ca, y0 + 2 * sa), tip], fill=(int(r * 0.7), int(g * 0.72), int(b * 0.7)), width=1)
    rgb = np.asarray(col, dtype=np.float32)
    h = np.asarray(hgt, dtype=np.float32) / 255.0
    # Ambient occlusion: low leaves (deep in the clump) are darker.
    occl = gblur(h, 3.0)
    rgb *= (0.55 + 0.6 * occl)[:, :, None]
    rgb *= (0.92 + 0.16 * (pnoise(s, 3, 3, 12, 761) - 0.5))[:, :, None]
    save_jpg(rgb * 1.12, "foliage.jpg", 88)
    save_jpg(normal_map(gblur(h, 0.9), 5.0), "foliage-normal.jpg", 90)


def tex_bark():
    """Tree bark: vertical fissured ridges with lichen flecks. Tile: 1.0 m round x
    2.0 m up the trunk; ridges run along v (image y), so the trunk's height."""
    s = 256
    rid = streaks(s, 70, 770).T * 0.7 + streaks(s, 18, 771).T * 0.3
    crack = np.clip(-rid - 0.6, 0, None)
    plate = pnoise(s, 6, 2, 14, 772) - 0.5
    f = 0.82 + 0.1 * rid - 0.35 * crack + 0.08 * plate
    rgb = np.array([150, 124, 98], dtype=np.float32)[None, None, :] * f[:, :, None]
    lichen = pnoise(s, 10, 10, 24, 773) > 0.82
    rgb[lichen] = rgb[lichen] * 0.6 + np.array([120, 128, 96]) * 0.4
    save_jpg(rgb, "bark.jpg", 88)
    save_jpg(normal_map(gblur(rid - 1.5 * crack, 0.8), 2.5), "bark-normal.jpg", 90)


def tex_mulch():
    """Planting-bed mulch: shredded bark chips over dark soil. Tile: 1.2 m."""
    s = 256
    rng = np.random.default_rng(780)
    img = Image.new("RGB", (s, s), (48, 36, 27))
    d = ImageDraw.Draw(img)
    for _ in range(2200):
        cx, cy = rng.random() * s, rng.random() * s
        ln, wd = rng.uniform(3, 9), rng.uniform(1.2, 2.6)
        a = rng.uniform(0, math.pi)
        tone = rng.uniform(0.6, 1.25)
        c = tuple(int(v * tone) for v in (112, 80, 54))
        for ox in (-s, 0, s):
            for oy in (-s, 0, s):
                x0, y0 = cx + ox, cy + oy
                if -10 < x0 < s + 10 and -10 < y0 < s + 10:
                    dx, dy = math.cos(a) * ln / 2, math.sin(a) * ln / 2
                    d.line([(x0 - dx, y0 - dy), (x0 + dx, y0 + dy)], fill=c, width=int(round(wd)))
    rgb = np.asarray(img, dtype=np.float32)
    rgb *= (0.9 + 0.2 * (pnoise(s, 3, 3, 12, 781) - 0.5))[:, :, None]
    save_jpg(rgb, "mulch.jpg", 88)


def landscaping():
    print("Generating v4.9 landscaping set into", OUT)
    tex_foliage()
    tex_bark()
    tex_mulch()


def surfaces():
    print("Generating v4.9 surface set into", OUT)
    tex_timber()
    tex_boards()
    tex_stone()
    tex_marble()
    tex_roof_tiles()
    tex_roof_seam()
    tex_thatch_straw()
    tex_slats()
    tex_grass_fine()
    tex_macro()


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
    spaced_text(d, w / 2, 96, "ALGORITHM OASIS", f_k, GOLD, 7)
    d.line([(w * 0.3, 126), (w * 0.7, 126)], fill=GOLD, width=1)
    spaced_text(d, w / 2, 184, "RESORT DIRECTORY", f_t, IVORY, 4)
    spaced_text(d, w / 2, 246, "WELCOME TO THE OASIS", f_k, GOLD, 5)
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
    spaced_text(d, w / 2, h - 70, "WWW.ALGORITHMOASIS.EXAMPLE", f_k, GOLD, 4)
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
    spaced_text(d, w / 2, 56, "ALGORITHM OASIS", f_k, accent, 6)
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


def make_reception_art():
    """Three original prints, with the same mat and palette as art-haven."""
    w, h = 640, 800
    ink, jade, sea, light = (9, 30, 24), (28, 78, 68), (60, 104, 88), (232, 200, 130)

    def save(name):
        # Keep the full-bleed motifs inside the two fine borders.
        d.rectangle((0, 0, w-1, h-1), outline=FOREST, width=28)
        d.rectangle((14, 14, w-14, h-14), outline=GOLD, width=3)
        d.rectangle((28, 28, w-28, h-28), outline=(120, 100, 60))
        img.save(os.path.join(OUT, name), optimize=True)
        print("  wrote", name)

    # Arching palm fronds: each blade tapers along a curved spine.
    img = Image.new("RGB", (w, h), ink)
    d = ImageDraw.Draw(img)
    def frond(x, y, angle, length, bend, color, underside):
        c, s = math.cos(angle), math.sin(angle)
        def point(t, v=0):
            a, b = length*t, length*(bend*t*(1-t)+v)
            return (x+c*a-s*b, y+s*a+c*b)
        for i in range(1, 19):
            t = i/20
            reach = 0.30*math.sin(math.pi*(t+0.12)/1.13)**0.65
            for side, tone in [(-1, color), (1, underside)]:
                v = reach*side
                d.polygon([point(t), point(t+0.04, v*0.43), point(t+0.18, v),
                           point(t+0.09, v*0.48), point(t+0.028)], fill=tone)
        d.line([point(i/80) for i in range(81)], fill=color, width=6, joint="curve")
    frond(-80, 45, 0.4, 720, -0.55, sea, jade)
    frond(720, 710, -2.0, 615, 0.55, jade, sea)
    frond(-65, 855, -1.04, 835, -0.42, light, GOLD_D)
    frond(690, 830, -2.85, 560, 0.65, sea, jade)
    save("art-palms.png")

    # Ocean swells, with fine gold traces following the changing crests.
    img = Image.new("RGB", (w, h), TEAL)
    d = ImageDraw.Draw(img)
    d.ellipse((122, 130, 408, 416), fill=GOLD)
    for i in range(10):
        crest = [(x, 306 + i*55 + 55*math.sin(x/116 + i*0.69)
                  + 20*math.sin(x/60 + i*0.85)) for x in range(w)]
        d.polygon(crest+[(w, h), (0, h)], fill=[jade, ink, sea, TEAL][i%4])
        d.line(crest, fill=light if i%3 == 0 else GOLD, width=5)
        for offset in (13, 22):
            d.line([(x, y+offset) for x, y in crest], fill=GOLD_D, width=2)
    save("art-waves.png")

    # Kente-inspired strips. Alternate stepped lozenges and split chevrons
    # on a staggered grid designed for this print.
    img = Image.new("RGB", (w, h), ink)
    d = ImageDraw.Draw(img)
    for col in range(5):
        x = 96 + 112*col
        for row in range(6):
            y = 100 + row*120
            a, b = [(GOLD, ink), (sea, light), (jade, GOLD), (GOLD_D, TEAL)][(col+row*3)%4]
            if (col+row)%2 == 0:
                for j in range(-3, 4):
                    span = 50 - abs(j)*12
                    d.rectangle((x-span, y+j*14-6, x+span, y+j*14+6), fill=a)
                d.polygon([(x, y-29), (x+24, y), (x, y+29), (x-24, y)], fill=b)
                d.rectangle((x-6, y-6, x+6, y+6), fill=a)
            else:
                for j in range(-2, 3):
                    cy = y + j*16
                    d.line([(x-46, cy-16), (x, cy+16), (x+46, cy-16)],
                           fill=a if j%2 else b, width=10, joint="curve")
            d.line((x-50, y+58, x+50, y+58), fill=GOLD_D, width=3)
        for side in (-1, 1):
            d.line((x+side*54, 40, x+side*54, 760), fill=sea, width=2)
    save("art-kente.png")


def make_presentation():
    w, h = 1200, 500
    arr = vgrad(w, h, [(0.0, (12, 44, 38)), (0.55, (24, 66, 58)), (1.0, (38, 59, 66))])
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    d.rectangle([22, 22, w - 22, h - 22], outline=GOLD, width=3)
    d.rectangle([34, 34, w - 34, h - 34], outline=(120, 100, 60), width=1)
    # The rising sun occupies its own space above the wordmark.
    cx = w // 2
    for r, color in [(70, (30, 82, 70)), (54, (42, 98, 82)), (38, GOLD)]:
        d.pieslice((cx-r, 124-r, cx+r, 124+r), 180, 360, fill=color)
    f_k = ImageFont.truetype(F_SANS, 30)
    f_t = ImageFont.truetype(F_SERIF_B, 72)
    f_s = ImageFont.truetype(F_SANS, 32)
    spaced_text(d, cx, 163, "ALGORITHM OASIS", f_k, GOLD, 9)
    spaced_text(d, cx, 248, "CONFERENCE & EVENTS", f_t, IVORY, 4)
    spaced_text(d, cx, 331, "MEET  ·  GATHER  ·  CELEBRATE", f_s, GOLD_L, 6)
    spaced_text(d, cx, 415, "YOUR SANCTUARY FOR IDEAS", f_k, GOLD, 5)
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

    make_sign("sign-logo.png", 1024, 220, "ALGORITHM OASIS", "RESORT  &  WELLNESS", main_size=92, sub_size=26, spacing=10)
    make_sign("sign-gate.png", 1024, 256, "ALGORITHM OASIS", "R E S O R T", main_size=88, sub_size=30, spacing=10)
    make_sign("sign-reception.png", 1024, 200, "GRAND RECEPTION", "WELCOME HOME", main_size=74, sub_size=24, spacing=8)
    make_sign("sign-pool.png", 1024, 200, "POOL & POOLSIDE", "DIVE INTO THE OASIS", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-garden.png", 1024, 200, "TROPICAL GARDEN", "A WALK THROUGH PARADISE", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-pergola.png", 1024, 200, "THE PERGOLA", "GARDEN LOUNGE", main_size=76, sub_size=24, spacing=8)
    make_sign("sign-dining.png", 1024, 200, "THE CANOPY", "RESTAURANT & BAR", main_size=82, sub_size=26, spacing=9)
    make_sign("sign-villas.png", 1024, 200, "OASIS VILLAS", "PRIVATE TROPICAL STAYS", main_size=78, sub_size=25, spacing=8)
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
    make_reception_art()
    print("Done. Files:", len(os.listdir(OUT)))


if __name__ == "__main__":
    import sys

    # `surfaces` regenerates only the v4.9 world-mapped surface set, so the signs and the
    # original textures are left byte-for-byte untouched.
    # `furnishings` does the same for the upholstery and rattan maps.
    if sys.argv[1:] == ["surfaces"]:
        surfaces()
    elif sys.argv[1:] == ["furnishings"]:
        furnishings()
    elif sys.argv[1:] == ["landscaping"]:
        landscaping()
    elif sys.argv[1:] == ["stage1"]:
        make_presentation()
        make_reception_art()
    else:
        main()
        surfaces()
        furnishings()
        landscaping()
