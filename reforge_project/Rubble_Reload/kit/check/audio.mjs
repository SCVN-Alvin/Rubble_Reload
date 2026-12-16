// audio.mjs — the sound of a recording measured (D-084 trial), from capture/av-clip.mjs's audio.wav + events.json: the
// mix's loudness and true peak (EBU R128), clipping and when, silent stretches in play, every sound the game asked for
// matched to what actually started (dropped or late), each sound's RMS level at its start (and its change against a
// baseline recording), voices at once, repeats per second. Numbers only: whether the sound *fits* the action stays a
// judgment. A request the game never makes (an event with no sound call) is outside what this can see.
// usage: node audio.mjs <dir> [--baseline <dir>] [--late 50] [--json out.json]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2), opt = {}, pos = [];
for (let i = 0; i < argv.length; i++) argv[i].startsWith("--") ? (opt[argv[i].slice(2)] = argv[++i]) : pos.push(argv[i]);
const [dir] = pos;
if (!dir) { console.error("usage: node audio.mjs <dir> [--baseline <dir>] [--late 50] [--json out.json]"); process.exit(2); }
const LATE = +(opt.late ?? 50);

function load(d) {
  const ev = JSON.parse(fs.readFileSync(path.join(d, "events.json"), "utf8"));
  const buf = fs.readFileSync(path.join(d, "audio.wav")), rate = buf.readUInt32LE(24), n = (buf.length - 44) / 4;
  const mono = new Float32Array(n), peak = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = buf.readInt16LE(44 + 4 * i) / 32768, r = buf.readInt16LE(46 + 4 * i) / 32768;
    mono[i] = (l + r) / 2; peak[i] = Math.max(Math.abs(l), Math.abs(r));
  }
  return { ev, rate, n, mono, peak, wav: path.join(d, "audio.wav") };
}
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -120);
const sec = (s, t) => (t - s.ev.audioT0 + (s.ev.audioLagMs ?? 0)) / 1000; // page time → seconds into the sound (after the tap's lag)
const idx = (s, t) => Math.max(0, Math.min(s.n - 1, Math.round(sec(s, t) * s.rate)));
const rms = (s, a, b) => { let q = 0; for (let i = a; i < b; i++) q += s.mono[i] * s.mono[i]; return Math.sqrt(q / Math.max(1, b - a)); };
const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };

function measure(s) {
  const r = {};
  // loudness (EBU R128) from ffmpeg
  const txt = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i '${s.wav}' -af ebur128=peak=true -f null - 2>&1 | tail -14`]).toString();
  const num = (re) => { const m = txt.match(re); return m ? +m[1] : null; };
  r.loudness = { integratedLUFS: num(/I:\s+(-?[\d.]+) LUFS/), rangeLU: num(/LRA:\s+(-?[\d.]+) LU/), truePeakDBFS: num(/Peak:\s+(-?[\d.]+) dBFS/) };
  // silences in play (after the first request)
  const first = s.ev.requests.length ? sec(s, s.ev.requests[0].t) : 0;
  const sil = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i '${s.wav}' -af silencedetect=noise=-45dB:d=1.5 -f null - 2>&1 | grep silence_ || true`]).toString();
  const st = [...sil.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), en = [...sil.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  r.silences = st.map((a, i) => ({ from: +a.toFixed(2), to: en[i] !== undefined ? +en[i].toFixed(2) : +(s.n / s.rate).toFixed(2) })).filter((x) => x.to > first);
  // requests → starts: each one-shot request takes the nearest unused buffer start within 1 s after it
  const used = new Set(), per = {};
  for (const q of s.ev.requests) {
    if (q.loop !== undefined) continue;
    const p = (per[q.key] ??= { requests: 0, muted: 0, played: 0, dropped: [], late: [], lags: [], levels: [] });
    p.requests++;
    if (q.muted) { p.muted++; continue; }
    let best = -1;
    s.ev.starts.forEach((x, i) => { if (!used.has(i) && !x.loop && (x.key ?? q.key) === q.key && x.t >= q.t - 5 && x.t <= q.t + 1000 && (best < 0 || x.t < s.ev.starts[best].t)) best = i; });
    if (best < 0) { p.dropped.push(+sec(s, q.t).toFixed(2)); continue; }
    used.add(best); const x = s.ev.starts[best]; x.key = q.key; x.req = q; p.played++;
    const lag = x.t - q.t; p.lags.push(lag); if (lag > LATE) p.late.push({ at: +sec(s, q.t).toFixed(2), ms: Math.round(lag) });
  }
  // each sound's level: the mix's RMS over its first 250 ms (a peak stops at full scale, a louder sound's RMS does not), where no other one-shot starts within 150 ms before or
  // 250 ms after (alone), else over all its starts
  const one = s.ev.starts.filter((x) => !x.loop && x.req);
  for (const x of one) {
    const p = per[x.key], a = idx(s, x.t), len = Math.round(Math.min(0.25, (x.dur ?? 0.25) / (x.rate || 1)) * s.rate);
    const alone = !s.ev.starts.some((o) => o !== x && o.t > x.t - 150 && o.t < x.t + 250 && !o.loop);
    (alone ? (p.alone ??= []) : p.levels).push(db(rms(s, a, a + len)));
  }
  for (const [k, p] of Object.entries(per)) { p.lagMedianMs = p.lags.length ? Math.round(med(p.lags)) : null; p.aloneN = p.alone?.length ?? 0; p.levelDBFS = p.aloneN ? +med(p.alone).toFixed(1) : p.levels.length ? +med(p.levels).toFixed(1) : null; delete p.lags; delete p.levels; delete p.alone; if (!p.late.length) delete p.late; if (!p.dropped.length) delete p.dropped; }
  r.sounds = per;
  // clipping: samples at full scale, grouped into events 0.1 s apart, with the sounds that started just before
  const clips = []; const full = 32766 / 32768;
  for (let i = 0; i < s.n; i++) if (s.peak[i] >= full) { const t = i / s.rate; const last = clips[clips.length - 1]; if (last && t - last.end < 0.1) { last.end = t; last.samples++; } else clips.push({ at: +t.toFixed(2), end: t, samples: 1 }); }
  for (const c of clips) { c.end = +c.end.toFixed(2); c.sounds = [...new Set(s.ev.starts.filter((x) => { const t = sec(s, x.t); return t <= c.end && t >= c.at - 0.4; }).map((x) => x.key).filter(Boolean))]; }
  r.clipping = { events: clips.length, samples: clips.reduce((a, c) => a + c.samples, 0), list: clips.slice(0, 20) };
  // voices at once (one-shots) and the busiest second per sound
  const iv = s.ev.starts.filter((x) => !x.loop).map((x) => [x.t, x.t + 1000 * (x.dur ?? 0.3) / (x.rate || 1)]);
  let maxV = 0, at = 0;
  for (const [t] of iv) { const v = iv.filter(([a, b]) => a <= t && b > t).length; if (v > maxV) { maxV = v; at = t; } }
  r.voices = { max: maxV, at: +sec(s, at).toFixed(2) };
  const rep = {};
  for (const q of s.ev.requests) if (q.loop === undefined && !q.muted) { const w = s.ev.requests.filter((o) => o.key === q.key && o.loop === undefined && o.t >= q.t && o.t < q.t + 1000).length; rep[q.key] = Math.max(rep[q.key] ?? 0, w); }
  r.perSecondMax = rep;
  return r;
}

const cur = load(dir), R = measure(cur);
let B = null; if (opt.baseline) B = measure(load(opt.baseline));
const L = R.loudness;
console.log(`[audio] ${dir}`);
console.log(`  tap lag ${cur.ev.audioLagMs ?? "not measured"} ms (taken out)`);
console.log(`  loudness ${L.integratedLUFS} LUFS integrated, range ${L.rangeLU} LU, true peak ${L.truePeakDBFS} dBFS${L.truePeakDBFS > -1 ? "  ✗ over -1 dBTP" : ""}`);
console.log(`  clipping ${R.clipping.events} events (${R.clipping.samples} samples)${R.clipping.list.slice(0, 8).map((c) => `\n    ${c.at}–${c.end} s  after: ${c.sounds.join(", ") || "?"}`).join("")}`);
console.log(`  silent ≥ 1.5 s in play: ${R.silences.length ? R.silences.map((x) => `${x.from}–${x.to} s`).join(", ") : "none"}`);
console.log(`  voices at once: up to ${R.voices.max} (at ${R.voices.at} s)`);
console.log(`  sound         requests played muted dropped  late>${LATE}ms  lag(med)  RMS dBFS (n alone)${B ? "  Δ vs baseline" : ""}  max/s`);
for (const [k, p] of Object.entries(R.sounds).sort()) {
  const b = B?.sounds[k], d = b && p.aloneN >= 3 && b.aloneN >= 3 ? +(p.levelDBFS - b.levelDBFS).toFixed(1) : null; // only sounds heard alone ≥ 3 times on both sides
  console.log(`  ${k.padEnd(13)} ${String(p.requests).padStart(8)} ${String(p.played).padStart(6)} ${String(p.muted).padStart(5)} ${String(p.dropped?.length ?? 0).padStart(7)}  ${String(p.late?.length ?? 0).padStart(10)}  ${String(p.lagMedianMs ?? "–").padStart(6)} ms  ${String(p.levelDBFS ?? "–").padStart(9)} (${p.aloneN})${B ? `  ${d === null ? "–" : (d > 0 ? "+" : "") + d}`.padStart(16) + (d !== null && Math.abs(d) >= 3 ? " ✗" : "  ") : ""}  ${String(R.perSecondMax[k] ?? 0).padStart(5)}`);
  if (p.dropped) console.log(`      ✗ no sound for ${p.dropped.length} request(s) at ${p.dropped.slice(0, 6).join(", ")} s`);
  if (p.late) console.log(`      ✗ late: ${p.late.slice(0, 6).map((x) => `${x.at} s +${x.ms} ms`).join(", ")}`);
}
if (opt.json) fs.writeFileSync(opt.json, JSON.stringify({ dir, ...R, baseline: B ? opt.baseline : undefined }, null, 1));
