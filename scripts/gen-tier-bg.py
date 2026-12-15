#!/usr/bin/env python3
"""ULT-35: pozadia automatu podľa tieru Zostavy z artu zamknutej Nočnej smeny (public/nocna/backgrounds).
Výstup: public/tier-bg/tier-<n>-<orient>.webp (n = 1..9). Zdrojové súbory Nočnej smeny sa nemenia.
Tiers 7–9 sú odvodené varianty scén (zrkadlenie, posun odtieňa, tónovanie farbou tieru), aby mal každý tier vlastné pozadie.
Spustenie: python3 scripts/gen-tier-bg.py
"""
from pathlib import Path
from PIL import Image, ImageOps, ImageEnhance
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "nocna" / "backgrounds"
OUT = ROOT / "public" / "tier-bg"
OUT.mkdir(exist_ok=True)

SCENES = {1: "bg-1-parkovisko", 2: "bg-2-podzemna-garaz", 3: "bg-3-odtahovy-dvor",
          4: "bg-4-mestsky-urad", 5: "bg-5-kabinet-prednostu", 6: "bg-6-ranna-spicka"}
# tier index+1 -> (scene, mirror, hue shift deg, tint rgb, tint strength)
MAP = {
    1: (1, False, 0, None, 0),
    2: (2, False, 0, None, 0),
    3: (4, False, 0, None, 0),
    4: (3, False, 0, None, 0),
    5: (5, False, 0, None, 0),
    6: (6, False, 0, None, 0),
    7: (3, True, -55, (200, 107, 255), 0.22),   # 5G NA DOMA: odťahový dvor zrkadlovo, fialovo
    8: (1, True, 150, (255, 59, 78), 0.20),     # NEKONEČNO: parkovisko zrkadlovo, karmínovo
    9: (5, True, 28, (255, 159, 28), 0.26),     # 4-FTTB: kabinet zrkadlovo, jantárovo-zlatо
}
ORIENTS = {"land": (1280, 720), "port": (720, 1280), "fold-land": (1088, 906), "fold-port": (906, 1088)}


def hue_shift(im: Image.Image, deg: float) -> Image.Image:
    if not deg:
        return im
    hsv = np.asarray(im.convert("HSV"), dtype=np.int16)
    hsv[..., 0] = (hsv[..., 0] + int(round(deg / 360 * 255))) % 256
    return Image.fromarray(hsv.astype(np.uint8), "HSV").convert("RGB")


def tint(im: Image.Image, rgb, k: float) -> Image.Image:
    if not rgb or k <= 0:
        return im
    a = np.asarray(im, dtype=np.float32) / 255
    t = np.array(rgb, dtype=np.float32) / 255
    lum = a.mean(axis=2, keepdims=True)
    # multiply-ish tint that keeps shadows dark
    out = a * (1 - k) + (lum * t * 1.35) * k
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), "RGB")


for tier, (scene, mirror, hue, rgb, k) in MAP.items():
    for orient, size in ORIENTS.items():
        im = Image.open(SRC / f"{SCENES[scene]}-{orient}.webp").convert("RGB")
        if mirror:
            im = ImageOps.mirror(im)
        im = hue_shift(im, hue)
        im = tint(im, rgb, k)
        im = im.resize(size, Image.LANCZOS)
        im.save(OUT / f"tier-{tier}-{orient}.webp", "WEBP", quality=72, method=6)
for f in sorted(OUT.glob("*.webp")):
    print(f.name, f.stat().st_size)
