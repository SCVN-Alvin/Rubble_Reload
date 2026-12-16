// studio.ts — the edit mode inside the Studio's frame (D-097). The Studio shows the editor in an iframe on another
// origin (the project's dev server); they talk by postMessage only:
//   to the parent  { type: "pk-edit:saved", files, option, undo?, applied? }  after a save, an Undo save or an option
//                    applied that wrote files (Q-E-3: the Studio checks the sender's origin, commits, reads Git back)
//                    (`option`: where the files other than notes went; notes are always the project's)
//                  { type: "pk-edit:dirty", dirty }  when the unsaved state changes, once at start, on a query and after
//                    each command (Q-E-5)
//   from the parent { type: "pk-edit:query" } · { type: "pk-edit:save" } · { type: "pk-edit:discard" } (Send's "Save the
//                    editor's changes first?": save them, or drop them and reload from the files)
// The agent's lock (Q-E-2) is not a message: the Studio writes the lock file, the dev server enforces it and tells the
// page (build/vite.mjs).
// Commands are taken from the parent window only, and only from a loopback origin (the Studio runs on this Mac).
// A message is only file names and flags, so it goes to any parent origin ("*"): the receiver checks who sent it.

export type ToStudio =
  | { type: "pk-edit:saved"; files: string[]; option: string | null; undo?: boolean; applied?: string }
  | { type: "pk-edit:dirty"; dirty: boolean };
export type FromStudio = "query" | "save" | "discard";

const framed = window.parent !== window;
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function toStudio(m: ToStudio) {
  if (framed) window.parent.postMessage(m, "*");
}

export function fromStudio(on: (cmd: FromStudio) => void) {
  if (!framed) return;
  window.addEventListener("message", (e) => {
    if (e.source !== window.parent || !LOOPBACK.test(e.origin)) return;
    const t = (e.data as { type?: unknown } | null)?.type;
    if (t === "pk-edit:query" || t === "pk-edit:save" || t === "pk-edit:discard") on(t.slice(8) as FromStudio);
  });
}

// a save's answer can be lost to the reload Vite starts when the file changes: its id is kept until the message is sent,
// and the next page asks the dev server what that save wrote (build/vite.mjs, /__edit/result)
const SENT_KEY = "pk-edit-unsent";
type Kind = Omit<Extract<ToStudio, { type: "pk-edit:saved" }>, "type" | "files">;
/** a save, an Undo save or an option applied is sent: its id (for the request), kept until its answer is told */
export function saveStarted(kind: Kind): string {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  try { sessionStorage.setItem(SENT_KEY, JSON.stringify({ id, kind })); } catch { /* not kept */ }
  return id;
}
/** its answer came: the files it wrote, to the Studio (none: nothing to commit, no message) */
export function saveDone(files: string[], kind: Kind) {
  try { sessionStorage.removeItem(SENT_KEY); } catch { /* none */ }
  if (files.length) toStudio({ type: "pk-edit:saved", files, ...kind });
}
export async function resendLost() {
  let s: { id: string; kind: Kind } | null = null;
  try { s = JSON.parse(sessionStorage.getItem(SENT_KEY) ?? "null"); sessionStorage.removeItem(SENT_KEY); } catch { /* none */ }
  if (!s) return;
  const r = await (await fetch(`/__edit/result?id=${encodeURIComponent(s.id)}`, { headers: { "x-pk-edit": "1" } })).json() as { ok: boolean; written?: string[] };
  if (r.ok && r.written?.length) toStudio({ type: "pk-edit:saved", files: r.written, ...s.kind });
}
