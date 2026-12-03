import { i as e, r as t, t as n } from "./chunks/errors-8wZlDw_q.js";
// src/core/color.ts
var r = 0;
function i(e, t, n, r = 255) {
	return ((r & 255) << 24 | (n & 255) << 16 | (t & 255) << 8 | e & 255) >>> 0;
}
function a(e) {
	return e & 255;
}
function o(e) {
	return e >>> 8 & 255;
}
function s(e) {
	return e >>> 16 & 255;
}
function c(e) {
	return e >>> 24 & 255;
}
function l(e, t) {
	return (e & 16777215 | (t & 255) << 24) >>> 0;
}
var u = (e) => e.toString(16).padStart(2, "0");
function d(e) {
	let t = `#${u(a(e))}${u(o(e))}${u(s(e))}`;
	return c(e) === 255 ? t : t + u(c(e));
}
function f(e) {
	let t = e.trim().replace(/^#/, "");
	if (!/^[0-9a-f]+$/i.test(t) || ((t.length === 3 || t.length === 4) && (t = [...t].map((e) => e + e).join("")), t.length === 6 && (t += "ff"), t.length !== 8)) return null;
	let n = parseInt(t, 16);
	return i(n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255);
}
function p(e, t, n = 1) {
	let r = c(t) / 255 * n;
	if (r <= 0) return e;
	if (r >= 1) return t;
	let l = c(e) / 255, u = r + l * (1 - r);
	if (u <= 0) return 0;
	let d = (e, t) => Math.round((e * r + t * l * (1 - r)) / u);
	return i(d(a(t), a(e)), d(o(t), o(e)), d(s(t), s(e)), Math.round(u * 255));
}
function m(e) {
	let t = a(e) / 255, n = o(e) / 255, r = s(e) / 255, i = Math.max(t, n, r), c = i - Math.min(t, n, r), l = 0;
	return c !== 0 && (l = i === t ? (n - r) / c % 6 : i === n ? (r - t) / c + 2 : (t - n) / c + 4, l *= 60, l < 0 && (l += 360)), {
		h: l,
		s: i === 0 ? 0 : c / i,
		v: i
	};
}
function h({ h: e, s: t, v: n }, r = 255) {
	let a = n * t, o = (e % 360 + 360) % 360 / 60, s = a * (1 - Math.abs(o % 2 - 1)), c = 0, l = 0, u = 0;
	o < 1 ? [c, l, u] = [
		a,
		s,
		0
	] : o < 2 ? [c, l, u] = [
		s,
		a,
		0
	] : o < 3 ? [c, l, u] = [
		0,
		a,
		s
	] : o < 4 ? [c, l, u] = [
		0,
		s,
		a
	] : o < 5 ? [c, l, u] = [
		s,
		0,
		a
	] : [c, l, u] = [
		a,
		0,
		s
	];
	let d = n - a;
	return i(Math.round((c + d) * 255), Math.round((l + d) * 255), Math.round((u + d) * 255), r);
}
function g() {
	if (new Uint8Array(new Uint32Array([168496141]).buffer)[0] !== 13) throw Error("Big-endian platforms are not supported.");
}
// src/core/buffer.ts
var _ = class e {
	width;
	height;
	data;
	constructor(e, t, n) {
		if (!Number.isInteger(e) || !Number.isInteger(t) || e < 1 || t < 1) throw RangeError(`Invalid buffer size ${e}×${t}`);
		if (this.width = e, this.height = t, n && n.length !== e * t) throw RangeError("Buffer data length mismatch");
		this.data = n ?? new Uint32Array(e * t);
	}
	static fromRGBA(t, n, r) {
		let i = new Uint8Array(t * n * 4);
		return i.set(r.subarray(0, i.length)), new e(t, n, new Uint32Array(i.buffer));
	}
	inBounds(e, t) {
		return e >= 0 && t >= 0 && e < this.width && t < this.height;
	}
	get(e, t) {
		return this.inBounds(e, t) ? this.data[t * this.width + e] : 0;
	}
	set(e, t, n) {
		this.inBounds(e, t) && (this.data[t * this.width + e] = n);
	}
	clone() {
		return new e(this.width, this.height, this.data.slice());
	}
	bytes() {
		return new Uint8ClampedArray(this.data.buffer, this.data.byteOffset, this.data.byteLength);
	}
	isEmpty() {
		for (let e = 0; e < this.data.length; e++) if (this.data[e] !== 0) return !1;
		return !0;
	}
	read(e) {
		let t = v(e, this.width, this.height), n = new Uint32Array(t.w * t.h);
		for (let e = 0; e < t.h; e++) {
			let r = (t.y + e) * this.width + t.x;
			n.set(this.data.subarray(r, r + t.w), e * t.w);
		}
		return n;
	}
	write(e, t) {
		for (let n = 0; n < e.h; n++) this.data.set(t.subarray(n * e.w, n * e.w + e.w), (e.y + n) * this.width + e.x);
	}
	contentBounds() {
		let e = this.width, t = this.height, n = -1, r = -1;
		for (let i = 0; i < this.height; i++) {
			let a = i * this.width;
			for (let o = 0; o < this.width; o++) this.data[a + o] !== 0 && (o < e && (e = o), o > n && (n = o), i < t && (t = i), i > r && (r = i));
		}
		return n < 0 ? null : {
			x: e,
			y: t,
			w: n - e + 1,
			h: r - t + 1
		};
	}
};
function v(e, t, n) {
	let r = Math.max(0, Math.floor(e.x)), i = Math.max(0, Math.floor(e.y)), a = Math.min(t, Math.floor(e.x + e.w)), o = Math.min(n, Math.floor(e.y + e.h));
	return {
		x: r,
		y: i,
		w: Math.max(0, a - r),
		h: Math.max(0, o - i)
	};
}
function y(e, t) {
	if (!e) return { ...t };
	let n = Math.min(e.x, t.x), r = Math.min(e.y, t.y);
	return {
		x: n,
		y: r,
		w: Math.max(e.x + e.w, t.x + t.w) - n,
		h: Math.max(e.y + e.h, t.y + t.h) - r
	};
}
function b(e, t, n, r) {
	return {
		x: Math.min(e, n),
		y: Math.min(t, r),
		w: Math.abs(n - e) + 1,
		h: Math.abs(r - t) + 1
	};
}
// src/core/raster.ts
function x(e, t, n, r, i) {
	e = Math.round(e), t = Math.round(t), n = Math.round(n), r = Math.round(r);
	let a = Math.abs(n - e), o = -Math.abs(r - t), s = e < n ? 1 : -1, c = t < r ? 1 : -1, l = a + o;
	for (;;) {
		if (i(e, t), e === n && t === r) return;
		let u = 2 * l;
		u >= o && (l += o, e += s), u <= a && (l += a, t += c);
	}
}
function S(e, t, n, r) {
	let i = [];
	return x(e, t, n, r, (e, t) => i.push([e, t])), i;
}
function C(e, t, n, r) {
	let i = n - e, a = r - t, o = Math.abs(i), s = Math.abs(a);
	if (o > s * 2) return [n, t];
	if (s > o * 2) return [e, r];
	let c = Math.max(o, s);
	return [e + Math.sign(i) * c, t + Math.sign(a) * c];
}
function w(e, t, n, r, i, a) {
	let o = Math.min(e, n), s = Math.max(e, n), c = Math.min(t, r), l = Math.max(t, r);
	for (let e = c; e <= l; e++) if (i || e === c || e === l) for (let t = o; t <= s; t++) a(t, e);
	else a(o, e), s !== o && a(s, e);
}
function T(e, t, n, r, i, a) {
	if (e === n || t === r) {
		w(e, t, n, r, !0, a);
		return;
	}
	let o = /* @__PURE__ */ new Map(), s = (e, t) => {
		if (!i) {
			a(e, t);
			return;
		}
		let n = o.get(t);
		n ? (e < n[0] && (n[0] = e), e > n[1] && (n[1] = e)) : o.set(t, [e, e]);
	}, c = /* @__PURE__ */ new Set(), l = (e, t) => {
		let n = (t + 32768) * 65536 + (e + 32768);
		c.has(n) || (c.add(n), s(e, t));
	}, u = Math.abs(n - e), d = Math.abs(r - t), f = d & 1, p = 4 * (1 - u) * d * d, m = 4 * (f + 1) * u * u, h = p + m + f * u * u;
	e > n && (e = n, n += u), t > r && (t = r), t += Math.floor((d + 1) / 2), r = t - f, u *= 8 * u, f = 8 * d * d;
	do {
		l(n, t), l(e, t), l(e, r), l(n, r);
		let i = 2 * h;
		i <= m && (t++, r--, h += m += u), (i >= p || 2 * h > m) && (e++, n--, h += p += f);
	} while (e <= n);
	for (; t - r < d;) l(e - 1, t), l(n + 1, t++), l(e - 1, r), l(n + 1, r--);
	if (i) for (let [e, [t, n]] of o) for (let r = t; r <= n; r++) a(r, e);
}
function E(e, t) {
	let n = Math.max(1, Math.round(e)), r = -Math.floor((n - 1) / 2), i = [], a = (n - 1) / 2, o = n / 2 * (n / 2);
	for (let e = 0; e < n; e++) for (let s = 0; s < n; s++) {
		if (t === "round" && n > 2) {
			let t = s - a, r = e - a;
			if (t * t + r * r > o - .25 + (n <= 4 ? .5 : 0)) continue;
		}
		i.push([s + r, e + r]);
	}
	return i;
}
function D(e, t, n, r, i = {}) {
	let { width: a, height: o, data: s } = e;
	if (!e.inBounds(t, n)) return null;
	let c = i.mask ?? null, l = s[n * a + t];
	if (l === r || c && !c[n * a + t]) return null;
	let u = a, d = o, f = -1, p = -1, m = (e, t) => {
		e < u && (u = e), e > f && (f = e), t < d && (d = t), t > p && (p = t);
	}, h = (e) => s[e] === l && (!c || c[e] === 1);
	if (i.global) for (let e = 0; e < s.length; e++) h(e) && (s[e] = r, m(e % a, e / a | 0));
	else {
		let e = [t, n];
		for (; e.length;) {
			let t = e.pop(), n = e.pop(), i = t * a + n;
			for (; n > 0 && h(i - 1);) n--, i--;
			let c = !1, l = !1, u = n;
			for (; n < a && h(i);) {
				if (s[i] = r, t > 0) {
					let r = h(i - a);
					r && !c ? (e.push(n, t - 1), c = !0) : r || (c = !1);
				}
				if (t < o - 1) {
					let r = h(i + a);
					r && !l ? (e.push(n, t + 1), l = !0) : r || (l = !1);
				}
				n++, i++;
			}
			m(u, t), m(n - 1, t);
		}
	}
	return f < 0 ? null : {
		x: u,
		y: d,
		w: f - u + 1,
		h: p - d + 1
	};
}
function O(e, t, n) {
	let r = t[0] - e[0], i = t[1] - e[1], a = n[0] - t[0], o = n[1] - t[1], s = (e, t) => Math.abs(e) + Math.abs(t) === 1;
	return s(r, i) && s(a, o) && Math.abs(n[0] - e[0]) === 1 && Math.abs(n[1] - e[1]) === 1;
}
// src/core/session.ts
var k = Object.freeze({
	layers: !0,
	layerProperties: !0,
	frames: !0,
	timing: !0,
	canvasSize: !0,
	palette: !0,
	replaceDocument: !0,
	paste: !0,
	export: !0
});
function ee(e = {}) {
	return {
		...e,
		preset: "fixed-structure"
	};
}
var A = { "fixed-structure": {
	layers: !1,
	frames: !1,
	timing: !1,
	canvasSize: !1,
	replaceDocument: !1,
	export: !1
} }, j = {
	layers: "Layers are fixed in this editor.",
	layerProperties: "Layer properties are fixed in this editor.",
	frames: "Frames are fixed in this editor.",
	timing: "Frame timing is fixed in this editor.",
	canvasSize: "The canvas size is fixed in this editor.",
	palette: "The palette is fixed in this editor.",
	replaceDocument: "This editor's document is managed by the app.",
	paste: "Pasting is turned off in this editor.",
	export: "Exporting is handled by the app."
};
function M(e) {
	let t = new n(e.message);
	return t.reason = e, t;
}
function N(e) {
	throw M(e);
}
function P(e) {
	return e === !1 ? "" : typeof e == "string" ? e : null;
}
// src/core/history.ts
var F = class extends Error {
	name = "HistoryBusyError";
	constructor() {
		super("The editor is still applying a change. Try again after it finishes.");
	}
}, te = 0, I = () => ++te, L = class {
	undoStack = [];
	redoStack = [];
	bytes = 0;
	maxBytes;
	maxEntries;
	savedAt = 0;
	baseRevision;
	recording = null;
	evaluating = !1;
	sequence = 0;
	onChange = null;
	onTransition = null;
	constructor(e = {}) {
		this.maxBytes = e.maxBytes ?? 268435456, this.maxEntries = e.maxEntries ?? 2e3, this.baseRevision = 0;
	}
	get canUndo() {
		return this.undoStack.length > 0;
	}
	get canRedo() {
		return this.redoStack.length > 0;
	}
	get undoLabel() {
		return this.undoStack.at(-1)?.label ?? null;
	}
	get redoLabel() {
		return this.redoStack.at(-1)?.label ?? null;
	}
	get retainedBytes() {
		return this.bytes;
	}
	get size() {
		return this.undoStack.length;
	}
	get dirty() {
		return this.savedAt !== this.undoStack.length;
	}
	get busy() {
		return this.evaluating || this.recording !== null;
	}
	get stepping() {
		return this.evaluating;
	}
	get limitBytes() {
		return this.maxBytes;
	}
	get revision() {
		return this.undoStack.at(-1)?.revision ?? this.baseRevision;
	}
	push(e) {
		if (this.recording) this.recording.push(e);
		else {
			if (this.evaluating) throw new F();
			e.revision = I(), this.savedAt > this.undoStack.length && (this.savedAt = -1);
			for (let e of this.redoStack) this.bytes -= e.bytes;
			for (this.redoStack = [], this.undoStack.push(e), this.bytes += e.bytes; this.undoStack.length > 1 && (this.bytes > this.maxBytes || this.undoStack.length > this.maxEntries);) {
				let e = this.undoStack.shift();
				this.bytes -= e.bytes, this.baseRevision = e.revision, this.savedAt = this.savedAt > 0 ? this.savedAt - 1 : -1;
			}
			this.bytes > this.maxBytes && (this.undoStack = [], this.bytes = 0, this.baseRevision = e.revision, this.savedAt = -1), this.sequence++, this.onTransition?.({
				kind: "push",
				command: e
			}), this.onChange?.();
		}
	}
	group(e, t, n = {}) {
		if (this.busy) throw new F();
		let r = [];
		this.recording = r;
		try {
			t();
		} catch (e) {
			this.recording = null;
			for (let e = r.length - 1; e >= 0; e--) r[e].undo();
			throw e;
		}
		if (this.recording = null, !r.length) return null;
		if (r.reduce((e, t) => e + t.bytes, 0) > this.maxBytes) {
			for (let e = r.length - 1; e >= 0; e--) r[e].undo();
			throw M({
				code: "budget",
				message: "This change is too large to keep undoable. Change fewer or smaller cels at once."
			});
		}
		let i = {
			label: e,
			origin: n.origin ?? r[0].origin,
			bytes: r.reduce((e, t) => e + t.bytes, 0),
			changes: r.flatMap((e) => e.changes ?? []),
			undo: () => {
				for (let e = r.length - 1; e >= 0; e--) r[e].undo();
			},
			redo: () => {
				for (let e of r) e.redo();
			}
		};
		return this.push(i), i;
	}
	step(e, t, n) {
		if (this.busy) throw new F();
		let r = e.at(-1);
		if (!r) return !1;
		this.evaluating = !0;
		try {
			n === "undo" ? r.undo() : r.redo();
		} catch (e) {
			try {
				n === "undo" ? r.redo() : r.undo();
			} catch {}
			throw this.evaluating = !1, e;
		}
		return this.evaluating = !1, e.pop(), t.push(r), this.sequence++, this.onTransition?.({
			kind: n,
			command: r
		}), this.onChange?.(), !0;
	}
	undo() {
		return this.step(this.undoStack, this.redoStack, "undo");
	}
	redo() {
		return this.step(this.redoStack, this.undoStack, "redo");
	}
	positionOf(e) {
		if (e === this.baseRevision) return 0;
		let t = this.undoStack.findIndex((t) => t.revision === e);
		if (t >= 0) return t + 1;
		let n = this.redoStack.findIndex((t) => t.revision === e);
		return n >= 0 ? this.undoStack.length + (this.redoStack.length - n) : -1;
	}
	isReachable(e) {
		return this.positionOf(e) >= 0;
	}
	markSaved(e = this.revision) {
		this.savedAt = this.positionOf(e), this.onChange?.();
	}
	clear() {
		this.undoStack = [], this.redoStack = [], this.bytes = 0, this.savedAt = 0, this.baseRevision = I(), this.onChange?.();
	}
}, R = [
	"#14121c",
	"#ffffff",
	"#c24a3f",
	"#ec8a4b",
	"#f6c66d",
	"#4fa34a",
	"#4d9be6",
	"#2f56a8",
	"#8e4fa8",
	"#e284b8",
	"#7a5434",
	"#a9a5b4",
	"#3b3848",
	"#6e6a7c",
	"#e6e3ea",
	"#3a1d2b",
	"#7a2e3a",
	"#fbeeb0",
	"#173a3a",
	"#1f6b4f",
	"#a2d364",
	"#1b2a5c",
	"#9fd8f0",
	"#4a2a66"
].map((e) => f(e)), ne = i(20, 18, 28), re = i(255, 255, 255);
function ie(e) {
	let t = [];
	for (let n of e.split(/\r?\n/)) {
		let e = n.trim();
		if (!e || e.startsWith("#") && !/^#[0-9a-f]{3,8}$/i.test(e)) continue;
		let r = e.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/);
		if (r) {
			t.push(i(+r[1], +r[2], +r[3]));
			continue;
		}
		let a = f(e.split(/\s/)[0]);
		a !== null && t.push(a);
	}
	return z(t);
}
function ae(e) {
	return e.map((e) => (e & 16777215).toString(16).padStart(6, "0")).map((e) => e.replace(/(..)(..)(..)/, "$3$2$1")).join("\n") + "\n";
}
function z(e) {
	return [...new Set(e)];
}
function oe(e, t = 4096) {
	let n = /* @__PURE__ */ new Set();
	for (let r of e) for (let e = 0; e < r.length; e++) {
		let i = r[e];
		if (i >>> 24 && (n.add(i), n.size >= t)) return [...n];
	}
	return [...n];
}
// src/core/document.ts
var se = 0, B = (e) => `${e}${(++se).toString(36)}${Math.random().toString(36).slice(2, 6)}`, V = 4096, ce = 536870912, H = class e {
	width;
	height;
	layers = [];
	frames = [];
	palette;
	history;
	cels = /* @__PURE__ */ new Map();
	listeners = /* @__PURE__ */ new Set();
	maxLiveBytes;
	sessionId = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
	host = null;
	draftRecords = /* @__PURE__ */ new Map();
	onRefusal = null;
	preflightDepth = 0;
	get mutating() {
		return this.preflightDepth > 0 || this.history.busy;
	}
	constructor(e) {
		W(e.width, e.height), this.width = e.width, this.height = e.height, this.palette = [...e.palette ?? R], this.history = new L(e.history), this.maxLiveBytes = e.maxLiveBytes ?? 536870912, this.layers.push({
			id: B("l"),
			name: "Layer 1",
			visible: !0,
			locked: !1,
			opacity: 1
		}), this.frames.push({
			id: B("f"),
			duration: 100
		}), e.background && this.cel(this.layers[0].id, this.frames[0].id).data.fill(e.background);
	}
	subscribe(e) {
		return this.listeners.add(e), () => this.listeners.delete(e);
	}
	emit(e) {
		for (let t of this.listeners) t(e);
	}
	static key(e, t) {
		return `${e}/${t}`;
	}
	liveBytes() {
		let e = 0;
		for (let t of this.cels.values()) e += t.data.byteLength;
		return e;
	}
	assertBudget(e, n = "This change") {
		let r = this.liveBytes() + e;
		if (r <= this.maxLiveBytes) return;
		let i = (e) => `${Math.round(e / 1048576)} MB`;
		throw new t(`${n} would use ${i(r)} of pixel memory (limit ${i(this.maxLiveBytes)}). Use a smaller canvas, or fewer layers or frames.`);
	}
	cel(t, n) {
		let r = e.key(t, n), i = this.cels.get(r);
		return i || (this.assertBudget(this.width * this.height * 4, "Drawing on this layer"), i = new _(this.width, this.height), this.cels.set(r, i)), i;
	}
	snapshot(t = {}) {
		let n = new e({
			width: this.width,
			height: this.height,
			palette: this.palette,
			history: { maxBytes: 0 }
		});
		n._restore(this.layers.map((e) => ({ ...e })), this.frames.map((e) => ({ ...e }))), n.draftRecords = new Map(this.draftRecords);
		for (let [e, t] of this.cels) {
			let [r, i] = e.split("/");
			this.layer(r) && this.frame(i) && n._setCel(r, i, t.clone());
		}
		if (t.committed) for (let e of this.openEdits) n.layer(e.layerId) && n.frame(e.frameId) && n.cel(e.layerId, e.frameId).data.set(e.original);
		return n;
	}
	sample(e, t, n, r) {
		let i = new Uint8ClampedArray(t * n * 4), a = new Uint32Array(i.buffer), o = r ? this.peekCel(r, e)?.data : void 0;
		if (r && !o) return i;
		let s = [];
		if (!o) {
			for (let t of this.layers) {
				if (!t.visible || t.opacity <= 0) continue;
				let n = this.peekCel(t.id, e);
				n && s.push({
					data: n.data,
					opacity: t.opacity
				});
			}
			if (!s.length) return i;
		}
		for (let e = 0; e < n; e++) {
			let r = Math.min(this.height - 1, Math.floor((e + .5) * this.height / n));
			for (let n = 0; n < t; n++) {
				let i = Math.min(this.width - 1, Math.floor((n + .5) * this.width / t)), c = r * this.width + i, l = 0;
				if (o) l = o[c];
				else for (let e of s) {
					let t = e.data[c];
					t && (l = p(l, t, e.opacity));
				}
				a[e * t + n] = l;
			}
		}
		return i;
	}
	peekCel(t, n) {
		return this.cels.get(e.key(t, n));
	}
	compositePixel(t, n, r) {
		if (n < 0 || r < 0 || n >= this.width || r >= this.height) return 0;
		let i = r * this.width + n, a = 0;
		for (let n of this.layers) {
			if (!n.visible || n.opacity <= 0) continue;
			let r = this.cels.get(e.key(n.id, t))?.data[i];
			r && (a = p(a, r, n.opacity));
		}
		return a;
	}
	hasCel(t, n) {
		return this.cels.has(e.key(t, n));
	}
	hasCommittedCel(e, t) {
		if (!this.hasCel(e, t)) return !1;
		for (let n of this.openEdits) if (n.layerId === e && n.frameId === t && n.createdCel) return !1;
		return !0;
	}
	layer(e) {
		return this.layers.find((t) => t.id === e);
	}
	frame(e) {
		return this.frames.find((t) => t.id === e);
	}
	layerIndex(e) {
		return this.layers.findIndex((t) => t.id === e);
	}
	frameIndex(e) {
		return this.frames.findIndex((t) => t.id === e);
	}
	composite(t, n, r, i = {}) {
		let a = n ?? new _(this.width, this.height), o = r ? v(r, this.width, this.height) : {
			x: 0,
			y: 0,
			w: this.width,
			h: this.height
		}, s = this.width, c = a.data;
		for (let e = o.y; e < o.y + o.h; e++) c.fill(0, e * s + o.x, e * s + o.x + o.w);
		for (let n of this.layers) {
			if (!n.visible && !i.includeHidden || n.opacity <= 0) continue;
			let r = e.key(n.id, t), a = this.cels.get(r)?.data;
			if (!a) continue;
			let l = n.opacity;
			for (let e = o.y; e < o.y + o.h; e++) {
				let t = e * s + o.x, n = t + o.w;
				for (; t < n; t++) {
					let e = a[t];
					e !== 0 && (l >= 1 && e >>> 24 == 255 ? c[t] = e : c[t] = p(c[t], e, l));
				}
			}
		}
		return a;
	}
	beginEdit(e, t, n) {
		return new U(this, e, t, n);
	}
	beforeStructuralChange = null;
	openEdits = /* @__PURE__ */ new Set();
	_trackEdit(e, t) {
		t ? this.openEdits.add(e) : this.openEdits.delete(e);
	}
	settle() {
		this.beforeStructuralChange?.();
		for (let e of [...this.openEdits]) e.commit();
	}
	can(e) {
		let t = this.host?.policy, n = t?.preset ? A[t.preset] : void 0;
		return (t?.capabilities?.[e] ?? n?.[e] ?? k[e]) !== !1;
	}
	requireCapability(e) {
		this.can(e) || this.refuseWith({
			code: e === "replaceDocument" ? "replace-disabled" : e === "paste" ? "paste-disabled" : e === "export" ? "export-disabled" : "structure-fixed",
			message: j[e]
		});
	}
	refuseWith(e) {
		this.onRefusal?.(e), N(e);
	}
	writeRefusal(e, t) {
		let n = {
			layerId: e,
			frameId: t
		};
		if (!this.layer(e) || !this.frame(t)) return {
			code: "unknown-address",
			message: "That layer or frame is not in this document.",
			address: n
		};
		let r = this.host?.policy.writable;
		if (!r) return null;
		let i = P(r(n));
		return i === null ? null : {
			code: "cel-protected",
			message: i || "This layer is protected in this frame.",
			address: n
		};
	}
	writeBounds(t, n) {
		return this.host?.bounds.get(e.key(t, n)) ?? {
			x: 0,
			y: 0,
			w: this.width,
			h: this.height
		};
	}
	preflight(e) {
		let t = this.checkPolicy("preflight", e);
		t && this.refuseWith(t);
	}
	checkPolicy(e, t) {
		let n = this.host?.policy[e];
		if (!n) return null;
		this.preflightDepth++;
		let r;
		try {
			r = P(n({
				readProposed: () => void 0,
				...t
			}));
		} finally {
			this.preflightDepth--;
		}
		return r === null ? null : {
			code: "preflight",
			message: r || "The app did not allow this change."
		};
	}
	proposedRect(e, t, n) {
		let r = this.writeBounds(e, t);
		if (n && n.r.x === r.x && n.r.y === r.y && n.r.w === r.w && n.r.h === r.h) return {
			x: r.x,
			y: r.y,
			width: r.w,
			height: r.h,
			data: new Uint8ClampedArray(n.after.slice().buffer)
		};
		let i = this.readRect(e, t, r);
		if (n) {
			let e = new Uint32Array(i.buffer), { r: t, after: a } = n, o = Math.max(r.x, t.x), s = Math.min(r.x + r.w, t.x + t.w);
			if (o < s) {
				let n = Math.max(r.y, t.y), i = Math.min(r.y + r.h, t.y + t.h);
				for (let c = n; c < i; c++) {
					let n = (c - t.y) * t.w + o - t.x;
					e.set(a.subarray(n, n + s - o), (c - r.y) * r.w + o - r.x);
				}
			}
		}
		return {
			x: r.x,
			y: r.y,
			width: r.w,
			height: r.h,
			data: i
		};
	}
	planReader(t) {
		let n;
		return (r) => {
			if (!r) return;
			n ??= new Map(t.map((t) => [e.key(t.layerId, t.frameId), t]));
			let i = n.get(e.key(r.layerId, r.frameId));
			return i ? this.proposedRect(i.layerId, i.frameId, i) : void 0;
		};
	}
	_dropCel(t, n) {
		this.cels.delete(e.key(t, n));
	}
	structural(e, t, n, r = 64, i = "layers") {
		this.requireCapability(i), this.preflight({
			label: e,
			origin: "user",
			changes: [{ kind: "structure" }]
		}), this.settle(), t(), this.history.push({
			label: e,
			bytes: r,
			changes: [{ kind: "structure" }],
			redo: () => {
				t(), this.emit({ type: "structure" });
			},
			undo: () => {
				n(), this.emit({ type: "structure" });
			}
		}), this.emit({ type: "structure" });
	}
	addLayer(e, t = this.layers.length) {
		let n = {
			id: B("l"),
			name: e ?? this.uniqueLayerName(),
			visible: !0,
			locked: !1,
			opacity: 1
		};
		return this.structural("Add layer", () => this.layers.splice(t, 0, n), () => this.layers.splice(this.layerIndex(n.id), 1)), n;
	}
	duplicateLayer(t) {
		this.requireCapability("layers");
		let n = this.layer(t);
		if (!n) return null;
		let r = this.layerIndex(t), i = {
			...n,
			id: B("l"),
			name: `${n.name} copy`
		}, a = this.width * this.height * 4, o = this.frames.filter((e) => this.hasCel(t, e.id)).length * a;
		this.assertBudget(o, "Duplicating this layer");
		let s = null;
		return this.structural("Duplicate layer", () => {
			s ||= (this.assertBudget(this.frames.filter((e) => this.hasCel(t, e.id)).length * a, "Duplicating this layer"), this.frames.filter((e) => this.hasCel(t, e.id)).map((e) => [e.id, this.cel(t, e.id).clone()])), this.layers.splice(r + 1, 0, i);
			for (let [t, n] of s) this.cels.set(e.key(i.id, t), n);
		}, () => {
			this.layers.splice(this.layerIndex(i.id), 1);
			for (let [t] of s ?? []) this.cels.delete(e.key(i.id, t));
		}, o + 64), i;
	}
	removeLayer(t) {
		let n = this.layerIndex(t);
		if (n < 0 || this.layers.length <= 1) return !1;
		let r = this.layers[n], i = () => this.frames.map((n) => [e.key(t, n.id), this.cels.get(e.key(t, n.id))]).filter((e) => !!e[1]), a = null;
		return this.structural("Delete layer", () => {
			a ??= i(), this.layers.splice(n, 1);
			for (let [e] of a) this.cels.delete(e);
		}, () => {
			this.layers.splice(n, 0, r);
			for (let [e, t] of a ?? []) this.cels.set(e, t);
		}, i().reduce((e, [, t]) => e + t.data.byteLength, 64)), !0;
	}
	moveLayer(e, t) {
		let n = this.layerIndex(e), r = Math.max(0, Math.min(this.layers.length - 1, t));
		if (n < 0 || n === r) return;
		let i = (e, t) => {
			let [n] = this.layers.splice(e, 1);
			this.layers.splice(t, 0, n);
		};
		this.structural("Reorder layer", () => i(n, r), () => i(r, n));
	}
	mergeDown(t) {
		let n = this.layerIndex(t);
		if (n <= 0) return !1;
		this.requireCapability("layers"), this.preflight({
			label: "Merge down",
			origin: "user",
			changes: [{ kind: "structure" }]
		}), this.settle();
		let r = this.layers[n], i = this.layers[n - 1], a = {
			visible: i.visible,
			opacity: i.opacity
		}, o = this.frames.filter((e) => this.hasCel(i.id, e.id) || this.hasCel(r.id, e.id)).map((e) => e.id), s = o.map((t) => [t, this.cels.get(e.key(i.id, t))]), c = o.map((t) => [t, this.cels.get(e.key(r.id, t))]).filter((e) => !!e[1]), l = i.visible ? i.opacity : 0, u = r.visible ? r.opacity : 0, d = o.map((t) => {
			let n = new _(this.width, this.height), a = this.cels.get(e.key(i.id, t))?.data, o = this.cels.get(e.key(r.id, t))?.data;
			for (let e = 0; e < n.data.length; e++) {
				let t = 0;
				a && a[e] && (t = p(0, a[e], l)), o && o[e] && (t = p(t, o[e], u)), n.data[e] = t;
			}
			return [t, n];
		});
		return this.structural("Merge down", () => {
			for (let [t, n] of d) this.cels.set(e.key(i.id, t), n);
			i.visible = !0, i.opacity = 1, this.layers.splice(n, 1);
			for (let [t] of c) this.cels.delete(e.key(r.id, t));
		}, () => {
			for (let [t, n] of s) n ? this.cels.set(e.key(i.id, t), n) : this.cels.delete(e.key(i.id, t));
			Object.assign(i, a), this.layers.splice(n, 0, r);
			for (let [t, n] of c) this.cels.set(e.key(r.id, t), n);
		}, d.length * this.width * this.height * 4 + 64), !0;
	}
	updateLayer(e, t, n = "Layer properties") {
		let r = this.layer(e);
		if (!r) return;
		let i = {};
		for (let e of Object.keys(t)) i[e] = r[e];
		Object.keys(t).every((e) => i[e] === t[e]) || this.structural(n, () => Object.assign(r, t), () => Object.assign(r, i), 64, "layerProperties");
	}
	addFrame(t = this.frames.length - 1, n) {
		this.requireCapability("frames");
		let r = n ? this.frame(n) : void 0, i = {
			id: B("f"),
			duration: r?.duration ?? this.frames[t]?.duration ?? 100
		}, a = this.width * this.height * 4, o = r ? this.layers.filter((e) => this.hasCel(e.id, r.id)).length * a : 0;
		r && this.assertBudget(o, "Duplicating this frame");
		let s = null;
		return this.structural(r ? "Duplicate frame" : "Add frame", () => {
			s ||= (r && this.assertBudget(this.layers.filter((e) => this.hasCel(e.id, r.id)).length * a, "Duplicating this frame"), r ? this.layers.filter((e) => this.hasCel(e.id, r.id)).map((e) => [e.id, this.cel(e.id, r.id).clone()]) : []), this.frames.splice(t + 1, 0, i);
			for (let [t, n] of s) this.cels.set(e.key(t, i.id), n);
		}, () => {
			this.frames.splice(this.frameIndex(i.id), 1);
			for (let [t] of s ?? []) this.cels.delete(e.key(t, i.id));
		}, o + 64, "frames"), i;
	}
	removeFrame(t) {
		let n = this.frameIndex(t);
		if (n < 0 || this.frames.length <= 1) return !1;
		let r = this.frames[n], i = () => this.layers.map((n) => [e.key(n.id, t), this.cels.get(e.key(n.id, t))]).filter((e) => !!e[1]), a = null;
		return this.structural("Delete frame", () => {
			a ??= i(), this.frames.splice(n, 1);
			for (let [e] of a) this.cels.delete(e);
		}, () => {
			this.frames.splice(n, 0, r);
			for (let [e, t] of a ?? []) this.cels.set(e, t);
		}, i().reduce((e, [, t]) => e + t.data.byteLength, 64), "frames"), !0;
	}
	moveFrame(e, t) {
		let n = this.frameIndex(e), r = Math.max(0, Math.min(this.frames.length - 1, t));
		if (n < 0 || n === r) return;
		let i = (e, t) => {
			let [n] = this.frames.splice(e, 1);
			this.frames.splice(t, 0, n);
		};
		this.structural("Reorder frame", () => i(n, r), () => i(r, n), 64, "frames");
	}
	setFrameDuration(e, t) {
		let n = this.frame(e);
		if (!Number.isFinite(t)) return;
		let r = Math.max(10, Math.min(1e4, Math.round(t)));
		if (!n || n.duration === r) return;
		let i = n.duration;
		this.structural("Frame duration", () => n.duration = r, () => n.duration = i, 64, "timing");
	}
	setPalette(e, t = "Edit palette") {
		this.requireCapability("palette"), this.preflight({
			label: t,
			origin: "user",
			changes: [{ kind: "palette" }]
		}), this.settle();
		let n = this.palette, r = [...e], i = () => {
			this.palette = r, this.emit({ type: "palette" });
		};
		i(), this.history.push({
			label: t,
			bytes: r.length * 4 + 64,
			changes: [{ kind: "palette" }],
			redo: i,
			undo: () => {
				this.palette = n, this.emit({ type: "palette" });
			}
		});
	}
	resize(e, t, n = "c") {
		if (W(e, t), e === this.width && t === this.height) return;
		this.requireCapability("canvasSize"), this.preflight({
			label: "Resize canvas",
			origin: "user",
			changes: [{ kind: "structure" }]
		}), this.assertBudget(this.cels.size * e * t * 4, "Resizing the canvas"), this.settle();
		let r = this.width, i = this.height, a = new Map(this.cels), [o, s] = ue(n), c = Math.round((e - r) * o), l = Math.round((t - i) * s), u = /* @__PURE__ */ new Map();
		for (let [n, r] of a) u.set(n, de(r, e, t, c, l));
		let d = (e, t, n) => {
			this.width = e, this.height = t, this.cels = new Map(n), this.emit({ type: "resize" });
		};
		d(e, t, u);
		let f = 64;
		for (let e of a.values()) f += e.data.byteLength;
		for (let e of u.values()) f += e.data.byteLength;
		this.history.push({
			label: "Resize canvas",
			bytes: f,
			changes: [{ kind: "structure" }],
			redo: () => d(e, t, u),
			undo: () => d(r, i, a)
		});
	}
	crop(e) {
		let t = v(e, this.width, this.height);
		if (t.w < 1 || t.h < 1) return;
		this.requireCapability("canvasSize"), this.preflight({
			label: "Crop",
			origin: "user",
			changes: [{ kind: "structure" }]
		}), this.settle();
		let n = this.width, r = this.height, i = new Map(this.cels), a = /* @__PURE__ */ new Map();
		for (let [e, n] of i) a.set(e, new _(t.w, t.h, n.read(t)));
		let o = (e, t, n) => {
			this.width = e, this.height = t, this.cels = new Map(n), this.emit({ type: "resize" });
		};
		o(t.w, t.h, a), this.history.push({
			label: "Crop",
			changes: [{ kind: "structure" }],
			bytes: (n * r + t.w * t.h) * 4 * i.size,
			redo: () => o(t.w, t.h, a),
			undo: () => o(n, r, i)
		});
	}
	readRect(e, t, n, r = {}) {
		let i = new Uint8ClampedArray(n.w * n.h * 4), a = this.peekCel(e, t);
		if (!a) return i;
		let o = r.committed ? [...this.openEdits].find((n) => n.layerId === e && n.frameId === t) : void 0;
		if (o) {
			let e = new _(a.width, a.height, o.original.slice());
			new Uint32Array(i.buffer).set(e.read(n));
		} else new Uint32Array(i.buffer).set(a.read(n));
		return i;
	}
	validateTargets(t) {
		Array.isArray(t) && t.length !== 0 || this.refuseWith({
			code: "invalid-input",
			message: "Name at least one cel."
		}), t.length > this.layers.length * this.frames.length && this.refuseWith({
			code: "invalid-input",
			message: "Too many cels in one change."
		});
		let n = /* @__PURE__ */ new Set();
		for (let r of t) {
			r && typeof r.layerId == "string" && typeof r.frameId == "string" || this.refuseWith({
				code: "invalid-input",
				message: "Each cel needs a layerId and a frameId."
			});
			let t = e.key(r.layerId, r.frameId);
			n.has(t) && this.refuseWith({
				code: "duplicate-address",
				message: "The same cel is named twice in one change.",
				address: {
					layerId: r.layerId,
					frameId: r.frameId
				}
			}), n.add(t);
			let i = this.writeRefusal(r.layerId, r.frameId);
			i && this.refuseWith(i);
		}
	}
	requireIdle() {
		this.history.stepping && this.refuseWith({
			code: "busy",
			message: "The editor is still applying a change. Try again after it finishes."
		});
	}
	requireHistoryRoom(e) {
		e > this.history.limitBytes && this.refuseWith({
			code: "budget",
			message: "This change is too large to keep undoable. Change fewer or smaller cels at once."
		});
	}
	translationLimits(e) {
		let t = -Infinity, n = Infinity, r = -Infinity, i = Infinity;
		for (let { layerId: a, frameId: o } of e) {
			let e = this.peekCel(a, o);
			if (!e) continue;
			let s = this.writeBounds(a, o), c = s.x + s.w - 1, l = s.y + s.h - 1, { data: u, width: d } = e;
			for (let e = s.y; e <= l; e++) {
				let a = e * d, o = s.x;
				for (; o <= c && !(u[a + o] >>> 24);) o++;
				if (o > c) continue;
				let f = c;
				for (; f > o && !(u[a + f] >>> 24);) f--;
				t = Math.max(t, s.x - o), n = Math.min(n, c - f), r = Math.max(r, s.y - e), i = Math.min(i, l - e);
			}
		}
		return {
			minX: t,
			maxX: n,
			minY: r,
			maxY: i
		};
	}
	clampNudge(e, t, n) {
		for (let { layerId: r, frameId: i } of e) {
			if (!t && !n) break;
			let e = this.peekCel(r, i);
			if (!e) continue;
			let a = this.writeBounds(r, i), { data: o, width: s } = e, c = Math.sign(t), l = Math.sign(n), u = t > 0 ? a.x + a.w - 1 : a.x, d = n > 0 ? a.y + a.h - 1 : a.y;
			horizontal: for (let e = 0; e < Math.min(Math.abs(t), a.w); e++) {
				let n = u - e * c;
				for (let r = a.y; r < a.y + a.h; r++) if (o[r * s + n] >>> 24) {
					t = e * c;
					break horizontal;
				}
			}
			vertical: for (let e = 0; e < Math.min(Math.abs(n), a.h); e++) {
				let t = (d - e * l) * s;
				for (let r = a.x; r < a.x + a.w; r++) if (o[t + r] >>> 24) {
					n = e * l;
					break vertical;
				}
			}
		}
		return [t, n];
	}
	translateCels(e, t, n, r = {}) {
		if (this.requireIdle(), Number.isSafeInteger(t) && Number.isSafeInteger(n) || this.refuseWith({
			code: "invalid-input",
			message: "Move by whole pixels."
		}), this.validateTargets(e), t === 0 && n === 0) return null;
		let i = r.label ?? "Move", a = [];
		for (let i of e) {
			let e = this.peekCel(i.layerId, i.frameId);
			if (!e) continue;
			let o = this.writeBounds(i.layerId, i.frameId), s = o.x + o.w, c = o.y + o.h, l = Math.max(o.x, o.x - t), u = Math.max(o.y, o.y - n), d = Math.min(s, s - t), f = Math.min(c, c - n), p = s, m = c, h = -1, g = -1, { data: _, width: v } = e, b = !r.allowClipping;
			for (let e = o.y; e < c; e++) {
				let t = e * v, n = o.x;
				for (; n < s && _[t + n] === 0;) n++;
				if (n === s) continue;
				let r = s - 1;
				for (; r > n && _[t + r] === 0;) r--;
				if (b && (n < l || r >= d || e < u || e >= f)) {
					let a = e < u || e >= f || l >= d;
					for (let e = n; e <= r && (!a && e >= l && e < d && (e = d), !(e > r)); e++) _[t + e] >>> 24 && this.refuseWith({
						code: "clipped",
						message: "That move would push pixels outside this part's area. Nothing was moved.",
						address: {
							layerId: i.layerId,
							frameId: i.frameId
						}
					});
				}
				n < p && (p = n), r > h && (h = r), e < m && (m = e), g = e;
			}
			if (h < p) continue;
			let x = {
				x: p,
				y: m,
				w: h - p + 1,
				h: g - m + 1
			}, S = Math.max(p, l), C = Math.max(m, u), w = Math.min(h + 1, d), T = Math.min(g + 1, f), E = S < w && C < T, D = E ? y(x, {
				x: S + t,
				y: C + n,
				w: w - S,
				h: T - C
			}) : x, O = e.read(D), k = new Uint32Array(O.length);
			if (E) for (let e = C; e < T; e++) {
				let r = e * v;
				k.set(_.subarray(r + S, r + w), (e + n - D.y) * D.w + S + t - D.x);
			}
			a.push({
				layerId: i.layerId,
				frameId: i.frameId,
				r: D,
				before: O,
				after: k
			});
		}
		if (!a.length) return null;
		let o = a.reduce((e, t) => e + t.before.byteLength * 2 + 48, 96);
		this.requireHistoryRoom(o);
		let s = a.map((e) => ({
			kind: "pixels",
			layerId: e.layerId,
			frameId: e.frameId,
			rect: { ...e.r }
		}));
		return this.preflight({
			label: i,
			origin: r.origin ?? "user",
			changes: s,
			readProposed: this.planReader(a)
		}), this.applyPatches(i, a, o, s, r.origin ?? "user");
	}
	writeCels(e, t = {}) {
		this.requireIdle(), Array.isArray(e) || this.refuseWith({
			code: "invalid-input",
			message: "Pass an array of cel writes."
		}), this.validateTargets(e);
		let n = t.label ?? "Replace pixels", r = 0;
		for (let t of e) {
			let e = {
				layerId: t.layerId,
				frameId: t.frameId
			};
			(![
				t.x,
				t.y,
				t.width,
				t.height
			].every((e) => Number.isSafeInteger(e)) || t.width < 1 || t.height < 1) && this.refuseWith({
				code: "invalid-input",
				message: "A write needs whole-number x, y, width and height (width and height at least 1).",
				address: e
			}), (t.data instanceof Uint8Array || t.data instanceof Uint8ClampedArray) && t.data.length === t.width * t.height * 4 || this.refuseWith({
				code: "invalid-input",
				message: `Pixel data must be ${t.width * t.height * 4} bytes of RGBA (width × height × 4).`,
				address: e
			});
			let n = this.writeBounds(t.layerId, t.frameId);
			(t.x < n.x || t.y < n.y || t.x + t.width > n.x + n.w || t.y + t.height > n.y + n.h) && this.refuseWith({
				code: "out-of-bounds",
				message: "That write is outside this cel's area.",
				address: e
			}), this.hasCel(t.layerId, t.frameId) || r++;
		}
		this.assertBudget(r * this.width * this.height * 4, "Writing these cels");
		let i = [];
		for (let t of e) {
			let e = {
				x: t.x,
				y: t.y,
				w: t.width,
				h: t.height
			}, n = this.peekCel(t.layerId, t.frameId), r = n ? n.read(e) : new Uint32Array(e.w * e.h), a = new Uint8Array(e.w * e.h * 4);
			a.set(t.data);
			let o = new Uint32Array(a.buffer), s = !1;
			for (let e = 0; e < o.length && !s; e++) o[e] !== r[e] && (s = !0);
			s && i.push({
				layerId: t.layerId,
				frameId: t.frameId,
				r: e,
				before: r,
				after: o
			});
		}
		if (!i.length) return null;
		let a = i.reduce((e, t) => e + t.before.byteLength * 2 + 48, 96);
		this.requireHistoryRoom(a);
		let o = i.map((e) => ({
			kind: "pixels",
			layerId: e.layerId,
			frameId: e.frameId,
			rect: { ...e.r }
		}));
		return this.preflight({
			label: n,
			origin: t.origin ?? "host",
			changes: o,
			readProposed: this.planReader(i)
		}), this.applyPatches(n, i, a, o, t.origin ?? "host");
	}
	applyPatches(t, n, r, i, a) {
		this.settle();
		let o = new Set(n.filter((e) => !this.hasCel(e.layerId, e.frameId)).map((t) => e.key(t.layerId, t.frameId))), s = (t) => {
			for (let r of n) {
				if (!this.layer(r.layerId) || !this.frame(r.frameId)) continue;
				if (t === "before" && o.has(e.key(r.layerId, r.frameId))) {
					this._dropCel(r.layerId, r.frameId);
					continue;
				}
				let n = this.cel(r.layerId, r.frameId);
				n.width === this.width && n.height === this.height && n.write(r.r, r[t]);
			}
			for (let e of n) this.emit({
				type: "pixels",
				layerId: e.layerId,
				frameId: e.frameId,
				rect: { ...e.r }
			});
		};
		s("after");
		let c = {
			label: t,
			bytes: r,
			origin: a,
			changes: i,
			undo: () => s("before"),
			redo: () => s("after")
		};
		return this.history.push(c), c;
	}
	getDraft(e) {
		return this.draftRecords.get(e);
	}
	draftEntries() {
		return [...this.draftRecords.entries()];
	}
	setDrafts(e, t = {}) {
		this.requireIdle(), e && typeof e == "object" || this.refuseWith({
			code: "invalid-input",
			message: "Pass an object of draft records."
		});
		let n = t.label ?? "Edit", r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = 64;
		for (let [t, n] of Object.entries(e)) {
			(!t || t.length > 256) && this.refuseWith({
				code: "invalid-input",
				message: "Draft keys must be 1 to 256 characters."
			});
			let e;
			try {
				e = n === void 0 ? void 0 : JSON.stringify(n);
			} catch {
				this.refuseWith({
					code: "invalid-input",
					message: `Draft "${t}" is not JSON data.`
				});
			}
			n !== void 0 && e === void 0 && this.refuseWith({
				code: "invalid-input",
				message: `Draft "${t}" is not JSON data.`
			});
			let o = this.draftRecords.get(t), s = o === void 0 ? void 0 : JSON.stringify(o);
			s !== e && (i.set(t, o), r.set(t, e === void 0 ? void 0 : G(JSON.parse(e))), a += ((s?.length ?? 0) + (e?.length ?? 0)) * 2);
		}
		if (!r.size) return null;
		this.requireHistoryRoom(a);
		let o = [{
			kind: "draft",
			keys: [...r.keys()]
		}];
		this.preflight({
			label: n,
			origin: t.origin ?? "host",
			changes: o
		}), this.settle();
		let s = (e) => {
			for (let [t, n] of e) n === void 0 ? this.draftRecords.delete(t) : this.draftRecords.set(t, n);
			this.emit({
				type: "draft",
				keys: [...e.keys()]
			});
		};
		s(r);
		let c = {
			label: n,
			bytes: a,
			origin: t.origin ?? "host",
			changes: o,
			undo: () => s(i),
			redo: () => s(r)
		};
		return this.history.push(c), c;
	}
	batch(e, t) {
		this.history.group(e, t);
	}
	_setCel(t, n, r) {
		this.cels.set(e.key(t, n), r);
	}
	_celEntries() {
		return this.cels.entries();
	}
	_restore(e, t) {
		this.layers = e, this.frames = t, this.cels.clear();
	}
	static newId(e) {
		return B(e);
	}
	uniqueLayerName() {
		let e = this.layers.length + 1;
		for (; this.layers.some((t) => t.name === `Layer ${e}`);) e++;
		return `Layer ${e}`;
	}
}, le = 32, U = class {
	doc;
	layerId;
	frameId;
	label;
	buffer;
	before;
	tilesX;
	tiles = /* @__PURE__ */ new Set();
	bounds = null;
	stagedPaint = null;
	done = !1;
	rejected = !1;
	limit;
	origin = "user";
	createdCel;
	constructor(e, t, n, r) {
		this.doc = e, this.layerId = t, this.frameId = n, this.label = r;
		let i = e.writeRefusal(t, n);
		i && e.refuseWith(i), this.createdCel = !e.hasCel(t, n), this.buffer = e.cel(t, n), this.before = this.buffer.data.slice();
		let a = e.writeBounds(t, n);
		this.limit = a.x === 0 && a.y === 0 && a.w === this.buffer.width && a.h === this.buffer.height ? null : a, this.tilesX = Math.ceil(this.buffer.width / 32), e._trackEdit(this, !0);
	}
	get dirtyRect() {
		return this.bounds;
	}
	get commitRefused() {
		return this.rejected;
	}
	get original() {
		return this.before;
	}
	touch(e) {
		let t = v(e, this.buffer.width, this.buffer.height);
		if (t.w < 1 || t.h < 1) return;
		let n = this.limit;
		if (n) {
			let e = this.buffer.width, r = this.buffer.data;
			for (let i = t.y; i < t.y + t.h; i++) {
				let a = i >= n.y && i < n.y + n.h;
				for (let o = t.x; o < t.x + t.w; o++) {
					if (a && o >= n.x && o < n.x + n.w) continue;
					let t = i * e + o;
					r[t] = this.before[t];
				}
			}
			let i = t;
			if (t = v({
				x: Math.max(i.x, n.x),
				y: Math.max(i.y, n.y),
				w: Math.min(i.x + i.w, n.x + n.w) - Math.max(i.x, n.x),
				h: Math.min(i.y + i.h, n.y + n.h) - Math.max(i.y, n.y)
			}, this.buffer.width, this.buffer.height), t.w < 1 || t.h < 1) {
				this.stagedPaint || this.emitPixels(i);
				return;
			}
		}
		let r = Math.floor(t.x / 32), i = Math.floor(t.y / 32), a = Math.floor((t.x + t.w - 1) / 32), o = Math.floor((t.y + t.h - 1) / 32);
		for (let e = i; e <= o; e++) for (let t = r; t <= a; t++) this.tiles.add(e * this.tilesX + t);
		this.bounds = y(this.bounds, t), this.emitPixels(t);
	}
	emitPixels(e) {
		this.stagedPaint ? this.stagedPaint.rect = y(this.stagedPaint.rect, e) : this.doc.emit({
			type: "pixels",
			layerId: this.layerId,
			frameId: this.frameId,
			rect: e
		});
	}
	previewPaint(e) {
		let { doc: t, layerId: n, frameId: r } = this;
		if (!t.host?.policy.previewPaint) return e(), null;
		let i = t.writeBounds(n, r), a = this.buffer.read(i), o = this.bounds, s = new Set(this.tiles), c = { rect: null };
		this.stagedPaint = c;
		let l = !1;
		try {
			e();
			let n = c.rect;
			if (n) {
				let e = t.checkPolicy("previewPaint", this.pixelProposal(n));
				if (e) return e;
			}
			l = !0;
		} finally {
			this.stagedPaint = null, l || (this.buffer.write(i, a), this.bounds = o, this.tiles = s);
		}
		return c.rect && this.emitPixels(c.rect), null;
	}
	pixelProposal(e) {
		let { doc: t, layerId: n, frameId: r } = this;
		return {
			label: this.label,
			origin: this.origin,
			changes: [{
				kind: "pixels",
				layerId: n,
				frameId: r,
				rect: { ...e }
			}],
			readProposed: (e) => e?.layerId === n && e?.frameId === r ? t.proposedRect(n, r) : void 0
		};
	}
	tileRect(e) {
		return v({
			x: e % this.tilesX * 32,
			y: Math.floor(e / this.tilesX) * 32,
			w: 32,
			h: 32
		}, this.buffer.width, this.buffer.height);
	}
	restore() {
		if (!this.bounds) return;
		let e = this.buffer.width;
		for (let t of this.tiles) {
			let n = this.tileRect(t);
			for (let t = n.y; t < n.y + n.h; t++) {
				let r = t * e + n.x;
				this.buffer.data.set(this.before.subarray(r, r + n.w), r);
			}
		}
		this.emitPixels(this.bounds), this.tiles.clear(), this.bounds = null;
	}
	commit() {
		if (this.done) return !1;
		if (this.done = !0, this.doc._trackEdit(this, !1), !this.bounds) return this.releaseIfFresh(), !1;
		let e = this.buffer.width, t = this.buffer.height, r = [], i = null;
		for (let t of this.tiles) {
			let n = this.tileRect(t), a = new Uint32Array(n.w * n.h);
			for (let t = 0; t < n.h; t++) {
				let r = (n.y + t) * e + n.x;
				a.set(this.before.subarray(r, r + n.w), t * n.w);
			}
			let o = this.buffer.read(n), s = !1;
			for (let e = 0; e < o.length; e++) if (o[e] !== a[e]) {
				s = !0;
				break;
			}
			s && (r.push({
				r: n,
				before: a,
				after: o
			}), i = y(i, n));
		}
		if (!r.length || !i) return this.releaseIfFresh(), !1;
		let { doc: a, layerId: o, frameId: s } = this, c = i, l = this.pixelProposal(c);
		try {
			let e = a.writeRefusal(o, s);
			e && a.refuseWith(e), a.preflight(l);
		} catch (e) {
			for (let e of r) this.buffer.write(e.r, e.before);
			if (this.releaseIfFresh(), a.emit({
				type: "pixels",
				layerId: o,
				frameId: s,
				rect: c
			}), e instanceof n) return this.rejected = !0, !1;
			throw e;
		}
		let u = this.createdCel, d = (n) => {
			if (!a.layer(o) || !a.frame(s)) return;
			if (n === "before" && u) {
				a._dropCel(o, s), a.emit({
					type: "pixels",
					layerId: o,
					frameId: s,
					rect: c
				});
				return;
			}
			let i = a.cel(o, s);
			if (i.width === e && i.height === t) {
				for (let e of r) i.write(e.r, e[n]);
				a.emit({
					type: "pixels",
					layerId: o,
					frameId: s,
					rect: c
				});
			}
		};
		return a.history.push({
			label: this.label,
			origin: this.origin,
			changes: l.changes,
			bytes: r.reduce((e, t) => e + t.before.byteLength * 2 + 48, 96),
			undo: () => d("before"),
			redo: () => d("after")
		}), !0;
	}
	cancel() {
		this.done || (this.restore(), this.done = !0, this.doc._trackEdit(this, !1), this.releaseIfFresh());
	}
	releaseIfFresh() {
		this.createdCel && this.doc.peekCel(this.layerId, this.frameId) === this.buffer && this.buffer.isEmpty() && this.doc._dropCel(this.layerId, this.frameId);
	}
};
function W(e, t) {
	if (!Number.isInteger(e) || !Number.isInteger(t) || e < 1 || t < 1 || e > 4096 || t > 4096) throw RangeError(`Canvas size must be whole numbers between 1 and ${V}.`);
}
function ue(e) {
	return [e.includes("w") ? 0 : e.includes("e") ? 1 : .5, e.startsWith("n") ? 0 : e.startsWith("s") ? 1 : .5];
}
function de(e, t, n, r, i) {
	let a = new _(t, n);
	for (let o = 0; o < e.height; o++) {
		let s = o + i;
		if (!(s < 0 || s >= n)) for (let n = 0; n < e.width; n++) {
			let i = n + r;
			i < 0 || i >= t || (a.data[s * t + i] = e.data[o * e.width + n]);
		}
	}
	return a;
}
function G(e) {
	if (e && typeof e == "object") {
		for (let t of Object.keys(e)) G(e[t]);
		Object.freeze(e);
	}
	return e;
}
// src/core/selection.ts
var fe = class e {
	width;
	height;
	mask;
	bounds;
	constructor(e, t, n, r) {
		this.width = e, this.height = t, this.mask = n, this.bounds = r;
	}
	static rect(t, n, r) {
		let i = v(r, t, n);
		if (i.w < 1 || i.h < 1) return null;
		let a = new Uint8Array(t * n);
		for (let e = i.y; e < i.y + i.h; e++) a.fill(1, e * t + i.x, e * t + i.x + i.w);
		return new e(t, n, a, i);
	}
	static all(t, n) {
		return e.rect(t, n, {
			x: 0,
			y: 0,
			w: t,
			h: n
		});
	}
	static wand(t, n, r, i = !1) {
		if (!t.inBounds(n, r)) return null;
		let a = t.clone(), o = a.get(n, r), s = o === 1 ? 2 : 1, c = D(a, n, r, s, { global: i });
		if (!c) return null;
		let l = new Uint8Array(t.width * t.height);
		for (let e = 0; e < l.length; e++) a.data[e] === s && t.data[e] === o && (l[e] = 1);
		return new e(t.width, t.height, l, c);
	}
	contains(e, t) {
		return e >= 0 && t >= 0 && e < this.width && t < this.height && this.mask[t * this.width + e] === 1;
	}
	invert() {
		let t = new Uint8Array(this.mask.length);
		for (let e = 0; e < t.length; e++) t[e] = +!this.mask[e];
		return e.fromMask(this.width, this.height, t);
	}
	static fromMask(t, n, r) {
		let i = t, a = n, o = -1, s = -1;
		for (let e = 0; e < n; e++) for (let n = 0; n < t; n++) r[e * t + n] && (n < i && (i = n), n > o && (o = n), e < a && (a = e), e > s && (s = e));
		return o < 0 ? null : new e(t, n, r, {
			x: i,
			y: a,
			w: o - i + 1,
			h: s - a + 1
		});
	}
	extract(e) {
		let t = this.bounds, n = new _(t.w, t.h);
		for (let r = 0; r < t.h; r++) for (let i = 0; i < t.w; i++) {
			let a = (t.y + r) * this.width + t.x + i;
			this.mask[a] && (n.data[r * t.w + i] = e.data[a]);
		}
		return n;
	}
	edges() {
		let e = [], { width: t, height: n, mask: r, bounds: i } = this, a = (e, i) => e >= 0 && i >= 0 && e < t && i < n && r[i * t + e] === 1;
		for (let t = i.y; t <= i.y + i.h; t++) for (let n = i.x; n <= i.x + i.w; n++) {
			let r = a(n, t);
			r !== a(n, t - 1) && e.push([
				n,
				t,
				n + 1,
				t
			]), r !== a(n - 1, t) && e.push([
				n,
				t,
				n,
				t + 1
			]);
		}
		return e;
	}
};
function pe(e) {
	let t = new _(e.width, e.height);
	for (let n = 0; n < e.height; n++) for (let r = 0; r < e.width; r++) t.data[n * e.width + (e.width - 1 - r)] = e.data[n * e.width + r];
	return t;
}
function me(e) {
	let t = new _(e.width, e.height);
	for (let n = 0; n < e.height; n++) t.data.set(e.data.subarray(n * e.width, (n + 1) * e.width), (e.height - 1 - n) * e.width);
	return t;
}
function he(e) {
	let t = new _(e.height, e.width);
	for (let n = 0; n < e.height; n++) for (let r = 0; r < e.width; r++) t.data[r * e.height + (e.height - 1 - n)] = e.data[n * e.width + r];
	return t;
}
function K(e, t, n) {
	let r = new _(t, n);
	for (let i = 0; i < n; i++) {
		let a = Math.min(e.height - 1, Math.floor(i * e.height / n));
		for (let n = 0; n < t; n++) {
			let o = Math.min(e.width - 1, Math.floor(n * e.width / t));
			r.data[i * t + n] = e.data[a * e.width + o];
		}
	}
	return r;
}
// src/core/project.ts
var q = "pixel-editor-project", ge = 1, _e = "application/json", ve = ".pxproj";
async function J(e) {
	let t = [], n = new Set(e.layers.map((e) => e.id)), r = new Set(e.frames.map((e) => e.id));
	for (let [i, a] of e._celEntries()) {
		let [e, o] = i.split("/");
		if (!n.has(e) || !r.has(o) || a.isEmpty()) continue;
		let s = new Uint8Array(a.data.buffer, a.data.byteOffset, a.data.byteLength), c = await Se(s);
		t.push({
			layer: e,
			frame: o,
			encoding: c ? "deflate-raw+base64" : "base64",
			data: we(c ?? s)
		});
	}
	return {
		format: q,
		version: 1,
		width: e.width,
		height: e.height,
		palette: e.palette.map(d),
		layers: e.layers.map(({ id: e, name: t, visible: n, locked: r, opacity: i, alphaLocked: a }) => ({
			id: e,
			name: t,
			visible: n,
			locked: r,
			opacity: i,
			...a ? { alphaLocked: !0 } : {}
		})),
		frames: e.frames.map(({ id: e, duration: t }) => ({
			id: e,
			duration: t
		})),
		cels: t
	};
}
async function ye(e) {
	return JSON.stringify(await J(e));
}
function Y(e) {
	return typeof e == "object" && !!e && e.format === "pixel-editor-project";
}
var X = {
	maxChars: 536870912,
	maxLayers: 256,
	maxFrames: 4096,
	maxDecodedBytes: 536870912
}, Z = (t) => {
	throw new e(t);
};
async function be(t, n = {}) {
	let r = t;
	if (typeof t == "string" && t.length > X.maxChars && Z("This project file is too large to open."), typeof t == "string") try {
		r = JSON.parse(t);
	} catch {
		throw new e("This file is not a valid project (it is not JSON).");
	}
	Y(r) || Z("This file is not a project created by this editor.");
	let i = r;
	(typeof i.version != "number" || !Number.isInteger(i.version) || i.version < 1) && Z("This project file has no valid format version."), i.version > 1 && Z(`This project was saved by a newer version (format ${i.version}). Update the editor to open it.`);
	let { width: a, height: o } = i;
	(!Number.isInteger(a) || !Number.isInteger(o) || a < 1 || o < 1 || a > 4096 || o > 4096) && Z(`The project size must be between 1 and ${V} pixels on each side.`), Array.isArray(i.layers) && i.layers.length && Array.isArray(i.frames) && i.frames.length || Z("The project has no layers or frames."), i.layers.length > X.maxLayers && Z(`The project has more than ${X.maxLayers} layers.`), i.frames.length > X.maxFrames && Z(`The project has more than ${X.maxFrames} frames.`);
	let s = Array.isArray(i.cels) ? i.cels : [], c = a * o * 4;
	s.length * c > X.maxDecodedBytes && Z(`This project needs ${Math.round(s.length * c / 1048576)} MB of pixel memory, more than this editor allows (${Math.round(X.maxDecodedBytes / 1048576)} MB).`);
	let l = /* @__PURE__ */ new Map(), u = /* @__PURE__ */ new Map(), d = i.layers.map((e) => {
		let t = H.newId("l"), n = String(e?.id);
		return l.has(n) || l.set(n, t), {
			id: t,
			name: (typeof e?.name == "string" && e.name ? e.name : "Layer").slice(0, 200),
			visible: e?.visible !== !1,
			locked: !!e?.locked,
			opacity: xe(Number(e?.opacity ?? 1)),
			...e?.alphaLocked ? { alphaLocked: !0 } : {}
		};
	}), p = i.frames.map((e) => {
		let t = H.newId("f"), n = String(e?.id);
		return u.has(n) || u.set(n, t), {
			id: t,
			duration: Math.min(1e4, Math.max(10, Math.round(Number(e?.duration)) || 100))
		};
	}), m = new H({
		width: a,
		height: o,
		palette: (Array.isArray(i.palette) ? i.palette : []).slice(0, 4096).map((e) => f(String(e))).filter((e) => e !== null),
		history: n.history
	});
	m._restore(d, p);
	let h = /* @__PURE__ */ new Set();
	for (let e of s) {
		let t = l.get(String(e?.layer)), n = u.get(String(e?.frame));
		if (!t || !n) continue;
		let r = `${t}/${n}`;
		h.has(r) && Z("The project lists the same cel twice."), h.add(r), e.encoding !== "base64" && e.encoding !== "deflate-raw+base64" && Z("A cel in this project uses an unknown encoding."), typeof e.data != "string" && Z("A cel in this project is damaged (missing data).");
		let i = Te(e.data);
		e.encoding === "deflate-raw+base64" && (i = await Ce(i, c)), i.length !== c && Z("A cel in this project is damaged (unexpected size)."), m._setCel(t, n, new _(a, o, new Uint32Array(i.buffer, i.byteOffset, a * o).slice()));
	}
	return m.history.clear(), m;
}
var xe = (e) => Number.isFinite(e) ? Math.min(1, Math.max(0, e)) : 1;
async function Q(t, n, r = Infinity) {
	let i = n.writable.getWriter(), a = i.write(t).then(() => i.close()).catch(() => {}), o = [], s = n.readable.getReader(), c = 0;
	for (;;) {
		let { done: t, value: n } = await s.read();
		if (t) break;
		if (c += n.length, c > r) throw await s.cancel().catch(() => {}), await a, new e("A cel in this project is damaged (it expands beyond its size).");
		o.push(n);
	}
	let l = new Uint8Array(o.reduce((e, t) => e + t.length, 0)), u = 0;
	for (let e of o) l.set(e, u), u += e.length;
	return l;
}
async function Se(e) {
	return typeof CompressionStream > "u" ? null : Q(e, new CompressionStream("deflate-raw"));
}
async function Ce(t, n) {
	if (typeof DecompressionStream > "u") throw new e("This browser cannot decompress project data.");
	try {
		return await Q(t, new DecompressionStream("deflate-raw"), n);
	} catch (t) {
		throw t instanceof e ? t : new e("A cel in this project is damaged (could not decompress).");
	}
}
function we(e) {
	let t = "", n = 32768;
	for (let r = 0; r < e.length; r += n) t += String.fromCharCode(...e.subarray(r, r + n));
	return btoa(t);
}
function Te(t) {
	let n;
	try {
		n = atob(t);
	} catch {
		throw new e("A cel in this project is damaged (invalid base64).");
	}
	let r = new Uint8Array(n.length);
	for (let e = 0; e < n.length; e++) r[e] = n.charCodeAt(e);
	return r;
}
// src/core/gif.ts
function $(e, t, n, r = {}) {
	if (!n.length) throw Error("GIF needs at least one frame");
	let i = Math.max(1, Math.floor(r.scale ?? 1)), a = e * i, o = t * i;
	if (a > 65535 || o > 65535) throw RangeError("GIF dimensions exceed 65535");
	let s = (e) => e >>> 24 >= 128, c = /* @__PURE__ */ new Set(), l = !1;
	for (let e of n) for (let t = 0; t < e.data.length; t++) {
		let n = e.data[t];
		s(n) ? c.add(n & 16777215) : l = !0;
	}
	let u = l ? 255 : 256, d = [...c], f;
	if (d.length <= u) {
		let e = /* @__PURE__ */ new Map(), t = +!!l;
		d.forEach((n, r) => e.set(n, r + t)), f = (t) => e.get(t);
	} else {
		d = Oe(d, u);
		let e = /* @__PURE__ */ new Map(), t = +!!l;
		f = (n) => {
			let r = e.get(n);
			return r === void 0 && (r = ke(d, n) + t, e.set(n, r)), r;
		};
	}
	let p = +!!l + d.length, m = 1;
	for (; 1 << m < Math.max(2, p);) m++;
	let h = 1 << m, g = new De();
	g.str("GIF89a"), g.u16(a), g.u16(o), g.u8(240 | m - 1), g.u8(0), g.u8(0);
	let _ = new Uint8Array(h * 3);
	d.forEach((e, t) => {
		let n = (t + +!!l) * 3;
		_[n] = e & 255, _[n + 1] = e >>> 8 & 255, _[n + 2] = e >>> 16 & 255;
	}), g.bytes(_), n.length > 1 && (g.bytes([
		33,
		255,
		11
	]), g.str("NETSCAPE2.0"), g.bytes([3, 1]), g.u16(r.loop ?? 0), g.u8(0));
	let v = Math.max(2, m), y = new Uint8Array(a * o);
	for (let t of n) {
		g.bytes([
			33,
			249,
			4,
			8 | !!l
		]), g.u16(Math.max(2, Math.round(t.duration / 10))), g.u8(0), g.u8(0), g.u8(44), g.u16(0), g.u16(0), g.u16(a), g.u16(o), g.u8(0);
		for (let n = 0; n < o; n++) {
			let r = n / i | 0;
			for (let o = 0; o < a; o++) {
				let c = t.data[r * e + (o / i | 0)];
				y[n * a + o] = s(c) ? f(c & 16777215) : 0;
			}
		}
		g.u8(v), Ee(y, v, g);
	}
	return g.u8(59), g.result();
}
function Ee(e, t, n) {
	let r = 1 << t, i = r + 1, a = t + 1, o = (1 << a) - 1, s = i + 1, c = !1, l = /* @__PURE__ */ new Map(), u = /* @__PURE__ */ new Uint8Array(255), d = 0, f = 0, p = 0, m = (e) => {
		u[d++] = e, d === 255 && (n.u8(255), n.bytes(u), d = 0);
	}, h = (e) => {
		for (f |= e << p, p += a; p >= 8;) m(f & 255), f >>>= 8, p -= 8;
		c ? (a = t + 1, o = (1 << a) - 1, c = !1) : s > o && (a++, o = a === 12 ? 4096 : (1 << a) - 1);
	};
	h(r);
	let g = e[0];
	for (let t = 1; t < e.length; t++) {
		let n = e[t], a = g * 256 + n, o = l.get(a);
		o === void 0 ? (h(g), g = n, s < 4096 ? l.set(a, s++) : (l.clear(), s = i + 1, c = !0, h(r))) : g = o;
	}
	h(g), h(i), p > 0 && m(f & 255), d && (n.u8(d), n.bytes(u.subarray(0, d))), n.u8(0);
}
var De = class {
	buf = /* @__PURE__ */ new Uint8Array(4096);
	len = 0;
	ensure(e) {
		if (this.len + e <= this.buf.length) return;
		let t = this.buf.length * 2;
		for (; t < this.len + e;) t *= 2;
		let n = new Uint8Array(t);
		n.set(this.buf.subarray(0, this.len)), this.buf = n;
	}
	u8(e) {
		this.ensure(1), this.buf[this.len++] = e & 255;
	}
	u16(e) {
		this.u8(e), this.u8(e >>> 8);
	}
	str(e) {
		for (let t = 0; t < e.length; t++) this.u8(e.charCodeAt(t));
	}
	bytes(e) {
		this.ensure(e.length), this.buf.set(e, this.len), this.len += e.length;
	}
	result() {
		return this.buf.slice(0, this.len);
	}
};
function Oe(e, t) {
	let n = (e, t) => e >>> t * 8 & 255, r = (e) => {
		let t = 0, r = -1;
		for (let i = 0; i < 3; i++) {
			let a = 255, o = 0;
			for (let t of e) {
				let e = n(t, i);
				e < a && (a = e), e > o && (o = e);
			}
			o - a > r && (r = o - a, t = i);
		}
		return {
			channel: t,
			size: r
		};
	}, i = [e];
	for (; i.length < t;) {
		let e = -1, t = 0;
		if (i.forEach((n, i) => {
			if (n.length < 2) return;
			let { size: a } = r(n);
			a > t && (t = a, e = i);
		}), e < 0) break;
		let a = i[e], { channel: o } = r(a);
		a.sort((e, t) => n(e, o) - n(t, o));
		let s = a.length >> 1;
		i = [
			...i.slice(0, e),
			a.slice(0, s),
			a.slice(s),
			...i.slice(e + 1)
		];
	}
	return i.map((e) => {
		let t = 0, n = 0, r = 0;
		for (let i of e) t += i & 255, n += i >>> 8 & 255, r += i >>> 16 & 255;
		let i = e.length;
		return Math.round(t / i) | Math.round(n / i) << 8 | Math.round(r / i) << 16;
	});
}
function ke(e, t) {
	let n = 0, r = Infinity, i = t & 255, a = t >>> 8 & 255, o = t >>> 16 & 255;
	for (let t = 0; t < e.length; t++) {
		let s = e[t], c = i - (s & 255), l = a - (s >>> 8 & 255), u = o - (s >>> 16 & 255), d = c * c * 2 + l * l * 4 + u * u * 3;
		d < r && (r = d, n = t);
	}
	return n;
}
// src/core/export.ts
function Ae(e, t, n = 1) {
	let r = e.composite(t);
	return n > 1 ? K(r, r.width * n, r.height * n) : r;
}
var je = 16384, Me = 67108864;
function Ne(e, t) {
	let n = e.frames.length;
	return t === void 0 ? e.width * n <= 16384 && e.width * n * e.height <= 67108864 ? n : Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * e.height / e.width)))) : Math.max(1, Math.min(n, t));
}
function Pe(e, t = {}) {
	let n = e.frames.length, r = Ne(e, t.columns), i = Math.ceil(n / r), a = Math.max(1, Math.floor(t.scale ?? 1)), o = e.width * a, s = e.height * a, c = new _(o * r, s * i);
	return e.frames.forEach((t, n) => {
		let i = Ae(e, t.id, a);
		c.write({
			x: n % r * o,
			y: Math.floor(n / r) * s,
			w: o,
			h: s
		}, i.data);
	}), {
		image: c,
		layout: {
			columns: r,
			rows: i,
			frameWidth: o,
			frameHeight: s
		}
	};
}
function Fe(e, t = {}) {
	let n = e.frames.map((t) => ({
		data: e.composite(t.id).data,
		duration: t.duration
	}));
	return $(e.width, e.height, n, t);
}
export { k as ALL_CAPABILITIES, j as CAPABILITY_LABEL, U as CelEdit, re as DEFAULT_BACKGROUND, ne as DEFAULT_FOREGROUND, ce as DEFAULT_MAX_LIVE_BYTES, R as DEFAULT_PALETTE, L as History, F as HistoryBusyError, je as MAX_EXPORT_AXIS, Me as MAX_EXPORT_PIXELS, V as MAX_SIZE, t as MemoryBudgetError, le as PATCH_TILE, A as PRESET_CAPABILITIES, ve as PROJECT_EXTENSION, q as PROJECT_FORMAT, X as PROJECT_LIMITS, _e as PROJECT_MIME, ge as PROJECT_VERSION, _ as PixelBuffer, H as PixelDocument, e as ProjectFormatError, fe as Selection, r as TRANSPARENT, c as alpha, g as assertLittleEndian, p as blendOver, s as blue, E as brushFootprint, v as clipRect, oe as collectColors, z as dedupe, be as deserializeProject, Fe as documentToGif, T as ellipse, $ as encodeGif, ee as fixedStructure, Ae as flattenFrame, pe as flipHorizontal, me as flipVertical, D as floodFill, h as fromHsv, o as green, O as isLCorner, Y as isProjectFile, x as line, S as linePoints, Oe as medianCut, ae as paletteToHexText, f as parseHex, ie as parsePaletteText, P as policyVerdict, ye as projectToJSON, b as rectFromPoints, w as rectangle, a as red, N as refuse, M as refusedError, i as rgba, he as rotateClockwise, K as scaleNearest, J as serializeProject, Ne as sheetColumns, C as snapLine, Pe as spritesheet, d as toHex, m as toHsv, y as unionRect, l as withAlpha };
