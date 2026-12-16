// Kit. Dev only: a mesh's thumbnail (the Scene Assets window's tiles, the Project panel's): its geometry copied into a
// small scene of its own, framed from above at Unity's preview angle, drawn once and kept as an image (one per mesh and
// material, made in turn). A prefab's thumbnail is the same, with the objects of one of its instances in it.
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Material } from "@babylonjs/core/Materials/material";

/** what a material paints with, whichever kind it is: StandardMaterial's diffuse, PBRMaterial's albedo (009's are PBR,
 * and read as StandardMaterial they came out white). The preview and the thumbnails draw a flat stand-in from these. */
export function paintOf(material: Material | null): { tex: Texture | null; color: Color3 | null; emissive: Color3 | null } {
  const m = material as unknown as { diffuseTexture?: Texture; albedoTexture?: Texture; diffuseColor?: Color3; albedoColor?: Color3; emissiveColor?: Color3 } | null;
  return { tex: (m?.diffuseTexture ?? m?.albedoTexture ?? null) as Texture | null, color: m?.diffuseColor ?? m?.albedoColor ?? null, emissive: m?.emissiveColor ?? null };
}

const SIZE = 128;
let stage: { engine: Engine; scene: Scene; cam: ArcRotateCamera; canvas: HTMLCanvasElement } | null = null;
const made = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

const setUp = () => {
  if (stage) return stage;
  const canvas = document.createElement("canvas"); canvas.width = SIZE; canvas.height = SIZE;
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, adaptToDeviceRatio: false, alpha: true, premultipliedAlpha: false });
  const scene = new Scene(engine); scene.clearColor = new Color4(0, 0, 0, 0); // transparent: the tile's own ground shows
  const cam = new ArcRotateCamera("thumb", -Math.PI * 0.75, Math.PI * 0.36, 3, Vector3.Zero(), scene); cam.minZ = 0.01;
  const sky = new HemisphericLight("thumb-sky", new Vector3(0.2, 1, 0.1), scene); sky.intensity = 1.1; sky.groundColor = new Color3(0.45, 0.45, 0.5);
  const sun = new DirectionalLight("thumb-sun", new Vector3(-0.5, -1, 0.6), scene); sun.intensity = 0.9;
  return (stage = { engine, scene, cam, canvas });
};

/** the thumbnail of a mesh drawn with a material's colour and texture (a data URL; one per key, made once) */
export function meshThumb(key: string, src: Mesh, material: Material | null): Promise<string> {
  const had = made.get(key); if (had) return had;
  const job = queue.then(() => draw(src, material)).catch(() => "");
  queue = job; made.set(key, job);
  return job;
}

async function draw(src: Mesh, material: Material | null): Promise<string> {
  if (!src.getTotalVertices()) return "";
  const { scene, cam, canvas } = setUp();
  const m = part(scene, src, material);
  m.scaling.copyFrom(src.scaling); m.rotationQuaternion = src.rotationQuaternion?.clone() ?? null; if (!m.rotationQuaternion) m.rotation.copyFrom(src.rotation);
  m.computeWorldMatrix(true); m.refreshBoundingInfo();
  const bb = m.getBoundingInfo().boundingBox, r = Math.max(1e-3, bb.maximumWorld.subtract(bb.minimumWorld).length() / 2);
  cam.setTarget(bb.centerWorld.clone()); cam.radius = r * 2.4;
  await scene.whenReadyAsync();
  scene.render();
  const url = canvas.toDataURL("image/png");
  m.dispose(false, true);
  return url;
}

/** a source mesh's geometry and a flat copy of its material in the thumbnail's own scene (its own place left to the caller) */
function part(scene: Scene, src: AbstractMesh, material: Material | null): Mesh {
  const m = new Mesh("thumb-mesh", scene), vd = new VertexData();
  vd.positions = src.getVerticesData(VertexBuffer.PositionKind); vd.indices = src.getIndices();
  vd.normals = src.getVerticesData(VertexBuffer.NormalKind); vd.uvs = src.getVerticesData(VertexBuffer.UVKind);
  vd.colors = src.getVerticesData(VertexBuffer.ColorKind);
  if (!vd.normals && vd.positions && vd.indices) { const n: number[] = []; VertexData.ComputeNormals(vd.positions, vd.indices, n); vd.normals = n; }
  vd.applyToMesh(m);
  const mat = new StandardMaterial("thumb-mat", scene), from = paintOf(material);
  mat.specularColor = new Color3(0.12, 0.12, 0.12); mat.backFaceCulling = false;
  const tex = from.tex;
  if (tex?.url) { const t = new Texture(tex.url, scene, undefined, tex.invertY); t.uScale = tex.uScale; t.vScale = tex.vScale; mat.diffuseTexture = t; }
  if (from.color) mat.diffuseColor = from.color.clone();
  if (from.emissive) mat.emissiveColor = from.emissive.clone();
  m.material = mat;
  return m;
}

/** a prefab's picture (the Project panel's Prefabs folder): the objects of one of its instances, each where it stands
 * inside it (editor.ts's prefabView gives them), framed together at the same angle as a mesh's */
export function prefabThumb(key: string, parts: { mesh: AbstractMesh; material: Material | null; matrix: Matrix }[]): Promise<string> {
  const had = made.get(key); if (had) return had;
  const job = queue.then(() => drawParts(parts)).catch(() => "");
  queue = job; made.set(key, job);
  return job;
}

async function drawParts(parts: { mesh: AbstractMesh; material: Material | null; matrix: Matrix }[]): Promise<string> {
  if (!parts.length) return "";
  const { scene, cam, canvas } = setUp();
  const root = new Mesh("thumb-prefab", scene);
  const pos = new Vector3(), scl = new Vector3(), rot = new Quaternion();
  for (const p of parts) {
    if (!p.mesh.getTotalVertices()) continue;
    const m = part(scene, p.mesh, p.material);
    p.matrix.decompose(scl, rot, pos);
    m.position.copyFrom(pos); m.scaling.copyFrom(scl); m.rotationQuaternion = rot.clone();
    m.parent = root;
  }
  root.computeWorldMatrix(true);
  const { min, max } = root.getHierarchyBoundingVectors(true);
  const r = Math.max(1e-3, max.subtract(min).length() / 2);
  cam.setTarget(min.add(max).scale(0.5)); cam.radius = r * 2.4;
  await scene.whenReadyAsync();
  scene.render();
  const url = canvas.toDataURL("image/png");
  root.dispose(false, true);
  return url;
}
