// camera-sweep.js — G-11 (PLAYABLE v0.3): is any visible geometry cut by the camera's near or far plane anywhere the
// camera can look? Evaluated in the page by check/camera-sweep.mjs (lifted from 009's tools, generalised). It takes the
// live camera's offset from its target (the test handle's pk.camera.target), orientation, clipping planes and
// orthographic extents (normal, then each extra zoom), moves that frame's target over the map (every `step` u, within
// the scenery's extent clipped to `xr` / `zr`), and for every vertex of the static geometry (meshes, instances and thin
// instances; skinned characters and names starting with `skip` left out) checks whether it lies inside the frame's width
// and height yet nearer than minZ or farther than maxZ. Returns the counts per mesh.
(async (step = 2, zooms = [0], xr = [-1e9, 1e9], zr = [-1e9, 1e9], skip = "item:") => {
  await new Promise((r) => { const w = () => (window.pk ? r() : setTimeout(w, 100)); w(); });
  const sc = pk.scene, cam = sc.activeCamera, gc = pk.camera, V = cam.position.constructor;
  cam.computeWorldMatrix(true);
  const fwd = cam.getDirection(V.Forward()), right = cam.getDirection(V.Right()), up = cam.getDirection(V.Up());
  const back = cam.position.subtract(gc.target); // the camera's offset from its target
  // every static vertex in world space (skinned meshes move; the sweep is about the scenery)
  const pts = [], names = [], seen = new Set();
  const add = (mesh, m) => {
    const pos = mesh.getVerticesData("position"); if (!pos) return;
    let id = names.indexOf(mesh.name); if (id < 0) { id = names.length; names.push(mesh.name); }
    for (let i = 0; i < pos.length; i += 3) {
      const v = V.TransformCoordinates(new V(pos[i], pos[i + 1], pos[i + 2]), m);
      const k = `${Math.round(v.x * 4)},${Math.round(v.y * 4)},${Math.round(v.z * 4)}`; // a quarter-unit grid: duplicates out
      if (seen.has(k)) continue; seen.add(k); pts.push(v.x, v.y, v.z, id);
    }
  };
  for (const mesh of sc.meshes) {
    if (!mesh.isEnabled() || mesh.skeleton || (skip && mesh.name.startsWith(skip))) continue;
    if (mesh.getClassName() === "InstancedMesh") { if (mesh.isVisible) add(mesh.sourceMesh, mesh.computeWorldMatrix(true)); continue; }
    const thin = mesh.thinInstanceCount > 0 ? mesh.thinInstanceGetWorldMatrices() : null;
    if (thin) { const w = mesh.computeWorldMatrix(true); for (const t of thin) add(mesh, t.multiply(w)); }
    else if (mesh.isVisible && mesh.getTotalVertices() > 0) add(mesh, mesh.computeWorldMatrix(true));
  }
  // the map's extent from the scenery itself
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < pts.length; i += 4) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 2]); z1 = Math.max(z1, pts[i + 2]); }
  const hits = {}; let frames = 0, cut = 0, minDepth = Infinity, maxDepth = -Infinity;
  for (const zoom of zooms) {
    const halfH = cam.orthoTop + zoom, halfW = (cam.orthoRight - cam.orthoLeft) / 2 * (halfH / cam.orthoTop);
    for (let tx = Math.max(x0, xr[0]); tx <= Math.min(x1, xr[1]); tx += step) for (let tz = Math.max(z0, zr[0]); tz <= Math.min(z1, zr[1]); tz += step) {
      frames++;
      const cx = tx + back.x, cy = back.y, cz = tz + back.z; let bad = false;
      for (let i = 0; i < pts.length; i += 4) {
        const dx = pts[i] - cx, dy = pts[i + 1] - cy, dz = pts[i + 2] - cz;
        const sx = dx * right.x + dy * right.y + dz * right.z, sy = dx * up.x + dy * up.y + dz * up.z;
        if (Math.abs(sx) > halfW || Math.abs(sy) > halfH) continue; // off screen
        const d = dx * fwd.x + dy * fwd.y + dz * fwd.z;
        minDepth = Math.min(minDepth, d); maxDepth = Math.max(maxDepth, d);
        if (d < cam.minZ || d > cam.maxZ) { const n = names[pts[i + 3]]; hits[n] = (hits[n] ?? 0) + 1; bad = true; }
      }
      if (bad) cut++;
    }
  }
  return JSON.stringify({ vertices: pts.length / 4, meshes: names.length, frames, framesWithCuts: cut, depth: [+minDepth.toFixed(1), +maxDepth.toFixed(1)], planes: [cam.minZ, cam.maxZ], map: [x0, x1, z0, z1].map((v) => +v.toFixed(0)), hits });
})
