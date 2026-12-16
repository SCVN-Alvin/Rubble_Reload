// unity-export.test.mjs — `--ref disk` (the review of 2026-11-26): a file's state against the commit is right when --repo
// is a folder inside the repo (the Unity project under unity_project/<name>/), and Unity's caches are never read
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const TOOL = path.join(import.meta.dirname, "unity-export.mjs");

function repo() {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "unity-export-")));
  const sh = (...a) => execFileSync("git", ["-C", top, ...a], { stdio: "ignore" });
  sh("init", "-q"); sh("config", "user.email", "t@example.com"); sh("config", "user.name", "t");
  const proj = path.join(top, "unity_project/game");
  fs.mkdirSync(path.join(proj, "Assets"), { recursive: true }); fs.mkdirSync(path.join(proj, "Library"), { recursive: true });
  fs.writeFileSync(path.join(proj, "Assets/Box.prefab"), "v1\n");
  fs.writeFileSync(path.join(proj, "Library/cache.bin"), "cache\n");
  sh("add", "unity_project/game/Assets"); sh("commit", "-qm", "one");
  fs.writeFileSync(path.join(proj, "Assets/Box.prefab"), "v2: the art team's edit\n");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "unity-export-out-"));
  return { top, proj, out, done: () => { fs.rmSync(top, { recursive: true, force: true }); fs.rmSync(out, { recursive: true, force: true }); } };
}
const run = (cwd, args, env = {}) => spawnSync(process.execPath, [TOOL, ...args], { cwd, encoding: "utf8", env: { ...process.env, PK_UNITY_REPOS: "", ...env } });

test("--ref disk from a folder inside the repo: a modified file is said modified, not as committed", (t) => {
  const r = repo(); t.after(r.done);
  for (const repoArg of [r.top, r.proj]) {
    const x = run(r.out, ["--repo", repoArg, "--ref", "disk", "--path", "unity_project/game/Assets/Box.prefab", "--out", "Box.prefab"]);
    assert.equal(x.status, 0, x.stderr);
    assert.match(x.stdout, /this file modified, not committed/, `--repo ${repoArg}`);
    assert.equal(fs.readFileSync(path.join(r.out, "Box.prefab"), "utf8"), "v2: the art team's edit\n");
  }
});

test("--ref disk never reads Unity's caches (Library, Temp…) or .git", (t) => {
  const r = repo(); t.after(r.done);
  for (const p of ["unity_project/game/Library/cache.bin", ".git/config"]) {
    const x = run(r.out, ["--repo", r.top, "--ref", "disk", "--path", p, "--out", "x.bin"]);
    assert.equal(x.status, 3, `${p}: ${x.stdout}${x.stderr}`);
    assert.match(x.stderr, /refused/);
  }
  assert.equal(fs.existsSync(path.join(r.out, "x.bin")), false);
});
