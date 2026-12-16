// Kit (D-081 step 5). Notes on objects, for the agent: the director selects an object, writes what is wrong or what to
// change ("move 2 u left", "too dark"), and the note is saved with the project's data in assets/notes.json, where the agent
// reads it next to the data diff. The file is a plain list, newest last:
//   [{ "id": "n3", "path": "Map/Props/Crate A", "text": "move 2 u left", "status": "open", "created": "2026-10-26" }]
// `path` is the layout path of the object (a note on a path no longer in the layout is shown as "gone"); when siblings share
// a name the layout has that path more than once, and `nth` says which (1 = the first in the file, as listed); `status` is "open"
// until it is dealt with, then "done" (the director or the agent sets it). Notes belong to the project, not to an option.
// Both write the file, so Save merges: it reads the file again and changes only the notes changed in this page (an agent's
// "done" made meanwhile stays; a new note never takes an id the file already has).
// Dev only (src/editor); the file is never imported by the game, so it is never in the build.
export interface Note { id: string; path: string; nth?: number; text: string; status: "open" | "done"; created: string }

export interface NotesHost {
  /** the selected object, by the edit mode's own path (unique: a same-named sibling's ends in #2), null when none */
  selected(): string | null;
  /** an object (the edit mode's path) as the layout file names it: its path there and, when that path is shared, which one */
  locate(path: string): { path: string; nth?: number };
  /** a note's object as the edit mode's path, null when the layout no longer has it */
  resolve(n: { path: string; nth?: number }): string | null;
  select(path: string): void;
  status(text: string): void;
  /** a note changed: the file is waiting for Save, and the hierarchy's badges may change */
  changed(): void;
  /** the saved notes were read: the badges may change, nothing to save */
  loaded(): void;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const today = () => new Date().toISOString().slice(0, 10);
/** "(2nd of that name)" for a note on one of several same-named siblings */
const which = (nth?: number) => (nth ? ` (${nth}${["st", "nd", "rd"][nth - 1] ?? "th"} of that name)` : "");

export function buildNotesPane(host: NotesHost) {
  let notes: Note[] = [];
  // what this page did to the notes since the last save: the merge keeps everything else as the file has it
  const added = new Set<string>(), changed = new Set<string>(), removed = new Set<string>();
  const pane = el("div");
  const head = el("div"); head.style.cssText = "color:#9aa5b0;font-size:11px;margin-bottom:6px;overflow-wrap:anywhere";
  const input = el("textarea"); input.rows = 3; input.placeholder = "What should change here? The agent reads this.";
  input.style.cssText = "width:100%;box-sizing:border-box;font:inherit;color:inherit;background:#12161a;border:1px solid #3d464f;border-radius:3px;padding:4px;resize:vertical";
  const add = el("button", "", "Add note"); add.style.marginTop = "4px";
  const here = el("div"); here.style.marginTop = "8px";
  const all = el("div");
  pane.append(el("h4", "", "Note on the selection"), head, input, add, here, el("h4", "", "All notes"), all);

  const nextId = () => "n" + (1 + Math.max(0, ...notes.map((n) => Number(n.id.slice(1)) || 0)));
  const row = (n: Note, withPath: boolean) => {
    const r = el("div"); r.style.cssText = `border:1px solid #3d464f;border-radius:4px;padding:5px 6px;margin-bottom:5px;${n.status === "done" ? "opacity:.55" : ""}`;
    if (withPath) {
      const at = host.resolve(n);
      const p = el("div", "", n.path.split("/").pop()! + which(n.nth) + (at ? "" : "  (gone)"));
      p.title = n.path + (n.nth ? ` #${n.nth}` : ""); p.style.cssText = "color:#f0c65a;font-size:11px;cursor:pointer;margin-bottom:2px";
      p.onclick = () => { if (at) host.select(at); };
      r.append(p);
    }
    const t = el("div", "", n.text); t.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere";
    const meta = el("div"); meta.style.cssText = "display:flex;gap:6px;align-items:center;margin-top:4px;color:#8a96a3;font-size:11px";
    const done = el("button", "", n.status === "done" ? "Reopen" : "Done");
    done.onclick = () => { n.status = n.status === "done" ? "open" : "done"; changed.add(n.id); host.changed(); render(); };
    const del = el("button", "", "✕"); del.title = "delete this note";
    del.onclick = () => { notes = notes.filter((x) => x !== n); if (added.has(n.id)) added.delete(n.id); else removed.add(n.id); host.changed(); render(); };
    meta.append(el("span", "", `${n.id} · ${n.created}`), done, del);
    r.append(t, meta);
    return r;
  };
  const render = () => {
    const sel = host.selected();
    const at = sel ? host.locate(sel) : null;
    head.textContent = at ? at.path + which(at.nth) : "Select an object to write a note on it.";
    input.disabled = add.disabled = !sel;
    here.textContent = "";
    for (const n of notes.filter((x) => host.resolve(x) === sel)) here.append(row(n, false));
    all.textContent = "";
    const sorted = [...notes].sort((a, b) => (a.status === b.status ? 0 : a.status === "open" ? -1 : 1));
    if (!sorted.length) all.append(Object.assign(el("div", "", "No notes yet."), { style: "color:#9aa5b0" }));
    for (const n of sorted) all.append(row(n, true));
  };
  const openCount = () => notes.filter((n) => n.status === "open").length;

  /** a note on an object (the edit mode's path), not saved yet; its id */
  const addNote = (sel: string, text: string) => {
    const id = nextId(), at = host.locate(sel);
    notes.push({ id, path: at.path, ...(at.nth ? { nth: at.nth } : {}), text, status: "open", created: today() }); added.add(id);
    host.changed(); render();
    return id;
  };
  add.onclick = () => {
    const sel = host.selected(), text = input.value.trim();
    if (!sel || !text) return;
    const id = addNote(sel, text);
    input.value = "";
    host.status(`note ${id} on ${sel.split("/").pop()}, not saved`);
  };

  // the saved file (the project may have none yet)
  fetch("/assets/notes.json").then((r) => r.json()).then((j) => { if (Array.isArray(j)) { notes = j as Note[]; render(); host.loaded(); } }).catch(() => { /* no notes yet */ });
  render();

  return {
    pane,
    /** a note on that object (Basic's Ask the AI), waiting for Save; its id */
    addFor: (path: string, text: string) => addNote(path, text),
    /** the selection changed */
    refresh: render,
    /** the open notes on a path (the hierarchy's badge) */
    open: (path: string) => notes.reduce((k, n) => k + (n.status === "open" && host.resolve(n) === path ? 1 : 0), 0),
    /** the file's text for Save: the file as it is now, with this page's changes on top */
    merged: async () => {
      let disk: Note[] = [];
      try { const r = await fetch(`/assets/notes.json?t=${Date.now()}`, { cache: "no-store" }); if (r.ok) { const j = await r.json(); if (Array.isArray(j)) disk = j as Note[]; } } catch { /* no file yet */ }
      const mine = new Map(notes.map((n) => [n.id, n])), onDisk = new Set(disk.map((d) => d.id));
      const out = disk.filter((d) => !removed.has(d.id)).map((d) => (changed.has(d.id) && !added.has(d.id) ? mine.get(d.id) ?? d : d));
      for (const n of notes) if (changed.has(n.id) && !added.has(n.id) && !onDisk.has(n.id)) out.push(n); // changed here, gone there: kept
      let next = 1 + Math.max(0, ...[...disk, ...notes].map((n) => Number(n.id.slice(1)) || 0));
      for (const n of notes) if (added.has(n.id)) { if (onDisk.has(n.id)) n.id = "n" + next++; out.push(n); }
      notes = out; added.clear(); changed.clear(); removed.clear(); render();
      return JSON.stringify(out, null, 1) + "\n";
    },
    count: openCount,
    /** an object renamed (the layout path `from` became `to`): the notes on it and under it follow; how many */
    rebase(from: string, to: string): number {
      let k = 0;
      for (const n of notes) if (n.path === from || n.path.startsWith(from + "/")) { n.path = to + n.path.slice(from.length); if (!added.has(n.id)) changed.add(n.id); k++; }
      if (k) render();
      return k;
    },
    /** one of several same-named siblings renamed (the `nth` of them; `left` keep the name): its notes follow, the others'
     * `nth` close the gap (gone when one is left); how many followed */
    rebaseOne(from: string, to: string, nth: number, left: number): number {
      let k = 0;
      for (const n of notes) {
        if (n.path !== from) continue;
        const was = n.nth ?? 1;
        if (was === nth) { n.path = to; delete n.nth; k++; }
        else if (left === 1) delete n.nth;
        else if (was > nth) n.nth = was - 1;
        else continue;
        if (!added.has(n.id)) changed.add(n.id);
      }
      render();
      return k;
    },
    /** the notes and what this page did to them, for undo (the editor's stack holds these) */
    snapshot: () => structuredClone({ notes, added: [...added], changed: [...changed], removed: [...removed] }),
    restore(s: { notes: Note[]; added: string[]; changed: string[]; removed: string[] }) {
      notes = structuredClone(s.notes);
      for (const [set, ids] of [[added, s.added], [changed, s.changed], [removed, s.removed]] as const) { set.clear(); for (const id of ids) set.add(id); }
      render();
    },
  };
}
