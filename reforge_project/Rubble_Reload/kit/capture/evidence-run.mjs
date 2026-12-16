// evidence-run.mjs — a milestone's evidence in one command (D-217; the milestone-review Skill §1–2). Reads
// evidence/<M>/manifest.json, stages and captures every pair in one page (shot.mjs --steps, live rotations between them),
// fills each pair's `pass` (its `expect` true and the canvas not blank: 8 colours or more on a 12 × 12 grid) and
// `colours` back into the manifest, and prints one line per pair. With --clip (settings from the manifest's `clip`), it records
// the playthrough with sound, measures it and cuts its frames, one after another, each waited for here: never write a
// manifest-fill script or poll with sleep.
// Manifest: { milestone, url, pairs: [{ id, size: [w, h], stage, expect, file, pass, colours }],
//             clip?: { seconds, size: [w, h], setup?, during?, bot?, botArgs?, baseline? } }
// Exits 0 when it ran (a failing pair is a finding, not an error), 2 on a manifest it cannot use, else the failing tool's code.
// usage: node kit/capture/evidence-run.mjs evidence/<M>/manifest.json [--only id,id] [--clip] [--no-stills] [--url <preview>] [--wait ms] [--dry-run]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PROBE } from "../check/frame-probe.mjs";

const KIT = path.resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const has = (name) => { const i = argv.indexOf(name); if (i < 0) return false; argv.splice(i, 1); return true; };
const flag = (name, dflt) => { const i = argv.indexOf(name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const clipAsked = has("--clip"), noStills = has("--no-stills"), dry = has("--dry-run");
const urlFlag = flag("--url", null), wait = flag("--wait", "3000"), only = flag("--only", null);
const [file] = argv;
const stop = (why) => { console.error(`evidence-run: ${why}`); process.exit(2); };
if (!file) stop("usage: node kit/capture/evidence-run.mjs evidence/<M>/manifest.json [--clip] [--no-stills] [--url <preview>] [--wait ms] [--dry-run]");

let man;
try { man = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { stop(`cannot read ${file}: ${e.message}`); }
const url = urlFlag ?? man.url;
if (!url) stop(`${file} has no "url" (the preview address in the Studio's note) and no --url was given`);
const M = man.milestone ?? path.basename(path.dirname(file));
const dir = path.dirname(file);
// --only id,id: the pairs a round of changes can affect; the others keep their earlier pass and colours
const wanted = only ? new Set(only.split(",").map((s) => s.trim()).filter(Boolean)) : null;
const all = Array.isArray(man.pairs) ? man.pairs : [];
if (wanted) for (const id of wanted) if (!all.some((p) => p.id === id)) stop(`--only names ${id}, which ${file} has no pair for`);
const pairs = wanted ? all.filter((p) => wanted.has(p.id)) : all;

/** a tool of the kit, run to its end with its output shown; its exit code */
function tool(rel, args) {
  console.log(`[evidence] run node kit/${rel} ${args.join(" ")}`);
  if (dry) return { status: 0, stdout: "" };
  const r = spawnSync(process.execPath, [path.join(KIT, rel), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status ?? 1, stdout: r.stdout ?? "" };
}

// the canvas not blank (distinct colours on a 12 × 12 grid of the rendered frame, the Skill's NB) and, D-230 Q3, what a
// director should never have to point out: a debug overlay (fails the pair), a frame that repeats side by side, one flat
// colour over most of it, objects floating or inside each other (findings to look at in the still): check/frame-probe.mjs
// 0.85 (the review of 2026-12-07): at 0.7 it flagged 47 of 1,287 pack stills, mostly games whose ground is plain by design;
// a textured empty plane (Dragon Burst 003, 0.64) is not caught by it either way
const FLAT = 0.85;

if (!noStills && pairs.length) {
  const steps = pairs.map((p) => ({ size: p.size, out: p.file, eval: `(async () => { ${p.stage ?? ""}; const ok = !!(${p.expect ?? "true"}); return { ok, ...(await ${PROBE}) }; })()` }));
  for (const p of pairs) if (p.file) fs.mkdirSync(path.dirname(p.file), { recursive: true });
  const stepsFile = path.join(dir, "steps.json");
  fs.writeFileSync(stepsFile, JSON.stringify(steps, null, 1));
  const [w, h] = pairs[0].size ?? [576, 1024];
  const r = tool("capture/shot.mjs", [url, path.join(dir, "unused.png"), wait, String(w), String(h), "2", "--steps", stepsFile]);
  if (r.status !== 0 && !dry) { console.error(`evidence-run: shot.mjs stopped (exit ${r.status})`); process.exit(r.status); }
  const seen = new Map();
  for (const line of r.stdout.split("\n")) {
    const p = pairs.find((x) => x.file && line.startsWith(`${x.file}: `));
    if (!p) continue;
    let v; try { v = JSON.parse(line.slice(p.file.length + 2)); } catch { v = line.slice(p.file.length + 2); }
    seen.set(p.id, v);
  }
  let passed = 0;
  const notes = [];
  for (const p of pairs) {
    const v = seen.get(p.id);
    if (v && typeof v === "object" && "ok" in v) {
      p.colours = typeof v.colours === "number" ? v.colours : null;
      const debug = Array.isArray(v.debug) ? v.debug : [];
      p.pass = !!v.ok && (p.colours ?? 0) >= 8 && !debug.length;
      p.findings = { ...(v.tiled ? { tiled: true } : {}), ...(typeof v.flat === "number" && v.flat >= FLAT ? { flat: v.flat } : {}), ...(v.floating?.length ? { floating: v.floating } : {}), ...(v.overlaps?.length ? { overlaps: v.overlaps } : {}) };
      if (!Object.keys(p.findings).length) delete p.findings;
      if (p.pass) passed++;
      else notes.push(`FAIL ${p.id} (${p.file}): ${[!v.ok && `expect ${p.expect} was false`, (p.colours ?? 0) < 8 && `blank (${p.colours ?? 0} colours)`, debug.length && `debug on screen: ${debug.join(", ")} (capture with it off: never in a still, a cover or a build)`].filter(Boolean).join("; ")}`);
      const f = p.findings;
      if (f) notes.push(`LOOK ${p.id} (${p.file}): ${[f.tiled && "the frame repeats side by side (a landscape showing the portrait game twice or three times?)", f.flat && `${Math.round(f.flat * 100)} % one flat colour (an empty view?)`, f.floating && `floating: ${f.floating.map((x) => `${x.name} ${x.gap} u up`).join(", ")}`, f.overlaps && `inside each other: ${f.overlaps.map((x) => `${x.a} / ${x.b} (${Math.round(x.share * 100)} %)`).join(", ")}`].filter(Boolean).join("; ")}`);
    } else {
      p.pass = false; p.colours = null;
      notes.push(`FAIL ${p.id} (${p.file}): the staging stopped: ${typeof v === "string" ? v.slice(0, 200) : "no answer"}`);
    }
  }
  if (!dry) fs.writeFileSync(file, JSON.stringify(man, null, 1) + "\n");
  console.log(`[evidence] ${M} · ${passed} of ${pairs.length} pairs pass (manifest updated: ${file})`);
  for (const n of notes) console.log(`  ${n}`);
  console.log("Read every still yourself: covered, clipped, soft (G-23). A failed or blank pair is a defect, not a gap in the evidence. Each LOOK line is checked in its still: a real one is fixed before the review, one on purpose (a hanging sign, a bridge over a road) is said so in the scorecard.");
}

// the clip only when asked (--clip); the manifest's `clip` gives its settings
if (clipAsked) {
  const clip = man.clip ?? {};
  const play = path.join(dir, "play");
  const size = Array.isArray(clip.size) ? clip.size : [540, 960];
  const args = [url, play, "--seconds", String(clip.seconds ?? 60), "--size", `${size[0]}x${size[1]}`];
  if (clip.setup) args.push("--setup", clip.setup);
  if (clip.bot) { args.push("--bot", clip.bot); if (clip.botArgs !== undefined) args.push("--bot-args", JSON.stringify(clip.botArgs)); }
  else if (clip.during) args.push("--during", clip.during);
  let r = tool("capture/av-clip.mjs", args);
  if (r.status !== 0) { console.error(`evidence-run: the recording stopped (exit ${r.status})`); process.exit(r.status); }
  r = tool("check/audio.mjs", [play, ...(clip.baseline ? ["--baseline", clip.baseline] : []), "--json", path.join(dir, "audio.json")]);
  if (r.status !== 0) console.log(`[evidence] the sound measurement exited ${r.status}`);
  r = tool("capture/scene-frames.mjs", [path.join(play, "clip.mp4"), "--out", path.join(dir, "play-frames"), "--every", "1"]);
  if (r.status !== 0) console.log(`[evidence] the frames exited ${r.status}`);
  console.log(`[evidence] ${M} · clip ${path.join(play, "clip.mp4")}, sound ${path.join(dir, "audio.json")}, frames ${path.join(dir, "play-frames")}: read the frames for motion and the sound report for dropped, late, clipped or overloud sounds.`);
}
