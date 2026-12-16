#!/usr/bin/env python3
# clip-events.py — a clip's events measured, for a model that sees frames but no video or sound (S9 part 4, D-124):
#   cuts     PySceneDetect's adaptive and content detectors (a camera cut, a scene change)
#   holds    stretches where nothing moves for 0.4 s or more (OpenCV: the mean frame-to-frame change)
#   motion   the peaks of that change (an impact, a burst, a fast move) and its curve
#   onsets   where a sound starts (librosa, backtracked to the rise), and the loudness curve
# Written to <out>/: events.json (the times and curves), events.md (mm:ss | what), chart.png (the curves with the
# events on them) and sheet.png (the frames at those moments, each with its time). A director's clip or play.mjs's
# recording; for an HTML playable, play.mjs's own log (sounds.md) is exact and this adds the picture's side.
# usage: python3 clip-events.py <clip.mp4> <out-dir>        (through the kit: node kit/ship/py.mjs clip-events.py …)
import json, os, subprocess, sys, tempfile
import numpy as np
import cv2
from PIL import Image, ImageDraw

HOLD_S, HOLD_LEVEL = 0.4, 0.004

def motion_curve(path, width=160):
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    prev, vals = None, []
    while True:
        ok, f = cap.read()
        if not ok: break
        h = max(1, round(f.shape[0] * width / f.shape[1]))
        g = cv2.cvtColor(cv2.resize(f, (width, h)), cv2.COLOR_BGR2GRAY).astype(np.float32)
        vals.append(0.0 if prev is None else float(np.mean(np.abs(g - prev)) / 255.0))
        prev = g
    cap.release()
    return np.array(vals), fps

def cuts_of(path):
    from scenedetect import detect, AdaptiveDetector, ContentDetector
    ts = []
    for det in (AdaptiveDetector(), ContentDetector()):
        try: ts += [s[0].get_seconds() for s in detect(path, det)[1:]]
        except Exception: pass
    out = []
    for t in sorted(ts):
        if not out or t - out[-1] > 0.15: out.append(round(t, 3))
    return out

def holds_of(motion, fps):
    out, start = [], None
    for i, v in enumerate(list(motion) + [1.0]):
        if v < HOLD_LEVEL and i > 0:
            if start is None: start = i
        else:
            if start is not None and (i - start) / fps >= HOLD_S: out.append({"start": round((start - 1) / fps, 3), "end": round(i / fps, 3)})
            start = None
    return out

def peaks_of(motion, fps, gap_s=0.25):
    if len(motion) < 3: return []
    th = float(np.median(motion) + 2 * np.std(motion))
    idx = [i for i in range(1, len(motion) - 1) if motion[i] > th and motion[i] >= motion[i - 1] and motion[i] >= motion[i + 1]]
    out = []
    for i in idx:
        if not out or (i - out[-1]) / fps > gap_s: out.append(i)
    return [round(i / fps, 3) for i in out]

def audio_of(path, sr=22050):
    """the clip's sound as mono samples (ffmpeg), or None without a sound track"""
    tmp = tempfile.mktemp(suffix=".wav")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(sr), tmp], capture_output=True)
    if r.returncode != 0 or not os.path.exists(tmp): return None, sr
    import librosa
    y, _ = librosa.load(tmp, sr=sr, mono=True)
    os.remove(tmp)
    return (y if y.size and np.max(np.abs(y)) > 1e-4 else None), sr

def onsets_of(y, sr):
    import librosa
    if y is None: return [], [], []
    on = librosa.onset.onset_detect(y=y, sr=sr, units="time", backtrack=True)
    rms = librosa.feature.rms(y=y)[0]
    return [round(float(t), 3) for t in on], rms.tolist(), librosa.times_like(rms, sr=sr).tolist()

CFR = 15  # frames a second of the copy that is measured

def steady_copy(path):
    """a small copy at a constant frame rate: a screencast recording (play.mjs) has frames only where the picture
    changed, each held until the next, and read frame by frame its times come out wrong (a 12-minute recording read
    as 4 minutes, 2026-11-05)"""
    tmp = tempfile.mktemp(suffix=".mp4")
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-an", "-vf", f"fps={CFR},scale=320:-2", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", tmp], capture_output=True)
    if r.returncode != 0: sys.exit(f"clip-events: ffmpeg could not read {path}: {r.stderr.decode()[-300:]}")
    return tmp

def duration_of(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True)
    try: return float(r.stdout.strip())
    except ValueError: return 0.0

def start_of(path, stream):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", stream, "-show_entries", "stream=start_time", "-of", "csv=p=0", path], capture_output=True, text=True)
    try: return float(r.stdout.split()[0])
    except (ValueError, IndexError): return 0.0

def sound_lead(path):
    """seconds the sound track starts after the picture: the wav ffmpeg writes starts at its own first sample, so its
    times are shifted by this onto the picture's clock (play.mjs's recordings: the sound began 17.4 s in, 2026-11-05)"""
    return max(0.0, start_of(path, "a:0") - start_of(path, "v:0"))

def measure(path):
    steady = steady_copy(path)
    try:
        motion, fps = motion_curve(steady)
        cuts = cuts_of(steady)
    finally:
        os.remove(steady)
    duration = duration_of(path) or (len(motion) / fps if len(motion) else 0.0)
    y, sr = audio_of(path)
    onsets, loud, loud_t = onsets_of(y, sr)
    lead = sound_lead(path) if y is not None else 0.0
    onsets, loud_t = [round(t + lead, 3) for t in onsets], [t + lead for t in loud_t]
    return {"clip": path, "duration": round(duration, 3), "fps": round(fps, 3), "cuts": cuts, "holds": holds_of(motion, fps), "motionPeaks": peaks_of(motion, fps), "onsets": onsets,
            "sound": y is not None, "curves": {"motion": [round(float(v), 5) for v in motion], "loudness": [round(float(v), 5) for v in loud], "loudnessT": [round(t, 4) for t in loud_t]}}

def clock(t): return f"{int(t // 60):02d}:{t % 60:05.2f}"

def moments(ev, cap=20):
    m = sorted([(t, "cut") for t in ev["cuts"]] + [(t, "sound") for t in ev["onsets"]] + [(h["start"], "hold") for h in ev["holds"]] + [(t, "motion peak") for t in ev["motionPeaks"]])
    out = []
    for t, k in m:
        if not out or t - out[-1][0] > 0.25: out.append((t, k))
    return out[:cap]

def frame_at(path, t, width):
    """the picture at t seconds (ffmpeg seeks by time, so a variable frame rate is right too)"""
    import io
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path, "-frames:v", "1", "-vf", f"scale={width}:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
    if r.returncode != 0 or not r.stdout: return Image.new("RGB", (width, width * 16 // 9), (20, 20, 20))
    return Image.open(io.BytesIO(r.stdout)).convert("RGB")

def chart(ev, file, W=1000, H=260):
    im = Image.new("RGB", (W, H), (16, 20, 24)); d = ImageDraw.Draw(im)
    dur = max(ev["duration"], 0.01); X = lambda t: 40 + (W - 60) * t / dur
    for h in ev["holds"]: d.rectangle([X(h["start"]), 20, X(h["end"]), H - 30], fill=(40, 46, 54))
    def curve(vals, ts, color, top, bottom):
        if not vals: return
        mx = max(vals) or 1; pts = [(X(t), bottom - (bottom - top) * v / mx) for t, v in zip(ts, vals)]
        d.line(pts, fill=color, width=1)
    fps = ev["fps"] or 30
    curve(ev["curves"]["motion"], [i / fps for i in range(len(ev["curves"]["motion"]))], (90, 160, 255), 24, 130)
    curve(ev["curves"]["loudness"], ev["curves"]["loudnessT"], (120, 220, 140), 140, H - 34)
    for t in ev["cuts"]: d.line([X(t), 18, X(t), H - 30], fill=(240, 90, 80), width=2)
    for t in ev["onsets"]: d.line([X(t), H - 34, X(t), H - 22], fill=(255, 214, 10), width=2)
    step = next(x for x in (1, 2, 5, 10, 15, 30, 60, 120, 300) if dur / x <= 20)
    for s in range(0, int(dur) + 1, step): d.text((X(s) - 4, H - 18), clock(s)[:5] if dur >= 60 else f"{s}s", fill=(170, 170, 170))
    d.text((44, 4), "motion (blue) · loudness (green) · cuts (red) · sound starts (yellow) · holds (grey)", fill=(220, 220, 220))
    im.save(file)

def sheet(path, ev, file, width=180, cols=5):
    ms = moments(ev) or [(0.0, "start")]
    thumbs = [frame_at(path, t, width) for t, _ in ms]
    th = max(t.height for t in thumbs); rows = (len(ms) + cols - 1) // cols
    im = Image.new("RGB", (cols * (width + 8) + 8, rows * (th + 26) + 8), (16, 20, 24)); d = ImageDraw.Draw(im)
    for i, ((t, k), tb) in enumerate(zip(ms, thumbs)):
        x, y = 8 + (i % cols) * (width + 8), 8 + (i // cols) * (th + 26)
        im.paste(tb, (x, y + 18)); d.text((x, y + 2), f"{clock(t)} {k}", fill=(230, 230, 230))
    im.save(file)

def main(a):
    if len(a) < 2: sys.exit("usage: clip-events.py <clip.mp4> <out-dir>")
    clip, out = a[0], a[1]
    if not os.path.exists(clip): sys.exit(f"clip-events: no clip at {clip}")
    os.makedirs(out, exist_ok=True)
    ev = measure(clip)
    with open(os.path.join(out, "events.json"), "w") as f: json.dump(ev, f, indent=1)
    lines = sorted([(t, "cut") for t in ev["cuts"]] + [(t, "sound starts") for t in ev["onsets"]] + [(h["start"], f"still until {clock(h['end'])}") for h in ev["holds"]] + [(t, "motion peak") for t in ev["motionPeaks"]])
    with open(os.path.join(out, "events.md"), "w") as f:
        f.write(f"# Events: {os.path.basename(clip)} ({ev['duration']:.1f} s at {ev['fps']:.0f} fps{', no sound' if not ev['sound'] else ''})\n\n" + "\n".join(f"{clock(t)} | {w}" for t, w in lines) + "\n")
    chart(ev, os.path.join(out, "chart.png")); sheet(clip, ev, os.path.join(out, "sheet.png"))
    print(f"[clip-events] {os.path.basename(clip)}: {len(ev['cuts'])} cuts, {len(ev['onsets'])} sound starts, {len(ev['holds'])} holds, {len(ev['motionPeaks'])} motion peaks → {out}")

if __name__ == "__main__": main(sys.argv[1:])
