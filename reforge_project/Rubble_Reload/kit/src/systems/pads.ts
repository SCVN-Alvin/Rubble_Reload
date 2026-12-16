// Kit (lifted from v2's game/pads.ts, Bulldozer Master 001's UnlockBlock). Unlock pads: a flat 100×100 canvas on the
// ground (scale 0.03) built from 001's sprites as unlit planes (outline, dark BG, green vertical fill, icon, money icon
// and price; a padlock while locked), animated by 001's Node_Appear / Node_Activate / Node_Disappear clips. Standing on
// an open pad with money pays it: expected = floor(elapsed · price / unlockTime) units, each bill flies 0.2 s into the
// pad; a partial payment is kept when the payer leaves. The project names each pad's layout node (it carries the Canvas
// node and its `ui` positions, as 001's prefab), its icon and price, says who stands on it, and passes the money source.
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { Scene } from "@babylonjs/core/scene";
import type { World } from "../scene/world";
import { unlitSprite } from "../scene/materials";
import { TextPlane } from "../ui/textplane";
import type { Clips } from "./anim";
import type { Item, ItemPool } from "./items";
import { delay, type Tweens } from "./tween";

const BILL_FLIGHT = 0.2;
/** pads draw after the transparent scenery that lies on the ground (Unity's world canvases come after its geometry) */
const PAD_QUEUE = 3100;
const DISAPPEAR = 0.333;
const FILL_GREEN = new Color3(0.356, 0.802, 0.163);

export type PadState = "hidden" | "locked" | "open" | "paid";
/** a pad: its layout node, icon sprite, price (money units), how fast the fill and price catch up (001: 10–25) */
export interface PadDef { path: string; icon: string; iconSize?: number; fontSize?: number; fillSpeed?: number; price: number; start: PadState }
/** where the bills come from: how many money units are left, and one bill taken off (placed at its source) */
export interface MoneySource { readonly count: number; take(): Item | null }
/** the pads' sprites: name → URL (Node_Fill, Node_Outline, Lock, ICN_Money and the icons) */
export type SpriteUrls = Record<string, string>;

export class Pad {
  state: PadState;
  readonly price: number;
  readonly center: Vector3;
  readonly unlockTime: number;
  readonly node: TransformNode;
  private fill: Mesh; private fillBottom: number; private fillH: number;
  private text: TextPlane;
  private queued = 0; private paid = 0; private elapsed = 0; private inFlight = 0;
  private fillShown = 0; private priceShown: number;
  private clips: Record<"appear" | "activate" | "disappear", AnimationGroup | null>;
  /** the whole price is queued (bills on their way) */
  onQueued: (() => void) | null = null;
  /** paid and landed: the pad starts disappearing */
  onUnlock: (() => void) | null = null;
  /** a bill landed on this pad (the project's MoneyStack trill) */
  onBillLanded: (() => void) | null = null;
  get billsInFlight() { return this.inFlight; }
  get open() { return this.state === "open"; }
  get remaining() { return this.price - this.paid; }

  constructor(readonly def: PadDef, scene: Scene, world: World, clips: Clips, sprites: SpriteUrls, private tweens: Tweens, private value = 1) {
    const id = def.path.split("/").pop()!;
    this.price = def.price;
    this.priceShown = def.price;
    this.unlockTime = 0.6 + 0.4 * Math.min(1, def.price / 100);
    this.node = world.nodes.get(def.path)!;
    this.center = world.worldPos(def.path);
    const canvas = world.nodes.get(def.path + "/Canvas")!;
    const ui = new Map((world.byPath.get(def.path + "/Canvas")?.ui ?? []).map((u) => [u.name, u.pos]));
    const at = (name: string, fallback: [number, number]) => (ui.get(name) as [number, number] | undefined) ?? fallback;
    const dflt = new TransformNode("Default", scene); dflt.parent = canvas;
    const lock = new TransformNode("Lock", scene); lock.parent = canvas;
    const tex = (name: string) => { const t = new Texture(sprites[name], scene); t.hasAlpha = true; t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE; return t; };
    // canvas-local planes; local -z is world up (the canvas is turned 90° about x), one layer = 0.003 u
    let layer = 0;
    const plane = (name: string, mat: StandardMaterial, w: number, h: number, [x, y]: [number, number], parent: TransformNode) => {
      const m = CreatePlane(`${id}:${name}`, { width: w, height: h }, scene);
      m.parent = parent; m.position.set(x, y, -0.1 * ++layer);
      m.material = mat; m.isPickable = false; m.receiveShadows = false;
      m.alphaIndex = PAD_QUEUE + layer; // after the ground's transparent decals (Unity queue 3000): a decal crossing a pad blended over it (009)
      return m;
    };
    plane("BG", unlitSprite(id + ":bg", scene, tex("Node_Fill"), Color3.Black(), 0.353), 82, 80, at("BG", [0, 1.7]), canvas);
    this.fillH = 80; this.fillBottom = at("Fill", [0, 1.7])[1] - 40;
    this.fill = plane("Fill", unlitSprite(id + ":fill", scene, tex("Node_Fill"), FILL_GREEN), 82, 80, at("Fill", [0, 1.7]), canvas);
    plane("Outline", unlitSprite(id + ":outline", scene, tex("Node_Outline")), 100, 100, at("Outline", [0, 0]), canvas);
    const iconSize = def.iconSize ?? 50;
    plane("Icon", unlitSprite(id + ":icon", scene, tex(def.icon)), iconSize, iconSize, at("Default/Icon", [0, 12.7]), dflt);
    plane("Money", unlitSprite(id + ":money", scene, tex("ICN_Money")), 25, 25, at("Default/Money", [-18.3, -19.7]), dflt);
    // TMP size 25, centred in a 100-wide box
    this.text = new TextPlane(scene, id + ":price", dflt, 100, 50, { em: def.fontSize ?? 25, align: "center", color: "#fff" });
    const [tx, ty] = at("Default/Text (TMP)", [15.4, -19.7]);
    this.text.mesh.position.set(tx, ty, -0.1 * ++layer); this.text.mesh.alphaIndex = PAD_QUEUE + layer;
    plane("LockIcon", unlitSprite(id + ":lock", scene, tex("Lock")), 70, 70, at("Lock/Icon", [1.2, 2.45]), lock);
    this.text.set(String(def.price));
    this.setFill(0);
    this.clips = {
      appear: clips.retarget("Node_Appear 1", this.node, true),
      activate: clips.retarget("Node_Activate 1", this.node, true),
      disappear: clips.retarget("Node_Disappear 1", this.node, true),
    };
    this.state = def.start;
    // the prefab rests with the padlock at 0 and the price at 1; a locked pad shows the padlock instead
    if (this.state === "locked") { dflt.scaling.setAll(0); lock.scaling.setAll(1); } else lock.scaling.setAll(0);
    this.node.setEnabled(this.state !== "hidden");
  }

  /** a hidden pad pops in (Node_Appear), a locked one swaps the padlock for the price (Node_Activate) */
  show() {
    if (this.state === "hidden") { this.node.setEnabled(true); this.play("appear"); }
    else if (this.state === "locked") this.play("activate");
    else return;
    this.state = "open";
  }

  private play(name: keyof Pad["clips"]) {
    for (const g of Object.values(this.clips)) g?.stop();
    this.clips[name]?.start(false, 1);
  }

  /** pay while `on` (the payer stands on the open pad) and the source has money; returns `on` */
  update(dt: number, on: boolean, money: MoneySource, pool: ItemPool): boolean {
    const speed = this.def.fillSpeed ?? 25;
    const k = Math.min(1, speed * dt);
    this.fillShown += (this.paid / this.price - this.fillShown) * k;
    this.priceShown += (this.price - this.paid - this.priceShown) * k;
    this.setFill(this.fillShown);
    this.text.set(String(Math.max(0, Math.round(this.priceShown))));
    if (this.state !== "open") return false;
    if (!on || this.queued >= this.price) { this.elapsed = (this.queued / this.price) * this.unlockTime; return on; }
    if (money.count === 0) return on;
    this.elapsed += dt;
    const expected = Math.min(this.price, Math.floor((this.elapsed * this.price) / this.unlockTime));
    while (this.queued < expected && money.count > 0) {
      const bill = money.take();
      if (!bill) break;
      this.queued += this.value; this.inFlight++;
      // each bill turns from its stack orientation to a random one over the flight (001: Random.rotation)
      const to = new Vector3(this.center.x, 0.2, this.center.z), endRot = randomRotation();
      pool.fly(bill, () => to, () => { pool.release(bill); this.inFlight--; this.paid = Math.min(this.price, this.paid + this.value); this.onBillLanded?.(); this.checkDone(); }, BILL_FLIGHT, 1, undefined, undefined, () => endRot);
      if (this.queued >= this.price) this.onQueued?.();
    }
    return on;
  }

  private checkDone() {
    if (this.state !== "open" || this.paid < this.price || this.inFlight > 0) return;
    this.state = "paid";
    this.play("disappear");
    this.onUnlock?.();
    delay(this.tweens, DISAPPEAR, () => this.node.setEnabled(false));
  }

  private setFill(f: number) {
    // Image type Filled, vertical, origin bottom: the plane keeps its bottom edge and shows the lower part of the sprite
    const h = Math.max(1e-3, f);
    this.fill.scaling.y = h;
    this.fill.position.y = this.fillBottom + (this.fillH * h) / 2;
    const t = (this.fill.material as StandardMaterial).opacityTexture as Texture;
    t.vScale = h; t.vOffset = 0;
    this.fill.isVisible = f > 0.002;
  }
}

/** a uniformly random rotation (Shoemake), like Unity's Random.rotation */
function randomRotation() {
  const u1 = Math.random(), u2 = Math.random() * 2 * Math.PI, u3 = Math.random() * 2 * Math.PI;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return new Quaternion(a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3));
}
