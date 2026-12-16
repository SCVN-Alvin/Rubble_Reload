// unity-map.mjs — a top-down plan of a Unity scene, drawn from unity-scene.mjs's reading (D-110: layout from measured
// plans, D-047): every object that shows where it stands, its footprint at its real size (each FBX's bounds measured
// once in Blender, built-in meshes and box colliders by their numbers), coloured by what it is; objects hidden at the
// start dashed (revealed later); a metre grid; the camera's view on the ground at the start, in portrait and in
// landscape. Also writes map.md: the key objects with their centre and footprint, for the layout table. The layout,
// not the look: the stills show the look. Nothing is written in the Unity repo.
// usage: node kit/ship/unity-map.mjs --scene <dir>/scene.json --repo <unity repo> --out <dir>
//          [--portrait <ortho size>] [--landscape <ortho size>] [--camera <name>] [--camera-euler <pitch,yaw>]
//          [--look <x,z>] [--title "…"]
//   --portrait / --landscape: the camera sizes the playable uses (Luna fields override the scene's); default the scene's,
//   and the plan says so: always pass the version's own sizes
//   --camera-euler / --look: the camera as the game sets it at runtime when the scene stores it otherwise
//   writes <out>/map.png (world axes) and map-view.png (turned so the camera looks up the page: the first frame upright),
//   their .svg, map.md and bounds.json (the FBX sizes, reused on the next run)
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { openPage } from "../capture/page.mjs";

const argv = process.argv.slice(2), flag = (n) => { const i = argv.indexOf(n); return i < 0 ? undefined : argv[i + 1]; };
const sceneFile = flag("--scene"), repo = flag("--repo"), out = flag("--out");
if (!sceneFile || !repo || !out) { console.error('usage: node kit/ship/unity-map.mjs --scene <scene.json> --repo <unity repo> --out <dir> [--portrait size] [--landscape size] [--camera name] [--title "…"]'); process.exit(2); }
const S = JSON.parse(fs.readFileSync(sceneFile, "utf8"));
fs.mkdirSync(out, { recursive: true });
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { maxBuffer: 1 << 30 });
const prefix = S.path.slice(0, S.path.indexOf("Assets/")); // the Unity project's folder in the repo
const r2 = (v) => Math.round(v * 100) / 100;

// ── what each object is ──
const ROLES = [
  ["character", /player|staff|worker|customer|cashier|bear|mammoth|\bminer\b|human|helmet/i, "#e84393"],
  ["vehicle", /crusher|bulldozer|drill|truck|\bcar\b|vehicle|excavator|loader|boat|hauler|tractor|mining ?machine/i, "#f5b301"],
  ["rock", /rock|cliff|stone_wall|sm_stone|boulder|mountain|potal/i, "#7a5c48"],
  ["water", /water|river|sea\b|ocean|\boil\b|lava/i, "#4fb6ff"],
  ["road", /road|asphalt/i, "#6b6b6b"],
  ["fence", /fence|barrier|wall|gate|door/i, "#c48a3a"],
  ["machine", /smelter|furnace|machine|counter|conveyor|rail|tower|turret|escalator|elevator|pump|rig|sign|moneybox|money|tray/i, "#9aa3ad"],
  ["pad", /pad|unlock|zone|node|upgrade|sell|buy|expand|foothold|parking|queue/i, "#3ec46d"],
  ["ore", /stone|silver|gold|iron|ruby|diamond|mineral|crystal|ore\b|block|scrap/i, "#3d7bd9"],
  ["ground", /ground|floor|plane|terrain|sand|base|under|cube/i, "#d9cbb6"],
];
const SKIP = /piece|particle|fx_|pfx|effect|shadow|arrow|notice|ui\b|canvas|camera|light/i;
// the object's own name and its files' names, never their folders (every path holds "BulldozerMaster")
// an object inside a Rock / Cliff / Boulder group is scenery, whatever its name says (D-230 review: Rush Attack's
// "BG/Deco/Rock/BigStone" was drawn as ore, Bulldozer Master's "stone" blocks being ore)
const SCENERY_GROUP = /(^|\/)(rocks?|cliffs?|boulders?|mountains?)(\/|$)/i;
const roleOf = (n) => { const t = `${n.name} ${n.prefab ? path.basename(n.prefab) : ""} ${n.meshName ?? ""} ${n.fbx ? path.basename(n.fbx) : ""}`; for (const [r, re] of ROLES) if (re.test(t)) return r === "ore" && SCENERY_GROUP.test(path.dirname(n.path ?? "")) ? "rock" : r; return "decor"; };
const colour = (r) => (r === "wall" ? "#c0392b" : r === "zone" ? "#2f9e44" : ROLES.find((x) => x[0] === r)?.[2] ?? "#b6b0a6");

// ── the objects, with their meshes ──
const nodes = [];
(function walk(list, parent, hidden) {
  for (const n of list) {
    const off = hidden || n.active === false;
    const mesh = n.comps.find((c) => c.mesh || c.skinned), box = n.comps.find((c) => c.box), sprite = n.comps.find((c) => c.sprite);
    const meshText = mesh ? String(mesh.mesh ?? mesh.skinned) : "";
    const m = /^model (.+)$/.exec(meshText) ?? /^(.+) in (Assets\/.+)$/.exec(meshText);
    const item = { ...n, name: String(n.name ?? ""), parent, off, meshText, fbx: m ? (m.length === 2 ? m[1] : m[2]) : null, meshName: m && m.length === 3 && m[1] !== "?" ? m[1] : null, builtin: /^built-in (\w+)/.exec(meshText)?.[1] ?? null, box: box?.box ?? null, sprite: !!sprite };
    nodes.push(item);
    walk(n.children ?? [], item, off);
  }
})(S.tree, null, false);

// ── each FBX's size, measured once in Blender (cached in bounds.json) ──
const boundsFile = path.join(out, "bounds.json");
let bounds = {};
try { bounds = JSON.parse(fs.readFileSync(boundsFile, "utf8")); } catch { /* first run */ }
const key = (f) => `${f}@${S.commit}`;
// a size measured before open sides were (D-114) is measured again
const wanted = [...new Set(nodes.filter((n) => n.fbx && !SKIP.test(n.name)).map((n) => n.fbx))].filter((f) => !bounds[key(f)] || (!bounds[key(f)].error && !bounds[key(f)].sides));
if (wanted.length) {
  const tmp = path.join(out, "fbx");
  fs.mkdirSync(tmp, { recursive: true });
  const local = [];
  wanted.forEach((f, i) => {
    try {
      const file = path.join(tmp, `${i}-${path.basename(f).replace(/[^\w.-]+/g, "_")}`);
      fs.writeFileSync(file, git("show", `${S.commit}:${prefix}${f}`));
      let scale = 1;
      try { scale = Number(/globalScale: ([\d.]+)/.exec(git("show", `${S.commit}:${prefix}${f}.meta`).toString())?.[1] ?? 1); } catch { /* no meta */ }
      local.push({ f, file, scale });
    } catch { bounds[key(f)] = { error: "not in the repo" }; }
  });
  const res = spawnSync("node", [path.join(import.meta.dirname, "blender.mjs"), "fbx-bounds.py", path.relative(process.cwd(), path.join(tmp, "bounds-raw.json")), ...local.map((x) => path.relative(process.cwd(), x.file))], { encoding: "utf8", maxBuffer: 1 << 28 });
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(tmp, "bounds-raw.json"), "utf8")); } catch { console.error(`unity-map: Blender measured nothing (${String(res.stderr || res.stdout).slice(-400)})`); }
  for (const x of local) {
    const b = raw[path.relative(process.cwd(), x.file)] ?? raw[x.file];
    bounds[key(x.f)] = b && !b.error ? { all: b.all.map((v) => v * x.scale), meshes: Object.fromEntries(Object.entries(b.meshes).map(([k, v]) => [k, v.map((u) => u * x.scale)])), sides: b.sides, meshSides: b.meshSides } : { error: b?.error ?? "not measured" };
  }
  fs.writeFileSync(boundsFile, JSON.stringify(bounds, null, 1));
  fs.rmSync(tmp, { recursive: true, force: true });
}

// ── footprints on the ground (x right, z up the page) ──
const BUILTIN = { Cube: [1, 1, 1], Plane: [10, 0, 10], Quad: [1, 1, 0], Sphere: [1, 1, 1], Cylinder: [1, 2, 1], Capsule: [1, 2, 1] };
const drawn = new Map(), shapes = [], untrusted = [];
/** the nearest ancestor already drawn, with the role it was drawn as */
// the mesh a node draws, inside its FBX: the scene's own name for it, or, when the scene leaves it unnamed (Unity 2022's
// empty internalIDToNameTable: XP Hero 041's Stone_A placed from a 30-stone Stone.fbx), the node's own name when the
// file has a mesh of that name; never the whole file's box for one stone (it drew 28 × 31 m blocks)
const meshOf = (n, b) => [n.meshName, String(n.name ?? "").replace(/\s*\(\d+\)$/, "")].find((m) => m && b.meshes?.[m]) ?? null;
const drawnAbove = (n) => { for (let p = n.parent; p; p = p.parent) if (drawn.has(p)) return drawn.get(p); return null; };
const underDrawn = (n) => drawnAbove(n) !== null;
for (const n of nodes) {
  if (SKIP.test(n.name) || n.comps.some((c) => c.particles || c.camera || c.light || c.ui)) continue;
  let size = null, from = "";
  if (n.fbx) { const b = bounds[key(n.fbx)]; const s = b && !b.error ? b.meshes?.[meshOf(n, b)] || b.all : null; if (s) { size = s; from = "mesh"; } }
  if (!size && n.builtin && BUILTIN[n.builtin]) { size = BUILTIN[n.builtin]; from = "built-in"; }
  if (!size && n.box) { size = n.box.size; from = n.comps.some((c) => c.renderer) ? "collider" : "collider only"; }
  if (!size && n.sprite) { size = [1, 0, 1]; from = "sprite"; }
  if (!size) continue;
  // a collider with nothing drawn on it (an invisible wall, a trigger zone): an outline of its own kind
  let own = /alert|trigger|detect|sensor/i.test(n.name) ? "zone" : roleOf(n), role = from === "collider only" && !["ore", "pad", "machine", "vehicle", "character", "zone"].includes(own) ? (/zone|area/i.test(n.name) ? "zone" : "wall") : own;
  // a vehicle or character is one shape: its parts (wheels, body, rig) are not drawn again
  const above = drawnAbove(n);
  if (above && (["vehicle", "character", "machine"].includes(above) || above === role)) continue;
  let w = Math.abs(size[0] * n.scale[0]), d = Math.abs(size[2] * n.scale[2]);
  // a flat thing turned upright (a quad or plane at pitch ±90) lies along its other axis
  if (Math.abs(Math.abs(n.rot[0]) - 90) < 1) d = Math.abs(size[1] * n.scale[1]);
  if (w < 0.05 && d < 0.05) continue;
  // a prop measured far larger than a play area: its file's units read differently from Unity's (006's FuelPump.fbx
  // came out 776 m wide): drawn small and listed as not trusted, never as a giant
  if (from === "mesh" && Math.max(w, d) > 60 && !["ground", "water", "road", "rock"].includes(role)) { untrusted.push(`${n.path}: ${r2(w)} × ${r2(d)} m from ${path.basename(n.fbx)}`); w = d = 2; from = "not trusted (drawn 2 × 2)"; }
  // a collider-only "pad" the size of a field is the area it watches, not a pad to step on
  if (from === "collider only" && role !== "wall" && Math.max(w, d) > 8) role = "zone"; // a field-sized collider is an area (004's PlayerHeightSync is not a character)
  // a collider inside something already drawn (a block's own hit box) is part of it
  if (from === "collider only" && underDrawn(n)) continue;
  // an outline (a zone, an invisible wall) never hides what stands inside it
  if (role !== "zone" && role !== "wall") drawn.set(n, role);
  const b = n.fbx ? bounds[key(n.fbx)] : null, sideInfo = b && !b.error ? b.meshSides?.[meshOf(n, b)] || b.sides : null;
  // a turned model's open side: only when it is turned about the vertical (a model laid on its side is not judged)
  const open = from === "mesh" && sideInfo && Math.abs(n.rot[0]) < 20 && Math.abs(n.rot[2]) < 20 ? sideInfo.open ?? [] : [];
  shapes.push({ n, role, open, w, d, yaw: n.rot[1], x: n.pos[0], z: n.pos[2], y: n.pos[1], from });
}
// a small invisible wall standing on something drawn (a block's own collision box beside its model) is part of it
{
  const solid = shapes.filter((x) => x.role !== "wall" && x.role !== "zone");
  for (let i = shapes.length - 1; i >= 0; i--) {
    const x = shapes[i];
    if (x.role === "wall" && Math.max(x.w, x.d) < 6 && solid.some((o) => Math.hypot(o.x - x.x, o.z - x.z) < 1.5)) shapes.splice(i, 1);
  }
}
// ground, water and road by height (a river below the yard is drawn under it), then the rest by kind
const rank = { ground: 0, water: 0, road: 0, rock: 3, fence: 4, decor: 5, pad: 6, ore: 7, machine: 8, vehicle: 9, character: 10, zone: 11, wall: 12 };
shapes.sort((a, b) => rank[a.role] - rank[b.role] || a.y - b.y);

// ── the camera's view on the ground at the start ──
const cams = nodes.filter((n) => n.comps.some((c) => c.camera && c.camera.clear !== "depth"));
const cam = cams.find((n) => n.name === flag("--camera")) ?? cams.find((n) => /main/i.test(n.name)) ?? cams[0];
const views = [];
if (cam) {
  const c = cam.comps.find((x) => x.camera).camera;
  // the camera as the game turns it at runtime when the scene stores it otherwise (005's CameraHandler turns an unrotated
  // camera to 48°, 45° and follows the player): --camera-euler pitch,yaw[,roll] and --look x,z (the ground point the
  // first frame is centred on)
  if (flag("--camera-euler")) { const e = flag("--camera-euler").split(",").map(Number); cam.rot = [e[0], e[1], e[2] ?? 0]; }
  const [p, y] = cam.rot.map((v) => (v * Math.PI) / 180);
  const f = [Math.cos(p) * Math.sin(y), -Math.sin(p), Math.cos(p) * Math.cos(y)], r = [Math.cos(y), 0, -Math.sin(y)], u = [Math.sin(p) * Math.sin(y), Math.cos(p), Math.sin(p) * Math.cos(y)];
  // a camera looking nearly level shows no ground: a plan drawn from it would be a line (005's map was), so stop
  if (Math.abs(f[1]) < 0.2) { console.error(`unity-map: the camera ${cam.path} looks nearly level (rotation ${cam.rot.join(", ")}): the game turns it at runtime; pass --camera-euler <pitch,yaw> and --look <x,z> from the study (its camera script's values)`); process.exit(3); }
  if (flag("--look")) { const [lx, lz] = flag("--look").split(",").map(Number); cam.pos = [lx - f[0] * 50, -f[1] * 50, lz - f[2] * 50]; }
  const ground = (pt) => { const t = f[1] ? -pt[1] / f[1] : 0; return [pt[0] + f[0] * t, pt[2] + f[2] * t]; };
  for (const [name, aspect, size, given] of [["portrait", 9 / 16, +(flag("--portrait") ?? c.size), !!flag("--portrait")], ["landscape", 16 / 9, +(flag("--landscape") ?? c.size), !!flag("--landscape")]]) {
    if (!c.orthographic || !size) continue;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ground([0, 1, 2].map((i) => cam.pos[i] + r[i] * a * size * aspect + u[i] * b * size)));
    views.push({ name, size, given, corners });
  }
}

// ── which open sides the start camera looks into (it should be none in a released playable) ──
const camF = cam ? [Math.sin((cam.rot[1] * Math.PI) / 180), Math.cos((cam.rot[1] * Math.PI) / 180)] : null;
const LOCAL = { "+x": [1, 0], "-x": [-1, 0], "+z": [0, 1], "-z": [0, -1] };
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
// a model open on two opposite sides is a segment laid end to end (a fence run): its ends meet the next one, not a back
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };
/** an open back with another rock, fence or wall right behind it (a back-to-back pair, a wall against a cliff): the
 * hole is covered (004's walls stand in back-to-back pairs) */
function covered(s, side, n) {
  const depth = side.endsWith("z") ? s.d : s.w, width = side.endsWith("z") ? s.w : s.d, perp = [-n[1], n[0]];
  // flat ground under it covers nothing: only something standing up (a rock, a fence, a wall, decor)
  // and wide enough to hide it: at least 70 % of the opening's width, across it (a small boulder does not hide a cliff's back)
  // a twin turned the other way (a back-to-back pair, as the designers close a back) hides it from half its width
  const twin = (o) => o.open.length && Math.abs(wrap(o.yaw - s.yaw)) > 150;
  // a cliff face hung below the floor's edge has the raised ground itself behind it (002's walls under the 1F edge)
  if (s.y < -1 && shapes.some((o) => o.role === "ground" && o.y > s.y + 1 && (() => { const rx = o.x - s.x, rz = o.z - s.z, along = rx * n[0] + rz * n[1]; return along > 0 && along < depth / 2 + Math.max(o.w, o.d) / 2 + 3 && Math.abs(rx * perp[0] + rz * perp[1]) < Math.max(o.w, o.d) / 2 + width / 2; })())) return true;
  return shapes.some((o) => o !== s && ["rock", "fence", "decor"].includes(o.role) && Math.max(o.w, o.d) >= (twin(o) ? 0.5 : 0.7) * width && (() => { const rx = o.x - s.x, rz = o.z - s.z, along = rx * n[0] + rz * n[1], lat = Math.abs(rx * perp[0] + rz * perp[1]); return along > -0.5 && along < depth / 2 + 3 && lat < Math.max(o.w, o.d) / 2; })());
}
const centreOf = (poly) => [poly.reduce((a, c) => a + c[0], 0) / poly.length, poly.reduce((a, c) => a + c[1], 0) / poly.length];
const reach = shapes.filter((x) => ["ore", "pad", "machine", "vehicle", "character"].includes(x.role)).map((x) => [x.x, x.z]);
const seenWhilePlaying = (pt) => views.filter((v) => { const c = centreOf(v.corners); return reach.some((r) => inside([pt[0] - (r[0] - c[0]), pt[1] - (r[1] - c[1])], v.corners)); }).map((v) => v.name);
for (const s of shapes) {
  s.seen = [];
  s.ends = s.open.includes("+x") && s.open.includes("-x") ? ["+x", "-x"] : s.open.includes("+z") && s.open.includes("-z") ? ["+z", "-z"] : [];
  s.open = s.open.filter((x) => !s.ends.includes(x));
  const atStart = views.filter((v) => inside([s.x, s.z], v.corners)).map((v) => v.name);
  s.inView = atStart.length ? atStart : seenWhilePlaying([s.x, s.z]);
  if (!camF || !s.open.length) continue;
  const t = (s.yaw * Math.PI) / 180;
  for (const side of s.open) {
    const [dx, dz] = LOCAL[side], n = [dx * Math.cos(t) + dz * Math.sin(t), -dx * Math.sin(t) + dz * Math.cos(t)];
    // the side's outward normal pointing back at the camera: the camera looks into the opening
    if (n[0] * camF[0] + n[1] * camF[1] < -0.3 && !covered(s, side, n)) s.seen.push(side);
  }
}

// ── labels: the things a layout is planned around, once per object (a vehicle by its own name, not its wheels) ──
const ownerOf = (n) => { for (let p = n; p; p = p.parent) if (p.prefab && ["vehicle", "character", "machine"].includes(roleOf(p))) return p; return n; };
const labelled = [], placed = [];
for (const s of shapes) {
  if (!["pad", "machine", "vehicle", "character", "zone"].includes(s.role)) continue;
  const o = s.role === "zone" ? s.n : ownerOf(s.n), name = o.name.replace(/\s*\(\d+\)$/, "");
  if (/wheel|body|saw|trail|parts?\d*$|_l$|_r$/i.test(name)) continue;
  if (placed.some((p) => p.name === name && Math.hypot(p.x - o.pos[0], p.z - o.pos[2]) < 8)) continue;
  placed.push({ name, x: o.pos[0], z: o.pos[2] });
  labelled.push({ ...s, label: name, lx: o.pos[0], lz: o.pos[2], off: o.off || s.n.off });
}

// ── draw: in world axes (x right, z up), and turned so the camera looks up the page (the first frame upright) ──
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const camYaw = cam ? cam.rot[1] : 0;
const core = shapes.filter((s) => ["ground", "ore", "pad", "machine", "vehicle", "character", "road", "fence"].includes(s.role));
const pct = (a, q) => { const v = [...a].sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))]; };
async function render(file, turn, title) {
  // a world point in this drawing's axes: turned by -turn about the origin (turn 0: as the world)
  const t = (turn * Math.PI) / 180, P = (x, z) => [x * Math.cos(t) - z * Math.sin(t), x * Math.sin(t) + z * Math.cos(t)];
  const pts = [...core.map((c) => P(c.x, c.z)), ...views.flatMap((v) => v.corners.map((c) => P(c[0], c[1])))];
  let [x0, x1, z0, z1] = [pct(pts.map((p) => p[0]), 0.02), pct(pts.map((p) => p[0]), 0.98), pct(pts.map((p) => p[1]), 0.02), pct(pts.map((p) => p[1]), 0.98)];
  const padX = (x1 - x0) * 0.12 + 5, padZ = (z1 - z0) * 0.12 + 5;
  [x0, x1, z0, z1] = [x0 - padX, x1 + padX, z0 - padZ, z1 + padZ];
  const PX = Math.max(4, Math.min(16, 1600 / Math.max(x1 - x0, z1 - z0))), W = Math.round((x1 - x0) * PX), H = Math.round((z1 - z0) * PX);
  const sx = (u) => (u - x0) * PX, sy = (v) => (z1 - v) * PX, at = (x, z) => { const p = P(x, z); return [sx(p[0]), sy(p[1])]; };
  const svg = [`<rect width="${W}" height="${H}" fill="#f4f1ea"/>`];
  // the grid in world metres (turned with the drawing)
  const [gx0, gx1, gz0, gz1] = [Math.floor(Math.min(...core.map((c) => c.x)) / 10) * 10 - 60, Math.ceil(Math.max(...core.map((c) => c.x)) / 10) * 10 + 60, Math.floor(Math.min(...core.map((c) => c.z)) / 10) * 10 - 60, Math.ceil(Math.max(...core.map((c) => c.z)) / 10) * 10 + 60];
  for (let g = gx0; g <= gx1; g += 5) { const [a1, b1] = at(g, gz0), [a2, b2] = at(g, gz1); svg.push(`<line x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}" stroke="${g % 10 ? "#ebe6db" : "#d4cdbd"}"/>`); }
  for (let g = gz0; g <= gz1; g += 5) { const [a1, b1] = at(gx0, g), [a2, b2] = at(gx1, g); svg.push(`<line x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}" stroke="${g % 10 ? "#ebe6db" : "#d4cdbd"}"/>`); }
  for (const s of shapes) {
    const c = colour(s.role), [cx, cy] = at(s.x, s.z), outline = s.role === "wall" || s.role === "zone";
    const fill = outline ? "none" : c, op = s.n.off ? 0.12 : ["ground", "water", "road"].includes(s.role) ? 0.55 : 0.85;
    svg.push(`<rect x="${-s.w / 2 * PX}" y="${-s.d / 2 * PX}" width="${Math.max(1.5, s.w * PX)}" height="${Math.max(1.5, s.d * PX)}" fill="${fill}" fill-opacity="${op}" stroke="${outline || s.n.off ? c : "#00000033"}" stroke-width="${outline ? 1.4 : s.n.off ? 1.5 : 0.6}"${s.n.off || s.role === "zone" ? ' stroke-dasharray="4 3"' : ""} transform="translate(${cx} ${cy}) rotate(${s.yaw - turn})"/>`);
    // an open side (a back cut away): a thick dark edge on that side; red when the camera looks into it
    const hw = s.w / 2 * PX, hd = s.d / 2 * PX, EDGE = { "+x": [hw, -hd, hw, hd], "-x": [-hw, -hd, -hw, hd], "+z": [-hw, -hd, hw, -hd], "-z": [-hw, hd, hw, hd] };
    for (const side of s.open) { const e = EDGE[side]; if (e) svg.push(`<line x1="${e[0]}" y1="${e[1]}" x2="${e[2]}" y2="${e[3]}" stroke="${s.seen?.includes(side) && s.inView?.length ? "#e03131" : "#2b2118"}" stroke-width="3.5" transform="translate(${cx} ${cy}) rotate(${s.yaw - turn})"/>`); }
  }
  for (const v of views) { const q = v.corners.map((c) => at(c[0], c[1])), col = v.name === "portrait" ? "#d6336c" : "#7048e8"; svg.push(`<polygon points="${q.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${col}" stroke-width="2.5" stroke-dasharray="${v.name === "portrait" ? "" : "8 5"}"/><text x="${Math.min(...q.map((p) => p[0])) + 4}" y="${Math.min(...q.map((p) => p[1])) + 14}" font-size="12" font-weight="600" fill="${col}">first frame · ${v.name} (size ${v.size})</text>`); }
  for (const l of labelled) { const [cx, cy] = at(l.lx, l.lz); svg.push(`<text x="${cx + 4}" y="${cy - 4}" font-size="11" fill="#222" stroke="#f4f1ea" stroke-width="3" paint-order="stroke"${l.off ? ' font-style="italic"' : ""}>${esc(l.label)}${l.off ? " (later)" : ""}</text>`); }
  // the world's axes, so a turned plan still says which way x and z run
  const [ox, oy] = [W - 70, 70], ax = (dx, dz) => { const p = P(dx, dz); return [ox + p[0] * 40, oy - p[1] * 40]; };
  svg.push(`<g font-size="11" font-weight="600">${[["x", 1, 0], ["z", 0, 1]].map(([n, dx, dz]) => { const [x2, y2] = ax(dx, dz); return `<line x1="${ox}" y1="${oy}" x2="${x2}" y2="${y2}" stroke="#222" stroke-width="2"/><text x="${x2 + 3}" y="${y2 + 4}">${n}</text>`; }).join("")}</g>`);
  const legend = [...ROLES.map(([r]) => r), "decor", "wall", "zone"], rows = Math.ceil(legend.length / 4);
  svg.push(`<g transform="translate(10 ${H - 26 - 16 * rows})"><rect x="-6" y="-14" width="440" height="${16 * rows + 32}" fill="#ffffffd9"/>${legend.map((r, i) => `<rect x="${(i % 4) * 108}" y="${Math.floor(i / 4) * 16 - 9}" width="10" height="10" fill="${r === "wall" || r === "zone" ? "none" : colour(r)}" stroke="${colour(r)}"/><text x="${(i % 4) * 108 + 14}" y="${Math.floor(i / 4) * 16}" font-size="11">${r === "wall" ? "wall (invisible)" : r === "zone" ? "trigger zone" : r}</text>`).join("")}<line x1="0" y1="${16 * rows + 6}" x2="${10 * PX}" y2="${16 * rows + 6}" stroke="#222" stroke-width="2"/><text x="${10 * PX + 6}" y="${16 * rows + 10}" font-size="11">10 m · dashed: later · thick edge: open side (red: the camera looks into it)</text></g>`);
  const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 28}" font-family="-apple-system, Helvetica, Arial, sans-serif"><rect width="${W}" height="28" fill="#16191d"/><text x="10" y="19" font-size="14" font-weight="600" fill="#e8eaed">${esc(title)}</text><g transform="translate(0 28)">${svg.join("")}</g></svg>`;
  fs.writeFileSync(path.join(out, file + ".svg"), doc);
  // drawn in a page that says its width: the capture page emulates a phone, which lays out a page with no viewport at 980 px
  // and shrank the plan to ~65 % of the picture with a blank band (D-230 review: Rush Attack's, Prison Life's plans)
  const holder = path.join(out, file + ".view.html");
  fs.writeFileSync(holder, `<!doctype html><meta name="viewport" content="width=${W}, initial-scale=1"><style>html,body{margin:0;background:#fff}img{display:block}</style><img src="${file}.svg" width="${W}" height="${H + 28}">`);
  const page = await openPage({ size: [W, H + 28], dpr: 1 });
  try { await page.nav(`file://${path.resolve(holder)}`, 400); await page.shot(path.join(out, file + ".png")); } finally { await page.close(); fs.rmSync(holder, { force: true }); }
  return [W, H + 28];
}
const title = flag("--title") ?? `${path.basename(S.path)} @ ${S.commit} · top-down plan`;
const size1 = await render("map", 0, `${title} · world axes (x right, z up)`);
const size2 = cam ? await render("map-view", camYaw, `${title} · turned to the camera (its view up the page)`) : null;

// ── map.md: the numbers behind the plan ──
const md = [`# Top-down plan · ${path.basename(S.path)} @ ${S.commit}`, "", `Drawn by kit/ship/unity-map.mjs from \`${path.relative(out, sceneFile)}\`. World positions in Unity's axes (x right, z forward = up the page), metres; footprints from each FBX's bounds measured in Blender, built-in meshes and box colliders; "later" = hidden at the start.`, ""];
for (const v of views) md.push(`- **First frame, ${v.name}** (orthographic size ${v.size}${v.given ? "" : ": the scene's own size, not the version's (pass --" + v.name + ")"}): the ground it shows runs x ${r2(Math.min(...v.corners.map((c) => c[0])))}…${r2(Math.max(...v.corners.map((c) => c[0])))}, z ${r2(Math.min(...v.corners.map((c) => c[1])))}…${r2(Math.max(...v.corners.map((c) => c[1])))} (corners ${v.corners.map((c) => `(${r2(c[0])}, ${r2(c[1])})`).join(" ")})`);
md.push("", "## Groups", "", "| Group | Role | Count | x from…to | z from…to | One object (w × d) |", "|---|---|---|---|---|---|");
const groups = new Map();
for (const s of shapes) { const k = `${s.n.parent?.path ?? ""}|${s.role}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
for (const [k, list] of [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, 40)) {
  const [g, role] = k.split("|"), ext = (f) => [r2(Math.min(...list.map(f))), r2(Math.max(...list.map(f)))].join("…");
  md.push(`| ${g || "(root)"} | ${role} | ${list.length}${list.some((s) => s.n.off) ? ` (${list.filter((s) => s.n.off).length} later)` : ""} | ${ext((s) => s.x)} | ${ext((s) => s.z)} | ${r2(list[0].w)} × ${r2(list[0].d)} |`);
}
md.push("", "## Labelled objects", "", "| Object | Role | Centre (x, z) | Footprint w × d | Turn | Size from |", "|---|---|---|---|---|---|");
for (const s of labelled) md.push(`| ${s.label} (${s.n.path})${s.off ? " (later)" : ""} | ${s.role} | ${r2(s.lx)}, ${r2(s.lz)} | ${r2(s.w)} × ${r2(s.d)} | ${r2(s.yaw)}° | ${s.from} |`);
const oneSided = shapes.filter((s) => (s.open.length || s.ends.length) && ["rock", "fence", "decor", "machine"].includes(s.role));
const bad = oneSided.filter((s) => s.seen.length && s.inView.length);
md.push("", "## One-sided models: keep their turn to the camera", "", `Models whose faces leave a side open: a back cut away (made to be seen from this camera only), or both ends open (a segment laid end to end with the next). Place them turned to the camera as the reference does (the "turn vs camera" column: the model's turn minus the camera's ${cam ? r2(cam.rot[1]) : "?"}°), never with an open back the camera looks into inside the frame, and end-to-end segments always meeting the next one; check every placement in the landscape stills too, where more of the map shows. ${oneSided.length} placed; ${bad.length} with an open back the camera looks into, in the first frame or when it follows the player near a pad, field, machine or vehicle${oneSided.filter((s) => s.seen.length && !s.inView.length).length ? ` (${oneSided.filter((s) => s.seen.length && !s.inView.length).length} more where the camera never goes)` : ""}.`, "", "| Object | Model | Turn | Turn vs camera | Open back | Ends open | In view (start, or while playing) | Camera looks into the back |", "|---|---|---|---|---|---|---|---|");
for (const s of [...oneSided].sort((a, b) => (b.seen.length && b.inView.length) - (a.seen.length && a.inView.length)).slice(0, 60)) md.push(`| ${s.n.path}${s.n.off ? " (later)" : ""} | ${path.basename(s.n.fbx)} | ${r2(s.yaw)}° | ${r2(wrap(s.yaw - (cam?.rot[1] ?? 0)))}° | ${s.open.join(", ") || "—"} | ${s.ends.join(", ") || "—"} | ${s.inView.join(", ") || "no"} | ${s.seen.length ? (s.inView.length ? `**yes: ${s.seen.join(", ")}**` : `yes, where the camera never goes`) : "no"} |`);
if (oneSided.length > 60) md.push(`| … ${oneSided.length - 60} more | | | | | |`);
const models = new Map();
for (const s of oneSided) { const k = path.basename(s.n.fbx); if (!models.has(k)) models.set(k, new Set()); models.get(k).add(Math.round(wrap(s.yaw - (cam?.rot[1] ?? 0)) / 15) * 15); }
md.push("", "By model, the turns vs the camera it is used at (nearest 15°): " + [...models].map(([k, v]) => `${k}: ${[...v].sort((a, b) => a - b).join("°, ")}°`).join(" · "));
md.push("", "## Largest footprints", "", "| Object | Role | w × d | Size from | Mesh |", "|---|---|---|---|---|");
for (const s of [...shapes].sort((a, b) => b.w * b.d - a.w * a.d).slice(0, 15)) md.push(`| ${s.n.path}${s.n.off ? " (later)" : ""} | ${s.role} | ${r2(s.w)} × ${r2(s.d)} | ${s.from} | ${s.n.meshText || "—"} |`);
if (untrusted.length) md.push("", `Sizes not trusted (the FBX's units read differently from Unity's; check them in the stills): ${untrusted.join("; ")}`);
const unmeasured = Object.entries(bounds).filter(([, b]) => b.error).map(([f, b]) => `${f.split("@")[0]} (${b.error})`);
if (unmeasured.length) md.push("", `Not measured (drawn from colliders or left out): ${unmeasured.join("; ")}`);
fs.writeFileSync(path.join(out, "map.md"), md.join("\n") + "\n");
console.log(`${path.join(out, "map.png")} (${size1.join("×")}) and map-view.png${size2 ? ` (${size2.join("×")})` : " (no camera)"}: ${shapes.length} objects (${Object.entries(Object.groupBy(shapes, (s) => s.role)).map(([r, l]) => `${l.length} ${r}`).join(", ")}), ${views.length} camera views; FBX sizes measured ${Object.values(bounds).filter((b) => !b.error).length}, not ${unmeasured.length}`);
