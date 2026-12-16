// blender.mjs — one of the kit's Blender batch scripts (ship/fbx2glb.py, ship/fbx2glb-rig.py) run in background mode:
// `Blender -b --factory-startup --python-exit-code 1 --python <kit script> -- <args>` (the factory start-up: no user
// add-ons, so no Blender MCP server starts; a Python error fails the run). Only scripts in this folder run, and every
// argument that names a file or folder must be inside the working directory (the project): export the FBX into the
// project first (ship/unity-export.mjs). Prints the script's own report lines ("[fbx2glb] …"), then every file it wrote.
// Blender is /Applications/Blender.app/Contents/MacOS/Blender unless PK_BLENDER names another. The wrapper the Skills
// call so Blender needs no permission card (D-098 Q-S4-10).
// usage: node kit/ship/blender.mjs <script.py> [args…]
//   node kit/ship/blender.mjs fbx2glb.py tools/families-props.json references/unity/playable001 assets/models [family …]
//   node kit/ship/blender.mjs fbx2glb-rig.py assets/models/customer.glb Customer references/unity/Customer.fbx Walk=references/unity/Walking.fbx
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const fail = (msg, code = 1) => { console.error(`blender: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
const HERE = fs.realpathSync(import.meta.dirname);
const scripts = fs.readdirSync(HERE).filter((f) => f.endsWith(".py") && /^\s*import bpy|^import bpy/m.test(fs.readFileSync(path.join(HERE, f), "utf8")));
if (!argv.length || argv[0] === "--help" || argv[0] === "-h") {
  console.log(`usage: node kit/ship/blender.mjs <script.py> [args…]\n  kit Blender scripts: ${scripts.join(", ")}`);
  process.exit(argv.length ? 0 : 2);
}
const [scriptArg, ...args] = argv;
// the script: a kit Blender script in this folder, by name or by path
const name = path.basename(scriptArg), scriptPath = path.join(HERE, name);
const sameFile = !scriptArg.includes("/") || (fs.existsSync(scriptArg) && fs.realpathSync(scriptArg) === scriptPath);
if (!scripts.includes(name) || !sameFile) fail(`refused: ${scriptArg} is not one of the kit's Blender scripts in kit/ship/ (${scripts.join(", ")})`, 3);

// every path among the arguments stays inside the project ("name=path" clip arguments too)
const root = fs.realpathSync(process.cwd());
const real = (p) => { let a = path.resolve(p), rest = []; while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); } return path.join(fs.realpathSync(a), ...rest); };
const looksLikePath = (s) => s.includes("/") || /\.(fbx|glb|gltf|json|blend|png|jpe?g|webp|obj)$/i.test(s) || fs.existsSync(s);
const paths = [];
for (const a of args) {
  if (a.startsWith("-")) fail(`refused: ${a}: Blender options are set by this wrapper`, 2);
  const v = /^[^=/]+=(.+)$/.test(a) ? a.slice(a.indexOf("=") + 1) : a;
  if (!looksLikePath(v)) continue;
  const r = real(v);
  if (r === root || !r.startsWith(root + path.sep)) fail(`refused: ${v} is outside the project (${root})`, 3);
  if ([".git", ".studio", ".claude"].some((d) => r === path.join(root, d) || r.startsWith(path.join(root, d) + path.sep))) fail(`refused: ${v} is in a folder that belongs to the Studio`, 3);
  paths.push(r);
}

const bin = process.env.PK_BLENDER ?? "/Applications/Blender.app/Contents/MacOS/Blender";
if (!fs.existsSync(bin)) fail(`Blender not found at ${bin} (set PK_BLENDER)`);
// what exists before, to report what the run wrote
const listFiles = (p) => { if (!fs.existsSync(p)) return []; const s = fs.statSync(p); if (s.isFile()) return [p]; if (!s.isDirectory()) return []; return fs.readdirSync(p).flatMap((f) => { const q = path.join(p, f); return fs.statSync(q).isFile() ? [q] : []; }); };
const watch = [...new Set(paths.flatMap((p) => [p, path.dirname(p)]))];
const before = new Map(watch.flatMap(listFiles).map((f) => [f, fs.statSync(f).mtimeMs]));
const started = Date.now();
const child = spawn(bin, ["-b", "--factory-startup", "--python-exit-code", "1", "--python", scriptPath, "--", ...args], { stdio: ["ignore", "pipe", "pipe"] });
const tail = []; let versionLine = null;
const take = (buf) => {
  for (const line of buf.toString().split("\n")) {
    if (!line.trim()) continue;
    tail.push(line); if (tail.length > 40) tail.shift();
    if (!versionLine && /^Blender \d/.test(line)) versionLine = line.replace(/\s*\(.*$/, "");
    // the script's own lines and errors; Blender's import chatter stays out
    if (/^\[|REPORT|Error|Traceback|Exception|^\s+File "|warning/i.test(line)) console.log(line.length > 400 ? line.slice(0, 400) + " …" : line);
  }
};
child.stdout.on("data", take); child.stderr.on("data", take);
child.on("error", (e) => fail(`could not start Blender: ${e.message}`));
child.on("close", (code) => {
  const wrote = watch.flatMap(listFiles).filter((f) => (before.get(f) ?? 0) < fs.statSync(f).mtimeMs && fs.statSync(f).mtimeMs >= started - 1000);
  if (code !== 0) { console.error(`blender: ${path.basename(scriptPath)} failed (exit ${code}); last lines:\n  ${tail.slice(-12).join("\n  ")}`); process.exit(1); }
  const version = versionLine ?? "Blender";
  console.log(`[blender] ${path.basename(scriptPath)} done in ${((Date.now() - started) / 1000).toFixed(1)} s on ${version}; wrote ${wrote.length ? `${wrote.length} file(s):` : "nothing"}`);
  for (const f of [...new Set(wrote)].sort()) console.log(`  ${path.relative(root, f)} (${fs.statSync(f).size} bytes)`);
  if (!wrote.length) process.exit(1);
});
