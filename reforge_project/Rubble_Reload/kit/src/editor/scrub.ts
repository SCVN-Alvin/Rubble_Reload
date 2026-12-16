// Kit. Dev only: Unity's drag on a number (Tyler, 2026-11-26: "kéo số trên nhãn"): press on a number field (not being
// typed in) or on its row's label, drag left or right, and the number goes down or up, the object following at each move
// (the field's own `input` event, as typing does); let go and it is set (its `change`: one undo step where the field keeps
// one). A press without a drag types in the field as before. Shift: ten times faster, Alt: ten times finer; Escape puts
// the number back. A label drags its row's number only when the row has one (Position's three keep their own fields).

let installed = false;
const CSS = `
.ed input[type=number]:not(:focus):not(:disabled):not([readonly]) { cursor: ew-resize; }
.ed .pk-scrub-label { cursor: ew-resize; user-select: none; }
html.pk-scrubbing, html.pk-scrubbing * { cursor: ew-resize !important; user-select: none !important; }
`;

const isNumber = (e: Element | null): e is HTMLInputElement => e instanceof HTMLInputElement && e.type === "number" && !e.disabled && !e.readOnly;
/** a row label's one number field: the fields after it in its grid, up to the next label */
function rowField(label: HTMLElement): HTMLInputElement | null {
  const g = label.parentElement; if (!g || getComputedStyle(g).display !== "grid") return null;
  const found: HTMLInputElement[] = [];
  for (let n = label.nextElementSibling; n; n = n.nextElementSibling) {
    if (n.tagName === "SPAN" && !n.querySelector("input,select,button")) break; // the next row's label
    if (isNumber(n)) found.push(n); else found.push(...[...n.querySelectorAll("input")].filter(isNumber));
    if (found.length > 1) return null;
  }
  return found.length === 1 ? found[0] : null;
}
/** what a press on `t` drags: a number field not being typed in, or a label's one field */
function target(t: EventTarget | null): HTMLInputElement | null {
  if (!(t instanceof Element) || !t.closest(".ed")) return null;
  if (isNumber(t)) return document.activeElement === t ? null : t;
  const label = t.closest("span, label");
  return label instanceof HTMLElement && label.childElementCount === 0 ? rowField(label) : null;
}
const decimals = (step: number) => { const s = String(step); const i = s.indexOf("."); return i < 0 ? 0 : Math.min(6, s.length - i - 1); };

export function installNumberScrub() {
  if (installed) return; installed = true;
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st);
  // the labels that drag a number show it by their cursor
  document.addEventListener("pointerover", (e) => {
    const t = e.target; if (!(t instanceof HTMLElement) || t.childElementCount || !t.closest(".ed") || !/^(SPAN|LABEL)$/.test(t.tagName)) return;
    t.classList.toggle("pk-scrub-label", !!rowField(t));
  }, true);
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return;
    const input = target(e.target); if (!input) return;
    const fromLabel = e.target !== input;
    // a press on the field's own ▲▼ arrows (at its right end) is theirs: they step the number as before
    if (!fromLabel && e.offsetX >= input.clientWidth - 18) return;
    // the field being typed in (another one) is let go first, so its change and undo step come before this drag's
    // (2026-11-30 (review): the press below keeps the focus where it was, and A's change fired after B's drag)
    const was = document.activeElement;
    if (was instanceof HTMLElement && was !== input && was.matches("input, textarea, select, [contenteditable]")) was.blur();
    e.preventDefault(); // not focused (nor its text selected) unless the press ends without a drag
    // the pointer held by what was pressed, so its moves and its release reach this page even off it (an iframe's edge)
    const holder = e.target instanceof Element ? e.target : null, id = e.pointerId;
    try { holder?.setPointerCapture(id); } catch { /* a pointer the page no longer has: the window's events as before */ }
    const x0 = e.clientX, v0 = Number(input.value), had = input.value;
    const start = Number.isFinite(v0) && input.value !== "" ? v0 : 0;
    const stepAttr = Number(input.step), fixed = Number.isFinite(stepAttr) && stepAttr > 0;
    // a field without a step of its own (Unity's float): a step that grows with the number
    const base = fixed ? stepAttr : Math.max(0.01, Math.abs(start) * 0.01);
    const dec = fixed ? decimals(stepAttr) : 3;
    const min = input.min !== "" ? Number(input.min) : -Infinity, max = input.max !== "" ? Number(input.max) : Infinity;
    let moved = false, last = had;
    const put = (v: string) => { if (v === last) return; last = v; input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); };
    const move = (m: PointerEvent) => {
      const dx = m.clientX - x0;
      if (!moved && Math.abs(dx) < 3) return;
      if (!moved) { moved = true; document.documentElement.classList.add("pk-scrubbing"); }
      const speed = m.shiftKey ? 10 : m.altKey ? 0.1 : 1;
      const v = Math.min(max, Math.max(min, start + dx * base * speed * (fixed ? 0.5 : 1)));
      put(String(+v.toFixed(dec)));
    };
    let done = false;
    const end = (commit: boolean, released = false) => {
      if (done) return; done = true;
      removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("keydown", key, true);
      removeEventListener("pointercancel", up, true); removeEventListener("blur", up); holder?.removeEventListener("lostpointercapture", up);
      try { if (holder?.hasPointerCapture(id)) holder.releasePointerCapture(id); } catch { /* already let go */ }
      document.documentElement.classList.remove("pk-scrubbing");
      // the click the captured press ends in is the drag's, not the label's (a label's click would focus its field)
      // (only the click of this release: it comes in the same turn, so the guard goes after it)
      if (moved && released) { const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); }; addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, true), 0); }
      if (!moved) { if (!fromLabel) { input.focus(); input.select(); } return; }
      if (!commit) put(had);
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const up = (u: Event) => end(true, u.type === "pointerup");
    const key = (k: KeyboardEvent) => { if (k.key === "Escape" && moved) { k.preventDefault(); k.stopImmediatePropagation(); end(false); } };
    addEventListener("pointermove", move, true); addEventListener("pointerup", up, true); addEventListener("keydown", key, true);
    // a release the page never sees (the pointer cancelled, its capture lost, the window left) ends the drag where it is,
    // instead of the number following the mouse with no button held (2026-11-30 (review))
    addEventListener("pointercancel", up, true); addEventListener("blur", up); holder?.addEventListener("lostpointercapture", up);
  }, true);
}
