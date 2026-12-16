// Kit. Dev only: the editor's colour picker (Unity's Color window). Every colour field in the edit mode and the play-test
// page is an <input type="color">; a click on one opens this picker instead of the system's: a saturation/value square and
// a hue bar, the colour as hex, RGB (0–255 or 0–1) and HSV, the colour before beside the new one, the colours used
// lately, and two eyedroppers: one on the whole screen (the Scene view, the Game view, the Studio around it; the browser's
// EyeDropper, Chromium) and one on a reference image (the project's references/ folder, a file, or a pasted picture).
// The field is told as the system's picker tells it: `input` while the colour changes, `change` once when the picker
// closes with a new colour, so every form (materials, particles, components, screen UI) works with it unchanged.
// Esc puts the colour back; a click outside or Enter keeps it. A field with `data-native-picker` keeps the system's.

type RGB = [number, number, number];
/** an eyedropper (a pipette: its bulb at the top right, the glass down to the tip), drawn in the button's colour */
const DROPPER = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4.6l1.6-1.6a2.6 2.6 0 0 1 3.7 0l1.7 1.7a2.6 2.6 0 0 1 0 3.7L19.4 10"/><path d="M12 6.6l5.4 5.4"/><path d="M15.5 10.1l-8.8 8.8a2 2 0 0 1-1 .55L3 20.9l.55-2.7a2 2 0 0 1 .55-1l8.8-8.8"/></svg>`;
interface HSV { h: number; s: number; v: number }

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hex2 = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, "0");
export const toHex = (c: RGB) => `#${c.map(hex2).join("")}`;
export function parseHex(t: string): RGB | null {
  let s = t.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split("").map((x) => x + x).join("");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(s)) return null;
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB;
}
export function rgb2hsv([r, g, b]: RGB): HSV {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((h * 60) + 360) % 360, s: mx ? d / mx : 0, v: mx };
}
export function hsv2rgb({ h, s, v }: HSV): RGB {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}

const RECENT = "pk-colors-recent", LAST_REF = "pk-colors-ref", UNIT = "pk-colors-unit";
const store = { get(k: string) { try { return localStorage.getItem(k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* a private window */ } } };
const recent = (): string[] => { try { return JSON.parse(store.get(RECENT) ?? "[]").filter((x: unknown) => typeof x === "string").slice(0, 16); } catch { return []; } };
const remember = (hex: string) => store.set(RECENT, JSON.stringify([hex, ...recent().filter((x) => x !== hex)].slice(0, 16)));

const CSS = `
.pk-cp { position: fixed; z-index: 60; width: 248px; padding: 8px; background: #1b2026; border: 1px solid #3d464f; border-radius: 6px; box-shadow: 0 8px 28px rgba(0,0,0,.55); color: #d7dde3; font: 12px Inter, system-ui, sans-serif; user-select: none; }
.pk-cp.wide { width: 520px; }
.pk-cp .cols { display: flex; gap: 10px; }
.pk-cp .main { width: 232px; flex: none; display: flex; flex-direction: column; gap: 6px; }
.pk-cp canvas { display: block; border-radius: 3px; cursor: crosshair; }
.pk-cp .row { display: flex; gap: 4px; align-items: center; }
.pk-cp .row > span { width: 30px; flex: none; color: #8a96a3; }
.pk-cp input { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px 4px; width: 100%; min-width: 0; box-sizing: border-box; }
.pk-cp input.bad { border-color: #e0614f; }
.pk-cp button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 2px 7px; cursor: pointer; white-space: nowrap; }
.pk-cp button:hover { background: #363e46; }
.pk-cp button.on { background: #b07d10; border-color: #d39a1c; color: #111; }
.pk-cp button.drop { display: inline-flex; align-items: center; gap: 4px; }
.pk-cp button.drop svg { width: 13px; height: 13px; flex: none; }
.pk-cp .cmp { display: flex; height: 22px; border: 1px solid #3d464f; border-radius: 3px; overflow: hidden; flex: 1; }
.pk-cp .cmp div { flex: 1; cursor: default; }
.pk-cp .cmp .old { cursor: pointer; }
.pk-cp .sw { display: flex; flex-wrap: wrap; gap: 3px; min-height: 14px; }
.pk-cp .sw div { width: 12px; height: 12px; border: 1px solid #3d464f; border-radius: 2px; cursor: pointer; }
.pk-cp .note { color: #8a96a3; font-size: 11px; }
.pk-cp .ref { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.pk-cp .ref select { font: inherit; color: inherit; background: #12161a; border: 1px solid #3d464f; border-radius: 3px; padding: 2px; min-width: 0; flex: 1; }
.pk-cp .refbox { position: relative; height: 196px; background: repeating-conic-gradient(#2a3036 0 25%, #20252a 0 50%) 0 0/12px 12px; border-radius: 3px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.pk-cp .loupe { position: absolute; pointer-events: none; border: 2px solid #fff; border-radius: 50%; box-shadow: 0 0 0 1px #000; display: none; }
`;

interface Open { input: HTMLInputElement; before: string; root: HTMLElement; close(keep: boolean): void }
let open: Open | null = null;

/** Every colour field of this page opens the editor's picker. Once per page. */
export function installColorPicker() {
  if ((window as { __pkColorPicker?: boolean }).__pkColorPicker) return;
  (window as { __pkColorPicker?: boolean }).__pkColorPicker = true;
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  const field = (t: EventTarget | null) => {
    const i = (t as Element | null)?.closest?.("input[type=color]") as HTMLInputElement | null;
    return i && !i.disabled && !i.hasAttribute("data-native-picker") && !i.closest(".pk-cp") ? i : null;
  };
  document.addEventListener("click", (e) => {
    const i = field(e.target); if (!i) return;
    e.preventDefault(); e.stopPropagation();
    if (open?.input === i) open.close(true); else openPicker(i);
  }, { capture: true });
  document.addEventListener("keydown", (e) => {
    const i = field(e.target); if (!i || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault(); e.stopPropagation(); openPicker(i);
  }, { capture: true });
}

/** Opens the picker on a colour field (the click on one does; a test may call it) */
export function openPicker(input: HTMLInputElement) {
  open?.close(true);
  const before = input.value || "#000000";
  let rgb: RGB = parseHex(before) ?? [0, 0, 0], hsv = rgb2hsv(rgb), unit01 = store.get(UNIT) === "1";
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const root = el("div", "pk-cp"); root.tabIndex = -1;
  const cols = el("div", "cols"), main = el("div", "main"); cols.append(main); root.append(cols);

  // the square (saturation → right, value → up) and the hue bar
  const W = 232, SQ = 140, HB = 14, dpr = window.devicePixelRatio || 1;
  const mk = (h: number) => { const c = el("canvas"); c.width = W * dpr; c.height = h * dpr; c.style.width = `${W}px`; c.style.height = `${h}px`; return c; };
  const sq = mk(SQ), hue = mk(HB);
  main.append(sq, hue);

  // before | now, the eyedroppers
  const cmpRow = el("div", "row"), cmp = el("div", "cmp"), old = el("div", "old"), now = el("div");
  old.style.background = before; old.title = "the colour before: click to take it back";
  cmp.append(old, now);
  // the two eyedroppers, each with the dropper's picture before its word (Tyler, 2026-11-23: "tôi không thấy icon ống hút
  // màu": a word alone did not read as an eyedropper)
  const screenBtn = el("button", "drop"), imgBtn = el("button", "drop");
  screenBtn.innerHTML = `${DROPPER}<span>Screen</span>`; imgBtn.innerHTML = `${DROPPER}<span>Image</span>`;
  screenBtn.title = "Eyedropper: pick a colour anywhere on the screen (the Scene view, the Game view, a reference open beside it)";
  imgBtn.title = "Eyedropper on a reference image: the project's references/ folder, a file, or a picture pasted with ⌘V";
  const hasDropper = typeof (window as unknown as { EyeDropper?: unknown }).EyeDropper === "function";
  if (!hasDropper) { screenBtn.disabled = true; screenBtn.title = "this browser has no screen eyedropper (Chrome or the Studio has): use Image"; screenBtn.style.opacity = ".45"; }
  cmpRow.append(cmp, screenBtn, imgBtn);
  main.append(cmpRow);

  // hex, RGB, HSV
  const hexIn = el("input"); hexIn.spellcheck = false;
  const unitBtn = el("button"); unitBtn.title = "RGB as 0–255 or as 0–1 (the materials' numbers)";
  const hexRow = el("div", "row"); hexRow.append(el("span", "", "Hex"), hexIn, unitBtn);
  const num = () => { const i = el("input"); i.inputMode = "decimal"; return i; };
  const rIn = [num(), num(), num()], hIn = [num(), num(), num()];
  const rgbRow = el("div", "row"), hsvRow = el("div", "row");
  rgbRow.append(el("span", "", "RGB"), ...rIn); hsvRow.append(el("span", "", "HSV"), ...hIn);
  rIn.forEach((x, j) => (x.title = ["red", "green", "blue"][j])); hIn.forEach((x, j) => (x.title = ["hue 0–360", "saturation 0–100", "value 0–100"][j]));
  main.append(hexRow, rgbRow, hsvRow);

  const swRow = el("div", "sw"), swNote = el("div", "note", "Recent"), msg = el("div", "note");
  msg.style.color = "#f0c65a"; msg.style.display = "none";
  main.append(swNote, swRow, msg);
  const say = (t: string) => { msg.textContent = t; msg.style.display = t ? "" : "none"; };

  // the reference image pane (opened by Image)
  let refPane: HTMLElement | null = null;

  const paint = () => {
    const g = sq.getContext("2d")!, w = sq.width, h = sq.height;
    g.fillStyle = `hsl(${hsv.h},100%,50%)`; g.fillRect(0, 0, w, h);
    const wg = g.createLinearGradient(0, 0, w, 0); wg.addColorStop(0, "#fff"); wg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = wg; g.fillRect(0, 0, w, h);
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, "rgba(0,0,0,0)"); bg.addColorStop(1, "#000"); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const x = hsv.s * w, y = (1 - hsv.v) * h;
    g.lineWidth = 2 * dpr; g.strokeStyle = hsv.v > 0.55 && hsv.s < 0.5 ? "#000" : "#fff"; g.beginPath(); g.arc(x, y, 6 * dpr, 0, Math.PI * 2); g.stroke();
    const hg = hue.getContext("2d")!, hw = hue.width, hh = hue.height, grad = hg.createLinearGradient(0, 0, hw, 0);
    for (let i = 0; i <= 6; i++) grad.addColorStop(i / 6, `hsl(${i * 60},100%,50%)`);
    hg.fillStyle = grad; hg.fillRect(0, 0, hw, hh);
    const hx = (hsv.h / 360) * hw; hg.fillStyle = "#fff"; hg.strokeStyle = "#000"; hg.lineWidth = dpr; hg.fillRect(hx - 2 * dpr, 0, 4 * dpr, hh); hg.strokeRect(hx - 2 * dpr, 0, 4 * dpr, hh);
  };
  const r4 = (x: number) => Math.round(x * 1000) / 1000;
  const show = (except?: HTMLInputElement) => {
    const hex = toHex(rgb);
    now.style.background = hex; now.title = `the colour now: ${hex}`;
    if (except !== hexIn) { hexIn.value = hex; hexIn.classList.remove("bad"); }
    unitBtn.textContent = unit01 ? "0–1" : "0–255";
    rIn.forEach((x, j) => { if (x !== except) x.value = String(unit01 ? r4(rgb[j] / 255) : Math.round(rgb[j])); });
    const hv = [Math.round(hsv.h), Math.round(hsv.s * 100), Math.round(hsv.v * 100)];
    hIn.forEach((x, j) => { if (x !== except) x.value = String(hv[j]); });
    paint();
  };
  // the field told as the system's picker tells it
  const tell = () => {
    const hex = toHex(rgb);
    if (input.value === hex) return;
    input.value = hex;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const setRgb = (c: RGB, except?: HTMLInputElement, keepHue = false) => {
    rgb = c.map((x) => Math.round(clamp(x, 0, 255))) as RGB;
    const n = rgb2hsv(rgb); hsv = keepHue && (n.s === 0 || n.v === 0) ? { ...n, h: hsv.h } : n;
    show(except); tell();
  };
  const setHsv = (h: HSV, except?: HTMLInputElement) => { hsv = h; rgb = hsv2rgb(h).map(Math.round) as RGB; show(except); tell(); };

  const drag = (c: HTMLCanvasElement, at: (fx: number, fy: number) => void) => {
    c.addEventListener("pointerdown", (e) => {
      e.preventDefault(); c.setPointerCapture(e.pointerId);
      const go = (ev: PointerEvent) => { const r = c.getBoundingClientRect(); at(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height)); };
      go(e);
      const mv = (ev: PointerEvent) => go(ev), up = () => { c.removeEventListener("pointermove", mv); c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up); };
      c.addEventListener("pointermove", mv); c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    });
  };
  drag(sq, (fx, fy) => setHsv({ h: hsv.h, s: fx, v: 1 - fy }));
  drag(hue, (fx) => setHsv({ ...hsv, h: Math.min(359.9, fx * 360) }));

  hexIn.addEventListener("input", () => { const c = parseHex(hexIn.value); hexIn.classList.toggle("bad", !c); if (c) setRgb(c, hexIn); });
  rIn.forEach((x, j) => x.addEventListener("input", () => {
    const v = Number(x.value); if (!Number.isFinite(v) || x.value.trim() === "") return;
    const c = [...rgb] as RGB; c[j] = unit01 ? v * 255 : v; setRgb(c, x, true);
  }));
  hIn.forEach((x, j) => x.addEventListener("input", () => {
    const v = Number(x.value); if (!Number.isFinite(v) || x.value.trim() === "") return;
    const h = { ...hsv }; if (j === 0) h.h = clamp(v, 0, 359.9); else if (j === 1) h.s = clamp(v / 100); else h.v = clamp(v / 100);
    setHsv(h, x);
  }));
  [hexIn, ...rIn, ...hIn].forEach((x) => x.addEventListener("blur", () => show()));
  unitBtn.onclick = () => { unit01 = !unit01; store.set(UNIT, unit01 ? "1" : "0"); show(); };
  old.onclick = () => setRgb(parseHex(before) ?? rgb);

  const drawRecent = () => {
    swRow.replaceChildren(...recent().map((h) => { const d = el("div"); d.style.background = h; d.title = h; d.onclick = () => setRgb(parseHex(h) ?? rgb); return d; }));
    swNote.style.display = swRow.childElementCount ? "" : "none";
  };
  drawRecent();

  // the screen's eyedropper: while it runs, the page hears no click; one that reaches the page means it did not start
  // (a page driven by a test, a browser that refused it): it is stopped and the picker comes back, saying so
  let picking: AbortController | null = null;
  const NO_DROPPER = "The screen eyedropper did not start here: use Image, or pick in Chrome or the Studio.";
  screenBtn.onclick = async () => {
    const ED = (window as unknown as { EyeDropper?: new () => { open(o?: { signal?: AbortSignal }): Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!ED || picking) return;
    say("");
    const ac = new AbortController(); picking = ac;
    root.style.visibility = "hidden"; // the picker itself not in the way
    try { const r = await new ED().open({ signal: ac.signal }); const c = parseHex(r.sRGBHex) ?? (r.sRGBHex.match(/\d+/g)?.slice(0, 3).map(Number) as RGB | undefined); if (c) setRgb(c); }
    catch (e) { if ((e as Error).name !== "AbortError") say(NO_DROPPER); } // AbortError: Esc, nothing picked
    finally { if (picking === ac) picking = null; root.style.visibility = ""; root.focus(); }
  };
  const stopPicking = () => { if (!picking) return false; picking.abort(); picking = null; say(NO_DROPPER); return true; };

  imgBtn.onclick = () => {
    if (refPane) { refPane.remove(); refPane = null; root.classList.remove("wide"); imgBtn.classList.remove("on"); place(); return; }
    refPane = referencePane((c) => setRgb(c)); cols.append(refPane); root.classList.add("wide"); imgBtn.classList.add("on"); place();
  };

  // keys: Esc takes the colour back, Enter keeps it; nothing reaches the editor's shortcuts
  root.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape" && stopPicking()) { e.preventDefault(); say(""); }
    else if (e.key === "Escape") { e.preventDefault(); close(false); }
    else if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLElement).blur?.(); close(true); }
  });
  root.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); if (!refPane) imgBtn.click(); refPane?.dispatchEvent(new CustomEvent("pk-image", { detail: f })); } });
  const outside = (e: PointerEvent) => {
    if (picking) { e.preventDefault(); e.stopPropagation(); stopPicking(); return; } // the click was meant for the eyedropper
    if (!root.contains(e.target as Node) && e.target !== input) close(true);
  };

  function place() {
    const r = input.getBoundingClientRect(), w = root.offsetWidth, h = root.offsetHeight, vw = innerWidth, vh = innerHeight;
    let x = r.left, y = r.bottom + 4;
    if (y + h > vh - 6) y = Math.max(6, r.top - h - 4);
    if (x + w > vw - 6) x = Math.max(6, vw - w - 6);
    root.style.left = `${x}px`; root.style.top = `${y}px`;
  }
  function close(keep: boolean) {
    if (open?.root !== root) return;
    open = null;
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("resize", place);
    root.remove();
    if (!keep) { rgb = parseHex(before) ?? rgb; tell(); }
    if (input.value !== before) { input.dispatchEvent(new Event("change", { bubbles: true })); remember(input.value); }
  }

  document.body.append(root);
  open = { input, before, root, close };
  show(); place();
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("resize", place);
  root.focus();
}

/** the eyedropper on a picture: the project's references (dev server), a file, or one pasted / dropped */
function referencePane(pick: (c: RGB) => void): HTMLElement {
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const pane = el("div", "ref");
  const top = el("div", "row"), sel = el("select"), fileBtn = el("button", "", "File…"), avg = el("button", "", "1 px");
  sel.title = "a picture from the project's references/ folder";
  avg.title = "one pixel, or the average of 5 × 5 around it (a JPEG's noise, a textured surface)";
  top.append(sel, fileBtn, avg);
  const box = el("div", "refbox"), cv = el("canvas"), loupe = el("canvas", "loupe"), info = el("div", "note", "Choose a reference, open a file, or paste a picture (⌘V).");
  box.append(cv, loupe);
  pane.append(top, box, info);
  let avg5 = false;
  avg.onclick = () => { avg5 = !avg5; avg.textContent = avg5 ? "5×5" : "1 px"; avg.classList.toggle("on", avg5); };

  const BW = 264, BH = 196, L = 88, Z = 8; // the box, the loupe's size and zoom
  const src = el("canvas"); let srcG: CanvasRenderingContext2D | null = null, scale = 1;
  loupe.width = L; loupe.height = L; loupe.style.width = `${L}px`; loupe.style.height = `${L}px`;
  const load = (url: string, name: string, revoke = false) => {
    const img = new Image();
    img.onload = () => {
      src.width = img.naturalWidth; src.height = img.naturalHeight;
      srcG = src.getContext("2d", { willReadFrequently: true }); srcG!.drawImage(img, 0, 0);
      scale = Math.min(BW / img.naturalWidth, BH / img.naturalHeight, 4);
      const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale)), dpr = window.devicePixelRatio || 1;
      cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`;
      const g = cv.getContext("2d")!; g.imageSmoothingEnabled = scale < 1; g.drawImage(img, 0, 0, cv.width, cv.height);
      info.textContent = `${name} · ${img.naturalWidth} × ${img.naturalHeight}: click a pixel`;
      if (revoke) URL.revokeObjectURL(url);
    };
    img.onerror = () => { info.textContent = `${name} could not be opened`; };
    img.src = url;
  };
  const at = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect();
    return { x: Math.floor(((e.clientX - r.left) / r.width) * src.width), y: Math.floor(((e.clientY - r.top) / r.height) * src.height) };
  };
  const sample = (x: number, y: number): RGB | null => {
    if (!srcG) return null;
    const k = avg5 ? 2 : 0, x0 = clamp(x - k, 0, src.width - 1), y0 = clamp(y - k, 0, src.height - 1);
    const w = Math.min(src.width - x0, 2 * k + 1), h = Math.min(src.height - y0, 2 * k + 1), d = srcG.getImageData(x0, y0, w, h).data;
    const s = [0, 0, 0]; let n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; n++; }
    return n ? (s.map((v) => v / n) as RGB) : null;
  };
  cv.addEventListener("pointermove", (e) => {
    if (!srcG) return;
    const { x, y } = at(e), br = box.getBoundingClientRect(), g = loupe.getContext("2d")!, n = L / Z;
    g.imageSmoothingEnabled = false; g.clearRect(0, 0, L, L);
    g.drawImage(src, x - Math.floor(n / 2), y - Math.floor(n / 2), n, n, 0, 0, L, L);
    g.strokeStyle = "#fff"; g.lineWidth = 1; const c = Math.floor(n / 2) * Z, s = avg5 ? 5 * Z : Z; g.strokeRect(c - (s - Z) / 2 + 0.5, c - (s - Z) / 2 + 0.5, s - 1, s - 1);
    Object.assign(loupe.style, { display: "block", left: `${e.clientX - br.left + 14}px`, top: `${e.clientY - br.top - L - 6}px` });
    if (e.clientY - br.top - L - 6 < 0) loupe.style.top = `${e.clientY - br.top + 14}px`;
    if (e.clientX - br.left + 14 + L > br.width) loupe.style.left = `${e.clientX - br.left - L - 14}px`;
    const c3 = sample(x, y); if (c3) info.textContent = `${toHex(c3)} at ${x}, ${y}${avg5 ? " (5×5)" : ""}`;
  });
  cv.addEventListener("pointerleave", () => (loupe.style.display = "none"));
  cv.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const { x, y } = at(e), c = sample(x, y); if (c) pick(c);
    const mv = (ev: PointerEvent) => { if (ev.buttons !== 1) return; const p = at(ev), cc = sample(p.x, p.y); if (cc) pick(cc); };
    const up = () => { cv.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    cv.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });
  const fromFile = (f: File) => load(URL.createObjectURL(f), f.name, true);
  pane.addEventListener("pk-image", (e) => fromFile((e as CustomEvent<File>).detail));
  box.addEventListener("dragover", (e) => e.preventDefault());
  box.addEventListener("drop", (e) => { e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) fromFile(f); });
  fileBtn.onclick = () => { const i = el("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => { const f = i.files?.[0]; if (f) fromFile(f); }; i.click(); };
  sel.onchange = () => { if (!sel.value) return; store.set(LAST_REF, sel.value); load(`/${sel.value.split("/").map(encodeURIComponent).join("/")}`, sel.value.split("/").pop()!); };

  // the project's references (a project without the folder, or a page with no dev server's edit endpoints: File and paste)
  sel.append(new Option("References…", ""));
  void fetch("/__edit/refs", { headers: { "x-pk-edit": "1" } }).then((r) => r.json()).then((d: { ok: boolean; images?: { path: string }[] }) => {
    const list = d.ok ? d.images ?? [] : [];
    if (!list.length) { sel.options[0].text = "No references/ images"; return; }
    const groups = new Map<string, HTMLOptGroupElement>();
    for (const im of list) {
      const dir = im.path.split("/").slice(0, -1).join("/");
      let gp = groups.get(dir); if (!gp) { gp = document.createElement("optgroup"); gp.label = dir; groups.set(dir, gp); sel.append(gp); }
      gp.append(new Option(im.path.split("/").pop()!, im.path));
    }
    const last = store.get(LAST_REF), first = list.find((x) => x.path === last) ?? list[0];
    sel.value = first.path; sel.onchange?.(new Event("change"));
  }).catch(() => { sel.options[0].text = "No references/ list"; });
  return pane;
}
