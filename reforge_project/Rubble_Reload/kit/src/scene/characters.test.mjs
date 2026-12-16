// characters.test.mjs — a character file's rigs (scene/assets.ts loadCharacters, characterRigNames; 2026-12-05, Tyler:
// "Sửa trong kit", a game's characters stood on each other's bones): a file whose skinned meshes share one armature (Unity's
// prefab of a body and its eyes) is one rig, each mesh's name a key to it, the armature under its root; two files with a
// mesh of one name keep a name each by file ("Hero/Eye"), and a clash is told only when their bones differ.
// Two small skinned glbs made here with glTF-Transform, loaded on a NullEngine. usage: node --test kit/src/scene/characters.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const HERE = import.meta.dirname, KIT = path.resolve(HERE, "../..");
const req = createRequire(path.join(KIT, "package.json")), esbuild = req("esbuild");

let B, GT;
before(async () => {
  // the kit's file bundled, Babylon left to Node (its ES modules as published): bundled with it, esbuild's lazy start of
  // Babylon's modules left the glTF loader's Bone undefined ("Bone is not a constructor"). The bundle sits beside the
  // starter's node_modules, so Node finds Babylon there.
  const dir = fs.mkdtempSync(path.join(KIT, "starter/.pk-test-chars-")); made.push(dir);
  const file = path.join(dir, "chars.mjs");
  const entry = [
    `export { NullEngine } from "@babylonjs/core/Engines/nullEngine.js";`,
    `export { Scene } from "@babylonjs/core/scene.js";`,
    `export { loadCharacters, characterRigNames } from "${path.join(KIT, "src/scene/assets.ts")}";`,
  ].join("\n");
  // (Babylon's own files name their imports with .js; the kit's without, as Vite resolves them: added here)
  const babylonJs = { name: "babylon-js", setup(b) { b.onResolve({ filter: /^@babylonjs\// }, (a) => ({ path: /\.js$/.test(a.path) ? a.path : `${a.path}.js`, external: true })); } };
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, plugins: [babylonJs], logLevel: "error", define: { "import.meta.env.DEV": "false" } });
  B = await import(file);
  GT = await import(req.resolve("@gltf-transform/core"));
});

/** a glb: an armature of `bones` (a chain), and one skinned triangle per name in `meshes`, all on its one skin */
async function glb(bones, meshes) {
  const { Document, NodeIO } = GT, doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
  const arm = doc.createNode("Armature"); scene.addChild(arm);
  const joints = []; let up = arm;
  for (const [i, b] of bones.entries()) { const j = doc.createNode(b).setTranslation([0, i ? 0.5 : 0, 0]); up.addChild(j); joints.push(j); up = j; }
  const ibm = doc.createAccessor().setType("MAT4").setBuffer(buf).setArray(new Float32Array(joints.flatMap((_, i) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.5 * i, 0, 1])));
  const skin = doc.createSkin("Skin").setSkeleton(joints[0]).setInverseBindMatrices(ibm); for (const j of joints) skin.addJoint(j);
  for (const m of meshes) {
    const acc = (type, a) => doc.createAccessor().setType(type).setBuffer(buf).setArray(a);
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", acc("VEC3", new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])))
      .setAttribute("JOINTS_0", acc("VEC4", new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])))
      .setAttribute("WEIGHTS_0", acc("VEC4", new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])));
    const node = doc.createNode(m).setMesh(doc.createMesh(m).addPrimitive(prim)).setSkin(skin);
    arm.addChild(node);
  }
  const bytes = await new NodeIO().writeBinary(doc);
  return `data:model/gltf-binary;base64,${Buffer.from(bytes).toString("base64")}`;
}

const load = async (family, url) => {
  const scene = new B.Scene(new B.NullEngine());
  const c = await B.loadCharacters(scene, url);
  for (const r of c.rigs.values()) r.family = family;
  return c;
};

test("a body and its eyes on one armature: one rig, each mesh's name a key to it, the armature under its root", async () => {
  const c = await load("Hero", await glb(["Hips", "Spine"], ["Body", "Eye"]));
  assert.deepEqual([...c.rigs.keys()], ["Body", "Eye"]);
  const body = c.rigs.get("Body"), eye = c.rigs.get("Eye");
  assert.equal(body, eye, "one character");
  assert.deepEqual(body.meshes.map((m) => m.name), ["Body", "Eye"]);
  const arm = body.skeleton.bones[0].getTransformNode().parent;
  assert.equal(arm.parent, body.root, "the armature under the rig's root");
  assert.ok(body.meshes.every((m) => m.parent === body.root || m.parent === arm), "both meshes with it");
});

test("two files with an eye of one name: each by its file and mesh; a clash told only when their bones differ", async () => {
  const hero = await load("Hero", await glb(["Hips", "Spine"], ["Hero", "Eye"]));
  const knight = await load("Knight", await glb(["Hips", "Spine", "Fin"], ["Knight", "Eye"]));
  const twin = await load("HeroTwin", await glb(["Hips", "Spine"], ["HeroTwin", "Eye"]));
  const { rigs, clashes } = B.characterRigNames([hero, knight, twin]);
  assert.equal(rigs.get("Hero/Eye"), hero.rigs.get("Eye"));
  assert.equal(rigs.get("Knight/Eye"), knight.rigs.get("Eye"));
  assert.equal(rigs.get("Hero/Hero"), rigs.get("Hero/Eye"), "a file's names lead to its one rig");
  assert.equal(rigs.get("Eye"), twin.rigs.get("Eye"), "by the mesh alone: the last file's, as before");
  assert.deepEqual(clashes.get("Eye"), ["Hero", "Knight", "HeroTwin"], "each file whose bones differ from the one it took the name from (the last one has it)");
  const same = B.characterRigNames([hero, twin]);
  assert.equal(same.clashes.size, 0, "the same bones: no clash");
});
