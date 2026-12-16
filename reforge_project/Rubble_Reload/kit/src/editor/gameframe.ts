// gameframe.ts — the Game view's screen shape, as Unity's Game view aspect menu: the game camera draws into a phone-shaped
// rectangle in the middle of the view (9:16, 16:9, the iPhone XS either way), the rest dark, so the framing and the
// camera size checked here are the phone's (GameCamera.sizeFor: the same portrait / landscape rule the game uses).
// "Free" is the whole view, as before. Only the Game view: the Scene view always fills the view. Dev only (src/editor).
// The phones are the kit's devices.json, the Studio's preview's list (S7, D-121): each held upright or sideways, drawn with
// its rounded corners, its cut-out (notch, Dynamic Island, camera hole) and its safe area as a dashed line, so a thing put
// under the notch or the home bar shows here before a phone does.
import { Viewport } from "@babylonjs/core/Maths/math.viewport";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { GameCamera } from "../scene/camera";
import DEVICES from "../../devices.json";

/** a phone of devices.json: its size upright in CSS points, corner radius, cut-out and safe areas */
export type Device = { id: string; name: string; w: number; h: number; radius: number; cutout: { kind: "notch" | "island" | "hole"; w: number; h: number; top: number } | null; safe: { portrait: number[]; landscape: number[] } };
export const DEVICES_LIST = (DEVICES as { devices: Device[] }).devices;
export type GameShape = string;
/** a phone's shape id (the iPhone XS keeps its first ids: a Game view kept in the tab still finds it) */
const shapeId = (d: Device, side: "portrait" | "landscape") => (d.id === "iphone-xs" ? `xs-${side}` : `${d.id}-${side}`);
import { editMode } from "./basic";

/** each shape's label and its screen in points (the ratio is what counts), and its phone held which way */
export const GAME_SHAPES: [GameShape, string, number, number, Device?, ("portrait" | "landscape")?][] = [
  ["9:16", "9:16 Portrait", 1080, 1920],
  ["16:9", "16:9 Landscape", 1920, 1080],
  ...DEVICES_LIST.map((d) => [shapeId(d, "portrait"), `${d.name} Portrait`, d.w, d.h, d, "portrait"] as [GameShape, string, number, number, Device, "portrait"]),
  ...DEVICES_LIST.map((d) => [shapeId(d, "landscape"), `${d.name} Landscape`, d.h, d.w, d, "landscape"] as [GameShape, string, number, number, Device, "landscape"]),
  ["free", "Free Aspect", 0, 0],
];
/** room left around the frame (CSS px), so its edge shows against the dark */
const MARGIN = 8;

export class GameFrame {
  shape: GameShape = "9:16";
  /** the frame in CSS px of the canvas (left, top, width, height); null: the whole view */
  rect: [number, number, number, number] | null = null;
  /** the phone's safe area in CSS px from the frame's top, right, bottom and left edges (the screen UI is laid out inside
   * it, as on the phone); null: the shape has none */
  insets: [number, number, number, number] | null = null;
  private mask: HTMLElement;
  private box: HTMLElement;
  private label: HTMLElement;
  private cut: HTMLElement;
  private safe: HTMLElement;

  constructor(private engine: AbstractEngine, private canvas: HTMLCanvasElement, private game: GameCamera, viewport: { left: string; right: string; top: string; bottom: string }) {
    // the dark around the frame: a box over the view (under the editor's panels and tool column) whose frame casts a
    // shadow as large as the view; it takes no pointer events, so the view's own controls work through it
    this.mask = document.createElement("div");
    this.mask.className = "ed-phone";
    Object.assign(this.mask.style, { position: "fixed", ...viewport, overflow: "hidden", pointerEvents: "none", zIndex: "1", display: "none" });
    this.box = document.createElement("div");
    Object.assign(this.box.style, { position: "absolute", boxShadow: "0 0 0 1px #4a545e, 0 0 0 4000px #1b1f23" });
    this.label = document.createElement("div");
    this.label.className = "size";
    Object.assign(this.label.style, { position: "absolute", top: "100%", left: "0", right: "0", marginTop: "-1px", font: "11px/18px system-ui, sans-serif", color: "#8a96a3", textAlign: "center", whiteSpace: "nowrap" });
    // the phone's cut-out (black, over the picture as on the phone) and its safe area (a dashed line)
    this.cut = document.createElement("div"); this.cut.className = "cutout";
    Object.assign(this.cut.style, { position: "absolute", background: "#000", display: "none" });
    this.safe = document.createElement("div"); this.safe.className = "safe";
    Object.assign(this.safe.style, { position: "absolute", border: "1px dashed rgba(240,198,90,.75)", display: "none", boxSizing: "border-box" });
    this.box.style.overflow = "visible";
    this.box.append(this.label, this.cut, this.safe);
    this.mask.append(this.box);
    document.body.append(this.mask);
  }

  /** the game camera on the view (Game view) or on the whole canvas (Scene view: the shadows fit the game camera there) */
  fit(gameView: boolean) {
    const W = this.engine.getRenderWidth(), H = this.engine.getRenderHeight();
    const s = GAME_SHAPES.find((x) => x[0] === this.shape)!;
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!gameView || this.shape === "free" || cw < 2 * MARGIN + 20 || ch < 2 * MARGIN + 20) {
      this.rect = null; this.insets = null;
      this.game.camera.viewport = new Viewport(0, 0, 1, 1);
      this.game.resize(W, H);
      this.mask.style.display = "none";
      return;
    }
    const [, name, sw, sh, dev, side] = s;
    // the room under the frame: the label, and in Basic the camera's own row as well (basic.ts hangs it off this box)
    const under = editMode() === "basic" ? 66 : 18;   // the label is 18 of it, the row sits 22 below that
    const k = Math.min((cw - 2 * MARGIN) / sw, (ch - 2 * MARGIN - under) / sh);
    const w = Math.round(sw * k), h = Math.round(sh * k), left = Math.round((cw - w) / 2), top = Math.round((ch - 18 - h) / 2);
    this.rect = [left, top, w, h];
    // Babylon's viewport counts from the bottom left, as fractions of the canvas
    this.game.camera.viewport = new Viewport(left / cw, (ch - top - h) / ch, w / cw, h / ch);
    this.game.resize(sw, sh); // the camera size from the phone's own ratio, not the rounded pixels
    Object.assign(this.box.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px`, borderRadius: dev ? `${dev.radius * k}px` : "0" });
    const c = dev?.cutout;
    if (c) {
      // upright: at the top edge's middle; sideways: the top edge to the left (devices.json's convention)
      const cw0 = c.w * k, ch0 = c.h * k, at = c.top * k, up = side === "portrait";
      const round = c.kind === "notch" ? (up ? `0 0 ${ch0 * 0.6}px ${ch0 * 0.6}px` : `0 ${ch0 * 0.6}px ${ch0 * 0.6}px 0`) : `${Math.min(cw0, ch0) / 2}px`;
      Object.assign(this.cut.style, up ? { left: `${(w - cw0) / 2}px`, top: `${at}px`, width: `${cw0}px`, height: `${ch0}px` } : { top: `${(h - cw0) / 2}px`, left: `${at}px`, width: `${ch0}px`, height: `${cw0}px` }, { borderRadius: round, display: "" });
    } else this.cut.style.display = "none";
    const ins = dev ? dev.safe[side!] : null;
    this.insets = ins && ins.some((v) => v > 0) ? [ins[0] * k, ins[1] * k, ins[2] * k, ins[3] * k] : null;
    if (ins && ins.some((v) => v > 0)) Object.assign(this.safe.style, { top: `${ins[0] * k}px`, right: `${ins[1] * k}px`, bottom: `${ins[2] * k}px`, left: `${ins[3] * k}px`, display: "" });
    else this.safe.style.display = "none";
    this.safe.title = ins ? `the safe area: ${ins.join(" / ")} pt from the top, right, bottom and left edges (the notch, the home bar): keep buttons and text inside it` : "";
    // the camera size is a number for whoever tunes the camera; in Basic it is one more word nobody asked for
    const plain = editMode() === "basic";
    this.label.textContent = `${name} · ${sw} × ${sh}${ins && ins.some((v) => v > 0) ? ` · safe area ${ins.join("/")}` : ""}`
      + (plain ? "" : ` · camera size ${this.game.baseSize.toFixed(2)}`);
    this.mask.style.display = "";
  }

  /** a point in CSS px of the canvas is inside the frame (always, without one) */
  contains(x: number, y: number) {
    const r = this.rect;
    return !r || (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]);
  }
}
