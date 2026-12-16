// network.mjs — a packed playable against each ad network's published rules (S8 gap 6, D-122). The networks disagree
// (Meta rejects a single HTML file over 2 MB; Unity and AppLovin take 5 MB), so the kit checks each one apart:
//   size       the file as one HTML file, and zipped (Meta and Google take a zip)
//   calls      what the network needs in the code (the packed game code decoded as budget.mjs does): mraid.open for the
//              store on MRAID networks, FbPlayableAd.onCTAClick for Meta, ExitApi.exit for Google
//   behaviour  in a mock MRAID container (Unity, AppLovin): the game does not run before `ready`, and pauses while the
//              ad is not viewable (pk.frames() from the kit's test handle)
// Rows are pass / fail / not-verified (a rule found only in third-party sources, or one only the network's own preview
// tool can judge). The rules and their sources are in NETWORKS below, checked online on 2026-11-05.
// Writes <out.json>: { file, bytes, zipBytes, networks: [{ id, name, verdict, rows: [{ check, status, detail }] }] }.
// --only=<id,id> checks just those networks (a Release build checks the ones it goes to); the MRAID container run is
// skipped when none of them needs it (out.mraid is then null). out.checked lists the networks checked.
// usage: node network.mjs <index.html> <out.json> [--only=generic,meta]
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";
import { launchChrome } from "../capture/cdp.mjs";
import { packedCode } from "./packed.mjs";

const args = process.argv.slice(2);
const [html, outFile] = args.filter((a) => !a.startsWith("--"));
const only = args.find((a) => a.startsWith("--only="))?.slice(7).split(",").map((x) => x.trim()).filter(Boolean) ?? null;
if (!html || !outFile) { console.error("usage: node network.mjs <index.html> <out.json> [--only=generic,meta]"); process.exit(2); }
const wanted = (id) => !only || only.includes(id);
const page = fs.readFileSync(html, "utf8");
const bytes = fs.statSync(html).size;
// a zip of the one file: deflate plus its headers (local, central directory, end record)
const zipBytes = zlib.deflateRawSync(Buffer.from(page), { level: 9 }).length + 30 + 46 + 22 + 2 * "index.html".length;
// the shipped game code, decoded the way the page's boot script does it (a kit build); the page itself otherwise.
// Read with packed.mjs, as budget.mjs does: the minifier writes a size of 575000 as 575e3 (REQ-24, Miko, 2026-11-26)
const isPacked = /<script id="pk-code" type="application\/octet-stream">/.test(page);
const { code, error: codeError } = isPacked ? packedCode(page) : { code: "", error: null };
const text = page + "\n" + code;
const has = (re) => re.test(text);
// a call the network needs, looked for in the code: when a packed page's code could not be read, its absence is unknown
const inCode = (found, pass, fail) => (found ? pass : codeError ? { status: "not-verified", detail: `${codeError}, so the call could not be looked for` } : fail);
const MB = (n) => `${(n / 1e6).toFixed(2)} MB`;

// the behaviour in a mock MRAID container: loading → (does it run?) → ready → hidden → (does it pause?)
async function mraidRun() {
  const chrome = await launchChrome("network.mjs");
  const p = await chrome.page();
  try {
    await p.send("Runtime.enable"); await p.send("Page.enable");
    await p.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      const ls = {}; let state = "loading", viewable = false;
      window.__mraid = { opened: [], fire(e, ...a) { (ls[e] || []).slice().forEach((f) => f(...a)); }, setState(s) { state = s; }, setViewable(v) { viewable = v; } };
      window.mraid = { getState: () => state, getVersion: () => "3.0", isViewable: () => viewable, addEventListener: (e, f) => { (ls[e] = ls[e] || []).push(f); }, removeEventListener: (e, f) => { ls[e] = (ls[e] || []).filter((x) => x !== f); }, open: (u) => window.__mraid.opened.push(u), close() {}, useCustomClose() {}, getPlacementType: () => "interstitial" };
    })();` });
    await p.send("Page.navigate", { url: pathToFileURL(path.resolve(html)).href });
    const frames = () => p.evaluate("(window.pk && typeof pk.frames === 'function') ? pk.frames() : -1").catch(() => -1);
    await new Promise((r) => setTimeout(r, 2500));
    const before = await frames();
    await p.evaluate("window.__mraid.setState('default'); window.__mraid.setViewable(true); window.__mraid.fire('ready'); window.__mraid.fire('viewableChange', true); 1");
    let after = before;
    for (let t = 0; t < 10000 && after <= Math.max(10, before + 10); t += 200) { await new Promise((r) => setTimeout(r, 200)); after = await frames(); }
    await p.evaluate("window.__mraid.setViewable(false); window.__mraid.fire('viewableChange', false); 1");
    await new Promise((r) => setTimeout(r, 400));
    const h0 = await frames(); await new Promise((r) => setTimeout(r, 1000)); const h1 = await frames();
    await p.evaluate("window.__mraid.setViewable(true); window.__mraid.fire('viewableChange', true); 1");
    await new Promise((r) => setTimeout(r, 800));
    const back = await frames();
    return { before, after, hidden: h1 - h0, resumed: back > h1 };
  } finally { await p.close(); chrome.close(); }
}
// the networks whose rows need the container run (Generic and Unity: waits for ready, pauses while not viewable)
const m = ["generic", "unity"].some(wanted) ? await mraidRun() : null;
const unrun = { status: "not-verified", detail: "the MRAID container run was not needed for the networks checked" };
const waits = !m ? unrun : m.before <= 0 ? { status: "pass", detail: "no frames before ready, then it runs" } : { status: "fail", detail: `${m.before} frames drawn before MRAID's ready (Unity: start only after ready and while viewable)` };
const started = !!m && m.after > Math.max(10, m.before + 10);
const pauses = !m ? unrun : !started ? { status: "fail", detail: "it did not run after ready" } : m.hidden <= 2 && m.resumed ? { status: "pass", detail: "frames stop while hidden and resume" } : { status: "fail", detail: `${m.hidden} frames drawn in 1 s while not viewable${m.resumed ? "" : "; did not resume"}` };
// found in the code only: the kit's install() hands the store to mraid.open; that the end card calls it is the review's
const mraidOpen = inCode(has(/mraid/) && has(/\.open\s*\(/), { status: "pass", detail: "the store hand-off (mraid.open) is in the code; that the end card's button calls it is checked in the review" }, { status: "fail", detail: "no mraid.open in the code" });
const size = (limit, what) => bytes <= limit ? { status: "pass", detail: `${MB(bytes)} of ${MB(limit)} ${what}` } : { status: "fail", detail: `${MB(bytes)}, over ${MB(limit)} ${what}` };

const ALL = [
  { id: "generic", name: "Generic (MRAID)", source: "D-051", rows: [
    { check: "size", ...size(3_500_000, "(our limit; target 3 MB)") },
    { check: "waits for MRAID ready", ...waits }, { check: "pauses while not viewable", ...pauses }, { check: "store through mraid.open", ...mraidOpen },
  ] },
  { id: "unity", name: "Unity Ads", source: "docs.unity.com/en-us/user-acquisition/creatives/specifications/playable", rows: [
    { check: "size", ...size(5_000_000, "as one inlined index.html") },
    { check: "waits for MRAID ready", ...waits }, { check: "pauses while not viewable", ...pauses }, { check: "store through mraid.open", ...mraidOpen },
    { check: "tested in Unity's Ad Testing app", status: "not-verified", detail: "Unity's own preview; a step before release" },
  ] },
  { id: "applovin", name: "AppLovin", source: "support.applovin.com · creatives best practices", rows: [
    { check: "size", ...size(5_000_000, "as one HTML file") },
    { check: "store through mraid.open", ...mraidOpen },
    { check: "MRAID version", status: "not-verified", detail: "AppLovin's pages say 2.0 and 3.0; tested in its Playable Preview" },
  ] },
  { id: "meta", name: "Meta (Facebook)", source: "developers.facebook.com/docs/app-ads/formats/playable-ad", rows: [
    { check: "size", ...(bytes <= 2_000_000 ? { status: "pass", detail: `${MB(bytes)} of 2 MB as one HTML file` } : { status: "fail", detail: `${MB(bytes)}, over 2 MB as one HTML file; zipped it would be ${MB(zipBytes)} of the 5 MB a zip may hold (Will's review Q2)` }) },
    { check: "call-to-action through FbPlayableAd.onCTAClick", ...inCode(has(/FbPlayableAd/) && has(/onCTAClick/), { status: "pass", detail: "found in the code" }, { status: "fail", detail: "not in the code: Meta needs a wrapper (window.pkNetwork.install calling FbPlayableAd.onCTAClick)" }) },
  ] },
  { id: "google", name: "Google Ads (HTML5)", source: "support.google.com/adwords/answer/7584219", rows: [
    { check: "exit through ExitApi.exit", ...inCode(has(/ExitApi/), { status: "pass", detail: "found in the code" }, { status: "fail", detail: "not in the code: Google needs exitapi.js and ExitApi.exit, uploaded as a zip" }) },
    { check: "Google's HTML5 validator", status: "not-verified", detail: "Google's own validator; a step before release" },
  ] },
  { id: "mintegral", name: "Mintegral", source: "third-party sources only", rows: [
    { check: "game-ended call and both store links", status: "not-verified", detail: "reported by third parties; Mintegral's preview tool judges it" },
  ] },
];
const NETWORKS = ALL.filter((n) => wanted(n.id));
for (const n of NETWORKS) n.verdict = n.rows.some((r) => r.status === "fail") ? "fail" : n.rows.some((r) => r.status === "not-verified") ? "not-verified" : "pass";
fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ file: html, at: new Date().toISOString(), bytes, zipBytes, mraid: m, checked: NETWORKS.map((n) => n.id), networks: NETWORKS }, null, 2) + "\n");
for (const n of NETWORKS) console.log(`[network] ${n.verdict.padEnd(12)} ${n.name}: ${n.rows.filter((r) => r.status !== "pass").map((r) => `${r.check} (${r.detail})`).join("; ") || "all checks pass"}`);
process.exit(0);
