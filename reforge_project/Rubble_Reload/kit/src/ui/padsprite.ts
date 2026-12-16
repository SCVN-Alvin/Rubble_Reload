// Kit. An unlock pad drawn as Bulldozer Master 001's / 009's prefab draws it (systems/pads.ts, its UI canvas): flat on
// the ground, a 100 × 100 canvas of the project's UI sprites: the dark background (Node_Fill, black at 35 %), the fill
// in the pad's colour rising from the near edge as it is paid, the white outline (Node_Outline), the icon of what it
// unlocks, the money icon and the price beside it. The canvas spans `size` u. Used by the Unlock Pad component's
// "sprite" look; without those sprites in assets/ui the project keeps the drawn plate.
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Scene } from "@babylonjs/core/scene";
import { unlitSprite } from "../scene/materials";
import { TextPlane } from "./textplane";

/** pads draw after the transparent scenery on the ground (Unity's world canvases come after its geometry) */
const PAD_QUEUE = 3100;

export interface PadSpriteUrls { outline: string; fill: string; money?: string; icon?: string }

export class PadSprite {
  readonly root: TransformNode;
  private fillMesh: Mesh;
  private text: TextPlane | null = null;
  private shown = -1;
  private static readonly FILL_H = 80;
  private static readonly FILL_Y = 1.7;

  /** `size` u across, `color` the fill (CSS), flat on the ground under `parent` (its own scale left out); `font` the price's;
   * `price` null: no price drawn here (the project draws it where its layout says, as a child of the pad) */
  constructor(scene: Scene, name: string, parent: TransformNode, size: number, color: string, urls: PadSpriteUrls, price: number | null, font?: string) {
    this.root = new TransformNode(name, scene); this.root.parent = parent;
    parent.computeWorldMatrix(true);
    const s = parent.absoluteScaling;
    this.root.scaling.set(1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1));
    this.root.position.y = 0.03 / (s.y || 1);
    // the canvas: canvas units (100 across = `size` u), turned 90° about x so its local −z is up
    const canvas = new TransformNode(`${name}:canvas`, scene); canvas.parent = this.root;
    canvas.rotation.x = Math.PI / 2; canvas.scaling.setAll(size / 100);
    const tex = (url: string) => { const t = new Texture(url, scene, false, true); t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; return t; };
    let layer = 0;
    const plane = (part: string, mat: StandardMaterial, w: number, h: number, x: number, y: number) => {
      const m = CreatePlane(`${name}:${part}`, { width: w, height: h }, scene);
      m.parent = canvas; m.position.set(x, y, -0.1 * ++layer);
      m.material = mat; m.isPickable = false; m.receiveShadows = false; m.alphaIndex = PAD_QUEUE + layer;
      return m;
    };
    plane("bg", unlitSprite(`${name}:bg`, scene, tex(urls.fill), Color3.Black(), 0.353), 82, PadSprite.FILL_H, 0, PadSprite.FILL_Y);
    this.fillMesh = plane("fill", unlitSprite(`${name}:fill`, scene, tex(urls.fill), Color3.FromHexString(/^#[0-9a-f]{6}$/i.test(color) ? color : "#5bcc2a")), 82, PadSprite.FILL_H, 0, PadSprite.FILL_Y);
    plane("outline", unlitSprite(`${name}:outline`, scene, tex(urls.outline)), 100, 100, 0, 0);
    if (urls.icon) plane("icon", unlitSprite(`${name}:icon`, scene, tex(urls.icon)), 50, 50, 0, 12.7);
    if (urls.money) plane("money", unlitSprite(`${name}:money`, scene, tex(urls.money)), 25, 25, -18.3, -19.7);
    // the price: 25 canvas units high, in a 100-wide box beside the money icon (centred without one)
    if (price !== null) {
      const holder = new TransformNode(`${name}:price`, scene); holder.parent = canvas;
      this.text = new TextPlane(scene, `${name}:price`, holder, 100, 50, { em: 25, align: "center", color: "#fff", ...(font ? { font } : {}) });
      this.text.mesh.position.set(urls.money ? 15.4 : 0, -19.7, -0.1 * ++layer); this.text.mesh.alphaIndex = PAD_QUEUE + layer;
      this.text.set(String(price));
    }
    this.draw(0);
  }

  /** the fill, 0…1 (Image type Filled, vertical, origin bottom: the plane keeps its bottom edge) */
  draw(f: number) {
    f = Math.max(0, Math.min(1, f));
    if (Math.abs(f - this.shown) < 0.002) return;
    this.shown = f;
    const h = Math.max(1e-3, f), m = this.fillMesh;
    m.scaling.y = h;
    m.position.y = PadSprite.FILL_Y - PadSprite.FILL_H / 2 + (PadSprite.FILL_H * h) / 2;
    const t = (m.material as StandardMaterial).opacityTexture as Texture; t.vScale = h; t.vOffset = 0;
    m.isVisible = f > 0.002;
  }

  /** the price shown */
  price(n: number) { this.text?.set(String(Math.max(0, Math.round(n)))); }
}
