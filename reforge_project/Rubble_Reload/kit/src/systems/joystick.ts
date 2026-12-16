// Kit (lifted from v2's game/input.ts). Floating joystick in the DOM, sized like the original's 720×1280 "Expand" canvas: ring 200,
// knob 55, knob travel 66.7 canvas units. Direction only (magnitude is discarded downstream),
// reported once the pointer is more than 10 device pixels from the press point; the last direction
// persists while the finger is back inside that radius. Hidden while scripted camera moves run.

export class Joystick {
  /** the page's stick, the last one made (a gameplay component drives with the project's own when it made one) */
  static current: Joystick | null = null;
  /** stick direction (unit or zero), screen space: x right, y up */
  x = 0; y = 0;
  active = false;
  /** scripted/locked: the stick is hidden and ignored */
  locked = false;
  private pressX = 0; private pressY = 0; private pointerId: number | null = null;
  private moved = false;
  private root: HTMLDivElement; private ring: HTMLImageElement; private knob: HTMLImageElement;
  private simulated: { x: number; y: number } | null = null;
  private hinting = false;

  /** `images`: the ring and knob sprites (Bulldozer Master: Handle_Outline_Arrows, Handle_Plain) */
  constructor(parent: HTMLElement, images: { ring: string; knob: string }) {
    Joystick.current = this;
    this.root = document.createElement("div");
    this.root.id = "joystick";
    this.ring = new Image(); this.ring.src = images.ring; this.ring.className = "ring";
    this.knob = new Image(); this.knob.src = images.knob; this.knob.className = "knob";
    this.root.append(this.ring, this.knob);
    this.root.style.display = "none";
    parent.appendChild(this.root);
    const css = document.createElement("style");
    css.textContent = `#joystick{position:absolute;left:0;top:0;pointer-events:none;transform:translate(-50%,-50%)}
#joystick img{position:absolute;left:0;top:0;transform:translate(-50%,-50%);image-rendering:auto}
#joystick.hint .ring{animation:pk-joy-pulse 1s ease-in-out infinite}
#joystick.hint .knob{animation:pk-joy-orbit 1.6s linear infinite}
@keyframes pk-joy-pulse{0%,100%{transform:translate(-50%,-50%) scale(1)}50%{transform:translate(-50%,-50%) scale(1.08)}}
@keyframes pk-joy-orbit{0%{transform:translate(calc(-50% + var(--r)),-50%)}25%{transform:translate(-50%,calc(-50% + var(--r)))}50%{transform:translate(calc(-50% - var(--r)),-50%)}75%{transform:translate(-50%,calc(-50% - var(--r)))}100%{transform:translate(calc(-50% + var(--r)),-50%)}}`;
    document.head.appendChild(css);
    window.addEventListener("pointerdown", this.onDown, { passive: false });
    window.addEventListener("pointermove", this.onMove, { passive: false });
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onUp);
    window.addEventListener("resize", () => this.layout());
    this.layout();
  }

  /** canvas scale: min(w/720, h/1280) in CSS pixels */
  private get scale() { return Math.min(window.innerWidth / 720, window.innerHeight / 1280); }

  private layout() {
    const s = this.scale;
    this.ring.style.width = this.ring.style.height = `${200 * s}px`;
    this.knob.style.width = this.knob.style.height = `${55 * s}px`;
    this.root.style.setProperty("--r", `${45 * s}px`);
    if (this.hinting) this.placeHint();
  }

  /** the first-touch hint: the stick shown at the bottom centre, the ring pulsing and the knob circling, until the
   * first press (the project decides when; Bulldozer Master's "joystick hint on first touch") */
  showHint() {
    if (this.locked) return;
    this.hinting = true;
    this.root.classList.add("hint");
    this.root.style.display = "block";
    this.placeHint();
  }

  private placeHint() { this.root.style.left = "50%"; this.root.style.top = `${window.innerHeight * 0.8}px`; }

  private endHint() {
    if (!this.hinting) return;
    this.hinting = false;
    this.root.classList.remove("hint");
    this.knob.style.transform = "translate(-50%,-50%)";
  }

  private onDown = (e: PointerEvent) => {
    if (this.locked || this.pointerId !== null) return;
    this.endHint();
    this.pointerId = e.pointerId;
    this.pressX = e.clientX; this.pressY = e.clientY; this.moved = false;
    this.active = true; this.x = 0; this.y = 0;
    this.root.style.display = "block";
    this.root.style.left = `${e.clientX}px`; this.root.style.top = `${e.clientY}px`;
    this.knob.style.transform = "translate(-50%,-50%)";
    e.preventDefault();
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId || this.locked) return;
    const s = this.scale;
    let ox = (e.clientX - this.pressX) / (200 * s), oy = -(e.clientY - this.pressY) / (200 * s);
    const l = Math.hypot(ox, oy);
    if (l > 1) { ox /= l; oy /= l; }
    this.knob.style.transform = `translate(calc(-50% + ${ox * 66.7 * s}px), calc(-50% + ${-oy * 66.7 * s}px))`;
    const devPx = Math.hypot(e.clientX - this.pressX, e.clientY - this.pressY) * (window.devicePixelRatio || 1);
    if (devPx > 10) this.moved = true;
    if (this.moved && l > 1e-4) { this.x = ox / Math.max(l, 1e-4) * Math.min(l, 1); this.y = oy / Math.max(l, 1e-4) * Math.min(l, 1); const n = Math.hypot(this.x, this.y); this.x /= n; this.y /= n; }
    e.preventDefault();
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null; this.active = false; this.x = 0; this.y = 0;
    this.root.style.display = "none";
  };

  /** scripted input for captures and tests: unit direction or null to release */
  simulate(dir: { x: number; y: number } | null) {
    this.simulated = dir;
    if (dir && this.hinting) { this.endHint(); this.root.style.display = "none"; } // scripted input counts as the first touch
    if (dir) { const n = Math.hypot(dir.x, dir.y) || 1; this.x = dir.x / n; this.y = dir.y / n; this.active = true; }
    else { this.x = 0; this.y = 0; this.active = false; }
  }

  /** true when there is a direction to apply this frame */
  get moving() { return !this.locked && (this.active || !!this.simulated) && (this.x !== 0 || this.y !== 0); }

  setLocked(locked: boolean) { this.locked = locked; if (locked) { this.root.style.display = "none"; this.x = 0; this.y = 0; this.active = false; this.pointerId = null; } }
}
