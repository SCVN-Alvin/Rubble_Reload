// scale-tools.test.mjs — the two tools that rescale a model file, as Codex's audit of SK found them: scale-glb.mjs took a
// factor that is not a number and wrote the meshes at 0 × 0 × 0; model-settings.mjs scaled a translation output twice
// when two channels share one sampler. Each on a copy in its own temp folder, removed after.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { scaleGlb } from "./scale-glb.mjs";
import { applySettings } from "./model-settings.mjs";

const made = [];
const mkTemp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "pk-scale-tools-")); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const PROPS = fileURLToPath(new URL("../starter/tools/edit-check-scene/assets/models/props.glb", import.meta.url)); // not .pathname: %20 and Vietnamese letters

test("scale-glb refuses a factor that is not a number above 0, and leaves the file as it was", async () => {
  const d = mkTemp(), f = path.join(d, "props.glb"); fs.copyFileSync(PROPS, f);
  const was = fs.readFileSync(f);
  for (const bad of ["two", "0", "-1", "NaN", "Infinity", ""]) {
    await assert.rejects(() => scaleGlb(f, bad, ["Barrels"]), /factor/, `factor ${JSON.stringify(bad)}`);
    assert.ok(fs.readFileSync(f).equals(was), `the file unchanged after ${JSON.stringify(bad)}`);
  }
  const r = await scaleGlb(f, "2", ["Barrels"]);
  const [b, a] = [r.before.Barrels, r.after.Barrels];
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(a[k] - 2 * b[k]) < 0.01 * b[k] + 1e-3, `axis ${k}: ${b[k]} → ${a[k]}`);
});

test("model-settings scales a translation output once when two channels share its sampler", async () => {
  const doc = new Document(), buf = doc.createBuffer();
  const pos = doc.createAccessor().setType("VEC3").setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(buf);
  const mesh = doc.createMesh("m").addPrimitive(doc.createPrimitive().setAttribute("POSITION", pos));
  const a = doc.createNode("A").setMesh(mesh), b = doc.createNode("B");
  doc.createScene().addChild(a).addChild(b);
  const input = doc.createAccessor().setType("SCALAR").setArray(new Float32Array([0, 1])).setBuffer(buf);
  const output = doc.createAccessor().setType("VEC3").setArray(new Float32Array([1, 0, 0, 1, 0, 0])).setBuffer(buf);
  const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
  const anim = doc.createAnimation("move").addSampler(sampler);
  anim.addChannel(doc.createAnimationChannel().setTargetNode(a).setTargetPath("translation").setSampler(sampler));
  anim.addChannel(doc.createAnimationChannel().setTargetNode(b).setTargetPath("translation").setSampler(sampler));
  const d = mkTemp(), f = path.join(d, "shared.glb");
  await new NodeIO().write(f, doc);
  await applySettings(f, { scale: 2 });
  const back = await new NodeIO().read(f);
  const out = back.getRoot().listAnimations()[0].listSamplers()[0].getOutput().getArray();
  assert.equal(out[0], 2, `the animated x after ×2: ${out[0]} (4 when scaled once per channel)`);
});
