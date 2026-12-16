// Kit (lifted from v2's game/text.ts). World-space text (a pad's price, a sign's numbers): a plane with a DynamicTexture
// drawn in the project's font, redrawn only when the string changes and once more when the font has loaded.
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { unlitSprite } from "../scene/materials";

/** `background`: a rounded plate behind the text (a request bubble), filling the plane; `icon`: an image's URL drawn
 * before the text (what a customer wants), the pair centred */
export interface TextStyle { em: number; align: "left" | "center" | "right"; color: string; spacing?: number; font?: string; background?: string; icon?: string;
  /** TextMeshPro's Font Style: Bold, Italic (the font's own bold when it has one, else the browser's) */
  bold?: boolean; italic?: boolean;
  /** TextMeshPro's Outline: a CSS colour and the edge's width in font sizes, drawn round each letter behind its face */
  outline?: { color: string; em: number } }

/** the line height in font sizes: layout.ts textBox makes a box 1.4 sizes high a line, so each line keeps its slot */
const LINE = 1.4;
/** each line's middle (textBaseline "middle") in a texture `height` px high, the block centred; one line where it always was */
export const lineYs = (n: number, px: number, height: number) => Array.from({ length: n }, (_, i) => height / 2 + (i - (n - 1) / 2) * px * LINE + px * 0.06);

export class TextPlane {
  readonly mesh: Mesh;
  private tex: DynamicTexture;
  private text = "";
  private font: string;
  private icon: HTMLImageElement | null = null;

  /** a w×h plane (parent units) centred at its position; `em` is the font size in parent units */
  constructor(scene: Scene, name: string, parent: TransformNode, w: number, h: number, private style: TextStyle) {
    this.font = style.font ?? "BakbakOne";
    this.tex = new DynamicTexture(name, { width: 256, height: Math.round((256 * h) / w) }, scene, true);
    this.mesh = CreatePlane(name, { width: w, height: h }, scene);
    this.mesh.parent = parent;
    this.mesh.material = unlitSprite(name, scene, this.tex);
    this.mesh.isPickable = false;
    this.mesh.receiveShadows = false;
    const redraw = () => { const t = this.text; this.text = ""; this.set(t); };
    void document.fonts?.load(`${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}64px ${this.font}`).then(redraw);
    if (style.icon) { const im = new Image(); im.onload = () => { this.icon = im; redraw(); }; im.src = style.icon; }
  }

  set(text: string) {
    if (text === this.text) return;
    // a plane already replaced (the Inspector draws a Text again at each edit) whose font has just loaded: nothing to draw
    if (this.mesh.isDisposed() || !this.tex.getContext()) return;
    this.text = text;
    const { width, height } = this.tex.getSize();
    const px = (this.style.em / (this.mesh.getBoundingInfo().boundingBox.extendSize.x * 2)) * width;
    const ctx = this.tex.getContext() as CanvasRenderingContext2D & { letterSpacing?: string };
    ctx.clearRect(0, 0, width, height);
    // (drawn with arcs: roundRect is Safari 16+, the iPhone XS runs 15.6)
    if (this.style.background) {
      const x0 = 2, y0 = 2, x1 = width - 2, y1 = height - 2, r = Math.min((y1 - y0) / 2, (x1 - x0) / 2);
      ctx.fillStyle = this.style.background; ctx.beginPath(); ctx.moveTo(x0 + r, y0); ctx.arcTo(x1, y0, x1, y1, r); ctx.arcTo(x1, y1, x0, y1, r); ctx.arcTo(x0, y1, x0, y0, r); ctx.arcTo(x0, y0, x1, y0, r); ctx.closePath(); ctx.fill();
    }
    ctx.font = `${this.style.italic ? "italic " : ""}${this.style.bold ? "bold " : ""}${px.toFixed(0)}px ${this.font}, sans-serif`;
    // the outline: a stroke twice its width centred on the letters' edge, drawn before the face, so the face covers its inner half
    const ow = this.style.outline ? this.style.outline.em * px : 0;
    if (ow > 0) { ctx.strokeStyle = this.style.outline!.color; ctx.lineWidth = ow * 2; ctx.lineJoin = "round"; ctx.miterLimit = 2; }
    const draw = (l: string, x: number, y: number) => { if (ow > 0) ctx.strokeText(l, x, y); ctx.fillText(l, x, y); };
    if (this.style.spacing) ctx.letterSpacing = `${(this.style.spacing * px).toFixed(1)}px`;
    ctx.fillStyle = this.style.color; ctx.textBaseline = "middle";
    // each line at its own height, the block centred (2026-11-30 (review): fillText draws "BUY\nNOW" as one line, the
    // "\n" a space, while textBox makes the box two lines high and the Inspector's Text field takes new lines)
    const lines = text.split("\n"), ys = lineYs(lines.length, px, height);
    if (this.icon && this.style.align === "center") {
      // the image (as tall as the text, its own proportions) and the text side by side, centred together
      const ih = px * 1.05, iw = (ih * this.icon.width) / (this.icon.height || 1), gap = px * 0.2, tw = Math.max(...lines.map((l) => ctx.measureText(l).width)), x0 = (width - iw - gap - tw) / 2;
      ctx.drawImage(this.icon, x0, height / 2 - ih / 2, iw, ih);
      ctx.textAlign = "left"; lines.forEach((l, i) => draw(l, x0 + iw + gap, ys[i]));
    } else {
      ctx.textAlign = this.style.align;
      const x = this.style.align === "center" ? width / 2 : this.style.align === "left" ? 2 + ow : width - 2 - ow;
      lines.forEach((l, i) => draw(l, x, ys[i]));
    }
    this.tex.update(true, true);
  }
}
