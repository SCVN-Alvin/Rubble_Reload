// Kit, dev only (?parts on the dev server; never in the shipped file). The project's parts as the game draws them, so a
// reference study (M0) checks each one against the reference before anything is planned (D-112, A-S6a-02): every mesh of
// every model file and every rig, under the project's own materials, lights and camera angle.
//   ?parts                         all parts in rows, each numbered and listed (name, family, size)
//   ?parts&node=<layout path>&clip=<clip>  a placed vehicle or machine playing a clip, retargeted onto its nodes by name as
//                                  the game does (systems/anim.ts): a vehicle's Idle, Dig, Move move its parts, not a skeleton
//   ?parts&node=<layout path>      one placed object as the game builds it (a vehicle with its wheels, its materials), alone,
//                                  framed on it (&size=<ortho size> to frame it by hand); scenery drawn as thin instances
//                                  cannot be isolated: look at it in the lineup or the game
//   ?parts&focus=<name>            one model's mesh alone at the game camera's portrait size (landscape when the window is wide)
//   ?parts&focus=<rig>&clip=<clip> a skinned rig playing one of its clips, looping (a character's Run, Drive)
//   &turn=<deg>                    the part turned about its up axis (a side the reference shows)
// `window.pk.parts` lists what is there: { parts: [{ n, name, family, kind, size }], clips: [name] }.
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { MaterialDef } from "./materials";
import type { Layout } from "./layout";
import type { Started } from "./start";
import { Clips } from "../systems/anim";

type Part = { n: number; name: string; family: string; kind: "mesh" | "rig"; node: TransformNode | AbstractMesh; size: number[] };

export function partsView(s: Started, o: { defs: Record<string, MaterialDef>; layout: Layout; sizes: { portrait: number; landscape: number } }) {
  const q = new URLSearchParams(location.search), focus = q.get("focus"), clip = q.get("clip"), turn = Number(q.get("turn") ?? 0), nodePath = q.get("node");
  if (nodePath) return placedView(s, nodePath, clip, o.sizes);
  // the game's own nodes hidden: only the parts show
  for (const node of s.world.nodes.values()) if (!node.parent) node.setEnabled(false);
  // a mesh wears the material its first placement in the layout gives it (as in the game), else the one the model names
  // when the project defines it, else the model's own
  const usedMat = new Map<string, string>();
  for (const n of o.layout.nodes as { mesh?: string; rig?: string; mats?: string[] }[]) { const k = n.rig ?? n.mesh; if (k && n.mats?.[0] && !usedMat.has(k)) usedMat.set(k, n.mats[0]); }
  const dress = (m: AbstractMesh, key: string) => { const name = usedMat.get(key) ?? m.material?.name; if (name && (o.defs[name] || usedMat.has(key))) m.material = s.materials.get(name); m.receiveShadows = true; s.lighting.addCaster(m as Mesh); };
  const parts: Part[] = [];
  let n = 0;
  for (const lib of s.libraries.values()) for (const [name, src] of lib.meshes) {
    if (focus && name !== focus) continue;
    const m = src.clone(`${name}@parts`, null, true) as Mesh;
    m.isVisible = true; m.setEnabled(true); m.parent = null; m.position.setAll(0); dress(m, name);
    parts.push({ n: ++n, name, family: lib.family, kind: "mesh", node: m, size: [] });
  }
  for (const [name, rig] of s.rigs) {
    if (focus && name !== focus) continue;
    rig.root.setEnabled(true); rig.root.parent = null; rig.root.position.setAll(0);
    for (const m of rig.meshes) dress(m, name);
    parts.push({ n: ++n, name, family: "rig", kind: "rig", node: rig.root, size: [] });
  }
  if (!parts.length) console.error(`[parts] no part named ${focus}`);
  // everything else hidden too (the game's merged scenery is not under the world's nodes)
  const keep = new Set<unknown>();
  for (const p of parts) { keep.add(p.node); for (const c of p.node.getChildMeshes(false)) keep.add(c); }
  for (const m of s.scene.meshes) if (!keep.has(m)) m.setEnabled(false);
  // sizes, then rows (the widest part sets the cell)
  for (const p of parts) {
    p.node.rotation.y += (turn * Math.PI) / 180;
    const { min, max } = p.node.getHierarchyBoundingVectors(true);
    p.size = [max.x - min.x, max.y - min.y, max.z - min.z].map((v) => Math.round(v * 100) / 100);
  }
  // rows packed by each part's own width (one ground tile no longer shrinks every other part to a dot)
  const gap = 1, rowWidth = Math.max(8, Math.sqrt(parts.reduce((a, p) => a + (Math.max(p.size[0], 1) + gap) * (Math.max(p.size[2], 1) + gap), 0)) * 1.3);
  let x = 0, z = 0, rowDepth = 0, maxX = 0;
  for (const p of parts) {
    if (focus) break;
    const w = Math.max(p.size[0], 0.5), d = Math.max(p.size[2], 0.5);
    if (x > 0 && x + w > rowWidth) { x = 0; z -= rowDepth + gap * 2; rowDepth = 0; }
    p.node.position.set(x + w / 2, 0, z - d / 2);
    x += w + gap; rowDepth = Math.max(rowDepth, d); maxX = Math.max(maxX, x);
  }
  const depth = -z + rowDepth;
  // the camera at the game's angle, on the parts
  const centre = focus ? new Vector3(0, (parts[0]?.size[1] ?? 0) / 2, 0) : new Vector3(maxX / 2, 0, -depth / 2);
  const wide = innerWidth > innerHeight;
  const base = wide ? o.sizes.landscape : o.sizes.portrait;
  // all parts: the whole lineup in view; one part: framed on it (&size=<ortho size> to frame it by hand)
  const want = focus ? Number(q.get("size")) || Math.max(1.5, Math.max(...(parts[0]?.size ?? [2])) * 0.85) : Math.max(maxX, depth) * 0.75 + 2;
  const place = () => { s.camera.target.copyFrom(centre); s.camera.setZoom(focus ? want - base : Math.max(0, want - base)); };
  place();
  s.scene.onBeforeRenderObservable.add(place);
  // a clip, looping, bound by name onto the rig shown (as the game binds it: two rigs in one file share bone names, and
  // the clip as loaded drives the first one's), the rig under its loader root (no mirror)
  const clipName = clip ? s.clips.map((g) => g.name).find((n) => n === clip || n.endsWith(`_${clip}`) || n.endsWith(`|${clip}`)) : undefined;
  const clips = clipName ? new Clips(s.clips) : null;
  const playing = clipName ? parts.filter((p) => p.kind === "rig").map((p) => clips!.retarget(clipName, p.node, false)).filter((g): g is NonNullable<typeof g> => !!g) : [];
  for (const g of playing) g.start(true);
  if (clip && !playing.length) console.error(`[parts] no clip named ${clip} (clips: ${s.clips.map((g) => g.name).join(", ")})`);
  // numbers over the parts, and the list
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;font:12px -apple-system,Helvetica,sans-serif;color:#111";
  document.body.appendChild(box);
  const tags = parts.map((p) => { const t = document.createElement("div"); t.textContent = focus ? `${p.name} (${p.family})${clip ? ` · ${clip}` : ""}` : String(p.n); t.style.cssText = "position:absolute;background:#fffc;padding:1px 4px;border-radius:3px;transform:translate(-50%,-100%)"; box.appendChild(t); return t; });
  s.scene.onAfterRenderObservable.add(() => {
    const cam = s.scene.activeCamera!, w = s.engine.getRenderWidth(), h = s.engine.getRenderHeight(), k = innerWidth / w;
    parts.forEach((p, i) => { const top = p.node.getAbsolutePosition().add(new Vector3(0, p.size[1], 0)); const v = Vector3.Project(top, Matrix.IdentityReadOnly, cam.getTransformationMatrix(), cam.viewport.toGlobal(w, h)); tags[i].style.left = `${v.x * k}px`; tags[i].style.top = `${v.y * k}px`; });
  });
  const list = parts.map((p) => ({ n: p.n, name: p.name, family: p.family, kind: p.kind, size: p.size }));
  (window as unknown as { pk?: Record<string, unknown> }).pk ??= {};
  (window as unknown as { pk: Record<string, unknown> }).pk.parts = { parts: list, clips: s.clips.map((g) => g.name) };
  console.log(`[parts] ${parts.length} part(s)${focus ? `: ${focus}` : ""}${playing.length ? `, playing ${playing.map((g) => g.name).join(", ")}` : ""}`);
  for (const p of list) console.log(`[parts] ${p.n} · ${p.family}/${p.name} · ${p.size.join(" × ")}`);
}

/** one placed object as the game builds it (its parts assembled, its materials), everything else hidden, at the game
 * camera's angle and size; a rig under it plays `clip` */
function placedView(s: Started, path: string, clip: string | null, sizes: { portrait: number; landscape: number }) {
  const root = s.world.nodes.get(path);
  if (!root) { console.error(`[parts] no layout node ${path}`); return; }
  const keep = new Set<unknown>(root.getChildMeshes(false));
  for (const m of s.world.meshes.values()) if (m === root || (m as AbstractMesh).isDescendantOf?.(root)) keep.add(m);
  for (const m of s.scene.meshes) if (!keep.has(m)) m.setEnabled(false);
  const { min, max } = root.getHierarchyBoundingVectors(true);
  const centre = min.add(max).scale(0.5), size = max.subtract(min);
  // framed on the object (closer than the game's view when it is small); &size=<ortho size> to frame it by hand
  const want = Number(new URLSearchParams(location.search).get("size")) || Math.max(2, Math.max(size.x, size.y, size.z) * 0.85);
  const place = () => { s.camera.target.copyFrom(centre); s.camera.setZoom(want - (innerWidth > innerHeight ? sizes.landscape : sizes.portrait)); };
  place();
  s.scene.onBeforeRenderObservable.add(place);
  // a clip retargeted onto the placed object's nodes by name, as the game plays it (a layout node is outside the loader's
  // mirrored root: mirror)
  const name = clip ? s.clips.map((g) => g.name).find((n) => n === clip || n.endsWith(`_${clip}`) || n.endsWith(`|${clip}`)) : undefined;
  const g = name ? new Clips(s.clips).retarget(name, root, true) : null;
  const playing = g ? [g] : [];
  for (const x of playing) x.start(true);
  if (clip && !g) console.error(`[parts] clip ${clip} did not bind to ${path} (clips: ${s.clips.map((x) => x.name).join(", ")})`);
  (window as unknown as { pk?: Record<string, unknown> }).pk ??= {};
  (window as unknown as { pk: Record<string, unknown> }).pk.parts = { node: path, size: [size.x, size.y, size.z].map((v) => Math.round(v * 100) / 100), clips: s.clips.map((g) => g.name) };
  console.log(`[parts] ${path}: ${keep.size} mesh(es), ${[size.x, size.y, size.z].map((v) => v.toFixed(2)).join(" × ")}${playing.length ? `, playing ${playing.map((g) => g.name).join(", ")}` : ""}`);
}

