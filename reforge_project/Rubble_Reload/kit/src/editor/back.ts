// Kit (lifted from v2's editor/back.ts). Dev only: the play-test (?play) gets a button back to the edit mode. Kept for the
// projects that wire the edit mode by hand (003's main.ts imports it): the kit's start call has the play bar instead
// (editor/playbar.ts). Removed with the play bar (19dac18), it broke 003's dev server: put back, as kit changes are additive.
export function backToEditButton() {
  const b = document.createElement("button");
  b.textContent = "Back to edit";
  b.style.cssText = "position:fixed;z-index:10;top:8px;left:8px;font:12px system-ui,sans-serif;padding:6px 10px;border-radius:4px;border:1px solid #d39a1c;background:#b07d10;color:#111;cursor:pointer";
  b.onclick = () => { const o = new URLSearchParams(location.search).get("option"); location.search = "?edit" + (o ? `&option=${encodeURIComponent(o)}` : ""); };
  document.body.appendChild(b);
}
