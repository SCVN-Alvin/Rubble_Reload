// Kit. The edit mode's Problems (a code editor's Problems list; Unity shows the same things one at a time, as "Missing"
// in the Inspector and pink in the view): every reference in the project that points at nothing, found by looking each one
// up, not from the Console's lines. An object's mesh, material, sprite image, prefab, Animator Controller, sound, particle
// texture and its components' fields (componentchecks.ts); a material's textures; effects.json's camera moves (their
// target) and bursts (their texture); a timeline's tracks (their object, clip, sound, effect, camera move). The status
// bar's button shows how many and opens the list; a row's object or material is selected (and shown in the Project panel)
// by a click, so it can be fixed in the Inspector; a file's row shows the file in the Project panel. Counted again every few seconds and when the list opens. Dev only, as the whole edit mode.

export interface Problem {
  /** error: it draws or plays wrong (magenta, nothing, silence); warn: a field that will not work as meant */
  level: "error" | "warn";
  /** what has it: an object's path, a material's name, or a file's part ("effects.json › move Look at the crates") */
  where: string;
  kind: "object" | "material" | "file";
  /** a "file" problem's file, shown in the Project panel on a click */
  file?: string;
  text: string;
}
export interface ProblemsHost {
  list(): Problem[];
  /** a row clicked: its object or material selected, or its file shown */
  go(p: Problem): void;
  /** the Basic editor (no Inspector, no Project panel): a line on top says who fixes these and how, and Copy is "Copy for
   * the AI" (pasted in the Studio's chat) */
  basic?(): boolean;
}

const CSS = `
.pk-prob-btn { cursor: pointer; padding: 0 6px; border-radius: 3px; color: #8a96a3; white-space: nowrap; }
.pk-prob-btn:hover, .pk-prob-btn.open { background: #2c333a; color: #e8ecef; }
.pk-prob-btn.warn { color: #e8c46a; } .pk-prob-btn.err { color: #ff8f7e; }
.pk-prob { position: fixed; z-index: 40; left: 50%; bottom: 30px; transform: translateX(-50%); width: min(760px, calc(100vw - 40px)); max-height: 46vh;
  display: none; flex-direction: column; background: #181c20; border: 1px solid #3d464f; border-radius: 6px; box-shadow: 0 8px 24px rgba(0, 0, 0, .5);
  font: 12px system-ui, sans-serif; color: #e8ecef; }
.pk-prob.open { display: flex; }
.pk-prob .hd { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-bottom: 1px solid #3d464f; }
.pk-prob .hd .sp { flex: 1; } .pk-prob .hd .ct { color: #8a96a3; }
.pk-prob .hd button { font: inherit; color: inherit; background: #2c333a; border: 1px solid #3d464f; border-radius: 4px; padding: 1px 8px; cursor: pointer; }
.pk-prob .ls { overflow: auto; min-height: 40px; }
.pk-prob .row { display: flex; gap: 8px; padding: 4px 8px; border-bottom: 1px solid #22282e; cursor: pointer; align-items: baseline; }
.pk-prob .row:hover { background: #20262c; }
.pk-prob .row .ic { flex: none; width: 12px; text-align: center; }
.pk-prob .row.error .ic { color: #ff8f7e; } .pk-prob .row.warn .ic { color: #e8c46a; }
.pk-prob .row .wh { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #9cc7ff; }
.pk-prob .row .tx { flex: 1; min-width: 0; word-break: break-word; }
.pk-prob .none { padding: 12px; color: #8a96a3; }
.pk-prob .hint { display: none; padding: 6px 8px; color: #c9d1d8; background: #20262c; border-bottom: 1px solid #2c333a; }
`;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** the status bar's Problems button, its list added to the page */
export function problemsButton(h: ProblemsHost): HTMLElement {
  if (!document.getElementById("pk-prob-css")) { const s = el("style"); s.id = "pk-prob-css"; s.textContent = CSS; document.head.append(s); }
  const btn = el("span", "pk-prob-btn");
  const panel = el("div", "pk-prob"), hd = el("div", "hd"), ls = el("div", "ls"), ct = el("span", "ct");
  const copyBtn = el("button", "", "Copy"), closeBtn = el("button", "", "✕"), hint = el("div", "hint");
  copyBtn.title = "the list as text (for a note or the agent)";
  hd.append(el("b", "", "Problems"), ct, el("span", "sp"), copyBtn, closeBtn);
  panel.append(hd, hint, ls);
  for (const t of ["pointerdown", "pointerup", "pointermove", "wheel"]) panel.addEventListener(t, (e) => e.stopPropagation());
  document.body.append(panel);
  let list: Problem[] = [];
  const isOpen = () => panel.classList.contains("open");
  const render = () => {
    try { list = h.list(); } catch (e) { console.warn("[problems] the check failed", e); list = []; }
    // errors first, then by where (an object's rows together)
    list.sort((a, b) => (a.level === b.level ? a.where.localeCompare(b.where) : a.level === "error" ? -1 : 1));
    const errs = list.filter((p) => p.level === "error").length, warns = list.length - errs;
    btn.textContent = `Problems ${list.length}`;
    btn.classList.toggle("err", errs > 0); btn.classList.toggle("warn", !errs && warns > 0); btn.classList.toggle("open", isOpen());
    btn.title = list.length ? `Problems: ${errs} error${errs === 1 ? "" : "s"}, ${warns} warning${warns === 1 ? "" : "s"}: references that point at nothing (click to open)` : "Problems: every reference in the project points at something";
    if (!isOpen()) return;
    // Basic: these are fixed by the AI (or in the Advanced editor), not by hand here
    const basic = !!h.basic?.();
    hint.style.display = basic && list.length ? "block" : "none";
    hint.textContent = "These are fixed by the AI: Copy for the AI, then paste in the Studio's chat and ask it to fix them. (Or in the Advanced editor.) A click on an object's row selects it.";
    copyBtn.textContent = basic ? "Copy for the AI" : "Copy";
    ct.textContent = list.length ? `✖ ${errs} · ⚠ ${warns}` : "";
    const keep = ls.scrollTop;
    ls.replaceChildren(...(list.length ? list.map((p) => {
      const r = el("div", `row ${p.level}`);
      // Basic: the Advanced editor's advice in brackets at the end ("pick another in the Material tab") left out: no such
      // tab there; the line on top says who fixes it
      const text = basic ? p.text.replace(/\s*\([^()]*\)$/, "") : p.text;
      r.append(el("span", "ic", p.level === "error" ? "✖" : "⚠"), el("span", "wh", p.kind === "material" ? `material ${p.where}` : p.where), el("span", "tx", text));
      r.title = p.kind === "file" ? `click: show ${p.file ?? "the file"} in the Project panel` : `click: select ${p.kind === "material" ? "the material" : "the object"}`;
      r.onclick = () => h.go(p);
      return r;
    }) : [el("div", "none", "No problems: every mesh, material, texture, sprite, prefab, controller, sound, component field, camera move and timeline track points at something.")]));
    ls.scrollTop = keep;
  };
  const toggle = (v = !isOpen()) => { panel.classList.toggle("open", v); render(); };
  btn.onclick = () => toggle();
  closeBtn.onclick = () => toggle(false);
  copyBtn.onclick = () => {
    const lines = list.map((p) => `${p.level === "error" ? "✖" : "⚠"} ${p.kind === "material" ? "material " : ""}${p.where}: ${p.text}`);
    // for the AI: what the list is and what to do, so a paste in the chat is a request on its own
    const text = h.basic?.() ? `The editor's Problems list (references that point at nothing). Please fix these:\n${lines.join("\n")}` : lines.join("\n");
    void navigator.clipboard?.writeText(text);
    const was = copyBtn.textContent; copyBtn.textContent = "Copied"; setTimeout(() => (copyBtn.textContent = was), 1200);
  };
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) toggle(false); });
  // counted again now and then (an edit, a save, a file added): faster while the list is open
  let n = 0;
  window.setInterval(() => { n++; if (isOpen() || n % 3 === 0) render(); }, 1000);
  setTimeout(render, 1500);
  return btn;
}
