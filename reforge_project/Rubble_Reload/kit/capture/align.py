#!/usr/bin/env python3
# align.py — a build's clip against the reference's, moment by moment (S9 part 4, D-124): both measured as clip-events.py
# does, the time offset found by matching their sound starts and motion over time (cross-correlation at 20 Hz), then each
# reference beat (a cut, a sound start, a motion peak) matched to the build's nearest of the same kind within 0.3 s of
# where it should be: its time in both, the difference, or "missing in the build". A beat early or late beyond the
# offset is a timing difference to look at (a reward that lands later, a hit that comes sooner).
# Written to <out>/: align.json, align.md (the table) and side-by-side.png (both clips' frames at the matched moments).
# usage: python3 align.py <reference.mp4> <build.mp4> <out-dir>        (node kit/ship/py.mjs align.py …)
import importlib.util, json, os, sys
import numpy as np
from PIL import Image, ImageDraw

_spec = importlib.util.spec_from_file_location("clip_events", os.path.join(os.path.dirname(os.path.abspath(__file__)), "clip-events.py"))
ce = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(ce)
HZ = 20

def features(ev):
    """sound starts and motion, both at 20 Hz, each scaled to unit spread"""
    n = int(ev["duration"] * HZ) + 1
    on = np.zeros(n)
    for t in ev["onsets"]: on[min(n - 1, int(round(t * HZ)))] = 1.0
    m = np.array(ev["curves"]["motion"]); fps = ev["fps"] or 30
    mo = np.interp(np.arange(n) / HZ, np.arange(len(m)) / fps, m) if len(m) else np.zeros(n)
    z = lambda x: (x - x.mean()) / (x.std() or 1)
    return z(np.convolve(on, np.ones(3), "same")), z(mo)

def offset_of(a, b, max_s=6.0):
    """the build's lag behind the reference that best lines up both features (seconds)"""
    fa, fb = features(a), features(b); best, lag = -1e9, 0
    for L in range(-int(max_s * HZ), int(max_s * HZ) + 1):
        sc = 0.0
        for x, y in zip(fa, fb):
            if L >= 0: xs, ys = x[: max(0, len(y) - L)], y[L:]
            else: xs, ys = x[-L:], y[: max(0, len(x) + L)]
            k = min(len(xs), len(ys))
            if k > HZ: sc += float(np.dot(xs[:k], ys[:k]) / k)
        if sc > best: best, lag = sc, L
    return lag / HZ

def beats(ev):
    return sorted([(t, "cut") for t in ev["cuts"]] + [(t, "sound") for t in ev["onsets"]] + [(t, "motion peak") for t in ev["motionPeaks"]])

def main(a):
    if len(a) < 3: sys.exit("usage: align.py <reference.mp4> <build.mp4> <out-dir>")
    ref, build, out = a
    for p in (ref, build):
        if not os.path.exists(p): sys.exit(f"align: no clip at {p}")
    os.makedirs(out, exist_ok=True)
    A, B = ce.measure(ref), ce.measure(build)
    off = round(offset_of(A, B), 2)
    bb = beats(B); rows = []
    for t, k in beats(A):
        cands = [u for u, kk in bb if kk == k and abs(u - (t + off)) <= 0.3]
        u = min(cands, key=lambda x: abs(x - (t + off))) if cands else None
        rows.append({"kind": k, "reference": round(t, 3), "build": None if u is None else round(u, 3), "difference": None if u is None else round(u - t - off, 3)})
    res = {"reference": ref, "build": build, "offset": off, "beats": rows}
    with open(os.path.join(out, "align.json"), "w") as f: json.dump(res, f, indent=1)
    when = "at the same time as" if abs(off) < 0.05 else (f"later by {off:.1f} s than" if off > 0 else f"earlier by {-off:.1f} s than")
    md = [f"# {os.path.basename(build)} against {os.path.basename(ref)}", "", f"The build runs {when} the reference (the reference's 00:00 is the build's {ce.clock(max(0, off))}).", "", "| Beat | Reference | Build | Beyond the offset |", "|---|---|---|---|"]
    for r in rows:
        seen = "missing in the build" if r["build"] is None else ce.clock(r["build"])
        beyond = "" if r["difference"] is None else "%+.0f ms" % (r["difference"] * 1000)
        md.append("| %s | %s | %s | %s |" % (r["kind"], ce.clock(r["reference"]), seen, beyond))
    with open(os.path.join(out, "align.md"), "w") as f: f.write("\n".join(md) + "\n")
    # both clips' frames at the matched moments, side by side
    pick = [r for r in rows if r["build"] is not None][:8] or [{"reference": 0.0, "build": off, "kind": "start"}]
    W = 200; pairs = [(ce.frame_at(ref, r["reference"], W), ce.frame_at(build, r["build"], W), r) for r in pick]
    h = max(max(p[0].height, p[1].height) for p in pairs)
    im = Image.new("RGB", (2 * W + 24, len(pairs) * (h + 22) + 24), (16, 20, 24)); d = ImageDraw.Draw(im)
    d.text((8, 4), "reference", fill=(220, 220, 220)); d.text((W + 16, 4), "build", fill=(220, 220, 220))
    for i, (x, y, r) in enumerate(pairs):
        top = 20 + i * (h + 22); d.text((8, top), f"{ce.clock(r['reference'])} {r['kind']}", fill=(200, 200, 200)); d.text((W + 16, top), ce.clock(r["build"]), fill=(200, 200, 200))
        im.paste(x, (8, top + 14)); im.paste(y, (W + 16, top + 14))
    im.save(os.path.join(out, "side-by-side.png"))
    print(f"[align] build {when} reference; {sum(r['build'] is not None for r in rows)} of {len(rows)} beats matched → {out}")

if __name__ == "__main__": main(sys.argv[1:])
