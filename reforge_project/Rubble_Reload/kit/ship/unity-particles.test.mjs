// unity-particles.test.mjs — a prefab nested in an FX prefab is not brought over, and the warning names what this prefab
// overrides in it (Suzy 014's Wheat.prefab gives eat_fx_white its own material and start colour: importing eat_fx_white
// alone gave the base prefab's red, 2026-11-06).
// usage: node --test kit/ship/unity-particles.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const TOOL = path.join(import.meta.dirname, "unity-particles.mjs");
const SRC_GUID = "0da1a08445ce9704990b562d9bcc7012";
const PARENT = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &100
GameObject:
  m_Name: Wheat
  m_Component:
  - component: {fileID: 101}
--- !u!4 &101
Transform:
  m_GameObject: {fileID: 100}
  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}
  m_LocalPosition: {x: 0, y: 0, z: 0}
  m_LocalScale: {x: 1, y: 1, z: 1}
  m_Children:
  - {fileID: 201}
  m_Father: {fileID: 0}
--- !u!1001 &200
PrefabInstance:
  m_Modification:
    m_TransformParent: {fileID: 101}
    m_Modifications:
    - target: {fileID: 5, guid: ${SRC_GUID}, type: 3}
      propertyPath: m_LocalPosition.x
      value: 0
      objectReference: {fileID: 0}
    - target: {fileID: 6, guid: ${SRC_GUID}, type: 3}
      propertyPath: InitialModule.startColor.maxColor.r
      value: 1
      objectReference: {fileID: 0}
    - target: {fileID: 7, guid: ${SRC_GUID}, type: 3}
      propertyPath: m_Materials.Array.data[0]
      value:
      objectReference: {fileID: 2100000, guid: c5b3b59721e524ea39446c22d0473128, type: 2}
  m_SourcePrefab: {fileID: 100100000, guid: ${SRC_GUID}, type: 3}
--- !u!4 &201 stripped
Transform:
  m_CorrespondingSourceObject: {fileID: 5, guid: ${SRC_GUID}, type: 3}
  m_PrefabInstance: {fileID: 200}
`;

function repo() {
  const r = mkTemp(path.join(os.tmpdir(), "pk-particles-"));
  const g = (...a) => execFileSync("git", ["-C", r, ...a], { stdio: "pipe" });
  g("init", "-q");
  fs.mkdirSync(path.join(r, "FX"));
  fs.writeFileSync(path.join(r, "FX", "Wheat.prefab"), PARENT);
  fs.writeFileSync(path.join(r, "FX", "eat_fx_white.prefab"), "%YAML 1.1\n");
  fs.writeFileSync(path.join(r, "FX", "eat_fx_white.prefab.meta"), `fileFormatVersion: 2\nguid: ${SRC_GUID}\n`);
  g("add", "-A");
  g("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "fixture");
  return r;
}

test("a nested prefab's warning names its source and the properties this prefab overrides, not its placement", () => {
  const r = repo();
  const out = spawnSync("node", [TOOL, "--repo", r, "--ref", "HEAD", "--path", "FX/Wheat.prefab", "--json", path.join(r, "out.json")], { encoding: "utf8" });
  const text = out.stdout + out.stderr;
  assert.match(text, /a prefab nested in it \(eat_fx_white\.prefab\): not brought over/);
  assert.match(text, /overrides 2 of its properties \(InitialModule\.startColor, m_Materials\)/);
  assert.match(text, /take those values from this prefab's m_Modifications/);
  assert.doesNotMatch(text, /m_LocalPosition/, "its placement is not an override of the FX");
});
