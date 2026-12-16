// Kit. The 3D sprites drawn in a few draws (Unity's sprite batching through a Sprite Atlas): Babylon draws each sprite
// quad on its own, so a playable with pads (a fill, an outline, an icon, a money sign each) spends a draw on every part.
// In the game, the plain sprites (the unlit SPRITE: materials of world.ts, not masked, their pictures inside their image)
// are packed into an atlas made at the start from their images, and drawn through one mesh per sorting slot (Sorting
// Layer and Order in Layer, the UI layer apart): each frame it is rebuilt from every sprite's own place (moved, turned,
// billboarded, popping), picture cell (a flipbook), tint and alpha (a fade), back to front as Babylon sorts them. The
// sprites themselves stay in the scene, out of every camera (layerMask 0), so the game's code and the editor use them as
// before. Off in the edit mode; `?nobatch` turns it off in the dev game to compare.
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Material } from "@babylonjs/core/Materials/material";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** a sprite quad (world.ts makes them as Meshes) */
export type SpriteQuad = Mesh;
// PAD: each picture's edges drawn out this far, so the atlas's smaller mip levels (a sprite far away) do not take its
// neighbour's colours: 16 px keeps them apart down to a 32nd of the size
const ATLAS = 2048, PAD = 16;
interface Cell { atlas: number; x: number; y: number; w: number; h: number }
interface Item { quad: Mesh; mat: StandardMaterial; cell: Cell; pos: Float32Array; ind: ArrayLike<number> }
interface Bucket { mesh: Mesh; items: Item[]; pos: Float32Array; uv: Float32Array; col: Float32Array; idx: Uint32Array }

/** the quads a batch can take: a plain sprite material (its picture whole or a rect of it), nothing that casts a shadow */
function plain(q: AbstractMesh, casters: Set<AbstractMesh>): q is Mesh {
  const m = q.material;
  if (!(m instanceof StandardMaterial) || !m.name.startsWith("SPRITE:") || m.stencil?.enabled || casters.has(q)) return false;
  // (a plugin of the kit's on it: the wind's sway; Babylon's own, off by default, do not count)
  if ((m.pluginManager as unknown as { _plugins?: { isEnabled: boolean }[] } | undefined)?._plugins?.some((p) => p.isEnabled)) return false;
  const uv = q.getVerticesData(VertexBuffer.UVKind); if (!uv) return false;
  for (const v of uv) if (v < -0.001 || v > 1.001) return false; // (a Tiled sprite repeats its picture: left as it is)
  return true;
}

export class SpriteBatch {
  private buckets = new Map<string, Bucket>();
  private atlases: StandardMaterial[] = [];
  private items: Item[] = [];
  /** the draws it saves now (sprites it draws, less its own meshes): the budget's note */
  saved = 0;
  constructor(private scene: Scene, private quads: Set<Mesh>, private casters: Set<AbstractMesh> = new Set()) {}

  /** the atlas made from the sprites' pictures, then the sprites drawn through it (until then, as they are) */
  async start(): Promise<{ sprites: number; draws: number }> {
    const quads = [...this.quads].filter((q) => !q.isDisposed() && plain(q, this.casters));
    if (quads.length < 2) return { sprites: 0, draws: 0 };
    // each picture once: its texture's image (a data URL in the build), the built-in Square a white block
    const pics = new Map<string, HTMLImageElement | null>();
    for (const q of quads) { const t = (q.material as StandardMaterial).diffuseTexture as Texture | null; const url = t?.url ?? ""; if (!pics.has(url)) pics.set(url, null); }
    await Promise.all([...pics.keys()].map((url) => !url ? Promise.resolve() : new Promise<void>((done) => {
      const im = new Image(); im.onload = () => { pics.set(url, im); done(); }; im.onerror = () => done(); im.src = url;
    })));
    // packed on shelves, tallest first, each with its edges drawn out PAD px (no bleed from a neighbour at a distance)
    const cells = new Map<string, Cell>(), canvases: HTMLCanvasElement[] = [];
    const list = [...pics.entries()].sort((a, b) => (b[1]?.height ?? 4) - (a[1]?.height ?? 4));
    let cv: HTMLCanvasElement | null = null, cx: CanvasRenderingContext2D | null = null, x = 0, y = 0, shelf = 0;
    const next = () => { cv = document.createElement("canvas"); cv.width = cv.height = ATLAS; cx = cv.getContext("2d"); canvases.push(cv); x = 0; y = 0; shelf = 0; };
    next();
    for (const [url, im] of list) {
      if (url && !im) continue; // (a picture that did not load: those sprites stay as they are)
      const w = Math.min(ATLAS - 2 * PAD, im?.width ?? 4), h = Math.min(ATLAS - 2 * PAD, im?.height ?? 4);
      if (x + w + 2 * PAD > ATLAS) { x = 0; y += shelf; shelf = 0; }
      if (y + h + 2 * PAD > ATLAS) next();
      const c = cx!, ax = x + PAD, ay = y + PAD;
      if (im) {
        c.drawImage(im, ax, ay, w, h);
        // the edges drawn out into the padding
        c.drawImage(im, 0, 0, im.width, 1, ax, ay - PAD, w, PAD); c.drawImage(im, 0, im.height - 1, im.width, 1, ax, ay + h, w, PAD);
        c.drawImage(im, 0, 0, 1, im.height, ax - PAD, ay, PAD, h); c.drawImage(im, im.width - 1, 0, 1, im.height, ax + w, ay, PAD, h);
      } else { c.fillStyle = "#fff"; c.fillRect(ax - PAD, ay - PAD, w + 2 * PAD, h + 2 * PAD); }
      cells.set(url, { atlas: canvases.length - 1, x: ax, y: ay, w, h });
      x += w + 2 * PAD; shelf = Math.max(shelf, h + 2 * PAD);
    }
    // a material per atlas: the unlit sprite's, its tint and alpha in the vertices' colours
    for (const [i, c] of canvases.entries()) {
      const t = new DynamicTexture(`sprites:atlas${i}`, c, this.scene, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; t.update(true);
      const m = new StandardMaterial(`sprites:atlas${i}`, this.scene);
      m.disableLighting = true; m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black(); m.emissiveColor = Color3.White();
      m.backFaceCulling = false; m.diffuseTexture = t; m.opacityTexture = t; m.transparencyMode = Material.MATERIAL_ALPHABLEND;
      this.atlases.push(m);
    }
    // the sprites, by sorting slot and atlas
    for (const q of quads) {
      const mat = q.material as StandardMaterial, cell = cells.get(((mat.diffuseTexture as Texture | null)?.url) ?? ""); if (!cell) continue;
      const it: Item = { quad: q, mat, cell, pos: Float32Array.from(q.getVerticesData(VertexBuffer.PositionKind) ?? []), ind: q.getIndices() ?? [] };
      const key = `${q.renderingGroupId}|${q.alphaIndex}|${cell.atlas}`;
      let b = this.buckets.get(key);
      if (!b) { b = { mesh: new Mesh(`sprites:${key}`, this.scene), items: [], pos: new Float32Array(0), uv: new Float32Array(0), col: new Float32Array(0), idx: new Uint32Array(0) }; this.buckets.set(key, b); }
      b.items.push(it); this.items.push(it);
    }
    for (const b of this.buckets.values()) {
      const n = b.items.reduce((s, it) => s + it.pos.length / 3, 0);
      b.pos = new Float32Array(n * 3); b.uv = new Float32Array(n * 2); b.col = new Float32Array(n * 4);
      // (its index buffer as long as all its sprites take, made once; the ones not on show left as empty triangles)
      b.idx = new Uint32Array(b.items.reduce((s, it) => s + it.ind.length, 0));
      const vd = new VertexData(); vd.positions = b.pos; vd.uvs = b.uv; vd.colors = b.col; vd.indices = b.idx;
      vd.applyToMesh(b.mesh, true);
      const it0 = b.items[0].quad;
      b.mesh.material = this.atlases[b.items[0].cell.atlas]; b.mesh.alphaIndex = it0.alphaIndex; b.mesh.renderingGroupId = it0.renderingGroupId;
      b.mesh.hasVertexAlpha = true; b.mesh.isPickable = false; b.mesh.receiveShadows = false; b.mesh.alwaysSelectAsActiveMesh = true;
      b.mesh.metadata = { notGround: true };
    }
    for (const it of this.items) it.quad.layerMask = 0; // (out of every camera: the batch draws it)
    this.scene.onBeforeCameraRenderObservable.add(() => this.update());
    this.update();
    return { sprites: this.items.length, draws: this.buckets.size };
  }

  /** each slot's mesh rebuilt from its sprites now, back to front */
  update() {
    const cam = this.scene.activeCamera; if (!cam) return;
    const eye = cam.globalPosition, fwd = cam.getDirection(Vector3.Forward()), v = new Vector3(), w = new Vector3();
    let drawn = 0;
    for (const b of this.buckets.values()) {
      // the ones on show, with their distance along the view (Babylon's transparent sort: the farthest first)
      const live: { it: Item; d: number }[] = [];
      for (const it of b.items) {
        const q = it.quad; if (q.isDisposed() || !q.isEnabled() || !q.isVisible) continue;
        const a = it.mat.alpha * q.visibility; if (a <= 0.001) continue;
        const wm = q.computeWorldMatrix(true), c = wm.getTranslation();
        live.push({ it, d: Vector3.Dot(c.subtractToRef(eye, v), fwd) });
      }
      live.sort((p, q) => q.d - p.d);
      let base = 0, ni = 0;
      for (const { it } of live) {
        const q = it.quad, wm = q.getWorldMatrix(), uv = q.getVerticesData(VertexBuffer.UVKind)!, cell = it.cell, cnv = ATLAS;
        const e = it.mat.emissiveColor, a = it.mat.alpha * q.visibility, nv = it.pos.length / 3;
        for (let k = 0; k < nv; k++) {
          Vector3.TransformCoordinatesFromFloatsToRef(it.pos[k * 3], it.pos[k * 3 + 1], it.pos[k * 3 + 2], wm, w);
          const o = base + k;
          b.pos[o * 3] = w.x; b.pos[o * 3 + 1] = w.y; b.pos[o * 3 + 2] = w.z;
          // its picture's UV (v up, the texture flipped as loaded) into its cell of the atlas (flipped the same way)
          b.uv[o * 2] = (cell.x + uv[k * 2] * cell.w) / cnv; b.uv[o * 2 + 1] = 1 - (cell.y + (1 - uv[k * 2 + 1]) * cell.h) / cnv;
          b.col[o * 4] = e.r; b.col[o * 4 + 1] = e.g; b.col[o * 4 + 2] = e.b; b.col[o * 4 + 3] = a;
        }
        for (let j = 0; j < it.ind.length; j++) b.idx[ni++] = base + it.ind[j];
        base += nv;
      }
      b.mesh.isVisible = ni > 0;
      if (!ni) continue;
      b.idx.fill(0, ni);
      drawn += live.length;
      b.mesh.updateVerticesData(VertexBuffer.PositionKind, b.pos); b.mesh.updateVerticesData(VertexBuffer.UVKind, b.uv); b.mesh.updateVerticesData(VertexBuffer.ColorKind, b.col);
      b.mesh.updateIndices(b.idx);
      b.mesh.refreshBoundingInfo();
    }
    this.saved = Math.max(0, drawn - [...this.buckets.values()].filter((b) => b.mesh.isVisible).length);
  }
  dispose() { for (const it of this.items) it.quad.layerMask = 0x0fffffff; for (const b of this.buckets.values()) b.mesh.dispose(); for (const m of this.atlases) m.dispose(true, true); }
}
