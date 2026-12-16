// update-project.test.mjs — a playable's copy of the kit brought up to this kit (Will, 2026-11-10, D-159), file by file
// against the kit as the playable first had it (its base): a file the playable never changed takes the kit's; one only the
// playable changed keeps the playable's; one both changed is merged, and where they changed the same lines it is a
// conflict the update refuses (the AI finishes it: --markers writes the marked file). Gate 2 (2026-11-10): its AI had
// added a camera zoom, sprite masks and a lifecycle handle inside its kit copy; replacing whole files broke its build.
// The base: the kit's own Git at the playable's KIT_COMMIT when it has it, else the playable's Git at the version that
// wrote kit/KIT_COMMIT (here: a made-up commit the kit does not know, so the playable's Git is the base).
// usage: node --test update-project.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const KIT = import.meta.dirname;
const node = (...a) => { const r = spawnSync(process.execPath, a, { encoding: "utf8", timeout: 60000 }); assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout.trimStart().startsWith("{") ? JSON.parse(r.stdout) : r.stdout; };
const git = (dir, ...a) => { const r = spawnSync("git", ["-C", dir, "-c", "user.name=T", "-c", "user.email=t@example.invalid", ...a], { encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
const kitText = (f) => fs.readFileSync(path.join(KIT, f), "utf8");

/** a playable from an older kit: its base version (as first copied), then its own changes on top */
function playable(t, base, after) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pk-update-")); t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, "p");
  node(path.join(KIT, "new-project.mjs"), dir);
  fs.writeFileSync(path.join(dir, "kit/KIT_COMMIT"), "a41f007000000000000000000000000000000000\n");
  for (const [f, text] of Object.entries(base)) text === null ? fs.rmSync(path.join(dir, "kit", f)) : fs.writeFileSync(path.join(dir, "kit", f), text);
  git(dir, "init", "-q", "-b", "main"); git(dir, "add", "-A"); git(dir, "commit", "-qm", "created");
  for (const [f, text] of Object.entries(after)) fs.writeFileSync(path.join(dir, "kit", f), text);
  git(dir, "add", "-A"); git(dir, "commit", "-qm", "the AI's own changes", "--allow-empty");
  return { tmp, dir };
}
const L = (s) => s.split("\n");

test("a file the playable never changed takes the kit's; one only it changed keeps its own; a missing one is added; its own files stay", (t) => {
  const audio = kitText("src/fx/audio.ts");
  const { tmp, dir } = playable(t, { "src/scene/start.ts": "// the kit as it was\n", "src/systems/lifecycle.ts": null }, { "src/fx/audio.ts": audio + "// the playable's own sound tweak\n", "src/own.ts": "// the playable's own\n" });
  const plan = node(path.join(KIT, "update-project.mjs"), dir);
  assert.equal(plan.from, "a41f007000000000000000000000000000000000");
  assert.equal(plan.base, "playable");
  assert.equal(plan.behind, true);
  assert.deepEqual(plan.updated, ["src/scene/start.ts"]);
  assert.deepEqual(plan.added, ["src/systems/lifecycle.ts"]);
  assert.deepEqual(plan.kept, ["src/fx/audio.ts"]);
  assert.deepEqual(plan.own, ["src/own.ts"]);
  // the kit's sample project (for trying the editor) never goes into a playable's copy, at creation or on an update
  assert.equal(fs.existsSync(path.join(dir, "kit/sample")), false);
  assert.equal([...plan.added, ...plan.updated].some((f) => f.startsWith("sample/") || f.startsWith("starter/")), false);
  assert.deepEqual(plan.conflicts, []);
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/scene/start.ts"), "utf8"), "// the kit as it was\n", "listing changes nothing");
  const keep = path.join(tmp, "before");
  const done = node(path.join(KIT, "update-project.mjs"), dir, "--apply", `--keep=${keep}`);
  assert.equal(done.applied, true);
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/scene/start.ts"), "utf8"), kitText("src/scene/start.ts"));
  assert.ok(fs.existsSync(path.join(dir, "kit/src/systems/lifecycle.ts")));
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/fx/audio.ts"), "utf8"), audio + "// the playable's own sound tweak\n");
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/own.ts"), "utf8"), "// the playable's own\n");
  assert.equal(fs.readFileSync(path.join(keep, "src/scene/start.ts"), "utf8"), "// the kit as it was\n");
  assert.equal(fs.readFileSync(path.join(dir, "kit/KIT_COMMIT"), "utf8").split(/\s/)[0], plan.to.split(/\s/)[0]);
});

test("a file both changed, on different lines, is merged: the kit's fix and the playable's feature both kept", (t) => {
  const cam = L(kitText("src/scene/camera.ts"));
  const base = ["// the kit's old first line", ...cam.slice(1)].join("\n");
  const ours = base.replace(/\n*$/, "\n// the playable's zoom\n");
  const { dir } = playable(t, { "src/scene/camera.ts": base }, { "src/scene/camera.ts": ours });
  const plan = node(path.join(KIT, "update-project.mjs"), dir);
  assert.deepEqual(plan.merged, ["src/scene/camera.ts"]);
  node(path.join(KIT, "update-project.mjs"), dir, "--apply");
  const now = fs.readFileSync(path.join(dir, "kit/src/scene/camera.ts"), "utf8");
  assert.equal(L(now)[0], cam[0], "the kit's change");
  assert.match(now, /\/\/ the playable's zoom\n$/, "the playable's change");
});

test("a file both changed on the same lines is a conflict: refused, nothing written; --markers writes it marked for the AI", (t) => {
  const { dir } = playable(t, { "src/scene/start.ts": "// the kit as it was\n" }, { "src/scene/start.ts": "// the playable's own start\n" });
  const plan = node(path.join(KIT, "update-project.mjs"), dir);
  assert.deepEqual(plan.conflicts, ["src/scene/start.ts"]);
  const refused = node(path.join(KIT, "update-project.mjs"), dir, "--apply");
  assert.equal(refused.applied, false);
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/scene/start.ts"), "utf8"), "// the playable's own start\n");
  assert.match(fs.readFileSync(path.join(dir, "kit/KIT_COMMIT"), "utf8"), /^a41f007/);
  const marked = node(path.join(KIT, "update-project.mjs"), dir, "--apply", "--markers");
  assert.equal(marked.applied, true);
  const text = fs.readFileSync(path.join(dir, "kit/src/scene/start.ts"), "utf8");
  assert.match(text, /<<<<<<< this playable\n\/\/ the playable's own start\n[\s\S]*=======\n[\s\S]*>>>>>>> the kit now/);
});

test("the kit's own Git is the base when it knows the playable's commit", (t) => {
  const head = spawnSync("git", ["-C", KIT, "rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
  const { dir } = playable(t, {}, {});
  fs.writeFileSync(path.join(dir, "kit/KIT_COMMIT"), `${head}\n`);
  assert.equal(node(path.join(KIT, "update-project.mjs"), dir).base, "kit");
});

test("src: the starter's lines as an older kit wrote them get timelines, the Audio Sources' sounds, the components' UI images and fonts, the screen UI's placement; listing changes nothing; a second run has none; a game without startProject is said, not changed", (t) => {
  const { dir } = playable(t, {}, {});
  const assetsOld = `export { modelsUrls, texturesUrls, envUrls, uiUrls } from "./assets.manifest";
export const animationFiles = import.meta.glob("../assets/animations/**/*.{anim,controller}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
`;
  const mainOld = `import { layout, materialDefs, effectsFile, modelsUrls, texturesUrls, envUrls, uiUrls } from "./assets";
void startProject({
  canvas, layout, materialDefs, config, effects: effectsFile,
  urls: { models: modelsUrls, textures: texturesUrls, env: envUrls["unity-sky"] },
});
`;
  const viteOld = `export default defineConfig(kitConfig({ port: 5200, editable: { layout: "assets/layout.json", config: "assets/config.json" } }));\n`;
  fs.writeFileSync(path.join(dir, "src/assets.ts"), assetsOld); fs.writeFileSync(path.join(dir, "src/main.ts"), mainOld); fs.writeFileSync(path.join(dir, "vite.config.ts"), viteOld);
  const plan = node(path.join(KIT, "update-project.mjs"), dir);
  assert.deepEqual(plan.src.patched.map((x) => x.file), ["src/assets.ts", "src/assets.ts", "src/assets.ts", "src/main.ts", "src/main.ts", "vite.config.ts"]);
  assert.deepEqual(plan.src.manual, []);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.ts"), "utf8"), mainOld, "listing changes nothing");
  node(path.join(KIT, "update-project.mjs"), dir, "--apply");
  const a = fs.readFileSync(path.join(dir, "src/assets.ts"), "utf8"), m = fs.readFileSync(path.join(dir, "src/main.ts"), "utf8");
  assert.match(a, /export \{ modelsUrls, texturesUrls, envUrls, uiUrls, audioUrls, fontsUrls \} from "\.\/assets\.manifest";/);
  assert.match(a, /\*\.\{anim,controller,timeline\}"/);
  assert.match(a, /export const screenUiFile = Object\.values\(import\.meta\.glob\("\.\.\/assets\/ui\.json"/);
  assert.match(m, /import \{ layout, materialDefs, effectsFile, modelsUrls, texturesUrls, envUrls, uiUrls, audioUrls, fontsUrls, screenUiFile \} from "\.\/assets";/);
  assert.match(m, /urls: \{ models: modelsUrls, textures: texturesUrls, env: envUrls\["unity-sky"\], audio: audioUrls, ui: uiUrls, fonts: fontsUrls \},/);
  assert.match(m, /void startProject\(\{\n  screenUi: screenUiFile,\n/);
  assert.match(fs.readFileSync(path.join(dir, "vite.config.ts"), "utf8"), /editable: \{ layout: "assets\/layout\.json", config: "assets\/config\.json", ui: "assets\/ui\.json" \}/);
  assert.deepEqual(node(path.join(KIT, "update-project.mjs"), dir).src.patched, [], "done once");
  // the starter as it is now needs nothing
  const fresh = playable(t, {}, {});
  assert.deepEqual(node(path.join(KIT, "update-project.mjs"), fresh.dir).src, { patched: [], manual: [] });
  // a game started by its own code (no startProject): said, not changed
  const own = playable(t, {}, {});
  fs.writeFileSync(path.join(own.dir, "src/main.ts"), "// its own start\n");
  const p2 = node(path.join(KIT, "update-project.mjs"), own.dir);
  assert.equal(p2.src.patched.length, 0); assert.match(p2.src.manual[0].what, /does not start through the kit's startProject/);
  node(path.join(KIT, "update-project.mjs"), own.dir, "--apply");
  assert.equal(fs.readFileSync(path.join(own.dir, "src/main.ts"), "utf8"), "// its own start\n");
});

// 2026-11-25 (Will: "Fix it in 0.5.19"): the AI runs the test tools from the playable's own kit/capture/, so the kit's
// quiet headless Chrome (Ryan's --mute-audio) never reached a playable made before it. --only=capture/ takes the kit's
// files under capture/ the playable never changed, adds the missing ones, and leaves everything else as it was: the rest
// of kit/, KIT_COMMIT (the whole kit is not updated), src/, a capture file the playable changed, a conflict elsewhere
test("--only=capture/: only the test tools the playable never changed are taken; nothing else moves", (t) => {
  const { dir } = playable(t,
    { "capture/chrome.mjs": "// the kit's older chrome.mjs, loud\n", "capture/cdp.mjs": "// the kit's older cdp.mjs\n", "capture/soundmap.mjs": null, "src/scene/start.ts": "// the kit as it was\n" },
    { "capture/cdp.mjs": "// the playable's own cdp.mjs\n", "src/scene/start.ts": "// the AI's own start\n" });
  const commit = fs.readFileSync(path.join(dir, "kit/KIT_COMMIT"), "utf8");
  const main = fs.readFileSync(path.join(dir, "src/main.ts"), "utf8");
  const look = node(path.join(KIT, "update-project.mjs"), dir, "--only=capture/");
  assert.deepEqual(look.updated, ["capture/chrome.mjs"]);
  assert.deepEqual(look.added, ["capture/soundmap.mjs"]);
  assert.deepEqual(look.kept, []);
  assert.deepEqual(look.conflicts, ["capture/cdp.mjs"]);
  assert.equal(look.applied, false);
  const done = node(path.join(KIT, "update-project.mjs"), dir, "--only=capture/", "--apply");
  assert.equal(done.applied, true);
  assert.deepEqual(done.wrote, ["capture/chrome.mjs", "capture/soundmap.mjs"]);
  assert.equal(fs.readFileSync(path.join(dir, "kit/capture/chrome.mjs"), "utf8"), kitText("capture/chrome.mjs"));
  assert.equal(fs.readFileSync(path.join(dir, "kit/capture/soundmap.mjs"), "utf8"), kitText("capture/soundmap.mjs"));
  assert.equal(fs.readFileSync(path.join(dir, "kit/capture/cdp.mjs"), "utf8"), "// the playable's own cdp.mjs\n");
  assert.equal(fs.readFileSync(path.join(dir, "kit/src/scene/start.ts"), "utf8"), "// the AI's own start\n");
  assert.equal(fs.readFileSync(path.join(dir, "kit/KIT_COMMIT"), "utf8"), commit);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.ts"), "utf8"), main);
  const again = node(path.join(KIT, "update-project.mjs"), dir, "--only=capture/", "--apply");
  assert.equal(again.applied, false);
  assert.deepEqual(again.wrote, []);
});

// the review of 2026-11-26 (finding 7): the budget's files too (Miko's kit copy misread a size written 575e3): --only
// takes several paths, each a folder (ending in /) or one file
test("--only takes several paths: the budget's two files, nothing else", (t) => {
  const { dir } = playable(t, { "check/budget.mjs": "// the kit's older budget.mjs\n", "check/packed.mjs": null, "capture/chrome.mjs": "// older chrome\n" }, {});
  const done = node(path.join(KIT, "update-project.mjs"), dir, "--only=check/budget.mjs,check/packed.mjs", "--apply");
  assert.deepEqual(done.wrote, ["check/budget.mjs", "check/packed.mjs"]);
  assert.equal(fs.readFileSync(path.join(dir, "kit/check/budget.mjs"), "utf8"), kitText("check/budget.mjs"));
  assert.equal(fs.readFileSync(path.join(dir, "kit/capture/chrome.mjs"), "utf8"), "// older chrome\n");
});
