// frame-probe.mjs — D-230 Q3: what a director should never have to point out, measured on every staged state of a
// milestone's evidence (capture/evidence-run.mjs runs it in the page beside each still). The deep dive found 27 % of the
// directors' notes were defects the AI could have caught itself (objects floating or passing through each other, a
// landscape view that shows the portrait game three times, an empty grey plane, the fps counter in the picture).
//   - debug: a debug overlay on screen (the kit's fps counter `[data-pk=fps]`, text like "60 fps", Babylon's inspector):
//     the state fails;
//   - tiled: the frame repeats side by side (thirds or halves alike): a finding;
//   - flat: one flat colour fills most of the frame (an empty view): a finding;
//   - floating / overlaps: a placed object whose lowest point is above whatever is under its middle, or two solid objects
//     inside each other: findings, each named, for the AI to look at in the still (a sign on a wall floats on purpose).
// The analysis is plain functions over numbers, tested in Node (frame-probe.test.mjs), and sent into the page as text.
// A heuristic, not proof: the review still looks at every still.

/** the share of the grid taken by its most common colour (each channel in steps of 16); grid: rows of [r, g, b] */
export function flatShare(grid) {
  const n = new Map(); let all = 0;
  for (const row of grid) for (const [r, g, b] of row) { const k = `${r >> 4},${g >> 4},${b >> 4}`; n.set(k, (n.get(k) ?? 0) + 1); all++; }
  return all ? Math.max(...n.values()) / all : 0;
}

/** whether the frame is the same picture side by side: its thirds (or halves) alike while each part holds a picture */
export function tiled(grid) {
  const h = grid.length, w = grid[0]?.length ?? 0;
  if (w < 6 || h < 2) return false;
  const diff = (a0, b0, span) => { let d = 0, k = 0; for (let y = 0; y < h; y++) for (let x = 0; x < span; x++) { const p = grid[y][a0 + x], q = grid[y][b0 + x]; d += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); k += 3; } return d / k; };
  // how much a part varies inside itself (a flat frame's thirds are alike without being a picture)
  const spread = (a0, span) => { let s = 0, k = 0, m = [0, 0, 0], c = 0; for (let y = 0; y < h; y++) for (let x = 0; x < span; x++) { const p = grid[y][a0 + x]; m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; c++; } m = m.map((v) => v / c); for (let y = 0; y < h; y++) for (let x = 0; x < span; x++) { const p = grid[y][a0 + x]; s += Math.abs(p[0] - m[0]) + Math.abs(p[1] - m[1]) + Math.abs(p[2] - m[2]); k += 3; } return s / k; };
  const t = Math.floor(w / 3), half = Math.floor(w / 2);
  const thirds = spread(0, t) > 12 && diff(0, t, t) < 8 && diff(t, 2 * t, t) < 8;
  const halves = spread(0, half) > 12 && diff(0, w - half, half) < 6;
  return thirds || halves;
}

/** whether a picture is a sheet of stills rather than one frame (the deep dive's covers: Smash Down 014's three stills
 * side by side, portrait, landscape, portrait; Suzy 018's titled board of two): its outer thirds alike while each holds a
 * picture, or a border of one colour that also runs through the inside as a gutter between panels */
export function sheetLike(grid) { return !!sheetReason(grid); }
/** why a picture is a sheet ("thirds", "cuts", "panels", "gutter"), or null */
export function sheetReason(grid) {
  const h = grid.length, w = grid[0]?.length ?? 0;
  if (w < 9 || h < 6) return null;
  const near = (p, q, tol) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) <= tol;
  const t = Math.floor(w / 3);
  let d = 0, dm = 0, k = 0, s = 0, m = [0, 0, 0], c = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < t; x++) { const p = grid[y][x], q = grid[y][w - t + x], r = grid[y][t + x]; d += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); dm += Math.abs(p[0] - r[0]) + Math.abs(p[1] - r[1]) + Math.abs(p[2] - r[2]); k += 3; m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; c++; }
  m = m.map((v) => v / c);
  for (let y = 0; y < h; y++) for (let x = 0; x < t; x++) { const p = grid[y][x]; s += Math.abs(p[0] - m[0]) + Math.abs(p[1] - m[1]) + Math.abs(p[2] - m[2]); }
  // the outer thirds alike and busy, the middle another picture (a sky or ground running across a frame is alike everywhere)
  if (s / (c * 3) > 12 && d / k < 10 && dm / k > 25) return "thirds";
  // hard cuts top to bottom: panels laid side by side with no gutter (Smash Down 014); a frame of a game has hardly any
  const darkBorder = () => { const r = [...grid[0], ...grid[h - 1], ...grid.map((row) => row[0]), ...grid.map((row) => row[w - 1])]; return r.filter((p) => p[0] + p[1] + p[2] < 150).length / r.length >= 0.6; };
  const cut = (x) => { let n = 0; for (let y = 0; y < h; y++) { const p = grid[y][x - 1], q = grid[y][x + 1]; if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) > 90) n++; } return n / h; };
  const cuts = [];
  for (let x = 2; x < w - 2; x++) if (cut(x) >= 0.75) { cuts.push(x); x += 2; }
  // three or more cuts inside a dark border: panels on a board (the kit's sheet tool, Suzy 018's cover); a game's own
  // frame cut by a tower or a pillar (Dragon Burst's board between skies) has no dark border round it
  if (cuts.length >= 3 && darkBorder()) return "cuts";
  if (cuts.length === 2) {
    // the panels at both ends the same picture, a busy one (a portrait board between two skies is one frame: Dragon Burst)
    const L = cuts[0], R = w - 1 - cuts[1], span = Math.min(L, R);
    if (span >= 4 && Math.abs(L - R) <= 3) {
      let dd = 0, kk = 0, mm = [0, 0, 0], cc = 0, ss = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < span; x++) { const p = grid[y][x], q = grid[y][cuts[1] + 1 + x]; dd += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]); kk += 3; mm[0] += p[0]; mm[1] += p[1]; mm[2] += p[2]; cc++; }
      mm = mm.map((v) => v / cc);
      for (let y = 0; y < h; y++) for (let x = 0; x < span; x++) { const p = grid[y][x]; ss += Math.abs(p[0] - mm[0]) + Math.abs(p[1] - mm[1]) + Math.abs(p[2] - mm[2]); }
      if (dd / kk < 14 && ss / (cc * 3) > 20) return "panels";
    }
  }
  // a gutter: a narrow inside column of the border's one colour, with picture on both sides (Suzy 018's board)
  const ring = [];
  for (let x = 0; x < w; x++) ring.push(grid[0][x], grid[h - 1][x]);
  for (let y = 1; y < h - 1; y++) ring.push(grid[y][0], grid[y][w - 1]);
  const counts = new Map();
  for (const p of ring) { const key = `${p[0] >> 4},${p[1] >> 4},${p[2] >> 4}`; counts.set(key, [(counts.get(key)?.[0] ?? 0) + 1, p]); }
  const [n, colour] = [...counts.values()].sort((a, b) => b[0] - a[0])[0];
  if (n / ring.length < 0.6) return null;
  const share = (x) => { let on = 0; for (let y = 0; y < h; y++) if (near(grid[y][x], colour, 18)) on++; return on / h; };
  const cols = Array.from({ length: w }, (_, x) => share(x));
  for (let x = 3; x < w - 3; x++) {
    if (cols[x] < 0.9) continue;
    const left = Math.min(...cols.slice(Math.max(0, x - 6), x - 1)), right = Math.min(...cols.slice(x + 2, Math.min(w, x + 7)));
    if (left < 0.5 && right < 0.5) return "gutter";
  }
  return null;
}

/** objects floating above what is under them, and solid objects inside each other.
 * objs: [{ name, min: [x, y, z], max: [x, y, z], ground: y | null }] (ground: the top of what is under its middle) */
export function contact(objs, o = {}) {
  const floatTol = o.floatTol ?? 0.08, overlapShare = o.overlapShare ?? 0.3, top = o.top ?? 10;
  const size = (b) => [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  const floating = [];
  for (const b of objs) {
    if (b.ground == null) continue;
    const gap = b.min[1] - b.ground, [, sy] = size(b);
    if (gap > Math.max(floatTol, 0.05 * sy)) floating.push({ name: b.name, gap: Math.round(gap * 100) / 100 });
  }
  // solid: taller than a tenth of its footprint's smaller side (a floor, a pad, a decal is flat and lies under things)
  const solid = objs.filter((b) => { const [sx, sy, sz] = size(b); return sy > 0.1 * Math.min(sx, sz) && sx * sy * sz > 1e-6; });
  const overlaps = [];
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const a = solid[i], b = solid[j];
    const ix = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]), iy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]), iz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
    if (ix <= 0 || iy <= 0 || iz <= 0) continue;
    const va = size(a).reduce((x, y) => x * y), vb = size(b).reduce((x, y) => x * y), share = (ix * iy * iz) / Math.min(va, vb);
    if (share >= overlapShare) overlaps.push({ a: a.name, b: b.name, share: Math.round(share * 100) / 100 });
  }
  floating.sort((x, y) => y.gap - x.gap); overlaps.sort((x, y) => y.share - x.share);
  return { floating: floating.slice(0, top), overlaps: overlaps.slice(0, top) };
}

/** the page side, as an expression: a Promise of { colours, flat, tiled, debug, floating, overlaps } for the frame on screen.
 * `colours` is the not-blank count the evidence run always took (distinct colours on a 12 × 12 grid) */
export const PROBE = `(async () => {
  const flatShare = ${flatShare.toString()};
  const tiled = ${tiled.toString()};
  const contact = ${contact.toString()};
  const e = pk.engine, scene = pk.scene;
  const px = await new Promise((r) => scene.onAfterRenderObservable.addOnce(() => {
    const gl = e._gl, w = e.getRenderWidth(), h = e.getRenderHeight(), buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); r({ w, h, buf });
  }));
  const at = (x, y) => { const i = (Math.min(px.h - 1, Math.floor(y)) * px.w + Math.min(px.w - 1, Math.floor(x))) * 4; return [px.buf[i], px.buf[i + 1], px.buf[i + 2]]; };
  const seen = new Set(); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) seen.add(at((i + .5) * px.w / 12, (j + .5) * px.h / 12).join());
  const gw = px.w >= px.h ? 48 : 27, gh = px.w >= px.h ? 27 : 48, grid = [];
  for (let y = 0; y < gh; y++) { const row = []; for (let x = 0; x < gw; x++) row.push(at((x + .5) * px.w / gw, (y + .5) * px.h / gh)); grid.push(row); }
  const debug = [];
  if (document.querySelector('[data-pk="fps"]')) debug.push("the fps counter");
  if (/\\b\\d{1,3}\\s?fps\\b/i.test(document.body.innerText || "")) debug.push("text like '60 fps'");
  if (scene.debugLayer && scene.debugLayer.isVisible && scene.debugLayer.isVisible()) debug.push("Babylon's inspector");
  const objs = [];
  // only where the kit's World and camera are (a project built otherwise is judged by its stills alone)
  const can = pk.world && pk.world.nodes && pk.camera && pk.camera.camera && pk.camera.camera.getForwardRay && scene.pickWithRay;
  const nodes = can ? pk.world.nodes : new Map(), all = new Set(nodes.values());
  const RayOf = can ? pk.camera.camera.getForwardRay().constructor : null, V3 = can ? pk.camera.target.constructor : null;
  for (const [name, t] of nodes) {
    // a layout root only: anything under another object (by its path, or any ancestor: a rig's armature) is judged with it
    if ([...nodes.keys()].some((k) => k !== name && name.startsWith(k + "/"))) continue;
    let up = t.parent, inside = false; while (up && !inside) { inside = all.has(up); up = up.parent; }
    if (inside) continue;
    if (!t.isEnabled || !t.isEnabled()) continue;
    const meshes = (t.getChildMeshes ? t.getChildMeshes(false) : []).filter((m) => m.isEnabled() && m.isVisible && m.getTotalVertices() > 0);
    if (t.getTotalVertices && t.getTotalVertices() > 0 && t.isVisible) meshes.push(t);
    if (!meshes.length) continue;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const m of meshes) { m.computeWorldMatrix(true); const bb = m.getBoundingInfo().boundingBox, lo = bb.minimumWorld.asArray(), hi = bb.maximumWorld.asArray(); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], lo[k]); max[k] = Math.max(max[k], hi[k]); } }
    const own = new Set(meshes);
    // what is under its middle: a ray down from just above its lowest point (a roof over it is never its ground)
    const hit = scene.pickWithRay(new RayOf(new V3((min[0] + max[0]) / 2, min[1] + 0.05, (min[2] + max[2]) / 2), new V3(0, -1, 0), 500), (m) => m.isEnabled() && m.isVisible && !own.has(m) && m.getTotalVertices() > 0);
    objs.push({ name, min, max, ground: hit && hit.hit && hit.pickedPoint ? hit.pickedPoint.y : null });
  }
  const c = contact(objs);
  return { colours: seen.size, flat: Math.round(flatShare(grid) * 100) / 100, tiled: tiled(grid), debug, floating: c.floating, overlaps: c.overlaps };
})()`;
