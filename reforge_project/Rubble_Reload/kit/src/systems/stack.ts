// Kit (lifted from v2's game/stack.ts). A stack of items on a set of slot points (columns), layered upward by the item height. Items
// arrive by flight (re-aimed at their slot every frame) and leave from the top (LIFO).
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { type Item, type ItemKind, type ItemPool, itemHeight } from "./items";

export class Stack {
  readonly items: Item[] = [];
  /** items in flight toward this stack (reserved slots) */
  readonly incoming: Item[] = [];
  /** items beyond `visibleCap` are counted but not shown */
  hiddenCount = 0;
  private tmp = new Vector3();

  constructor(
    readonly parent: TransformNode,
    readonly points: Vector3[],
    readonly height: number,
    readonly max: number,
    readonly visibleCap = Infinity,
    readonly kinds: ItemKind[] | null = null,
  ) {}

  get count() { return this.items.length + this.incoming.length + this.hiddenCount; }
  get full() { return this.count >= this.max; }
  get top(): Item | null { return this.items[this.items.length - 1] ?? null; }
  accepts(k: ItemKind) { return !this.full && (!this.kinds || this.kinds.includes(k)); }

  /** local slot pose for the i-th item */
  slot(i: number): Vector3 {
    const p = this.points[i % this.points.length];
    return new Vector3(p.x, p.y + Math.floor(i / this.points.length) * this.height, p.z);
  }
  slotWorld(i: number): Vector3 { return Vector3.TransformCoordinatesToRef(this.slot(i), this.parent.getWorldMatrix(), this.tmp).clone(); }
  /** world position of the top of the stack (for arrows and MAX billboards) */
  topWorld(): Vector3 { return this.slotWorld(this.items.length); }

  /** send an item flying into this stack; it lands in the next free slot (`hop`: the arc's height, the flight's default
   * otherwise) */
  push(it: Item, pool: ItemPool, dur?: number, onLand?: () => void, hop?: number) {
    const index = this.items.length + this.incoming.length;
    if (index >= this.visibleCap) {
      // over the visible cap: fly to the top and vanish, only the count grows
      this.incoming.push(it);
      // it shrinks away from its current size (fly's start scale defaults to the end scale: 0 would hide the whole flight)
      pool.fly(it, () => this.slotWorld(Math.min(index, this.visibleCap)), () => { this.incoming.splice(this.incoming.indexOf(it), 1); this.hiddenCount++; pool.release(it); }, dur, 2, 0, it.node.scaling.x, () => it.slotRotation(this.parent));
      return;
    }
    this.incoming.push(it);
    pool.fly(it, () => this.slotWorld(this.items.length + this.incoming.indexOf(it)), () => {
      this.incoming.splice(this.incoming.indexOf(it), 1);
      this.items.push(it);
      this.reslot();
      onLand?.();
    }, dur, hop, undefined, undefined, () => it.slotRotation(this.parent)); // turns to the slot's orientation in flight (source)
  }

  /** snap every landed item to its slot (after removals or reslotting) */
  reslot() {
    const rot = Quaternion.Identity();
    this.items.forEach((it, i) => it.place(this.parent, this.slot(i), rot));
  }

  /** take the top item (visible); hidden ones are consumed first since they sit above */
  pop(pool: ItemPool, kind?: ItemKind): Item | null {
    if (this.hiddenCount > 0 && (!kind || this.items.length === 0 || this.top!.kind === kind)) {
      this.hiddenCount--;
      const k = kind ?? this.top?.kind ?? (this.kinds?.length === 1 ? this.kinds[0] : undefined); // a fully hidden stack has no top
      if (!k) return null;
      const it = pool.get(k);
      this.parent.computeWorldMatrix(); it.place(null, this.slotWorld(this.items.length), this.parent.absoluteRotationQuaternion.clone());
      return it;
    }
    if (kind) {
      for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i].kind === kind) { const [it] = this.items.splice(i, 1); it.detach(); this.reslot(); return it; }
      return null;
    }
    const it = this.items.pop() ?? null;
    if (it) it.detach();
    return it;
  }

  has(kind: ItemKind) { return this.items.some((i) => i.kind === kind); }
  setVisible(v: boolean) { for (const it of this.items) it.node.setEnabled(v); }

  static pointsOf(parent: TransformNode, nodes: TransformNode[]): Vector3[] {
    // slot points as local offsets of `parent`
    const inv = parent.getWorldMatrix().clone().invert();
    return nodes.map((n) => Vector3.TransformCoordinates(n.getAbsolutePosition(), inv));
  }
}

export const heightOf = itemHeight;
