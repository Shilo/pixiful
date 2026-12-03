import { ALL_CAPABILITIES as e, DEFAULT_PALETTE as t, MAX_SIZE as n, PixelDocument as r, parseHex as i, refusedError as a } from "../core.js";
import { r as o, t as s } from "./errors-8wZlDw_q.js";
// src/host/controller.ts
var c = /* @__PURE__ */ new WeakMap(), l = /* @__PURE__ */ new WeakMap(), u = /* @__PURE__ */ new WeakMap(), d = 256, f = 256, p = 8, m = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/, h = 256, g = 4096;
function _(e) {
	let t = Object.freeze({ sessionId: e.sessionId });
	return c.set(t, e), t;
}
var v = (e, t) => ({
	code: "invalid-input",
	message: e,
	...t ? { address: t } : {}
}), y = class {
	host;
	listeners = /* @__PURE__ */ new Set();
	queue = [];
	flushing = !1;
	disposers = [];
	overlayDisposers = /* @__PURE__ */ new Set();
	overlaySeq = 0;
	interaction = null;
	hasChrome = !1;
	display = null;
	applying = !1;
	lastTarget = "";
	disposed = !1;
	constructor(e) {
		this.host = e;
		let t = e.editor;
		this.bindDocument(t.doc);
		let n = (e) => this.disposers.push(e);
		n(t.events.on("document", (n) => {
			this.cancelGesture("document"), this.display?.editable && (e.viewport.cancelRasterGesture(), this.display = null, t.displayReadOnly = null, t.displayReflection = null, e.viewport.setDisplay(null)), this.bindDocument(n), this.emit({
				type: "document",
				sessionId: n.sessionId
			}), this.emitTargetIfChanged();
		})), n(t.events.on("pixels", ({ frameId: e, layerId: n, rect: r }) => {
			this.applying || t.doc.history.busy || r === null || this.emit({
				type: "preview",
				frameId: e,
				layerId: n ?? null
			});
		})), n(t.events.on("state", () => this.emitTargetIfChanged())), n(t.events.on("frame", () => this.emitTargetIfChanged())), n(t.events.on("display", () => {
			t.playing && this.cancelGesture("playback"), this.emit({
				type: "playback",
				playing: t.playing,
				displayFrameId: t.displayFrameId,
				occurrence: t.playOccurrence
			});
		}));
		let r = "null|null";
		n(t.events.on("clip", () => {
			let e = t.activeClip?.key ?? null, n = `${e}|${t.activeOccurrence}`;
			n !== r && (r = n, this.emit({
				type: "clip",
				key: e,
				occurrence: t.activeOccurrence
			}));
		})), n(t.events.on("refused", (e) => this.emit({
			type: "refused",
			reason: e
		}))), n(t.events.on("saverequest", () => this.emit({ type: "save-requested" }))), n(t.events.on("dirty", (e) => this.emit({
			type: "dirty",
			dirty: e
		}))), n(t.events.on("hosttool", (e) => {
			e === null && this.interaction && (this.interaction = null, this.host.viewport.setInteraction(null, "tool-change")), this.emit({
				type: "tool",
				tool: t.tool,
				hostTool: t.hostTool
			});
		}));
		let i = t.tool, a = t.onionSkin;
		n(t.events.on("state", () => {
			t.tool !== i && (i = t.tool, this.emit({
				type: "tool",
				tool: t.tool,
				hostTool: t.hostTool
			})), t.onionSkin !== a && (a = t.onionSkin, this.emit({
				type: "onion-skin",
				on: t.onionSkin
			}));
		}));
		let o = e.viewport.onViewChange;
		if (e.viewport.onViewChange = () => {
			o?.(), this.emit({ type: "view" });
		}, this.disposers.push(() => e.viewport.onViewChange = o), e.viewport.onHostError = (e) => x(e), typeof window < "u") {
			let e = () => this.cancelGesture("blur");
			window.addEventListener("blur", e), this.disposers.push(() => window.removeEventListener("blur", e));
		}
		this.lastTarget = this.targetKey();
	}
	get active() {
		return !this.disposed;
	}
	live() {
		if (this.disposed) throw new DOMException("This editor was removed. Get a new controller with `await editor.getController()`.", "InvalidStateError");
	}
	dispose() {
		if (this.disposed) return;
		this.cancelGesture("teardown"), this.host.setHostSaveState("idle"), this.hostToolsSet && this.host.setHostTools([]), this.hasChrome && this.host.setHostChrome(null, () => !1), this.interaction = null;
		for (let e of [...this.overlayDisposers]) e();
		this.overlayDisposers.clear();
		let e = this.host.editor;
		e.displayReadOnly = null, e.displayReflection = null;
		let t = e.doc;
		t.history.onTransition === this.onTransition && (t.history.onTransition = null);
		for (let e of this.disposers) e();
		this.disposers = [], this.disposed = !0;
		let n = [...this.listeners];
		this.listeners.clear(), this.queue = [];
		for (let e of n) try {
			e({ type: "disposed" });
		} catch (e) {
			x(e);
		}
	}
	bindDocument(e) {
		e.history.onTransition = this.onTransition, u.has(e) || u.set(e, {
			captures: 0,
			acked: 0
		});
	}
	onTransition = (e) => {
		let t = this.host.editor.doc, n = e.kind === "push" ? e.command.origin ?? "user" : e.kind;
		this.display && this.host.viewport.invalidate(null), this.emit({
			type: "commit",
			origin: n,
			label: e.command.label,
			changes: (e.command.changes ?? []).map((e) => ({ ...e })),
			token: this.token(),
			sequence: t.history.sequence,
			dirty: this.host.editor.dirty
		});
	};
	load(e) {
		this.live();
		let c = this.host.editor;
		if (this.applying || c.doc.mutating) throw a({
			code: "busy",
			message: "load() cannot run while a change is being checked or applied."
		});
		let l = (e) => {
			throw a(e);
		};
		e && typeof e == "object" || l(v("Pass a session description."));
		let { width: u, height: f } = e;
		[u, f].every((e) => Number.isInteger(e) && e >= 1 && e <= 4096) || l(v(`Width and height must be whole numbers from 1 to ${n}.`));
		let p = (e, t, n) => {
			(!Array.isArray(e) || e.length < 1) && l(v(`Give at least one ${t}.`));
			let r = e;
			r.length > n && l(v(`At most ${n} ${t}s.`));
			let i = r.map((e) => e?.key), a = /* @__PURE__ */ new Set();
			for (let e of i) (typeof e != "string" || e.length < 1 || e.length > d) && l(v(`Every ${t} needs a key of 1 to ${d} characters.`)), a.has(e) && l({
				code: "duplicate-address",
				message: `The ${t} key "${String(e)}" is used twice.`
			}), a.add(e);
			return i;
		}, m = p(e.layers, "layer", h), _ = p(e.frames, "frame", g), y = e.layers.map((e) => (e.opacity !== void 0 && !(typeof e.opacity == "number" && e.opacity >= 0 && e.opacity <= 1) && l(v(`Layer "${e.key}" opacity must be from 0 to 1.`)), {
			id: r.newId("l"),
			name: typeof e.name == "string" && e.name ? e.name.slice(0, 200) : e.key,
			visible: e.visible !== !1,
			locked: !1,
			opacity: e.opacity ?? 1
		})), b = e.frames.map((e) => {
			let t = e.duration ?? 100;
			return (!Number.isInteger(t) || t < 10 || t > 1e4) && l(v(`Frame "${e.key}" duration must be a whole number of milliseconds from 10 to 10000.`)), {
				id: r.newId("f"),
				duration: t
			};
		}), x = new Map(m.map((e, t) => [e, y[t].id])), S = new Map(_.map((e, t) => [e, b[t].id])), C = e.cels ?? [];
		Array.isArray(C) || l(v("`cels` must be an array."));
		let w = /* @__PURE__ */ new Set();
		for (let e of C) {
			let t = x.get(e?.layer), n = S.get(e?.frame);
			t && n || l({
				code: "unknown-address",
				message: `Cel ${String(e?.layer)} / ${String(e?.frame)} names an unknown layer or frame key.`
			});
			let r = {
				layerId: t,
				frameId: n
			}, i = `${t}/${n}`;
			w.has(i) && l({
				code: "duplicate-address",
				message: `Cel ${e.layer} / ${e.frame} is given twice.`,
				address: r
			}), w.add(i);
			let a = e.x ?? 0, o = e.y ?? 0;
			(![
				a,
				o,
				e.width,
				e.height
			].every((e) => Number.isInteger(e)) || e.width < 1 || e.height < 1) && l(v(`Cel ${e.layer} / ${e.frame} needs whole-number x, y, width and height.`, r)), (a < 0 || o < 0 || a + e.width > u || o + e.height > f) && l({
				code: "out-of-bounds",
				message: `Cel ${e.layer} / ${e.frame} does not fit in the ${u}×${f} document.`,
				address: r
			}), e.data === void 0 || (e.data instanceof Uint8Array || e.data instanceof Uint8ClampedArray) && e.data.length === e.width * e.height * 4 || l(v(`Cel ${e.layer} / ${e.frame} data must be ${e.width * e.height * 4} bytes of RGBA.`, r));
		}
		let T = c.doc.palette;
		e.palette !== void 0 && (Array.isArray(e.palette) || l(v("`palette` must be an array of hex colours.")), T = e.palette.map((e) => {
			let t = i(e);
			return t === null && l(v(`"${String(e)}" is not a hex colour.`)), t;
		}), T.length || (T = t));
		let E = C.filter((e) => e.data).length, D = new r({
			width: u,
			height: f,
			palette: T,
			history: this.host.historyOptions()
		});
		E * u * f * 4 > D.maxLiveBytes && l({
			code: "budget",
			message: new o(`These cels need more than the ${Math.round(D.maxLiveBytes / 1048576)} MB pixel budget.`).message
		}), !e.target || x.has(e.target.layer) && S.has(e.target.frame) || l({
			code: "unknown-address",
			message: "The initial target names an unknown layer or frame key."
		}), D._restore(y, b);
		let O = /* @__PURE__ */ new Map();
		for (let e of C) {
			let t = x.get(e.layer), n = S.get(e.frame), i = {
				x: e.x ?? 0,
				y: e.y ?? 0,
				w: e.width,
				h: e.height
			};
			if (O.set(r.key(t, n), i), e.data) {
				let r = D.cel(t, n), a = new Uint8Array(e.width * e.height * 4);
				a.set(e.data), r.write(i, new Uint32Array(a.buffer));
			}
		}
		if (D.host = {
			layerKeys: new Map(m.map((e) => [x.get(e), e])),
			frameKeys: new Map(_.map((e) => [S.get(e), e])),
			bounds: O,
			policy: e.policy ?? {},
			ackSequence: 0
		}, e.drafts) try {
			D.setDrafts(e.drafts, { label: "Load" });
		} catch (e) {
			throw e instanceof s && l(e.reason), e;
		}
		return D.history.clear(), this.cancelGesture("document"), this.host.stopPlay(), this.host.adoptDocument(D, typeof e.title == "string" ? e.title : "Untitled"), this.host.setHostSaveState("idle"), e.target && (c.setActiveLayer(x.get(e.target.layer)), c.setActiveFrame(S.get(e.target.frame))), this.lastTarget = this.targetKey(), c.enforceToolPolicy(), this.mapping();
	}
	mapping() {
		this.live();
		let e = this.host.editor.doc, t = Object.fromEntries([...e.host?.layerKeys ?? []].filter(([t]) => e.layer(t)).map(([e, t]) => [t, e])), n = Object.fromEntries([...e.host?.frameKeys ?? []].filter(([t]) => e.frame(t)).map(([e, t]) => [t, e]));
		return Object.freeze({
			sessionId: e.sessionId,
			layers: Object.freeze(t),
			frames: Object.freeze(n)
		});
	}
	setPolicy(e) {
		this.live();
		let t = this.host.editor.doc;
		if (e !== null && typeof e != "object") throw TypeError("Pass a policy object or null.");
		t.host ||= {
			layerKeys: /* @__PURE__ */ new Map(),
			frameKeys: /* @__PURE__ */ new Map(),
			bounds: /* @__PURE__ */ new Map(),
			policy: {},
			ackSequence: 0
		}, t.host.policy = e ?? {};
		let n = this.host.editor;
		n.enforceToolPolicy(), n.events.emit("state", void 0);
	}
	token() {
		let e = this.host.editor.doc;
		return _({
			sessionId: e.sessionId,
			revision: e.history.revision,
			sequence: e.history.sequence,
			capture: 0
		});
	}
	targetKey() {
		let e = this.host.editor;
		return `${e.doc.sessionId}|${e.activeLayerId}/${e.activeFrameId}`;
	}
	emitTargetIfChanged() {
		let e = this.targetKey();
		if (e === this.lastTarget) return;
		this.lastTarget = e, this.cancelGesture("target-change");
		let t = this.host.editor, n = {
			layerId: t.activeLayerId,
			frameId: t.activeFrameId
		};
		this.display?.editable && (this.host.viewport.cancelRasterGesture(), this.updateDisplayEdit(), this.host.viewport.invalidate(null)), this.emit({
			type: "target",
			target: n
		});
	}
	getState() {
		this.live();
		let t = this.host.editor, n = t.doc, r = n.history, i = { ...e };
		for (let e of Object.keys(i)) i[e] = n.can(e);
		return Object.freeze({
			sessionId: n.sessionId,
			width: n.width,
			height: n.height,
			layers: Object.freeze(n.layers.map((e) => this.layerInfo(n, e))),
			frames: Object.freeze(n.frames.map((e) => this.frameInfo(n, e))),
			target: Object.freeze({
				layerId: t.activeLayerId,
				frameId: t.activeFrameId
			}),
			displayFrameId: t.displayFrameId,
			playing: t.playing,
			tool: t.tool,
			selectedTool: t.selectedTool,
			hostTool: t.hostTool,
			presentation: this.display ? "display" : "source",
			capabilities: Object.freeze(i),
			dirty: t.dirty,
			canUndo: r.canUndo,
			canRedo: r.canRedo,
			undoLabel: r.undoLabel,
			redoLabel: r.redoLabel,
			token: this.token(),
			sequence: r.sequence,
			zoom: this.host.viewport.cssZoom,
			onionSkin: t.onionSkin,
			activeClip: t.activeClip?.key ?? null,
			activeOccurrence: t.activeOccurrence,
			displayOccurrence: t.playOccurrence
		});
	}
	layerInfo(e, t) {
		return Object.freeze({
			id: t.id,
			key: e.host?.layerKeys.get(t.id) ?? null,
			name: t.name,
			visible: t.visible,
			opacity: t.opacity,
			locked: t.locked
		});
	}
	frameInfo(e, t) {
		return Object.freeze({
			id: t.id,
			key: e.host?.frameKeys.get(t.id) ?? null,
			duration: t.duration
		});
	}
	subscribe(e) {
		if (this.live(), typeof e != "function") throw TypeError("subscribe() needs a function.");
		let t = (t) => e(t);
		return this.listeners.add(t), () => void this.listeners.delete(t);
	}
	emit(e) {
		!this.disposed && this.listeners.size && (this.queue.push(e), this.flushing || (this.flushing = !0, queueMicrotask(() => {
			this.flushing = !1;
			let e = this.queue;
			this.queue = [];
			for (let t of e) for (let e of [...this.listeners]) try {
				e(t);
			} catch (e) {
				x(e);
			}
		})));
	}
	setTarget(e) {
		this.live();
		let t = this.host.editor;
		if (!e || !t.doc.layer(e.layerId) || !t.doc.frame(e.frameId)) throw a({
			code: "unknown-address",
			message: "That layer or frame is not in the current document.",
			...e ? { address: e } : {}
		});
		this.cancelGesture("target-change"), this.host.viewport.cancelRasterGesture(), t.setActiveFrame(e.frameId), t.setActiveLayer(e.layerId);
	}
	setTool(e) {
		this.live();
		let t = e === "line" || e === "rect" || e === "ellipse" ? "shape" : e === "wand" ? "select" : e;
		if (typeof e == "string" && !this.host.editor.toolAllowed(t)) throw a({
			code: "tool-disabled",
			message: `The ${e} tool is not available in this editor.`
		});
		this.host.setTool(e);
	}
	readCel(e) {
		return this.live(), this.requireSettled("readCel()"), this.readSourceCel(e, !0);
	}
	readDisplayCel(e) {
		return this.live(), this.readSourceCel(e, !1);
	}
	readSourceCel(e, t) {
		let n = this.host.editor.doc;
		if (e && n.layer(e.layerId) && n.frame(e.frameId)) return this.copyCel(n, e.layerId, e.frameId, t);
	}
	copyCel(e, t, n, r = !0) {
		let i = e.writeBounds(t, n), a = e.readRect(t, n, i, { committed: r }), o = r ? e.hasCommittedCel(t, n) : e.hasCel(t, n), s = !1;
		for (let e = 0; e < a.length && !s; e++) a[e] !== 0 && (s = !0);
		let c = e.writeRefusal(t, n);
		return Object.freeze({
			address: Object.freeze({
				layerId: t,
				frameId: n
			}),
			layerKey: e.host?.layerKeys.get(t) ?? null,
			frameKey: e.host?.frameKeys.get(n) ?? null,
			x: i.x,
			y: i.y,
			width: i.w,
			height: i.h,
			data: a,
			status: s ? "content" : o ? "transparent" : "unallocated",
			writable: !c,
			...c ? { protectedReason: c.message } : {}
		});
	}
	getDraft(e) {
		return this.live(), this.host.editor.doc.getDraft(e);
	}
	execute(e, t) {
		this.live();
		let n = this.host.editor, r = n.doc, i = (e) => (this.emit({
			type: "refused",
			reason: e
		}), Object.freeze({
			ok: !1,
			reason: e
		}));
		if (this.applying || r.mutating) return i({
			code: "busy",
			message: "The editor is still applying a change. Try again after it finishes."
		});
		if (!e || typeof e != "object") return i(v("Pass a command object."));
		if (this.cancelGesture("tool-change"), n.cancelStroke(), n.commitFloating(), t !== void 0) {
			let e = c.get(t);
			if (!e || e.sessionId !== r.sessionId) return i({
				code: "stale",
				message: "That token belongs to another document."
			});
			if (e.revision !== r.history.revision) return i({
				code: "stale",
				message: "The document changed since that token was taken."
			});
		}
		if (this.applying || r.mutating) return i({
			code: "busy",
			message: "The editor is still applying a change. Try again after it finishes."
		});
		if (n.doc !== r) return i({
			code: "stale",
			message: "The document was replaced before this command could apply."
		});
		let l = r.history.sequence;
		this.applying = !0, n.quietRefusals = !0;
		let u = r.onRefusal;
		r.onRefusal = null;
		try {
			if (e.type === "transaction") {
				if (typeof e.label != "string" || !e.label) return i(v("A transaction needs a label."));
				if (!Array.isArray(e.commands)) return i(v("A transaction needs a list of commands."));
				r.history.group(e.label, () => {
					for (let t of e.commands) {
						if (t.type === "transaction") throw a(v("Transactions cannot be nested."));
						this.applyOne(r, t, e.label);
					}
				}, { origin: "host" });
			} else this.applyOne(r, e);
		} catch (e) {
			if (e instanceof s) return i(e.reason);
			if (e instanceof o) return i({
				code: "budget",
				message: e.message
			});
			throw e;
		} finally {
			this.applying = !1, n.quietRefusals = !1, r.onRefusal = u;
		}
		return Object.freeze({
			ok: !0,
			changed: r.history.sequence !== l,
			token: this.token(),
			sequence: r.history.sequence
		});
	}
	applyOne(e, t, n) {
		switch (t?.type) {
			case "translate":
				e.translateCels(t.cels, t.dx, t.dy, {
					label: t.label ?? n ?? "Move",
					origin: "host"
				});
				return;
			case "write":
				e.writeCels(t.cels, {
					label: t.label ?? n ?? "Replace pixels",
					origin: "host"
				});
				return;
			case "draft":
				if (typeof t.label != "string" || !t.label) throw a(v("A draft command needs a label (it names the Undo step)."));
				e.setDrafts(t.set, {
					label: t.label,
					origin: "host"
				});
				return;
			default: throw a(v(`Unknown command type "${String(t?.type)}".`));
		}
	}
	requireSettled(e) {
		let t = this.host.editor.doc;
		if (this.applying || t.mutating) throw a({
			code: "busy",
			message: `${e} cannot run while a change is being checked or applied. Use proposal.readProposed() inside preflight, or call it after the change settles.`
		});
	}
	undo() {
		return this.step("undo");
	}
	redo() {
		return this.step("redo");
	}
	step(e) {
		this.live();
		let t = this.host.editor.doc;
		if (t.mutating || this.applying) return Object.freeze({
			ok: !1,
			reason: {
				code: "busy",
				message: "The editor is still applying a change. Try again after it finishes."
			}
		});
		let n = t.history.sequence;
		return e === "undo" ? this.host.undoAnnounced() : this.host.redoAnnounced(), Object.freeze({
			ok: !0,
			changed: t.history.sequence !== n,
			token: this.token(),
			sequence: t.history.sequence
		});
	}
	capture() {
		this.live();
		let e = this.host.editor.doc;
		this.requireSettled("capture()");
		let t = u.get(e);
		t.captures++;
		let n = _({
			sessionId: e.sessionId,
			revision: e.history.revision,
			sequence: e.history.sequence,
			capture: t.captures
		}), i = [];
		for (let t of e.layers) for (let n of e.frames) (e.hasCommittedCel(t.id, n.id) || e.host?.bounds.has(r.key(t.id, n.id))) && i.push(this.copyCel(e, t.id, n.id));
		let a = Object.fromEntries(e.draftEntries());
		return Object.freeze({
			token: n,
			sessionId: e.sessionId,
			sequence: e.history.sequence,
			width: e.width,
			height: e.height,
			layers: Object.freeze(e.layers.map((t) => this.layerInfo(e, t))),
			frames: Object.freeze(e.frames.map((t) => this.frameInfo(e, t))),
			cels: Object.freeze(i),
			drafts: Object.freeze(a)
		});
	}
	acknowledgeSaved(e) {
		this.live();
		let t = this.host.editor, n = t.doc, r = c.get(e);
		if (!r) return Object.freeze({
			status: "invalid",
			dirty: t.dirty
		});
		if (r.sessionId !== n.sessionId) return Object.freeze({
			status: "stale-session",
			dirty: t.dirty
		});
		if (this.applying || n.mutating) return Object.freeze({
			status: "busy",
			dirty: t.dirty
		});
		let i = u.get(n), a = r.capture || 0;
		return a < i.acked ? Object.freeze({
			status: "superseded",
			dirty: t.dirty
		}) : (i.acked = a, n.history.markSaved(r.revision), this.host.setHostSaveState("idle"), this.emit({
			type: "saved",
			token: e,
			dirty: t.dirty
		}), Object.freeze({
			status: "saved",
			dirty: t.dirty
		}));
	}
	sameState(e, t) {
		let n = c.get(e), r = c.get(t);
		return !!n && !!r && n.sessionId === r.sessionId && n.revision === r.revision;
	}
	setDisplay(e) {
		if (this.live(), e !== null && (typeof e != "object" || typeof e.render != "function")) throw TypeError("A display source needs a render(frameId) function.");
		if (e?.editable !== void 0 && typeof e.editable != "function") throw TypeError("Display editable must be a function.");
		let t = this.host.editor;
		this.cancelGesture("tool-change"), this.host.viewport.cancelRasterGesture(), t.commitFloating(), this.display = e, this.updateDisplayEdit(), this.host.viewport.setDisplay(e ? { render: (t) => e.render(t) } : null), t.events.emit("state", void 0);
	}
	updateDisplayEdit() {
		let e = this.host.editor, t = this.display;
		if (e.displayReadOnly = t ? t.readOnlyMessage ?? "" : null, e.displayReflection = null, !t?.editable) return;
		let n = {
			layerId: e.activeLayerId,
			frameId: e.activeFrameId
		};
		try {
			let r = t.editable(Object.freeze(n));
			if (!r) return;
			let i = r.reflectX;
			if (i !== void 0) {
				let t = e.doc.writeBounds(n.layerId, n.frameId);
				if (i.x !== t.x || i.width !== t.w) throw RangeError("Editable display reflection must match the active cel's native x and width.");
				e.displayReflection = {
					x: i.x,
					width: i.width
				};
			}
			e.displayReadOnly = null;
		} catch (e) {
			x(e);
		}
	}
	invalidateDisplay() {
		this.live(), this.host.viewport.invalidate(null);
	}
	play() {
		this.live(), this.host.isPlaying || this.host.togglePlay();
	}
	pause() {
		this.live(), this.host.stopPlay();
	}
	setHostChrome(e) {
		this.live();
		for (let t of [
			e?.controls,
			e?.timelineControls,
			e?.toolOptions?.controls
		]) {
			if (!t) continue;
			let e = /* @__PURE__ */ new Set();
			for (let n of t) {
				if (!n.id || e.has(n.id)) throw TypeError("Host chrome controls need unique, non-empty ids within their group.");
				if (e.add(n.id), n.kind === "select" && new Set(n.options.map((e) => e.value)).size !== n.options.length) throw TypeError("Host chrome select options need unique values.");
			}
		}
		this.hasChrome = e !== null;
		let t = e?.toolOptions?.tool;
		this.host.setHostChrome(e, () => {
			let { editor: e } = this.host;
			return typeof t == "string" ? e.hostTool === null && e.tool === t : this.interaction !== null && (t === void 0 || this.interaction === t);
		});
	}
	dismissTransient() {
		return this.live(), this.host.dismissTransient?.() ?? !1;
	}
	setSaveControl(e) {
		if (this.live(), e === null) return this.host.setHostSaveControl(null);
		if (typeof e != "object") throw TypeError("setSaveControl() takes { visible, label, compactLabel } or null.");
		if (e.visible !== void 0 && typeof e.visible != "boolean") throw TypeError("visible must be true or false.");
		for (let t of ["label", "compactLabel"]) {
			let n = e[t], r = t === "label" ? 160 : 40;
			if (n !== void 0 && (typeof n != "string" || !n.trim() || n.length > r)) throw TypeError(`${t} must be 1 to ${r} characters.`);
		}
		if (e.feedback !== void 0 && e.feedback !== "button") throw TypeError("feedback must be \"button\".");
		if (e.detail !== void 0 && typeof e.detail != "string") throw TypeError("detail must be a string.");
		this.host.setHostSaveControl({
			feedback: e.feedback,
			detail: e.detail,
			visible: e.visible ?? !0,
			label: e.label ?? null,
			compactLabel: e.compactLabel ?? null
		});
	}
	setSaveState(e) {
		if (this.live(), !e || ![
			"idle",
			"saving",
			"saved",
			"error"
		].includes(e.status)) throw TypeError("status must be \"idle\", \"saving\", \"saved\" or \"error\".");
		if (e.message !== void 0 && typeof e.message != "string") throw TypeError("message must be a string.");
		this.host.setHostSaveState(e.status, e.message);
	}
	setOnionSkin(e) {
		if (this.live(), typeof e != "boolean") throw TypeError("setOnionSkin() takes true or false.");
		this.host.editor.setOnionSkin(e);
	}
	setClips(e) {
		this.live();
		let t = this.host.editor, n = null;
		if (e !== null) {
			if (!Array.isArray(e)) throw a(v("setClips() takes an array of clips or null."));
			if (e.length > f) throw a(v(`At most ${f} clips.`));
			let r = /* @__PURE__ */ new Set();
			n = Object.freeze(e.map((e, n) => {
				let i = `Clip ${n + 1}`;
				if (!e || typeof e != "object") throw a(v(`${i} is not an object.`));
				let { key: o, name: s, occurrences: c } = e;
				if (typeof o != "string" || !o || o.length > d) throw a(v(`${i} needs a key of 1 to ${d} characters.`));
				if (r.has(o)) throw a(v(`Two clips have the key "${o}".`));
				if (r.add(o), typeof s != "string" || s.length > 200) throw a(v(`Clip "${o}" needs a name of at most 200 characters.`));
				if (!Array.isArray(c) || !c.length) throw a(v(`Clip "${o}" has no frames.`));
				if (c.length > g) throw a(v(`Clip "${o}" has more than ${g} positions.`));
				return Object.freeze({
					key: o,
					name: s,
					occurrences: Object.freeze(c.map((e, n) => {
						let r = `Clip "${o}" position ${n + 1}`;
						if (!e || typeof e != "object" || typeof e.frameId != "string") throw a(v(`${r} needs a frameId.`));
						if (!t.doc.frame(e.frameId)) throw a({
							code: "unknown-address",
							message: `${r}: frame "${e.frameId}" is not in the current document.`
						});
						if (e.alternateFrameId !== void 0 && (typeof e.alternateFrameId != "string" || !t.doc.frame(e.alternateFrameId))) throw a({
							code: "unknown-address",
							message: `${r}: alternateFrameId is not in the current document.`
						});
						if (e.duration !== void 0 && (!Number.isFinite(e.duration) || e.duration < 1 || e.duration > 65535)) throw a(v(`${r}: duration must be 1 to 65535 milliseconds.`));
						if (e.label !== void 0 && (typeof e.label != "string" || e.label.length > 40)) throw a(v(`${r}: label must be at most 40 characters.`));
						return Object.freeze({
							frameId: e.frameId,
							...e.alternateFrameId === void 0 ? {} : { alternateFrameId: e.alternateFrameId },
							...e.duration === void 0 ? {} : { duration: Math.round(e.duration) },
							...e.label === void 0 ? {} : { label: e.label }
						});
					}))
				});
			}));
		}
		this.host.stopPlay(), t.setClips(n);
	}
	setActiveClip(e, t) {
		this.live();
		let n = this.host.editor;
		if (e === null) {
			this.host.stopPlay(), n.setActiveClip(null);
			return;
		}
		if (!n.clips) throw a(v("No clips are set: call setClips() first."));
		let r = n.clips.find((t) => t.key === e);
		if (!r) throw a(v(`There is no clip "${String(e)}".`));
		if (t !== void 0 && (!Number.isInteger(t) || t < 0 || t >= r.occurrences.length)) throw a(v(`Clip "${e}" has positions 0 to ${r.occurrences.length - 1}.`));
		this.host.stopPlay(), n.cancelStroke(), n.setActiveClip(r, t);
	}
	setHostTools(e) {
		if (this.live(), !Array.isArray(e)) throw TypeError("setHostTools() takes an array of { button, interaction }.");
		if (e.length > p) throw TypeError(`At most ${p} host tools.`);
		let t = /* @__PURE__ */ new Set(), n = e.map((e, n) => {
			let r = e?.button, i = e?.interaction;
			if (!r || typeof r != "object") throw TypeError(`Host tool ${n + 1} needs a button.`);
			if (typeof r.label != "string" || !r.label.trim() || r.label.length > 40) throw TypeError(`Host tool ${n + 1}: label must be 1 to 40 characters.`);
			if (!Array.isArray(r.icon) || !r.icon.length || r.icon.length > 16 || !r.icon.every((e) => typeof e == "string" && e.length <= 4096 && m.test(e))) throw TypeError(`Host tool "${r.label}": icon must be 1 to 16 SVG path data strings.`);
			if (r.about !== void 0 && (typeof r.about != "string" || r.about.length > 120)) throw TypeError(`Host tool "${r.label}": about must be at most 120 characters.`);
			if (!i || typeof i.begin != "function" || typeof i.label != "string" || !i.label.trim()) throw TypeError(`Host tool "${r.label}" needs an interaction with a label and a begin() function.`);
			let o = null;
			if (r.key !== void 0) {
				if (typeof r.key != "string" || !/^[a-z]$/i.test(r.key)) throw TypeError(`Host tool "${r.label}": key must be one letter.`);
				let e = r.key.toUpperCase();
				if (this.host.reservedKey(e)) throw a(v(`The ${e} key is one of the editor's own shortcuts.`));
				if (t.has(e)) throw a(v(`Two host tools use the ${e} key.`));
				t.add(e), o = e;
			}
			return {
				label: r.label,
				icon: Object.freeze([...r.icon]),
				key: o,
				about: r.about ?? null,
				select: () => {
					this.disposed || this.interaction === i && this.host.editor.hostTool !== null || this.setInteraction(i);
				},
				active: () => !this.disposed && this.interaction === i && this.host.editor.hostTool !== null
			};
		});
		this.hostToolsSet = n.length > 0, this.host.setHostTools(n);
	}
	hostToolsSet = !1;
	documentToClient(e) {
		return this.live(), Object.freeze(this.host.viewport.toClient(e.x, e.y));
	}
	clientToDocument(e) {
		return this.live(), Object.freeze(this.host.viewport.toDoc(e.x, e.y));
	}
	fit() {
		this.live(), this.host.viewport.fit();
	}
	saveView() {
		this.live();
		let e = this.host.editor, t = Object.freeze({
			target: Object.freeze({
				layerId: e.activeLayerId,
				frameId: e.activeFrameId
			}),
			sessionId: e.doc.sessionId
		});
		return l.set(t, {
			target: t.target,
			sessionId: t.sessionId,
			view: this.host.viewport.getView()
		}), t;
	}
	restoreView(e) {
		this.live();
		let t = l.get(e);
		if (!t) throw TypeError("Pass a value returned by saveView().");
		if (t.sessionId !== this.host.editor.doc.sessionId) throw a({
			code: "stale",
			message: "That view belongs to another document."
		});
		this.setTarget(t.target), this.host.viewport.setView(t.view);
	}
	addOverlay(e, t = {}) {
		if (this.live(), !e || typeof e.render != "function") throw TypeError("An overlay needs a render(context) function.");
		let n = t.order ?? 0;
		if (!Number.isFinite(n)) throw RangeError("Overlay order must be a finite number.");
		let r = this.host.viewport, i = this.host.editor, a = r.addOverlay({
			order: n,
			seq: this.overlaySeq++,
			render: (t) => {
				e.render({
					ctx: t.ctx,
					dpr: t.dpr,
					scale: t.zoom,
					width: t.width,
					height: t.height,
					displayFrameId: i.displayFrameId,
					target: {
						layerId: i.activeLayerId,
						frameId: i.activeFrameId
					},
					playing: i.playing,
					documentToCanvas: (e) => ({
						x: t.panX + e.x * t.zoom,
						y: t.panY + e.y * t.zoom
					}),
					documentToClient: (e) => r.toClient(e.x, e.y)
				});
			}
		}), o = !1, s = () => {
			o || (o = !0, a(), this.overlayDisposers.delete(s));
		};
		return this.overlayDisposers.add(s), s;
	}
	invalidateOverlays() {
		this.live(), this.host.viewport.request();
	}
	setInteraction(e) {
		this.live();
		let t = this.host.editor;
		if (e === null) {
			if (!this.interaction) return;
			this.interaction = null, this.host.viewport.setInteraction(null, "tool-change"), t.setHostTool(null);
			return;
		}
		if (!e || typeof e.begin != "function" || typeof e.label != "string" || !e.label.trim()) throw TypeError("An interaction needs a label and a begin(sample, context) function.");
		t.cancelStroke(), this.interaction = e;
		let n = () => this.gestureContext(), r = (e) => b(e);
		this.host.viewport.setInteraction({
			cursor: e.cursor,
			begin: (t) => {
				let i = e.begin(r(t), n());
				if (i) return {
					update: (e) => i.update(e.map(r)),
					commit: (e) => i.commit(r(e)),
					cancel: (e) => {
						i.cancel(e), this.emit({
							type: "cancelled",
							reason: e
						});
					}
				};
			},
			hover: e.hover ? (t) => e.hover(t ? r(t) : null, n()) : void 0
		}), t.hostTool === e.label ? t.events.emit("state", void 0) : t.setHostTool(e.label), this.host.announce(e.label);
	}
	handleKey(e) {
		if (this.disposed) return !1;
		if (e.key === "Escape" && this.host.viewport.gestureActive) return this.cancelGesture("escape"), !0;
		let t = this.interaction;
		if (!t?.keydown || this.host.editor.hostTool === null) return !1;
		try {
			return t.keydown(e, this.gestureContext()) === !0;
		} catch (e) {
			return x(e), !0;
		}
	}
	gestureContext() {
		let e = this.host.editor, t = this.host.viewport;
		return Object.freeze({
			target: Object.freeze({
				layerId: e.activeLayerId,
				frameId: e.activeFrameId
			}),
			displayFrameId: e.displayFrameId,
			zoom: t.cssZoom,
			documentToClient: (e) => t.toClient(e.x, e.y),
			clientToDocument: (e) => t.toDoc(e.x, e.y),
			execute: (e, t) => this.execute(e, t)
		});
	}
	cancelGesture(e) {
		this.host.viewport.cancelHostGesture(e);
	}
};
function b(e) {
	return Object.freeze({
		document: Object.freeze({
			x: e.documentX,
			y: e.documentY
		}),
		client: Object.freeze({
			x: e.clientX,
			y: e.clientY
		}),
		pointerId: e.pointerId,
		pointerType: e.pointerType,
		button: e.button,
		buttons: e.buttons,
		pressure: e.pressure,
		shiftKey: e.shiftKey,
		altKey: e.altKey,
		ctrlKey: e.ctrlKey,
		metaKey: e.metaKey,
		timeStamp: e.timeStamp
	});
}
function x(e) {
	typeof reportError == "function" ? reportError(e) : console.error(e);
}
export { y as HostController };
