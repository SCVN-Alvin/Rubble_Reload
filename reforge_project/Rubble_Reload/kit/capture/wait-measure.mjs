// wait-measure.mjs — round zero's one command for the Studio's measure of the packed file (D-217): the Studio builds and
// measures when a milestone's build step ends (size, requests, draws, the phone check in portrait and landscape, the
// rules) and writes evidence/<M>/measured.json; this waits until it says done or failed, then prints what to act on:
// the build's numbers, each side's start, errors, requests and fps with its still, the rules that fail. Never build or
// poll with sleep yourself.
// Exits 0 with the result (or with what to do when there is no measure), 3 when it is still running at the time limit.
// usage: node kit/capture/wait-measure.mjs evidence/<M>/measured.json [--timeout S (540)] [--every S (2)]
import fs from "node:fs";

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf(name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const timeout = Number(flag("--timeout", "540")) * 1000, every = Number(flag("--every", "2")) * 1000;
const [file] = argv;
if (!file) { console.error("usage: node kit/capture/wait-measure.mjs evidence/<M>/measured.json [--timeout S] [--every S]"); process.exit(2); }

const read = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mb = (b) => (typeof b === "number" ? `${(b / 1e6).toFixed(3)} MB` : "? MB");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function side(name, s) {
  if (!s) return `${name}: not measured`;
  if (!s.started) return `${name}: DID NOT START${s.errors?.length ? ` · ${plural(s.errors.length, "error")}: ${s.errors.join(" | ")}` : ""}`;
  const parts = [`started in ${s.firstFrameMs ?? "?"} ms`, typeof s.fps === "number" ? `${s.fps} fps (CPU ×4)` : null,
    s.errors?.length ? `${plural(s.errors.length, "error")}: ${s.errors.join(" | ")}` : "0 errors", `${plural(s.requests?.length ?? 0, "request")}`,
    s.still ? `still ${s.still}` : null, s.clip ? `clip ${s.clip}` : null].filter(Boolean);
  return `${name}: ${parts.join(" · ")}`;
}

function print(e) {
  const head = `[measure] ${e.status} · ${e.milestone ?? "?"} round ${e.round ?? "?"}`;
  if (e.status === "failed") { console.log(`${head}: ${e.error ?? "the build failed"}`); if (e.note) console.log(e.note); return; }
  const b = e.build ?? {};
  const draws = (b.draws ?? []).map((d) => `${d.view} ${d.total}/${d.baseline}${d.ok ? "" : " OVER"}`).join(", ");
  console.log(head);
  console.log(`build ${b.ok ? "passes" : "FAILS the budget"} · ${mb(b.bytes)} · ${plural(b.requests ?? 0, "request")}${draws ? ` · draws ${draws}` : ""}${b.notVerified?.length ? ` · not verified: ${b.notVerified.join(", ")}` : ""}`);
  if (e.phone?.error) console.log(`phone check: could not run (${e.phone.error})`);
  else if (e.phone) { console.log(side("portrait", e.phone.portrait)); console.log(side("landscape", e.phone.landscape)); }
  if (e.look) console.log(`look against the reference: portrait ${(e.look.portrait ?? []).join(", ") || "no flags"} · landscape ${(e.look.landscape ?? []).join(", ") || "no flags"}${e.look.note ? ` (${e.look.note})` : ""}`);
  if (e.rules?.counts) {
    const c = e.rules.counts;
    console.log(`rules: ${c.pass} pass · ${c.fail} fail · ${c.notChecked} not checked`);
    for (const f of e.rules.failing ?? []) console.log(`  FAIL ${f.id}: ${f.rule} (${f.observed})`);
  } else if (e.rules?.note) console.log(`rules: ${e.rules.note}`);
  console.log("Read the stills yourself (G-23); a failing rule, an error or a size problem is one of your findings.");
}

const t0 = Date.now();
let e = read();
if (!e) {
  console.log(`[measure] no measure from the Studio at ${file}: build and measure yourself (yarn build, then yarn --silent budget --json).`);
  process.exit(0);
}
while (e?.status === "running") {
  if (Date.now() - t0 >= timeout) { console.log(`[measure] still measuring after ${Math.round((Date.now() - t0) / 1000)} s: carry on with the rest of round zero and run this again later.`); process.exit(3); }
  await sleep(every);
  e = read() ?? e;
}
print(e);
