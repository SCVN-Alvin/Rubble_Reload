// Kit. Dev only: the search box over the editor (⌘K / Ctrl+K; Unity's Search, Unreal's command palette): one field for
// the menu bar's commands, the scene's objects and the project's assets. Words match in any order, the start of a word
// first; ↑ ↓ choose, Enter runs (a command), selects (an object) or shows (an asset in the Project panel), Esc closes.
// A first character narrows it: ">" commands, "@" objects, "#" assets. An object is found by its name, its path or a
// component on it ("mineable", "unlock pad"); the hierarchy's own field takes Unity's "t:" filter.

export interface PaletteCommand { path: string; key: string; off: string | null; run(): void }
export interface PaletteHost {
  commands(): PaletteCommand[];
  /** `types`: its components (and its FX, Audio Source, Animator), so a search for "mineable" finds every block */
  objects(): { path: string; name: string; types?: string[] }[];
  assets(): { file: string; name: string; kind: string }[];
  selectObject(path: string): void;
  revealAsset(file: string): void;
}
export interface Palette { open(): void; close(): void; isOpen(): boolean }

const CSS = `
.pk-pal-back { position: fixed; inset: 0; z-index: 40; background: rgba(0, 0, 0, .35); display: none; align-items: flex-start; justify-content: center; padding-top: 12vh; }
.pk-pal-back.on { display: flex; }
.pk-pal { width: min(620px, calc(100vw - 32px)); background: #1b2025; border: 1px solid #4a545e; border-radius: 8px; box-shadow: 0 16px 40px rgba(0,0,0,.55); font: 13px system-ui, sans-serif; color: #e8ecef; overflow: hidden; }
.pk-pal input { width: 100%; box-sizing: border-box; font: inherit; font-size: 15px; color: inherit; background: #12161a; border: 0; border-bottom: 1px solid #3d464f; padding: 11px 14px; outline: none; }
.pk-pal .list { max-height: 52vh; overflow: auto; padding: 4px 0; }
.pk-pal .row { display: flex; align-items: center; gap: 10px; padding: 5px 14px; cursor: pointer; }
.pk-pal .row.on { background: #2c4a6a; }
.pk-pal .row .k { flex: none; width: 54px; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; color: #8a96a3; }
.pk-pal .row .n { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-pal .row .n b { color: #f0c65a; font-weight: 600; }
.pk-pal .row .s { flex: none; color: #8a96a3; font-size: 11px; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pk-pal .row.off { opacity: .45; }
.pk-pal .none, .pk-pal .hint { color: #8a96a3; padding: 8px 14px; font-size: 12px; }
.pk-pal .hint { border-top: 1px solid #2c333a; }
`;

type Item = { kind: "command" | "object" | "asset"; label: string; sub: string; off: string | null; go(): void };

export function palette(h: PaletteHost): Palette {
  if (!document.getElementById("pk-pal-css")) { const s = document.createElement("style"); s.id = "pk-pal-css"; s.textContent = CSS; document.head.append(s); }
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const back = el("div", "ed pk-pal-back"), box = el("div", "pk-pal"), q = el("input") as HTMLInputElement, list = el("div", "list");
  q.placeholder = "Search commands, objects and assets   ( > commands · @ objects · # assets )";
  box.append(q, list, el("div", "hint", "↑ ↓ choose · Enter run / select / show · Esc close"));
  back.append(box); document.body.append(back);
  back.addEventListener("pointerdown", (e) => { if (e.target === back) close(); });
  for (const t of ["pointerdown", "wheel"]) box.addEventListener(t, (e) => e.stopPropagation());

  let items: Item[] = [], shown: Item[] = [], cur = 0;
  const gather = () => {
    items = [
      ...h.commands().map((c): Item => ({ kind: "command", label: c.path, sub: c.key, off: c.off, go: c.run })),
      ...h.objects().map((o): Item => ({ kind: "object", label: o.name, sub: o.types?.length ? `${o.path}  ·  ${o.types.join(" ")}` : o.path, off: null, go: () => h.selectObject(o.path) })),
      ...h.assets().map((a): Item => ({ kind: "asset", label: a.name, sub: a.file, off: null, go: () => h.revealAsset(a.file) })),
    ];
  };
  // a score: every word found (in the label or its path); a label's word start and the label's start count most
  const score = (it: Item, words: string[]): number => {
    const l = it.label.toLowerCase(), s = it.sub.toLowerCase(); let n = 0;
    for (const w of words) {
      const i = l.indexOf(w);
      if (i >= 0) n += i === 0 ? 30 : /[\s›/_.-]/.test(l[i - 1]) ? 20 : 10;
      else if (s.includes(w)) n += 4;
      else return -1;
    }
    return n - l.length / 100 - (it.off ? 5 : 0);
  };
  const mark = (label: string, words: string[]) => {
    const span = el("span", "n"); let rest = label;
    const w = words.find((x) => label.toLowerCase().includes(x));
    if (!w) { span.textContent = label; return span; }
    const i = rest.toLowerCase().indexOf(w);
    span.append(rest.slice(0, i), el("b", "", rest.slice(i, i + w.length)), rest.slice(i + w.length));
    return span;
  };
  const render = () => {
    let text = q.value.trim().toLowerCase(), only: Item["kind"] | null = null;
    if (text.startsWith(">")) { only = "command"; text = text.slice(1); } else if (text.startsWith("@")) { only = "object"; text = text.slice(1); } else if (text.startsWith("#")) { only = "asset"; text = text.slice(1); }
    const words = text.split(/\s+/).filter(Boolean);
    const pool = items.filter((it) => !only || it.kind === only);
    shown = words.length ? pool.map((it) => [it, score(it, words)] as const).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).map(([it]) => it).slice(0, 60)
      : pool.filter((it) => it.kind === "command" && !it.off).slice(0, 30);
    cur = Math.min(cur, Math.max(0, shown.length - 1));
    list.replaceChildren();
    if (!shown.length) { list.append(el("div", "none", "Nothing found.")); return; }
    shown.forEach((it, i) => {
      const row = el("div", `row${i === cur ? " on" : ""}${it.off ? " off" : ""}`);
      row.append(el("span", "k", it.kind), mark(it.label, words), el("span", "s", it.off ? `not now: ${it.off}` : it.sub));
      row.title = it.off ? `not now: ${it.off}` : it.sub;
      row.onmousemove = () => { if (cur !== i) { cur = i; paint(); } };
      row.onclick = () => run(i);
      list.append(row);
    });
  };
  const paint = () => { [...list.children].forEach((r, i) => r.classList.toggle("on", i === cur)); (list.children[cur] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" }); };
  const run = (i: number) => { const it = shown[i]; if (!it || it.off) return; close(); it.go(); };
  q.oninput = () => { cur = 0; render(); };
  q.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "ArrowDown") { e.preventDefault(); cur = Math.min(shown.length - 1, cur + 1); paint(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); cur = Math.max(0, cur - 1); paint(); }
    else if (e.key === "Enter") { e.preventDefault(); run(cur); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  let on = false;
  const open = () => { gather(); on = true; back.classList.add("on"); q.value = ""; cur = 0; render(); q.focus(); };
  const close = () => { on = false; back.classList.remove("on"); };
  return { open, close, isOpen: () => on };
}
