#!/usr/bin/env python3
"""
Baraat Run - reproducible marketing asset generator (Phase 5, ARTIST).

Usage (from repo root):
    python3 assets/generate_assets.py

Stdlib + Pillow only. Deterministic (every scene uses a seeded RNG).
Draws at 2x and downscales with LANCZOS for clean flat-vector edges.
Art style: "Bazaar Pop" - the game's own palette and flat shapes,
matching icon.svg and src/render.js. These are authored marketing
renders in the in-game art style (no device/browser capture).
"""
import math
import os
import random
import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent          # repo root
ASSETS = ROOT / "assets"
PLAY = ROOT / "play-store"
SS = 2                                                  # supersample factor

# ---------------------------------------------------------------- palette
MARIGOLD = "#FFB627"; MARIGOLD_L = "#FFC94D"; ORANGE = "#F2762E"
PINK = "#EF476F"; CHILLI = "#C9184A"; RED = "#E63946"
TEAL = "#0E7C7B"; TEAL_L = "#2EC4B6"; CREAM = "#FFF3D6"; CREAM2 = "#FFF6DE"
INDIGO = "#1D3557"; INK = "#0B1526"; SKY = "#BFE7F7"; PURPLE = "#7B2CBF"
CYAN = "#4CC9F0"; GLOW = "#FFE9A8"; BROWN = "#6B4423"; WOOD = "#9A5B23"
SKINS = ["#8D5524", "#A9713F", "#C68642", "#E0AC69", "#6B4423"]
OUTFITS = [PINK, TEAL, MARIGOLD, PURPLE, CYAN, ORANGE, CHILLI, "#4361EE",
           "#06A77D", "#E84393"]
HAIR = "#241611"

THEMES = {
    "day":    dict(road="#E9D6AC", road2="#DEC794", pave="#CDAE7C",
                   bld=["#2A9D8F", "#EF476F", "#FFB627", "#4361EE", "#7B2CBF", "#E8871E", "#118AB2", "#C9184A"],
                   win="#BFE7F7", lit="#FFE9A8", lit_r=0.2, night=False),
    "golden": dict(road="#E3B982", road2="#D6A668", pave="#C2925E",
                   bld=["#1F7A6D", "#D64570", "#E89B1C", "#3D5A9E", "#6A3FA0", "#D97706", "#0F7C8C", "#B23A48"],
                   win="#FFD9A0", lit="#FFE9A8", lit_r=0.5, night=False),
    "dusk":   dict(road="#A07E8E", road2="#8E6E80", pave="#82667C",
                   bld=["#175E63", "#8E2A4E", "#B96A1B", "#27436B", "#5B3A6E", "#9A5B23", "#14555A", "#7A2E3F"],
                   win="#5A6B9E", lit="#FFE9A8", lit_r=0.82, night=True),
    "night":  dict(road="#474D68", road2="#3B4159", pave="#313757",
                   bld=["#123C46", "#5E2140", "#7A4A12", "#1D3557", "#3D2760", "#6B4423", "#0F3A44", "#4E2438"],
                   win="#2A3560", lit="#FFE9A8", lit_r=0.96, night=True),
}
SIGNS = ["CHAI", "MITHAI", "PHOOL", "DJ", "SAREE", "BAND", "PAAN", "LASSI",
         "DULHA", "MEHNDI", "JUTTI", "SEHRA"]

# ---------------------------------------------------------------- fonts
FONT_CANDIDATES = {
    "black": ["/usr/share/fonts/truetype/noto/NotoSans-Black.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf",
              "/System/Library/Fonts/Supplemental/Arial Bold.ttf"],
    "xbold": ["/usr/share/fonts/truetype/noto/NotoSans-ExtraBold.ttf",
              "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf"],
    "bold":  ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
              "C:/Windows/Fonts/arialbd.ttf"],
    "regular": ["/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
                "C:/Windows/Fonts/arial.ttf"],
}
_font_cache = {}


def font(size, weight="black", scale=SS):
    px = max(6, int(round(size * scale)))
    key = (px, weight)
    if key not in _font_cache:
        path = next((p for p in FONT_CANDIDATES[weight] if os.path.exists(p)), None)
        _font_cache[key] = (ImageFont.truetype(path, px) if path
                            else ImageFont.load_default())
    return _font_cache[key]


def measure(text, size, weight="black"):
    return font(size, weight, 1).getlength(text)


def fit_size(text, max_w, start, weight="black", minimum=18):
    size = start
    while size > minimum and measure(text, size, weight) > max_w:
        size -= 2
    return size


# ---------------------------------------------------------------- canvas
class Ctx:
    """Logical-coordinate drawing surface, supersampled."""

    def __init__(self, w, h, bg=INDIGO, ss=SS):
        self.w, self.h, self.s = w, h, ss
        self.img = Image.new("RGB", (w * ss, h * ss), bg)
        self.d = ImageDraw.Draw(self.img, "RGBA")

    def _b(self, x, y, w, h):
        s = self.s
        return [x * s, y * s, (x + w) * s, (y + h) * s]

    def _p(self, pts):
        return [(x * self.s, y * self.s) for x, y in pts]

    def rect(self, x, y, w, h, fill):
        self.d.rectangle(self._b(x, y, w, h), fill=fill)

    def rrect(self, x, y, w, h, r, fill, outline=None, width=1):
        r = max(0, min(r, w * 0.4, h * 0.4))
        self.d.rounded_rectangle(self._b(x, y, w, h), radius=r * self.s,
                                 fill=fill, outline=outline,
                                 width=max(1, int(width * self.s)))

    def ellipse(self, cx, cy, rx, ry, fill=None, outline=None, width=1):
        self.d.ellipse(self._b(cx - rx, cy - ry, rx * 2, ry * 2), fill=fill,
                       outline=outline, width=max(1, int(width * self.s)))

    def circle(self, cx, cy, r, fill=None, outline=None, width=1):
        self.ellipse(cx, cy, r, r, fill, outline, width)

    def line(self, pts, fill, width=4):
        self.d.line(self._p(pts), fill=fill, width=max(1, int(width * self.s)),
                    joint="curve")
        for x, y in (pts[0], pts[-1]):            # round caps
            self.circle(x, y, width / 2, fill)

    def poly(self, pts, fill, outline=None, width=1):
        self.d.polygon(self._p(pts), fill=fill, outline=outline,
                       width=max(1, int(width * self.s)))

    def arc(self, cx, cy, rx, ry, a0, a1, fill, width=4):
        self.d.arc(self._b(cx - rx, cy - ry, rx * 2, ry * 2), a0, a1,
                   fill=fill, width=max(1, int(width * self.s)))

    def pieslice(self, cx, cy, rx, ry, a0, a1, fill):
        self.d.pieslice(self._b(cx - rx, cy - ry, rx * 2, ry * 2), a0, a1, fill=fill)

    def text(self, cx, cy, s, size, fill=CREAM, weight="black", anchor="mm",
             stroke=0, stroke_fill=INK):
        self.d.text((cx * self.s, cy * self.s), s,
                    font=font(size, weight, self.s), fill=fill, anchor=anchor,
                    stroke_width=int(stroke * self.s), stroke_fill=stroke_fill)

    def shadow_text(self, cx, cy, s, size, fill=CREAM, shadow=CHILLI,
                    weight="black", dx=0, dy=6):
        self.text(cx + dx, cy + dy, s, size, shadow, weight)
        self.text(cx, cy, s, size, fill, weight)

    def finish(self):
        return self.img.resize((self.w, self.h), Image.LANCZOS)


def hex_rgba(hx, a):
    hx = hx.lstrip("#")
    return tuple(int(hx[i:i + 2], 16) for i in (0, 2, 4)) + (a,)


# ---------------------------------------------------------------- motifs
def flower(c, x, y, r, petal=MARIGOLD, centre=CHILLI):
    for a in range(0, 360, 60):
        c.circle(x + r * 0.62 * math.cos(math.radians(a)),
                 y + r * 0.62 * math.sin(math.radians(a)), r * 0.58, petal)
    c.circle(x, y, r * 0.45, centre)


def garland(c, x1, y1, x2, y2, sag=60, n=11, r=17, seed=1):
    """Marigold swag on a quadratic curve (icon.svg motif)."""
    rng = random.Random(seed)
    pts = []
    for i in range(41):
        t = i / 40
        x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * (x1 + x2) / 2 + t ** 2 * x2
        y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * ((y1 + y2) / 2 + sag) + t ** 2 * y2
        pts.append((x, y))
    c.line(pts, TEAL, max(4, r * 0.34))
    cols = [(MARIGOLD, RED), (CREAM, MARIGOLD), (MARIGOLD, CHILLI), (PINK, MARIGOLD)]
    for i in range(n):
        t = i / (n - 1) if n > 1 else 0.5
        x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * (x1 + x2) / 2 + t ** 2 * x2
        y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * ((y1 + y2) / 2 + sag) + t ** 2 * y2
        petal, centre = cols[(i + rng.randint(0, 1)) % len(cols)]
        flower(c, x, y, r * (0.9 + 0.25 * math.sin(t * math.pi)), petal, centre)


def string_lights(c, x1, y1, x2, y2, sag=70, n=13, r=9, seed=2, glow=True):
    pts = []
    for i in range(41):
        t = i / 40
        pts.append(((1 - t) ** 2 * x1 + 2 * (1 - t) * t * (x1 + x2) / 2 + t ** 2 * x2,
                    (1 - t) ** 2 * y1 + 2 * (1 - t) * t * ((y1 + y2) / 2 + sag) + t ** 2 * y2))
    c.line(pts, hex_rgba(INK, 160), 3)
    cols = [GLOW, MARIGOLD, PINK, CYAN, TEAL_L]
    for i in range(n):
        t = (i + 0.5) / n
        x = (1 - t) ** 2 * x1 + 2 * (1 - t) * t * (x1 + x2) / 2 + t ** 2 * x2
        y = (1 - t) ** 2 * y1 + 2 * (1 - t) * t * ((y1 + y2) / 2 + sag) + t ** 2 * y2
        if glow:
            c.circle(x, y + r + 4, r * 2.1, hex_rgba(cols[i % len(cols)], 46))
        c.line([(x, y), (x, y + r)], INK, 3)
        c.circle(x, y + r + 4, r, cols[i % len(cols)])
        c.circle(x - r * 0.3, y + r, r * 0.32, "#FFFFFF")


def confetti(c, x, y, w, h, n=90, seed=3, size=13):
    rng = random.Random(seed)
    cols = [MARIGOLD, PINK, TEAL_L, CYAN, PURPLE, ORANGE, CREAM]
    for _ in range(n):
        px, py = x + rng.random() * w, y + rng.random() * h
        s = size * rng.uniform(0.55, 1.25)
        a = rng.uniform(0, math.pi)
        col = cols[rng.randrange(len(cols))]
        if rng.random() < 0.35:
            c.circle(px, py, s * 0.36, col)
        else:
            dx, dy = math.cos(a) * s, math.sin(a) * s
            c.line([(px - dx / 2, py - dy / 2), (px + dx / 2, py + dy / 2)], col, s * 0.42)


def firework(c, cx, cy, r, col=MARIGOLD, seed=4):
    rng = random.Random(seed)
    for i in range(16):
        a = i / 16 * math.tau + rng.uniform(-0.06, 0.06)
        r1, r2 = r * 0.28, r * rng.uniform(0.8, 1.05)
        c.line([(cx + r1 * math.cos(a), cy + r1 * math.sin(a)),
                (cx + r2 * math.cos(a), cy + r2 * math.sin(a))], col, max(3, r * 0.045))
        c.circle(cx + r2 * math.cos(a), cy + r2 * math.sin(a), max(3, r * 0.05), CREAM)
    c.circle(cx, cy, max(4, r * 0.08), CREAM)


def coin(c, cx, cy, r=20):
    c.circle(cx, cy, r, MARIGOLD, outline="#B96A1B", width=max(2, r * 0.14))
    c.circle(cx, cy, r * 0.68, MARIGOLD_L)
    c.poly([(cx, cy - r * 0.42), (cx + r * 0.3, cy), (cx, cy + r * 0.42),
            (cx - r * 0.3, cy)], "#B96A1B")


def flame(c, cx, cy, s=1.0):
    c.poly([(cx, cy - 78 * s), (cx + 40 * s, cy - 8 * s), (cx + 30 * s, cy + 42 * s),
            (cx - 30 * s, cy + 42 * s), (cx - 42 * s, cy - 6 * s)], ORANGE)
    c.poly([(cx + 4 * s, cy - 42 * s), (cx + 26 * s, cy + 4 * s),
            (cx + 16 * s, cy + 40 * s), (cx - 18 * s, cy + 40 * s),
            (cx - 22 * s, cy + 2 * s)], MARIGOLD)
    c.ellipse(cx, cy + 24 * s, 13 * s, 19 * s, GLOW)


# ---------------------------------------------------------------- dhol
DHOL_SKINS = {
    "classic":  dict(body=TEAL, stripes=[MARIGOLD, CREAM], face=CREAM, dot=MARIGOLD),
    "wood":     dict(body=WOOD, stripes=[TEAL, MARIGOLD, INDIGO], face=CREAM, dot=CHILLI),
    "marigold": dict(body="#B96A1B", stripes=[PINK, MARIGOLD_L, TEAL], face=CREAM, dot=PINK),
    "royal":    dict(body="#4A1E5C", stripes=[MARIGOLD, PURPLE, CREAM], face=CREAM2, dot=MARIGOLD),
    "neon":     dict(body=INDIGO, stripes=[PINK, CYAN, PURPLE], face="#EAF6FF", dot=CYAN),
}


def dhol(c, cx, cy, w, skin="classic"):
    """Horizontal dhol barrel, as in icon.svg. w = full width."""
    k = DHOL_SKINS[skin]
    h = w * 0.5
    c.ellipse(cx, cy + h * 0.62, w * 0.46, h * 0.18, hex_rgba(INK, 70))
    c.rrect(cx - w / 2, cy - h / 2, w, h, h / 2, k["body"])
    # painted bands (subtle, behind the rope)
    for i, col in enumerate(k["stripes"] * 2):
        bx = cx - w * 0.30 + i * w * 0.12
        c.rect(bx, cy - h * 0.47, w * 0.04, h * 0.94, hex_rgba(col, 90))
    # rope lacing zig-zag (icon.svg path)
    zig = [(cx - w * 0.32 + i * w * 0.08,
            cy - h * 0.42 if i % 2 == 0 else cy + h * 0.42) for i in range(9)]
    c.line(zig, MARIGOLD, max(3, w * 0.036))
    zig2 = [(x + w * 0.04, cy + (y - cy) * -1) for x, y in zig[:-1]]
    c.line(zig2, hex_rgba(CREAM, 130), max(2, w * 0.024))
    # cream heads
    for sx in (-1, 1):
        hx = cx + sx * (w / 2 - w * 0.045)
        c.ellipse(hx, cy, w * 0.088, h * 0.47, k["face"],
                  outline=hex_rgba(INK, 90), width=max(2, w * 0.012))
        c.ellipse(hx, cy, w * 0.04, h * 0.25, k["dot"])
    # centre diamond badge
    c.poly([(cx, cy - h * 0.20), (cx + w * 0.055, cy), (cx, cy + h * 0.20),
            (cx - w * 0.055, cy)], MARIGOLD)
    c.circle(cx, cy, max(2.5, w * 0.016), CHILLI)
    # top highlight
    c.rrect(cx - w * 0.34, cy - h * 0.44, w * 0.68, h * 0.13, h * 0.06,
            hex_rgba("#FFFFFF", 52))


def sticks(c, cx, cy, spread, length, tilt=0.62):
    for sx in (-1, 1):
        x0, y0 = cx + sx * spread, cy
        x1, y1 = cx + sx * spread * 0.18, cy + length
        c.line([(x0, y0), (x1, y1)], CREAM, max(5, length * 0.11))
        c.circle(x0, y0, max(7, length * 0.13), MARIGOLD)


# ---------------------------------------------------------------- people
ARM_POSES = [((-72, -196), (72, -196)), ((-84, -150), (64, -206)),
             ((-60, -210), (84, -146)), ((-88, -118), (88, -118)),
             ((-70, -176), (78, -168))]


def _head(c, x, y, s, skin, variant, outfit):
    c.circle(x - 27 * s, y + 2 * s, 7 * s, skin)
    c.circle(x + 27 * s, y + 2 * s, 7 * s, skin)
    c.circle(x, y, 28 * s, skin)
    # face
    if variant == "vip":
        c.rrect(x - 24 * s, y - 9 * s, 48 * s, 15 * s, 7 * s, INK)
        c.rect(x - 18 * s, y - 6 * s, 12 * s, 4 * s, CYAN)
    else:
        c.circle(x - 10 * s, y - 2 * s, 3.2 * s, INK)
        c.circle(x + 10 * s, y - 2 * s, 3.2 * s, INK)
    c.arc(x, y + 4 * s, 11 * s, 9 * s, 15, 165, INK, max(2, 3 * s))
    c.circle(x - 18 * s, y + 9 * s, 5.5 * s, hex_rgba(PINK, 130))
    c.circle(x + 18 * s, y + 9 * s, 5.5 * s, hex_rgba(PINK, 130))
    if variant in ("uncle", "vip"):
        c.ellipse(x, y + 13 * s, 13 * s, 5 * s, "#4A4A55")   # moustache
    # hair / headwear
    if variant in ("turban", "groom", "bhangra", "hero"):
        cols = {"turban": (MARIGOLD, MARIGOLD_L), "hero": (MARIGOLD, MARIGOLD_L),
                "groom": (CHILLI, PINK), "bhangra": (PINK, "#FF8FA3")}
        base, lite = cols[variant]
        c.ellipse(x, y - 24 * s, 31 * s, 19 * s, base)
        c.ellipse(x - 8 * s, y - 31 * s, 19 * s, 11 * s, lite)
        c.circle(x + 20 * s, y - 36 * s, 9 * s, base)
        c.poly([(x, y - 34 * s), (x + 7 * s, y - 22 * s), (x, y - 12 * s),
                (x - 7 * s, y - 22 * s)], TEAL_L if variant != "groom" else MARIGOLD)
        if variant == "groom":                                # sehra strings
            for i in range(-2, 3):
                c.line([(x + i * 11 * s, y - 20 * s), (x + i * 12 * s, y + 16 * s)],
                       hex_rgba(MARIGOLD_L, 200), max(2, 3 * s))
                c.circle(x + i * 12 * s, y + 18 * s, 3.4 * s, MARIGOLD)
    elif variant in ("aunty", "queen"):
        c.pieslice(x, y - 4 * s, 30 * s, 30 * s, 180, 360, HAIR)
        c.circle(x + 26 * s, y - 26 * s, 11 * s, HAIR)       # bun
        flower(c, x + 30 * s, y - 32 * s, 8 * s, MARIGOLD, CREAM)
        flower(c, x + 20 * s, y - 38 * s, 6 * s, PINK, CREAM)
        c.circle(x, y - 14 * s, 3.4 * s, CHILLI)              # bindi
        if variant == "queen":
            c.rect(x - 34 * s, y - 16 * s, 12 * s, 62 * s, HAIR)
            c.rect(x + 22 * s, y - 16 * s, 12 * s, 62 * s, HAIR)
    elif variant == "dj":
        c.pieslice(x, y - 4 * s, 30 * s, 30 * s, 180, 360, HAIR)
        c.arc(x, y - 2 * s, 34 * s, 34 * s, 180, 360, PURPLE, max(3, 8 * s))
        c.rrect(x - 40 * s, y - 12 * s, 14 * s, 26 * s, 6 * s, PURPLE)
        c.rrect(x + 26 * s, y - 12 * s, 14 * s, 26 * s, 6 * s, PURPLE)
        c.circle(x - 33 * s, y + 1 * s, 4 * s, CYAN)
        c.circle(x + 33 * s, y + 1 * s, 4 * s, CYAN)
    elif variant == "uncle":
        c.arc(x, y - 6 * s, 27 * s, 24 * s, 195, 345, "#4A4A55", max(3, 7 * s))
    else:                                                     # kid / vip hair
        c.pieslice(x, y - 5 * s, 29 * s, 27 * s, 180, 360, HAIR)
        c.circle(x + 14 * s, y - 27 * s, 8 * s, HAIR)


def person(c, x, feet_y, s=1.0, outfit=PINK, skin=None, variant="kid",
           pose=0, flip=1, vest=None):
    """Front-facing dancer. Height ~215*s, feet at feet_y."""
    skin = skin or SKINS[1]
    pose = ARM_POSES[pose % len(ARM_POSES)]
    c.ellipse(x, feet_y + 4 * s, 46 * s, 10 * s, hex_rgba(INK, 64))
    step = 16 * s * flip
    # legs + shoes
    for sx, dy in ((-1, 0), (1, -10 * s)):
        c.line([(x + sx * 13 * s, feet_y - 62 * s),
                (x + sx * 20 * s + (step if sx > 0 else -step * 0.4), feet_y - 6 * s + dy)],
               INDIGO if variant != "aunty" else outfit, 15 * s)
        fx = x + sx * 20 * s + (step if sx > 0 else -step * 0.4)
        c.ellipse(fx + 4 * s, feet_y - 4 * s + dy, 13 * s, 6 * s, INK)
    # arms (behind body top, hands up)
    hands = []
    for sx, (hx, hy) in zip((-1, 1), pose):
        hand = (x + hx * s * flip, feet_y + hy * s)
        hands.append(hand)
        c.line([(x + sx * 30 * s, feet_y - 128 * s), hand], outfit, 17 * s)
        c.line([(x + sx * 30 * s + (hand[0] - (x + sx * 30 * s)) * 0.55,
                 feet_y - 128 * s + (hand[1] - (feet_y - 128 * s)) * 0.55), hand],
               skin, 13 * s)
        c.circle(hand[0], hand[1], 9 * s, skin)
    # body
    if variant == "aunty":
        c.poly([(x - 30 * s, feet_y - 138 * s), (x + 30 * s, feet_y - 138 * s),
                (x + 52 * s, feet_y - 8 * s), (x - 52 * s, feet_y - 8 * s)], outfit)
        c.poly([(x - 30 * s, feet_y - 138 * s), (x + 6 * s, feet_y - 138 * s),
                (x + 44 * s, feet_y - 30 * s), (x + 22 * s, feet_y - 22 * s)], MARIGOLD)
        c.line([(x - 52 * s, feet_y - 12 * s), (x + 52 * s, feet_y - 12 * s)], MARIGOLD, 7 * s)
    else:
        belly = 10 * s if variant == "uncle" else 0
        c.poly([(x - 34 * s, feet_y - 140 * s), (x + 34 * s, feet_y - 140 * s),
                (x + 42 * s + belly, feet_y - 52 * s), (x - 42 * s - belly, feet_y - 52 * s)],
               outfit)
        vest = vest or TEAL
        c.poly([(x - 34 * s, feet_y - 140 * s), (x - 6 * s, feet_y - 140 * s),
                (x - 10 * s, feet_y - 56 * s), (x - 40 * s, feet_y - 56 * s)], vest)
        c.poly([(x + 34 * s, feet_y - 140 * s), (x + 6 * s, feet_y - 140 * s),
                (x + 10 * s, feet_y - 56 * s), (x + 40 * s, feet_y - 56 * s)], vest)
        c.line([(x - 38 * s, feet_y - 58 * s), (x + 38 * s, feet_y - 58 * s)], MARIGOLD, 6 * s)
        # sash
        c.line([(x - 30 * s, feet_y - 136 * s), (x + 34 * s, feet_y - 66 * s)],
               hex_rgba(PINK if outfit != PINK else MARIGOLD, 210), 11 * s)
    if variant == "vip":                                      # gold chain
        c.arc(x, feet_y - 132 * s, 20 * s, 22 * s, 20, 160, MARIGOLD, max(2, 5 * s))
        c.circle(x, feet_y - 108 * s, 6 * s, MARIGOLD)
    _head(c, x, feet_y - 168 * s, s, skin, variant, outfit)
    return hands


HERO_LOOKS = {
    "classic": dict(kurta=CREAM, vest=TEAL, variant="hero", skin=SKINS[1], dhol="wood"),
    "dj":      dict(kurta="#22223B", vest=PURPLE, variant="dj", skin=SKINS[1], dhol="neon"),
    "groom":   dict(kurta=CREAM2, vest="#B96A1B", variant="groom", skin=SKINS[2], dhol="royal"),
    "queen":   dict(kurta=PINK, vest=TEAL, variant="queen", skin=SKINS[2], dhol="marigold"),
    "bhangra": dict(kurta=MARIGOLD, vest=CHILLI, variant="bhangra", skin=SKINS[0], dhol="marigold"),
}


def hero(c, x, feet_y, s=1.4, look="classic", strike=1):
    """Dhol player: turban/headwear, kurta+vest, dhol at waist, sticks up."""
    k = HERO_LOOKS[look]
    c.ellipse(x, feet_y + 5 * s, 58 * s, 12 * s, hex_rgba(INK, 70))
    for sx, dy in ((-1, 0), (1, -9 * s)):
        c.line([(x + sx * 15 * s, feet_y - 66 * s),
                (x + sx * 26 * s, feet_y - 6 * s + dy)], INDIGO, 17 * s)
        c.ellipse(x + sx * 30 * s, feet_y - 4 * s + dy, 15 * s, 7 * s, INK)
    c.poly([(x - 38 * s, feet_y - 146 * s), (x + 38 * s, feet_y - 146 * s),
            (x + 48 * s, feet_y - 48 * s), (x - 48 * s, feet_y - 48 * s)], k["kurta"])
    c.poly([(x - 38 * s, feet_y - 146 * s), (x - 7 * s, feet_y - 146 * s),
            (x - 11 * s, feet_y - 52 * s), (x - 45 * s, feet_y - 52 * s)], k["vest"])
    c.poly([(x + 38 * s, feet_y - 146 * s), (x + 7 * s, feet_y - 146 * s),
            (x + 11 * s, feet_y - 52 * s), (x + 45 * s, feet_y - 52 * s)], k["vest"])
    c.line([(x - 34 * s, feet_y - 142 * s), (x + 38 * s, feet_y - 70 * s)],
           hex_rgba(PINK, 200), 12 * s)
    _head(c, x, feet_y - 176 * s, 1.08 * s, k["skin"], k["variant"], k["kurta"])
    # arms to raised sticks
    raise_l = 26 * s if strike > 0 else 4 * s
    raise_r = 4 * s if strike > 0 else 26 * s
    hands = [(x - 74 * s, feet_y - 150 * s - raise_l),
             (x + 74 * s, feet_y - 150 * s - raise_r)]
    for sx, hand in zip((-1, 1), hands):
        c.line([(x + sx * 34 * s, feet_y - 134 * s), hand], k["kurta"], 19 * s)
        c.line([((x + sx * 34 * s + hand[0]) / 2, (feet_y - 134 * s + hand[1]) / 2), hand],
               k["skin"], 14 * s)
    # dhol in front of waist
    dhol(c, x, feet_y - 76 * s, 146 * s, k["dhol"])
    for hand, sx in zip(hands, (-1, 1)):
        tip = (x + sx * 34 * s, feet_y - 108 * s)
        c.line([hand, tip], CREAM, max(3, 6 * s))
        c.circle(hand[0], hand[1], 10 * s, k["skin"])
        c.circle(tip[0], tip[1], 6 * s, MARIGOLD)


def conga(c, pts, s=0.92, seed=5, variants=None):
    """Dancers along a path (list of (x, feet_y)), back-to-front order given."""
    rng = random.Random(seed)
    variants = variants or ["kid", "aunty", "turban", "vip", "kid", "uncle", "aunty", "turban"]
    for i, (x, y) in enumerate(pts):
        person(c, x, y, s * rng.uniform(0.92, 1.05), OUTFITS[i % len(OUTFITS)],
               SKINS[i % len(SKINS)], variants[i % len(variants)],
               pose=i, flip=1 if i % 2 else -1)


def s_curve(x0, y0, x1, y1, n, amp=120):
    pts = []
    for i in range(n):
        t = i / max(1, n - 1)
        pts.append((x0 + (x1 - x0) * t + math.sin(t * math.pi * 2.2) * amp * (1 - t * 0.4),
                    y0 + (y1 - y0) * t))
    return pts


# ---------------------------------------------------------------- cow etc
def cow(c, cx, feet_y, s=1.0, flip=1):
    """Placid cow, side profile. flip=1 faces left."""
    def X(dx):
        return cx + dx * s * flip
    c.ellipse(cx, feet_y + 4 * s, 105 * s, 13 * s, hex_rgba(INK, 64))
    for dx, dy in ((-62, 0), (-34, -6), (48, 0), (74, -6)):   # legs
        c.rrect(X(dx) - 10 * s, feet_y - 74 * s + dy * s, 20 * s, 74 * s, 9 * s, CREAM2)
        c.rrect(X(dx) - 11 * s, feet_y - 16 * s + dy * s, 22 * s, 15 * s, 6 * s, "#8A5A3B")
    # tail
    c.line([(X(96), feet_y - 150 * s), (X(116), feet_y - 84 * s)], "#E7D3A1", 9 * s)
    c.ellipse(X(118), feet_y - 72 * s, 10 * s, 18 * s, BROWN)
    # body + hump + spots
    c.rrect(cx - 102 * s, feet_y - 168 * s, 204 * s, 108 * s, 52 * s, CREAM2)
    c.ellipse(X(-52), feet_y - 166 * s, 40 * s, 26 * s, CREAM2)
    c.ellipse(X(28), feet_y - 128 * s, 38 * s, 27 * s, "#E8B4B8")
    c.ellipse(X(-16), feet_y - 96 * s, 26 * s, 18 * s, "#D9A066")
    c.ellipse(X(72), feet_y - 104 * s, 20 * s, 15 * s, "#E8B4B8")
    # head
    hx, hy = X(-112), feet_y - 138 * s
    c.ellipse(X(-88), feet_y - 176 * s, 26 * s, 12 * s, "#E8B4B8")   # ear
    c.arc(hx + 16 * s * flip, hy - 34 * s, 20 * s, 18 * s,
          200 if flip > 0 else -20, 330 if flip > 0 else 160, "#D9A066", max(3, 8 * s))
    c.rrect(hx - 34 * s, hy - 40 * s, 68 * s, 92 * s, 30 * s, CREAM2)
    c.ellipse(hx - 6 * s * flip, hy + 34 * s, 30 * s, 22 * s, "#F2C4CE")  # muzzle
    c.circle(hx - 16 * s * flip, hy + 32 * s, 4.5 * s, CHILLI)
    c.circle(hx + 4 * s * flip, hy + 32 * s, 4.5 * s, CHILLI)
    c.arc(hx - 4 * s * flip, hy + 40 * s, 13 * s, 9 * s, 15, 165, INK, max(2, 3.5 * s))
    # placid half-closed eye + lashes
    ex = hx + 8 * s * flip
    c.arc(ex, hy - 12 * s, 9 * s, 8 * s, 180, 360, INK, max(2, 4 * s))
    c.line([(ex - 9 * s, hy - 12 * s), (ex - 14 * s, hy - 17 * s)], INK, max(2, 3 * s))
    flower(c, hx + 22 * s * flip, hy - 42 * s, 11 * s, MARIGOLD, PINK)
    # marigold garland round neck + bell
    for i in range(7):
        a = math.radians(28 + i * 21)
        flower(c, X(-78) + 30 * s * math.cos(a) * flip, feet_y - 118 * s + 42 * s * math.sin(a),
               10 * s, MARIGOLD if i % 2 else PINK, CREAM)
    c.circle(X(-78), feet_y - 66 * s, 11 * s, MARIGOLD)
    c.circle(X(-78), feet_y - 62 * s, 4 * s, BROWN)


def scooter(c, cx, feet_y, s=1.0, col=TEAL):
    c.ellipse(cx, feet_y + 3 * s, 72 * s, 9 * s, hex_rgba(INK, 60))
    for dx in (-46, 48):
        c.circle(cx + dx * s, feet_y - 18 * s, 19 * s, INK)
        c.circle(cx + dx * s, feet_y - 18 * s, 8 * s, "#8A93A8")
    c.poly([(cx - 58 * s, feet_y - 34 * s), (cx - 20 * s, feet_y - 58 * s),
            (cx + 26 * s, feet_y - 56 * s), (cx + 52 * s, feet_y - 30 * s),
            (cx + 30 * s, feet_y - 22 * s), (cx - 40 * s, feet_y - 22 * s)], col)
    c.rrect(cx - 44 * s, feet_y - 76 * s, 52 * s, 16 * s, 8 * s, INK)      # seat
    c.line([(cx + 44 * s, feet_y - 52 * s), (cx + 58 * s, feet_y - 96 * s)], INK, 8 * s)
    c.line([(cx + 44 * s, feet_y - 96 * s), (cx + 72 * s, feet_y - 96 * s)], INK, 8 * s)
    c.circle(cx + 56 * s, feet_y - 66 * s, 9 * s, GLOW)
    # rider
    c.line([(cx - 6 * s, feet_y - 72 * s), (cx + 30 * s, feet_y - 44 * s)], INDIGO, 15 * s)
    c.poly([(cx - 26 * s, feet_y - 128 * s), (cx + 8 * s, feet_y - 128 * s),
            (cx + 12 * s, feet_y - 70 * s), (cx - 22 * s, feet_y - 70 * s)], ORANGE)
    c.line([(cx + 2 * s, feet_y - 118 * s), (cx + 54 * s, feet_y - 94 * s)], SKINS[2], 12 * s)
    c.circle(cx - 8 * s, feet_y - 146 * s, 21 * s, SKINS[2])
    c.pieslice(cx - 8 * s, feet_y - 148 * s, 24 * s, 24 * s, 180, 360, CHILLI)
    c.rect(cx - 32 * s, feet_y - 150 * s, 48 * s, 7 * s, CHILLI)


def barrel(c, cx, feet_y, s=1.0):
    c.ellipse(cx, feet_y + 3 * s, 42 * s, 8 * s, hex_rgba(INK, 60))
    c.rrect(cx - 38 * s, feet_y - 96 * s, 76 * s, 96 * s, 16 * s, "#B96A1B")
    for dy in (-78, -48, -18):
        c.rect(cx - 38 * s, feet_y + dy * s, 76 * s, 9 * s, "#7A4A1E")
    c.ellipse(cx, feet_y - 96 * s, 38 * s, 11 * s, "#D9A066")
    c.ellipse(cx, feet_y - 96 * s, 24 * s, 7 * s, "#B96A1B")


def barricade(c, cx, feet_y, s=1.0):
    c.ellipse(cx, feet_y + 3 * s, 84 * s, 9 * s, hex_rgba(INK, 60))
    for dx in (-66, 66):
        c.line([(cx + dx * s, feet_y - 74 * s), (cx + (dx - 12) * s, feet_y)], INK, 10 * s)
        c.line([(cx + dx * s, feet_y - 74 * s), (cx + (dx + 12) * s, feet_y)], INK, 10 * s)
    c.rrect(cx - 88 * s, feet_y - 104 * s, 176 * s, 40 * s, 10 * s, CREAM2)
    for i in range(5):
        bx = cx - 82 * s + i * 36 * s
        c.poly([(bx, feet_y - 64 * s), (bx + 18 * s, feet_y - 104 * s),
                (bx + 34 * s, feet_y - 104 * s), (bx + 16 * s, feet_y - 64 * s)], CHILLI)


def puddle(c, cx, cy, rx=90, ry=26):
    c.ellipse(cx, cy, rx, ry, hex_rgba(CYAN, 190))
    c.ellipse(cx - rx * 0.3, cy - ry * 0.25, rx * 0.42, ry * 0.4, hex_rgba("#FFFFFF", 150))
    c.ellipse(cx + rx * 0.38, cy + ry * 0.2, rx * 0.3, ry * 0.32, hex_rgba(SKY, 170))


# ---------------------------------------------------------------- street
def street(c, w, h, theme="day", seed=7, top=0, bottom=None, signs=None,
           lights=True, garlands=True, signs_on=True, clear_top=0):
    """Top-down shopfront street, slight perspective taper toward the top."""
    th = THEMES[theme]
    bottom = h if bottom is None else bottom
    rng = random.Random(seed)
    signs = signs or SIGNS
    c.rect(0, top, w, bottom - top, th["pave"])

    def edge(y, side):
        t = (y - top) / max(1, bottom - top)
        inner = w * (0.245 - 0.085 * t)
        return inner if side < 0 else w - inner

    # road
    c.poly([(edge(top, -1), top), (edge(top, 1), top),
            (edge(bottom, 1), bottom), (edge(bottom, -1), bottom)], th["road"])
    for i in range(7):                                   # worn patches
        py = top + (i + 0.5) / 7 * (bottom - top)
        c.ellipse(w / 2 + rng.uniform(-0.16, 0.16) * w, py,
                  w * rng.uniform(0.05, 0.1), (bottom - top) * 0.022,
                  hex_rgba(th["road2"], 150))
    # centre dashes (grow toward viewer)
    y = top + 30
    while y < bottom - 40:
        t = (y - top) / max(1, bottom - top)
        dh = 34 + 66 * t
        c.rrect(w / 2 - (5 + 5 * t), y, 10 + 10 * t, dh, 6, hex_rgba(CREAM, 200))
        y += dh + 52 + 40 * t
    # shopfronts
    seg = (bottom - top) / 5.2
    for side in (-1, 1):
        for i in range(6):
            y0 = top + i * seg - seg * 0.12
            y1 = y0 + seg
            col = th["bld"][(i * 2 + (0 if side < 0 else 3) + seed) % len(th["bld"])]
            x_out = 0 if side < 0 else w
            c.poly([(x_out, y0), (edge(y0, side), y0),
                    (edge(y1, side), y1), (x_out, y1)], col)
            c.line([(edge(y0, side), y0), (edge(y1, side), y1)],
                   hex_rgba(INK, 70), 5)
            # windows
            bw = abs(edge(y0, side) - x_out)
            for r in range(3):
                for cc in range(2):
                    wx = (x_out + bw * (0.16 + cc * 0.44)) if side < 0 else \
                         (w - bw * (0.16 + cc * 0.44) - bw * 0.3)
                    wy = y0 + seg * (0.34 + r * 0.21)
                    lit = rng.random() < th["lit_r"]
                    c.rrect(wx, wy, bw * 0.3, seg * 0.15, 6,
                            th["lit"] if lit else th["win"])
                    if lit and th["night"]:
                        c.rrect(wx - 5, wy - 5, bw * 0.3 + 10, seg * 0.15 + 10, 9,
                                hex_rgba(GLOW, 40))
            if not signs_on or y0 + seg * 0.06 < clear_top:
                continue
            # sign board + awning at street level of each segment
            word = signs[(i * 3 + (0 if side < 0 else 5) + seed) % len(signs)]
            sign_col = [TEAL, PINK, PURPLE, "#B96A1B", "#4361EE", CHILLI][
                (i + (0 if side < 0 else 2)) % 6]
            sx = 14 if side < 0 else w - bw + 2
            sw = bw - 26
            c.rrect(sx, y0 + seg * 0.06, sw, seg * 0.2, 12, sign_col)
            c.text(sx + sw / 2, y0 + seg * 0.165, word,
                   fit_size(word, sw - 18, 44), CREAM, "black")
            awn = [TEAL, PINK, PURPLE, ORANGE][(i + (1 if side > 0 else 0)) % 4]
            ax0 = edge(y1 - seg * 0.16, side)
            c.poly([(ax0, y1 - seg * 0.16),
                    (ax0 - side * -34, y1 - seg * 0.16) if False else
                    (ax0 + (34 if side < 0 else -34), y1 - seg * 0.16),
                    (ax0 + (44 if side < 0 else -44), y1 - seg * 0.02),
                    (ax0, y1 - seg * 0.02)], awn)
            for k in range(4):                           # awning stripes
                t0 = k / 4
                c.line([(ax0 + (34 if side < 0 else -34) * t0, y1 - seg * 0.16),
                        (ax0 + (44 if side < 0 else -44) * t0, y1 - seg * 0.02)],
                       hex_rgba(CREAM, 130), 7)
    # overhead garlands / lights
    if garlands:
        for i, fy in enumerate((0.16, 0.52, 0.86)):
            y = top + (bottom - top) * fy
            garland(c, edge(y, -1) - 30, y, edge(y, 1) + 30, y,
                    sag=64, n=13, r=16, seed=seed + i)
    if lights and th["night"]:
        for i, fy in enumerate((0.33, 0.69)):
            y = top + (bottom - top) * fy
            string_lights(c, edge(y, -1) - 20, y, edge(y, 1) + 20, y,
                          sag=78, n=15, r=9, seed=seed + 20 + i)


def venue_arch(c, cx, top_y, w, h, label="SHAADI", night=False):
    """Wedding venue gate: pillars, arch beam, garlands, lit doorway."""
    pw = w * 0.13
    # doorway glow
    c.rrect(cx - w / 2 + pw, top_y + h * 0.3, w - pw * 2, h * 0.7, 26,
            GLOW if night else "#FFE9A8")
    c.rrect(cx - w * 0.16, top_y + h * 0.42, w * 0.32, h * 0.58, 18,
            "#FFF8E1" if night else CREAM2)
    c.line([(cx, top_y + h * 0.44), (cx, top_y + h * 0.98)],
           hex_rgba("#B96A1B", 160), max(3, w * 0.008))
    for fx in (-0.3, -0.22, 0.22, 0.3):                  # hanging strands
        for i in range(5):
            flower(c, cx + w * fx, top_y + h * (0.4 + i * 0.11), w * 0.02,
                   MARIGOLD if i % 2 else PINK, CREAM)
    for sx in (-1, 1):                                   # diyas at the steps
        dx = cx + sx * w * 0.24
        c.ellipse(dx, top_y + h * 0.97, w * 0.035, h * 0.02, "#B96A1B")
        flame(c, dx, top_y + h * 0.945, s=max(0.14, w / 2600))
    for sx in (-1, 1):                                   # pillars
        px = cx + sx * (w / 2 - pw / 2) - pw / 2
        c.rrect(px, top_y + h * 0.16, pw, h * 0.84, 16, CHILLI)
        c.rect(px, top_y + h * 0.16, pw * 0.34, h * 0.84, hex_rgba("#FFFFFF", 60))
        for i in range(4):
            flower(c, px + pw / 2, top_y + h * (0.34 + i * 0.18), pw * 0.3,
                   MARIGOLD if i % 2 else PINK, CREAM)
        c.rrect(px - pw * 0.16, top_y + h * 0.1, pw * 1.32, h * 0.09, 10, MARIGOLD)
    # arch beam
    c.rrect(cx - w / 2 - pw * 0.2, top_y, w + pw * 0.4, h * 0.24, h * 0.11, CHILLI)
    c.rrect(cx - w / 2 - pw * 0.2, top_y, w + pw * 0.4, h * 0.075, h * 0.037, MARIGOLD)
    c.text(cx, top_y + h * 0.135, label, fit_size(label, w * 0.72, h * 0.17), CREAM)
    for sx in (-1, 1):                                   # finials
        c.circle(cx + sx * (w / 2 + pw * 0.1), top_y - h * 0.015, pw * 0.34, MARIGOLD)
        c.poly([(cx + sx * (w / 2 + pw * 0.1), top_y - h * 0.14),
                (cx + sx * (w / 2 + pw * 0.1) + pw * 0.22, top_y - h * 0.03),
                (cx + sx * (w / 2 + pw * 0.1) - pw * 0.22, top_y - h * 0.03)], PINK)
    garland(c, cx - w / 2, top_y + h * 0.26, cx, top_y + h * 0.26,
            sag=h * 0.13, n=7, r=w * 0.026, seed=31)
    garland(c, cx, top_y + h * 0.26, cx + w / 2, top_y + h * 0.26,
            sag=h * 0.13, n=7, r=w * 0.026, seed=32)
    string_lights(c, cx - w / 2, top_y + h * 0.3, cx + w / 2, top_y + h * 0.3,
                  sag=h * 0.16, n=11, r=max(5, w * 0.011), seed=33, glow=night)
    # steps
    c.rrect(cx - w * 0.34, top_y + h * 0.965, w * 0.68, h * 0.05, 8, hex_rgba(INK, 90))


# ---------------------------------------------------------------- UI bits
def pill(c, cx, cy, w, h, fill, text=None, size=40, text_fill=CREAM, weight="black"):
    c.rrect(cx - w / 2, cy - h / 2, w, h, h / 2, fill)
    if text:
        c.text(cx, cy + 2, text, fit_size(text, w - 36, size, weight), text_fill, weight)


def hud(c, w, coins="386", line="x18", tier="FULL BARAAT", mood=0.72, y=58):
    pill(c, 150, y, 236, 76, hex_rgba(INDIGO, 235))
    coin(c, 76, y, 24)
    c.text(168, y + 2, coins, 44, CREAM)
    pill(c, w / 2, y, 400, 76, hex_rgba(CHILLI, 240), tier, 42)
    pill(c, w - 150, y, 236, 76, hex_rgba(INDIGO, 235))
    flower(c, w - 228, y, 20, MARIGOLD, PINK)
    c.text(w - 128, y + 2, line, 44, CREAM)
    # mood bar
    c.rrect(44, y + 56, 300, 30, 15, hex_rgba(INDIGO, 220))
    c.rrect(50, y + 62, 288 * mood, 18, 9, MARIGOLD if mood > 0.35 else PINK)
    c.text(366, y + 72, "MOOD", 26, CREAM, "xbold", anchor="lm")
    c.circle(w - 66, y + 71, 30, hex_rgba(INDIGO, 220))   # pause
    c.rect(w - 76, y + 57, 8, 28, CREAM)
    c.rect(w - 62, y + 57, 8, 28, CREAM)


def caption(c, w, h, text, band_h=None):
    band_h = band_h or int(h * 0.12)
    y0 = h - band_h
    c.rect(0, y0, w, band_h, INDIGO)
    c.rect(0, y0, w, 10, MARIGOLD)
    for i in range(9):                                   # marigold dots
        flower(c, 60 + i * (w - 120) / 8, y0 + 34, 13,
               MARIGOLD if i % 2 else PINK, CREAM)
    words, lines, cur = text.split(), [], ""
    for word in words:
        if measure(cur + " " + word, 64) > w - 110 and cur:
            lines.append(cur); cur = word
        else:
            cur = (cur + " " + word).strip()
    lines.append(cur)
    size = 66 if len(lines) == 1 else 58
    total = len(lines) * size * 1.18
    start = y0 + band_h / 2 + 22 - total / 2 + size / 2
    for i, ln in enumerate(lines):
        c.text(w / 2, start + i * size * 1.18, ln,
               fit_size(ln, w - 90, size), CREAM)


def floater(c, x, y, text, size=64, fill=MARIGOLD, angle=-6):
    layer = Ctx(int(measure(text, size) + 90), int(size * 1.9), (0, 0, 0), ss=SS)
    layer.img = Image.new("RGBA", layer.img.size, (0, 0, 0, 0))
    layer.d = ImageDraw.Draw(layer.img)
    layer.shadow_text(layer.w / 2, layer.h / 2, text, size, fill, INK, dy=6)
    rot = layer.img.rotate(angle, expand=True, resample=Image.BICUBIC)
    c.img.paste(rot, (int((x - layer.w / 2) * c.s), int((y - layer.h / 2) * c.s)), rot)
    c.d = ImageDraw.Draw(c.img, "RGBA")


def gate(c, cx, top_y, w, h, label, sub, col):
    c.rrect(cx - w / 2, top_y, w, h, 30, hex_rgba(col, 205))
    c.rrect(cx - w / 2, top_y, w, h, 30, None, outline=CREAM, width=8)
    for sx in (-1, 1):
        c.rrect(cx + sx * (w / 2) - 16, top_y - 26, 32, h + 66, 14, INDIGO)
        c.circle(cx + sx * (w / 2), top_y - 40, 24, MARIGOLD)
    garland(c, cx - w / 2, top_y + 16, cx + w / 2, top_y + 16,
            sag=52, n=7, r=15, seed=int(cx) % 97)
    c.shadow_text(cx, top_y + h * 0.44, label, fit_size(label, w - 60, 128),
                  CREAM, INK, dy=7)
    pill(c, cx, top_y + h * 0.78, w * 0.74, 62, hex_rgba(INDIGO, 235), sub, 38)


def wordmark(c, cx, cy, size=150, stacked=False, sub=None):
    if stacked:
        c.shadow_text(cx, cy - size * 0.52, "BARAAT", size, CREAM, CHILLI, dy=size * 0.055)
        c.shadow_text(cx, cy + size * 0.52, "RUN", size, MARIGOLD, CHILLI, dy=size * 0.055)
        bottom = cy + size * 1.12
    else:
        w1 = measure("BARAAT ", size); w2 = measure("RUN", size)
        x = cx - (w1 + w2) / 2
        c.text(x + w1 / 2, cy + size * 0.055, "BARAAT", size, CHILLI)
        c.text(x + w1 / 2, cy, "BARAAT", size, CREAM)
        c.text(x + w1 + w2 / 2, cy + size * 0.055, "RUN", size, CHILLI)
        c.text(x + w1 + w2 / 2, cy, "RUN", size, MARIGOLD)
        bottom = cy + size * 0.68
    if sub:
        pill(c, cx, bottom + 34, measure(sub, 40, "xbold") + 84, 68, TEAL, sub, 40,
             weight="xbold")
    return bottom


def icon_mark(c, cx, cy, size):
    """Evolved icon.svg mark: garland, crossed sticks, dhol, conga dots.
    size = mark width; centred on (cx, cy)."""
    u = size / 512
    garland(c, cx - 164 * u, cy - 150 * u, cx + 164 * u, cy - 150 * u,
            sag=66 * u, n=7, r=19 * u, seed=11)
    sticks(c, cx, cy - 66 * u, 92 * u, 84 * u)
    dhol(c, cx, cy + 60 * u, 272 * u, "classic")
    dots = [(-116, 164, 17, RED), (-64, 178, 19, MARIGOLD), (-8, 164, 21, CREAM),
            (48, 178, 19, TEAL_L), (100, 164, 17, MARIGOLD), (144, 146, 13, RED)]
    for dx, dy, r, col in dots:
        c.circle(cx + dx * u, cy + dy * u, r * u, col)
        c.circle(cx + dx * u, cy + dy * u - r * u * 0.3, r * u * 0.34, hex_rgba(INK, 120))


# ---------------------------------------------------------------- logo/icon
def scene_logo(w=1024, h=1024):
    c = Ctx(w, h, INDIGO)
    for i, fy in enumerate((0.06, 0.94)):
        string_lights(c, -20, h * fy, w + 20, h * fy, sag=54, n=15, r=9, seed=40 + i)
    confetti(c, 40, 90, w - 80, h - 180, n=46, seed=41, size=12)
    # hero + conga arc (the mark)
    hero(c, w / 2, h * 0.525, s=1.95, look="classic", strike=1)
    arc_pts = [(w / 2 + math.sin(a) * w * 0.345, h * 0.585 + math.cos(a) * 26)
               for a in (-1.15, -0.72, -0.34, 0.34, 0.72, 1.15)]
    for i, (x, y) in enumerate(arc_pts):
        person(c, x, y, 0.88, OUTFITS[i % len(OUTFITS)], SKINS[i % len(SKINS)],
               ["aunty", "turban", "kid", "vip", "aunty", "kid"][i], pose=i,
               flip=1 if x < w / 2 else -1)
    garland(c, w * 0.14, h * 0.055, w * 0.86, h * 0.055, sag=52, n=11, r=19, seed=42)
    wordmark(c, w / 2, h * 0.725, size=134, sub="DHOL DHAMAKA")
    c.text(w / 2, h * 0.925, "Lead the wedding party home!", 42, SKY, "xbold")
    return c.finish()


def scene_icon(size=512):
    c = Ctx(size, size, INDIGO)
    # subtle street glow disc behind mark, still full-bleed indigo
    c.circle(size / 2, size * 0.52, size * 0.42, hex_rgba(TEAL, 66))
    c.circle(size / 2, size * 0.52, size * 0.42, None,
             outline=hex_rgba(MARIGOLD, 110), width=max(2, size * 0.008))
    icon_mark(c, size / 2, size * 0.5, size * 0.86)
    return c.finish()


def scene_favicon(size=64):
    c = Ctx(size, size, INDIGO, ss=8)
    garland(c, 8, 10, 56, 10, sag=9, n=5, r=4.6, seed=11)
    sticks(c, 32, 22, 15, 13)
    dhol(c, 32, 40, 46, "classic")
    for dx, col in ((-14, RED), (0, CREAM), (14, MARIGOLD)):
        c.circle(32 + dx, 57, 4, col)
    return c.finish()


# ---------------------------------------------------------------- banners
def _night_street_band(c, w, h, horizon):
    """Indigo night backdrop: building silhouettes + road to venue."""
    c.rect(0, 0, w, h, INDIGO)
    rng = random.Random(99)
    x = -30
    while x < w + 30:
        bw = rng.uniform(w * 0.07, w * 0.13)
        bh = rng.uniform(h * 0.2, h * 0.42)
        c.rect(x, horizon - bh, bw, bh, "#16294A")
        for _ in range(14):
            if rng.random() < 0.75:
                c.rect(x + rng.uniform(8, bw - 18), horizon - bh + rng.uniform(10, bh - 22),
                       9, 12, hex_rgba(GLOW, rng.randint(120, 235)))
        x += bw + rng.uniform(4, 22)
    c.poly([(w * 0.06, h), (w * 0.4, horizon), (w * 0.72, horizon), (w * 1.02, h)],
           "#3B4159")
    for i in range(5):
        t = i / 4
        y = horizon + (h - horizon) * (0.14 + 0.8 * t)
        c.rrect(w * (0.555 - 0.02 * t), y, 8 + 14 * t, 12 + 30 * t, 6,
                hex_rgba(CREAM, 190))
    c.poly([(0, h), (0, horizon), (w * 0.4, horizon), (w * 0.06, h)], "#27334F")
    c.poly([(w, h), (w, horizon), (w * 0.72, horizon), (w * 1.02, h)], "#27334F")


def scene_feature(w=1024, h=500):
    """Play feature graphic: title top, hero left, venue right, cow corner."""
    c = Ctx(w, h, INDIGO)
    _night_street_band(c, w, h, horizon=h * 0.66)
    garland(c, -10, 26, w + 10, 26, sag=52, n=15, r=16, seed=51)
    wordmark(c, w * 0.5, h * 0.245, size=104)
    pill(c, w * 0.5, h * 0.415, 640, 52, TEAL,
         "Dhol Dhamaka - lead the wedding party home!", 31, weight="xbold")
    venue_arch(c, w * 0.845, h * 0.5, w * 0.27, h * 0.42, "SHAADI", night=True)
    hero(c, w * 0.155, h * 0.965, s=1.06, look="classic", strike=1)
    pts = s_curve(w * 0.27, h * 0.99, w * 0.68, h * 0.8, 6, amp=34)
    conga(c, list(reversed(pts)), s=0.62, seed=52)
    cow(c, w * 0.79, h * 0.995, s=0.52, flip=-1)
    confetti(c, w * 0.3, h * 0.5, w * 0.4, h * 0.3, n=26, seed=53, size=10)
    return c.finish()


def scene_banner_wide(w=1920, h=1080):
    c = Ctx(w, h, INDIGO)
    _night_street_band(c, w, h, horizon=h * 0.62)
    garland(c, -10, 40, w + 10, 40, sag=84, n=19, r=22, seed=61)
    string_lights(c, -10, 130, w + 10, 130, sag=90, n=21, r=11, seed=62)
    wordmark(c, w * 0.42, h * 0.27, size=196, sub="DHOL DHAMAKA")
    c.text(w * 0.42, h * 0.505, "Every dancer joins your line. Dodge the cow.",
           52, SKY, "xbold")
    venue_arch(c, w * 0.865, h * 0.42, w * 0.23, h * 0.52, "SHAADI", night=True)
    hero(c, w * 0.14, h * 0.985, s=2.0, look="classic", strike=1)
    pts = s_curve(w * 0.27, h * 1.0, w * 0.7, h * 0.82, 8, amp=64)
    conga(c, list(reversed(pts)), s=1.05, seed=63)
    cow(c, w * 0.79, h * 0.995, s=0.86, flip=-1)
    confetti(c, w * 0.25, h * 0.52, w * 0.5, h * 0.34, n=60, seed=64, size=15)
    firework(c, w * 0.93, h * 0.2, 92, PINK, seed=65)
    firework(c, w * 0.06, h * 0.34, 70, MARIGOLD, seed=66)
    return c.finish()


def scene_banner_portrait(w, h, story=False):
    c = Ctx(w, h, INDIGO)
    top_h = h * (0.3 if story else 0.34)
    garland(c, -10, 34, w + 10, 34, sag=70, n=13, r=20, seed=71)
    wordmark(c, w / 2, top_h * 0.42, size=int(w * 0.145), stacked=False,
             sub="DHOL DHAMAKA")
    street(c, w, h, "golden", seed=72, top=top_h, bottom=h - h * 0.1)
    venue_arch(c, w / 2, top_h + 8, w * 0.52, h * 0.17, "SHAADI")
    hero(c, w * 0.5, h * 0.685, s=w / 640, look="classic", strike=1)
    pts = s_curve(w * 0.5, h * 0.735, w * 0.46, h * 0.9, 7, amp=w * 0.13)
    conga(c, pts, s=w / 1180, seed=73)
    cow(c, w * 0.8, h * 0.78, s=w / 1250, flip=1)
    c.rect(0, h - h * 0.1, w, h * 0.1, INDIGO)
    c.rect(0, h - h * 0.1, w, 10, MARIGOLD)
    c.text(w / 2, h - h * 0.05, "Lead the wedding party home!",
           fit_size("Lead the wedding party home!", w - 90, 58), CREAM)
    return c.finish()


# ---------------------------------------------------------------- screenshots
def _shot_base(w, h, theme, seed, caption_text):
    c = Ctx(w, h, INDIGO)
    band = int(h * 0.12)
    street(c, w, h, theme, seed=seed, top=0, bottom=h - band, clear_top=150)
    return c, band


def shot1(w=1080, h=1920):
    c, band = _shot_base(w, h, "golden", 101, "")
    venue_arch(c, w / 2, h * 0.085, w * 0.5, h * 0.155, "SHAADI")
    hero(c, w * 0.47, h * 0.42, s=w / 700, look="classic", strike=1)
    pts = s_curve(w * 0.47, h * 0.5, w * 0.44, h - band - h * 0.02, 9, amp=w * 0.15)
    conga(c, pts, s=w / 1150, seed=102)
    cow(c, w * 0.715, h * 0.585, s=w / 1180, flip=1)
    puddle(c, w * 0.3, h * 0.66, w * 0.085, 24)
    barrel(c, w * 0.24, h * 0.34, s=0.9)
    floater(c, w * 0.6, h * 0.43, "WAH!", 76, MARIGOLD)
    hud(c, w, "386", "x18", "FULL BARAAT", 0.74)
    caption(c, w, h, "Every dancer joins your line!", band)
    return c.finish()


def shot2(w=1080, h=1920):
    c, band = _shot_base(w, h, "dusk", 111, "")
    hx, hy = w * 0.5, h * 0.47
    for r, col, wd in ((w * 0.42, hex_rgba(CYAN, 150), 14),
                       (w * 0.335, hex_rgba(MARIGOLD, 220), 18),
                       (w * 0.255, hex_rgba(CREAM, 235), 12)):
        c.circle(hx, hy - h * 0.045, r, None, outline=col, width=wd)
    for a in range(0, 360, 30):                          # blast spokes
        rad = math.radians(a)
        c.line([(hx + math.cos(rad) * w * 0.2, hy - h * 0.045 + math.sin(rad) * w * 0.2),
                (hx + math.cos(rad) * w * 0.27, hy - h * 0.045 + math.sin(rad) * w * 0.27)],
               hex_rgba(GLOW, 200), 9)
    hero(c, hx, hy + h * 0.075, s=w / 620, look="classic", strike=1)
    pulled = [(w * 0.2, h * 0.34), (w * 0.82, h * 0.32), (w * 0.17, h * 0.6),
              (w * 0.84, h * 0.62), (w * 0.3, h * 0.76), (w * 0.72, h * 0.78)]
    for i, (x, y) in enumerate(pulled):
        for k in range(3):                               # motion streaks
            c.line([(x + (hx - x) * 0.16 + k * 16 - 16, y - 90 + k * 34),
                    (x + (hx - x) * 0.3 + k * 16 - 16, y - 90 + k * 34 + (hy - y) * 0.08)],
                   hex_rgba(CREAM, 190), 7)
        person(c, x, y, w / 1180, OUTFITS[i % len(OUTFITS)], SKINS[i % len(SKINS)],
               ["kid", "aunty", "turban", "vip", "kid", "uncle"][i], pose=i + 1,
               flip=1 if x < hx else -1)
    for i, (x, y) in enumerate([(0.34, 0.3), (0.66, 0.27), (0.6, 0.66), (0.38, 0.7)]):
        coin(c, w * x, h * y, 26)
    floater(c, w / 2, h * 0.225, "ON BEAT!", 104, MARIGOLD)
    pill(c, w / 2, h * 0.282, 430, 66, TEAL, "+25 COINS - FAST BLAST", 36, weight="xbold")
    hud(c, w, "411", "x14", "BARAAT", 0.62)
    caption(c, w, h, "Tap on the beat. Blast the street!", band)
    return c.finish()


def shot3(w=1080, h=1920):
    c, band = _shot_base(w, h, "day", 121, "")
    gate(c, w * 0.27, h * 0.185, w * 0.4, h * 0.21, "+5", "DANCERS", TEAL)
    gate(c, w * 0.73, h * 0.185, w * 0.4, h * 0.21, "x2", "COINS", PINK)
    for i in range(5):
        person(c, w * (0.15 + i * 0.06), h * 0.445, 0.62, OUTFITS[i],
               SKINS[i % len(SKINS)], ["kid", "aunty", "turban", "kid", "vip"][i], pose=i)
    for i in range(4):
        coin(c, w * (0.64 + i * 0.07), h * 0.425, 24)
    hero(c, w * 0.5, h * 0.62, s=w / 700, look="classic", strike=0)
    pts = s_curve(w * 0.5, h * 0.7, w * 0.47, h - band - h * 0.02, 7, amp=w * 0.13)
    conga(c, pts, s=w / 1180, seed=122)
    # steering hint arrows
    for sx, lab in ((-1, "<"), (1, ">")):
        c.circle(w / 2 + sx * w * 0.3, h * 0.565, 42, hex_rgba(INDIGO, 225))
        c.text(w / 2 + sx * w * 0.3, h * 0.565 - 3, lab, 62, MARIGOLD)
    floater(c, w / 2, h * 0.13, "CHOOSE!", 72, CREAM)
    hud(c, w, "298", "x11", "BARAAT", 0.8)
    caption(c, w, h, "Choose your gate", band)
    return c.finish()


def shot4(w=1080, h=1920):
    c, band = _shot_base(w, h, "night", 131, "")
    venue_arch(c, w / 2, h * 0.09, w * 0.62, h * 0.21, "SHAADI", night=True)
    firework(c, w * 0.18, h * 0.13, 105, PINK, seed=132)
    firework(c, w * 0.84, h * 0.11, 88, MARIGOLD, seed=133)
    firework(c, w * 0.68, h * 0.24, 64, CYAN, seed=134)
    hero(c, w * 0.5, h * 0.585, s=w / 700, look="groom", strike=1)
    pts = s_curve(w * 0.5, h * 0.665, w * 0.46, h - band - h * 0.015, 9, amp=w * 0.15)
    conga(c, pts, s=w / 1180, seed=135)
    confetti(c, w * 0.14, h * 0.28, w * 0.72, h * 0.5, n=110, seed=136, size=15)
    floater(c, w / 2, h * 0.34, "BANKED!", 92, MARIGOLD)
    pill(c, w / 2, h * 0.395, 520, 78, CHILLI)
    coin(c, w / 2 - 205, h * 0.395, 27)
    c.text(w / 2 + 28, h * 0.395 + 2, "+1,240", 56, CREAM)
    hud(c, w, "1,626", "x24", "DHAMAKA", 1.0)
    caption(c, w, h, "Deliver the party. Bank big!", band)
    return c.finish()


def _screen_bg(c, w, h, band, title, seed=141):
    c.rect(0, 0, w, h - band, INDIGO)
    string_lights(c, -10, 26, w + 10, 26, sag=60, n=13, r=9, seed=seed)
    c.shadow_text(w / 2, h * 0.075, title, fit_size(title, w - 120, 92),
                  CREAM, CHILLI, dy=6)
    garland(c, w * 0.12, h * 0.115, w * 0.88, h * 0.115, sag=46, n=11, r=16, seed=seed + 1)


def shot5(w=1080, h=1920):
    c = Ctx(w, h, INDIGO); band = int(h * 0.12)
    _screen_bg(c, w, h, band, "DAILY STREET")
    pill(c, w / 2, h * 0.155, 560, 66, TEAL, "TODAY - MUMBAI", 40, weight="xbold")
    # streak card
    c.rrect(w * 0.08, h * 0.195, w * 0.84, h * 0.235, 36, CREAM2)
    flame(c, w * 0.24, h * 0.29, s=1.25)
    c.text(w * 0.6, h * 0.262, "7 DAY", 96, CHILLI)
    c.text(w * 0.6, h * 0.318, "STREAK", 64, INDIGO)
    days = "MTWTFSS"
    for i, dch in enumerate(days):
        cx = w * 0.17 + i * w * 0.11
        done = i < 6
        c.circle(cx, h * 0.392, 40, TEAL if done else "#D8CFB8")
        if done:
            c.line([(cx - 16, h * 0.392), (cx - 4, h * 0.392 + 13),
                    (cx + 18, h * 0.392 - 15)], CREAM, 9)
        else:
            c.text(cx, h * 0.392 + 2, dch, 40, INDIGO)
        c.text(cx, h * 0.392 + 66, dch, 30, INDIGO, "xbold")
    # mission card
    c.rrect(w * 0.08, h * 0.465, w * 0.84, h * 0.165, 36, "#24365E")
    c.text(w / 2, h * 0.5, "TODAY'S MISSION", 42, MARIGOLD, "xbold")
    c.text(w / 2, h * 0.545, "Bank 25 dancers", 62, CREAM)
    c.rrect(w * 0.16, h * 0.58, w * 0.68, 34, 17, "#16294A")
    c.rrect(w * 0.16, h * 0.58, w * 0.68 * 0.72, 34, 17, MARIGOLD)
    c.text(w / 2, h * 0.58 + 18, "18 / 25", 30, INDIGO, "xbold")
    pill(c, w / 2, h * 0.655, 460, 62, PINK)
    coin(c, w / 2 - 170, h * 0.655, 22)
    c.text(w / 2 + 24, h * 0.655 + 2, "+100 REWARD", 38, CREAM, "xbold")
    # mini street preview
    street(c, w, h, "golden", seed=142, top=int(h * 0.695), bottom=h - band - int(h * 0.085),
           garlands=False, signs_on=False)
    hero(c, w * 0.42, h * 0.795, s=0.82, look="classic", strike=1)
    conga(c, s_curve(w * 0.42, h * 0.83, w * 0.5, h - band - h * 0.1, 4, amp=70),
          s=0.62, seed=143)
    cow(c, w * 0.74, h * 0.79, s=0.55, flip=1)
    pill(c, w / 2, h - band - h * 0.042, w * 0.72, 92, CHILLI,
         "RUN TODAY'S STREET", 48)
    caption(c, w, h, "A new street every day", band)
    return c.finish()


def _shop_card(c, x, y, w, h, name, price, draw, state):
    c.rrect(x, y, w, h, 30, CREAM2)
    c.rrect(x + 16, y + 16, w - 32, h * 0.56, 22, "#FFE9A8")
    draw(x + w / 2, y + 16 + h * 0.56)
    c.text(x + w / 2, y + h * 0.665, name, fit_size(name, w - 40, 46), INDIGO)
    pill(c, x + w / 2, y + h * 0.775, w * 0.62, 58, INDIGO)
    coin(c, x + w / 2 - 78, y + h * 0.775, 21)
    c.text(x + w / 2 + 26, y + h * 0.775 + 2, price, 42, MARIGOLD)
    col = TEAL if state == "EQUIPPED" else (PINK if state == "BUY" else "#8A93A8")
    pill(c, x + w / 2, y + h * 0.915, w * 0.72, 62, col, state, 38, weight="xbold")


def shot6(w=1080, h=1920):
    c = Ctx(w, h, INDIGO); band = int(h * 0.12)
    _screen_bg(c, w, h, band, "BARAAT BAZAAR", seed=151)
    pill(c, w / 2, h * 0.152, 440, 72, "#24365E")
    coin(c, w / 2 - 150, h * 0.152, 27)
    c.text(w / 2 + 34, h * 0.152 + 2, "2,450", 52, MARIGOLD)
    tabs = ["PEOPLE", "DHOLS", "OUTFITS", "STREETS"]
    for i, tab in enumerate(tabs):
        pill(c, w * (0.155 + i * 0.23), h * 0.205, w * 0.21, 62,
             CHILLI if i == 0 else "#24365E", tab, 34, weight="xbold")
    cards = [
        ("DJ Bhai", "350", lambda x, y: hero(c, x, y, 0.84, "dj"), "EQUIPPED"),
        ("The Groom", "750", lambda x, y: hero(c, x, y, 0.84, "groom"), "BUY"),
        ("Dhol Queen", "1,250", lambda x, y: hero(c, x, y, 0.84, "queen"), "BUY"),
        ("Bhangra Star", "2,000", lambda x, y: hero(c, x, y, 0.84, "bhangra"), "BUY"),
        ("Marigold Dhol", "400", lambda x, y: dhol(c, x, y - 88, 262, "marigold"), "BUY"),
        ("Neon Dhol", "900", lambda x, y: dhol(c, x, y - 88, 262, "neon"), "BUY"),
    ]
    cw, ch = w * 0.415, h * 0.195
    for i, (name, price, draw, state) in enumerate(cards):
        x = w * 0.055 + (i % 2) * (cw + w * 0.035)
        y = h * 0.24 + (i // 2) * (ch + h * 0.014)
        _shop_card(c, x, y, cw, ch, name, price, draw, state)
    c.text(w / 2, h - band - 30, "Coins only - no real money, ever",
           38, SKY, "xbold")
    caption(c, w, h, "Buy characters with coins you earn", band)
    return c.finish()


def shot7(w=1080, h=1920):
    c, band = _shot_base(w, h, "night", 161,
                         "")
    # DJ bass zone
    c.circle(w * 0.5, h * 0.52, w * 0.34, hex_rgba(PURPLE, 110))
    c.circle(w * 0.5, h * 0.52, w * 0.34, None, outline=hex_rgba(CYAN, 220), width=10)
    c.circle(w * 0.5, h * 0.52, w * 0.26, None, outline=hex_rgba(PINK, 200), width=7)
    for i, (x, y) in enumerate([(0.3, 0.4), (0.7, 0.38), (0.26, 0.62), (0.74, 0.64)]):
        c.text(w * x, h * y, "DJ", 44, CYAN) if i == 0 else None
        flower(c, w * x, h * y, 17, MARIGOLD, PINK)
    hero(c, w * 0.5, h * 0.58, s=w / 660, look="dj", strike=1)
    pts = s_curve(w * 0.5, h * 0.66, w * 0.46, h - band - h * 0.02, 8, amp=w * 0.14)
    conga(c, pts, s=w / 1180, seed=162)
    scooter(c, w * 0.3, h * 0.345, s=1.05, col=PINK)
    barrel(c, w * 0.78, h * 0.36, s=1.0)
    barricade(c, w * 0.7, h * 0.72, s=0.85)
    puddle(c, w * 0.28, h * 0.78, w * 0.08, 23)
    for i in range(6):                                   # diyas on pavements
        for sx in (0.07, 0.93):
            dx, dy = w * sx, h * (0.24 + i * 0.11)
            c.ellipse(dx, dy, 24, 11, "#B96A1B")
            flame(c, dx, dy - 16, s=0.34)
    floater(c, w / 2, h * 0.2, "DHAMAKA!", 104, MARIGOLD)
    pill(c, w / 2, h * 0.258, 620, 64, PURPLE,
         "MUMBAI - DELHI - JAIPUR - KOLKATA", 34, weight="xbold")
    hud(c, w, "512", "x21", "DHAMAKA", 0.9)
    caption(c, w, h, "5 cities. Festival nights.", band)
    return c.finish()


def shot8(w=1080, h=1920):
    c = Ctx(w, h, INDIGO); band = int(h * 0.12)
    confetti(c, 30, 40, w - 60, h - band - 80, n=80, seed=171, size=13)
    _screen_bg(c, w, h, band, "RESULTS", seed=172)
    # share card
    cx0, cy0, cw, ch = w * 0.1, h * 0.145, w * 0.8, h * 0.56
    c.rrect(cx0 + 12, cy0 + 16, cw, ch, 40, hex_rgba(INK, 120))
    c.rrect(cx0, cy0, cw, ch, 40, CREAM2)
    c.rrect(cx0, cy0, cw, ch * 0.16, 40, CHILLI)
    c.rect(cx0, cy0 + ch * 0.1, cw, ch * 0.06, CHILLI)
    c.text(w / 2, cy0 + ch * 0.082, "BARAAT RUN", 64, CREAM)
    garland(c, cx0 + 50, cy0 + ch * 0.185, cx0 + cw - 50, cy0 + ch * 0.185,
            sag=38, n=9, r=14, seed=173)
    hero(c, w * 0.36, cy0 + ch * 0.52, s=1.12, look="classic", strike=1)
    conga(c, [(w * 0.58, cy0 + ch * 0.5), (w * 0.7, cy0 + ch * 0.53),
              (w * 0.8, cy0 + ch * 0.5)], s=0.72, seed=174)
    cow(c, w * 0.72, cy0 + ch * 0.42, s=0.42, flip=1)
    stats = [("BANKED", "42"), ("DISTANCE", "1,840 m"),
             ("BEST LINE", "24"), ("COINS", "+386")]
    for i, (lab, val) in enumerate(stats):
        x = cx0 + cw * (0.27 + (i % 2) * 0.46)
        y = cy0 + ch * (0.65 + (i // 2) * 0.15)
        c.text(x, y, lab, 34, "#8A5A3B", "xbold")
        c.text(x, y + 52, val, 64, INDIGO)
    pill(c, w * 0.32, cy0 + ch * 0.945, cw * 0.4, 58, PURPLE, "DHAMAKA", 36,
         weight="xbold")
    pill(c, w * 0.68, cy0 + ch * 0.945, cw * 0.4, 58, TEAL, "DAILY - MUMBAI", 32,
         weight="xbold")
    pill(c, w / 2, h * 0.765, w * 0.66, 104, CHILLI, "SHARE MY BARAAT", 52)
    pill(c, w / 2, h * 0.845, w * 0.52, 88, TEAL, "RUN AGAIN", 46)
    caption(c, w, h, "Can you beat my baraat?", band)
    return c.finish()


# ---------------------------------------------------------------- main
def build_all():
    jobs = [
        (ASSETS / "logo/logo.png", (1024, 1024), lambda: scene_logo()),
        (ASSETS / "logo/icon-512.png", (512, 512), lambda: scene_icon(512)),
        (ASSETS / "logo/icon-192.png", (192, 192), lambda: scene_icon(192)),
        (ASSETS / "logo/favicon-64.png", (64, 64), lambda: scene_favicon(64)),
        (ASSETS / "banner/feature-graphic.png", (1024, 500), lambda: scene_feature()),
        (ASSETS / "banner/banner-wide.png", (1920, 1080), lambda: scene_banner_wide()),
        (ASSETS / "banner/banner-social.png", (1080, 1350),
         lambda: scene_banner_portrait(1080, 1350)),
        (ASSETS / "banner/banner-story.png", (1080, 1920),
         lambda: scene_banner_portrait(1080, 1920, story=True)),
        (PLAY / "icon-512.png", (512, 512), lambda: scene_icon(512)),
        (PLAY / "feature-graphic.png", (1024, 500), lambda: scene_feature()),
    ]
    shots = [
        ("01-conga-cow.png", shot1), ("02-dhol-blast.png", shot2),
        ("03-choice-gates.png", shot3), ("04-venue-bank.png", shot4),
        ("05-daily-street.png", shot5), ("06-shop-characters.png", shot6),
        ("07-city-festival-night.png", shot7), ("08-share-results.png", shot8),
    ]
    for name, fn in shots:
        jobs.append((PLAY / "screenshots" / name, (1080, 1920),
                     (lambda f: lambda: f(1080, 1920))(fn)))
    # tablet: same scenes, wider canvas (trivial reuse of parameterised shots)
    jobs.append((PLAY / "tablet/01-conga-cow.png", (1600, 2560),
                 lambda: shot1(1600, 2560)))
    jobs.append((PLAY / "tablet/02-night-festival.png", (1600, 2560),
                 lambda: shot7(1600, 2560)))

    rows = []
    for path, (w, h), make in jobs:
        path.parent.mkdir(parents=True, exist_ok=True)
        img = make()
        assert img.size == (w, h), f"{path}: got {img.size}, want {(w, h)}"
        assert img.mode == "RGB", f"{path}: mode {img.mode} (transparency not allowed)"
        img.save(path, "PNG", optimize=True)
        with Image.open(path) as check:                  # re-verify from disk
            assert check.size == (w, h), f"{path}: on-disk {check.size}"
        rows.append((str(path.relative_to(ROOT)), w, h, path.stat().st_size / 1024))
    return rows


if __name__ == "__main__":
    inventory = build_all()
    print(f"{'file':52} {'size':>11} {'KB':>8}")
    print("-" * 74)
    for name, w, h, kb in inventory:
        print(f"{name:52} {w:>5}x{h:<5} {kb:>8.1f}")
    print("-" * 74)
    print(f"{len(inventory)} PNGs, {sum(r[3] for r in inventory):.1f} KB total. "
          "All dimensions asserted OK.")
