// Kit (lifted from v2's game/items.ts). Items as instances of library meshes, with the original prefabs' model offsets
// (the project's kinds table: mesh, material, scale, lift, yaw, stack height), and the flights that carry them between
// stacks (Bulldozer Master's 0.37 s hop, re-aimed at a moving target every frame).
import type { InstancedMesh } from "@babylonjs/core/Meshes/instancedMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { MeshLibrary } from "../scene/assets";
import type { Materials } from "../scene/materials";
import type { Lighting } from "../scene/lighting";

/** an item kind's name (the project's own, e.g. "gem", "bill") */
export type ItemKind = string;

/** how a kind looks and stacks: library mesh, material, scale, lift above its slot, yaw, height of one layer; `outline`:
 * an optional outline, its width in world units (whatever the kind's scale) */
export interface KindSpec { mesh: string; material: string; scale: number; y: number; yaw: number; height: number; outline?: { width: number; color: [number, number, number] } }
let KINDS: Record<ItemKind, KindSpec> = {};
/** the project's kinds table (call once, before the pool) */
export function setItemKinds(kinds: Record<ItemKind, KindSpec>) { KINDS = kinds; }
export const FLIGHT_TIME = 0.37;
export const itemHeight = (k: ItemKind) => KINDS[k].height;

export class Item {
  flight: Flight | null = null;
  constructor(readonly kind: ItemKind, readonly node: InstancedMesh) {}
  /** put the item at a slot pose (world or local to its parent) */
  place(parent: TransformNode | null, pos: Vector3, rot: Quaternion) {
    const spec = KINDS[this.kind];
    this.node.parent = parent;
    this.node.position.set(pos.x, pos.y + spec.y, pos.z);
    this.node.rotationQuaternion = rot.multiply(Quaternion.FromEulerAngles(0, spec.yaw, 0));
    this.node.scaling.setAll(spec.scale);
  }
  get worldPosition(): Vector3 { return this.node.computeWorldMatrix(true).getTranslation(); }
  /** leave the parent keeping the world pose (position, rotation, scale) */
  detach() {
    const s = new Vector3(), r = new Quaternion(), p = new Vector3();
    this.node.computeWorldMatrix(true).decompose(s, r, p);
    this.node.parent = null;
    this.node.position.copyFrom(p); this.node.rotationQuaternion = r; this.node.scaling.copyFrom(s);
  }
  /** the world rotation of a slot under `parent` (the item's own yaw included), as `place` sets it */
  slotRotation(parent: TransformNode | null, rot = Quaternion.Identity()): Quaternion {
    const local = rot.multiply(Quaternion.FromEulerAngles(0, KINDS[this.kind].yaw, 0));
    if (!parent) return local;
    parent.computeWorldMatrix();
    return parent.absoluteRotationQuaternion.multiply(local);
  }
}

export interface Flight { t: number; dur: number; start: Vector3; target: () => Vector3; hop: number; onArrive: () => void; startScale: number; endScale: number; fromRot: Quaternion; toRot?: () => Quaternion }

export class ItemPool {
  private masters = new Map<ItemKind, Mesh>();
  private free = new Map<ItemKind, Item[]>();
  readonly flights: Item[] = [];
  readonly container: TransformNode;

  constructor(scene: Scene, libs: Map<string, MeshLibrary>, materials: Materials, private lighting: Lighting) {
    this.container = new TransformNode("Items", scene);
    for (const [kind, spec] of Object.entries(KINDS) as [ItemKind, KindSpec][]) {
      const src = [...libs.values()].map((l) => l.meshes.get(spec.mesh)).find(Boolean)!;
      const m = src.clone("item:" + kind, null, true);
      m.makeGeometryUnique();
      m.material = materials.get(spec.material);
      m.setEnabled(false); m.isVisible = false;
      // the instances draw the master's outline (the outline offsets along normals in model space: undo the scale). Babylon
      // runs the outline pass only for a master that is itself active and visible (hidden, its instances drew none), so
      // such a master stays on, scaled to nothing under the ground
      if (spec.outline) {
        m.renderOutline = true; m.outlineWidth = spec.outline.width / spec.scale; m.outlineColor.set(...spec.outline.color);
        m.setEnabled(true); m.isVisible = true; m.alwaysSelectAsActiveMesh = true; m.isPickable = false;
        m.scaling.setAll(0); m.position.set(0, -1000, 0);
      }
      this.masters.set(kind, m);
    }
  }

  get(kind: ItemKind): Item {
    const list = this.free.get(kind) ?? [];
    let it = list.pop();
    if (!it) {
      const inst = this.masters.get(kind)!.createInstance(kind);
      inst.isPickable = false;
      this.lighting.addCaster(inst);
      it = new Item(kind, inst);
    }
    it.node.setEnabled(true);
    it.node.scaling.setAll(KINDS[kind].scale);
    return it;
  }

  release(it: Item) {
    it.flight = null;
    it.node.parent = null;
    it.node.setEnabled(false);
    (this.free.get(it.kind) ?? this.free.set(it.kind, []).get(it.kind)!).push(it);
  }

  /** fly an item (world space) to a moving target; on arrival the callback snaps it where it belongs */
  /** `toRot`: the world rotation the item turns to over the flight (slerped from its current one), as the source's
   * stack moves do; without it the item keeps its orientation until it lands */
  fly(it: Item, target: () => Vector3, onArrive: () => void, dur = FLIGHT_TIME, hop = 2, endScale = KINDS[it.kind].scale, startScale = endScale, toRot?: () => Quaternion) {
    // the world matrix may be stale (a pooled item placed this frame still reports where it was released, e.g. at
    // the counter): recompute it. start is the pivot without the kind's lift, which the flight adds back.
    it.detach();
    const start = it.node.position.clone(), fromRot = it.node.rotationQuaternion!.clone();
    start.y -= KINDS[it.kind].y;
    it.flight = { t: 0, dur, start, target, hop, onArrive, startScale, endScale, fromRot, toRot };
    this.flights.push(it);
  }

  update(dt: number) {
    for (const it of this.flights.slice()) {
      const f = it.flight;
      if (!f) { this.flights.splice(this.flights.indexOf(it), 1); continue; }
      f.t += dt;
      const r = Math.min(1, f.t / f.dur);
      const tgt = f.target();
      const spec = KINDS[it.kind];
      it.node.position.set(f.start.x + (tgt.x - f.start.x) * r, f.start.y + (tgt.y - f.start.y) * r + f.hop * 4 * r * (1 - r) + spec.y, f.start.z + (tgt.z - f.start.z) * r);
      it.node.scaling.setAll(f.startScale + (f.endScale - f.startScale) * r);
      if (f.toRot) Quaternion.SlerpToRef(f.fromRot, f.toRot(), r, it.node.rotationQuaternion!);
      if (r >= 1) { it.flight = null; this.flights.splice(this.flights.indexOf(it), 1); f.onArrive(); }
    }
  }
}
