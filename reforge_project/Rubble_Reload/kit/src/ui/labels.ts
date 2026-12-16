// Kit (lifted from v2's game/labels.ts). World labels and the HUD in the DOM: a label is a div projected from a world
// point every frame. The Bulldozer Master look: BakbakOne, the dark request bubble (CustomerCanvas: 259.5 × 106.6 canvas
// units at 0.01, black 51 %), the money pill (Node_Fill pill, ICN_Money). The project passes the font and icon URLs.
// Sizes follow the original 720×1280 "Expand" canvas: 1 canvas unit = min(w/720, h/1280) CSS px.
import { screenUi, screenSize, canvasPx } from "./screenui";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";

// (the screen's size: the window in the game, the Game view's phone in the edit mode)
// (by the Canvas Scaler of ui.json when it has one, as Unity's applies to the whole canvas; none: 720 × 1280 Expand)
export const canvasScale = () => { const s = screenSize(); return canvasPx(s.w, s.h, false); };

export class WorldLabel {
  readonly el: HTMLDivElement;
  visible = true;
  constructor(parent: HTMLElement, className: string, html: string) {
    this.el = document.createElement("div");
    this.el.className = "wl " + className;
    this.el.innerHTML = html;
    parent.appendChild(this.el);
  }
  private html = "";
  set(html: string) { if (html !== this.html) this.el.innerHTML = this.html = html; }
  remove() { this.el.remove(); }
}

export class Labels {
  private list: { label: WorldLabel; at: () => Vector3 | null }[] = [];
  private tmp = new Vector3();
  private identity = Matrix.Identity();
  private viewport = new Viewport(0, 0, 1, 1);
  constructor(private scene: Scene, readonly root: HTMLElement, fontUrl: string) {
    const css = document.createElement("style");
    css.textContent = `@font-face{font-family:"BakbakOne";src:url(${fontUrl}) format("woff")}
.wl{position:absolute;left:0;top:0;pointer-events:none;will-change:transform;font-family:"BakbakOne",sans-serif;color:#fff;white-space:nowrap}
.wl.bubble>div{transform:translate(-50%,-50%);min-width:calc(var(--u)*2.595);box-sizing:border-box;padding:0 calc(var(--u)*.22);height:calc(var(--u)*1.066);display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.51);border-radius:calc(var(--u)*.12);font-size:calc(var(--u)*.8);line-height:1}
.wl.alert img{display:block;transform:translate(-50%,-50%)}
.wl.bubble img{height:calc(var(--u)*.82);margin-right:calc(var(--u)*.14)}
#hud{position:absolute;right:0;top:0;pointer-events:none;display:flex;align-items:center;background:rgba(31,31,31,.753);border-radius:999px;color:#fff;font-family:"BakbakOne",sans-serif}
#hud img{display:block}
#hud span{display:inline-block;text-align:center;will-change:transform}`;
    document.head.appendChild(css);
    // placed each frame right after the scene computes this frame's camera matrix (onBeforeCameraRender comes after
    // updateTransformMatrix): placed from the game's update, which runs before the camera follows the player, the labels
    // lagged one frame and drifted while the player drove (009 QA round 1, the customers' bubbles)
    scene.onBeforeCameraRenderObservable.add(() => this.place());
  }

  add(className: string, html: string, at: () => Vector3 | null): WorldLabel {
    const label = new WorldLabel(this.root, className, html);
    this.list.push({ label, at });
    return label;
  }
  remove(label: WorldLabel) { label.remove(); this.list = this.list.filter((l) => l.label !== label); }

  /** kept for callers that update labels from their game loop: placing now happens with the camera (see constructor) */
  update() {}

  private place() {
    const engine = this.scene.getEngine();
    const w = engine.getRenderWidth(), h = engine.getRenderHeight();
    const vp = this.scene.getTransformMatrix();
    const dpr = w / window.innerWidth;
    // world-space canvases (the truck bubble) are sized in world units: --u is CSS px per unit at the current zoom
    const cam = this.scene.activeCamera;
    if (cam && cam.orthoTop != null && cam.orthoBottom != null) this.root.style.setProperty("--u", `${(window.innerHeight / (cam.orthoTop - cam.orthoBottom)).toFixed(2)}px`);
    for (const { label, at } of this.list) {
      const p = at();
      if (!p || !label.visible) { label.el.style.display = "none"; continue; }
      this.viewport.width = w; this.viewport.height = h;
      Vector3.ProjectToRef(p, this.identity, vp, this.viewport, this.tmp);
      label.el.style.display = "block";
      label.el.style.transform = `translate(${(this.tmp.x / dpr).toFixed(1)}px, ${(this.tmp.y / dpr).toFixed(1)}px)`;
    }
  }
}

/** The money pill: Node_Fill background 189.5×66.8 at (−87.6, −102.4) from the top-right anchor, icon 60, BakbakOne 45 centred in a 150-wide box. */
export class MoneyHud {
  private el: HTMLDivElement;
  private text: HTMLSpanElement;
  private shown = 0; private from = 0; private target = 0; private t = 1;
  constructor(parent: HTMLElement, iconUrl: string, readonly maxShown = 99999) {
    this.el = document.createElement("div"); this.el.id = "hud";
    const icon = new Image(); icon.src = iconUrl;
    this.text = document.createElement("span"); this.text.textContent = "0";
    this.el.append(icon, this.text);
    parent.appendChild(this.el);
    window.addEventListener("resize", () => this.layout());
    this.layout();
    screenUi.register("money", this.el, { label: "Money pill", colorEl: this.text });
  }
  private layout() {
    const s = canvasScale();
    // pill centre at (−57 − 87.6, −102.4) canvas units from the top-right corner
    const cx = (57 + 87.6) * s, cy = 102.4 * s;
    this.el.style.width = `${189.5 * s}px`; this.el.style.height = `${66.8 * s}px`;
    // inside the safe area (a notch or rounded corner in a full-screen ad view; 0 in a browser tab)
    this.el.style.right = `calc(${cx - (189.5 * s) / 2}px + max(env(safe-area-inset-right, 0px), var(--pk-safe-right, 0px)))`;
    this.el.style.top = `calc(${cy - (66.8 * s) / 2}px + max(env(safe-area-inset-top, 0px), var(--pk-safe-top, 0px)))`;
    this.el.style.paddingLeft = `${8 * s}px`; this.el.style.gap = `${6 * s}px`;
    (this.el.firstChild as HTMLImageElement).style.width = (this.el.firstChild as HTMLImageElement).style.height = `${60 * s}px`;
    this.text.style.width = `${150 * s}px`; this.text.style.fontSize = `${45 * s}px`;
  }
  /** value changes start a 0.3 s count-up from the displayed value with a ×1.1 bounce */
  set(value: number) {
    if (value === this.target) return;
    this.from = this.shown; this.target = value; this.t = 0;
    this.text.style.transition = "none"; this.text.style.transform = "scale(1.1)";
    setTimeout(() => { this.text.style.transition = "transform 50ms"; this.text.style.transform = "scale(1)"; }, 50);
  }
  update(dt: number) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / 0.3);
    this.shown = Math.round(this.from + (this.target - this.from) * this.t);
    // the amount is never capped; the pill shows at most `maxShown` (as many 9s as its 150-unit box fits at 45)
    this.text.textContent = String(Math.min(this.shown, this.maxShown));
  }
}
