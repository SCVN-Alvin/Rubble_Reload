// cdp.test.mjs — the kit's headless Chrome leaves nothing on this Mac (2026-11-10: 754 pk-cdp-* profiles had piled up in
// the temp folder, one per network check and review measurement): its profile is removed once it closes.
// usage: node --test capture/cdp.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchChrome } from "./cdp.mjs";

test("closing Chrome removes its profile folder", async () => {
  const chrome = await launchChrome("cdp.test");
  assert.ok(chrome.profile && fs.existsSync(chrome.profile), "a profile while it runs");
  const p = await chrome.page();
  assert.equal(await p.evaluate("1 + 1"), 2);
  await p.close();
  await chrome.close();
  assert.equal(fs.existsSync(chrome.profile), false, chrome.profile);
});
