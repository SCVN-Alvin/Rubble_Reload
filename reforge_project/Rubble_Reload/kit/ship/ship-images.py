#!/usr/bin/env python3
"""ship-images.py — D-028 shipping quality for a project's images under ./assets/, in place (lifted from v2's tools/ship-images.py).

Colour textures (assets/textures/*.webp) and the UI sprites (assets/ui/*.png → *.webp) are re-encoded as lossy WebP
at the smallest of q80/90/95 whose alpha-weighted RGB PSNR against the current file is ≥ 32 dB, alpha exact, cwebp
with -sharp_yuv (D-028, the same encode as v1's packer); otherwise they stay as they are (UI PNGs: lossless WebP).
Normal maps and data maps are left to --near-lossless. A file is only replaced when the result is smaller. The UI PNGs
are removed after conversion (tools/textures.py writes them again from the source). Needs cwebp (libwebp) on PATH.
Run each mode once on fresh exports: re-running re-encodes an already encoded file.

usage: python3 ship-images.py [--min-psnr 32] [--dry]
       python3 ship-images.py --near-lossless [60] [--dry]
--near-lossless (D-039): the normal and data maps (NEAR) as WebP near-lossless (cwebp -lossless -near_lossless 60): full
RGB resolution, no chroma subsampling, ≤ 1.9° normal error on these maps (plain lossy WebP: ~4° mean, up to 50°).
"""
import io, math, os, subprocess, sys, tempfile
from PIL import Image

ROOT = os.getcwd()  # the project
MIN_PSNR = float(sys.argv[sys.argv.index("--min-psnr") + 1]) if "--min-psnr" in sys.argv else 32.0
DRY = "--dry" in sys.argv
# per project: assets/ship-images.json {"lossless": [...], "near": [...]} names the textures (without .webp) that keep a
# lossless or q90 export (normal maps, data masks, palettes sampled at their edge) and those that go near-lossless (D-039)
import json
_lists = json.load(open(os.path.join(ROOT, "assets/ship-images.json"))) if os.path.exists(os.path.join(ROOT, "assets/ship-images.json")) else {}
LOSSLESS = set(_lists.get("lossless", []))
NEAR = list(_lists.get("near", []))

if "--near-lossless" in sys.argv:
    i = sys.argv.index("--near-lossless")
    level = int(sys.argv[i + 1]) if len(sys.argv) > i + 1 and sys.argv[i + 1].isdigit() else 60
    before = after = 0
    for name in NEAR:
        p = os.path.join(ROOT, "assets/textures", name + ".webp")
        size = os.path.getsize(p)
        with tempfile.TemporaryDirectory() as tmp:
            src = Image.open(p)
            if src.mode == "RGBA" and src.getextrema()[3][0] == 255: src = src.convert("RGB")  # an opaque alpha channel only costs bytes
            src.save(os.path.join(tmp, "in.png"), "PNG")
            subprocess.run(["cwebp", "-quiet", "-lossless", "-near_lossless", str(level), "-m", "6", "-z", "9",
                            os.path.join(tmp, "in.png"), "-o", os.path.join(tmp, "out.webp")], check=True)
            data = open(os.path.join(tmp, "out.webp"), "rb").read()
        keep = len(data) >= size
        print(f"textures/{name + '.webp':40s} {size // 1024:4d} KB -> {'kept' if keep else f'near_lossless {level} {len(data) // 1024} KB'}")
        if not keep and not DRY: open(p, "wb").write(data)
        before += size; after += min(size, len(data))
    print(f"near-lossless {before / 1e6:.3f} MB -> {after / 1e6:.3f} MB{' (dry run)' if DRY else ''}")
    sys.exit(0)


def rgba(im):
    return im.convert("RGBA")


def psnr(ref, test):
    """Alpha-weighted RGB PSNR (transparent texels do not count) and the largest alpha difference."""
    a, b = ref.tobytes(), test.tobytes()
    se = w = 0.0
    da = 0
    for i in range(0, len(a), 4):
        al = a[i + 3] / 255.0
        da = max(da, abs(a[i + 3] - b[i + 3]))
        if al == 0:
            continue
        se += al * ((a[i] - b[i]) ** 2 + (a[i + 1] - b[i + 1]) ** 2 + (a[i + 2] - b[i + 2]) ** 2) / 3
        w += al
    if w == 0 or se == 0:
        return 99.0, da
    return 10 * math.log10(255 ** 2 / (se / w)), da


QUALITIES = (80, 90, 95)  # D-028


def encode(im, q):
    with tempfile.TemporaryDirectory() as tmp:
        src, out = os.path.join(tmp, "in.png"), os.path.join(tmp, "out.webp")
        im.save(src, "PNG")
        subprocess.run(["cwebp", "-quiet", "-q", str(q), "-m", "6", "-sharp_yuv", "-alpha_q", "100", "-exact", src, "-o", out], check=True)
        return open(out, "rb").read()


def ship(path):
    src = Image.open(path)
    has_alpha = src.mode in ("RGBA", "LA") or "transparency" in src.info
    ref = rgba(src)
    im = ref if has_alpha else src.convert("RGB")
    for q in QUALITIES:
        data = encode(im, q)
        db, da = psnr(ref, rgba(Image.open(io.BytesIO(data))))
        if db >= MIN_PSNR and da == 0:
            return q, db, data
    return None


before = after = 0
for sub, ext in (("textures", ".webp"), ("ui", ".png")):
    d = os.path.join(ROOT, "assets", sub)
    for f in sorted(os.listdir(d)):
        name, e = os.path.splitext(f)
        if e != ext or name in LOSSLESS:
            continue
        p = os.path.join(d, f)
        size = os.path.getsize(p)
        best = ship(p)
        out = os.path.join(d, name + ".webp")
        if best and len(best[2]) < size:
            q, db, data = best
            print(f"{sub}/{f:44s} {size // 1024:4d} KB -> q{q:<2d} {db:5.1f} dB {len(data) // 1024:4d} KB")
            if not DRY:
                open(out, "wb").write(data)
                if p != out:
                    os.remove(p)
            before += size; after += len(data)
        else:
            print(f"{sub}/{f:44s} {size // 1024:4d} KB kept")
            if ext == ".png" and not DRY:  # keep the format uniform: lossless WebP
                Image.open(p).save(out, "WEBP", lossless=True, exact=True)
                os.remove(p)
print(f"re-encoded {before / 1e6:.3f} MB -> {after / 1e6:.3f} MB (≥ {MIN_PSNR} dB, alpha exact){' (dry run)' if DRY else ''}")
