// packed.test.mjs — the game code in a packed page, read the way its boot script reads it (2026-11-26, Miko: Approve
// refused for a day, "the budget was not measured"). The packer's minifier writes a size of 575000 as 575e3; the page reads
// it as a number, but the budget read "(\d+)" (575), decoded 575 bytes and crashed ("lzma: bad distance") before printing
// its result. About one build in a thousand, and for that build every time.
// usage: node --test packed.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { packedCode, packedSize } from "./packed.mjs";

const BUILD = path.join(import.meta.dirname, "../build");
const { base91Encode } = new Function(fs.readFileSync(path.join(BUILD, "base91.js"), "utf8") + "\nreturn { base91Encode };")();
/** the packer's framing (pack.mjs): uint32 LE output size, then the classic .lzma stream */
const lzma = (text) => { const buf = Buffer.from(text); const z = execFileSync("xz", ["--format=lzma", "--lzma1=preset=9e", "-c"], { input: buf }); const out = Buffer.alloc(4 + z.length); out.writeUInt32LE(buf.length, 0); z.copy(out, 4); return out; };
const page = (z, size) => `<html><body><script id="pk-code" type="application/octet-stream">${base91Encode(z)}</script>\n<script>(()=>{const w={"pk-data":358194,"pk-raw":759865,"pk-code":${size}},a=e=>1})();</script></body></html>`;

test("a size is read as the page reads it: 575e3 is 575000, not 575", () => {
  assert.equal(packedSize(page(Buffer.alloc(1), "575e3"), "pk-code"), 575000);
  assert.equal(packedSize(page(Buffer.alloc(1), "575000"), "pk-code"), 575000);
  assert.equal(packedSize(page(Buffer.alloc(1), "1.2e4"), "pk-code"), 12000);
  assert.equal(packedSize(page(Buffer.alloc(1), "575000"), "pk-data"), 358194);
  assert.equal(packedSize("<html></html>", "pk-code"), null);
});

test("the game code comes back whole, whichever way its size was written", () => {
  const text = "export const game = 1; // pk-edit is not here\n".repeat(200);
  const z = lzma(text);
  assert.equal(packedCode(page(z, String(z.length))).code, text);
  // the minifier's way, when the size ends in zeros: the same number
  const sci = z.length.toExponential().replace("+", "");
  assert.equal(packedCode(page(z, sci)).code, text);
});

test("a page whose code cannot be read says so, and never throws", () => {
  // Miko's case: a large code block read with a size cut short at its "e" (575 for 575e3)
  const z = lzma(Array.from({ length: 4000 }, (_, k) => `const v${k} = ${k * 7919 % 104729};`).join("\n"));
  const r = packedCode(page(z, String(Math.floor(z.length / 1000))));
  assert.equal(r.code, "");
  assert.match(r.error ?? "", /could not be decoded/);
  assert.deepEqual(packedCode("<html></html>"), { code: "", error: "no packed game code in the page" });
});
