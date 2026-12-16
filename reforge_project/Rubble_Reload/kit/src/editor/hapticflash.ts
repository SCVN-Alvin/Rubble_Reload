// Edit mode and the play-test only: a haptic shown in the game view's corner while the game plays (fx/haptics.ts sends "pk-haptic"), since
// the Mac the editor runs on cannot vibrate: "Light" or "Medium" for a moment, so a designer sees each one and when.
let pill: HTMLDivElement | null = null;
let hideT = 0;

function show(kind: string) {
  const canvas = document.querySelector("canvas");
  if (!canvas) return;
  if (!pill) {
    pill = document.createElement("div");
    pill.className = "ed-haptic";
    pill.setAttribute("aria-live", "polite");
    pill.style.cssText = "position:fixed;z-index:60;padding:3px 9px;border-radius:10px;font:600 11px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;color:#fff;pointer-events:none;transition:opacity .25s;opacity:0";
    document.body.append(pill);
  }
  const r = canvas.getBoundingClientRect();
  pill.style.left = `${Math.round(r.left + 10)}px`;
  pill.style.top = `${Math.round(r.bottom - 34)}px`;
  pill.style.background = kind === "medium" ? "rgba(214,120,40,.92)" : "rgba(60,140,220,.92)";
  pill.textContent = `📳 Haptic · ${kind === "medium" ? "Medium" : "Light"}`;
  pill.dataset.kind = kind;
  pill.dataset.count = String(Number(pill.dataset.count || 0) + 1);
  pill.style.opacity = "1";
  clearTimeout(hideT);
  hideT = window.setTimeout(() => { if (pill) pill.style.opacity = "0"; }, 450);
}

let installed = false;
/** On the edit page and the play-test page (once each). */
export function installHapticFlash() {
  if (installed) return;
  installed = true;
  window.addEventListener("pk-haptic", (e) => show(String((e as CustomEvent).detail)));
}
