// Kit. The edit mode's own yes / no question, a dialog in the page. The browser's window.confirm is not used: an embedded
// frame without `allow-modals` (the Studio's preview) and some in-app browsers answer it "no" at once without showing it,
// so Delete did nothing and said nothing. Enter answers yes, Escape no.
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

const CSS = `
.ed-ask-back { position: fixed; inset: 0; z-index: 30; background: rgba(0, 0, 0, .45); display: flex; align-items: center; justify-content: center; }
.ed-ask { width: min(420px, calc(100vw - 32px)); box-sizing: border-box; padding: 14px 16px 12px; background: #161a1e; border: 1px solid #4a545e; border-radius: 8px; box-shadow: 0 12px 32px rgba(0, 0, 0, .55); font: 12px/1.45 system-ui, sans-serif; color: #e8ecef; }
.ed-ask .text { white-space: pre-wrap; overflow-wrap: anywhere; }
.ed-ask .row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.ed-ask button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 4px 12px; cursor: pointer; }
.ed-ask button.ok { background: #b07d10; border-color: #d39a1c; color: #111; font-weight: 600; }
.ed-ask button.ok.danger { background: #b8463a; border-color: #d4604f; color: #fff; }
/* choices that have a picture: the same grid of tiles the Scene Assets column shows, so what is being chosen can be
   seen and not only read (Tyler, 2026-11-18: "do không có hình ảnh nên không biết là model đó ra sao"). */
.ed-ask.wide { width: min(640px, calc(100vw - 32px)); }
.ed-ask .pics { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 8px; margin-top: 10px;
  max-height: min(56vh, 420px); overflow: auto; padding-right: 6px; }
/* a column, so a name that runs to two lines takes its own room instead of sitting over the picture */
.ed-ask .pics button { display: flex; flex-direction: column; width: 100%; text-align: center; padding: 0 0 6px; }
.ed-ask .pics .pic { flex: 0 0 auto; aspect-ratio: 4 / 3; background: #0f1316; border-bottom: 1px solid #3d464f;
  display: flex; align-items: center; justify-content: center; color: #6f7b86; font-size: 11px; }
.ed-ask .pics .pic img { max-width: 100%; max-height: 100%; display: block; }
.ed-ask .pics .nm { padding: 5px 5px 0; font-size: 11px; line-height: 1.3; font-weight: 600; overflow-wrap: anywhere; }
.ed-ask .pics .ht { flex: 1 1 auto; padding: 2px 5px 0; font-size: 10px; line-height: 1.25; color: #8b949d;
  font-weight: 400; overflow-wrap: anywhere; }
/* on the one the dialog opens with (the gold tile), grey on gold cannot be read */
.ed-ask .pics button.ok .ht { color: #4a3a07; }
`;
let styled = false;
/** a key typed into a field behind the open dialog (one focused after it opened: the name field a page opens on load, or
 * Create Empty's) is not its answer: Enter there picked the dialog's first choice (found 2026-12-10: a rename's
 * Enter answered "Put them back?" and wrote a lost draft's group over the saved one), so it is dropped and the focus goes
 * back into the dialog. True when it was one */
const behind = (box: HTMLElement, e: KeyboardEvent) => {
  const t = e.target;
  if (!(t instanceof HTMLElement) || box.contains(t) || !(t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return false;
  e.stopImmediatePropagation(); e.preventDefault();
  (box.querySelector("input, select, button.ok, button") as HTMLElement | null)?.focus();
  return true;
};

/** ask, and resolve true for `yes`; `danger` paints the yes button red (a delete) */
export function ask(text: string, yes = "OK", danger = false): Promise<boolean> {
  if (!styled) { const s = el("style"); s.textContent = CSS; document.head.append(s); styled = true; }
  return new Promise((done) => {
    const back = el("div", "ed-ask-back"), box = el("div", "ed-ask");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    const no = el("button", "", "Cancel"), ok = el("button", "ok" + (danger ? " danger" : ""), yes);
    const row = el("div", "row"); row.append(no, ok);
    box.append(el("div", "text", text), row); back.append(box); document.body.append(back);
    const end = (v: boolean) => { window.removeEventListener("keydown", keys, true); back.remove(); done(v); };
    // the editor's own keys (Delete, ⌘Z…) wait while the question is open
    const keys = (e: KeyboardEvent) => { if (behind(box, e)) return; e.stopImmediatePropagation(); if (e.key === "Enter") { e.preventDefault(); end(true); } else if (e.key === "Escape") { e.preventDefault(); end(false); } };
    window.addEventListener("keydown", keys, true);
    no.onclick = () => end(false); ok.onclick = () => end(true);
    back.onclick = (e) => { if (e.target === back) end(false); };
    ok.focus();
  });
}

/** ask for a name, a text field in the same dialog: resolve the text (trimmed), or null for Cancel / Escape / empty */
export function askText(text: string, value = "", yes = "OK"): Promise<string | null> {
  if (!styled) { const s = el("style"); s.textContent = CSS; document.head.append(s); styled = true; }
  return new Promise((done) => {
    const back = el("div", "ed-ask-back"), box = el("div", "ed-ask");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    const input = el("input"); input.value = value;
    input.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:8px;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:4px 6px";
    const no = el("button", "", "Cancel"), ok = el("button", "ok", yes);
    const row = el("div", "row"); row.append(no, ok);
    box.append(el("div", "text", text), input, row); back.append(box); document.body.append(back);
    const end = (v: string | null) => { window.removeEventListener("keydown", keys, true); back.remove(); done(v && v.trim() ? v.trim() : null); };
    const keys = (e: KeyboardEvent) => { if (behind(box, e)) return; e.stopImmediatePropagation(); if (e.key === "Enter") { e.preventDefault(); end(input.value); } else if (e.key === "Escape") { e.preventDefault(); end(null); } };
    window.addEventListener("keydown", keys, true);
    no.onclick = () => end(null); ok.onclick = () => end(input.value);
    back.onclick = (e) => { if (e.target === back) end(null); };
    input.focus(); input.select();
  });
}

/** a number field of askNumbers */
export interface AskNumber { id: string; label: string; value: number; min?: number; max?: number; step?: number; hint?: string }
/** ask for several numbers (a labelled field each, in a grid): resolve them by id, or null for Cancel / Escape; Enter is OK */
export function askNumbers(text: string, fields: AskNumber[], yes = "OK"): Promise<Record<string, number> | null> {
  if (!styled) { const s = el("style"); s.textContent = CSS; document.head.append(s); styled = true; }
  return new Promise((done) => {
    const back = el("div", "ed-ask-back"), box = el("div", "ed-ask");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    const grid = el("div"); grid.style.cssText = "display:grid;grid-template-columns:auto 90px;gap:6px 10px;align-items:center;margin-top:10px";
    const inputs = fields.map((f) => {
      const l = el("label", "", f.label); l.title = f.hint ?? ""; l.style.cssText = "font-size:12px;color:#c9d1d9";
      const i = el("input") as HTMLInputElement; i.type = "number"; i.value = String(f.value); if (f.min !== undefined) i.min = String(f.min); if (f.max !== undefined) i.max = String(f.max); i.step = String(f.step ?? 1); i.title = f.hint ?? "";
      i.style.cssText = "width:100%;box-sizing:border-box;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:3px 5px";
      grid.append(l, i); return { f, i };
    });
    const no = el("button", "", "Cancel"), ok = el("button", "ok", yes);
    const row = el("div", "row"); row.append(no, ok);
    box.append(el("div", "text", text), grid, row); back.append(box); document.body.append(back);
    const read = () => { const r: Record<string, number> = {}; for (const { f, i } of inputs) { let v = Number(i.value); if (!isFinite(v)) v = f.value; if (f.min !== undefined) v = Math.max(f.min, v); if (f.max !== undefined) v = Math.min(f.max, v); r[f.id] = v; } return r; };
    const end = (v: Record<string, number> | null) => { window.removeEventListener("keydown", keys, true); back.remove(); done(v); };
    const keys = (e: KeyboardEvent) => { if (behind(box, e)) return; e.stopImmediatePropagation(); if (e.key === "Enter") { e.preventDefault(); end(read()); } else if (e.key === "Escape") { e.preventDefault(); end(null); } };
    window.addEventListener("keydown", keys, true);
    no.onclick = () => end(null); ok.onclick = () => end(read());
    back.onclick = (e) => { if (e.target === back) end(null); };
    inputs[0]?.i.focus(); inputs[0]?.i.select();
  });
}

/** ask to pick one of `choices` (a button each, in a column: a label and a line under it): resolve its value, or null for
 * Cancel / Escape; Enter picks the first */
/** a setting asked with the choice (a select under the choices): its `value` is the one chosen when the box closes */
export interface AskExtra { id: string; label: string; hint?: string; options: [string, string][]; value: string }
export function askChoice<T>(text: string, choices: { label: string; hint?: string; value: T; pic?: () => Promise<string | null> }[], extras: AskExtra[] = [],
  /** `search`: a box above the tiles that keeps those whose name or line holds what is typed (Unity's Object Picker);
   * Enter takes the first one shown */
  opts: { search?: boolean } = {}): Promise<T | null> {
  if (!styled) { const s = el("style"); s.textContent = CSS; document.head.append(s); styled = true; }
  return new Promise((done) => {
    const back = el("div", "ed-ask-back"), box = el("div", "ed-ask");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    // with pictures the choices are tiles in a grid; without them, the column of labelled buttons as before
    const withPics = choices.some((c) => c.pic);
    if (withPics) box.classList.add("wide");
    // a long column of names (Replace with Prefab's ≈ 300 prefabs) scrolls inside the dialog under a search box, as
    // Unity's Object Picker: it had grown past the screen, its Cancel and most of its names out of reach
    const long = !withPics && choices.length > 10, searching = !!opts.search || long;
    const list = el("div", withPics ? "pics" : "");
    const lazy = new Map<Element, () => void>();
    const seen = opts.search && withPics && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) { lazy.get(e.target)?.(); lazy.delete(e.target); seen?.unobserve(e.target); }
    }, { root: list }) : null;
    if (seen) list.style.cssText = "max-height:min(60vh,520px);overflow:auto";
    if (!withPics) list.style.cssText = `display:flex;flex-direction:column;gap:6px;margin-top:10px${long ? ";max-height:min(60vh,520px);overflow:auto;padding-right:4px" : ""}`;
    const end = (v: T | null) => { window.removeEventListener("keydown", keys, true); seen?.disconnect(); back.remove(); done(v); };
    const find = el("input") as HTMLInputElement;
    const shown = () => choices.filter((_, i) => (list.children[i] as HTMLElement | undefined)?.style.display !== "none");
    if (searching) {
      find.type = "search"; find.placeholder = "Search"; find.setAttribute("aria-label", "Search");
      find.style.cssText = "width:100%;box-sizing:border-box;margin-top:10px;font:inherit;font-size:12px;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px;padding:4px 6px";
      find.oninput = () => {
        const q = find.value.trim().toLowerCase();
        choices.forEach((c, i) => { const t = list.children[i] as HTMLElement | undefined; if (t) t.style.display = !q || `${c.label} ${c.hint ?? ""}`.toLowerCase().includes(q) ? "" : "none"; });
      };
    }
    choices.forEach((c, i) => {
      const b = el("button", i ? "choice" : "choice ok");
      if (withPics) {
        const pic = el("div", "pic"), nm = el("div", "nm", c.label);
        b.append(pic, nm);
        // what the line under the name said in the column of buttons stays under it here (how many objects use it, which
        // glb it comes from): the picture answers "which one", this answers "how many" and "from where"
        if (c.hint) b.append(el("div", "ht", c.hint));
        b.title = c.hint ? `${c.label} · ${c.hint}` : c.label;
        // drawn when it arrives (a long picker's when its tile comes into view); a model with nothing to draw keeps the name alone
        const draw = () => void (c.pic?.() ?? Promise.resolve(null)).then((url) => {
          if (url) { const img = el("img") as HTMLImageElement; img.src = url; img.alt = ""; pic.append(img); }
        }).catch(() => { /* the name alone */ });
        if (seen) { b.dataset.i = String(i); lazy.set(b, draw); seen.observe(b); } else draw();
      } else {
        b.style.cssText = "text-align:left;padding:6px 10px";
        b.append(el("div", "", c.label)); if (c.hint) { const h = el("div", "", c.hint); h.style.cssText = "font-size:11px;opacity:.75;font-weight:400;margin-top:2px"; b.append(h); }
      }
      b.onclick = () => end(c.value); list.append(b);
    });
    // the settings asked with it (an import's rig and clips): read when a choice is made
    const more = el("div"); more.style.cssText = "display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 10px;align-items:center;margin-top:12px";
    for (const x of extras) {
      const lab = el("label", "", x.label); lab.style.cssText = "font-size:12px;opacity:.85"; if (x.hint) lab.title = x.hint;
      const sel = el("select") as HTMLSelectElement; sel.className = `extra-${x.id}`; sel.dataset.extra = x.id; if (x.hint) sel.title = x.hint;
      sel.style.cssText = "font:inherit;font-size:12px;background:#12161a;color:inherit;border:1px solid #3d464f;border-radius:3px;padding:2px 4px";
      for (const [v, t] of x.options) sel.append(new Option(t, v));
      sel.value = x.value; sel.onchange = () => { x.value = sel.value; };
      more.append(lab, sel);
    }
    const no = el("button", "", "Cancel"), row = el("div", "row"); row.append(no);
    box.append(el("div", "text", text), ...(searching ? [find] : []), list, ...(extras.length ? [more] : []), row); back.append(box); document.body.append(back);
    const keys = (e: KeyboardEvent) => { if (behind(box, e)) return; e.stopImmediatePropagation(); if (e.key === "Enter") { e.preventDefault(); end(shown()[0]?.value ?? null); } else if (e.key === "Escape") { e.preventDefault(); end(null); } };
    window.addEventListener("keydown", keys, true);
    no.onclick = () => end(null);
    back.onclick = (e) => { if (e.target === back) end(null); };
    if (searching) find.focus(); else (list.firstElementChild as HTMLElement | null)?.focus();
  });
}

/** what the Sorting Layers dialog gives back: the layers in their new order (first drawn first), each renamed one (old →
 * new name) and each removed one */
export interface SortingLayersEdit { layers: string[]; renamed: Record<string, string>; removed: string[] }
/** Unity's Tags & Layers › Sorting Layers: the list (first drawn first: a layer lower down draws on top), dragged or moved
 * with ↑ ↓ into another order, renamed in place, removed (its sprites go to Default, as in Unity), added at the end;
 * Default stays (it can move, not be renamed or removed). `uses`: how many sprites are on each layer. Resolves on Apply,
 * null on Cancel / Escape */
export function askSortingLayers(layers: string[], uses: Record<string, number>): Promise<SortingLayersEdit | null> {
  if (!styled) { const s = el("style"); s.textContent = CSS; document.head.append(s); styled = true; }
  return new Promise((done) => {
    const back = el("div", "ed-ask-back"), box = el("div", "ed-ask");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Sorting Layers");
    // each row: its first name (what renames and removals are told by), the name it has now
    type Row = { from: string | null; name: string };
    const rows: Row[] = (layers.includes("Default") ? layers : ["Default", ...layers]).map((n) => ({ from: n, name: n }));
    const removed: string[] = [];
    const list = el("div"); list.style.cssText = "display:flex;flex-direction:column;gap:3px;margin-top:10px;max-height:50vh;overflow:auto";
    const msg = el("div"); msg.style.cssText = "min-height:16px;margin-top:6px;color:#f0c65a;font-size:11px";
    let dragged: number | null = null;
    const draw = () => {
      list.replaceChildren(...rows.map((r, i) => {
        const row = el("div"); row.style.cssText = "display:flex;gap:6px;align-items:center;padding:3px 6px;background:#1d2227;border:1px solid #2c333a;border-radius:4px";
        row.draggable = true;
        row.ondragstart = (e) => { dragged = i; e.dataTransfer?.setData("text/plain", r.name); };
        row.ondragover = (e) => { if (dragged !== null) { e.preventDefault(); row.style.borderColor = "#d39a1c"; } };
        row.ondragleave = () => { row.style.borderColor = "#2c333a"; };
        row.ondrop = (e) => { e.preventDefault(); if (dragged === null || dragged === i) return; const [m] = rows.splice(dragged, 1); rows.splice(i, 0, m); dragged = null; draw(); };
        row.ondragend = () => { dragged = null; };
        const grip = el("span", "", "≡"); grip.style.cssText = "cursor:grab;color:#8a96a3"; grip.title = "drag to move it";
        const nm = el("input"); nm.value = r.name; nm.disabled = r.from === "Default";
        nm.style.cssText = "flex:1;min-width:0;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:2px 6px";
        nm.title = r.from === "Default" ? "Default: every sprite without a layer of its own is on it (it can move, not be renamed)" : "its name (a rename keeps its sprites on it)";
        nm.oninput = () => { r.name = nm.value.trim(); check(); };
        const n = r.from ? uses[r.from] ?? 0 : 0, cnt = el("span", "", `${n}`); cnt.style.cssText = "color:#8a96a3;font-size:11px;width:26px;text-align:right"; cnt.title = `${n} sprite${n === 1 ? "" : "s"} on it`;
        const btn = (t: string, title: string, off: boolean, run: () => void) => { const b = el("button", "", t); b.title = title; b.disabled = off; b.style.cssText = "padding:1px 7px"; b.onclick = run; return b; };
        row.append(grip, el("span", "", `${i}`), nm, cnt,
          btn("↑", "draw it earlier (under the next ones)", i === 0, () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; draw(); }),
          btn("↓", "draw it later (on top of the ones before)", i === rows.length - 1, () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; draw(); }),
          btn("✕", r.from === "Default" ? "Default stays" : n ? `remove it: its ${n} sprite${n === 1 ? "" : "s"} go to Default` : "remove it", r.from === "Default", () => { if (r.from) removed.push(r.from); rows.splice(i, 1); draw(); }));
        (row.children[1] as HTMLElement).style.cssText = "color:#6f7b86;font-size:11px;width:14px";
        return row;
      }));
      check();
    };
    const no = el("button", "", "Cancel"), ok = el("button", "ok", "Apply"), add = el("button", "", "+ Add Sorting Layer");
    const check = () => {
      const names = rows.map((r) => r.name), bad = names.find((n, i) => !n || /[\u0000]/.test(n) || names.indexOf(n) !== i);
      msg.textContent = bad === undefined ? "" : bad ? `two layers are named ${bad}` : "a layer needs a name";
      ok.disabled = bad !== undefined;
    };
    add.onclick = () => { let k = rows.length, n = `Layer ${k}`; while (rows.some((r) => r.name === n)) n = `Layer ${++k}`; rows.push({ from: null, name: n }); draw(); (list.lastElementChild?.querySelector("input") as HTMLInputElement | null)?.select(); };
    const row = el("div", "row"); row.style.justifyContent = "space-between";
    const right = el("div"); right.style.cssText = "display:flex;gap:8px"; right.append(no, ok); row.append(add, right);
    box.append(el("div", "text", "Sorting Layers: the first is drawn first, a layer lower in the list draws on top of the ones above it. Drag a row or use ↑ ↓ to change the order."), list, msg, row);
    back.append(box); document.body.append(back); draw();
    const end = (v: SortingLayersEdit | null) => { window.removeEventListener("keydown", keys, true); back.remove(); done(v); };
    const apply = () => { if (ok.disabled) return; const renamed: Record<string, string> = {}; for (const r of rows) if (r.from && r.from !== r.name) renamed[r.from] = r.name; end({ layers: rows.map((r) => r.name), renamed, removed }); };
    const keys = (e: KeyboardEvent) => { if (behind(box, e)) return; if (e.key === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); end(null); } else if (e.key === "Enter") { e.stopImmediatePropagation(); e.preventDefault(); apply(); } else e.stopImmediatePropagation(); };
    window.addEventListener("keydown", keys, true);
    no.onclick = () => end(null); ok.onclick = apply;
    back.onclick = (e) => { if (e.target === back) end(null); };
  });
}
