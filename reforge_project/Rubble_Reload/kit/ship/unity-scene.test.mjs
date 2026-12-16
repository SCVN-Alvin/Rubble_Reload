// unity-scene.test.mjs — the scene reader against small Unity projects in Git (A-S6a-09): a scene's override on a
// prefab variant, and on a prefab nested in another, wins over the prefab's own value, as in Unity; an override the
// reader cannot place is reported, never dropped silently.
// usage: node --test kit/ship/unity-scene.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const G = { base: "1".repeat(32), variant: "2".repeat(32), outer: "3".repeat(32), scene: "4".repeat(32) };
// Unity names an object inside a placed prefab by the placement's id XOR the object's own id (63 bits)
const inside = (placement, object) => String((BigInt(placement) ^ BigInt(object)) & 0x7fffffffffffffffn);
const head = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n";
const base = `${head}--- !u!1 &100\nGameObject:\n  m_Component:\n  - component: {fileID: 101}\n  m_Name: Rock\n  m_IsActive: 1\n--- !u!4 &101\nTransform:\n  m_GameObject: {fileID: 100}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 1, y: 0, z: 0}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children: []\n  m_Father: {fileID: 0}\n`;
const instanceOf = (id, guid, mods, parent = 0) => `--- !u!1001 &${id}\nPrefabInstance:\n  m_Modification:\n    m_TransformParent: {fileID: ${parent}}\n    m_Modifications:\n${mods.map(([t, g, p, v]) => `    - target: {fileID: ${t}, guid: ${g}, type: 3}\n      propertyPath: ${p}\n      value: ${v}\n      objectReference: {fileID: 0}\n`).join("")}  m_SourcePrefab: {fileID: 100100000, guid: ${guid}, type: 3}\n`;

function project(files) {
  const repo = mkTemp(path.join(os.tmpdir(), "pk-scene-test-"));
  const P = "unity_project/Game/Assets/Test";
  for (const [name, [guid, text]] of Object.entries(files)) {
    fs.mkdirSync(path.join(repo, P), { recursive: true });
    fs.writeFileSync(path.join(repo, P, name), text);
    fs.writeFileSync(path.join(repo, P, name + ".meta"), `fileFormatVersion: 2\nguid: ${guid}\n`);
  }
  execFileSync("git", ["-C", repo, "init", "-q", "-b", "main"]);
  execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "fixture"]);
  return { repo, scene: `${P}/Scene.unity` };
}
function read(repo, scene) {
  const out = mkTemp(path.join(os.tmpdir(), "pk-scene-out-"));
  execFileSync("node", [path.join(HERE, "unity-scene.mjs"), "--repo", repo, "--ref", "main", "--path", scene, "--out", out]);
  return JSON.parse(fs.readFileSync(path.join(out, "scene.json"), "utf8"));
}
const find = (tree, name) => { for (const n of tree) { if (n.name === name) return n; const r = find(n.children, name); if (r) return r; } return null; };

test("a scene's override on a prefab variant wins over the variant's (Codex's case: 1 → 2 → 9)", () => {
  const variant = head + instanceOf(200, G.base, [["101", G.base, "m_LocalPosition.x", 2]]) + `--- !u!4 &${inside(200, 101)} stripped\nTransform:\n  m_CorrespondingSourceObject: {fileID: 101, guid: ${G.base}, type: 3}\n  m_PrefabInstance: {fileID: 200}\n`;
  const scene = head + instanceOf(300, G.variant, [[inside(200, 101), G.variant, "m_LocalPosition.x", 9]]);
  const { repo, scene: s } = project({ "Base.prefab": [G.base, base], "Variant.prefab": [G.variant, variant], "Scene.unity": [G.scene, scene] });
  const j = read(repo, s);
  assert.equal(find(j.tree, "Rock").pos[0], 9);
});

test("without a scene override the variant's own value stands", () => {
  const variant = head + instanceOf(200, G.base, [["101", G.base, "m_LocalPosition.x", 2]]);
  const scene = head + instanceOf(300, G.variant, []);
  const { repo, scene: s } = project({ "Base.prefab": [G.base, base], "Variant.prefab": [G.variant, variant], "Scene.unity": [G.scene, scene] });
  assert.equal(find(read(repo, s).tree, "Rock").pos[0], 2);
});

test("a scene's override on a prefab nested in another prefab wins too", () => {
  const outer = `${head}--- !u!1 &500\nGameObject:\n  m_Component:\n  - component: {fileID: 501}\n  m_Name: Cliff\n  m_IsActive: 1\n--- !u!4 &501\nTransform:\n  m_GameObject: {fileID: 500}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 0, y: 0, z: 0}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children:\n  - {fileID: ${inside(600, 101)}}\n  m_Father: {fileID: 0}\n` + instanceOf(600, G.base, [["101", G.base, "m_LocalPosition.x", 4]], 501) + `--- !u!4 &${inside(600, 101)} stripped\nTransform:\n  m_CorrespondingSourceObject: {fileID: 101, guid: ${G.base}, type: 3}\n  m_PrefabInstance: {fileID: 600}\n`;
  const scene = head + instanceOf(700, G.outer, [[inside(600, 101), G.outer, "m_LocalPosition.x", 7]]);
  const { repo, scene: s } = project({ "Base.prefab": [G.base, base], "Outer.prefab": [G.outer, outer], "Scene.unity": [G.scene, scene] });
  assert.equal(find(read(repo, s).tree, "Rock").pos[0], 7);
});

test("an override the reader cannot place is reported in the warnings", () => {
  const variant = head + instanceOf(200, G.base, []);
  const scene = head + instanceOf(300, G.variant, [["123456789", G.variant, "m_LocalPosition.x", 9]]);
  const { repo, scene: s } = project({ "Base.prefab": [G.base, base], "Variant.prefab": [G.variant, variant], "Scene.unity": [G.scene, scene] });
  const j = read(repo, s);
  assert.ok(j.warnings.some((w) => /override/.test(w)), JSON.stringify(j.warnings));
});

test("a long value Unity wraps onto the next line does not cut the placement short (006's UnlockZones read as missing)", () => {
  const wrapped = `--- !u!1001 &300\nPrefabInstance:\n  m_Modification:\n    m_TransformParent: {fileID: 0}\n    m_Modifications:\n    - target: {fileID: 101, guid: ${G.base}, type: 3}\n      propertyPath: m_Name\n      value: Supercent.BulldozerMaster.Playable006.Scripts.Managers.OnboardingManager,\n        Assembly-CSharp\n      objectReference: {fileID: 0}\n    - target: {fileID: 101, guid: ${G.base}, type: 3}\n      propertyPath: m_LocalPosition.x\n      value: 5\n      objectReference: {fileID: 0}\n    m_RemovedComponents: []\n  m_SourcePrefab: {fileID: 100100000, guid: ${G.base}, type: 3}\n`;
  const { repo, scene: s } = project({ "Base.prefab": [G.base, base], "Scene.unity": [G.scene, head + wrapped] });
  const j = read(repo, s);
  assert.ok(!JSON.stringify(j.tree).includes("prefab not found"), "the placement kept its source prefab");
  assert.equal(find(j.tree, "Rock").pos[0], 5);
});

test("a Mesh Collider is read (convex, trigger; its mesh named only when not the object's) and the object's layer", () => {
  const M = "5".repeat(32), N = "6".repeat(32);
  const obj = (id, name, layer, mc) => `--- !u!1 &${id}\nGameObject:\n  m_Component:\n  - component: {fileID: ${id + 1}}\n  - component: {fileID: ${id + 2}}\n  - component: {fileID: ${id + 3}}\n  m_Layer: ${layer}\n  m_Name: ${name}\n  m_IsActive: 1\n--- !u!4 &${id + 1}\nTransform:\n  m_GameObject: {fileID: ${id}}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 0, y: 0, z: 0}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children: []\n  m_Father: {fileID: 0}\n--- !u!33 &${id + 2}\nMeshFilter:\n  m_GameObject: {fileID: ${id}}\n  m_Mesh: {fileID: 4300000, guid: ${M}, type: 3}\n--- !u!64 &${id + 3}\nMeshCollider:\n  m_GameObject: {fileID: ${id}}\n  m_IsTrigger: ${mc.trigger ? 1 : 0}\n  m_Enabled: 1\n  m_Convex: ${mc.convex ? 1 : 0}\n  m_Mesh: {fileID: 4300000, guid: ${mc.mesh}, type: 3}\n`;
  const scene = head + obj(100, "Cliff", 6, { mesh: M }) + obj(200, "Rock", 0, { mesh: N, convex: true, trigger: true });
  const repo = mkTemp(path.join(os.tmpdir(), "pk-scene-test-")), P = "unity_project/Game/Assets/Test";
  fs.mkdirSync(path.join(repo, P), { recursive: true });
  fs.writeFileSync(path.join(repo, P, "Scene.unity"), scene); fs.writeFileSync(path.join(repo, P, "Scene.unity.meta"), `fileFormatVersion: 2\nguid: ${G.scene}\n`);
  for (const [g, n] of [[M, "cliff"], [N, "cliff_low"]]) { fs.writeFileSync(path.join(repo, P, `${n}.fbx`), "x"); fs.writeFileSync(path.join(repo, P, `${n}.fbx.meta`), `fileFormatVersion: 2\nguid: ${g}\n  4300000: ${n}\n`); }
  execFileSync("git", ["-C", repo, "init", "-q", "-b", "main"]); execFileSync("git", ["-C", repo, "add", "."]);
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "fixture"]);
  const out = mkTemp(path.join(os.tmpdir(), "pk-scene-out-"));
  execFileSync("node", [path.join(HERE, "unity-scene.mjs"), "--repo", repo, "--ref", "main", "--path", `${P}/Scene.unity`, "--out", out]);
  const j = JSON.parse(fs.readFileSync(path.join(out, "scene.json"), "utf8")), md = fs.readFileSync(path.join(out, "scene.md"), "utf8");
  const cliff = find(j.tree, "Cliff"), rock = find(j.tree, "Rock");
  assert.equal(cliff.layer, 6); assert.equal(rock.layer, undefined);
  assert.deepEqual(cliff.comps.find((c) => c.meshCollider).meshCollider, { mesh: "cliff in Assets/Test/cliff.fbx", convex: false, trigger: false });
  assert.deepEqual(rock.comps.find((c) => c.meshCollider).meshCollider, { mesh: "cliff_low in Assets/Test/cliff_low.fbx", convex: true, trigger: true });
  const line = (n) => md.split("\n").find((l) => l.includes(`**${n}**`)) ?? "";
  assert.match(line("Cliff"), /layer 6 .*· mesh collider$/);
  assert.match(line("Rock"), /mesh collider convex trigger \(its mesh cliff_low in Assets\/Test\/cliff_low\.fbx, not the object's\)/);
});

test("a wall's box and capsule colliders show their heights in the world, and low ones say what the kit's player does (Tyler 2026-12-04)", () => {
  // an object with a Transform and one collider; `col` its collider's YAML (class and fields)
  const obj = (id, name, layer, pos, rot, col) => `--- !u!1 &${id}\nGameObject:\n  m_Component:\n  - component: {fileID: ${id + 1}}\n  - component: {fileID: ${id + 2}}\n  m_Layer: ${layer}\n  m_Name: ${name}\n  m_IsActive: 1\n--- !u!4 &${id + 1}\nTransform:\n  m_GameObject: {fileID: ${id}}\n  m_LocalRotation: {x: ${rot[0]}, y: ${rot[1]}, z: ${rot[2]}, w: ${rot[3]}}\n  m_LocalPosition: {x: ${pos[0]}, y: ${pos[1]}, z: ${pos[2]}}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children: []\n  m_Father: {fileID: 0}\n${col(id + 2, id)}`;
  const box = (size, center = [0, 0, 0]) => (cid, gid) => `--- !u!65 &${cid}\nBoxCollider:\n  m_GameObject: {fileID: ${gid}}\n  m_IsTrigger: 0\n  m_Enabled: 1\n  m_Size: {x: ${size[0]}, y: ${size[1]}, z: ${size[2]}}\n  m_Center: {x: ${center[0]}, y: ${center[1]}, z: ${center[2]}}\n`;
  const capsule = (r, h, dir, trigger = 0) => (cid, gid) => `--- !u!136 &${cid}\nCapsuleCollider:\n  m_GameObject: {fileID: ${gid}}\n  m_IsTrigger: ${trigger}\n  m_Enabled: 1\n  m_Radius: ${r}\n  m_Height: ${h}\n  m_Direction: ${dir}\n  m_Center: {x: 0, y: 0, z: 0}\n`;
  const I = [0, 0, 0, 1], S = Math.SQRT1_2;
  const scene = head + obj(100, "Kerb", 6, [0, 0.15, 0], I, box([4, 0.3, 1])) + obj(200, "Fence", 6, [0, 0, 5], I, box([4, 1, 1], [0, 0.5, 0]))
    + obj(300, "Slab", 6, [0, 0.15, 10], [S, 0, 0, S], box([4, 4, 0.3])) + obj(400, "Wall", 6, [0, 2.5, 15], I, box([4, 5, 1]))
    + obj(500, "Post", 6, [5, 1.5, 0], I, capsule(0.3, 3, 1)) + obj(600, "Log", 6, [5, 0.4, 5], I, capsule(0.4, 4, 0)) + obj(700, "Bell", 6, [5, 1, 10], I, capsule(0.5, 2, 1, 1))
    + obj(800, "Crate", 0, [10, 0.5, 0], I, box([1, 1, 1])) + obj(900, "Rail", 6, [10, 0.86, 5], I, box([1, 1.8, 1]));
  const { repo, scene: s } = project({ "Scene.unity": [G.scene, scene] });
  const out = mkTemp(path.join(os.tmpdir(), "pk-scene-out-"));
  execFileSync("node", [path.join(HERE, "unity-scene.mjs"), "--repo", repo, "--ref", "main", "--path", s, "--out", out]);
  const j = JSON.parse(fs.readFileSync(path.join(out, "scene.json"), "utf8")), md = fs.readFileSync(path.join(out, "scene.md"), "utf8");
  const line = (n) => md.split("\n").find((l) => l.includes(`**${n}**`)) ?? "";
  assert.match(line("Kerb"), /box collider 4×0\.3×1 · y 0–0\.3 \(low, 0\.3 u: stepped over\)$/);
  assert.match(line("Fence"), /· y 0–1 \(low, 1 u: a jump clears it\)$/);
  assert.match(line("Slab"), /· y 0–0\.3 \(low, 0\.3 u: stepped over\)$/, "turned: as it truly stands");
  assert.match(line("Wall"), /box collider 4×5×1 · y 0–5$/);
  assert.match(line("Post"), /capsule collider r 0\.3 h 3 · y 0–3$/);
  assert.match(line("Log"), /capsule collider r 0\.4 h 4 along x · y 0–0\.8 \(low, 0\.8 u: a jump clears it\)$/);
  assert.match(line("Bell"), /capsule collider r 0\.5 h 2 trigger$/, "a trigger capsule is no wall");
  assert.match(line("Crate"), /box collider 1×1×1$/, "not on the Wall layer");
  assert.match(line("Rail"), /· y -0\.04–1\.76 \(low, 1\.76 u: a jump clears it\)$/, "its top over the floor (Playable 001's rails): sunk a little, cleared");
  assert.deepEqual(find(j.tree, "Log").comps.find((c) => c.capsule).capsule, { radius: 0.4, height: 4, direction: 0, center: [0, 0, 0], trigger: false, y: [0, 0.8] });
});

test("the low marks follow the playable's own player: --layout's Player Controller (no jump, no Ground), --jump, --step", () => {
  const obj = (id, name, y, h) => `--- !u!1 &${id}\nGameObject:\n  m_Component:\n  - component: {fileID: ${id + 1}}\n  - component: {fileID: ${id + 2}}\n  m_Layer: 6\n  m_Name: ${name}\n  m_IsActive: 1\n--- !u!4 &${id + 1}\nTransform:\n  m_GameObject: {fileID: ${id}}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 0, y: ${y}, z: ${id / 10}}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children: []\n  m_Father: {fileID: 0}\n--- !u!65 &${id + 2}\nBoxCollider:\n  m_GameObject: {fileID: ${id}}\n  m_IsTrigger: 0\n  m_Enabled: 1\n  m_Size: {x: 4, y: ${h}, z: 1}\n  m_Center: {x: 0, y: 0, z: 0}\n`;
  const scene = head + obj(100, "Kerb", 0.15, 0.3) + obj(200, "Fence", 0.5, 1) + obj(300, "Hedge", 1.25, 2.5);
  const { repo, scene: s } = project({ "Scene.unity": [G.scene, scene] });
  const run = (...extra) => {
    const out = mkTemp(path.join(os.tmpdir(), "pk-scene-out-"));
    execFileSync("node", [path.join(HERE, "unity-scene.mjs"), "--repo", repo, "--ref", "main", "--path", s, "--out", out, ...extra]);
    const md = fs.readFileSync(path.join(out, "scene.md"), "utf8"), line = (n) => md.split("\n").find((l) => l.includes(`**${n}**`)) ?? "";
    return { md, kerb: line("Kerb"), fence: line("Fence"), hedge: line("Hedge") };
  };
  const layout = (pc) => { const f = path.join(mkTemp(path.join(os.tmpdir(), "pk-scene-layout-")), "layout.json"); fs.writeFileSync(f, JSON.stringify({ nodes: [{ path: "Map" }, { path: "Player", components: pc ? [{ type: "PlayerController", ...pc }] : [] }], zones: [] })); return f; };
  // the default: the starter's player (jump 9 u/s: 1.35 u up, a 1.8 u wall cleared)
  let r = run();
  assert.match(r.kerb, /\(low, 0\.3 u: stepped over\)$/); assert.match(r.fence, /\(low, 1 u: a jump clears it\)$/); assert.match(r.hedge, /· y 0–2\.5$/);
  assert.match(r.md, /The player: the starter's player, step 0\.45 u, jump 9 u\/s \(1\.35 u up\)/);
  // a Player Controller with Ground and no jump (a Studio playable's): the fence is a wall
  r = run("--layout", layout({ ground: true, jump: 0, maxStep: 0.45 }));
  assert.match(r.kerb, /stepped over\)$/); assert.match(r.fence, /· y 0–1$/, "no jump: not cleared");
  assert.match(r.md, /The player: Player's Player Controller in layout\.json, step 0\.45 u, no jump/);
  // one without Ground (the Bulldozer's: walls stop it at any height): nothing marked
  r = run("--layout", layout({ speed: 8 }));
  assert.match(r.kerb, /· y 0–0\.3$/); assert.match(r.fence, /· y 0–1$/);
  assert.match(r.md, /does not walk on what is drawn \(no Ground\): every wall stops it at any height/);
  // a higher jump by hand (12 u/s: 2.4 u up, 2.85 u cleared) and a lower step
  r = run("--jump", "12", "--step", "0.2");
  assert.match(r.kerb, /· y 0–0\.3 \(low, 0\.3 u: a jump clears it\)$/, "over a 0.2 step: a jump"); assert.match(r.hedge, /\(low, 2\.5 u: a jump clears it\)$/);
  // a layout with no Player Controller: the starter's player, said so
  assert.match(run("--layout", layout(null)).md, /the starter's player \(no Player Controller in layout\.json\)/);
});

test("scene.json keeps each object's own transform unrounded (`local`) and its renderer's material files (`paths`)", () => {
  const q = Math.SQRT1_2; // 90° about Y
  const scene = `${head}--- !u!1 &10\nGameObject:\n  m_Component:\n  - component: {fileID: 11}\n  m_Name: Holder\n  m_IsActive: 1\n--- !u!4 &11\nTransform:\n  m_GameObject: {fileID: 10}\n  m_LocalRotation: {x: 0, y: ${q}, z: 0, w: ${q}}\n  m_LocalPosition: {x: 5, y: 0, z: 0}\n  m_LocalScale: {x: 1, y: 1, z: 1}\n  m_Children:\n  - {fileID: 21}\n  m_Father: {fileID: 0}\n` +
    `--- !u!1 &20\nGameObject:\n  m_Component:\n  - component: {fileID: 21}\n  - component: {fileID: 22}\n  m_Name: Box\n  m_IsActive: 1\n--- !u!4 &21\nTransform:\n  m_GameObject: {fileID: 20}\n  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}\n  m_LocalPosition: {x: 1.23456, y: 0, z: 0}\n  m_LocalScale: {x: 2, y: 2, z: 2}\n  m_Children: []\n  m_Father: {fileID: 11}\n` +
    `--- !u!23 &22\nMeshRenderer:\n  m_GameObject: {fileID: 20}\n  m_Enabled: 1\n  m_Materials:\n  - {fileID: 2100000, guid: ${"d".repeat(32)}, type: 2}\n`;
  const mat = `${head}--- !u!21 &2100000\nMaterial:\n  m_Name: Paint\n  m_Shader: {fileID: 46, guid: 0000000000000000f000000000000000, type: 0}\n  m_SavedProperties:\n    m_TexEnvs: []\n    m_Floats: []\n    m_Colors: []\n`;
  const { repo, scene: s } = project({ "Scene.unity": [G.scene, scene], "Paint.mat": ["d".repeat(32), mat] });
  const box = find(read(repo, s).tree, "Box");
  assert.deepEqual(box.local, { pos: [1.23456, 0, 0], rot: [0, 0, 0, 1], scale: [2, 2, 2] }, "its own, unrounded");
  assert.deepEqual(box.pos, [5, 0, -1.23], "the world position stays as it was (rounded)");
  assert.deepEqual(box.comps.find((c) => c.renderer).paths, ["Assets/Test/Paint.mat"]);
  assert.deepEqual(box.comps.find((c) => c.renderer).renderer, ["Paint"]);
});
