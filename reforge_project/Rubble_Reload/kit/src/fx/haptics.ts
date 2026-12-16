// Haptics: the phone taps the player's hand at a game moment (Tyler, 2026-12-15: "làm tiếp tính năng haptic cho mobile").
// As Supercent's Unity playables do it (Lumber Chopper 005, XP Hero 001: PlayableFlutterBridge.FlutterBridge
// LightVibrate / MediumVibrate): two strengths, Light and Medium, at most one every 50 ms (Unity's VIBRATE_INTERVAL on
// unscaled time), sent to the app the playable runs in when it has Supercent's channel (window.flutterChannel, the same
// message: { event: "LightVibrate" | "MediumVibrate", data: "", timestamp }). Elsewhere:
//   - Android (Chrome, ad web views that allow it, Re:Forge's test APK): the Vibration API, a short pulse;
//   - iPhone (Safari has no Vibration API): iOS 18's switch control taps the hand when it flips, so a hidden one is
//     flipped (Light once, Medium twice); before iOS 18, or where a web view does not pass it on, nothing happens.
// Where the kit differs from Unity: a Medium is not held back by a Light just before it (Unity's one interval for both lost
// the unlock's Medium when the last pay's Light came in the same frame, found 2026-12-15 by E204); a strength is a pulse length on Android (a phone's own Light / Medium feel comes only
// through the app's channel); an iPhone has one strength.
// The edit mode hears each one (the "pk-haptic" window event) to show it, since a Mac cannot vibrate.
export type HapticKind = "light" | "medium";

const INTERVAL_MS = 50;
const PULSE_MS: Record<HapticKind, number> = { light: 12, medium: 30 };
let last = -Infinity, lastKind: HapticKind = "light";
let iosSwitch: HTMLLabelElement | null = null;

/** Whether this is an iPhone or iPad (an iPad says it is a Mac, with touch). */
function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** One tap on an iPhone: a hidden iOS 18 switch flipped (its own click kept from the game's input). */
function iosTap(): boolean {
  if (typeof document === "undefined" || !document.body) return false;
  if (!iosSwitch) {
    const label = document.createElement("label"), input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    label.setAttribute("aria-hidden", "true");
    label.style.cssText = "position:fixed;left:-100px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
    const keep = (e: Event) => e.stopPropagation();
    label.addEventListener("click", keep);
    input.addEventListener("click", keep);
    label.append(input);
    document.body.append(label);
    iosSwitch = label;
  }
  iosSwitch.click();
  return true;
}

/** A haptic of `kind` ("light" or "medium"; anything else: none). False when it was too soon after the last one, or
 * nothing here can play it. */
export function haptic(kind: HapticKind | string): boolean {
  const k: HapticKind | null = kind === "light" || kind === "medium" ? kind : null;
  if (!k || typeof window === "undefined") return false;
  const now = performance.now();
  if (now - last < INTERVAL_MS && !(k === "medium" && lastKind === "light")) return false;
  last = now; lastKind = k;
  try { window.dispatchEvent(new CustomEvent("pk-haptic", { detail: k })); } catch { /* an old browser: no CustomEvent */ }
  const w = window as unknown as { flutterChannel?: { postMessage?: (m: string) => void } };
  if (typeof w.flutterChannel?.postMessage === "function") {
    try {
      w.flutterChannel.postMessage(JSON.stringify({ event: k === "medium" ? "MediumVibrate" : "LightVibrate", data: "", timestamp: Date.now() }));
      return true;
    } catch { /* the channel refused: the phone's own way below */ }
  }
  if (isIos()) {
    iosTap();
    if (k === "medium") setTimeout(iosTap, 70);
    return true;
  }
  if (typeof navigator.vibrate === "function") {
    try { return navigator.vibrate(PULSE_MS[k]); } catch { /* not allowed in this frame */ }
  }
  return false;
}

/** Forget the last haptic's time (a test's fresh start). */
export function resetHaptics() {
  last = -Infinity; lastKind = "light";
}
