// new-project.mjs — a new playable project from the kit's starter (S1, D-089; the Studio's Create calls it): the starter
// at the folder's root, a copy of the kit in kit/ (its commit in kit/KIT_COMMIT), the starter's paths to the kit (../)
// rewritten to kit/. Only the files Git lists (tracked, or new and not ignored) are copied: no node_modules, dist or
// caches. A Studio release's kit (KIT_COMMIT beside this file, no Git) holds only tracked files: all of them are copied.
// Three starter tools stay behind: the seed (it reads Experiment 003 in this repo and writes edit-check's scene),
// play-check (it checks the starter's own game) and edit-check (it checks the kit's edit mode on a copy of the starter,
// its own scene in tools/edit-check-scene, left behind too).
// usage: node packages/playable-kit/new-project.mjs <folder> [--name <package name>] [--title <the page's title>]
//   (no title: the name made readable, "pizza-ready" → "Pizza Ready"; the browser's tab shows it, not "Starter")
//   then in <folder>: yarn install (installs the kit's own tools too), yarn dev / build / budget
import fs from "node:fs";
import path from "node:path";
import { KIT, kitCommit, kitFiles as listKit, listed } from "./kitfiles.mjs";

const argv = process.argv.slice(2);
const dest = argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--name" && argv[i - 1] !== "--title");
if (!dest) { console.error("usage: node new-project.mjs <folder> [--name <package name>]"); process.exit(2); }
const out = path.resolve(dest);
const name = argv.includes("--name") ? argv[argv.indexOf("--name") + 1] : path.basename(out).toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
const title = argv.includes("--title") ? argv[argv.indexOf("--title") + 1] : titleOf(name);
if (fs.existsSync(out) && fs.readdirSync(out).length) { console.error(`new-project: ${out} exists and is not empty`); process.exit(3); }

/** a package name made readable: "pizza-ready_002" → "Pizza Ready 002" */
function titleOf(n) { return n.replace(/^@[^/]+\//, "").split(/[-_.\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") || "Playable"; }
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };

// the kit, without its starter
const kitFiles = listKit();
for (const f of kitFiles) copy(path.join(KIT, f), path.join(out, "kit", f));
const recorded = kitCommit(), commit = recorded.split(/\s/)[0], dirty = recorded !== commit;
fs.writeFileSync(path.join(out, "kit/KIT_COMMIT"), `${recorded}\n`);

// the starter, at the root
const SKIP = new Set(["tools/seed.mjs", "tools/play-check.mjs", "tools/edit-check.mjs", "tools/edit-check-parallel.mjs"]);
// (and edit-check's own scene, tools/edit-check-scene: the starter's earlier map it checks the edit mode on)
const starterFiles = listed("starter").map((f) => f.slice("starter/".length)).filter((f) => !SKIP.has(f) && !f.startsWith("tools/edit-check-scene/"));
for (const f of starterFiles) copy(path.join(KIT, "starter", f), path.join(out, f));

// its paths to the kit: ../ → kit/
const edit = (f, fn) => { const p = path.join(out, f), before = fs.readFileSync(p, "utf8"), after = fn(before); if (after === before) throw new Error(`new-project: nothing rewritten in ${f}`); fs.writeFileSync(p, after); };
edit("package.json", (s) => {
  const pkg = JSON.parse(s);
  pkg.name = name;
  pkg.description = "A playable made from the kit's starter (packages/playable-kit/new-project.mjs); the kit's copy is in kit/";
  for (const [k, v] of Object.entries(pkg.scripts)) pkg.scripts[k] = v.replaceAll("../build/", "kit/build/").replaceAll("../check/", "kit/check/");
  delete pkg.scripts.seed; delete pkg.scripts["play-check"]; delete pkg.scripts["edit-check"]; delete pkg.scripts["edit-check-par"];
  pkg.scripts.postinstall = "yarn --cwd kit install --frozen-lockfile";
  return JSON.stringify(pkg, null, 2) + "\n";
});
// the page's title: the project's own (the starter's says "Starter")
const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
edit("index.html", (s) => s.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`));
edit("vite.config.ts", (s) => s.replaceAll('from "../build/', 'from "./kit/build/'));
edit("tsconfig.json", (s) => s.replace('"../src/*"', '"./kit/src/*"').replace('"../src"', '"kit/src"'));
// nothing may still point out of the project
for (const f of ["package.json", "vite.config.ts", "tsconfig.json"]) if (/["'\s]\.\.\//.test(fs.readFileSync(path.join(out, f), "utf8"))) throw new Error(`new-project: ${f} still points outside the project`);

console.log(`[new-project] ${out}: ${starterFiles.length} starter files, ${kitFiles.length} kit files in kit/ (kit ${commit.slice(0, 7)}${dirty ? ", uncommitted kit changes" : ""}); next: cd there, yarn install, yarn dev`);
