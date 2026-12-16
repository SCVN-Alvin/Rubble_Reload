// avtap.mjs — the sound tap and the mux that av-clip.mjs and play.mjs share (D-084, D-111): the page's Web Audio mix
// tapped before the speakers as 16-bit PCM, read back in pieces, written as a WAV, lined up with the screencast frames
// by the tap's own measured lag, and muxed by ffmpeg into one H.264 + AAC MP4 on the page's clock.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// in the page before any script: every connection to a context's speakers also feeds a tap, and every buffer start is
// logged (what actually played, as opposed to what the game asked for), tagged with the key of the play call it came from
export const TAP = `(() => {
  const st = (window.__pkAV = { ctxs: [], starts: [], pcm: [], inputs: [], t0: null, on: false });
  // each buffer its own id the first time it plays (s1, s2…): the same sound keeps it (S9, D-124: which sound on which
  // action), with HTML audio by its source; the page's own taps and keys beside them
  const ids = new WeakMap(); let next = 1;
  const idOf = (b) => { if (!b) return null; if (!ids.has(b)) ids.set(b, "s" + next++); return ids.get(b); };
  const media = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) {
    if (st.on) st.starts.push({ t: +performance.now().toFixed(1), id: "media:" + String(this.currentSrc || this.src || "?").split("/").pop().slice(0, 60), key: null, dur: isFinite(this.duration) ? +this.duration.toFixed(3) : null, rate: this.playbackRate, loop: this.loop });
    return media.apply(this, a);
  };
  for (const type of ["pointerdown", "pointerup", "keydown"]) addEventListener(type, (e) => { if (st.on) st.inputs.push({ t: +performance.now().toFixed(1), type, ...(e.clientX !== undefined ? { x: Math.round(e.clientX), y: Math.round(e.clientY) } : {}), ...(e.key ? { key: e.key } : {}) }); }, true);
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode && this !== dest.context.__pkProc) {
      const ctx = dest.context;
      if (!ctx.__pkTap) {
        ctx.__pkTap = ctx.createGain();
        const proc = (ctx.__pkProc = ctx.createScriptProcessor(4096, 2, 2));
        proc.onaudioprocess = (e) => {
          if (!st.on) return;
          if (st.t0 === null) { const ts = ctx.getOutputTimestamp(); st.t0 = ts.performanceTime + (e.playbackTime - ts.contextTime) * 1000; st.rate = ctx.sampleRate; }
          const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), n = l.length, b = new Int16Array(n * 2);
          for (let i = 0; i < n; i++) { b[2 * i] = Math.max(-32768, Math.min(32767, Math.round(l[i] * 32767))); b[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(r[i] * 32767))); }
          st.pcm.push(b);
        };
        connect.call(ctx.__pkTap, proc); connect.call(proc, dest);
        st.ctxs.push(ctx);
      }
      connect.call(this, ctx.__pkTap);
    }
    return r;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    if (st.on) st.starts.push({ t: +performance.now().toFixed(1), id: idOf(this.buffer), key: st.cur || null, dur: this.buffer ? +this.buffer.duration.toFixed(3) : null, rate: +this.playbackRate.value.toFixed(3), loop: this.loop });
    return start.apply(this, a);
  };
})()`;

/** the tapped PCM out of the page, in pieces (CDP strings stay small); `ev` evaluates an expression and returns its value */
export async function readPcm(ev, chunks) {
  const parts = [];
  for (let i = 0; i < chunks; i += 64) {
    const b64 = await ev(`(() => { const c = window.__pkAV.pcm.slice(${i}, ${i + 64}); let n = 0; for (const x of c) n += x.length; const all = new Int16Array(n); let o = 0; for (const x of c) { all.set(x, o); o += x.length; } const u = new Uint8Array(all.buffer); let s = ""; for (let j = 0; j < u.length; j += 0x8000) s += String.fromCharCode.apply(null, u.subarray(j, j + 0x8000)); return btoa(s); })()`);
    parts.push(Buffer.from(b64, "base64"));
  }
  return Buffer.concat(parts);
}

/** 16-bit stereo PCM as a WAV file */
export function writeWav(file, pcm, rate) {
  const hdr = Buffer.alloc(44);
  hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + pcm.length, 4); hdr.write("WAVE", 8); hdr.write("fmt ", 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22);
  hdr.writeUInt32LE(rate, 24); hdr.writeUInt32LE(rate * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34); hdr.write("data", 36); hdr.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([hdr, pcm]));
}

// the tap hears a sound a fixed time after its buffer start (the processor's buffers, ≈ 200 ms in headless Chrome):
// found from the recording itself, the lag (0–400 ms) at which the logged starts best line up with rises in the sound
export function lagMs(pcm, rate, starts, t0) {
  const hop = Math.round(rate * 0.005), n = Math.floor(pcm.length / 4 / hop), env = new Float32Array(n);
  for (let k = 0; k < n; k++) { let m = 0; for (let i = k * hop; i < (k + 1) * hop; i++) { const v = Math.abs(pcm.readInt16LE(4 * i)) + Math.abs(pcm.readInt16LE(4 * i + 2)); if (v > m) m = v; } env[k] = Math.log1p(m); }
  const rise = env.map((v, k) => (k ? Math.max(0, v - env[k - 1]) : 0));
  let best = 0, score = -1;
  for (let L = 0; L <= 80; L++) {
    let sc = 0;
    for (const x of starts) { const k = Math.round((x.t - t0) / 5) + L; if (k > 0 && k < n - 1) sc += Math.max(rise[k - 1], rise[k], rise[k + 1]); }
    if (sc > score) { score = sc; best = L; }
  }
  return best * 5;
}

/** frames ({ f: jpg, wall: epoch ms }) on the page clock, each held until the next (variable rate, true timing), with the
 * WAV started at `audioT0` (page ms) less `lag`; `box` [w, h]: every frame fitted into one size (a clip that rotates
 * between portrait and landscape); returns the first frame's page time and the sound's offset in seconds */
export function mux({ frames, timeOrigin, audioT0, lag, wav, mp4, tmp, box = null }) {
  const vt = frames.map((f) => f.wall - timeOrigin);
  const list = frames.map((f, i) => `file '${f.f}'\nduration ${(((vt[i + 1] ?? vt[i] + 33) - vt[i]) / 1000).toFixed(4)}`).join("\n") + `\nfile '${frames[frames.length - 1].f}'\n`;
  fs.writeFileSync(path.join(tmp, "list.txt"), list);
  const offset = ((audioT0 ?? vt[0]) - vt[0] - lag) / 1000; // the sound's start against the first frame, less the tap's lag
  // (2026-12-08: a game with no sound gave a 0-byte wav, and -shortest cut the video to it, an empty clip: a silent
  // track the video's length instead)
  const silent = !fs.existsSync(wav) || fs.statSync(wav).size <= 44;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"), ...(silent ? ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"] : ["-itsoffset", offset.toFixed(3), "-i", wav]),
    "-map", "0:v", "-map", "1:a", "-vf", box ? `scale=${box[0]}:${box[1]}:force_original_aspect_ratio=decrease,pad=${box[0]}:${box[1]}:(ow-iw)/2:(oh-ih)/2` : "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-fps_mode", "vfr", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", mp4]);
  return { videoT0: vt[0], end: vt[vt.length - 1], offset };
}

/** a JPEG's pixel size, from its first frame header */
export function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
