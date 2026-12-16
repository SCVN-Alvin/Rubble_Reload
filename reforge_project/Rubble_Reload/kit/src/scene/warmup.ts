// Kit (lifted from v2's world/warmup.ts). Shader warm-up. Babylon compiles a material's program the first time a mesh is drawn with it, so everything that
// appears later (the drill, rail, excavator, pooled ores/ingots/bills, effects) compiled in the middle of play: 40–90 ms
// frames on the Galaxy S21+ at the first dig, sale, pad, drill swap and rail. Compiling all of it before the first
// frame cost 1.5 s of blank screen there (Mali compiles synchronously: no KHR_parallel_shader_compile), so it runs
// after the first frame instead.
// 009 Q-003-23 (D-075): an iPhone XS (A12) takes 50–230 ms per program, on the main thread, with or without parallel
// compile: the first frame drew without ≈ 10 materials (sand, blocks, pad) and the next one froze 2 s compiling them.
// So the opening view is compiled before the first frame (precompileView), and the rest after it one heavy program at a
// time with a few smooth frames between (warmUp).
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";

const compiled = (scene: Scene) => Object.keys((scene.getEngine() as unknown as { _compiledEffects: object })._compiledEffects).length;
const done = new Set<string>(); // "mesh uniqueId:instances" already compiled before the first frame
// the shadow map's casters as they are when compiled: one disposed meanwhile (a rig instance a game took apart) or
// without sub-meshes made forceCompilation throw (009 M6)
const prune = (shadows: ShadowGenerator) => { const l = shadows.getShadowMap()?.renderList; if (l) for (let i = l.length - 1; i >= 0; i--) if (l[i].isDisposed() || !l[i].subMeshes?.length) l.splice(i, 1); };

/** a mesh's compile job(s): its own material, as drawn by itself and/or through instances */
function jobs(m: Mesh, variants: boolean[]): { key: string; run: () => Promise<unknown> }[] {
  if (!m.material || !m.getTotalVertices()) return [];
  return variants.map((useInstances) => ({ key: `${m.uniqueId}:${useInstances}`, run: () => m.material!.forceCompilationAsync(m, { useInstances }).catch(() => undefined) }));
}

/**
 * Before the first frame: compile what the opening view draws (enabled, visible meshes and instances inside the
 * camera's view, its ortho size scaled by `grow`), everything under `alsoUnder` (e.g. a guide arrow shown at once, still
 * disabled) and the shadow map's programs. Particle systems wait for warmUp, which starts with them.
 * The camera must stand where the first frame will see from. Returns the programs compiled.
 */
export async function precompileView(scene: Scene, camera: Camera, shadows: ShadowGenerator, alsoUnder: (TransformNode | undefined)[] = [], grow = 1): Promise<number> {
  const before = compiled(scene);
  const o = { l: camera.orthoLeft, r: camera.orthoRight, t: camera.orthoTop, b: camera.orthoBottom };
  if (o.l != null && o.r != null && o.t != null && o.b != null) { camera.orthoLeft = o.l * grow; camera.orthoRight = o.r * grow; camera.orthoTop = o.t * grow; camera.orthoBottom = o.b * grow; }
  scene.setTransformMatrix(camera.getViewMatrix(true), camera.getProjectionMatrix(true));
  const planes = Frustum.GetPlanes(scene.getTransformMatrix());
  camera.orthoLeft = o.l; camera.orthoRight = o.r; camera.orthoTop = o.t; camera.orthoBottom = o.b;
  camera.getProjectionMatrix(true);
  const extra = new Set<AbstractMesh>(alsoUnder.flatMap((n) => (n ? n.getChildMeshes(false) : [])));
  const list: { key: string; run: () => Promise<unknown> }[] = [];
  for (const m of scene.meshes) {
    const forced = extra.has(m);
    if (!forced && (!m.isEnabled() || !m.isVisible || !m.isInFrustum(planes))) continue;
    if (m instanceof InstancedMesh) list.push(...jobs(m.sourceMesh, [true]));
    else if (m instanceof Mesh) list.push(...jobs(m, [false]));
  }
  for (const j of list) if (!done.has(j.key)) { done.add(j.key); await j.run(); }
  prune(shadows);
  await shadows.forceCompilationAsync({ useInstances: false });
  await shadows.forceCompilationAsync({ useInstances: true });
  return compiled(scene) - before;
}

/**
 * After the first frame: everything else (hidden library meshes, pools, later unlocks), the meshes enabled now first.
 * One job at a time; a job whose compile took over `heavyMs` of the frame is followed by `gapFrames` frames of plain
 * play, so a slow GPU driver shows short, spaced hitches instead of a freeze.
 */
export async function warmUp(scene: Scene, shadows: ShadowGenerator, opts: { gapFrames?: number; heavyMs?: number } = {}): Promise<number> {
  const gap = opts.gapFrames ?? 3, heavy = opts.heavyMs ?? 12;
  const before = compiled(scene);
  const meshes = scene.meshes.filter((m): m is Mesh => !(m instanceof InstancedMesh) && m instanceof Mesh);
  meshes.sort((a, b) => Number(b.isEnabled(false)) - Number(a.isEnabled(false)));
  const list: { key: string; run: () => Promise<unknown> }[] = [];
  // hidden library meshes are only ever drawn through instances (item pool, layout); compile both variants
  // (a thin-instanced mesh only ever draws with instances: compiled without them, its copies drew nothing afterwards: 009's
  // stone chunks, the FX objects' mesh particles)
  for (const m of meshes) list.push(...jobs(m, m.instances.length > 0 || m.hasThinInstances ? [true] : m.isEnabled(false) ? [false] : [false, true]));
  // the shadow map's casters as they are when the job runs (the warm-up is spread over frames)
  list.push({ key: "shadow:false", run: () => { prune(shadows); return shadows.forceCompilationAsync({ useInstances: false }); } }, { key: "shadow:true", run: () => { prune(shadows); return shadows.forceCompilationAsync({ useInstances: true }); } });
  const frame = () => new Promise((r) => scene.onAfterRenderObservable.addOnce(r));
  await frame();
  // particle systems first (the first mining hit needs them within a second or two); each creates its program in isReady()
  for (const ps of scene.particleSystems) { const t = performance.now(); ps.isReady(); if (performance.now() - t > heavy) for (let i = 0; i < gap; i++) await frame(); }
  for (const j of list) {
    if (done.has(j.key)) continue;
    done.add(j.key);
    const t = performance.now();
    const p = j.run(); // the compile itself happens in this call (WebGL links synchronously here)
    const spent = performance.now() - t;
    await p;
    if (spent > heavy) for (let i = 0; i < gap; i++) await frame();
  }
  return compiled(scene) - before;
}
