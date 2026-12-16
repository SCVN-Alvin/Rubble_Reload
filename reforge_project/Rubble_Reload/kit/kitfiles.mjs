// kitfiles.mjs — the kit's own files as a project copies them (new-project.mjs, update-project.mjs): those Git lists in
// this checkout (tracked, or new and not ignored), or every file of a Studio release's kit (KIT_COMMIT beside this file,
// no Git); never node_modules, .DS_Store or KIT_COMMIT. `kitFiles(".")` is the kit without its starter.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const KIT = import.meta.dirname;
// a Studio release's kit (V2) has no Git: it holds only the tracked files and names its commit in KIT_COMMIT; that file
// is the sign, never a Git lookup (a user's home folder may itself be a repository)
export const RELEASED = fs.existsSync(path.join(KIT, "KIT_COMMIT"));
const git = (...a) => execFileSync("git", ["-C", KIT, ...a], { encoding: "utf8" });
const walk = (dir) => {
  const out = [];
  const go = (rel) => { for (const e of fs.readdirSync(path.join(KIT, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.name === "node_modules" || e.name === ".DS_Store" || r === "KIT_COMMIT") continue;
    if (e.isDirectory()) go(r); else if (e.isFile()) out.push(r);
  } };
  go(dir === "." ? "" : dir);
  return out.sort();
};
/** the files under `dir` (kit-relative) a project copies */
export const listed = (dir) => RELEASED ? walk(dir) : git("ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", dir).split("\0").filter(Boolean)
  .filter((f) => fs.existsSync(path.join(KIT, f))); // a tracked file deleted in the working tree is not copied
/** the kit without its starter and its sample (packages/playable-kit/sample, a project for trying the editor): what goes
 * into a project's kit/ */
export const kitFiles = () => listed(".").filter((f) => !f.startsWith("starter/") && !f.startsWith("sample/"));
/** the kit's commit as a project's kit/KIT_COMMIT records it ("<hash>" or "<hash> (with uncommitted kit changes)") */
export function kitCommit() {
  const commit = RELEASED ? fs.readFileSync(path.join(KIT, "KIT_COMMIT"), "utf8").trim().split(/\s/)[0] : git("rev-parse", "HEAD").trim();
  const dirty = RELEASED ? false : git("status", "--porcelain", "--", ".").trim() !== "";
  return `${commit}${dirty ? " (with uncommitted kit changes)" : ""}`;
}
