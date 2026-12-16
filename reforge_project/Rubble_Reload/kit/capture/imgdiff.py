#!/usr/bin/env python3
# imgdiff.py — two captures of the same state compared pixel by pixel (capture/freeze.mjs). Prints the share of pixels
# that changed by more than --threshold (0–255 on any channel's luminance); with --noise, a second capture of the
# *before* state marks what moves by itself (CSS animations, particles) and is left out (dilated 4 px). With --signed,
# pixels the second image makes darker (red) or lighter (blue) by more than --threshold × 3 on the RGB sum, as 009's
# planar-shadow check used (overlays and lost shadows). --sheet writes before | after | highlight side by side.
# Lifted from 009 M7a (the size pass: 0 px outside the noise) and Q-003-21 (the overlay check).
# usage: python3 imgdiff.py before.png after.png [--noise before2.png] [--threshold 8] [--signed] [--sheet out.png]
import sys
from PIL import Image, ImageChops, ImageFilter

a = sys.argv[1:]
if len(a) < 2: sys.exit("usage: imgdiff.py before.png after.png [--noise before2.png] [--threshold 8] [--signed] [--sheet out.png]")
def opt(k, d=None):
    return a[a.index(k) + 1] if k in a else d
before, after = Image.open(a[0]).convert("RGB"), Image.open(a[1]).convert("RGB")
if before.size != after.size: sys.exit(f"sizes differ: {before.size} vs {after.size}")
th = int(opt("--threshold", 8)); w, h = before.size
hl = after.copy(); px = hl.load()
if "--signed" in a:
    pb, pa = before.load(), after.load(); dark = light = 0
    for y in range(h):
        for x in range(w):
            d = sum(pa[x, y]) - sum(pb[x, y])
            if d < -3 * th: px[x, y] = (255, 0, 0); dark += 1
            elif d > 3 * th: px[x, y] = (0, 90, 255); light += 1
    print(f"darker {100 * dark / (w * h):.2f}%  lighter {100 * light / (w * h):.2f}%")
else:
    d = ImageChops.difference(before, after).convert("L").point(lambda p: 255 if p > th else 0)
    if opt("--noise"):
        noise = ImageChops.difference(before, Image.open(opt("--noise")).convert("RGB")).convert("L").point(lambda p: 255 if p > th else 0).filter(ImageFilter.MaxFilter(9))
        d = ImageChops.subtract(d, noise)
    n = sum(1 for p in d.getdata() if p)
    print(f"changed {n} px ({100 * n / (w * h):.4f}%){' outside the noise' if opt('--noise') else ''}, bbox {d.getbbox()}")
    hl.paste(Image.new("RGB", hl.size, (255, 0, 0)), (0, 0), d.filter(ImageFilter.MaxFilter(5)))
if opt("--sheet"):
    s = Image.new("RGB", (w * 3 + 20, h), (255, 255, 255))
    for i, im in enumerate([before, after, hl]): s.paste(im, (i * (w + 10), 0))
    s.save(opt("--sheet")); print("sheet", opt("--sheet"))
