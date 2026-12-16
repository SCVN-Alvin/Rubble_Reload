// clip-events.test.mjs — a clip's events measured (S9 part 4, D-124): cuts (PySceneDetect), holds and motion peaks
// (OpenCV), sound onsets (librosa) on one timeline, a chart and a sheet of the frames at those moments; then two clips
// aligned in time with each beat's difference. Clips are made with ffmpeg at known times: a cut at 2 s, beeps at 1.0,
// 2.5 and 3.5 s, a still stretch from 3 to 4 s; the "build" is the same clip 0.8 s later.
// usage: node --test kit/capture/clip-events.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const PY = path.join(HERE, "../ship/py.mjs");
const dir = mkTemp(path.join(os.tmpdir(), "pk-clip-events-"));
const ff = (args) => { const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { cwd: dir, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
// a moving picture 0–2 s, another 2–3 s, a still 3–4 s, moving again 4–5 s; beeps at 1.0, 2.5, 3.5
function clip(name, lead = 0) {
  ff(["-f", "lavfi", "-i", `testsrc2=size=320x568:rate=30:duration=2`, "-f", "lavfi", "-t", "1", "-i", `mandelbrot=size=320x568:rate=30`, "-f", "lavfi", "-i", `color=c=0x336699:size=320x568:rate=30:duration=1`, "-f", "lavfi", "-i", `testsrc=size=320x568:rate=30:duration=1`,
    "-filter_complex", "[0][1][2][3]concat=n=4:v=1:a=0,format=yuv420p[v]", "-map", "[v]", "-t", "5", "v.mp4"]);
  const beep = (t) => `aevalsrc='0.6*sin(2*PI*880*t)*between(t,${t},${t + 0.12})':s=44100:d=5`;
  ff(["-f", "lavfi", "-i", beep(1.0), "-f", "lavfi", "-i", beep(2.5), "-f", "lavfi", "-i", beep(3.5), "-filter_complex", "[0][1][2]amix=inputs=3:normalize=0[a]", "-map", "[a]", "a.wav"]);
  ff(["-i", "v.mp4", "-i", "a.wav", ...(lead ? ["-vf", `tpad=start_duration=${lead}:start_mode=clone`, "-af", `adelay=${lead * 1000}:all=1`] : []), "-c:v", "libx264", "-c:a", "aac", "-shortest", name]);
}
const py = (...a) => spawnSync(process.execPath, [PY, ...a], { cwd: dir, encoding: "utf8", timeout: 240000 });

test("a clip's cuts, holds, motion and sound onsets on one timeline, with a chart and a sheet at those moments", () => {
  clip("ref.mp4");
  const r = py("clip-events.py", "ref.mp4", "ref-events");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ev = JSON.parse(fs.readFileSync(path.join(dir, "ref-events/events.json"), "utf8"));
  assert.ok(Math.abs(ev.duration - 5) < 0.2, `duration ${ev.duration}`);
  assert.ok(ev.cuts.some((t) => Math.abs(t - 2) < 0.15), `a cut near 2 s: ${ev.cuts}`);
  for (const b of [1.0, 2.5, 3.5]) assert.ok(ev.onsets.some((t) => Math.abs(t - b) < 0.08), `an onset near ${b} s: ${ev.onsets}`);
  assert.ok(ev.holds.some((h) => h.start <= 3.15 && h.end >= 3.8), `a hold from 3 to 4 s: ${JSON.stringify(ev.holds)}`);
  for (const f of ["chart.png", "sheet.png"]) assert.ok(fs.statSync(path.join(dir, "ref-events", f)).size > 500, f);
  assert.match(fs.readFileSync(path.join(dir, "ref-events/events.md"), "utf8"), /00:02\.00 \| cut[\s\S]*still until/);
});

test("a clip with a variable frame rate (play.mjs's recordings) keeps its real times", () => {
  if (!fs.existsSync(path.join(dir, "ref.mp4"))) clip("ref.mp4");
  // the same clip re-timed as a screencast is: frames only where the picture changed, each held until the next
  ff(["-i", "ref.mp4", "-vf", "mpdecimate,setpts=N/FRAME_RATE/TB", "-fps_mode", "vfr", "-c:v", "libx264", "-c:a", "copy", "vfr-raw.mp4"]);
  ff(["-i", "ref.mp4", "-vf", "mpdecimate", "-fps_mode", "vfr", "-c:v", "libx264", "-c:a", "copy", "vfr.mp4"]);
  const r = py("clip-events.py", "vfr.mp4", "vfr-events");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ev = JSON.parse(fs.readFileSync(path.join(dir, "vfr-events/events.json"), "utf8"));
  assert.ok(Math.abs(ev.duration - 5) < 0.3, `duration ${ev.duration}`);
  assert.ok(ev.cuts.some((t) => Math.abs(t - 2) < 0.2), `a cut near 2 s: ${ev.cuts}`);
  assert.ok(ev.holds.some((h) => h.start <= 3.2 && h.end >= 3.8), `the still from 3 to 4 s: ${JSON.stringify(ev.holds)}`);
});

test("a clip whose sound starts after its picture (play.mjs's recordings) keeps the sound on the picture's clock", () => {
  if (!fs.existsSync(path.join(dir, "ref.mp4"))) clip("ref.mp4");
  // the sound track starts 1.5 s after the picture (found on XP Hero 039's recording: 17.4 s), so the beeps play at 2.5, 4.0, 5.0
  ff(["-i", "v.mp4", "-itsoffset", "1.5", "-i", "a.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "late.mp4"]);
  const r = py("clip-events.py", "late.mp4", "late-events");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const ev = JSON.parse(fs.readFileSync(path.join(dir, "late-events/events.json"), "utf8"));
  for (const b of [2.5, 4.0]) assert.ok(ev.onsets.some((t) => Math.abs(t - b) < 0.1), `an onset near ${b} s: ${ev.onsets}`);
  assert.ok(!ev.onsets.some((t) => t < 2.3), `no onset before the sound starts: ${ev.onsets}`);
  assert.ok(ev.curves.loudnessT[0] >= 1.4, `the loudness curve starts with the sound: ${ev.curves.loudnessT[0]}`);
});

test("two clips aligned in time: the build 0.8 s later, each beat's difference listed", () => {
  if (!fs.existsSync(path.join(dir, "ref.mp4"))) clip("ref.mp4");
  clip("build.mp4", 0.8);
  const r = py("align.py", "ref.mp4", "build.mp4", "aligned");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const a = JSON.parse(fs.readFileSync(path.join(dir, "aligned/align.json"), "utf8"));
  assert.ok(Math.abs(a.offset - 0.8) < 0.1, `offset ${a.offset}`);
  assert.ok(a.beats.length >= 3, JSON.stringify(a.beats));
  assert.ok(a.beats.every((b) => b.build === null || Math.abs(b.build - b.reference - 0.8) < 0.15), JSON.stringify(a.beats));
  assert.ok(fs.statSync(path.join(dir, "aligned/side-by-side.png")).size > 500);
  assert.match(fs.readFileSync(path.join(dir, "aligned/align.md"), "utf8"), /later by 0\.8 s|0\.8 s later/);
});
