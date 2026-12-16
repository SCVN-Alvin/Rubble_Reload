// S12: LZMA decoder for the single HTML's payload (inlined, minified, by `finalize.mjs`). A port of Igor Pavlov's
// public-domain reference decoder (LZMA SDK, LzmaSpec.cpp). Input: the classic `.lzma` format (`xz --format=lzma`:
// 1 props byte, uint32 dictionary size, uint64 size) after a uint32 LE output size of our own. Returns the bytes.
// Browsers ship only gzip/deflate natively; LZMA saves ≈ 0.65 MB on this payload (code, scene JSON, geometry).
function lzmaDecode(src) {
	const outSize = src[0] | (src[1] << 8) | (src[2] << 16) | (src[3] << 24);
	let d = src[4];
	const lc = d % 9;
	d = (d / 9) | 0;
	const lp = d % 5;
	const pb = (d / 5) | 0;
	const out = new Uint8Array(outSize >>> 0);
	let ip = 4 + 13 + 1; // our size, the .lzma header, the range coder's leading 0
	let range = 0xffffffff;
	let code = 0;
	for (let i = 0; i < 4; i++) code = ((code << 8) | src[ip++]) >>> 0;

	const probs = (n) => new Uint16Array(n).fill(1024);
	const isMatch = probs(192);
	const isRep = probs(12);
	const isRepG0 = probs(12);
	const isRepG1 = probs(12);
	const isRepG2 = probs(12);
	const isRep0Long = probs(192);
	const lit = probs(0x300 << (lc + lp));
	const posSlot = probs(256);
	const posDec = probs(115);
	const align = probs(16);
	const lenDec = probs(514);
	const repLenDec = probs(514);

	const bit = (p, i) => {
		const v = p[i];
		const bound = (range >>> 11) * v;
		let b;
		if (code < bound) {
			range = bound;
			p[i] = v + ((2048 - v) >>> 5);
			b = 0;
		} else {
			range -= bound;
			code -= bound;
			p[i] = v - (v >>> 5);
			b = 1;
		}
		if (range < 16777216) {
			range = (range << 8) >>> 0;
			code = ((code << 8) | src[ip++]) >>> 0;
		}
		return b;
	};
	const tree = (p, base, n) => {
		let m = 1;
		for (let i = 0; i < n; i++) m = (m << 1) + bit(p, base + m);
		return m - (1 << n);
	};
	const reverse = (p, base, n) => {
		let m = 1;
		let s = 0;
		for (let i = 0; i < n; i++) {
			const b = bit(p, base + m);
			m = (m << 1) + b;
			s |= b << i;
		}
		return s;
	};
	const direct = (n) => {
		let r = 0;
		for (; n > 0; n--) {
			range >>>= 1;
			let t = 0;
			if (code >= range) {
				code -= range;
				t = 1;
			}
			r = r * 2 + t;
			if (range < 16777216) {
				range = (range << 8) >>> 0;
				code = ((code << 8) | src[ip++]) >>> 0;
			}
		}
		return r;
	};
	const len = (p, posState) => {
		if (!bit(p, 0)) return tree(p, 2 + posState * 8, 3);
		if (!bit(p, 1)) return 8 + tree(p, 130 + posState * 8, 3);
		return 16 + tree(p, 258, 8);
	};

	const pbMask = (1 << pb) - 1;
	const lpMask = (1 << lp) - 1;
	let state = 0;
	let rep0 = 0;
	let rep1 = 0;
	let rep2 = 0;
	let rep3 = 0;
	let pos = 0;
	while (pos < outSize) {
		const posState = pos & pbMask;
		if (!bit(isMatch, (state << 4) + posState)) {
			const prev = pos > 0 ? out[pos - 1] : 0;
			const base = 0x300 * (((pos & lpMask) << lc) + (prev >> (8 - lc)));
			let s = 1;
			if (state >= 7) {
				let match = out[pos - rep0 - 1];
				do {
					const mb = (match >> 7) & 1;
					match <<= 1;
					const b = bit(lit, base + ((1 + mb) << 8) + s);
					s = (s << 1) | b;
					if (mb !== b) break;
				} while (s < 0x100);
			}
			while (s < 0x100) s = (s << 1) | bit(lit, base + s);
			out[pos++] = s;
			state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
			continue;
		}
		let n;
		if (bit(isRep, state)) {
			if (!bit(isRepG0, state)) {
				if (!bit(isRep0Long, (state << 4) + posState)) {
					state = state < 7 ? 9 : 11;
					out[pos] = out[pos - rep0 - 1];
					pos++;
					continue;
				}
			} else {
				let dist;
				if (!bit(isRepG1, state)) {
					dist = rep1;
				} else {
					if (!bit(isRepG2, state)) {
						dist = rep2;
					} else {
						dist = rep3;
						rep3 = rep2;
					}
					rep2 = rep1;
				}
				rep1 = rep0;
				rep0 = dist;
			}
			n = len(repLenDec, posState);
			state = state < 7 ? 8 : 11;
		} else {
			rep3 = rep2;
			rep2 = rep1;
			rep1 = rep0;
			n = len(lenDec, posState);
			state = state < 7 ? 7 : 10;
			const slot = tree(posSlot, (n < 3 ? n : 3) << 6, 6);
			if (slot < 4) {
				rep0 = slot;
			} else {
				const nd = (slot >> 1) - 1;
				let dist = (2 | (slot & 1)) * 2 ** nd;
				if (slot < 14) {
					dist += reverse(posDec, dist - slot, nd);
				} else {
					dist += direct(nd - 4) * 16 + reverse(align, 0, 4);
				}
				rep0 = dist;
			}
			if (rep0 === 0xffffffff) break; // end marker
			if (rep0 >= pos) throw new Error("lzma: bad distance");
		}
		n += 2;
		let from = pos - rep0 - 1;
		const end = Math.min(pos + n, outSize);
		while (pos < end) out[pos++] = out[from++];
	}
	return out;
}
