// network.test.mjs — a packed playable against each ad network's published rules (S8 gap 6, D-122): its size as one file
// and zipped, the calls each network needs in its code, and its behaviour in a mock MRAID container (it waits for
// `ready`, it pauses while not viewable). Fixtures stand in for packed files: one that waits and pauses, one that does
// neither; a big one for the size rows.
// usage: node --test kit/check/network.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const CHECK = path.join(import.meta.dirname, "network.mjs");
// a game that starts only after MRAID's ready and draws only while viewable, and hands the store to mraid.open
const GOOD = `<!doctype html><script>
let n = 0, on = false, seen = true;
window.pk = { frames: () => n };
const m = window.mraid;
const start = () => { on = true; (function f() { if (seen) n++; requestAnimationFrame(f); })(); };
if (m && m.getState() === "loading") m.addEventListener("ready", start); else start();
if (m) m.addEventListener("viewableChange", (v) => { seen = v; });
window.install = () => m ? m.open("https://apps.apple.com/app/id1") : window.open("x");
</script>`;
// a game that ignores the container
const BAD = `<!doctype html><script>let n = 0; window.pk = { frames: () => n }; (function f() { n++; requestAnimationFrame(f); })();</script>`;

const run = (html, extra = []) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-network-"));
  fs.writeFileSync(path.join(dir, "index.html"), html);
  try {
    const r = spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), path.join(dir, "out.json"), ...extra], { encoding: "utf8", timeout: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    return JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); } // tests clean up this Mac
};
const row = (out, net, check) => out.networks.find((n) => n.id === net).rows.find((r) => r.check === check);

test("a game that waits for ready and pauses while hidden passes MRAID's behaviour; Meta and Google need their own calls", () => {
  const out = run(GOOD);
  assert.equal(row(out, "unity", "waits for MRAID ready").status, "pass");
  assert.equal(row(out, "unity", "pauses while not viewable").status, "pass");
  assert.equal(row(out, "unity", "store through mraid.open").status, "pass");
  assert.equal(row(out, "unity", "size").status, "pass");
  assert.equal(row(out, "meta", "call-to-action through FbPlayableAd.onCTAClick").status, "fail");
  assert.equal(row(out, "google", "exit through ExitApi.exit").status, "fail");
  assert.ok(out.bytes > 0 && out.zipBytes > 0 && out.zipBytes < out.bytes);
});

test("a game that ignores the container fails MRAID's behaviour rows, with the reason", () => {
  const out = run(BAD);
  assert.equal(row(out, "unity", "waits for MRAID ready").status, "fail");
  assert.equal(row(out, "unity", "pauses while not viewable").status, "fail");
  assert.match(row(out, "unity", "pauses while not viewable").detail, /frames/);
});

test("Meta's 2 MB single-file limit, against its 5 MB zip", () => {
  const big = GOOD + `<!-- ${"x".repeat(2_200_000)} -->`;
  const out = run(big);
  assert.equal(row(out, "meta", "size").status, "fail");
  assert.match(row(out, "meta", "size").detail, /2 MB as one HTML file[\s\S]*zip/);
  assert.equal(row(out, "unity", "size").status, "pass");
});

// Will, 2026-11-10: a Release build is checked only for the networks it is released on (`--only=generic,meta`); the
// MRAID container run is skipped when none of them needs it
test("--only checks just the named networks, and skips the MRAID run when none needs it", () => {
  const two = run(GOOD, ["--only=generic,meta"]);
  assert.deepEqual(two.networks.map((n) => n.id), ["generic", "meta"]);
  assert.deepEqual(two.checked, ["generic", "meta"]);
  assert.equal(row(two, "generic", "waits for MRAID ready").status, "pass");
  const meta = run(GOOD, ["--only=meta"]);
  assert.deepEqual(meta.networks.map((n) => n.id), ["meta"]);
  assert.equal(meta.mraid, null);
  const all = run(GOOD);
  assert.equal(all.networks.length, 6);
});

// REQ-24 (Miko, 2026-11-26): the packer's minifier writes a size ending in zeros as 575e3, and a size reader taking only
// its digits got 575. budget.mjs reads it with packed.mjs since 535c4056; the network check read it the old way, so a
// Release build of that size crashed here ("lzma: bad distance"), and a code block it could not read would have said
// Meta's and Google's calls were missing.
const BUILD = path.join(import.meta.dirname, "../build");
const { base91Encode } = new Function(fs.readFileSync(path.join(BUILD, "base91.js"), "utf8") + "\nreturn { base91Encode };")();
/** pack.mjs's framing: uint32 LE output size, then the classic .lzma stream; size written as the minifier may */
const packed = (code, size = (z) => z.length.toExponential().replace("+", "")) => {
  const buf = Buffer.from(code);
  const xz = spawnSync("xz", ["--format=lzma", "--lzma1=preset=9e", "-c"], { input: buf });
  const z = Buffer.concat([Buffer.alloc(4), xz.stdout]); z.writeUInt32LE(buf.length, 0);
  return `<!doctype html><body><script id="pk-code" type="application/octet-stream">${base91Encode(z)}</script>\n<script>(()=>{const s={"pk-data":358194,"pk-raw":76e4,"pk-code":${size(z)}}})();</script></body>`;
};
const CALLS = Array.from({ length: 300 }, (_, k) => `const v${k} = ${(k * 7919) % 104729};`).join("\n") + "\nFbPlayableAd.onCTAClick(); ExitApi.exit();\n";

test("the calls are found in packed code whose size the minifier wrote with an exponent (575e3)", () => {
  const out = run(packed(CALLS), ["--only=meta,google"]);
  assert.equal(row(out, "meta", "call-to-action through FbPlayableAd.onCTAClick").status, "pass");
  assert.equal(row(out, "google", "exit through ExitApi.exit").status, "pass");
});

test("packed code that cannot be read leaves its calls not verified, with the reason, and never crashes", () => {
  const out = run(packed(CALLS, (z) => String(Math.floor(z.length / 1000))), ["--only=meta,google"]);
  for (const [net, check] of [["meta", "call-to-action through FbPlayableAd.onCTAClick"], ["google", "exit through ExitApi.exit"]]) {
    assert.equal(row(out, net, check).status, "not-verified");
    assert.match(row(out, net, check).detail, /could not be decoded/);
  }
});
