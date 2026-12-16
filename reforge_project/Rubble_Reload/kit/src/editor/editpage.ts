// editpage.ts — this editor page's id for the dev server's one-editor-page rule (Q-E-9, D-102; build/vite.mjs). Two
// editor pages are two writers: each saves the layout from its own memory, so the second Save would drop the first's
// moves. Each page sends its id on every /__edit request (`x-pk-page`) and says hello when it opens; the newest page saves,
// an older one is told (`pk-edit:page`), greyed and keeps its edits on screen until the director reloads it.
// A page Vite reloads after a file changed (a save, an agent's write) keeps its id and does not take over: otherwise the
// newest page's own save would reload an older tab that then took the editor back. (After a dev server restart every page
// reloads as if the director did: the last one to load is the newest.)
// Dev only: imported by the editor (a dynamic import behind EDIT), never in the shipped file.

const ID_KEY = "pk-edit-page", RELOAD_KEY = "pk-edit-page-vite";
const fresh = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

function pageId(): { id: string; takeover: boolean } {
  try {
    // the mark is honoured for a few seconds only: a full-reload event for another page reloads nothing here
    const kept = sessionStorage.getItem(ID_KEY), viteReload = Date.now() - Number(sessionStorage.getItem(RELOAD_KEY) ?? 0) < 5000;
    sessionStorage.removeItem(RELOAD_KEY);
    if (kept && viteReload) return { id: kept, takeover: false };
    const id = fresh(); sessionStorage.setItem(ID_KEY, id);
    return { id, takeover: true };
  } catch { return { id: fresh(), takeover: true }; } // no storage: every load is the director's
}
const PAGE = pageId();
// the reload the director did not ask for: Vite's after a file change (not its ws:disconnect, which also fires when the
// director reloads)
import.meta.hot?.on("vite:beforeFullReload", () => { try { sessionStorage.setItem(RELOAD_KEY, String(Date.now())); } catch { /* every load takes over */ } });

/** every /__edit request's headers: the edit mode's (build/vite.mjs refuses others) and this page's id */
export const editHeaders = (): Record<string, string> => ({ "x-pk-edit": "1", "x-pk-page": PAGE.id });

/** say hello; `superseded(true)` now if another page is the newest, and whenever another page opens later */
export function helloEditPage(superseded: (on: boolean) => void) {
  import.meta.hot?.on("pk-edit:page", (d: { page: string }) => superseded(d.page !== PAGE.id));
  void fetch("/__edit/hello", { method: "POST", headers: editHeaders(), body: JSON.stringify({ takeover: PAGE.takeover }) })
    .then((r) => r.json()).then((j: { ok: boolean; superseded?: boolean }) => { if (j.ok) superseded(!!j.superseded); }, () => { /* no edit endpoints */ });
}
