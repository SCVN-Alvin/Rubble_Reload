// look.test.mjs — the measured look check (S8 gap 2, D-122): a reference frame and a build's frame compared by
// brightness, contrast, saturation, warmth and palette, with a picture of where they differ. Fixture images are drawn
// with Pillow (the kit's image library); a frame against itself differs by nothing, a darker one is flagged.
// usage: node --test kit/capture/look.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const LOOK = path.join(import.meta.dirname, "look.py");
const BOOT = "import runpy, site, sys; site.addsitedir(site.getusersitepackages()); sys.argv = sys.argv[1:]; runpy.run_path(sys.argv[0], run_name='__main__')";
const py = (args) => spawnSync("python3", ["-I", "-c", BOOT, ...args], { encoding: "utf8", timeout: 60000 });
/** a yard: warm ground, a yellow machine, a blue strip; `k` scales its brightness */
const draw = (file, w, h, k) => {
  const r = spawnSync("python3", ["-I", "-c", `${BOOT.split(";").slice(0, 2).join(";")}; from PIL import Image, ImageDraw
im = Image.new("RGB", (${w}, ${h}), (int(176*${k}), int(140*${k}), int(100*${k}))); d = ImageDraw.Draw(im)
d.rectangle([${w}*0.3, ${h}*0.3, ${w}*0.6, ${h}*0.5], fill=(int(240*${k}), int(200*${k}), int(40*${k})))
d.rectangle([0, ${h}*0.8, ${w}, ${h}], fill=(int(40*${k}), int(90*${k}), int(200*${k})))
im.save(${JSON.stringify(file)})`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
};

test("a frame against itself: no difference, nothing flagged; a darker frame: brightness flagged, a sheet drawn", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-look-"));
  const ref = path.join(dir, "ref.png"), same = path.join(dir, "same.png"), dark = path.join(dir, "dark.png");
  draw(ref, 400, 860, 1); draw(same, 375, 812, 1); draw(dark, 375, 812, 0.55);
  const a = py([LOOK, ref, same, path.join(dir, "sheet-same.png"), "--json"]);
  assert.equal(a.status, 0, a.stderr);
  const sa = JSON.parse(a.stdout);
  assert.ok(Math.abs(sa.brightness.change) < 0.03, JSON.stringify(sa.brightness));
  assert.ok(sa.palette.distance < 0.1, JSON.stringify(sa.palette));
  assert.deepEqual(sa.flags, []);
  const b = py([LOOK, ref, dark, path.join(dir, "sheet-dark.png"), "--json"]);
  assert.equal(b.status, 0, b.stderr);
  const sb = JSON.parse(b.stdout);
  assert.ok(sb.brightness.change < -0.3, JSON.stringify(sb.brightness));
  assert.ok(sb.flags.some((f) => /darker/.test(f)), JSON.stringify(sb.flags));
  assert.ok(sb.difference.mean > sa.difference.mean);
  assert.ok(fs.statSync(path.join(dir, "sheet-dark.png")).size > 1000);
});

test("a missing frame says which one", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-look-"));
  const r = py([LOOK, path.join(dir, "nope.png"), path.join(dir, "nope2.png"), path.join(dir, "s.png"), "--json"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /nope\.png/);
});
