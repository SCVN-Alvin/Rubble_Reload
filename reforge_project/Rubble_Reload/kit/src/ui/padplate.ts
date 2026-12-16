// Kit. An unlock pad's plate on the ground (Bulldozer Master 001's pads, drawn rather than shipped as sprites): a dark
// rounded square with a white rim, its colour filling it from the near edge as the pad is paid. One plane lying flat on
// a DynamicTexture, redrawn only when the fill changes.
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { unlitSprite } from "../scene/materials";

export class PadPlate {
  readonly root: TransformNode;
  readonly mesh: Mesh;
  private tex: DynamicTexture;
  private shown = -1;

  /** `size` u square, `color` the fill (CSS), on the ground under `parent` (its own scale left out) */
  constructor(scene: Scene, name: string, parent: TransformNode, size: number, private color: string) {
    this.root = new TransformNode(name, scene); this.root.parent = parent;
    parent.computeWorldMatrix(true);
    const s = parent.absoluteScaling;
    this.root.scaling.set(1 / (s.x || 1), 1 / (s.y || 1), 1 / (s.z || 1));
    this.root.position.y = 0.03 / (s.y || 1);
    this.tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    this.mesh = CreatePlane(name, { size }, scene);
    this.mesh.parent = this.root; this.mesh.rotation.x = Math.PI / 2;
    this.mesh.material = unlitSprite(name, scene, this.tex);
    this.mesh.isPickable = false; this.mesh.receiveShadows = false;
    this.draw(0);
  }

  /** the fill, 0…1 */
  draw(f: number) {
    f = Math.max(0, Math.min(1, f));
    if (Math.abs(f - this.shown) < 0.004) return;
    this.shown = f;
    const ctx = this.tex.getContext() as CanvasRenderingContext2D, W = 256, pad = 10, r = 46;
    // (arcTo: roundRect is Safari 16+, the iPhone XS runs 15.6)
    const rounded = (x0: number, y0: number, x1: number, y1: number, rr: number) => {
      ctx.beginPath(); ctx.moveTo(x0 + rr, y0); ctx.arcTo(x1, y0, x1, y1, rr); ctx.arcTo(x1, y1, x0, y1, rr); ctx.arcTo(x0, y1, x0, y0, rr); ctx.arcTo(x0, y0, x1, y0, rr); ctx.closePath();
    };
    ctx.clearRect(0, 0, W, W);
    rounded(pad, pad, W - pad, W - pad, r); ctx.fillStyle = "rgba(20,24,28,.55)"; ctx.fill();
    if (f > 0) {
      ctx.save(); rounded(pad, pad, W - pad, W - pad, r); ctx.clip();
      const top = W - pad - (W - 2 * pad) * f;
      ctx.fillStyle = this.color; ctx.fillRect(pad, top, W - 2 * pad, W - pad - top);
      ctx.restore();
    }
    rounded(pad, pad, W - pad, W - pad, r); ctx.lineWidth = 12; ctx.strokeStyle = "#fff"; ctx.stroke();
    this.tex.update(true, true);
  }
}
