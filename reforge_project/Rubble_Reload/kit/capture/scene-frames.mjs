// scene-frames.mjs — a video's scene-change frames for reading (D-086: concept-intake reads a reference ad, milestone-
// review a recording): ffmpeg's scene score picks the frames where the picture changes (the first frame always), a
// frame at least every --every seconds when nothing cuts (gameplay footage rarely cuts), a near-duplicate whose small
// grey thumbnail differs from the last kept one by less than --dedupe is dropped, and at most
// --max are kept (the strongest changes; the first frame stays). Writes <out>/frame-NNN-<mm>m<ss>s.jpg (long side ≤ 768
// px, so a Read of one costs little) and <out>/index.json { video, duration, threshold, dedupe, frames: [{ file, t,
// time, score }] }. Read index.json first, then the frames in time order. The wrapper the Skills call so ffmpeg needs no
// permission card (D-098 Q-S4-10): it writes only inside the working directory (the project).
// usage: node kit/capture/scene-frames.mjs <video> --out <dir> [--threshold 0.3] [--max 40] [--every 2] [--dedupe 0.04]
//   --threshold: ffmpeg's scene score (0–1) a frame needs to count as a change (lower: more frames)
//   --every: seconds after which a frame is taken anyway (0: scene changes only)
//   --dedupe: mean thumbnail difference (0–1) below which a frame repeats the last one kept
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const fail = (msg, code = 1) => { console.error(`scene-frames: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
if (!argv.length || argv.includes("--help") || argv.includes("-h")) {
  console.log("usage: node kit/capture/scene-frames.mjs <video> --out <dir> [--threshold 0.3] [--max 40] [--every 2] [--dedupe 0.04]");
  process.exit(argv.length ? 0 : 2);
}
const flag = (name, def) => { const i = argv.indexOf(name); if (i < 0) return def; const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) fail(`${name} needs a value`, 2); return v; };
const known = new Set(["--out", "--threshold", "--max", "--every", "--dedupe"]);
const positional = argv.filter((a, i) => !a.startsWith("--") && !known.has(argv[i - 1]));
for (const a of argv) if (a.startsWith("--") && !known.has(a)) fail(`unknown option ${a}`, 2);
const video = positional[0];
const outArg = flag("--out");
const threshold = Number(flag("--threshold", "0.3")), max = Number(flag("--max", "40")), dedupe = Number(flag("--dedupe", "0.04")), every = Number(flag("--every", "2"));
if (!video) fail("no video given", 2);
if (!outArg) fail("--out <dir> is required", 2);
if (!(threshold > 0 && threshold < 1)) fail("--threshold must be between 0 and 1", 2);
if (!(Number.isInteger(max) && max >= 1)) fail("--max must be a whole number ≥ 1", 2);
if (!(every >= 0)) fail("--every must be 0 or more seconds", 2);
if (!(dedupe >= 0 && dedupe < 1)) fail("--dedupe must be between 0 and 1", 2);
if (!fs.existsSync(video) || !fs.statSync(video).isFile()) fail(`${video} is not a file`, 2);

// the output stays inside the project: resolved, symlinks followed for the part that exists
const root = fs.realpathSync(process.cwd());
const real = (p) => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(fs.realpathSync(a), ...rest); };
const out = real(outArg);
if (out !== root && !out.startsWith(root + path.sep)) fail(`refused: ${outArg} is outside the project (${root})`, 3);
if (out === root) fail("refused: --out must be a folder inside the project, not the project itself", 3);
if (fs.existsSync(out) && fs.readdirSync(out).some((f) => /^frame-\d{3}/.test(f) || f === "index.json")) fail(`${outArg} already holds frames; choose a new folder`, 3);

const ff = process.env.PK_FFMPEG ?? "ffmpeg", fp = process.env.PK_FFPROBE ?? "ffprobe";
const probe = spawnSync(fp, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", video], { encoding: "utf8" });
if (probe.error) fail(`${fp} not found (${probe.error.code}); install ffmpeg or set PK_FFPROBE`);
if (probe.status !== 0) fail(`ffprobe could not read ${video}: ${probe.stderr.trim().split("\n").pop()}`);
const info = JSON.parse(probe.stdout), stream = info.streams?.[0];
if (!stream) fail(`${video} has no video stream`);
const duration = Number(info.format?.duration ?? 0);

fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(out, ".tmp-"));
const TW = 32, TH = 18; // the thumbnail the near-duplicate test compares (grey, 576 bytes)
const scale = "scale='if(gte(iw,ih),min(768,iw),-2)':'if(gte(iw,ih),-2,min(768,ih))'";
const graph = `[0:v]select='isnan(prev_selected_t)+gt(scene,${threshold})${every > 0 ? `+gte(t-prev_selected_t,${every})` : ""}',metadata=mode=print:file='${path.join(tmp, "meta.txt").replace(/'/g, "\\'")}',split=2[f][t];` +
  `[f]${scale}[fo];[t]scale=${TW}:${TH},format=gray[to]`;
const run = spawnSync(ff, ["-hide_banner", "-loglevel", "error", "-nostdin", "-i", video, "-filter_complex", graph,
  "-map", "[fo]", "-fps_mode", "vfr", "-q:v", "3", path.join(tmp, "f-%04d.jpg"),
  "-map", "[to]", "-fps_mode", "vfr", "-f", "rawvideo", path.join(tmp, "thumbs.gray")], { encoding: "utf8" });
const cleanup = () => fs.rmSync(tmp, { recursive: true, force: true });
if (run.error) { cleanup(); fail(`${ff} not found (${run.error.code}); install ffmpeg or set PK_FFMPEG`); }
if (run.status !== 0) { cleanup(); fail(`ffmpeg failed: ${run.stderr.trim().split("\n").slice(-3).join(" | ")}`); }

// the selected frames in order: their times and scene scores from the metadata print
const meta = fs.readFileSync(path.join(tmp, "meta.txt"), "utf8").split("\n");
const sel = [];
for (const line of meta) {
  const m = /^frame:\d+\s+pts:\S+\s+pts_time:([\d.]+)/.exec(line);
  if (m) sel.push({ t: Number(m[1]), score: 0 });
  const s = /lavfi\.scene_score=([\d.]+)/.exec(line);
  if (s && sel.length) sel[sel.length - 1].score = Number(s[1]);
}
const jpgs = fs.readdirSync(tmp).filter((f) => /^f-\d{4}\.jpg$/.test(f)).sort();
const thumbs = fs.readFileSync(path.join(tmp, "thumbs.gray"));
const n = Math.min(jpgs.length, sel.length, Math.floor(thumbs.length / (TW * TH)));
if (!n) { cleanup(); fail("ffmpeg selected no frame (is the video empty?)"); }

// near-duplicates dropped against the last frame kept
const thumb = (i) => thumbs.subarray(i * TW * TH, (i + 1) * TW * TH);
const diff = (a, b) => { let d = 0; for (let k = 0; k < a.length; k++) d += Math.abs(a[k] - b[k]); return d / a.length / 255; };
let kept = [0], dropped = 0;
for (let i = 1; i < n; i++) { if (diff(thumb(i), thumb(kept[kept.length - 1])) < dedupe) dropped++; else kept.push(i); }
// too many: the first frame and the strongest changes, back in time order
let capped = 0;
if (kept.length > max) { const rest = kept.slice(1).sort((a, b) => sel[b].score - sel[a].score).slice(0, max - 1); capped = kept.length - max; kept = [0, ...rest].sort((a, b) => a - b); }

const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}m${String(Math.floor(t % 60)).padStart(2, "0")}s`;
const frames = kept.map((i, k) => {
  const file = `frame-${String(k + 1).padStart(3, "0")}-${mmss(sel[i].t)}.jpg`;
  fs.renameSync(path.join(tmp, jpgs[i]), path.join(out, file));
  return { file, t: Math.round(sel[i].t * 1000) / 1000, time: `${mmss(sel[i].t).replace("m", ":").replace("s", "")}`, score: Math.round(sel[i].score * 1000) / 1000 };
});
cleanup();
const index = { video: path.relative(root, real(video)) || video, duration: Math.round(duration * 1000) / 1000, size: [stream.width, stream.height], threshold, every, dedupe, selected: n, droppedAsDuplicates: dropped, droppedOverMax: capped, frames };
fs.writeFileSync(path.join(out, "index.json"), JSON.stringify(index, null, 2) + "\n");
const rel = path.relative(root, out);
console.log(`[scene-frames] ${video}: ${duration.toFixed(1)} s, ${n} frames selected (scene changes${every > 0 ? ` or every ${every} s` : ""}), ${dropped} near-duplicates dropped${capped ? `, ${capped} over --max dropped` : ""}`);
console.log(`[scene-frames] wrote ${frames.length} frames + index.json in ${rel}/`);
for (const f of frames) console.log(`  ${f.time}  ${rel}/${f.file}  (score ${f.score})`);
