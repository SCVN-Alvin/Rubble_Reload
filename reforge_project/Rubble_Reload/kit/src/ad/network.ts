// Kit. The ad network hand-off, generic until a network is named (009 D-070 3): the MRAID container's ready state, the
// game's events (first interaction, game end, CTA) and the store hand-off. A network's wrapper takes over by defining
// `window.pkNetwork` ({ event?(name, detail), install?() }) before the game starts; otherwise MRAID where there is a
// container (mraid.open), the browser elsewhere (a new window). Pausing on an MRAID container that is not viewable is
// the kit's systems/lifecycle.ts.

export type NetEvent = "ready" | "firstInteraction" | "gameEnd" | "cta";

interface Mraid {
  getState?(): string;
  addEventListener(e: string, f: () => void): void;
  removeEventListener?(e: string, f: () => void): void;
  open?(url: string): void;
}
interface Wrapper { event?(name: NetEvent, detail?: string): void; install?(): void }
const W = () => window as unknown as { mraid?: Mraid; pkNetwork?: Wrapper; pkInstall?: () => void };

/** `cb` once the container is ready (MRAID's "ready" event while it is still loading; at once otherwise) */
export function whenReady(cb: () => void) {
  const m = W().mraid;
  if (m && m.getState?.() === "loading") {
    const f = () => { m.removeEventListener?.("ready", f); cb(); };
    m.addEventListener("ready", f);
  } else cb();
}

const sent = new Set<NetEvent>();
/** a game event for the network; "firstInteraction" and "gameEnd" are sent once */
export function track(name: NetEvent, detail?: string) {
  if (name !== "cta") { if (sent.has(name)) return; sent.add(name); }
  console.log(`[ad] ${name}${detail ? " " + detail : ""}`);
  W().pkNetwork?.event?.(name, detail);
}

/** "firstInteraction" on the first touch, click or key anywhere on the page */
export function trackFirstInteraction() {
  const once = () => { track("firstInteraction"); for (const e of ["pointerdown", "keydown"]) window.removeEventListener(e, once, true); };
  for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, once, true);
}

/** the store: the wrapper's install, else `mraid.open` with the platform's link, else a new window; with no link set,
 * only the log */
export function install(links: { ios: string; android: string }) {
  track("cta");
  const w = W();
  if (w.pkNetwork?.install) { w.pkNetwork.install(); return; }
  if (w.pkInstall) { w.pkInstall(); return; } // the M5 hook, kept
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Mac") && navigator.maxTouchPoints > 1);
  const url = ios ? links.ios : links.android;
  console.log("[ad] store →", w.mraid?.open ? "mraid.open" : "window.open", url || "(no store link set)");
  if (!url) return;
  if (w.mraid?.open) w.mraid.open(url);
  else window.open(url, "_blank");
}
