// py.mjs — one of the kit's own Python scripts (ship/ship-images.py, capture/imgdiff.py) run with `python3 -I`: isolated,
// so neither the project folder nor the script's folder can put a module in its way; the user's own site-packages are
// added back (Pillow is installed there with `pip install --user`). Only scripts in kit/ship/ and kit/capture/ that are
// not Blender scripts run (those go through ship/blender.mjs), and every argument that names a file or folder must be
// inside the working directory (the project). Prints the script's output, then every file it wrote or removed under
// the folders it was given (ship-images.py works on ./assets in place). python3 is the first on PATH unless PK_PYTHON
// names another. The wrapper the Skills call so Python needs no permission card (D-098 Q-S4-10).
// usage: node kit/ship/py.mjs <script.py> [args…]
//   node kit/ship/py.mjs ship-images.py [--min-psnr 32] [--dry]        (in place on assets/textures and assets/ui)
//   node kit/ship/py.mjs ship-images.py --near-lossless [60] [--dry]
//   node kit/ship/py.mjs imgdiff.py before.png after.png [--noise before2.png] [--threshold 8] [--signed] [--sheet out.png]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const fail = (msg, code = 1) => { console.error(`py: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
const HERE = fs.realpathSync(import.meta.dirname);
const DIRS = [HERE, path.join(path.dirname(HERE), "capture")].filter((d) => fs.existsSync(d)).map((d) => fs.realpathSync(d));
const isBlender = (f) => /^import bpy/m.test(fs.readFileSync(f, "utf8"));
const scripts = DIRS.flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith(".py") && !isBlender(path.join(d, f))).map((f) => path.join(d, f)));
if (!argv.length || argv[0] === "--help" || argv[0] === "-h") {
  console.log(`usage: node kit/ship/py.mjs <script.py> [args…]\n  kit Python scripts: ${scripts.map((s) => path.basename(s)).join(", ")}`);
  process.exit(argv.length ? 0 : 2);
}
const [scriptArg, ...args] = argv;
const name = path.basename(scriptArg);
const matches = scripts.filter((s) => path.basename(s) === name);
const script = scriptArg.includes("/") ? (fs.existsSync(scriptArg) ? matches.find((s) => s === fs.realpathSync(scriptArg)) : undefined) : matches[0];
if (!script) fail(`refused: ${scriptArg} is not one of the kit's Python scripts in kit/ship/ or kit/capture/ (${scripts.map((s) => path.basename(s)).join(", ")}; Blender scripts: node kit/ship/blender.mjs)`, 3);

// every path among the arguments stays inside the project
const root = fs.realpathSync(process.cwd());
const real = (p) => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(fs.realpathSync(a), ...rest); };
const looksLikePath = (s) => !s.startsWith("-") && (s.includes("/") || /\.(png|jpe?g|webp|json|txt|csv|wav|mp3|glb)$/i.test(s) || fs.existsSync(s));
const paths = [];
for (const arg of args) {
  const a = /^--[\w-]+=/.test(arg) ? arg.slice(arg.indexOf("=") + 1) : arg; // --flag=value: the value
  if (!looksLikePath(a)) continue;
  const r = real(a);
  if (r === root || !r.startsWith(root + path.sep)) fail(`refused: ${a} is outside the project (${root})`, 3);
  if ([".git", ".studio", ".claude"].some((d) => r === path.join(root, d) || r.startsWith(path.join(root, d) + path.sep))) fail(`refused: ${a} is in a folder that belongs to the Studio`, 3);
  paths.push(r);
}

// what exists before, to report what the run wrote or removed: the folders named, and ./assets (in-place scripts)
const listFiles = (p) => { if (!fs.existsSync(p)) return []; const s = fs.statSync(p); if (s.isFile()) return [p]; if (!s.isDirectory()) return []; return fs.readdirSync(p).flatMap((f) => listFiles(path.join(p, f))); };
const watch = [...new Set([...paths.map((p) => (fs.existsSync(p) && fs.statSync(p).isDirectory() ? p : path.dirname(p))), path.join(root, "assets")])].filter((d) => d !== root);
const snap = () => new Map(watch.flatMap(listFiles).map((f) => [f, `${fs.statSync(f).size}:${fs.statSync(f).mtimeMs}`]));
const before = snap();

const py = process.env.PK_PYTHON ?? "python3";
const boot = "import runpy, site, sys; site.addsitedir(site.getusersitepackages()); sys.argv = sys.argv[1:]; runpy.run_path(sys.argv[0], run_name='__main__')";
const t0 = Date.now();
const r = spawnSync(py, ["-I", "-c", boot, script, ...args], { stdio: "inherit" });
if (r.error) fail(`${py} not found (${r.error.code}); set PK_PYTHON`);
const after = snap();
const wrote = [...after.keys()].filter((f) => before.get(f) !== after.get(f)).sort();
const removed = [...before.keys()].filter((f) => !after.has(f)).sort();
if (r.status !== 0) fail(`${name} failed (exit ${r.status}${r.signal ? `, ${r.signal}` : ""})`, 1);
console.log(`[py] ${name} done in ${((Date.now() - t0) / 1000).toFixed(1)} s; wrote ${wrote.length}, removed ${removed.length}`);
for (const f of wrote) console.log(`  wrote   ${path.relative(root, f)} (${fs.statSync(f).size} bytes)`);
for (const f of removed) console.log(`  removed ${path.relative(root, f)}`);
