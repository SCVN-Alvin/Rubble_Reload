// av-review.mjs — a video model's review of a recording with sound (D-084 trial): uploads capture/av-clip.mjs's clip.mp4
// to the Gemini API (Files API), asks a blind QA review of sound and motion and the targeted questions, and saves the
// answers as JSON. The model's answer is evidence for a review, never an acceptance. The key comes from GEMINI_API_KEY
// or the macOS keychain item "gemini-api-key" (`security add-generic-password -a "$USER" -s gemini-api-key -w`); it is
// never printed. Footage leaves the Mac: only for builds cleared to go to Google (free-tier keys may be used for training).
// Two ways to ask (--mode):
//   agentic (default)  the Interactions API's agentic video processing: Gemini watches the whole clip with its sound and
//                      looks closer where it needs to (the way bradautomates/claude-video's watch skill calls it)
//   frames             generateContent at a fixed frame rate (--fps, default 2) with a JSON answer schema
// The targeted questions are asked together in one request. The uploaded file is deleted after the answers.
// usage: node av-review.mjs <clip.mp4> <out.json> [--mode agentic|frames] [--model m] [--fps 2] [--context text] [--ask q]...
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import https from "node:https";

const argv = process.argv.slice(2), pos = [], asks = [], opt = {};
for (let i = 0; i < argv.length; i++) { if (argv[i] === "--ask") asks.push(argv[++i]); else if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = argv[++i]; else pos.push(argv[i]); }
const [clip, out] = pos;
if (!clip || !out) { console.error("usage: node av-review.mjs <clip.mp4> <out.json> [--mode agentic|frames] [--model m] [--fps 2] [--context text] [--ask q]..."); process.exit(2); }
let key = process.env.GEMINI_API_KEY;
if (!key) { try { key = execFileSync("security", ["find-generic-password", "-s", "gemini-api-key", "-w"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* none */ } }
if (!key) { console.error("no Gemini key: set GEMINI_API_KEY or add the keychain item gemini-api-key"); process.exit(3); }
const API = "https://generativelanguage.googleapis.com";
const H = { "x-goog-api-key": key };
const mode = opt.mode ?? "agentic", fps = +(opt.fps ?? 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// a request, retried on rate limits and server errors (a free key's limits are low); node:https, because the agentic
// processing can take longer than fetch's 5-minute wait for the response headers
function post(url, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request(url, { method: "POST", headers: { ...H, "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) }, timeout: 20 * 60000 }, (res) => {
      let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => resolve({ status: res.statusCode, text: s }));
    });
    req.on("timeout", () => req.destroy(new Error("no answer in 20 minutes"))); req.on("error", reject);
    req.end(data);
  });
}
async function call(url, body) {
  for (let i = 0; ; i++) {
    let res;
    try { res = await post(url, body); } catch (e) { if (i < 2) { console.log(`[av-review] ${e.message}, retry`); continue; } return { error: e.message }; }
    let j; try { j = JSON.parse(res.text); } catch { j = { error: { message: `HTTP ${res.status}: ${res.text.slice(0, 200)}` } }; }
    const err = Array.isArray(j) ? j[0]?.error : j.error;
    if ((res.status === 429 || res.status >= 500) && i < 3) { console.log(`[av-review] HTTP ${res.status}, retry in ${10 * (i + 1)} s`); await sleep(10000 * (i + 1)); continue; }
    return err ? { error: `HTTP ${res.status}: ${err.message}` } : j;
  }
}

// models: the one named, else agentic → the watch skill's default Flash; frames → the newest Pro, then Flash
let models = opt.model ? [opt.model] : [];
if (!models.length && mode === "agentic") models = ["gemini-3.7-flash"];
if (!models.length) {
  const ms = ((await (await fetch(`${API}/v1beta/models?pageSize=200`, { headers: H })).json()).models ?? []).map((m) => m.name.replace("models/", ""));
  const pick = (kind) => ms.filter((n) => new RegExp(`^gemini-[\\d.]+-${kind}(-preview)?$`).test(n)).sort((a, b) => parseFloat(b.slice(7)) - parseFloat(a.slice(7)));
  models = [...pick("pro"), ...pick("flash")];
}
let model = models[0];

// upload (resumable), then wait until the file is processed
const small = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pk-avreview-")), "clip.mp4");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", clip, "-c:v", "libx264", "-crf", "28", "-preset", "veryfast", "-c:a", "aac", "-b:a", "160k", small]);
const bytes = fs.readFileSync(small);
const start = await fetch(`${API}/upload/v1beta/files`, { method: "POST", headers: { ...H, "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(bytes.length), "X-Goog-Upload-Header-Content-Type": "video/mp4", "Content-Type": "application/json" }, body: JSON.stringify({ file: { display_name: "av-review" } }) });
const upUrl = start.headers.get("x-goog-upload-url");
if (!upUrl) { console.error("upload refused:", (await start.text()).slice(0, 300)); process.exit(4); }
let file = (await (await fetch(upUrl, { method: "POST", headers: { "Content-Length": String(bytes.length), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: bytes })).json()).file;
while (file.state === "PROCESSING") { await sleep(3000); file = await (await fetch(`${API}/v1beta/${file.name}`, { headers: H })).json(); }
if (file.state !== "ACTIVE") { console.error("upload failed:", JSON.stringify(file).slice(0, 300)); process.exit(4); }

const context = opt.context ?? "a mobile playable ad recorded from the game, played by a bot";
const BLIND = `You are a QA reviewer for mobile playable ads. The video (with its sound) is ${context}. Review the SOUND and the MOTION.
Report only problems you actually observe: a visible action that has no sound, a sound noticeably before or after its action, a sound much louder or quieter than the rest of the mix, distortion or clipping, a repetitive or tiring sound, a silent stretch, and motion problems (camera jerks, popping, objects passing through each other, stutters).
Also list each distinct sound you hear and the action it goes with. Give timestamps as mm:ss. If you are not sure, say so; never invent.`;
const FORMAT = `\n\nAnswer in two parts. ISSUES: one line each, "mm:ss | category (missing sound, sound timing, sound level, distortion, repetition, silence, motion, other) | seen | heard | P0-P3 | confidence high/medium/low". SOUNDS: one line each, "sound | the action it goes with | first heard mm:ss".`;
const schema = {
  type: "OBJECT",
  properties: {
    sounds: { type: "ARRAY", items: { type: "OBJECT", properties: { sound: { type: "STRING" }, action: { type: "STRING" }, firstAt: { type: "STRING" } }, required: ["sound", "action"] } },
    issues: { type: "ARRAY", items: { type: "OBJECT", properties: { at: { type: "STRING" }, category: { type: "STRING", enum: ["missing sound", "sound timing", "sound level", "distortion", "repetition", "silence", "motion", "other"] }, seen: { type: "STRING" }, heard: { type: "STRING" }, severity: { type: "STRING", enum: ["P0", "P1", "P2", "P3"] }, confidence: { type: "STRING", enum: ["high", "medium", "low"] } }, required: ["at", "category", "seen", "heard", "severity", "confidence"] } },
  },
  required: ["sounds", "issues"],
};
async function ask(text, blind) {
  const t = Date.now();
  if (mode === "agentic") {
    const r = await call(`${API}/v1beta/interactions`, { model, input: [{ type: "video", uri: file.uri, mime_type: "video/mp4", processing: "agentic" }, { type: "text", text: blind ? text + FORMAT : text }] });
    if (r.error) return { error: r.error, sec: (Date.now() - t) / 1000 };
    const txt = (r.steps ?? []).filter((s) => s.type === "model_output").flatMap((s) => s.content ?? []).filter((p) => p.type === "text").map((p) => p.text).join("\n").trim();
    return { answer: txt, usage: r.usage, sec: (Date.now() - t) / 1000 };
  }
  const body = { contents: [{ role: "user", parts: [{ file_data: { mime_type: "video/mp4", file_uri: file.uri }, video_metadata: { fps } }, { text }] }], generationConfig: blind ? { responseMimeType: "application/json", responseSchema: schema } : {} };
  const r = await call(`${API}/v1beta/models/${model}:generateContent`, body);
  if (r.error) return { error: r.error, sec: (Date.now() - t) / 1000 };
  const txt = r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return { answer: blind ? JSON.parse(txt) : txt, usage: r.usageMetadata, sec: (Date.now() - t) / 1000 };
}
let blind;
for (const m of models) { model = m; blind = await ask(BLIND, true); if (!blind.error) break; console.log(`[av-review] ${m}: ${String(blind.error).slice(0, 160)}`); }
const result = { clip, mode, model, fps: mode === "frames" ? fps : undefined, blind, asks: [] };
// the targeted questions go in one request, numbered (fewer calls against a free key's limits)
if (asks.length) result.asks.push({ q: asks, ...(await ask(`The video (with its sound) is ${context}. Answer each question separately, numbered:\n${asks.map((q, i) => `${i + 1}. ${q}`).join("\n")}\nGive timestamps as mm:ss; if unsure, say so.`, false)) });
await fetch(`${API}/v1beta/${file.name}`, { method: "DELETE", headers: H }); // nothing left on Google's side after the review
fs.writeFileSync(out, JSON.stringify(result, null, 1));
const tok = [result.blind, ...result.asks].reduce((a, x) => a + (x.usage?.totalTokenCount ?? x.usage?.total_tokens ?? 0), 0);
const errs = [result.blind, ...result.asks].filter((x) => x.error).length;
console.log(`[av-review] ${mode} ${model}: ${result.asks.length + 1} answers (${errs} failed), ${tok} tokens → ${out}`);
