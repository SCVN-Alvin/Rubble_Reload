// basE91 (Joachim Henke's algorithm, BSD) with an HTML-safe alphabet: the 94 printable ASCII characters minus "<", ">"
// and "&", so a payload can sit in a <script type="application/octet-stream"> as raw text (no "</script" or entity
// can form). ≈ 1.23 characters per byte vs base64's 1.33. Shared by pack.mjs (encode, and a decode check) and the
// page's bootstrap (decode, inlined minified).
const B91 = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => !"<>&".includes(c)).join("");

function base91Encode(bytes) {
  let b = 0, n = 0, out = "";
  for (let i = 0; i < bytes.length; i++) {
    b |= bytes[i] << n; n += 8;
    if (n > 13) {
      let v = b & 8191;
      if (v > 88) { b >>= 13; n -= 13; } else { v = b & 16383; b >>= 14; n -= 14; }
      out += B91[v % 91] + B91[(v / 91) | 0];
    }
  }
  if (n) { out += B91[b % 91]; if (n > 7 || b > 90) out += B91[(b / 91) | 0]; }
  return out;
}

function base91Decode(text, size) {
  const map = new Uint8Array(128);
  for (let i = 0; i < 91; i++) map[B91.charCodeAt(i)] = i;
  const out = new Uint8Array(size);
  let v = -1, b = 0, n = 0, o = 0;
  for (let i = 0; i < text.length; i++) {
    const d = map[text.charCodeAt(i)];
    if (v < 0) { v = d; continue; }
    v += d * 91; b |= v << n; n += (v & 8191) > 88 ? 13 : 14;
    do { out[o++] = b & 255; b >>= 8; n -= 8; } while (n > 7);
    v = -1;
  }
  if (v > -1) out[o++] = (b | (v << n)) & 255;
  return out;
}
