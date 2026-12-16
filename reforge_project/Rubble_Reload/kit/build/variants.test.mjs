// variants.test.mjs — a variant (A/B test) is the approved playable with a few config values changed: the rules that read,
// check and apply one. usage: node --test kit/build/variants.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { wordsOf, VARIANT_ID, variantPath, readVariant, listVariants, variantProblems, applyVariant, variantText, slugOf, fileNameOf, kindOf, holds, valueProblem, valueWords, optionsOf, sameValue } from "./variants.mjs";

const spec = {
  hits: { label: "Hits per block", group: "Drill", min: 1, max: 5, step: 1 },
  speed: { label: "Drill speed", group: "Drill", min: 0.5, max: 3, step: 0.1, unit: "×" },
  intro: { label: "Intro fly-over", group: "Camera", min: 0, max: 1, step: 1, labels: ["Off", "On"] },
  maxFps: { label: "Max FPS", min: 30, max: 60, tune: false },
};
const config = { hits: 3, speed: 1, intro: 1, maxFps: 60, title: "Ore Grind" };

function project(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-variants-"));
  for (const [f, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), typeof v === "string" ? v : JSON.stringify(v, null, 1)); }
  return dir;
}

test("a variant's id is a short lowercase name, the file's name", () => {
  assert.ok(VARIANT_ID.test("fast-drill"));
  for (const bad of ["Fast", "main", "-x", "a/b", "../x", "", "x".repeat(49)]) assert.ok(!VARIANT_ID.test(bad), bad);
  assert.equal(variantPath("assets/config.json", "fast-drill"), "assets/variants/fast-drill.json");
  assert.throws(() => variantPath("assets/config.json", "../x"));
});

test("a name becomes an id: lowercase, words joined by dashes, never 'main'", () => {
  assert.equal(slugOf("Fast drill"), "fast-drill");
  assert.equal(slugOf("  Cheap   UPGRADE! "), "cheap-upgrade");
  assert.equal(slugOf("Main"), "main-2");
  assert.equal(slugOf("Fast drill", ["fast-drill"]), "fast-drill-2");
  assert.equal(slugOf("★★"), "variant");
});

test("listed in name order, each with its problems; a file that is not JSON is listed as broken, not dropped", () => {
  const dir = project({
    "assets/config.json": config, "assets/config.spec.json": spec,
    "assets/variants/fast-drill.json": { name: "Fast drill", tests: "a quicker first reward", values: { hits: 2, speed: 1.4 } },
    "assets/variants/broken.json": "{ not json",
    "assets/variants/Not An Id.json": { name: "x", values: {} },
  });
  try {
    const list = listVariants(dir);
    assert.deepEqual(list.map((v) => v.id), ["broken", "fast-drill"]);
    assert.equal(list[1].name, "Fast drill");
    assert.deepEqual(list[1].problems, []);
    assert.equal(list[0].problems[0].kind, "file");
    assert.equal(readVariant(dir, "fast-drill").values.hits, 2);
    assert.equal(readVariant(dir, "nope"), null);
    assert.equal(list[1].suggested, false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a value is checked against the settings list: a setting that is gone, one Tune does not offer, not a number, out of range", () => {
  const v = (values) => ({ id: "x", name: "X", values });
  assert.deepEqual(variantProblems(spec, config, v({ hits: 2 })), []);
  const kinds = (values) => variantProblems(spec, config, v(values)).map((p) => `${p.key}:${p.kind}`);
  assert.deepEqual(kinds({ introLength: 1.5 }), ["introLength:gone"]);
  assert.deepEqual(kinds({ maxFps: 30 }), ["maxFps:not-tunable"]);
  assert.deepEqual(kinds({ hits: "2" }), ["hits:not-number"]);
  assert.deepEqual(kinds({ hits: 9 }), ["hits:range"]);
  assert.deepEqual(kinds({ title: 1 }), ["title:gone"]); // in the config but not in the settings list
  const gone = variantProblems({ hits: spec.hits }, { speed: 1 }, v({ hits: 2 }));
  assert.equal(gone[0].kind, "gone"); // in the list but no longer a number in the config
  assert.match(variantProblems(spec, config, v({ hits: 9 }))[0].message, /Hits per block: 9 is outside 1 – 5/);
});

test("applying a variant changes only its values, on a copy", () => {
  const out = applyVariant(config, { values: { hits: 2, speed: 1.4 } });
  assert.deepEqual(out, { ...config, hits: 2, speed: 1.4 });
  assert.equal(config.hits, 3);
});

test("a variant's file: values equal to the config's are left out, keys in the settings list's order", () => {
  const t = variantText({ name: "Fast drill", tests: "a quicker first reward", values: { speed: 1.4, hits: 3, intro: 0 } }, spec, config);
  assert.deepEqual(JSON.parse(t), { name: "Fast drill", tests: "a quicker first reward", values: { speed: 1.4, intro: 0 } });
  assert.ok(t.endsWith("\n"));
  assert.equal(JSON.parse(variantText({ name: "S", suggested: true, values: { hits: 2 } }, spec, config)).suggested, true);
});

test("a shipped file's name follows the Luna concepts' pattern, with the variant and the network", () => {
  assert.equal(fileNameOf({ playable: "playable010_oregrind_261123", variant: "fast-drill", network: "applovin" }), "playable010_oregrind_261123_fastdrill_applovin.html");
  assert.equal(fileNameOf({ playable: "Ore Grind", variant: null, network: "generic" }), "oregrind_main_generic.html");
  assert.equal(fileNameOf({ playable: "oregrind_261123", variant: "main", network: null }), "oregrind_261123_main.html");
});

test("a setting with no label left is named in words", () => {
  assert.equal(wordsOf("introLength"), "Intro length");
  assert.equal(wordsOf("_Camera_UseIntro"), "Camera use intro");
  assert.match(variantProblems(spec, config, { values: { introLength: 1 } })[0].message, /^Intro length is no longer a setting/);
});

// REQ-67 (Kai, 2026-12-01): settings that are not numbers: On/Off, a choice, a colour
test("REQ-67: a setting's kind from its type, its options, or the config's value; each value checked and said in its kind's words", () => {
  const spec2 = {
    hard: { label: "Hard mode", type: "toggle" },
    mode: { label: "Upgrade path", type: "choice", options: ["drill", "truck"] },
    level: { label: "Level", options: [{ value: 1, label: "Easy" }, { value: 2, label: "Hard" }] },
    tint: { label: "Ore colour", type: "color" },
    shadows: { label: "Shadows" },
    sky: { label: "Sky" },
    hits: spec.hits,
  };
  const config2 = { hard: false, mode: "drill", level: 1, tint: "#C0C0C0", shadows: true, sky: "#88ccff", hits: 3 };
  assert.deepEqual(Object.keys(spec2).map((k) => kindOf(spec2[k], config2[k])), ["toggle", "choice", "choice", "color", "toggle", "color", "number"]);
  assert.deepEqual(optionsOf(spec2.level), [{ value: 1, label: "Easy" }, { value: 2, label: "Hard" }]);
  // the words each value is shown in
  assert.equal(valueWords(spec2.hard, false, true), "On");
  assert.equal(valueWords(spec2.level, 1, 2), "Hard");
  assert.equal(valueWords(spec2.tint, "#C0C0C0", "#FFAA00"), "#ffaa00");
  assert.equal(valueWords(spec.speed, 1, 1.4), "1.4 ×");
  // what fits
  assert.equal(valueProblem(spec2.hard, false, true), null);
  assert.equal(valueProblem(spec2.mode, "drill", "truck"), null);
  assert.equal(valueProblem(spec2.tint, "#C0C0C0", "#ffaa00"), null);
  assert.match(valueProblem(spec2.hard, false, 1).message, /Hard mode: 1 is not On or Off/);
  assert.match(valueProblem(spec2.mode, "drill", "boat").message, /Upgrade path: "boat" is not one of drill, truck/);
  assert.match(valueProblem(spec2.level, 1, "Hard").message, /Level: "Hard" is not one of Easy, Hard/);
  assert.match(valueProblem(spec2.tint, "#C0C0C0", "orange").message, /Ore colour: "orange" is not a colour \(#rrggbb\)/);
  // a variant of them; a setting whose config value changed kind is gone
  const v = (values) => ({ id: "x", name: "X", values });
  assert.deepEqual(variantProblems(spec2, config2, v({ hard: true, mode: "truck", level: 2, tint: "#ffaa00" })), []);
  assert.deepEqual(variantProblems(spec2, config2, v({ hard: "yes", tint: "#ffaa0" })).map((p) => `${p.key}:${p.kind}`), ["hard:value", "tint:value"]);
  assert.equal(holds(spec2.hard, "true"), false);
  assert.deepEqual(variantProblems(spec2, { ...config2, hard: 2 }, v({ hard: true })).map((p) => p.kind), ["gone"]);
  // a config keeping it as 0 / 1 takes 0 or 1, not true (the review of 2026-12-02)
  assert.deepEqual(variantProblems(spec2, { ...config2, hard: 1 }, v({ hard: true })).map((p) => p.kind), ["value"]);
  // numbers as before
  assert.deepEqual(variantProblems(spec2, config2, v({ hits: 9 })).map((p) => p.kind), ["range"]);
  // the file keeps them as the config holds them
  assert.deepEqual(JSON.parse(variantText({ name: "Hard", tests: "", values: { hard: true, mode: "drill", tint: "#ffaa00" } }, spec2, config2)).values, { hard: true, tint: "#ffaa00" });
});

// the review of 2026-12-02: an On/Off kept as 0 / 1 (the AI's rules said so before REQ-67) stays a number; a colour's hex in
// either case is the same colour
test("an On/Off kept as 0 / 1 stays 0 / 1; a colour in either case is the same", () => {
  const intro = { label: "Intro", type: "toggle" };
  assert.equal(kindOf(intro, 1), "toggle");
  assert.equal(holds(intro, 0), true);
  assert.equal(holds(intro, 2), false);
  assert.equal(valueWords(intro, 1, 0), "Off");
  assert.equal(valueWords(intro, 1, 1), "On");
  assert.equal(valueProblem(intro, 1, 0), null);
  assert.match(valueProblem(intro, 1, true).message, /Intro: true is not On or Off/);
  assert.match(valueProblem(intro, false, 1).message, /Intro: 1 is not On or Off/);
  assert.deepEqual(variantProblems({ intro }, { intro: 1 }, { values: { intro: 0 } }), []);
  assert.equal(sameValue("#C0C0C0", "#c0c0c0"), true);
  assert.equal(sameValue("#C0C0C0", "#c0c0c1"), false);
  assert.equal(sameValue("Yard", "yard"), false);
  const tint = { label: "Ore colour", type: "color" };
  assert.deepEqual(JSON.parse(variantText({ name: "Same", values: { tint: "#c0c0c0", intro: 0 } }, { tint, intro }, { tint: "#C0C0C0", intro: 1 })).values, { intro: 0 });
});

