// Kit (D-230 Q4). A conveyor's motion as numbers, no Babylon: items riding a path (straight runs between corner points)
// at `speed`, never closer than `spacing` along it, the first one waiting at the end while the end is full (the belt backs
// up behind it, as Pizza Ready's and Bulldozer Master's belts do); and a rider (a cart on a rail) going along the same path,
// end to end and back or round, waiting at each end. Rails and conveyors took 12 % of all directors' rounds in the pilot,
// the same notes 7 to 15 times in some projects (spacing, speed, items jumping, the hand-off at the end), because each
// playable built its own. The component (components.ts, Conveyor) places the item copies and the cart from these numbers.
// Generic: no playable's names.

export type P3 = { x: number; y: number; z: number };

/** a path through its points: its length and the point at a distance along it */
export class Path {
  readonly lengths: number[] = [];
  readonly length: number;
  constructor(readonly points: P3[]) {
    if (points.length < 2) throw new Error("a conveyor's path needs a start and an end");
    let total = 0;
    for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i]; total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); this.lengths.push(total); }
    this.length = total;
  }
  /** the point `s` along the path (clamped to its ends), and the direction it faces there */
  at(s: number): { p: P3; dir: P3 } {
    const d = Math.max(0, Math.min(this.length, s));
    let i = this.lengths.findIndex((l) => l >= d); if (i < 0) i = this.lengths.length - 1;
    const a = this.points[i], b = this.points[i + 1], from = i ? this.lengths[i - 1] : 0, seg = this.lengths[i] - from || 1, t = (d - from) / seg;
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1;
    return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }, dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len, z: (b.z - a.z) / len } };
  }
}

export type BeltItem<T> = { s: number; item: T };

/** items on a belt: `put` at the start when there is room, carried at `speed`, kept `spacing` apart; one at the end is
 * handed on by `take` when `canTake()` says the end has room, else it waits and the rest back up behind it */
export class Belt<T> {
  readonly items: BeltItem<T>[] = []; // the first is the furthest along
  constructor(readonly path: Path, public speed: number, public spacing: number, public capacity = Infinity) {}
  /** room for one more at the start: the last one has moved a spacing on, and fewer than `capacity` ride */
  get room(): boolean { const last = this.items[this.items.length - 1]; return this.items.length < this.capacity && (!last || last.s >= this.spacing); }
  put(item: T): boolean { if (!this.room) return false; this.items.push({ s: 0, item }); return true; }
  /** carries every item `dt` seconds on; returns those handed on at the end (`canTake` asked for each, in order) */
  step(dt: number, canTake: () => boolean): T[] {
    const out: T[] = [], end = this.path.length;
    const handOn = () => { while (this.items.length && this.items[0].s >= end - 1e-9 && canTake()) out.push(this.items.shift()!.item); };
    // the one waiting at the end goes first, so the next moves up in this same frame (never a frame lost behind it)
    handOn();
    let limit = Infinity; // how far the one in front lets the next go
    // never backwards: a spacing raised while they ride (the editor) holds the ones behind until there is room again
    for (const it of this.items) { it.s = Math.max(it.s, Math.min(it.s + this.speed * dt, end, limit)); limit = it.s - this.spacing; }
    handOn();
    return out;
  }
  /** where each item is now */
  places(): { item: T; p: P3; dir: P3 }[] { return this.items.map((it) => ({ item: it.item, ...this.path.at(it.s) })); }
}

/** a rail's points: a loop is closed back to its start, so the cart drives round instead of jumping from the end to the
 * start (the final review of 2026-12-07); there and back, or a path already closed, as drawn */
export function railPoints(points: P3[], loop: boolean): P3[] {
  const a = points[0], b = points[points.length - 1];
  if (!loop || !a || !b || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-3) return points;
  return [...points, { ...a }];
}

/** a cart on a rail: along the path at `speed`, waiting `wait` s at each end, then back (`loop` false) or from the start
 * again (`loop` true); `arrived` names the end it has just reached (for the When → Do events) */
export class Rider {
  s = 0; private dirn = 1; private waited = 0; waiting = true;
  constructor(readonly path: Path, public speed: number, public wait: number, public loop = false) {}
  step(dt: number): { at: P3; dir: P3; arrived: "start" | "end" | null } {
    let arrived: "start" | "end" | null = null;
    if (this.waiting) {
      this.waited += dt;
      if (this.waited >= this.wait) { this.waiting = false; this.waited = 0; }
    } else {
      this.s += this.dirn * this.speed * dt;
      if (this.s >= this.path.length) { this.s = this.path.length; this.waiting = true; arrived = "end"; if (this.loop) this.s = 0; else this.dirn = -1; }
      else if (this.s <= 0) { this.s = 0; this.waiting = true; arrived = "start"; this.dirn = 1; }
    }
    const { p, dir } = this.path.at(this.s);
    return { at: p, dir: this.dirn < 0 ? { x: -dir.x, y: -dir.y, z: -dir.z } : dir, arrived };
  }
}
