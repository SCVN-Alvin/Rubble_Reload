#!/usr/bin/env python3
# look.py — the measured look check (S8 gap 1–2, D-122): a reference frame (a still from the reference study, e.g.
# references/study/bm001/stills/01m11s-first-frame.webp) against the build's frame at the same moment (the Studio's
# first-portrait.png), so "darker, flatter, another palette" is a number on the review card and not only an eye's
# impression (Lessons 20–23: lighting, tone and the map's look were the gaps nobody measured).
#   brightness  mean luminance            contrast   its spread (standard deviation)
#   saturation  mean HSV saturation       warmth     mean red minus mean blue
#   palette     how far apart the two 4×4×4 colour histograms are (0 the same, 1 nothing in common)
#   difference  mean of the blurred luminance difference, after both are fitted to the same frame (the reference
#               cropped to the build's aspect); a guide only: objects in other places differ whatever the look
# Each is reported for both frames and as a change; large changes become flags in plain words. The sheet is
# reference | build | where they differ (brighter red: more different). Needs Pillow only.
# usage: python3 look.py <reference> <build> <sheet.png> [--json]
import json, sys
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageStat

a = sys.argv[1:]
if len(a) < 3: sys.exit("usage: look.py <reference> <build> <sheet.png> [--json]")
ref_path, build_path, sheet_path = a[:3]
def load(p):
    try: return Image.open(p).convert("RGB")
    except Exception as e: sys.exit(f"look: cannot read {p}: {e}")
ref, build = load(ref_path), load(build_path)

# the same frame: the reference cropped to the build's aspect around its centre, both at 360 px wide
W = 360
bw, bh = build.size; H = max(1, round(W * bh / bw))
rw, rh = ref.size; target = bw / bh
if rw / rh > target: nw = round(rh * target); ref = ref.crop(((rw - nw) // 2, 0, (rw - nw) // 2 + nw, rh))
else: nh = round(rw / target); ref = ref.crop((0, (rh - nh) // 2, rw, (rh - nh) // 2 + nh))
ref, build = ref.resize((W, H), Image.LANCZOS), build.resize((W, H), Image.LANCZOS)

def stats(im):
    L = im.convert("L"); s = ImageStat.Stat(L); rgb = ImageStat.Stat(im); hsv = ImageStat.Stat(im.convert("HSV"))
    return { "brightness": s.mean[0] / 255, "contrast": s.stddev[0] / 255, "saturation": hsv.mean[1] / 255, "warmth": (rgb.mean[0] - rgb.mean[2]) / 255 }
def hist(im):
    q = im.point(lambda v: v // 64)  # 4 levels a channel
    h = [0] * 64; px = q.getdata()
    for r, g, b in px: h[r * 16 + g * 4 + b] += 1
    n = float(len(px)); return [v / n for v in h]
sr, sb = stats(ref), stats(build)
hr, hb = hist(ref), hist(build)
palette = 1 - sum(min(x, y) for x, y in zip(hr, hb))
dl = ImageChops.difference(ref.convert("L").filter(ImageFilter.GaussianBlur(3)), build.convert("L").filter(ImageFilter.GaussianBlur(3)))
diff_mean = ImageStat.Stat(dl).mean[0] / 255

def change(k):
    r, b = sr[k], sb[k]
    return { "reference": round(r, 3), "build": round(b, 3), "change": round((b - r) / max(r, 1e-3), 3) }
out = { "reference": ref_path, "build": build_path, "sheet": sheet_path, "size": [W, H],
        "brightness": change("brightness"), "contrast": change("contrast"), "saturation": change("saturation"),
        "warmth": { "reference": round(sr["warmth"], 3), "build": round(sb["warmth"], 3), "change": round(sb["warmth"] - sr["warmth"], 3) },
        "palette": { "distance": round(palette, 3) }, "difference": { "mean": round(diff_mean, 3) } }
flags = []
pct = lambda v: f"{abs(v) * 100:.0f} %"
if out["brightness"]["change"] < -0.15: flags.append(f"darker than the reference by {pct(out['brightness']['change'])}")
if out["brightness"]["change"] > 0.15: flags.append(f"brighter than the reference by {pct(out['brightness']['change'])}")
if out["contrast"]["change"] < -0.25: flags.append(f"flatter (less contrast) by {pct(out['contrast']['change'])}")
if out["contrast"]["change"] > 0.25: flags.append(f"more contrast by {pct(out['contrast']['change'])}")
if out["saturation"]["change"] < -0.25: flags.append(f"less colourful by {pct(out['saturation']['change'])}")
if out["saturation"]["change"] > 0.25: flags.append(f"more colourful by {pct(out['saturation']['change'])}")
if out["warmth"]["change"] < -0.06: flags.append("cooler (bluer) than the reference")
if out["warmth"]["change"] > 0.06: flags.append("warmer (redder) than the reference")
if palette > 0.35: flags.append(f"a different palette ({palette:.2f} apart, 0 the same, 1 nothing in common)")
out["flags"] = flags

# the sheet: reference | build | where they differ
heat = dl.point(lambda v: min(255, v * 4))
red = Image.merge("RGB", (heat, heat.point(lambda v: v // 4), heat.point(lambda v: v // 4)))
sheet = Image.new("RGB", (W * 3 + 20, H + 24), (16, 20, 24))
for i, (im, label) in enumerate([(ref, "reference"), (build, "build"), (red, "where they differ")]):
    sheet.paste(im, (i * (W + 10), 24)); ImageDraw.Draw(sheet).text((i * (W + 10) + 6, 6), label, fill=(230, 230, 230))
sheet.save(sheet_path)

if "--json" in a: print(json.dumps(out))
else:
    print(f"brightness {out['brightness']['change']:+.0%}  contrast {out['contrast']['change']:+.0%}  saturation {out['saturation']['change']:+.0%}  warmth {out['warmth']['change']:+.3f}  palette {palette:.2f}  difference {diff_mean:.3f}")
    for f in flags: print(f"  flag: {f}")
