// unity-anim.test.mjs — a Unity AnimationClip read as the kit's clip: the transform, the active flag, a material's and
// a sprite's colour and alpha, a texture's offset, events, loop and rate kept; a step key held; a turn kept only as
// quaternions turned into Euler degrees; what the kit cannot key (a tiling, a sprite swap, a script's value) reported
// as a gap, never dropped in silence. And unity-export's `--ref disk`: the work tree read as it is, its state said,
// nothing outside the repo or in its .git.
// usage: node --test kit/ship/unity-anim.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { convertAnim } from "./unity-anim.mjs";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const HERE = import.meta.dirname;

const key = (t, v, i = 0, o = 0) => `      - serializedVersion: 3\n        time: ${t}\n        value: ${v}\n        inSlope: ${i}\n        outSlope: ${o}\n        tangentMode: 0\n`;
const vkey = (t, [x, y, z], s = [0, 0, 0]) => `      - serializedVersion: 3\n        time: ${t}\n        value: {x: ${x}, y: ${y}, z: ${z}}\n        inSlope: {x: ${s[0]}, y: ${s[1]}, z: ${s[2]}}\n        outSlope: {x: ${s[0]}, y: ${s[1]}, z: ${s[2]}}\n        tangentMode: 0\n`;
const qkey = (t, [x, y, z, w]) => `      - serializedVersion: 3\n        time: ${t}\n        value: {x: ${x}, y: ${y}, z: ${z}, w: ${w}}\n        inSlope: {x: 0, y: 0, z: 0, w: 0}\n        outSlope: {x: 0, y: 0, z: 0, w: 0}\n        tangentMode: 0\n`;
const floatCurve = (attribute, p, cls, keys) => `  - serializedVersion: 2\n    curve:\n      serializedVersion: 2\n      m_Curve:\n${keys.join("")}      m_PreInfinity: 2\n      m_PostInfinity: 2\n    attribute: ${attribute}\n    path: ${p}\n    classID: ${cls}\n    script: {fileID: 0}\n`;
const vecCurve = (p, keys) => `  - curve:\n      serializedVersion: 2\n      m_Curve:\n${keys.join("")}    path: ${p}\n`;

const clip = `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!74 &7400000
AnimationClip:
  m_Name: Bridge_Upgrade
  m_RotationCurves:
${vecCurve("Lid", [qkey(0, [0, 0, 0, 1]), qkey(1, [0, 0.7071068, 0, 0.7071068])])}  m_EulerCurves: []
  m_PositionCurves:
${vecCurve("", [vkey(0, [0, 0, 0], [0, 2, 0]), vkey(0.5, [0, 1, 0], [0, 2, 0])])}  m_ScaleCurves: []
  m_FloatCurves:
${floatCurve("m_IsActive", "Spark", 1, [key(0, 0, "Infinity", "Infinity"), key(0.25, 1, "Infinity", "Infinity")])}${floatCurve("material._Color.r", "Deck", 23, [key(0, 1), key(1, 0.2)])}${floatCurve("material._BaseColor.a", "Deck", 23, [key(0, 1), key(1, 0)])}${floatCurve("m_Color.g", "Glow", 212, [key(0, 0.5), key(1, 1)])}${floatCurve("material._MainTex_ST.z", "Belt", 23, [key(0, 0), key(1, 1)])}${floatCurve("material._MainTex_ST.x", "Belt", 23, [key(0, 2), key(1, 2)])}${floatCurve("m_Enabled", "Deck", 23, [key(0, 1, "Infinity", "Infinity"), key(0.9, 0, "Infinity", "Infinity")])}${floatCurve("speed", "Deck", 114, [key(0, 1), key(1, 3)])}  m_PPtrCurves:
  - curve:
    - time: 0
      value: {fileID: 21300000, guid: aaaa, type: 3}
    attribute: m_Sprite
    path: Icon
    classID: 212
  m_SampleRate: 60
  m_AnimationClipSettings:
    m_StartTime: 0
    m_StopTime: 1
    m_LoopTime: 0
  m_EditorCurves: []
  m_Events:
  - time: 0.5
    functionName: Pop
    data: big
    floatParameter: 0
    intParameter: 0
`;

test("a Unity clip as the kit's: transform, active, colour, alpha, offset, events; gaps reported", () => {
  const r = convertAnim(clip);
  assert.ok(r, "an AnimationClip");
  const c = r.clip, find = (p, prop, axis) => c.tracks.find((t) => t.path === p && t.prop === prop && (axis === undefined || t.axis === axis));
  assert.equal(c.name, "Bridge_Upgrade"); assert.equal(c.loop, false); assert.equal(c.sampleRate, 60);
  assert.deepEqual(find("", "pos", 1).keys, [[0, 0, 2, 2], [0.5, 1, 2, 2]], "the object's own position, its slopes kept");
  assert.deepEqual(find("Spark", "active").keys, [[0, 0, 0, 0, 3], [0.25, 1, 0, 0, 3]], "a step: held keys");
  assert.deepEqual(find("Deck", "color", 0).keys, [[0, 1, 0, 0], [1, 0.2, 0, 0]], "a material's colour (the member's colour fade)");
  assert.deepEqual(find("Deck", "alpha").keys.map((k) => k[1]), [1, 0], "_BaseColor.a as alpha");
  assert.deepEqual(find("Glow", "color", 1).keys.map((k) => k[1]), [0.5, 1], "a SpriteRenderer's Color");
  assert.deepEqual(find("Belt", "uv", 0).keys.map((k) => k[1]), [0, 1], "the main texture's offset");
  assert.deepEqual(find("Deck", "visible").keys.map((k) => k[1]), [1, 0], "the renderer's enabled box");
  const lid = find("Lid", "rot", 1).keys.map((k) => Math.round(k[1]));
  assert.deepEqual(lid, [0, 90], "a quaternion-only turn in Euler degrees"); assert.equal(c.rotation, "quaternion");
  assert.deepEqual(c.events, [{ t: 0.5, name: "Pop", arg: "big" }]);
  assert.ok(r.gaps.some((g) => /tiling \(material\._MainTex_ST\.x\).*held at 2/.test(g)), "a tiling: a gap, said to be held");
  assert.ok(r.gaps.some((g) => /^speed \(class 114/.test(g)), "a script's value: a gap");
  assert.ok(r.gaps.some((g) => /m_Sprite on "Icon".*swap/.test(g)), "a sprite swap: a gap");
  assert.equal(r.gaps.length, 3, "nothing else dropped");
});

test("not an AnimationClip: null", () => {
  assert.equal(convertAnim("%YAML 1.1\n--- !u!21 &2100000\nMaterial:\n  m_Name: M\n"), null);
});

test("unity-export --ref disk: the work tree as it is, its state said, nothing outside the repo", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "pk-unity-disk-")); made.push(repo);
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "pk-unity-proj-")); made.push(proj);
  const g = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  fs.mkdirSync(path.join(repo, "Assets"), { recursive: true });
  fs.writeFileSync(path.join(repo, "Assets/a.prefab"), "committed\n"); fs.writeFileSync(path.join(repo, "Assets/b.prefab"), "same\n");
  g("add", "."); g("commit", "-q", "-m", "one");
  fs.writeFileSync(path.join(repo, "Assets/a.prefab"), "edited on disk\n"); fs.writeFileSync(path.join(repo, "Assets/new.prefab"), "new\n");
  const run = (...a) => execFileSync("node", [path.join(HERE, "unity-export.mjs"), "--repo", repo, ...a], { cwd: proj, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const fails = (...a) => { try { run(...a); return null; } catch (e) { return String(e.stderr); } };
  assert.match(run("--ref", "disk", "--path", "Assets/a.prefab", "--out", "refs/"), /modified, not committed/);
  assert.equal(fs.readFileSync(path.join(proj, "refs/a.prefab"), "utf8"), "edited on disk\n", "the disk's own bytes");
  assert.match(run("--ref", "HEAD", "--path", "Assets/a.prefab", "--out", "refs/c.prefab"), /@ [0-9a-f]+/);
  assert.equal(fs.readFileSync(path.join(proj, "refs/c.prefab"), "utf8"), "committed\n", "a commit still read from Git");
  assert.match(run("--ref", "disk", "--path", "Assets/new.prefab", "--out", "refs/"), /not in Git/);
  assert.match(run("--ref", "disk", "--path", "Assets/b.prefab", "--out", "refs/"), /as committed/);
  assert.match(run("--ref", "disk", "--list", "Assets"), /new\.prefab/, "a listing shows what only the disk has");
  assert.match(fails("--ref", "disk", "--path", ".git/config", "--out", "-") ?? "", /in the repo's \.git/);
  assert.match(fails("--ref", "disk", "--path", `../${path.basename(proj)}/x`, "--out", "-") ?? "", /not on disk|outside the repo/);
  fs.writeFileSync(path.join(proj, "outside.txt"), "x");
  assert.match(fails("--ref", "disk", "--path", path.relative(repo, path.join(proj, "outside.txt")), "--out", "-") ?? "", /outside the repo/);
});
