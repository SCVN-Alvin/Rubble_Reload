// fetch-video.mjs — a video link from a brief, downloaded into the project for reading (D-086; concept-intake): yt-dlp,
// one video (no playlist), MP4 at most 720p, no cookies or login, a neutral file name (<site>-<id>.mp4). First it asks
// the site what the link is (title, uploader, duration, availability) without downloading and prints it, so the agent
// can check the footage may be used (D-087: public, or covered by the Workspace account) before anything is fetched;
// --check stops there. Writes <out>/<site>-<id>.mp4 and <out>/<site>-<id>.source.json { url, site, id, title, uploader,
// availability, duration, file, fetched }. The wrapper the Skills call so yt-dlp needs no permission card (D-098
// Q-S4-10): it writes only inside the working directory (the project).
// usage: node kit/capture/fetch-video.mjs <url> --out <dir> [--check] [--max-minutes 10]
//   --check: print what the link is and stop (nothing downloaded)
//   --max-minutes: refuse a longer video (default 10; a playable ad is under 1)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const fail = (msg, code = 1) => { console.error(`fetch-video: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
const USAGE = "usage: node kit/capture/fetch-video.mjs <url> --out <dir> [--check] [--max-minutes 10]";
if (!argv.length || argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); process.exit(argv.length ? 0 : 2); }
const valued = new Set(["--out", "--max-minutes"]), switches = new Set(["--check"]);
for (const a of argv) if (a.startsWith("--") && !valued.has(a) && !switches.has(a)) fail(`unknown option ${a}`, 2);
const flag = (name, def) => { const i = argv.indexOf(name); if (i < 0) return def; const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) fail(`${name} needs a value`, 2); return v; };
const positional = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1]));
const url = positional[0], outArg = flag("--out"), check = argv.includes("--check"), maxMin = Number(flag("--max-minutes", "10"));
if (!url) fail("no link given", 2);
if (positional.length > 1) fail("one link at a time", 2);
let u;
try { u = new URL(url); } catch { fail(`not a link: ${url}`, 2); }
if (u.protocol !== "https:" && u.protocol !== "http:") fail(`refused: only http(s) links (${u.protocol})`, 2);
if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|0\.0\.0\.0)/.test(u.hostname)) fail("refused: a local or private address is not footage from a brief", 2);
if (!outArg) fail("--out <dir> is required", 2);
if (!(maxMin > 0)) fail("--max-minutes must be a positive number", 2);

// the output stays inside the project: resolved, symlinks followed for the part that exists
const root = fs.realpathSync(process.cwd());
const real = (p) => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(fs.realpathSync(a), ...rest); };
const out = real(outArg);
if (out === root || !out.startsWith(root + path.sep)) fail(`refused: ${outArg} must be a folder inside the project (${root})`, 3);

const ytdlp = process.env.PK_YTDLP ?? "yt-dlp";
// no config files, no cookies, no playlist: the same answer for everyone who opens the link
const base = ["--ignore-config", "--no-playlist", "--no-cookies-from-browser", "--no-warnings"];
const meta = spawnSync(ytdlp, [...base, "--dump-single-json", "--skip-download", "--", url], { encoding: "utf8", maxBuffer: 64 << 20 });
if (meta.error) fail(`${ytdlp} not found (${meta.error.code}); install yt-dlp or set PK_YTDLP`);
if (meta.status !== 0) fail(`the site did not give the video: ${(meta.stderr || "").trim().split("\n").pop()} (private or login-only footage: ask the director to attach the file)`);
const j = JSON.parse(meta.stdout);
const site = String(j.extractor_key ?? j.extractor ?? u.hostname).toLowerCase().replace(/[^a-z0-9]+/g, "-");
const id = String(j.id ?? "video").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40);
const about = { url, site, id, title: j.title ?? null, uploader: j.uploader ?? j.channel ?? null, availability: j.availability ?? "unknown", duration: j.duration ?? null, height: j.height ?? null };
console.log(`[fetch-video] ${about.site} ${about.id}: "${about.title}" by ${about.uploader ?? "?"}, ${about.duration ?? "?"} s, availability: ${about.availability}`);
if (check) { console.log("[fetch-video] --check: nothing downloaded"); process.exit(0); }
if (["private", "needs_auth", "premium_only", "subscriber_only"].includes(about.availability)) fail(`refused: the video is ${about.availability}; ask the director to attach the file instead`, 4);
if (about.duration && about.duration > maxMin * 60) fail(`refused: ${about.duration} s is over --max-minutes ${maxMin}`, 4);

fs.mkdirSync(out, { recursive: true });
const name = `${site}-${id}`, file = path.join(out, `${name}.mp4`);
if (fs.existsSync(file)) fail(`${path.relative(root, file)} exists already`, 3);
const dl = spawnSync(ytdlp, [...base, "--no-part", "--no-mtime", "--restrict-filenames",
  "-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]",
  "--merge-output-format", "mp4", "--remux-video", "mp4", "-o", path.join(out, `${name}.%(ext)s`), "--", url], { encoding: "utf8", maxBuffer: 64 << 20 });
if (dl.status !== 0) fail(`download failed: ${(dl.stderr || dl.stdout || "").trim().split("\n").pop()}`);
if (!fs.existsSync(file)) fail(`yt-dlp finished but ${path.relative(root, file)} is missing (no MP4 at ≤ 720p?)`);
const source = { ...about, file: path.relative(root, file), bytes: fs.statSync(file).size, fetched: new Date().toISOString() };
fs.writeFileSync(path.join(out, `${name}.source.json`), JSON.stringify(source, null, 2) + "\n");
console.log(`[fetch-video] wrote ${source.file} (${(source.bytes / 1e6).toFixed(2)} MB) and ${path.relative(root, path.join(out, `${name}.source.json`))}`);
