// open-sides.mjs — no open back faces the camera (D-114; S6: rocks made for another camera angle, their backs cut away,
// were placed in our view and showed the hole, "a lot of times"): every model the layout places is read from the
// project's .glb files, the sides its faces leave open are found (a side with under 8 % of the best covered side's face
// area), and each placement is turned into the world: an open back the camera looks into, on a model standing inside the
// first frame in portrait or landscape, or in that frame laid over any pad, field, machine or vehicle (the camera follows
// the player there), fails. A model open on two opposite sides is a segment laid end to end (a fence
// run): an open end the camera looks into fails unless another segment, or a model wide enough, meets it. A placement
// hidden at the start is judged as it appears (A-S6a-10). The camera is the game's own (A-S6a-10): the layout's
// render.camera.euler, the sizes in assets/config.json, the frames centred on the object it follows (the code's
// followPath / CAMERA_TARGET); every model the layout places must be read, or the check stops: a pass on models it
// never saw proves nothing. Nothing is changed. A heuristic over the layout, not proof: the review still looks.
// usage: node kit/check/open-sides.mjs [--layout assets/layout.json] [--models assets/models] [--config assets/config.json]
//          [--src src] [--follow <layout path>] [--camera-euler x,y,z] [--portrait <ortho size>] [--landscape <ortho size>]
//          [--json out.json]
//   exit 1 when an open back or end is in view; exit 2 when it cannot check (no models read, placed models missing, no
//   camera); the report lists every one-sided placement with its turn to the camera
import fs from "node:fs";
import path from "node:path";
import { args } from "../capture/page.mjs";
import { expandPrefabs } from "./prefabs.mjs";

const { opt } = args();
const layoutFile = opt.layout ?? "assets/layout.json", modelsDir = opt.models ?? "assets/models";
const layout = JSON.parse(fs.readFileSync(layoutFile, "utf8"));
// every node the game places, the ones inside prefab instances too (the review of 2026-11-27: a cliff placed through a
// prefab was never read): read below wherever the layout's nodes are
const nodes = expandPrefabs(layout);
const r2 = (v) => Math.round(v * 100) / 100;

// ── quaternions (x, y, z, w), Unity's axes as the layout uses them ──
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q, v) => { const [x, y, z, w] = q, [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz; return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const byPath = new Map(nodes.map((n) => [n.path, n]));
const world = new Map();
function worldOf(n) {
  if (world.has(n.path)) return world.get(n.path);
  const p = n.parent ? byPath.get(n.parent) : null, pw = p ? worldOf(p) : { pos: [0, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1], off: false };
  const lp = n.pos ?? [0, 0, 0], lq = n.rot ?? [0, 0, 0, 1], ls = n.scl ?? [1, 1, 1];
  const off = rot(pw.q, lp.map((v, i) => v * pw.s[i]));
  const w = { pos: pw.pos.map((v, i) => v + off[i]), q: qmul(pw.q, lq), s: pw.s.map((v, i) => v * ls[i]), off: pw.off || n.active === false };
  world.set(n.path, w);
  return w;
}

// ── the meshes' open sides, from the .glb files (KHR_mesh_quantization read as the kit ships it) ──
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function readGlb(file) {
  const b = fs.readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const read = (ai) => {
    const a = j.accessors[ai], bv = j.bufferViews[a.bufferView], n = COMPS[a.type], size = SIZE[a.componentType], stride = bv.byteStride || n * size, base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const get = { 5120: (o) => bin.readInt8(o), 5121: (o) => bin.readUInt8(o), 5122: (o) => bin.readInt16LE(o), 5123: (o) => bin.readUInt16LE(o), 5125: (o) => bin.readUInt32LE(o), 5126: (o) => bin.readFloatLE(o) }[a.componentType];
    const norm = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] ?? 1 : 1;
    const out = [];
    for (let i = 0; i < a.count; i++) { const v = []; for (let c = 0; c < n; c++) v.push(get(base + i * stride + c * size) / norm); out.push(n === 1 ? v[0] : v); }
    return out;
  };
  return { j, read };
}
const meshSides = new Map(), readNames = new Set();
const glbs = fs.existsSync(modelsDir) ? fs.readdirSync(modelsDir).filter((f) => f.endsWith(".glb")) : [];
for (const f of glbs) {
  const { j, read } = readGlb(path.join(modelsDir, f));
  for (const node of j.nodes ?? []) {
    if (node.mesh === undefined || !node.name || meshSides.has(node.name)) continue;
    readNames.add(node.name);
    // the node's own turn and scale (quantization's dequantize scale lives there) shape its faces' directions
    const q = node.rotation ?? [0, 0, 0, 1], s = node.scale ?? [1, 1, 1];
    const area = { "+x": 0, "-x": 0, "+z": 0, "-z": 0 }, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const pr of j.meshes[node.mesh].primitives) {
      if (pr.attributes?.POSITION === undefined || (pr.mode ?? 4) !== 4) continue;
      const P = read(pr.attributes.POSITION).map((p) => rot(q, p.map((v, i) => v * s[i])));
      for (const p of P) { lo[0] = Math.min(lo[0], p[0]); hi[0] = Math.max(hi[0], p[0]); lo[1] = Math.min(lo[1], p[2]); hi[1] = Math.max(hi[1], p[2]); }
      const I = pr.indices !== undefined ? read(pr.indices) : P.map((_, i) => i);
      for (let t = 0; t + 2 < I.length; t += 3) {
        const a = P[I[t]], b = P[I[t + 1]], c = P[I[t + 2]];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], len = Math.hypot(...n);
        if (!len) continue;
        // glTF is right-handed; the kit (Babylon, Unity's axes) mirrors x: Unity +x is glTF -x
        const nu = [-n[0] / len, n[1] / len, n[2] / len], ar = len / 2;
        if (nu[0] > 0.5) area["+x"] += ar; if (nu[0] < -0.5) area["-x"] += ar; if (nu[2] > 0.5) area["+z"] += ar; if (nu[2] < -0.5) area["-z"] += ar;
      }
    }
    const top = Math.max(...Object.values(area));
    if (!top) continue;
    const open = Object.keys(area).filter((k) => area[k] < 0.08 * top);
    meshSides.set(node.name, { open, file: f, w: hi[0] - lo[0], d: hi[1] - lo[1] });
  }
}

// ── coverage: a pass on models never read proves nothing (A-S6a-10: 0 meshes from 0 .glb said ok) ──
// the kit's own Unity primitives (world.ts: a flat Plane, a closed Cube) and skinned rigs (characters, never cut-away
// scenery) are not read from the models
const BUILT_IN = new Set(["Plane", "Cube"]);
const placedMeshes = [...new Set(nodes.filter((n) => n.mesh && !n.rig && !n.skinned && !BUILT_IN.has(n.mesh)).map((n) => n.mesh))];
const unread = placedMeshes.filter((m) => !readNames.has(m));
// a layout that places no model of its own (a 2D playable: sprites, the kit's Plane and Cube, characters) has nothing
// one-sided to judge: that is a pass, said as such, not "cannot check" (REQ-25, Luke, 2026-11-26: such a playable could
// never run the check). Unlike A-S6a-10's 0 meshes from 0 .glb, nothing placed went unread
if (!placedMeshes.length) {
  console.log(`[open-sides] ${layoutFile}: no model of its own placed (sprites, the kit's Plane and Cube, and characters only)`);
  console.log("[open-sides] ok: nothing one-sided to check");
  if (opt.json) { fs.mkdirSync(path.dirname(opt.json), { recursive: true }); fs.writeFileSync(opt.json, JSON.stringify({ layout: layoutFile, models: 0, rows: [], fails: 0 }, null, 1)); }
  process.exit(0);
}
if (!readNames.size) { console.error(`[open-sides] cannot check: no mesh read from ${glbs.length} .glb in ${modelsDir} (--models <folder>)`); process.exit(2); }
if (unread.length) { console.error(`[open-sides] cannot check: ${unread.length} of the ${placedMeshes.length} models the layout places are in no .glb in ${modelsDir}: ${unread.slice(0, 12).join(", ")}${unread.length > 12 ? ", …" : ""}`); process.exit(2); }

// ── the game's camera (A-S6a-10): its angle from the layout's render.camera.euler as GameCamera sets it, its sizes from
// the project's config, its frames centred on the object it follows ──
const DEG = Math.PI / 180;
const axisQ = (ax, deg) => { const h = (deg * DEG) / 2, q = [0, 0, 0, Math.cos(h)]; q[ax] = Math.sin(h); return q; };
const euler = opt["camera-euler"] ? String(opt["camera-euler"]).split(",").map(Number) : layout.render?.camera?.euler;
const camNode = nodes.find((n) => n.path === opt.camera) ?? nodes.find((n) => /main camera$/i.test(n.path)) ?? nodes.find((n) => /camera/i.test(n.path) && n.parent);
if (!euler && !camNode) { console.error("[open-sides] cannot check: no render.camera.euler and no camera in the layout (--camera-euler x,y,z)"); process.exit(2); }
// Unity's (and Babylon's) euler order: z, then x, then y
const camQ = euler ? qmul(qmul(axisQ(1, euler[1]), axisQ(0, euler[0])), axisQ(2, euler[2] ?? 0)) : worldOf(camNode).q;
const F = rot(camQ, [0, 0, 1]), R = rot(camQ, [1, 0, 0]), U = rot(camQ, [0, 1, 0]);
const camF = [F[0], F[2]].map((v) => v / Math.hypot(F[0], F[2]));
const ground = (p) => { const t = F[1] ? -p[1] / F[1] : 0; return [p[0] + F[0] * t, p[2] + F[2] * t]; };
let config = {};
try { config = JSON.parse(fs.readFileSync(opt.config ?? "assets/config.json", "utf8")); } catch { /* no config: --portrait / --landscape, else 13 */ }
// the object the camera follows, named in the code as the start call's followPath (or the kit's CAMERA_TARGET constant)
const srcDir = opt.src ?? "src";
const named = (() => { const out = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.ts$/.test(e.name)) { const t = fs.readFileSync(f, "utf8"); for (const m of t.matchAll(/(?:CAMERA_TARGET\s*=|followPath:)\s*"([^"]+)"/g)) out.push(m[1]); } } }; walk(srcDir); return out; })();
const followPath = opt.follow ?? named.find((p) => byPath.has(p)) ?? (byPath.has("Player/CameraTarget") ? "Player/CameraTarget" : null);
const centreAt = followPath ? worldOf(byPath.get(followPath)).pos : camNode ? worldOf(camNode).pos : [0, 0, 0];
const camSource = `${euler ? `euler ${euler.join(", ")}` : `the ${camNode.path} node`}, following ${followPath ?? (camNode ? `nothing named: the ${camNode.path} node's spot` : "the origin")}`;
const sizeOf = (key, flag) => +(opt[flag] ?? config[key] ?? opt.portrait ?? 13);
const views = [["portrait", 9 / 16, sizeOf("portraitDistance", "portrait")], ["landscape", 16 / 9, sizeOf("landscapeDistance", "landscape")]].map(([name, aspect, size]) => ({ name, size, corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ground([0, 1, 2].map((i) => centreAt[i] + R[i] * a * size * aspect + U[i] * b * size))) }));
const inside = (pt, poly) => { let c = false; for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) { const [xi, zi] = poly[i], [xk, zk] = poly[k]; if ((zi > pt[1]) !== (zk > pt[1]) && pt[0] < ((xk - xi) * (pt[1] - zi)) / (zk - zi) + xi) c = !c; } return c; };

// ── where the camera goes: it follows the player to every pad, field, machine and vehicle, so the first frame is laid
// over each of them (the start view alone passed Ore Grind's cliffs, which the player drives right up to) ──
const GAME = /pad|ore|block|stone(?!_wall)|gold|silver|iron|crystal|mineral|smelter|furnace|counter|sell|unlock|upgrade|node|zone|bulldozer|crusher|drill|truck|player|machine|field|queue/i;
const centre = (poly) => [poly.reduce((a, c) => a + c[0], 0) / poly.length, poly.reduce((a, c) => a + c[1], 0) / poly.length];
const reach = nodes.filter((n) => n.mesh && GAME.test(`${n.path} ${n.mesh}`) && !/wall|cliff|rock|fence|barrier|decor/i.test(n.path)).map((n) => { const w = worldOf(n); return [w.pos[0], w.pos[2]]; });
const seenWhilePlaying = (pt) => views.filter((v) => { const c = centre(v.corners); return reach.some((r) => inside([pt[0] - (r[0] - c[0]), pt[1] - (r[1] - c[1])], v.corners)); }).map((v) => v.name);

/** an open back with another placed model right behind it (a back-to-back pair, a wall against a cliff): covered */
// only something standing up covers a hole: flat ground under it does not (Ore Grind's cliffs stand on ground tiles)
const placed = nodes.filter((n) => n.mesh && !/ground|floor|plane|tile/i.test(`${n.path} ${n.mesh}`) && (meshSides.has(n.mesh) || /rock|cliff|wall|fence|barrier|stone/i.test(`${n.path} ${n.mesh}`))).map((n) => ({ n, w: worldOf(n) }));
const grounds = nodes.filter((n) => n.mesh && /ground|floor|plane|tile/i.test(`${n.path} ${n.mesh}`)).map((n) => ({ n, w: worldOf(n) }));
function covered(n, w, side, nb, sz) {
  const depth = side.endsWith("z") ? sz[1] : sz[0], width = side.endsWith("z") ? sz[0] : sz[1], perp = [-nb[1], nb[0]];
  // a cliff face hung below the floor's edge has the raised ground itself behind it (002's walls under the 1F edge)
  if (w.pos[1] < -1 && grounds.some((g) => { const rx = g.w.pos[0] - w.pos[0], rz = g.w.pos[2] - w.pos[2], along = rx * nb[0] + rz * nb[1]; return g.w.pos[1] > w.pos[1] + 1 && along > 0 && along < depth / 2 + 13 && Math.abs(rx * perp[0] + rz * perp[1]) < width / 2 + 10; })) return true;
  // and wide enough to hide it: at least 70 % of the opening's width, across it (a small boulder does not hide a cliff's back)
  return placed.some((o) => {
    if (o.n === n) return false;
    const m = meshSides.get(o.n.mesh), ow = m ? Math.max(m.w * Math.abs(o.w.s[0]), m.d * Math.abs(o.w.s[2])) : 0;
    // a twin turned the other way (a back-to-back pair, as the designers close a back) hides it from half its width
    const f1 = rot(w.q, [0, 0, 1]), f2 = rot(o.w.q, [0, 0, 1]), twin = m?.open.length && (f1[0] * f2[0] + f1[2] * f2[2]) / ((Math.hypot(f1[0], f1[2]) * Math.hypot(f2[0], f2[2])) || 1) < -0.85;
    if (ow < (twin ? 0.5 : 0.7) * width) return false;
    const rx = o.w.pos[0] - w.pos[0], rz = o.w.pos[2] - w.pos[2], along = rx * nb[0] + rz * nb[1], lat = Math.abs(rx * perp[0] + rz * perp[1]);
    return along > -0.5 && along < depth / 2 + 3 && lat < ow / 2;
  });
}

// ── every placement ──
const LOCAL = { "+x": [1, 0, 0], "-x": [-1, 0, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] };
const rows = [];
/** a segment's open end meets another segment's end (or another segment's side), within a tenth of its length */
const endPoint = (w, ms, s) => { const d = rot(w.q, LOCAL[s]), half = (s.endsWith("x") ? ms.w * Math.abs(w.s[0]) : ms.d * Math.abs(w.s[2])) / 2; return [w.pos[0] + d[0] * half, w.pos[2] + d[2] * half, half]; };
const segments = nodes.map((n) => ({ n, ms: n.mesh && meshSides.get(n.mesh) })).filter((x) => x.ms && ((x.ms.open.includes("+x") && x.ms.open.includes("-x")) || (x.ms.open.includes("+z") && x.ms.open.includes("-z")))).map((x) => ({ ...x, w: worldOf(x.n) }));
function meets(n, p) {
  const tol = Math.max(0.3, p[2] * 0.2);
  return segments.some((o) => o.n !== n && ["+x", "-x", "+z", "-z"].filter((s) => o.ms.open.includes(s)).some((s) => { const q = endPoint(o.w, o.ms, s); return Math.hypot(q[0] - p[0], q[1] - p[1]) < tol; }));
}
for (const n of nodes) {
  const ms = n.mesh && meshSides.get(n.mesh);
  if (!ms || !ms.open.length) continue;
  const w = worldOf(n), up = rot(w.q, [0, 1, 0]);
  if (up[1] < 0.9) continue; // laid on its side: not judged
  const ends = ms.open.includes("+x") && ms.open.includes("-x") ? ["+x", "-x"] : ms.open.includes("+z") && ms.open.includes("-z") ? ["+z", "-z"] : [];
  const back = ms.open.filter((s) => !ends.includes(s));
  const atStart = views.filter((v) => inside([w.pos[0], w.pos[2]], v.corners)).map((v) => v.name);
  const inView = atStart.length ? atStart : seenWhilePlaying([w.pos[0], w.pos[2]]);
  const sz = [ms.w * Math.abs(w.s[0]), ms.d * Math.abs(w.s[2])];
  const facing = (s) => { const d = rot(w.q, LOCAL[s]), h = Math.hypot(d[0], d[2]) || 1, nb = [d[0] / h, d[2] / h]; return nb[0] * camF[0] + nb[1] * camF[1] < -0.3 ? nb : null; };
  const seen = back.filter((s) => { const nb = facing(s); return nb && !covered(n, w, s, nb, sz); });
  // an open end the camera looks into shows its hole unless the next segment, or something wide enough, meets it
  const openEnds = ends.filter((s) => { const nb = facing(s); return nb && !meets(n, endPoint(w, ms, s)) && !covered(n, w, s, nb, [sz[1], sz[0]]); });
  const fwd = rot(w.q, [0, 0, 1]), turn = (Math.atan2(fwd[0], fwd[2]) - Math.atan2(camF[0], camF[1])) * 180 / Math.PI;
  rows.push({ path: n.path, mesh: n.mesh, file: ms.file, back, ends, inView, atStart: atStart.length > 0, seen, openEnds, turnVsCamera: r2(((((turn + 180) % 360) + 360) % 360) - 180), later: w.off });
}
// a placement hidden at the start (an unlock's reward, a reveal) is judged as it appears: it fails too (A-S6a-10)
const fails = rows.filter((r) => (r.seen.length || r.openEnds.length) && r.inView.length);
console.log(`[open-sides] ${layoutFile}: ${rows.length} one-sided placements (all ${placedMeshes.length} placed models read, from ${glbs.length} .glb); camera ${camSource}; first frames at size ${views.map((v) => v.size).join(" / ")}`);
const when = (r) => `${r.later ? "when it appears (hidden at the start)" : r.atStart ? "in the first frame" : "when the camera follows the player near it"} (${r.inView.join(" and ")})`;
for (const r of fails) {
  if (r.seen.length) console.log(`FAIL  ${r.path} (${r.mesh}, ${r.file}): its open back ${r.seen.join(", ")} faces the camera ${when(r)}; turn vs camera ${r.turnVsCamera}° (turn it as the reference places this model, or move it out of view)`);
  if (r.openEnds.length) console.log(`FAIL  ${r.path} (${r.mesh}, ${r.file}): its open end ${r.openEnds.join(", ")} faces the camera with no segment meeting it ${when(r)} (close the run, or end it out of view)`);
}
for (const r of rows.filter((x) => !fails.includes(x) && (x.seen.length || x.openEnds.length))) console.log(`note  ${r.path} (${r.mesh}): open ${[...r.seen, ...r.openEnds].join(", ")} faces the camera but no pad, field or machine brings the camera near it`);
console.log(fails.length ? `[open-sides] FAIL: ${fails.length} placement(s) with an open side in view` : `[open-sides] ok: no open back or end faces the camera in the first frames or near any of the ${reach.length} pads, fields, machines and vehicles`);
if (opt.json) { fs.mkdirSync(path.dirname(opt.json), { recursive: true }); fs.writeFileSync(opt.json, JSON.stringify({ layout: layoutFile, camera: camSource, follow: followPath, models: placedMeshes.length, views, rows, fails: fails.length }, null, 1)); }
process.exit(fails.length ? 1 : 0);
