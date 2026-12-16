// packed.mjs — the game code in a packed page (build/pack.mjs), read the way its boot script reads it (2026-11-26, Miko:
// Approve refused for a day, "the budget was not measured"). The boot script's sizes are minified: 575000 is written 575e3,
// which the page reads as a number; a reader taking only its digits got 575, decoded 575 bytes, and crashed before the
// budget printed its result. A size is read as a number here, and a page that cannot be decoded says so instead of
// throwing.
import fs from "node:fs";
import path from "node:path";

const BUILD = path.join(import.meta.dirname, "../build");
let decoders = null;
const load = () => (decoders ??= new Function(fs.readFileSync(path.join(BUILD, "base91.js"), "utf8") + "\n" + fs.readFileSync(path.join(BUILD, "lzma-decode.js"), "utf8") + "\nreturn { base91Decode, lzmaDecode };")());

/** a payload's byte size from the boot script's sizes ("pk-code":575e3 is 575000); null when the page has none */
export function packedSize(page, id) {
  const m = new RegExp(`"${id}":(\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)`).exec(page);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** the shipped game code, decoded as the boot script does; { code: "", error } when it cannot be */
export function packedCode(page) {
  const text = page.match(/<script id="pk-code" type="application\/octet-stream">([^<]*)<\/script>/)?.[1];
  const size = packedSize(page, "pk-code");
  if (!text || size == null) return { code: "", error: "no packed game code in the page" };
  // basE91 carries 13 or 14 bits per 2 characters: a size outside that range was misread (a truncated read decodes to
  // zeros without throwing, and the editor check would pass on nothing)
  const lo = Math.floor((text.length * 13) / 16) - 2, hi = Math.ceil((text.length * 14) / 16) + 2;
  if (size < lo || size > hi) return { code: "", error: `the packed game code could not be decoded: its size ${size} does not fit its ${text.length} characters` };
  try {
    const { base91Decode, lzmaDecode } = load();
    return { code: new TextDecoder().decode(lzmaDecode(base91Decode(text, size))) };
  } catch (e) {
    return { code: "", error: `the packed game code could not be decoded: ${String(e?.message ?? e).split("\n")[0]}` };
  }
}
