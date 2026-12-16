// unity-export.mjs — one file out of a Unity project's Git history, read-only (D-035, D-041: export only assets; read
// scripts, scenes, prefabs, materials and settings to understand them): `git -C <repo> show <ref>:<path>` into the
// project, or `--list` a folder with `git ls-tree`. Nothing is checked out, fetched or written in the Unity repo. Prints
// the commit the ref resolved to and a provenance line ready for PLAN.md. When the Studio sets PK_UNITY_REPOS
// (colon-separated absolute paths: the Unity repos from its Settings), any other repo is refused. The wrapper the Skills
// call so reading another repo's history needs no permission card (D-098 Q-S4-10); it writes only inside the working
// directory (the project).
// `--ref disk` reads the repo's files as they are on disk instead of a commit (a member, 2026-11-26: the art team's edits
// not committed yet were only on the director's disk, and prefabs were copied into references/ by hand): still read only,
// inside the repo (never its .git, Unity's Library or Temp), and the provenance line says whether the file differs from
// the commit (modified, not committed / not in Git).
// usage: node kit/ship/unity-export.mjs --repo <path> --ref <branch|commit|disk> --path <file in repo> --out <file|dir/|->
//        node kit/ship/unity-export.mjs --repo <path> --ref <branch|commit> --list <dir in repo> [-r] [--grep <regex>]
//   --out dir/ (a trailing slash) keeps the file's own name; --out - prints a text file (a .meta, .mat, .prefab, .cs)
//   to the terminal instead (refused for binary files). A .fbx also needs its .meta (scale, axis conversion): export both.
//   --list: the folder's entries with their sizes (-r: the whole tree below it; --grep: only paths matching the regex)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const fail = (msg, code = 1) => { console.error(`unity-export: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
const USAGE = "usage: node kit/ship/unity-export.mjs --repo <path> --ref <branch|commit|disk> --path <file in repo> --out <file|dir/|->\n" +
  "       node kit/ship/unity-export.mjs --repo <path> --ref <branch|commit|disk> --list <dir in repo> [-r] [--grep <regex>]\n" +
  "  --ref disk: the files as they are on disk now (uncommitted edits included), read only";
if (!argv.length || argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); process.exit(argv.length ? 0 : 2); }
const valued = new Set(["--repo", "--ref", "--path", "--out", "--list", "--grep"]), switches = new Set(["-r"]);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (valued.has(a)) { if (argv[i + 1] === undefined) fail(`${a} needs a value`, 2); i++; continue; }
  if (switches.has(a)) continue;
  fail(`unexpected argument ${a}`, 2);
}
const flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
const repoArg = flag("--repo"), ref = flag("--ref"), file = flag("--path"), outArg = flag("--out"), list = flag("--list"), grep = flag("--grep");
if (!repoArg || !ref) fail("--repo and --ref are required", 2);
if (!!file === (list !== undefined)) fail("give either --path (with --out) or --list", 2);
if (file && !outArg) fail("--out is required with --path", 2);
if (/^-/.test(ref) || /\.\.|[\s~^:]/.test(ref.replace(/\^\{commit\}$/, ""))) fail(`refused: ${ref} is not a plain branch, tag or commit`, 2);

// the repo: an existing Git work tree, one of the Studio's Unity repos when it lists them
if (!fs.existsSync(repoArg)) fail(`${repoArg} does not exist`, 2);
const repo = fs.realpathSync(repoArg);
const allowed = (process.env.PK_UNITY_REPOS ?? "").split(":").filter(Boolean).map((p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } });
if (allowed.length && !allowed.some((a) => repo === a || repo.startsWith(a + path.sep))) fail(`refused: ${repoArg} is not one of the Unity repos the Studio lists (PK_UNITY_REPOS)`, 3);
const git = (args, opts = {}) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"], ...opts });
const DISK = ref === "disk";
let commit;
try { commit = git(["rev-parse", "--verify", "--quiet", `${DISK ? "HEAD" : ref}^{commit}`], { encoding: "utf8" }).trim(); }
catch { fail(`${ref} is not a branch, tag or commit in ${repoArg} (remote branches: origin/<name>)`, 2); }
const short = commit.slice(0, 9);
const top = fs.realpathSync(git(["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim()), repoName = path.basename(top);
/** a path of the repo on disk: inside the work tree (symlinks followed), never in .git or Unity's own caches */
const SKIP = new Set([".git", "Library", "Temp", "Logs", "obj", "UserSettings"]);
const onDisk = (rel) => {
  const abs = path.resolve(top, rel);
  let real; try { real = fs.realpathSync(abs); } catch { fail(`${rel} is not on disk in ${repoName}`, 2); }
  if (real !== top && !real.startsWith(top + path.sep)) fail(`refused: ${rel} is outside the repo`, 3);
  // .git and Unity's own caches (Library, Temp…: machine-made, never a source asset; the review of 2026-11-26)
  const cache = path.relative(top, real).split(path.sep).find((p) => SKIP.has(p));
  if (cache) fail(`refused: ${rel} is in the repo's ${cache} (${cache === ".git" ? "Git's own files" : "Unity's cache, made on each Mac"})`, 3);
  return real;
};
/** what the file on disk is against the commit (git status: modified, not in Git…); `rel` is from the repo's top, as
 * --path is, and Git reads a pathspec from the folder it runs in (--repo may be a folder inside: :(top)) */
// (--no-optional-locks: a plain `git status` refreshes the index and takes its lock, a write in the director's repo that
// can collide with Unity or their Git client; read only means none)
const diskState = (rel) => { try { const st = git(["--no-optional-locks", "status", "--porcelain", "--", `:(top)${rel}`], { encoding: "utf8" }).trim(); return !st ? "as committed" : st.startsWith("??") ? "not in Git" : "modified, not committed"; } catch { return "state unknown"; } };

if (list !== undefined && DISK) {
  // the folder as it is on disk (its files' sizes; -r the whole tree below it, Unity's caches and .git left out)
  const dir = list.replace(/\/+$/, ""), base = onDisk(dir || ".");
  let re = null;
  if (grep) { try { re = new RegExp(grep, "i"); } catch { fail(`--grep: not a regex: ${grep}`, 2); } }
  let n = 0;
  console.log(`[unity-export] ${repoName} on disk (HEAD @ ${short}): ${dir || "(root)"}`);
  const walk = (abs, rel) => {
    for (const e of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (SKIP.has(e.name)) continue;
      const p = rel ? `${rel}/${e.name}` : e.name, full = path.join(abs, e.name);
      if (e.isDirectory()) {
        if (!re || re.test(p)) { n++; console.log(`dir ${"".padStart(11)}  ${p}/`); }
        if (argv.includes("-r")) walk(full, p);
      } else if (e.isFile() && (!re || re.test(p))) { n++; console.log(`file ${String(fs.statSync(full).size).padStart(10)}  ${p}`); }
    }
  };
  walk(base, dir);
  console.log(`[unity-export] ${n} entries`);
  process.exit(n ? 0 : 1);
}

if (list !== undefined) {
  const dir = list.replace(/\/+$/, "");
  const args = ["ls-tree", "-l", ...(argv.includes("-r") ? ["-r"] : []), commit, "--", dir ? dir + "/" : "."];
  let rows;
  try { rows = git(args, { encoding: "utf8" }).split("\n").filter(Boolean); } catch (e) { fail(`could not list ${list}: ${String(e.stderr ?? e.message).trim()}`); }
  let re = null;
  if (grep) { try { re = new RegExp(grep, "i"); } catch { fail(`--grep: not a regex: ${grep}`, 2); } }
  let n = 0;
  console.log(`[unity-export] ${repoName} ${ref} @ ${short}: ${dir || "(root)"}`);
  for (const r of rows) {
    const m = /^\d+ (\w+) [0-9a-f]+\s+(-|\d+)\t(.*)$/.exec(r);
    if (!m) continue;
    const [, type, size, p] = m;
    if (re && !re.test(p)) continue;
    n++;
    console.log(`${type === "tree" ? "dir " : "file"} ${type === "tree" ? "".padStart(10) : String(size).padStart(10)}  ${p}${type === "tree" ? "/" : ""}`);
  }
  console.log(`[unity-export] ${n} entries`);
  process.exit(n ? 0 : 1);
}

let data, state = "";
if (DISK) { const real = onDisk(file); if (!fs.statSync(real).isFile()) fail(`${file} is a folder (list it with --list)`, 2); data = fs.readFileSync(real); state = diskState(file); }
else {
  try { data = git(["show", `${commit}:${file}`]); }
  catch (e) { fail(`${file} is not in ${ref} @ ${short}: ${String(e.stderr ?? e.message).trim().split("\n").pop()} (list the folder with --list)`, 2); }
}
if (data.subarray(0, 64).toString("latin1").startsWith("version https://git-lfs.github.com/spec/")) fail(`${file} is a Git LFS pointer in this repo, not the file; ask the director for the file`, 4);
const provenance = DISK
  ? `${path.basename(file)}: ${repoName} on disk (HEAD @ ${short}; this file ${state}) \`${file}\` (read-only by kit/ship/unity-export.mjs --ref disk)`
  : `${path.basename(file)}: ${repoName} \`${ref}\` @ ${short} \`${file}\` (exported read-only by kit/ship/unity-export.mjs)`;

if (outArg === "-") {
  if (data.includes(0)) fail(`${file} is binary; export it to a file with --out`, 2);
  process.stdout.write(data);
  if (data.length && data[data.length - 1] !== 10) process.stdout.write("\n");
  console.error(`[unity-export] printed ${file} (${data.length} bytes) from ${repoName} ${DISK ? `on disk (${state})` : ref} @ ${short}`);
  process.exit(0);
}

// the output stays inside the project: resolved, symlinks followed for the part that exists
const root = fs.realpathSync(process.cwd());
const real = (p) => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(fs.realpathSync(a), ...rest); };
const intoDir = /[\\/]$/.test(outArg) || (fs.existsSync(outArg) && fs.statSync(outArg).isDirectory());
const out = real(intoDir ? path.join(outArg, path.basename(file)) : outArg);
if (!out.startsWith(root + path.sep)) fail(`refused: ${outArg} is outside the project (${root})`, 3);
const within = (dir) => out === dir || out.startsWith(dir + path.sep);
if ([".git", ".studio", ".claude"].some((d) => within(path.join(root, d)))) fail(`refused: ${outArg} is in a folder that belongs to the Studio`, 3);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, data);
console.log(`[unity-export] wrote ${path.relative(root, out)} (${data.length} bytes) from ${repoName} ${DISK ? `on disk (${state}), HEAD` : ref} @ ${short}:${file}`);
console.log(`[unity-export] provenance: ${provenance}`);
