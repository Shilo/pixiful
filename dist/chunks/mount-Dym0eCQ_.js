import { DEFAULT_BACKGROUND as e, DEFAULT_FOREGROUND as t, DEFAULT_PALETTE as n, MAX_EXPORT_AXIS as r, MAX_EXPORT_PIXELS as i, MAX_SIZE as a, PROJECT_EXTENSION as o, PixelBuffer as s, PixelDocument as c, Selection as l, alpha as u, assertLittleEndian as d, blue as f, brushFootprint as p, collectColors as m, deserializeProject as h, ellipse as g, flattenFrame as _, flipHorizontal as v, flipVertical as y, floodFill as b, fromHsv as x, green as S, isLCorner as C, line as w, paletteToHexText as T, parseHex as E, parsePaletteText as ee, projectToJSON as te, rectFromPoints as ne, rectangle as re, red as ie, refusedError as D, rotateClockwise as ae, sheetColumns as O, snapLine as oe, spritesheet as se, toHex as k, toHsv as ce, withAlpha as le } from "../core.js";
import { n as A, t as j } from "./errors-8wZlDw_q.js";
// src/editor/emitter.ts
var ue = class {
	map = /* @__PURE__ */ new Map();
	on(e, t) {
		let n = this.map.get(e);
		return n || (n = /* @__PURE__ */ new Set(), this.map.set(e, n)), n.add(t), () => this.off(e, t);
	}
	off(e, t) {
		this.map.get(e)?.delete(t);
	}
	emit(e, t) {
		let n = this.map.get(e);
		if (n) for (let e of [...n]) e(t);
	}
	clear() {
		this.map.clear();
	}
}, M = (e, t, n) => Math.max(t, Math.min(n, Math.round(e))), de = class {
	events = new ue();
	doc;
	tool = "pencil";
	heldTool = null;
	settings = {
		size: 1,
		shape: "square",
		pixelPerfect: !0,
		eraserSize: 1,
		fillGlobal: !1,
		shapeKind: "rect",
		shapeFilled: !1,
		selectMode: "rect",
		mirrorX: !1,
		mirrorY: !1
	};
	primary = t;
	secondary = e;
	activeLayerId = "";
	activeFrameId = "";
	selection = null;
	floating = null;
	hover = null;
	onionSkin = !1;
	stroking = !1;
	edit = null;
	start = null;
	last = null;
	trail = [];
	ink = /* @__PURE__ */ new Map();
	strokeColor = 0;
	paintRefused = !1;
	get paintRejected() {
		return this.paintRefused;
	}
	dragOffset = null;
	clipboard = null;
	unsubscribe = null;
	wasDirty = !1;
	playFrameId = null;
	displayReadOnly = null;
	displayReflection = null;
	rasterEdgeX(e) {
		let t = this.displayReflection;
		return t ? 2 * t.x + t.width - e : e;
	}
	rasterPixelX(e) {
		return this.rasterEdgeX(e + .5) - .5;
	}
	rasterDeltaX(e) {
		return this.displayReflection ? -e : e;
	}
	hostTool = null;
	clips = null;
	activeClip = null;
	activeOccurrence = null;
	playOccurrence = null;
	quietRefusals = !1;
	celMove = null;
	constructor(e) {
		this.setDocument(e ?? new c({
			width: 32,
			height: 32
		}));
	}
	setDocument(e) {
		if (this.doc?.mutating) throw D({
			code: "busy",
			message: "The document cannot be replaced while a change is being checked or applied."
		});
		this.commitFloating(), this.cancelStroke(), this.unsubscribe?.(), this.doc && (this.doc.history.onChange = null, this.doc.beforeStructuralChange = null), this.doc && (this.doc.onRefusal = null), this.doc = e, this.playFrameId = null, this.playOccurrence = null;
		let t = this.clips !== null;
		this.clips = null, this.activeClip = null, this.activeOccurrence = null, t && queueMicrotask(() => this.events.emit("clip", void 0)), e.onRefusal = (e) => this.events.emit("refused", e), e.beforeStructuralChange = () => {
			this.stroking && this.edit && !this.floating && (this.edit.commit(), this.edit = null, this.stroking = !1), this.commitFloating();
		}, this.activeLayerId = e.layers.at(-1).id, this.enforceToolPolicy(), e.host && (this.onionSkin = e.host.onionSkin ?? !1), this.activeFrameId = e.frames[0].id, this.selection = null, this.floating = null, this.implicitTransformSelection = !1, this.unsubscribe = e.subscribe((e) => this.onDocChange(e)), e.history.onChange = () => this.onHistory(), this.wasDirty = this.dirty, this.events.emit("document", e), this.events.emit("pixels", {
			frameId: this.activeFrameId,
			rect: null
		}), this.events.emit("dirty", this.wasDirty), this.events.emit("state", void 0);
	}
	onDocChange(e) {
		e.type === "draft" ? (this.events.emit("draft", e.keys), this.events.emit("overlay", void 0)) : e.type === "pixels" ? this.events.emit("pixels", {
			frameId: e.frameId,
			rect: e.rect,
			layerId: e.layerId
		}) : ((e.type === "structure" || e.type === "resize") && (this.doc.layer(this.activeLayerId) || (this.activeLayerId = this.doc.layers.at(-1).id), this.doc.frame(this.activeFrameId) || (this.activeFrameId = this.doc.frames.at(-1).id), e.type === "resize" && (this.selection = null), this.pruneClips(), this.events.emit("pixels", {
			frameId: this.activeFrameId,
			rect: null
		})), this.events.emit("state", void 0));
	}
	onHistory() {
		this.syncDirty(), this.events.emit("history", void 0), this.events.emit("state", void 0);
	}
	syncDirty() {
		let e = this.dirty;
		e !== this.wasDirty && (this.wasDirty = e, this.events.emit("dirty", e));
	}
	get dirty() {
		return this.doc.history.dirty || this.floating !== null;
	}
	markSaved(e) {
		this.doc.history.markSaved(e);
	}
	get activeLayer() {
		return this.doc.layer(this.activeLayerId);
	}
	toolAllowed(e) {
		let t = this.doc.host?.policy.tools;
		return !t || e === "hand" || t.includes(e);
	}
	get displayFrameId() {
		return this.playFrameId && this.doc.frame(this.playFrameId) ? this.playFrameId : this.activeFrameId;
	}
	get playing() {
		return this.playFrameId !== null;
	}
	setPlayFrame(e, t = null) {
		(e === null || this.doc.frame(e)) && (e === null && (t = null), (e !== this.playFrameId || t !== this.playOccurrence) && (e !== null && this.playFrameId === null && (this.cancelStroke(), this.commitFloating()), this.playFrameId = e, this.playOccurrence = t, this.events.emit("display", this.displayFrameId)));
	}
	playSequence() {
		if (this.clips) {
			let e = this.activeClip;
			return e ? e.occurrences.map((e, t) => ({
				frameId: e.frameId,
				duration: e.duration ?? this.doc.frame(e.frameId)?.duration ?? 100,
				occurrence: t
			})).filter((e) => this.doc.frame(e.frameId)) : [];
		}
		return this.doc.frames.map((e) => ({
			frameId: e.id,
			duration: e.duration,
			occurrence: null
		}));
	}
	playStart(e) {
		let t = this.clips ? e.findIndex((e) => e.occurrence === this.activeOccurrence) : e.findIndex((e) => e.frameId === this.activeFrameId);
		return Math.max(0, t);
	}
	setClips(e) {
		let t = this.activeClip?.key;
		this.clips = e;
		let n = t !== void 0 && e?.find((e) => e.key === t) || null, r = n ? this.occurrenceOf(n, this.activeFrameId, this.activeOccurrence) : null;
		this.activeClip = r === null ? null : n, this.activeOccurrence = r, this.clipChanged();
	}
	setActiveClip(e, t) {
		if (!e) return this.activeClip ? (this.activeClip = null, this.activeOccurrence = null, this.clipChanged()) : void 0;
		this.activeClip = e, this.selectOccurrence(t ?? this.occurrenceOf(e, this.activeFrameId, null) ?? 0);
	}
	selectOccurrence(e) {
		let t = this.activeClip?.occurrences[e];
		t && this.doc.frame(t.frameId) && (this.activeOccurrence = e, this.setActiveFrame(t.frameId), this.clipChanged());
	}
	occurrenceOf(e, t, n) {
		let r = (e) => e?.frameId === t || e?.alternateFrameId === t;
		if (n !== null && r(e.occurrences[n])) return n;
		let i = e.occurrences.findIndex(r);
		return i < 0 ? null : i;
	}
	pruneClips() {
		if (!this.clips) return;
		let e = (e) => !!this.doc.frame(e.frameId), t = (e) => e.alternateFrameId === void 0 || !!this.doc.frame(e.alternateFrameId);
		if (this.clips.every((n) => n.occurrences.every((n) => e(n) && t(n)))) return;
		let n = this.clips.map((n) => {
			let r = n.occurrences.filter(e).map((e) => t(e) ? e : Object.freeze({
				...e,
				alternateFrameId: void 0
			}));
			return Object.freeze({
				...n,
				occurrences: Object.freeze(r)
			});
		}).filter((e) => e.occurrences.length);
		this.setClips(Object.freeze(n));
	}
	clipChanged() {
		this.events.emit("clip", void 0), this.events.emit("state", void 0);
	}
	onionNeighbours() {
		let e = this.activeFrameId, t, n;
		if (this.clips) {
			let r = this.activeClip, i = this.activeOccurrence;
			if (!r || i === null) return [];
			e = r.occurrences[i]?.frameId ?? e, t = r.occurrences[i - 1]?.frameId, n = r.occurrences[i + 1]?.frameId;
		} else {
			let r = this.doc.frameIndex(e);
			t = this.doc.frames[r - 1]?.id, n = this.doc.frames[r + 1]?.id;
		}
		let r = [];
		return t && t !== e && this.doc.frame(t) && r.push([t, .24]), n && n !== e && n !== t && this.doc.frame(n) && r.push([n, .12]), r;
	}
	setHostTool(e) {
		e !== this.hostTool && (e !== null && (this.cancelStroke(), this.commitFloating()), this.hostTool = e, this.events.emit("hosttool", e), this.events.emit("state", void 0), this.events.emit("overlay", void 0));
	}
	setTool(e) {
		return this.toolAllowed(e) ? (this.hostTool !== null && this.setHostTool(null), e === this.tool && this.heldTool === null || (this.cancelStroke(), e !== "move" && e !== "select" && this.commitFloating(), this.tool = e, this.heldTool = null, this.events.emit("state", void 0), this.events.emit("overlay", void 0)), !0) : (this.events.emit("refused", {
			code: "tool-disabled",
			message: "That tool is not available in this editor."
		}), !1);
	}
	holdTool(e) {
		return this.stroking || this.heldTool !== null || this.tool === e || !this.toolAllowed(e) || this.hostTool !== null ? !1 : (this.releasePending = !1, this.heldTool = this.tool, this.tool = e, this.events.emit("state", void 0), !0);
	}
	releaseTool() {
		this.heldTool !== null && (this.stroking ? this.releasePending = !0 : (this.releasePending = !1, this.tool = this.heldTool, this.heldTool = null, this.events.emit("state", void 0)));
	}
	releasePending = !1;
	get isHolding() {
		return this.heldTool !== null;
	}
	get selectedTool() {
		return this.heldTool ?? this.tool;
	}
	updateSettings(e) {
		Object.assign(this.settings, e), this.settings.size = M(this.settings.size, 1, 64), this.settings.eraserSize = M(this.settings.eraserSize, 1, 64), this.events.emit("state", void 0), this.events.emit("overlay", void 0);
	}
	setPrimary(e) {
		this.primary = e >>> 0, this.events.emit("state", void 0);
	}
	setSecondary(e) {
		this.secondary = e >>> 0, this.events.emit("state", void 0);
	}
	swapColors() {
		[this.primary, this.secondary] = [this.secondary, this.primary], this.events.emit("state", void 0);
	}
	setActiveLayer(e) {
		this.doc.layer(e) && e !== this.activeLayerId && (this.commitFloating(), this.activeLayerId = e, this.events.emit("state", void 0));
	}
	setActiveFrame(e) {
		if (this.doc.frame(e)) {
			if (this.activeClip) {
				let t = this.occurrenceOf(this.activeClip, e, this.activeOccurrence);
				if (t !== this.activeOccurrence) {
					if (t === null && (this.activeClip = null), this.activeOccurrence = t, e === this.activeFrameId) return this.clipChanged();
					this.events.emit("clip", void 0);
				}
			}
			e !== this.activeFrameId && (this.commitFloating(), this.activeFrameId = e, this.events.emit("frame", e), this.events.emit("state", void 0));
		}
	}
	stepFrame(e) {
		if (this.clips) {
			let t = this.activeClip;
			if (!t || this.activeOccurrence === null) return;
			let n = t.occurrences.length;
			return this.selectOccurrence(((this.activeOccurrence + e) % n + n) % n);
		}
		let t = this.doc.frames.length, n = this.doc.frameIndex(this.activeFrameId);
		this.setActiveFrame(this.doc.frames[((n + e) % t + t) % t].id);
	}
	setOnionSkin(e) {
		this.onionSkin = e, this.doc.host && (this.doc.host.onionSkin = e), this.events.emit("pixels", {
			frameId: this.activeFrameId,
			rect: null
		}), this.events.emit("state", void 0);
	}
	setHover(e) {
		let t = e && this.doc ? {
			x: Math.floor(e.x),
			y: Math.floor(e.y)
		} : null;
		(t?.x !== this.hover?.x || t?.y !== this.hover?.y) && (this.hover = t, this.events.emit("overlay", void 0));
	}
	footprint() {
		return this.tool === "pencil" ? p(this.settings.size, this.settings.shape) : this.tool === "eraser" ? p(this.settings.eraserSize, this.settings.shape) : this.tool === "shape" || this.tool === "fill" || this.tool === "picker" ? [[0, 0]] : null;
	}
	builtInInputAllowed() {
		return this.hostTool === null ? this.playing ? (this.events.emit("refused", {
			code: "playback",
			message: "Pause playback to edit."
		}), !1) : this.toolAllowed(this.tool) ? !0 : (this.refuseTool(this.tool), !1) : !1;
	}
	refuseTool(e) {
		this.events.emit("refused", {
			code: "tool-disabled",
			message: `The ${e} tool is not available in this editor.`
		});
	}
	selectionAllowed() {
		return this.hostTool === null && !this.playing && (this.toolAllowed("select") || this.toolAllowed("move"));
	}
	enforceToolPolicy() {
		if (this.heldTool = null, this.toolAllowed(this.tool)) return;
		let e = (this.doc.host?.policy.tools ?? []).find((e) => this.toolAllowed(e));
		this.cancelStroke(), this.commitFloating(), this.tool = e ?? "hand", this.events.emit("state", void 0), this.events.emit("overlay", void 0);
	}
	canPaint() {
		if (this.hostTool !== null) return !1;
		if (this.playing) return this.events.emit("refused", {
			code: "playback",
			message: "Pause playback to edit."
		}), !1;
		if (this.displayReadOnly !== null) {
			let e = this.displayReadOnly || "This view is a preview. Switch to the source artwork to draw.";
			return this.events.emit("refused", {
				code: "display-read-only",
				message: e
			}), !1;
		}
		let e = this.doc.writeRefusal(this.activeLayerId, this.activeFrameId);
		if (e) return this.events.emit("refused", e), !1;
		let t = this.activeLayer;
		return t.locked ? (this.events.emit("notice", {
			message: `“${t.name}” is locked. Unlock it in Layers to draw.`,
			tone: "info"
		}), !1) : t.visible ? !0 : (this.events.emit("notice", {
			message: `“${t.name}” is hidden. Show it to draw.`,
			tone: "info"
		}), !1);
	}
	pointerDown(e) {
		if (this.stroking || !this.builtInInputAllowed()) return;
		let t = this.rasterPixelX(Math.floor(e.x)), n = Math.floor(e.y);
		switch (this.start = {
			x: t,
			y: n
		}, this.last = {
			x: t,
			y: n
		}, this.lastShapeInput = null, this.strokeColor = e.button === 2 ? this.secondary : this.primary, this.paintRefused = !1, this.tool) {
			case "pencil":
			case "eraser":
				if (!this.canPaint()) return;
				if (this.commitFloating(), this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, this.tool === "pencil" ? "Draw" : "Erase"), this.trail = [[t, n]], this.ink.clear(), this.stroking = !0, !this.previewPaint(this.edit, () => this.stamp(t, n))) {
					this.cancelStroke();
					return;
				}
				break;
			case "shape": {
				if (!this.canPaint()) return;
				this.commitFloating();
				let r = {
					line: "Line",
					rect: "Rectangle",
					ellipse: "Ellipse"
				}[this.settings.shapeKind];
				if (this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, r), this.stroking = !0, !this.previewPaint(this.edit, () => this.drawShape(t, n, e))) {
					this.cancelStroke();
					return;
				}
				break;
			}
			case "fill": {
				if (!this.canPaint()) return;
				this.commitFloating();
				let r = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, "Fill");
				this.previewPaint(r, () => this.fill(r, t, n, e)) ? r.commit() : r.cancel();
				break;
			}
			case "picker":
				this.pickSecondary = e.button === 2, this.pick(t, n, this.pickSecondary), this.stroking = !0;
				break;
			case "select":
				if (this.floating && this.selection?.contains(t, n)) {
					this.dragOffset = {
						x: t - this.floating.x,
						y: n - this.floating.y
					}, this.stroking = !0;
					break;
				}
				if (this.commitFloating(), this.settings.selectMode === "wand") {
					this.setSelection(l.wand(this.readCel(), t, n, e.shift));
					break;
				}
				this.stroking = !0, this.setSelection(l.rect(this.doc.width, this.doc.height, ne(t, n, t, n)));
				break;
			case "move":
				if (!this.canPaint()) return;
				if (this.doc.host && !this.floating && !this.selection) {
					this.beginCelMove(t, n);
					break;
				}
				if (this.floating || this.lift(), !this.floating) return;
				this.dragOffset = {
					x: t - this.floating.x,
					y: n - this.floating.y
				}, this.stroking = !0;
		}
		this.events.emit("state", void 0);
	}
	pointerMove(e) {
		if (this.setHover(e), !this.stroking || !this.start || !this.last || this.paintRefused && this.tool !== "shape") return;
		let t = this.rasterPixelX(Math.floor(e.x)), n = Math.floor(e.y);
		switch (this.tool) {
			case "pencil":
			case "eraser": {
				if (t === this.last.x && n === this.last.y) return;
				let e = this.last, r = !0;
				this.previewPaint(this.edit, () => {
					w(e.x, e.y, t, n, (e, t) => {
						r ? r = !1 : this.continueStroke(e, t);
					});
				});
				break;
			}
			case "shape":
				this.lastShapeInput = e, this.previewShape(e);
				break;
			case "picker":
				this.pick(t, n, this.pickSecondary);
				break;
			case "select":
				this.dragOffset && this.floating ? this.moveFloating(t - this.dragOffset.x, n - this.dragOffset.y) : this.setSelection(l.rect(this.doc.width, this.doc.height, ne(this.start.x, this.start.y, t, n)), !1);
				break;
			case "move": this.celMove ? this.previewCelMove(t - this.celMove.sx, n - this.celMove.sy) : this.dragOffset && this.floating && this.moveFloating(t - this.dragOffset.x, n - this.dragOffset.y);
		}
		this.last = {
			x: t,
			y: n
		};
	}
	pointerUp(e) {
		this.stroking && (this.tool === "select" && !this.dragOffset && this.settings.selectMode === "rect" && this.start && this.last && this.start.x === this.last.x && this.start.y === this.last.y ? (this.stroking = !1, this.start = null, this.setSelection(null), this.events.emit("state", void 0)) : (this.tool === "shape" && e && this.previewShape(e), this.stroking = !1, this.celMove && this.finishCelMove(), (this.tool === "pencil" || this.tool === "eraser" || this.tool === "shape") && this.edit && (this.edit.commit(), this.edit = null), this.dragOffset = null, this.start = null, this.trail = [], this.releasePending && this.releaseTool(), this.events.emit("state", void 0)));
	}
	lastShapeInput = null;
	readCel() {
		return this.doc.peekCel(this.activeLayerId, this.activeFrameId) ?? new s(this.doc.width, this.doc.height);
	}
	updateModifiers(e) {
		if (!this.stroking || this.tool !== "shape" || !this.edit || !this.start) return;
		let t = this.lastShapeInput ?? {
			x: this.rasterPixelX(this.start.x) + .5,
			y: this.start.y + .5,
			button: 0,
			shift: !1,
			alt: !1,
			ctrl: !1
		};
		this.lastShapeInput = {
			...t,
			...e
		}, this.previewShape(this.lastShapeInput);
	}
	previewShape(e) {
		let t = this.edit;
		t && this.previewPaint(t, () => {
			t.restore(), this.drawShape(this.rasterPixelX(Math.floor(e.x)), Math.floor(e.y), e);
		});
	}
	previewPaint(e, t) {
		try {
			let n = e.previewPaint(t);
			if (!n) return this.paintRefused = !1, !0;
			let r = !this.paintRefused;
			return this.paintRefused = !0, r && this.events.emit("refused", n), !1;
		} catch (t) {
			throw e.cancel(), e === this.edit && this.cancelStroke(), t;
		}
	}
	fill(e, t, n, r) {
		for (let [i, a] of this.mirrored(t, n)) {
			let t = b(e.buffer, i, a, this.strokeColor, {
				global: this.settings.fillGlobal || r.shift,
				mask: this.selection?.mask ?? null
			});
			if (t) {
				if (this.alphaLocked) {
					let n = e.buffer.width;
					for (let r = t.y; r < t.y + t.h; r++) for (let i = t.x; i < t.x + t.w; i++) {
						let t = r * n + i;
						e.original[t] >>> 24 || (e.buffer.data[t] = e.original[t]);
					}
				}
				e.touch(t);
			}
		}
	}
	cancelStroke() {
		if (this.celMove) {
			for (let e of this.celMove.edits) e.cancel();
			this.celMove = null;
		}
		this.edit && !this.floating && (this.edit.cancel(), this.edit = null);
		let e = this.stroking;
		this.stroking = !1, this.dragOffset = null, this.start = null, this.trail = [], this.releasePending && this.releaseTool(), e && this.events.emit("state", void 0);
	}
	continueStroke(e, t) {
		let n = this.trail;
		if (n.push([e, t]), this.tool === "pencil" && this.settings.pixelPerfect && this.settings.size === 1 && n.length >= 3) {
			let e = n[n.length - 3], t = n[n.length - 2], r = n[n.length - 1];
			if (C(e, t, r)) {
				let e = this.edit;
				for (let n of this.destinations(t[0], t[1])) {
					let t = (this.ink.get(n) ?? 1) - 1;
					if (t > 0) {
						this.ink.set(n, t);
						continue;
					}
					this.ink.delete(n), e.buffer.data[n] = e.original[n];
					let r = n % e.buffer.width, i = (n - r) / e.buffer.width;
					e.touch({
						x: r,
						y: i,
						w: 1,
						h: 1
					});
				}
				n.splice(n.length - 2, 1);
			}
			n.length > 3 && n.splice(0, n.length - 3);
		}
		this.stamp(e, t);
	}
	destinations(e, t) {
		let n = this.edit, r = /* @__PURE__ */ new Set();
		for (let [i, a] of this.mirrored(e, t)) n.buffer.inBounds(i, a) && !this.selectionBlocks(i, a) && r.add(a * n.buffer.width + i);
		return r;
	}
	selectionBlocks(e, t) {
		if (this.selection && !this.selection.contains(e, t)) return !0;
		let n = this.edit;
		return !!n && this.alphaLocked && this.tool !== "eraser" && !(n.original[t * n.buffer.width + e] >>> 24);
	}
	get alphaLocked() {
		return !!this.doc.layer(this.activeLayerId)?.alphaLocked;
	}
	mirrored(e, t) {
		let n = [[e, t]], r = this.doc.width - 1, i = this.doc.height - 1;
		return this.settings.mirrorX && n.push([r - e, t]), this.settings.mirrorY && n.push([e, i - t]), this.settings.mirrorX && this.settings.mirrorY && n.push([r - e, i - t]), n;
	}
	get mirroring() {
		return this.settings.mirrorX || this.settings.mirrorY;
	}
	stamp(e, t) {
		let n = this.edit;
		if (!n) return;
		let r = this.tool === "eraser" ? 0 : this.strokeColor, i = this.footprint() ?? [[0, 0]], a = Infinity, o = Infinity, s = -Infinity, c = -Infinity;
		for (let [l, u] of i) for (let [i, d] of this.mirrored(e + l, t + u)) n.buffer.inBounds(i, d) && !this.selectionBlocks(i, d) && (n.buffer.data[d * n.buffer.width + i] = r, i < a && (a = i), d < o && (o = d), i > s && (s = i), d > c && (c = d));
		if (s >= a && n.touch({
			x: a,
			y: o,
			w: s - a + 1,
			h: c - o + 1
		}), i.length === 1) for (let n of this.destinations(e, t)) this.ink.set(n, (this.ink.get(n) ?? 0) + 1);
	}
	drawShape(e, t, n) {
		let r = this.edit;
		if (!r || !this.start) return;
		let { x: i, y: a } = this.start, o = e, s = t, c = this.settings.shapeKind;
		if (n.shift) {
			if (c === "line") [o, s] = oe(i, a, o, s);
			else {
				let e = Math.max(Math.abs(o - i), Math.abs(s - a));
				o = i + Math.sign(o - i || 1) * e, s = a + Math.sign(s - a || 1) * e;
			}
		}
		if (n.alt && c !== "line") {
			let e = o - i, t = s - a;
			i -= e, a -= t;
		}
		let l = this.strokeColor, u = r.buffer.width, d = (e, t) => {
			for (let [n, i] of this.mirrored(e, t)) r.buffer.inBounds(n, i) && !this.selectionBlocks(n, i) && (r.buffer.data[i * u + n] = l);
		};
		c === "line" ? w(i, a, o, s, d) : c === "rect" ? re(i, a, o, s, this.settings.shapeFilled, d) : g(i, a, o, s, this.settings.shapeFilled, d), this.mirroring ? r.touch({
			x: 0,
			y: 0,
			w: this.doc.width,
			h: this.doc.height
		}) : r.touch(ne(i, a, o, s));
	}
	pickSecondary = !1;
	paintPalette = null;
	pick(e, t, n) {
		if (e < 0 || t < 0 || e >= this.doc.width || t >= this.doc.height) return;
		let r = this.displayReflection || this.paintPalette !== null ? this.doc.peekCel(this.activeLayerId, this.activeFrameId)?.get(e, t) ?? 0 : this.doc.compositePixel(this.activeFrameId, e, t);
		r >>> 24 && (n ? this.secondary : this.primary) !== r && (n ? this.setSecondary(r) : this.setPrimary(r));
	}
	moveTargets() {
		let e = {
			layerId: this.activeLayerId,
			frameId: this.activeFrameId
		}, t = this.doc.host?.policy.moveGroup?.(e) ?? [], n = /* @__PURE__ */ new Set(), r = [];
		for (let i of [e, ...t]) {
			let e = `${i.layerId}/${i.frameId}`;
			!n.has(e) && this.doc.layer(i.layerId) && this.doc.frame(i.frameId) && (n.add(e), r.push({
				layerId: i.layerId,
				frameId: i.frameId
			}));
		}
		return r;
	}
	beginCelMove(e, t) {
		let n = this.moveTargets();
		for (let e of n) {
			let t = this.doc.writeRefusal(e.layerId, e.frameId);
			if (t) {
				this.events.emit("refused", t);
				return;
			}
		}
		let r = n.filter((e) => this.doc.hasCel(e.layerId, e.frameId)).map((e) => this.doc.beginEdit(e.layerId, e.frameId, "Move"));
		this.celMove = {
			edits: r,
			targets: n,
			limits: this.doc.translationLimits(n),
			sx: e,
			sy: t,
			dx: 0,
			dy: 0
		}, this.stroking = !0;
	}
	previewCelMove(e, t) {
		let n = this.celMove;
		if (!n) return;
		let { minX: r, maxX: i, minY: a, maxY: o } = n.limits;
		if (e = M(e, r, i), t = M(t, a, o), n.dx !== e || n.dy !== t) {
			n.dx = e, n.dy = t;
			for (let r of n.edits) {
				let n = this.doc.writeBounds(r.layerId, r.frameId), i = r.buffer.width, a = r.buffer.data, o = r.original, s = n.x + n.w, c = n.y + n.h, l = Math.max(n.x, n.x + e), u = Math.min(s, s + e);
				for (let r = n.y; r < c; r++) {
					let d = r * i, f = r - t;
					if (l >= u || f < n.y || f >= c) {
						a.fill(0, d + n.x, d + s);
						continue;
					}
					let p = f * i - e;
					a.fill(0, d + n.x, d + l), a.set(o.subarray(p + l, p + u), d + l), a.fill(0, d + u, d + s);
				}
				r.touch(n);
			}
		}
	}
	finishCelMove() {
		let e = this.celMove;
		if (this.celMove = null, e) {
			for (let t of e.edits) t.cancel();
			if (e.dx !== 0 || e.dy !== 0) try {
				this.doc.translateCels(e.targets, e.dx, e.dy, { label: "Move" });
			} catch (e) {
				if (!(e instanceof j)) throw e;
			}
		}
	}
	setSelection(e, t = !0) {
		e === null && this.commitFloating(), this.selection = e, this.events.emit("overlay", void 0), t && this.events.emit("state", void 0);
	}
	selectAll() {
		this.selectionAllowed() && (this.commitFloating(), this.setSelection(l.all(this.doc.width, this.doc.height)));
	}
	deselect() {
		this.setSelection(null);
	}
	invertSelection() {
		if (this.selectionAllowed()) {
			if (!this.selection) return this.selectAll();
			this.commitFloating(), this.setSelection(this.selection.invert());
		}
	}
	lift(e = "Move selection") {
		let t = this.selection ?? (() => {
			let e = this.doc.peekCel(this.activeLayerId, this.activeFrameId)?.contentBounds();
			return e ? l.rect(this.doc.width, this.doc.height, e) : null;
		})();
		if (!t) return;
		this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, e);
		let n = t.extract(this.edit.buffer), r = t.bounds, i = new s(r.w, r.h);
		for (let e = 0; e < r.h; e++) for (let n = 0; n < r.w; n++) i.data[e * r.w + n] = t.mask[(r.y + e) * t.width + r.x + n];
		this.selection = t, this.floating = {
			buffer: n,
			mask: i,
			x: r.x,
			y: r.y,
			lifted: !0
		}, this.syncDirty(), this.renderFloating();
	}
	clearLiftSource() {
		let e = this.edit, t = this.floatingSource;
		if (!t) return;
		let n = t.bounds;
		for (let r = n.y; r < n.y + n.h; r++) for (let i = n.x; i < n.x + n.w; i++) t.mask[r * t.width + i] && (e.buffer.data[r * e.buffer.width + i] = 0);
		e.touch(n);
	}
	floatingSource = null;
	implicitTransformSelection = !1;
	renderFloating() {
		let e = this.edit, t = this.floating;
		if (!e || !t) return;
		t.lifted && !this.floatingSource && (this.floatingSource = this.selection), e.restore(), t.lifted && this.clearLiftSource();
		let { buffer: n } = t, r = e.buffer.width, i = e.buffer.height;
		for (let a = 0; a < n.height; a++) {
			let o = a + t.y;
			if (!(o < 0 || o >= i)) for (let i = 0; i < n.width; i++) {
				let s = i + t.x;
				if (s < 0 || s >= r) continue;
				let c = n.data[a * n.width + i];
				c >>> 24 && (e.buffer.data[o * r + s] = c);
			}
		}
		e.touch({
			x: t.x,
			y: t.y,
			w: n.width,
			h: n.height
		}), this.events.emit("overlay", void 0);
	}
	moveFloating(e, t) {
		let n = this.floating;
		!n || n.x === e && n.y === t || (n.x = e, n.y = t, this.selection = fe(this.doc.width, this.doc.height, n), this.renderFloating());
	}
	nudge(e, t) {
		if (!this.stroking && this.canPaint()) {
			if (e = this.rasterDeltaX(e), this.doc.host && !this.floating && !this.selection) {
				let n = this.moveTargets(), [r, i] = this.doc.clampNudge(n, e, t);
				try {
					this.doc.translateCels(n, r, i, { label: "Move" });
				} catch (e) {
					if (!(e instanceof j)) throw e;
				}
			} else this.floating || this.lift(), this.floating && this.moveFloating(this.floating.x + e, this.floating.y + t);
		}
	}
	get floatingOverhangs() {
		let e = this.floating;
		if (!e || !this.doc.host) return !1;
		let t = this.floatingBounds(), { buffer: n } = e;
		for (let r = 0; r < n.height; r++) {
			let i = r + e.y;
			for (let a = 0; a < n.width; a++) {
				if (!(n.data[r * n.width + a] >>> 24)) continue;
				let o = a + e.x;
				if (o < t.x || i < t.y || o >= t.x + t.w || i >= t.y + t.h) return !0;
			}
		}
		return !1;
	}
	floatingBounds() {
		return this.doc.writeBounds(this.edit?.layerId ?? this.activeLayerId, this.edit?.frameId ?? this.activeFrameId);
	}
	get floatingNeverFits() {
		let e = this.floating;
		if (!e || !this.doc.host) return !1;
		let t = this.floatingBounds(), n = Infinity, r = Infinity, i = -Infinity, a = -Infinity;
		for (let t = 0; t < e.buffer.height; t++) for (let o = 0; o < e.buffer.width; o++) e.buffer.data[t * e.buffer.width + o] >>> 24 && (n = Math.min(n, o), r = Math.min(r, t), i = Math.max(i, o), a = Math.max(a, t));
		return i >= n && (i - n + 1 > t.w || a - r + 1 > t.h);
	}
	warnIfNeverFits() {
		this.floatingNeverFits && this.events.emit("refused", {
			code: "clipped",
			message: "This is larger than the piece, so it cannot be placed here. Press Escape to cancel."
		});
	}
	placeFloating() {
		return this.floating ? this.floatingOverhangs ? (this.events.emit("refused", {
			code: "clipped",
			message: "Part of the selection is outside this piece. Move it inside, or press Escape to cancel."
		}), !1) : this.commitFloating() : !1;
	}
	commitFloating() {
		if (!this.floating) return !0;
		if (this.floatingOverhangs) return this.cancelFloating(), this.events.emit("refused", {
			code: "clipped",
			message: "The selection did not fit this piece, so it was put back."
		}), !1;
		let e = this.edit;
		return this.edit = null, this.floating = null, this.floatingSource = null, this.implicitTransformSelection && (this.selection = null), this.implicitTransformSelection = !1, e?.commit(), this.syncDirty(), this.events.emit("overlay", void 0), this.events.emit("state", void 0), !e?.commitRefused;
	}
	cancelFloating() {
		if (!this.floating) return;
		this.edit?.cancel(), this.edit = null;
		let e = this.floating.lifted, t = this.floatingSource;
		this.floating = null, this.floatingSource = null, this.selection = this.implicitTransformSelection ? null : e ? t : this.preFloatSelection, this.implicitTransformSelection = !1, this.stroking = !1, this.dragOffset = null, this.syncDirty(), this.events.emit("overlay", void 0), this.events.emit("state", void 0);
	}
	transform(e) {
		if (this.stroking || !this.canPaint()) return;
		if (!this.selection && !this.floating && !this.toolAllowed("move")) return this.refuseTool("move");
		let t = this.floating !== null;
		if (!this.floating) {
			let t = !this.selection;
			this.lift(e === "flipH" ? "Flip horizontally" : e === "flipV" ? "Flip vertically" : "Rotate"), this.implicitTransformSelection = t && this.floating !== null;
		}
		let n = this.floating;
		if (!n) return;
		let r = e === "flipH" ? v : e === "flipV" ? y : ae, i = r(n.buffer);
		e === "rotate" && (n.x += Math.trunc((n.buffer.width - i.width) / 2), n.y += Math.trunc((n.buffer.height - i.height) / 2)), n.buffer = i, n.mask = r(n.mask), this.selection = fe(this.doc.width, this.doc.height, n), this.renderFloating();
		let a = this.doc.host ? !this.floatingOverhangs : n.x >= 0 && n.y >= 0 && n.x + n.buffer.width <= this.doc.width && n.y + n.buffer.height <= this.doc.height;
		!t && a ? this.commitFloating() : (this.syncDirty(), this.warnIfNeverFits()), this.events.emit("state", void 0);
	}
	deleteSelection() {
		if (this.stroking) return;
		if (this.floating) {
			this.floating.buffer = new s(this.floating.buffer.width, this.floating.buffer.height), this.renderFloating(), this.commitFloating(), this.selection = null, this.events.emit("overlay", void 0);
			return;
		}
		if (!this.selection || !this.canPaint()) return;
		let e = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, "Delete"), t = this.selection;
		for (let n = 0; n < t.mask.length; n++) t.mask[n] && (e.buffer.data[n] = 0);
		e.touch(t.bounds), e.commit();
	}
	cropToSelection() {
		if (!this.selection) return;
		this.commitFloating();
		let e = this.selection.bounds;
		this.selection = null, this.doc.crop(e);
	}
	copy() {
		let e = this.readCel(), t = this.floating ? this.floating.buffer.clone() : this.selection ? this.selection.extract(e) : e.clone();
		return this.clipboard = t, t;
	}
	cut() {
		if (!this.selection && !this.floating) return this.events.emit("notice", {
			message: "Select an area first, then cut it.",
			tone: "info"
		}), null;
		let e = this.copy();
		return this.deleteSelection(), e;
	}
	paste(e = this.clipboard, t) {
		if (this.stroking || !e) return;
		if (!this.toolAllowed("move")) return this.refuseTool("move");
		if (!this.doc.can("paste")) {
			try {
				this.doc.requireCapability("paste");
			} catch {}
			return;
		}
		if (!this.canPaint()) return;
		this.commitFloating(), this.preFloatSelection = this.selection, this.tool !== "move" && this.tool !== "select" && this.setTool("move");
		let n = t?.x ?? Math.max(0, Math.floor((this.doc.width - e.width) / 2)), r = t?.y ?? Math.max(0, Math.floor((this.doc.height - e.height) / 2));
		this.edit = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, "Paste");
		let i = new s(e.width, e.height);
		i.data.fill(1), this.floating = {
			buffer: e.clone(),
			mask: i,
			x: n,
			y: r,
			lifted: !1
		}, this.selection = fe(this.doc.width, this.doc.height, this.floating), this.renderFloating(), this.syncDirty(), this.warnIfNeverFits(), this.events.emit("state", void 0);
	}
	preFloatSelection = null;
	undo() {
		if (this.floating) return this.cancelFloating();
		if (this.stroking) return this.cancelStroke();
		this.doc.history.undo();
	}
	redo() {
		this.stroking || (this.commitFloating(), this.doc.history.redo());
	}
	addLayer() {
		this.doc.requireCapability("layers"), this.commitFloating();
		let e = this.doc.layerIndex(this.activeLayerId) + 1, t = this.doc.addLayer(void 0, e);
		this.activeLayerId = t.id, this.events.emit("state", void 0);
	}
	addFrame(e = !0) {
		this.doc.requireCapability("frames"), this.commitFloating();
		let t = this.doc.frameIndex(this.activeFrameId), n = this.doc.addFrame(t, e ? this.activeFrameId : void 0);
		this.setActiveFrame(n.id);
	}
	destroy() {
		this.cancelStroke(), this.doc.onRefusal = null, this.doc.history.onChange = null, this.doc.beforeStructuralChange = null, this.unsubscribe?.(), this.events.clear();
	}
};
function fe(e, t, n) {
	let r = new Uint8Array(e * t), { mask: i } = n;
	for (let a = 0; a < i.height; a++) {
		let o = a + n.y;
		if (!(o < 0 || o >= t)) for (let t = 0; t < i.width; t++) {
			let s = t + n.x;
			s < 0 || s >= e || i.data[a * i.width + t] && (r[o * e + s] = 1);
		}
	}
	return l.fromMask(e, t, r);
}
// src/io/browser.ts
function pe(e, t) {
	if (typeof OffscreenCanvas < "u") return new OffscreenCanvas(e, t);
	let n = document.createElement("canvas");
	return n.width = e, n.height = t, n;
}
function me(e) {
	let t = e.getContext("2d", { willReadFrequently: !0 });
	if (!t) throw new A("Canvas 2D is not available in this browser.");
	return t;
}
async function he(e) {
	let t = (e, t) => e > 4096 || t > 4096;
	if (typeof ImageData < "u" && e instanceof ImageData) {
		if (t(e.width, e.height)) throw new A(`The image is ${e.width}×${e.height}; the largest canvas is ${a}×${a}.`);
		return s.fromRGBA(e.width, e.height, e.data);
	}
	if (e instanceof Blob && e.size > 268435456) throw new A("This file is too large to open (over 256 MB).");
	let n;
	try {
		if (typeof e == "string" || e instanceof URL) {
			let t = await fetch(String(e));
			if (!t.ok) throw new A(`Could not load the image (HTTP ${t.status}).`);
			if (Number(t.headers.get("content-length")) > 268435456) throw new A("This image is too large to open (over 256 MB).");
			let r = await t.blob();
			if (r.size > 268435456) throw new A("This image is too large to open (over 256 MB).");
			n = await createImageBitmap(r, {
				premultiplyAlpha: "none",
				colorSpaceConversion: "none"
			});
		} else n = e instanceof Blob ? await createImageBitmap(e, {
			premultiplyAlpha: "none",
			colorSpaceConversion: "none"
		}) : e;
	} catch (t) {
		throw t instanceof A ? t : (typeof e == "string" || e instanceof URL) && /^https?:/i.test(String(e)) && !String(e).startsWith(location.origin) ? new A("Could not load the image. The image server must allow cross-origin access (CORS); otherwise pass the image as a File or Blob.") : new A("This file could not be read as an image. Try a PNG, GIF, JPEG or WebP.");
	}
	let r = n !== e && "close" in n && typeof n.close == "function";
	try {
		let e = "naturalWidth" in n && n.naturalWidth ? n.naturalWidth : n.width, r = "naturalHeight" in n && n.naturalHeight ? n.naturalHeight : n.height;
		if (!e || !r) throw new A("The image is empty.");
		if (t(e, r)) throw new A(`The image is ${e}×${r}; the largest canvas is ${a}×${a}.`);
		let i = me(pe(e, r));
		i.imageSmoothingEnabled = !1, i.drawImage(n, 0, 0);
		let o = i.getImageData(0, 0, e, r);
		return s.fromRGBA(e, r, o.data);
	} finally {
		r && n.close();
	}
}
async function N(e) {
	let t = pe(e.width, e.height), n = me(t), r = new Uint8ClampedArray(e.width * e.height * 4);
	return r.set(e.bytes()), n.putImageData(new ImageData(r, e.width, e.height), 0, 0), "convertToBlob" in t ? t.convertToBlob({ type: "image/png" }) : new Promise((e, n) => t.toBlob((t) => t ? e(t) : n(/* @__PURE__ */ Error("PNG encoding failed.")), "image/png"));
}
function P(e, t) {
	let n = URL.createObjectURL(e), r = document.createElement("a");
	r.href = n, r.download = t, r.rel = "noopener", r.style.display = "none", document.body.append(r), r.click(), r.remove(), setTimeout(() => URL.revokeObjectURL(n), 3e4);
}
async function F(e) {
	if (!navigator.clipboard || typeof ClipboardItem > "u") return !1;
	try {
		let t = await N(e);
		return await navigator.clipboard.write([new ClipboardItem({ "image/png": t })]), !0;
	} catch {
		return !1;
	}
}
function ge(e) {
	let t = e.clipboardData?.items;
	if (!t) return null;
	for (let e of t) if (e.kind === "file" && e.type.startsWith("image/")) return e.getAsFile();
	return null;
}
function _e(e) {
	return new Promise((t) => {
		let n = document.createElement("input");
		n.type = "file", n.accept = e, n.style.display = "none", n.addEventListener("change", () => {
			t(n.files?.[0] ?? null), n.remove();
		}), n.addEventListener("cancel", () => {
			t(null), n.remove();
		}), document.body.append(n), n.click();
	});
}
function I(e) {
	return e.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 80) || "untitled";
}
// src/ui/dom.ts
function L(e, t = {}, ...n) {
	let r = document.createElement(e);
	for (let [e, n] of Object.entries(t)) if (n != null && n !== !1) {
		if (e.startsWith("on") && typeof n == "function") {
			let t = n;
			r.addEventListener(e.slice(2).toLowerCase(), (e) => {
				try {
					let n = t(e);
					n instanceof Promise && n.catch((e) => ve(r, e));
				} catch (e) {
					ve(r, e);
				}
			});
		} else e === "class" ? r.className = String(n) : e === "html" ? r.innerHTML = String(n) : e === "style" ? r.style.cssText = String(n) : n === !0 ? r.setAttribute(e, "") : r.setAttribute(e, String(n));
	}
	for (let e of n.flat()) e != null && e !== !1 && r.append(e);
	return r;
}
function ve(e, t) {
	e.dispatchEvent(new CustomEvent("pixiful-error", {
		detail: t,
		bubbles: !0,
		composed: !0
	}));
}
function R(e) {
	for (; e.firstChild;) e.firstChild.remove();
}
var z = typeof navigator < "u" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent), B = z ? "⌘" : "Ctrl+", V = z ? "⌥" : "Alt+", H = z ? "⇧" : "Shift+";
// src/ui/colorpicker.ts
function ye(e, t) {
	let n = ce(e), r = u(e), i = !1, a = L("div", { class: "knob" }), o = L("div", { class: "knob" }), s = L("div", { class: "knob" }), c = L("div", {
		class: "sv",
		role: "slider",
		"aria-label": "Saturation and brightness",
		tabindex: 0
	}, a), l = L("div", {
		class: "hue",
		role: "slider",
		"aria-label": "Hue",
		"aria-valuemin": 0,
		"aria-valuemax": 360,
		tabindex: 0
	}, o), d = L("div", {
		class: "alpha",
		role: "slider",
		"aria-label": "Opacity",
		"aria-valuemin": 0,
		"aria-valuemax": 255,
		tabindex: 0
	}, s), f = L("input", {
		type: "text",
		"aria-label": "Hex colour",
		spellcheck: "false",
		autocomplete: "off",
		maxlength: 9
	}), p = L("span", {
		class: "sr-only",
		role: "status"
	}), m = L("div", { class: "preview-chip checks" }), h = () => x(n, r), g = (e) => {
		let t = h();
		c.style.setProperty("--h", String(Math.round(n.h))), a.style.left = `${n.s * 100}%`, a.style.top = `${(1 - n.v) * 100}%`, o.style.left = `${n.h / 360 * 100}%`, s.style.left = `${r / 255 * 100}%`, d.style.setProperty("--opaque", k(le(t, 255))), m.style.setProperty("--c", k(t)), l.setAttribute("aria-valuenow", String(Math.round(n.h))), d.setAttribute("aria-valuenow", String(r)), c.setAttribute("aria-valuetext", `saturation ${Math.round(n.s * 100)}%, brightness ${Math.round(n.v * 100)}%`), e && (f.value = k(t), f.removeAttribute("aria-invalid"));
	}, _ = () => {
		g(!0), t(h());
	}, v = (e, t) => {
		e.addEventListener("pointerdown", (n) => {
			if (i) return;
			i = !0;
			let r = n.pointerId;
			e.setPointerCapture(r), e.focus({ preventScroll: !0 });
			let a = (n) => {
				if (n.pointerId !== r) return;
				let i = e.getBoundingClientRect();
				t(Math.min(1, Math.max(0, (n.clientX - i.left) / i.width)), Math.min(1, Math.max(0, (n.clientY - i.top) / i.height))), _();
			}, o = (t) => {
				t.pointerId === r && (i = !1, e.removeEventListener("pointermove", a), e.removeEventListener("pointerup", o), e.removeEventListener("pointercancel", o), e.removeEventListener("lostpointercapture", o));
			};
			e.addEventListener("pointermove", a), e.addEventListener("pointerup", o), e.addEventListener("pointercancel", o), e.addEventListener("lostpointercapture", o), a(n);
		});
	};
	v(c, (e, t) => {
		n = {
			...n,
			s: e,
			v: 1 - t
		};
	}), v(l, (e) => {
		n = {
			...n,
			h: e * 360
		};
	}), v(d, (e) => {
		r = Math.round(e * 255);
	});
	let y = (e, t) => e.addEventListener("keydown", (e) => {
		let n = {
			ArrowRight: [1, !1],
			ArrowLeft: [-1, !1],
			ArrowUp: [1, !0],
			ArrowDown: [-1, !0]
		}[e.key];
		n && (e.preventDefault(), e.stopPropagation(), t(n[0], e.shiftKey, n[1]), _());
	});
	y(c, (e, t, r) => {
		let i = t ? .1 : .01;
		n = r ? {
			...n,
			v: Math.min(1, Math.max(0, n.v + e * i))
		} : {
			...n,
			s: Math.min(1, Math.max(0, n.s + e * i))
		};
	}), y(l, (e, t) => {
		n = {
			...n,
			h: (n.h + e * (t ? 15 : 1) + 360) % 360
		};
	}), y(d, (e, t) => {
		r = Math.min(255, Math.max(0, r + e * (t ? 16 : 1)));
	});
	let b = (e) => {
		let i = f.value.trim().replace(/^#/, ""), a = i.length === 6 || i.length === 8, o = E(i);
		if (o === null || !a && !e) {
			e && (f.setAttribute("aria-invalid", "true"), p.textContent = "Enter a valid hex colour.");
			return;
		}
		let s = ce(o);
		n = s.s === 0 ? {
			...s,
			h: n.h
		} : s, r = u(o), f.removeAttribute("aria-invalid"), p.textContent = "", g(e), t(h());
	};
	f.addEventListener("input", () => b(!1)), f.addEventListener("change", () => b(!0)), f.addEventListener("keydown", (e) => {
		e.key === "Enter" && (e.preventDefault(), b(!0)), e.key !== "Escape" && e.stopPropagation();
	}), g(!0);
	let S = L("div", { class: "picker" }, c, l, d, L("div", { class: "row" }, m, f), p);
	return {
		el: S,
		set(e) {
			if (e === h() || i) return;
			let t = ce(e);
			n = t.s === 0 ? {
				...t,
				h: n.h
			} : t, r = u(e);
			let a = S.getRootNode();
			g(a.activeElement !== f);
		}
	};
}
// src/ui/icons.ts
var be = {
	pencil: "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /> <path d=\"m15 5 4 4\" />",
	eraser: "<path d=\"M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21\" /> <path d=\"m5.082 11.09 8.828 8.828\" />",
	fill: "<path d=\"M11 7 6 2\" /> <path d=\"M18.992 12H2.041\" /> <path d=\"M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595\" /> <path d=\"m8.5 4.5 2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33\" />",
	picker: "<path d=\"m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12\" /> <path d=\"m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z\" /> <path d=\"m2 22 .414-.414\" />",
	shape: "<path d=\"M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z\" /> <rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\" /> <circle cx=\"17.5\" cy=\"17.5\" r=\"3.5\" />",
	line: "<path d=\"M22 2 2 22\" />",
	rect: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />",
	ellipse: "<circle cx=\"12\" cy=\"12\" r=\"10\" />",
	select: "<path d=\"M5 3a2 2 0 0 0-2 2\" /> <path d=\"M19 3a2 2 0 0 1 2 2\" /> <path d=\"M21 19a2 2 0 0 1-2 2\" /> <path d=\"M5 21a2 2 0 0 1-2-2\" /> <path d=\"M9 3h1\" /> <path d=\"M9 21h1\" /> <path d=\"M14 3h1\" /> <path d=\"M14 21h1\" /> <path d=\"M3 9v1\" /> <path d=\"M21 9v1\" /> <path d=\"M3 14v1\" /> <path d=\"M21 14v1\" />",
	wand: "<path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\" /> <path d=\"m14 7 3 3\" /> <path d=\"M5 6v4\" /> <path d=\"M19 14v4\" /> <path d=\"M10 2v2\" /> <path d=\"M7 8H3\" /> <path d=\"M21 16h-4\" /> <path d=\"M11 3H9\" />",
	move: "<path d=\"M12 2v20\" /> <path d=\"m15 19-3 3-3-3\" /> <path d=\"m19 9 3 3-3 3\" /> <path d=\"M2 12h20\" /> <path d=\"m5 9-3 3 3 3\" /> <path d=\"m9 5 3-3 3 3\" />",
	hand: "<path d=\"M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2\" /> <path d=\"M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2\" /> <path d=\"M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8\" /> <path d=\"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15\" />",
	undo: "<path d=\"M9 14 4 9l5-5\" /> <path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\" />",
	redo: "<path d=\"m15 14 5-5-5-5\" /> <path d=\"M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13\" />",
	layers: "<path d=\"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z\" /> <path d=\"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12\" /> <path d=\"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17\" />",
	eye: "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />",
	eyeOff: "<path d=\"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49\" /> <path d=\"M14.084 14.158a3 3 0 0 1-4.242-4.242\" /> <path d=\"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143\" /> <path d=\"m2 2 20 20\" />",
	lock: "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\" /> <path d=\"M7 11V7a5 5 0 0 1 10 0v4\" />",
	unlock: "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\" /> <path d=\"M7 11V7a5 5 0 0 1 9.9-1\" />",
	plus: "<path d=\"M5 12h14\" /> <path d=\"M12 5v14\" />",
	minus: "<path d=\"M5 12h14\" />",
	trash: "<path d=\"M10 11v6\" /> <path d=\"M14 11v6\" /> <path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /> <path d=\"M3 6h18\" /> <path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />",
	duplicate: "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /> <path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />",
	play: "<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\" />",
	pause: "<rect x=\"14\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\" /> <rect x=\"5\" y=\"3\" width=\"5\" height=\"18\" rx=\"1\" />",
	prev: "<path d=\"M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432z\" /> <path d=\"M3 20V4\" />",
	next: "<path d=\"M21 4v16\" /> <path d=\"M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z\" />",
	onion: "<path d=\"M15 10v1\" /> <path d=\"M7.528 20.472a1.6 1.6 0 012.277 0l1.057 1.056a1.6 1.6 0 002.276 0l1.057-1.056a1.6 1.6 0 012.277 0l1.114 1.114a1.4 1.4 0 002.414-1V10a8 8 0 00-16 0v10.586a1.4 1.4 0 002.414 1z\" /> <path d=\"M9 10v1\" />",
	grid: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" /> <path d=\"M3 9h18\" /> <path d=\"M3 15h18\" /> <path d=\"M9 3v18\" /> <path d=\"M15 3v18\" />",
	download: "<path d=\"M12 15V3\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /> <path d=\"m7 10 5 5 5-5\" />",
	share: "<path d=\"M12 2v13\" /> <path d=\"m16 6-4-4-4 4\" /> <path d=\"M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8\" />",
	more: "<circle cx=\"12\" cy=\"12\" r=\"1\" /> <circle cx=\"19\" cy=\"12\" r=\"1\" /> <circle cx=\"5\" cy=\"12\" r=\"1\" />",
	close: "<path d=\"M18 6 6 18\" /> <path d=\"m6 6 12 12\" />",
	chevronDown: "<path d=\"m6 9 6 6 6-6\" />",
	flipH: "<path d=\"M10 12H8\" /> <path d=\"M16 12h-2\" /> <path d=\"M22 12h-2\" /> <path d=\"M4 12H2\" /> <path d=\"M7.298 20.288A1 1 0 0 0 8 22h8a1 1 0 0 0 .703-1.712l-3.991-3.99a1 1 0 0 0-1.424-.001z\" /> <path d=\"M7.298 3.712A1 1 0 0 1 8 2h8a1 1 0 0 1 .703 1.712l-3.991 3.99a1 1 0 0 1-1.424.001z\" />",
	flipV: "<path d=\"M12 14v2\" /> <path d=\"M12 20v2\" /> <path d=\"M12 2v2\" /> <path d=\"M12 8v2\" /> <path d=\"M20.288 16.703A1 1 0 0 0 22 16V8a1 1 0 0 0-1.712-.703l-3.99 3.991a1 1 0 0 0-.001 1.424z\" /> <path d=\"M3.712 16.703A1 1 0 0 1 2 16V8a1 1 0 0 1 1.712-.703l3.99 3.991a1 1 0 0 1 .001 1.424z\" />",
	rotate: "<path d=\"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8\" /> <path d=\"M21 3v5h-5\" />",
	crop: "<path d=\"M6 2v14a2 2 0 0 0 2 2h14\" /> <path d=\"M18 22V8a2 2 0 0 0-2-2H2\" />",
	merge: "<path d=\"m8 6 4-4 4 4\" /> <path d=\"M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22\" /> <path d=\"m20 22-5-5\" />",
	frames: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" /> <path d=\"M7 3v18\" /> <path d=\"M3 7.5h4\" /> <path d=\"M3 12h18\" /> <path d=\"M3 16.5h4\" /> <path d=\"M17 3v18\" /> <path d=\"M17 7.5h4\" /> <path d=\"M17 16.5h4\" />",
	help: "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M9 9.5a3 2.5 0 016 0c0 2-2 2-3 3.5\" /> <path d=\"M12 17h.01\" />",
	fit: "<path d=\"M8 3H5a2 2 0 0 0-2 2v3\" /> <path d=\"M21 8V5a2 2 0 0 0-2-2h-3\" /> <path d=\"M3 16v3a2 2 0 0 0 2 2h3\" /> <path d=\"M16 21h3a2 2 0 0 0 2-2v-3\" />",
	check: "<path d=\"M20 6 9 17l-5-5\" />",
	folder: "<path d=\"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2\" />",
	save: "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\" /> <path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\" /> <path d=\"M7 3v4a1 1 0 0 0 1 1h7\" />",
	palette: "<path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\" /> <circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" />",
	pin: "<path d=\"M12 17v5\" /> <path d=\"M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z\" />",
	sun: "<circle cx=\"12\" cy=\"12\" r=\"4\" /> <path d=\"M12 2v2\" /> <path d=\"M12 20v2\" /> <path d=\"m4.93 4.93 1.41 1.41\" /> <path d=\"m17.66 17.66 1.41 1.41\" /> <path d=\"M2 12h2\" /> <path d=\"M20 12h2\" /> <path d=\"m6.34 17.66-1.41 1.41\" /> <path d=\"m19.07 4.93-1.41 1.41\" />",
	moon: "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />",
	swap: "<path d=\"M8 3 4 7l4 4\" /> <path d=\"M4 7h16\" /> <path d=\"m16 21 4-4-4-4\" /> <path d=\"M20 17H4\" />",
	sliders: "<path d=\"M10 5H3\" /> <path d=\"M12 19H3\" /> <path d=\"M14 3v4\" /> <path d=\"M16 17v4\" /> <path d=\"M21 12h-9\" /> <path d=\"M21 19h-5\" /> <path d=\"M21 5h-7\" /> <path d=\"M8 10v4\" /> <path d=\"M8 12H3\" />",
	image: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" /> <circle cx=\"9\" cy=\"9\" r=\"2\" /> <path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\" />",
	ruler: "<path d=\"M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z\" /> <path d=\"m14.5 12.5 2-2\" /> <path d=\"m11.5 9.5 2-2\" /> <path d=\"m8.5 6.5 2-2\" /> <path d=\"m17.5 15.5 2-2\" />",
	keyboard: "<path d=\"M10 8h.01\" /> <path d=\"M12 12h.01\" /> <path d=\"M14 8h.01\" /> <path d=\"M16 12h.01\" /> <path d=\"M18 8h.01\" /> <path d=\"M6 8h.01\" /> <path d=\"M7 16h10\" /> <path d=\"M8 12h.01\" /> <rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\" />",
	file: "<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\" /> <path d=\"M14 2v5a1 1 0 0 0 1 1h5\" />",
	pixelPerfect: "<circle cx=\"19\" cy=\"5\" r=\"2\" /> <circle cx=\"5\" cy=\"19\" r=\"2\" /> <path d=\"M5 17A12 12 0 0 1 17 5\" />",
	square: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />",
	round: "<circle cx=\"12\" cy=\"12\" r=\"10\" />",
	contiguous: "<path d=\"M11 7 6 2\" /> <path d=\"M18.992 12H2.041\" /> <path d=\"M21.145 18.38A3.34 3.34 0 0 1 20 16.5a3.3 3.3 0 0 1-1.145 1.88c-.575.46-.855 1.02-.855 1.595A2 2 0 0 0 20 22a2 2 0 0 0 2-2.025c0-.58-.285-1.13-.855-1.595\" /> <path d=\"m8.5 4.5 2.148-2.148a1.205 1.205 0 0 1 1.704 0l7.296 7.296a1.205 1.205 0 0 1 0 1.704l-7.592 7.592a3.615 3.615 0 0 1-5.112 0l-3.888-3.888a3.615 3.615 0 0 1 0-5.112L5.67 7.33\" />",
	global: "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /> <path d=\"M20 2v4\" /> <path d=\"M22 4h-4\" /> <circle cx=\"4\" cy=\"20\" r=\"2\" />",
	filled: "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" fill=\"currentColor\" />"
};
function U(e, t = "") {
	return `<svg class="icon ${t}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${be[e]}</svg>`;
}
Object.keys(be);
// src/ui/host-chrome.ts
function W(e) {
	return L("span", { class: "select-box" }, e, L("span", {
		class: "chev",
		html: U("chevronDown")
	}));
}
function xe(e, t) {
	e.textContent !== t && (e.textContent = t);
}
function Se(e, t) {
	let n = new Map([...e.options].map((e) => [e.value, e])), r = e.firstElementChild;
	for (let { label: i, value: a, disabled: o } of t) {
		let t = n.get(a) ?? L("option", { value: a });
		n.delete(a), xe(t, i), t.disabled !== !!o && (t.disabled = !!o), t === r ? r = r.nextElementSibling : e.insertBefore(t, r);
	}
	for (let e of n.values()) e.remove();
}
function Ce(e) {
	let t = e, n = L("span", { class: "host-control-label" }), r = L("select", {
		"data-host-select": !0,
		onchange: () => {
			try {
				return t.onChange(r.value);
			} finally {
				r.value = t.value;
			}
		}
	});
	return {
		node: L("label", { class: "host-select" }, n, W(r)),
		kind: "select",
		update(e) {
			e.kind === "select" && (t = e, xe(n, e.label), r.getAttribute("aria-label") !== e.label && r.setAttribute("aria-label", e.label), r.disabled = !!e.disabled, Se(r, e.options), r.value !== e.value && (r.value = e.value));
		}
	};
}
function we(e) {
	let t = e, n = L("span", { hidden: !0 }), r = L("span"), i, a = L("button", {
		type: "button",
		class: "host-button",
		onclick: () => t.onClick()
	}, n, r);
	return {
		node: a,
		kind: "button",
		update(e) {
			if (e.kind !== "button") return;
			t = e, r.textContent !== e.label && (r.textContent = e.label), i !== e.icon && (i = e.icon, n.hidden = !i, n.innerHTML = i ? U(i) : ""), a.disabled !== !!e.disabled && (a.disabled = !!e.disabled);
			let o = e.pressed === void 0 ? null : String(e.pressed);
			a.getAttribute("aria-pressed") !== o && (o === null ? a.removeAttribute("aria-pressed") : a.setAttribute("aria-pressed", o));
		}
	};
}
var G = class {
	container;
	entries = /* @__PURE__ */ new Map();
	constructor(e) {
		this.container = e;
	}
	update(e = []) {
		let t = this.container.getRootNode(), n = t instanceof ShadowRoot ? t.activeElement : null, r = new Set(this.entries.keys()), i = this.container.firstElementChild;
		for (let t of e) {
			r.delete(t.id);
			let e = this.entries.get(t.id);
			if (e?.kind !== t.kind) {
				let n = e?.node;
				e = t.kind === "select" ? Ce(t) : we(t), this.entries.set(t.id, e), i === n && (i = n.nextElementSibling), n?.remove();
			}
			e.update(t), e.node === i ? i = i.nextElementSibling : this.container.insertBefore(e.node, i);
		}
		for (let e of r) this.entries.get(e)?.node.remove(), this.entries.delete(e);
		n instanceof HTMLElement && t instanceof ShadowRoot && !t.activeElement && this.container.contains(n) && !n.matches(":disabled") && n.focus({ preventScroll: !0 });
	}
}, Te = "\n:host {\n  display: block;\n  position: relative;\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n  contain: layout paint;\n  color-scheme: dark;\n\n  /* matte & surfaces (dark) */\n  --pixiful-matte: #161618;\n  --pixiful-surface: rgba(38, 38, 42, 0.94);\n  --pixiful-surface-solid: #26262a;\n  --pixiful-surface-2: #2f2f34;\n  --pixiful-seg-on: #3a3a3f;\n  --pixiful-border: rgba(255, 255, 255, 0.1);\n  --pixiful-separator: rgba(255, 255, 255, 0.1);\n  --pixiful-fill: rgba(118, 118, 128, 0.24);\n  --pixiful-fill-2: rgba(118, 118, 128, 0.16);\n  --pixiful-hover: rgba(255, 255, 255, 0.08);\n  --pixiful-press: rgba(255, 255, 255, 0.14);\n  /* labels */\n  --pixiful-label: rgba(255, 255, 255, 0.92);\n  --pixiful-label-2: rgba(235, 235, 245, 0.68);\n  --pixiful-label-3: rgba(235, 235, 245, 0.46);\n  /* accent: indicator vs. fill behind white text (AA) */\n  --pixiful-accent: #0a84ff;\n  --pixiful-accent-fill: #0062cc;\n  --pixiful-accent-fill-hover: #0a6fe0;\n  --pixiful-accent-tint: rgba(10, 132, 255, 0.22);\n  --pixiful-on-accent: #ffffff;\n  --pixiful-danger: #ff6961;\n  --pixiful-success: #30d158;\n  /* canvas: the paper is light in both themes, so the drawing looks the same in each */\n  --pixiful-check-a: #e4e4e9;\n  --pixiful-check-b: #dbdbe1;\n  --pixiful-grid: rgba(0, 0, 0, 0.09);\n  --pixiful-artboard-shadow-color: rgba(0, 0, 0, 0.55);\n  /* tooltips */\n  --pixiful-tip: #3d3d43;\n  --pixiful-on-tip: rgba(255, 255, 255, 0.94);\n  /* hairline that keeps any swatch colour visible on the surface */\n  --pixiful-swatch-ring: inset 0 0 0 1px rgba(235, 235, 245, 0.42);\n  /* depth */\n  --pixiful-shadow: 0 8px 28px rgba(0, 0, 0, 0.38), 0 1px 3px rgba(0, 0, 0, 0.32);\n  --pixiful-shadow-pop: 0 18px 50px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35);\n  --pixiful-blur: none; /* surfaces are near-opaque; blur over a live canvas would cost frames for no visible effect */\n  /* geometry */\n  --pixiful-gap: 12px;\n  /* safe areas (notch, home indicator): opt-in via the safe-area attribute */\n  --pixiful-safe-t: 0px; --pixiful-safe-r: 0px; --pixiful-safe-b: 0px; --pixiful-safe-l: 0px;\n  --pixiful-edge-t: calc(var(--pixiful-gap) + var(--pixiful-safe-t));\n  --pixiful-edge-r: calc(var(--pixiful-gap) + var(--pixiful-safe-r));\n  --pixiful-edge-b: calc(var(--pixiful-gap) + var(--pixiful-safe-b));\n  --pixiful-edge-l: calc(var(--pixiful-gap) + var(--pixiful-safe-l));\n  --pixiful-ctl: 32px;\n  --pixiful-tool: 40px;\n  --pixiful-swatch: 28px;\n  /* palette bar: a swatch's target width and the dot drawn inside it */\n  --pixiful-quick: 30px;\n  --pixiful-quick-dot: 22px;\n  --pixiful-r-panel: 14px;\n  --pixiful-r-ctl: 8px;\n  /* type */\n  --pixiful-font: -apple-system, BlinkMacSystemFont, \"SF Pro Text\", system-ui, \"Segoe UI Variable Text\", \"Segoe UI\", Roboto, \"Helvetica Neue\", Arial, sans-serif;\n  --pixiful-ease: cubic-bezier(0.2, 0, 0, 1);\n  /* settles with a small overshoot: sheets arriving, a picked swatch, the active tool */\n  --pixiful-spring: cubic-bezier(0.3, 1.45, 0.5, 1);\n  --pixiful-dur: 200ms;\n  font: 400 13px/18px var(--pixiful-font);\n  letter-spacing: -0.006em;\n  -webkit-font-smoothing: antialiased;\n  font-variant-numeric: tabular-nums;\n}\n:host([safe-area]) {\n  --pixiful-safe-t: env(safe-area-inset-top, 0px); --pixiful-safe-r: env(safe-area-inset-right, 0px);\n  --pixiful-safe-b: env(safe-area-inset-bottom, 0px); --pixiful-safe-l: env(safe-area-inset-left, 0px);\n}\n:host([theme=\"light\"]) {\n  color-scheme: light;\n  --pixiful-matte: #ececf0;\n  --pixiful-surface: rgba(255, 255, 255, 0.95);\n  --pixiful-surface-solid: #ffffff;\n  --pixiful-surface-2: #f2f2f6;\n  --pixiful-seg-on: #ffffff;\n  --pixiful-border: rgba(0, 0, 0, 0.09);\n  --pixiful-separator: rgba(60, 60, 67, 0.16);\n  --pixiful-fill: rgba(118, 118, 128, 0.16);\n  --pixiful-fill-2: rgba(118, 118, 128, 0.1);\n  --pixiful-hover: rgba(0, 0, 0, 0.05);\n  --pixiful-press: rgba(0, 0, 0, 0.1);\n  --pixiful-label: rgba(0, 0, 0, 0.88);\n  --pixiful-label-2: rgba(60, 60, 67, 0.78);\n  --pixiful-label-3: rgba(60, 60, 67, 0.56);\n  --pixiful-accent: #007aff;\n  --pixiful-accent-fill: #0062cc;\n  --pixiful-accent-fill-hover: #0055b3;\n  --pixiful-accent-tint: rgba(0, 122, 255, 0.14);\n  --pixiful-danger: #d70015;\n  --pixiful-success: #248a3d;\n  --pixiful-check-a: #ffffff;\n  --pixiful-check-b: #f0f0f4;\n  --pixiful-grid: rgba(0, 0, 0, 0.07);\n  --pixiful-artboard-shadow-color: rgba(30, 30, 70, 0.18);\n  --pixiful-tip: #26262b;\n  --pixiful-on-tip: #ffffff;\n  --pixiful-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);\n  --pixiful-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);\n  --pixiful-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);\n}\n@media (prefers-color-scheme: light) {\n  /* identical to theme=\"light\" */\n  :host([theme=\"auto\"]) {\n    color-scheme: light;\n    --pixiful-matte: #ececf0;\n    --pixiful-surface: rgba(255, 255, 255, 0.95);\n    --pixiful-surface-solid: #ffffff;\n    --pixiful-surface-2: #f2f2f6;\n  --pixiful-seg-on: #ffffff;\n    --pixiful-border: rgba(0, 0, 0, 0.09);\n    --pixiful-separator: rgba(60, 60, 67, 0.16);\n    --pixiful-fill: rgba(118, 118, 128, 0.16);\n    --pixiful-fill-2: rgba(118, 118, 128, 0.1);\n    --pixiful-hover: rgba(0, 0, 0, 0.05);\n    --pixiful-press: rgba(0, 0, 0, 0.1);\n    --pixiful-label: rgba(0, 0, 0, 0.88);\n    --pixiful-label-2: rgba(60, 60, 67, 0.78);\n    --pixiful-label-3: rgba(60, 60, 67, 0.56);\n    --pixiful-accent: #007aff;\n    --pixiful-accent-fill: #0062cc;\n    --pixiful-accent-fill-hover: #0055b3;\n    --pixiful-accent-tint: rgba(0, 122, 255, 0.14);\n    --pixiful-danger: #d70015;\n    --pixiful-success: #248a3d;\n    --pixiful-check-a: #ffffff;\n    --pixiful-check-b: #f0f0f4;\n    --pixiful-grid: rgba(0, 0, 0, 0.07);\n    --pixiful-artboard-shadow-color: rgba(30, 30, 70, 0.18);\n    --pixiful-tip: #26262b;\n    --pixiful-on-tip: #ffffff;\n    --pixiful-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);\n    --pixiful-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);\n    --pixiful-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);\n  }\n}\n/* Touch and pen: Apple's 44 pt minimum */\n@media (pointer: coarse) {\n  :host { --pixiful-ctl: 44px; --pixiful-tool: 44px; --pixiful-swatch: 44px; --pixiful-quick: 44px; --pixiful-quick-dot: 30px; font-size: 15px; }\n  .colors .target { width: 44px !important; height: 44px !important; }\n  .colors .section-title button { height: 44px !important; min-width: 44px !important; }\n  .hue, .alpha { height: 28px !important; border-radius: 14px !important; }\n  .picker { padding-inline: 12px; }\n  .hue::before, .alpha::before { content: \"\"; position: absolute; inset: -8px 0; }\n  .knob { width: 24px !important; height: 24px !important; margin: -12px 0 0 -12px !important; }\n  input[type=\"range\"] { height: 44px; }\n  .timeline .ms input { height: 44px !important; }\n  .menu .kbd { display: none; }\n  .anchor-grid { grid-template-columns: repeat(3, 44px) !important; }\n  .anchor-grid button { width: 44px !important; height: 44px !important; }\n  dialog .presets button, dialog .seg button { height: 44px !important; min-width: 44px !important; }\n}\n@media (prefers-reduced-motion: reduce) {\n  :host { --pixiful-dur: 0ms; }\n  .tip, .stage[data-art-room=\"low\"] .start-hint { animation-duration: 1ms !important; }\n}\n/* Reduced transparency / increased contrast: fully opaque, stronger edges */\n@media (prefers-reduced-transparency: reduce) { :host { --pixiful-surface: var(--pixiful-surface-solid); --pixiful-blur: none; } }\n@media (prefers-contrast: more) {\n  :host { --pixiful-surface: var(--pixiful-surface-solid); --pixiful-blur: none; --pixiful-border: var(--pixiful-label-3); --pixiful-label-2: var(--pixiful-label); }\n}\n\n*, *::before, *::after { box-sizing: border-box; }\n[hidden] { display: none !important; }\n::selection { background: var(--pixiful-accent-tint); }\n* { scrollbar-width: thin; scrollbar-color: var(--pixiful-fill) transparent; }\n\n.app {\n  position: absolute; inset: 0;\n  overflow: hidden;\n  background: var(--pixiful-matte);\n  color: var(--pixiful-label);\n  container: pe / size;\n  user-select: none; -webkit-user-select: none;\n}\n\n/* ---------------------------------------------------------------- controls */\nbutton {\n  font: inherit; color: inherit; letter-spacing: inherit;\n  display: inline-flex; align-items: center; justify-content: center; gap: 6px;\n  height: var(--pixiful-ctl); min-width: var(--pixiful-ctl); padding: 0 10px;\n  border: 0; border-radius: var(--pixiful-r-ctl);\n  background: transparent; cursor: pointer;\n  -webkit-tap-highlight-color: transparent;\n}\nbutton.icon { padding: 0; width: var(--pixiful-ctl); }\n/* background-color only: swatches keep their colour layer under hover and press */\n@media (hover: hover) { button:hover:not(:disabled) { background-color: var(--pixiful-hover); } }\nbutton:active:not(:disabled) { background-color: var(--pixiful-press); }\nbutton:disabled { color: var(--pixiful-label-3); cursor: default; }\nbutton[aria-pressed=\"true\"] { background-color: var(--pixiful-fill); }\nbutton.labelled { font-weight: 600; padding: 0 12px 0 10px; }\nbutton.primary { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); font-weight: 600; padding: 0 14px; border-radius: 999px; }\nbutton.labelled.primary { padding: 0 14px 0 12px; }\n/* Export fills in once there is something to export. */\n@media (prefers-reduced-motion: no-preference) { .export-btn { transition: background-color 320ms var(--pixiful-ease), color 320ms var(--pixiful-ease); } }\nbutton.primary:hover:not(:disabled) { background: var(--pixiful-accent-fill-hover); }\nbutton.secondary { background: var(--pixiful-fill); font-weight: 600; padding: 0 14px; border-radius: 999px; }\nbutton.danger { color: var(--pixiful-danger); }\n:focus { outline: none; }\n:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }\n.icon svg, svg.icon { width: 20px; height: 20px; flex: none; }\n.sep { width: 1px; height: 18px; background: var(--pixiful-separator); margin: 0 6px; flex: none; }\n.muted { color: var(--pixiful-label-2); white-space: nowrap; }\n.value { font-weight: 600; min-width: 2.2em; text-align: center; }\n\n.seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--pixiful-fill-2); }\n.seg button { height: calc(var(--pixiful-ctl) - 4px); min-width: calc(var(--pixiful-ctl) - 4px); padding: 0 8px; border-radius: 7px; color: var(--pixiful-label-2); }\n.seg button[aria-checked=\"true\"] { background: var(--pixiful-seg-on); color: var(--pixiful-label); box-shadow: 0 1px 3px rgba(0,0,0,.18), 0 0 0 0.5px var(--pixiful-separator); }\n\ninput[type=\"text\"], input[type=\"number\"], select {\n  font: inherit; color: var(--pixiful-label);\n  height: var(--pixiful-ctl); padding: 0 10px;\n  border: 0; border-radius: var(--pixiful-r-ctl);\n  background: var(--pixiful-fill-2);\n  font-variant-numeric: tabular-nums;\n}\ninput[type=\"number\"] { width: 72px; }\ninput:focus-visible, select:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }\nselect { appearance: none; -webkit-appearance: none; padding-right: 28px; }\ninput[type=\"range\"] { accent-color: var(--pixiful-accent); width: 120px; height: var(--pixiful-ctl); margin: 0; }\n\n/* ---------------------------------------------------------------- stage */\n.stage { position: absolute; inset: 0; z-index: 0; touch-action: none; background: var(--pixiful-matte); }\n.stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }\n.stage canvas:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--pixiful-accent); }\n.drop {\n  position: absolute; inset: 16px; display: none; place-items: center;\n  border: 2px dashed var(--pixiful-accent); border-radius: 18px;\n  background: var(--pixiful-accent-tint); font-weight: 600; font-size: 15px;\n}\n.stage.dragging .drop { display: grid; }\n.start-hint {\n  position: absolute; left: var(--pixiful-art-x, 50%); top: calc(var(--pixiful-art-bottom, 50%) + 14px); translate: -50% 0;\n  max-width: calc(100% - 24px);\n  font-size: 12px; color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; z-index: 1; text-align: center;\n}\n.app.stroking .start-hint { display: none; }\n.start-hint .short, .stage[data-art-room=\"low\"] .start-hint .long { display: none; }\n.stage[data-art-room=\"low\"] .start-hint .short { display: inline; }\n/* Little room under the artboard: the cue sits on its lower edge on a plate (it goes at the first mark). */\n.stage[data-art-room=\"low\"] .start-hint {\n  top: calc(var(--pixiful-art-bottom, 50%) - 34px); padding: 3px 10px; border-radius: 999px;\n  background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow); z-index: 2;\n  /* It sits on the paper here, so it says its piece and leaves. */\n  animation: pe-hint-leave 600ms var(--pixiful-ease) 4s forwards;\n}\n@keyframes pe-hint-leave { to { opacity: 0; visibility: hidden; } }\n\n/* ---------------------------------------------------------------- floating groups */\n.float {\n  position: absolute;\n  z-index: 2;\n  background: var(--pixiful-surface);\n  -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);\n  border: 0.5px solid var(--pixiful-border);\n  box-shadow: var(--pixiful-shadow);\n}\n.bar {\n  top: var(--pixiful-edge-t);\n  display: flex; align-items: center; gap: 2px;\n  height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px;\n  border-radius: 999px;\n}\n.bar.lead { left: var(--pixiful-edge-l); }\n.bar.trail { right: var(--pixiful-edge-r); }\n.bar.trail .close-btn { flex: none; }\n.native-options { display: contents; }\n.bar.ctx { top: var(--pixiful-host-ctx-top, var(--pixiful-edge-t)); left: var(--pixiful-host-ctx-x, 50%); transform: translateX(-50%); padding: 0 8px 0 16px; gap: 8px; max-width: calc(100% - 2 * var(--pixiful-gap)); overflow-x: auto; scrollbar-width: none; }\n.bar.ctx:empty { display: none; }\n.bar.ctx:has(.host-options-inline:not([hidden])) { width: max-content; }\n.bar.ctx .tool-name { font-weight: 600; white-space: nowrap; }\n.bar.ctx .hint { color: var(--pixiful-label-2); white-space: nowrap; padding-right: 8px; }\n.doc-btn { font-weight: 600; gap: 4px; padding: 0 6px 0 12px; max-width: 26ch; border-radius: 999px; }\n.doc-btn .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.doc-btn .dot[hidden] { display: block !important; visibility: hidden; }\n.doc-btn .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--pixiful-label-3); flex: none; margin-left: 4px; }\n.doc-btn svg { width: 16px; height: 16px; color: var(--pixiful-label-2); }\n.doc-btn .doc-glyph { display: none; }\n.doc-btn .doc-glyph svg { width: 18px; height: 18px; color: var(--pixiful-label); }\n.bar button:not(.primary):not(.doc-btn) { border-radius: 999px; }\n.app:not(.has-history, [data-host-session]) .bar.lead .hist { display: none; }\n/* Host controls and the canvas keep their positions when history first becomes available. */\n.app[data-host-session]:not(.has-history) .bar.lead .hist { visibility: hidden; }\n/* Reserve the history space for fit, but paint only the document pill until history exists. */\n.app[data-host-session]:not(.has-history) .bar.lead {\n  background: transparent; border-color: transparent; box-shadow: none;\n  -webkit-backdrop-filter: none; backdrop-filter: none; pointer-events: none;\n}\n.app[data-host-session]:not(.has-history) .bar.lead .doc-btn { position: relative; pointer-events: auto; }\n.app[data-host-session]:not(.has-history) .bar.lead .doc-btn::before {\n  content: \"\"; position: absolute; inset: -6.5px; z-index: -1;\n  background: var(--pixiful-surface); border: 0.5px solid var(--pixiful-border);\n  -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);\n  box-shadow: var(--pixiful-shadow); border-radius: inherit; pointer-events: none;\n}\n:where(.app[data-host-session]) .bar.trail button.export-btn { padding: 0 14px 0 12px; }\n\n/* Host-supplied controls use the same floating capsule and native fields. */\n.host-controls {\n  left: calc(50% + (var(--pixiful-safe-l) - var(--pixiful-safe-r)) / 2);\n  transform: translateX(-50%);\n  max-width: calc(100% - var(--pixiful-edge-l) - var(--pixiful-edge-r));\n  width: max-content; height: auto; min-height: calc(var(--pixiful-ctl) + 12px); padding-block: 5px;\n  flex-wrap: wrap; justify-content: center; gap: 4px 6px; border-radius: 24px;\n}\n.host-controls > * { max-width: 100%; }\n.host-select { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }\n.host-select .select-box, .host-select select { min-width: calc(var(--pixiful-ctl) + 2ch); }\n.host-select select { cursor: pointer; }\n.host-select select:disabled { color: var(--pixiful-label-3); cursor: default; }\n.host-controls .host-select { min-width: min(100%, 112px); }\n.host-controls .host-select .select-box { max-width: min(21ch, 100%); }\n.host-control-label { min-width: 0; color: var(--pixiful-label-2); font-weight: 600; }\n.host-controls .host-control-label { padding-inline-start: 4px; overflow-wrap: anywhere; }\n.host-controls .host-button, .host-options-full .host-button {\n  min-height: var(--pixiful-ctl); height: auto; max-width: 100%; padding-block: 4px; text-align: start; overflow-wrap: anywhere;\n}\n.host-button > span:first-child { flex: none; }\n.host-options-inline .host-button { white-space: nowrap; flex: none; }\n.host-button svg { width: 16px; height: 16px; vertical-align: middle; }\n.host-options-inline { display: inline-flex; align-items: center; gap: 4px; flex: none; }\n.host-options-full { display: flex; flex-wrap: wrap; gap: 4px; }\n.host-options-full .host-select { width: 100%; justify-content: space-between; min-height: calc(var(--pixiful-ctl) + 8px); padding: 2px 4px 2px 10px; }\n.host-options-full .host-select .select-box { max-width: 65%; }\n.host-option-details { overflow-wrap: anywhere; }\n.host-option-details p { margin: 4px 10px 8px; color: var(--pixiful-label-2); }\n\n/* tool rail */\n.rail {\n  left: var(--pixiful-edge-l); top: var(--pixiful-rail-top, 50%); transform: var(--pixiful-rail-shift, translateY(-50%));\n  display: flex; flex-direction: column; align-items: center; gap: 4px;\n  padding: 6px; border-radius: calc(var(--pixiful-tool) / 2 + 6px);\n  max-height: calc(100% - 2 * (var(--pixiful-ctl) + 12px) - 4 * var(--pixiful-gap));\n  overflow-y: auto; scrollbar-width: none;\n}\n.rail button { width: var(--pixiful-tool); height: var(--pixiful-tool); min-width: 0; padding: 0; border-radius: 50%; flex: none; }\n.rail button svg { width: 21px; height: 21px; }\n.rail button[aria-pressed=\"true\"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }\n.rail .rule { width: 22px; height: 1px; background: var(--pixiful-separator); margin: 3px 0; flex: none; }\n.app.rail-2col .rail { display: grid; grid-template-columns: repeat(var(--pixiful-rail-cols, 2), var(--pixiful-tool)); gap: 4px; border-radius: 22px; overflow: visible; max-height: none; }\n.app.rail-2col .rail .rule { display: none; }\n/* Colour well: the colour you draw with, large, with the second colour tucked behind it. */\n.well { position: relative; width: var(--pixiful-tool); height: var(--pixiful-tool); min-width: 0; padding: 0; border-radius: 50%; flex: none; }\n.well .a, .well .b { position: absolute; border-radius: 50%; }\n.well[aria-expanded=\"true\"] { background: var(--pixiful-fill); }\n.well .b { width: 44%; height: 44%; right: 9%; bottom: 9%; box-shadow: var(--pixiful-swatch-ring); }\n.well .a { width: 62%; height: 62%; left: 9%; top: 9%; box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid); }\n\n/* palette bar */\n.palette {\n  left: var(--pixiful-pal-x, 50%); bottom: var(--pixiful-pal-b, var(--pixiful-edge-b)); translate: -50% 0;\n  display: flex; align-items: center; gap: 2px;\n  height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px 0 2px; border-radius: 999px;\n  max-width: var(--pixiful-pal-max, none);\n}\n.app.pal-off .palette { display: none; }\n.quick {\n  display: flex; align-items: center; flex: 0 1 auto; min-width: 0;\n  max-width: calc(12 * var(--pixiful-quick));\n  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain;\n}\n.quick::-webkit-scrollbar { display: none; }\n/* More colours wait off the edge: the strip fades where it continues. */\n.quick[data-more=\"r\"] { mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent); }\n.quick[data-more=\"l\"] { mask-image: linear-gradient(to left, #000 calc(100% - 22px), transparent); }\n.quick[data-more=\"lr\"] { mask-image: linear-gradient(to right, transparent, #000 22px, #000 calc(100% - 22px), transparent); }\n/* The button is the target; the dot inside it is the swatch. */\n.quick .swatch { width: var(--pixiful-quick); height: calc(var(--pixiful-ctl) + 8px); border-radius: 999px; flex: none; background: none; box-shadow: none; }\n.quick .swatch::before {\n  content: \"\"; width: var(--pixiful-quick-dot); height: var(--pixiful-quick-dot); border-radius: 50%;\n  background-image: linear-gradient(var(--c), var(--c)), conic-gradient(#c8c8cc 25%, #fff 0 50%, #c8c8cc 0 75%, #fff 0); background-size: 100% 100%, 10px 10px;\n  box-shadow: var(--pixiful-swatch-ring);\n}\n@media (hover: hover) {\n  .quick .swatch:hover:not(:disabled) { background: none; transform: none; }\n  .quick .swatch:hover::before { scale: 1.14; }\n}\n.quick .swatch:active:not(:disabled) { background: none; }\n.quick .swatch:focus-visible { outline-offset: -3px; }\n.quick .swatch[aria-selected=\"true\"] { box-shadow: none; }\n.quick .swatch[aria-selected=\"true\"]::before { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }\n.quick-options { display: none; }\n.checks { background-image: linear-gradient(var(--c), var(--c)), conic-gradient(#c8c8cc 25%, #fff 0 50%, #c8c8cc 0 75%, #fff 0); background-size: 100% 100%, 10px 10px; }\n\n/* zoom */\n.zoombar { right: var(--pixiful-edge-r); bottom: var(--pixiful-edge-b); display: flex; align-items: center; height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px; border-radius: 999px; }\n.zoombar button { border-radius: 999px; }\n.zoombar .zoom-btn { min-width: 52px; font-weight: 600; font-size: 12px; }\n.zoombar .coords { color: var(--pixiful-label-2); font-size: 12px; padding: 0 8px; min-width: 76px; text-align: center; }\n\n/* panels */\n.panel {\n  right: var(--pixiful-edge-r); top: calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px);\n  width: 272px; max-height: calc(100% - (var(--pixiful-gap) * 4 + var(--pixiful-ctl) * 2 + 20px));\n  display: flex; flex-direction: column; overflow: hidden;\n  border-radius: var(--pixiful-r-panel);\n  background: var(--pixiful-surface-solid);\n  -webkit-backdrop-filter: none; backdrop-filter: none;\n  animation: pe-fade var(--pixiful-dur) var(--pixiful-spring);\n}\n@keyframes pe-grow { from { opacity: 0; scale: 0.96; } to { opacity: 1; scale: 1; } }\n.panel header { display: flex; align-items: center; gap: 2px; padding: 8px 8px 4px 14px; }\n.panel h2 { flex: 1; margin: 0; font-size: 13px; font-weight: 600; }\n.panel header button { border-radius: 999px; }\n.panel footer { display: flex; align-items: center; gap: 2px; padding: 6px 8px 8px; border-top: 0.5px solid var(--pixiful-separator); }\n.panel footer .grow { flex: 1; }\n@keyframes pe-in { from { opacity: 0; scale: 0.96; } to { opacity: 1; scale: 1; } }\n@keyframes pe-pop { 0% { scale: 1; } 40% { scale: 1.22; } 100% { scale: 1; } }\n\n.layer-list { list-style: none; margin: 0; padding: 2px 6px 6px; overflow-y: auto; flex: 1 1 auto; min-height: 56px; }\n.layer { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 2px; border-radius: 10px; padding-right: 4px; }\n.layer + .layer { margin-top: 2px; }\n.layer:hover { background: var(--pixiful-hover); }\n.layer.selected { background: var(--pixiful-accent-tint); }\n.layer.selected .name { color: var(--pixiful-label); }\n.layer-select { justify-content: flex-start; gap: 10px; height: 52px; padding: 0 6px; min-width: 0; text-align: left; border-radius: 10px; }\n.layer-select:hover:not(:disabled), .layer-select:active:not(:disabled) { background: transparent; }\n.thumb, .frame canvas, .timeline .preview { background-color: var(--pixiful-check-a); background-image: conic-gradient(var(--pixiful-check-b) 25%, transparent 0 50%, var(--pixiful-check-b) 0 75%, transparent 0); background-size: 8px 8px; }\n.layer .thumb { flex: none; width: 38px; height: 38px; border-radius: 7px; image-rendering: pixelated; object-fit: contain; box-shadow: inset 0 0 0 0.5px var(--pixiful-border); }\n.layer .text { display: flex; flex-direction: column; min-width: 0; }\n.layer .name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.layer .sub { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); }\n.layer .name input { width: 100%; height: 24px; }\n.layer button.icon { width: 32px; height: 32px; border-radius: 8px; color: var(--pixiful-label-2); }\n.layer button.icon svg { width: 17px; height: 17px; }\n.layer button.icon[aria-pressed] { background: transparent; }\n.layer button.icon[aria-pressed=\"true\"] { color: inherit; }\n\n@media (pointer: coarse) { .layer button.icon { width: 44px; height: 44px; } }\n.layer.hidden-layer .thumb, .layer.hidden-layer .name { opacity: 0.5; }\n.layer-props { flex: none; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-top: 0.5px solid var(--pixiful-separator); }\n/* Short hosts: opacity stays in reach through the layer row; the list keeps its room. (After the base rule: same specificity.) */\n@container pe (max-height: 420px) { .layer-props { display: none; } }\n.layer-props input[type=\"range\"] { flex: 1; width: auto; }\n.layer-props output { width: 4ch; text-align: end; font-weight: 600; font-variant-numeric: tabular-nums; }\n\n/* timeline */\n.timeline {\n  left: var(--pixiful-tl-left, var(--pixiful-edge-l)); right: var(--pixiful-tl-right, var(--pixiful-edge-r)); bottom: var(--pixiful-edge-b);\n  width: fit-content; max-width: min(760px, calc(100% - var(--pixiful-tl-left, var(--pixiful-edge-l)) - var(--pixiful-tl-right, var(--pixiful-edge-r))));\n  margin-inline: auto;\n  display: flex; align-items: center; gap: 4px;\n  height: 76px; padding: 0 10px; border-radius: 20px;\n  animation: pe-fade var(--pixiful-dur) var(--pixiful-ease);\n}\n.app.animating .zoombar { display: none; }\n.timeline button.icon { border-radius: 999px; }\n.timeline > button, .timeline > label { flex: none; }\n.timeline .preview { width: 52px; height: 52px; border-radius: 10px; image-rendering: pixelated; flex: none; }\n.frame-list { display: flex; align-items: center; gap: 4px; overflow-x: auto; min-width: 0; padding: 4px 2px; scrollbar-width: none; }\n.frame { flex: none; width: 50px; height: 60px; padding: 4px; display: grid; grid-template-rows: 1fr 14px; gap: 2px; justify-items: center; border-radius: 10px; }\n.frame canvas { width: 38px; height: 38px; border-radius: 5px; image-rendering: pixelated; object-fit: contain; }\n.frame .num { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); }\n.frame.frame-current { background: var(--pixiful-accent-tint); box-shadow: inset 0 0 0 1.5px var(--pixiful-accent); }\n.frame.frame-current .num { color: var(--pixiful-label); font-weight: 600; }\n/* The frame on screen during playback; the edit frame keeps its own highlight. */\n.frame.frame-playing { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }\n/* Host clips: the clip's name before its positions; a position repeating an earlier frame is marked in its number. */\n.timeline .clip-name { flex: none; max-width: 10em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); padding: 0 4px; }\n.timeline-context:not([hidden]) { display: flex; gap: 4px; flex: none; max-width: 100%; }\n.timeline-context .host-select { flex: 0 1 auto; min-width: 0; }\n.timeline-context .host-control-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }\n.timeline-context .select-box { min-width: 0; max-width: 100%; }\n.timeline-context .select-box select {\n  height: 28px;\n  padding-block: 0; padding-inline: 9px 24px; line-height: 1.25;\n  max-width: 100%; text-overflow: ellipsis;\n}\n.timeline-context .select-box .chev { inset-inline: auto 6px; }\n.timeline-context .select-box .chev svg { width: 14px; height: 14px; }\n@media (pointer: coarse) {\n  .timeline-context .select-box select { height: var(--pixiful-ctl); }\n}\n.timeline-context option { background: var(--pixiful-surface-solid); color: var(--pixiful-label); }\n@supports (appearance: base-select) {\n  .timeline-context select, .timeline-context select::picker(select) { appearance: base-select; }\n  .timeline-context select { align-items: center; }\n  .timeline-context select::picker-icon { display: none; }\n  .timeline-context select::picker(select) {\n    border: 1px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel);\n    background: var(--pixiful-surface-solid); color: var(--pixiful-label); box-shadow: var(--pixiful-shadow-pop);\n    margin-block: 4px; padding: 4px;\n  }\n  .timeline-context option { padding: 8px 12px; border-radius: var(--pixiful-r-control); }\n  .timeline-context option:is(:hover, :focus-visible) { background: var(--pixiful-fill); }\n}\n.timeline.context-only { height: auto; padding: 5px 8px; }\n.timeline.context-only > :not(.timeline-context),\n.app.tl-off .timeline:has(.timeline-context:not([hidden])) > :not(.timeline-context) { display: none; }\n.app.tl-compact .timeline:has(.timeline-context:not([hidden])) { flex-wrap: wrap; height: auto; padding-block: 4px; }\n.app.tl-compact .timeline-context { flex-basis: 100%; justify-content: center; order: -1; }\n.timeline .clip-name[hidden] { display: none; }\n.frame.frame-repeat .num { font-style: italic; }\n.timeline .ms { display: flex; align-items: center; gap: 6px; color: var(--pixiful-label-2); white-space: nowrap; }\n.timeline .ms input { width: 64px; height: 28px; }\n\n\n/* One feedback slot over the matte, below controls, sheets and menus. */\n.feedback {\n  position: absolute; left: var(--pixiful-edge-l); right: var(--pixiful-edge-r);\n  top: max(var(--pixiful-edge-t), var(--pixiful-feedback-top, 0px));\n  display: grid; justify-items: center; pointer-events: none; z-index: 1;\n}\n.feedback > * {\n  max-width: min(48ch, 100%); padding: 3px 8px; border-radius: var(--pixiful-r-ctl);\n  background: var(--pixiful-surface-solid); border: 0.5px solid var(--pixiful-border);\n  color: var(--pixiful-label-2); font-size: 12px; line-height: 16px;\n  overflow-wrap: anywhere; text-align: center;\n}\n/* Short layouts put the message beside the artwork when the Layers panel is closed. */\n@container pe (min-width: 641px) and (max-height: 440px) {\n  .app:not(:has(.panel:not([hidden]))) .feedback { justify-items: end; }\n  .app:not(:has(.panel:not([hidden]))) .feedback > * { max-width: min(34ch, 36%); }\n}\n.feedback > [data-tone=\"error\"] { color: var(--pixiful-danger); }\n.feedback:has(.notice:not([hidden])) .host-status { display: none; }\n.notice { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); }\n.exit-focus { left: 50%; top: var(--pixiful-edge-t); transform: translateX(-50%); border-radius: 999px; padding: 0 16px; font-weight: 600; }\n\n/* recede while drawing */\n.float { transition: opacity 160ms var(--pixiful-ease); }\n.app.stroking .float { opacity: 0.5; transition: opacity 240ms var(--pixiful-ease) 350ms; pointer-events: none; }\n@media (prefers-reduced-motion: reduce) { .float, .app.stroking .float { transition: none; } }\n.app.focus-mode .float:not(.exit-focus) { display: none; }\n\n/* ---------------------------------------------------------------- popovers, menus, dialogs */\n.pop {\n  position: absolute; z-index: 20; min-width: 0; padding: 6px;\n  max-height: calc(100% - 16px); max-width: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain;\n  background: var(--pixiful-surface-solid); color: var(--pixiful-label);\n  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel);\n  box-shadow: var(--pixiful-shadow-pop);\n  animation: pe-in var(--pixiful-dur) var(--pixiful-spring);\n}\n/* A popover taller than its host scrolls; soft edges show where it continues (they sit under the first and last rows at rest). */\n.pop {\n  background:\n    linear-gradient(var(--pixiful-surface-solid) 40%, transparent) top / 100% 28px no-repeat local,\n    linear-gradient(transparent, var(--pixiful-surface-solid) 60%) bottom / 100% 28px no-repeat local,\n    linear-gradient(rgba(0, 0, 0, 0.3), transparent) top / 100% 12px no-repeat scroll,\n    linear-gradient(transparent, rgba(0, 0, 0, 0.3)) bottom / 100% 12px no-repeat scroll,\n    var(--pixiful-surface-solid);\n}\n.menu { display: flex; flex-direction: column; min-width: 220px; }\n.menu-note {\n  box-sizing: border-box; max-inline-size: 34ch; padding: 5px 10px;\n  color: var(--pixiful-label-2); font-size: 12px; line-height: 1.35; overflow-wrap: anywhere;\n}\n.menu button { justify-content: flex-start; width: 100%; height: 30px; padding: 0 10px; gap: 10px; border-radius: 7px; }\n.menu button svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }\n.menu button:disabled svg { color: var(--pixiful-label-3); }\n.menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); outline: none; }\n.menu button:hover:not(:disabled) svg, .menu button:hover:not(:disabled) .kbd, .menu button:focus-visible svg, .menu button:focus-visible .kbd { color: inherit; }\n.menu .kbd { margin-left: auto; padding-left: 20px; color: var(--pixiful-label-2); font-size: 12px; }\n.menu hr { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 5px 8px; }\n@media (pointer: coarse) { .menu button { height: 44px; } }\n\n.scrim { position: absolute; inset: 0; z-index: 30; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; padding: 12px; background: rgba(0, 0, 0, 0.32); animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); }\n@keyframes pe-fade { from { opacity: 0; } to { opacity: 1; } }\n.scrim > dialog { position: relative; margin: 0; inset: auto; min-width: 0; inline-size: min(100%, 420px); max-block-size: 100%; }\ndialog {\n  color: var(--pixiful-label); background: var(--pixiful-surface-solid);\n  border: 0.5px solid var(--pixiful-border); border-radius: 16px; box-shadow: var(--pixiful-shadow-pop);\n  padding: 0; min-width: 320px; max-width: min(460px, calc(100% - 24px)); max-height: calc(100% - 24px); overflow: auto;\n}\ndialog[open] { animation: pe-in var(--pixiful-dur) var(--pixiful-ease); }\ndialog::backdrop { background: rgba(0, 0, 0, 0.32); }\ndialog form { display: flex; flex-direction: column; }\ndialog h2 { font-size: 15px; line-height: 20px; margin: 0; padding: 20px 20px 4px; font-weight: 600; }\ndialog .body { padding: 10px 20px 16px; display: grid; gap: 12px; }\ndialog .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }\ndialog .row > * { min-width: 0; }\ndialog .row input[type=\"range\"] { flex: 1 1 120px; }\ndialog .row input[type=\"text\"] { flex: 1 1 140px; }\ndialog .row > span:first-child { min-width: 64px; color: var(--pixiful-label-2); }\ndialog .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 20px 20px; position: sticky; bottom: 0; background: var(--pixiful-surface-solid); }\ndialog .actions button { border-radius: 999px; padding: 0 16px; white-space: nowrap; }\ndialog .actions button:not(.primary) { background: var(--pixiful-fill); font-weight: 500; }\ndialog .presets { display: flex; flex-wrap: wrap; gap: 6px; }\ndialog .presets button { background: var(--pixiful-fill-2); height: 32px; padding: 0 12px; border-radius: 999px; font-variant-numeric: tabular-nums; }\ndialog .presets button[aria-pressed=\"true\"] { background: var(--pixiful-accent-tint); color: var(--pixiful-accent); font-weight: 600; }\n.anchor-grid { display: grid; grid-template-columns: repeat(3, 26px); gap: 4px; }\n.anchor-grid button { width: 26px; height: 26px; min-width: 0; padding: 0; background: var(--pixiful-fill-2); border-radius: 6px; }\n.anchor-grid button[aria-checked=\"true\"] { background: var(--pixiful-accent-fill); }\n.error-text { color: var(--pixiful-danger); }\n.error-text:empty { display: none; }\n.select-box { position: relative; display: inline-flex; flex: 0 1 auto; min-width: 0; max-width: 100%; }\n.select-box select { padding-right: 30px; min-width: 0; max-width: 100%; text-overflow: ellipsis; }\n.select-box .chev { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); pointer-events: none; color: var(--pixiful-label-2); display: inline-flex; }\n.select-box .chev svg { width: 16px; height: 16px; }\n\n/* colour popover */\n.colors { width: min(296px, 100%); padding: 6px; display: grid; gap: 12px; }\n.colors-body { display: grid; gap: 12px; }\n.palette-row { display: grid; }\n.sheet-done { display: none; font-weight: 600; color: var(--pixiful-accent); padding: 0 12px; border-radius: 999px; }\n.section-title .title-actions { display: inline-flex; gap: 2px; }\n@container pe (max-height: 520px) {\n  .sv { height: 96px; }\n  .palette-row .swatches { max-height: 112px; overflow-y: auto; }\n}\n.colors .targets { display: flex; align-items: center; gap: 10px; }\n.colors .target { width: 30px; height: 30px; min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pixiful-swatch-ring); }\n.colors .target[aria-checked=\"true\"] { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }\n.colors .targets .grow { flex: 1; }\n.colors .targets .which { font-weight: 600; }\n.colors .targets button.icon { border-radius: 999px; }\n.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--pixiful-swatch), 1fr)); gap: 8px; justify-items: center; }\n.layer .sub:empty { display: none; }\n.swatch { width: var(--pixiful-swatch); height: var(--pixiful-swatch); min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pixiful-swatch-ring); }\n@media (hover: hover) { .swatch:hover:not(:disabled) { transform: scale(1.06); } }\n.swatch:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 4px; }\n.swatch[aria-selected=\"true\"] { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }\n.swatch.add { background: var(--pixiful-fill-2); color: var(--pixiful-label-2); box-shadow: none; }\n.swatch.add svg { width: 16px; height: 16px; }\n.picker { display: grid; gap: 10px; padding-inline: 8px; }\n.sv { position: relative; height: 132px; border-radius: 10px; cursor: crosshair; touch-action: none;\n  background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--h) 100% 50%)); }\n.hue, .alpha { position: relative; height: 16px; border-radius: 8px; cursor: ew-resize; touch-action: none; }\n.hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }\n.alpha { background-image: linear-gradient(to right, transparent, var(--opaque)), conic-gradient(#ccc 25%, #fff 0 50%, #ccc 0 75%, #fff 0); background-size: 100% 100%, 10px 10px; }\n.knob { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 0.5px rgba(0,0,0,.4), 0 1px 4px rgba(0,0,0,.4); pointer-events: none; }\n.hue .knob, .alpha .knob { top: 50%; }\n.picker .row { display: flex; gap: 8px; align-items: center; }\n.picker .row input { flex: 1; min-width: 0; }\n.picker .preview-chip { width: 32px; height: 32px; border-radius: 8px; flex: none; box-shadow: var(--pixiful-swatch-ring); }\n.colors .section-title { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); display: flex; align-items: center; justify-content: space-between; }\n.colors .section-title button { height: 24px; min-width: 24px; padding: 0 6px; color: var(--pixiful-label-2); border-radius: 999px; }\n\n/* shortcuts sheet */\n.sheet { columns: 2 230px; column-gap: 28px; padding: 0 0 8px; }\n.sheet section { break-inside: avoid; padding-bottom: 14px; }\n.scrim > dialog.wide { inline-size: min(100%, 640px); max-width: min(640px, calc(100% - 24px)); }\ndialog.wide .actions { position: sticky; bottom: 0; background: var(--pixiful-surface-solid); border-top: 0.5px solid var(--pixiful-separator); }\n.sheet div { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; break-inside: avoid; border-bottom: 0.5px solid var(--pixiful-separator); }\n.sheet kbd { font: inherit; color: var(--pixiful-label-2); }\n.sheet h3 { font-size: 12px; font-weight: 600; margin: 0 0 4px; color: var(--pixiful-label-2); }\n\n.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }\n\n/* ---------------------------------------------------------------- tooltips */\n.tip {\n  position: absolute; z-index: 40; pointer-events: none;\n  display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px;\n  max-width: 232px; padding: 6px 10px; border-radius: 10px;\n  background: var(--pixiful-tip); color: var(--pixiful-on-tip);\n  font-size: 12px; line-height: 16px; box-shadow: var(--pixiful-shadow);\n  animation: pe-fade 120ms var(--pixiful-ease);\n}\n.tip-name { font-weight: 600; }\n.tip kbd { font: inherit; opacity: 0.7; }\n.tip-about { flex-basis: 100%; opacity: 0.8; }\n\n/* ---------------------------------------------------------------- options popover */\n.options-pop { display: grid; gap: 2px; padding: 2px; width: 280px; max-width: 100%; }\n.options-pop .tool-name { font-weight: 600; padding: 8px 10px 4px; }\n.options-pop .hint { padding: 4px 10px 8px; color: var(--pixiful-label-2); }\n.op-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: calc(var(--pixiful-ctl) + 8px); padding: 2px 4px 2px 10px; }\n.op-label { font-weight: 500; }\n.op-ctl { display: inline-flex; align-items: center; gap: 2px; }\n.op-ctl button.icon { border-radius: 999px; }\n.op-switch { width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 16px); justify-content: space-between; gap: 12px; padding: 6px 8px 6px 10px; border-radius: 10px; text-align: left; }\n.op-text { display: grid; min-width: 0; }\n.op-about { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); white-space: normal; }\n.sw { position: relative; flex: none; width: 38px; height: 22px; border-radius: 11px; background: var(--pixiful-fill); transition: background-color var(--pixiful-dur) var(--pixiful-ease); }\n.sw::after { content: \"\"; position: absolute; left: 2px; top: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); transition: translate var(--pixiful-dur) var(--pixiful-spring); }\n.op-switch[aria-checked=\"true\"] .sw { background: var(--pixiful-success); }\n.op-switch[aria-checked=\"true\"] .sw::after { translate: 16px 0; }\n.op-acts { display: grid; gap: 2px; padding-top: 2px; border-top: 0.5px solid var(--pixiful-separator); margin-top: 2px; }\n.op-act { justify-content: flex-start; width: 100%; gap: 10px; padding: 0 10px; border-radius: 10px; }\n.op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }\n.options-pop .native-options > .primary { margin: 6px 4px 4px; }\n.bar.ctx .acts { display: inline-flex; align-items: center; gap: 2px; }\n.bar.ctx .ctx-more { color: var(--pixiful-label-2); }\n\n/* ---------------------------------------------------------------- export preview */\n.export-stage { display: grid; place-items: center; min-height: 120px; padding: 16px; border-radius: 12px; background: var(--pixiful-fill-2); }\n.export-preview {\n  max-width: 100%; image-rendering: pixelated; border-radius: 3px;\n  background-color: var(--pixiful-check-a); background-image: conic-gradient(var(--pixiful-check-b) 25%, transparent 0 50%, var(--pixiful-check-b) 0 75%, transparent 0); background-size: 12px 12px;\n  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);\n}\n\n/* ---------------------------------------------------------------- motion */\n/* Controls answer a press; sheets settle; a picked colour pops. Nothing on the canvas animates. */\n@media (prefers-reduced-motion: no-preference) {\n  .icon, .rail button, .labelled, .seg button, .well, .frame, .toggle, .doc-btn { transition: scale 140ms var(--pixiful-ease), background-color 140ms var(--pixiful-ease); }\n  .icon:active:not(:disabled), .rail button:active, .labelled:active:not(:disabled), .seg button:active, .well:active, .frame:active, .toggle:active, .doc-btn:active { scale: 0.92; }\n  .rail button[aria-pressed=\"true\"] svg { animation: pe-pop 300ms var(--pixiful-ease); }\n  .quick .swatch::before { transition: scale 140ms var(--pixiful-ease); }\n  .quick .swatch.picked::before { animation: pe-pop 300ms var(--pixiful-ease); }\n  .well.changed .a { animation: pe-pop 300ms var(--pixiful-ease); }\n  /* Undo and Redo arrive with the first edit. */\n  .app.has-history .bar.lead button.hist { animation: pe-in 260ms var(--pixiful-spring); }\n  /* First run: the cue under the paper breathes twice, then rests. It is visible from the first frame. */\n  .start-hint { animation: pe-breathe 2.6s ease-in-out 900ms 2; }\n  .stage[data-art-room=\"low\"] .start-hint { animation: pe-hint-leave 600ms var(--pixiful-ease) 4s forwards; }\n}\n@keyframes pe-breathe { 50% { opacity: 0.4; } }\n\n/* ---------------------------------------------------------------- forced colours */\n@media (forced-colors: active) {\n  button.primary { forced-color-adjust: none; background: Highlight; color: HighlightText; }\n  input, select { border: 1px solid ButtonText; }\n  /* Colour controls must show real colours; states use system colours. */\n  .swatch, .well .a, .well .b, .colors .target, .sv, .hue, .alpha, .preview-chip, .thumb, .frame canvas, .stage canvas { forced-color-adjust: none; }\n  .rail button[aria-pressed=\"true\"], .seg button[aria-checked=\"true\"], .layer.selected, .frame.frame-current,\n  .swatch[aria-selected=\"true\"], .colors .target[aria-checked=\"true\"], button[aria-pressed=\"true\"] { outline: 3px solid Highlight; outline-offset: 1px; }\n  .quick .swatch::before, .sw, .export-preview { forced-color-adjust: none; }\n  .op-switch[aria-checked=\"true\"] .sw { background: Highlight; }\n  .tip { border: 1px solid CanvasText; }\n  .float, .pop, dialog { border: 1px solid CanvasText; }\n}\n\n/* ---------------------------------------------------------------- measured layout */\n/* Tool options drop to a second row when they would touch the side groups. */\n.app.ctx-below .bar.ctx { top: var(--pixiful-host-ctx-top, calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px)); }\n.app.ctx-below .panel { top: calc(var(--pixiful-edge-t) + var(--pixiful-gap) * 2 + (var(--pixiful-ctl) + 12px) * 2); max-height: calc(100% - (var(--pixiful-gap) * 5 + var(--pixiful-ctl) * 3 + 32px)); }\n/* Side groups shed secondary buttons (also in the Document menu) when they would collide. */\n.app.tight .bar.trail .opt, .app.tight .bar.lead .opt { display: none; }\n.app.tl-compact .timeline .wide-only { display: none; }\n.timeline .frame-list { flex: 1 1 auto; min-width: 56px; }\n.app.tighter .bar.lead .opt2, .app.tighter .bar.lead .sep { display: none; }\n/* Smallest touch embeds: Layers steps back into the Document menu (Show layers). */\n.app.tiniest .bar.trail .layers-btn { display: none; }\n.save-compact-text { display: none; }\n.app.save-compact .save-btn:has(.save-compact-text:not([hidden])) .save-text { display: none; }\n.app.save-compact .save-compact-text:not([hidden]) { display: inline; }\n.bar.trail:has(.save-btn:not([hidden])) { height: auto; min-height: calc(var(--pixiful-ctl) + 12px); padding-block: 5px; }\n.save-btn { position: relative; white-space: nowrap; }\n.save-btn:has(.save-indicator:not([hidden])) :is(.save-text, .save-compact-text) { visibility: hidden; }\n.save-indicator:not([hidden]) {\n  position: absolute; inset: 0; margin: auto; pointer-events: none;\n  display: grid; place-items: center; inline-size: 16px; block-size: 16px;\n}\n.save-indicator .icon { width: 16px; height: 16px; }\n.save-indicator[data-state=\"saving\"]::before {\n  content: \"\"; width: 12px; height: 12px; border: 1.5px solid currentColor; border-inline-end-color: transparent;\n  border-radius: 50%; animation: pe-save-spin .7s linear infinite;\n}\n@keyframes pe-save-spin { to { transform: rotate(1turn); } }\n@media (prefers-reduced-motion: reduce) { .save-indicator[data-state=\"saving\"]::before { animation: none; } }\n.app.save-wrap .save-btn {\n  height: auto; min-height: var(--pixiful-ctl); max-width: var(--pixiful-save-max); padding-block: 4px;\n  white-space: normal; overflow-wrap: anywhere;\n}\n.app.tightest .bar.trail .export-btn .label-text { display: none; }\n.app.tightest .bar.trail .export-btn { padding: 0; width: var(--pixiful-ctl); }\n.app.tightest .bar.trail .sep { display: none; }\n/* Wide but short hosts: the options collapse into one Options button at the top centre. */\n.options-more { display: none; border-radius: 999px; font-weight: 600; padding: 0 14px 0 10px; left: var(--pixiful-host-ctx-x, 50%); transform: translateX(-50%); top: var(--pixiful-host-ctx-top, var(--pixiful-edge-t)); }\n.app.ctx-collapsed .options-more { display: inline-flex; }\n.app.ctx-collapsed .bar.ctx { display: none; }\n/* A compact Layers sheet with no room above the colours covers them while it is open. */\n.app.sheet-covers .bar.ctx, .app.sheet-covers .palette { display: none !important; }\n/* Tight compact hosts: the dock shows the current tool (pressing it opens all tools) and shares its row with the colours. */\n.app.tools-collapsed .rail > button[data-tool]:not([data-current]), .app.tools-collapsed .rail > button[data-host-tool]:not([data-current]), .app.tools-collapsed .rail .rule { display: none; }\n/* A host too short for the timeline: it steps back until the host grows (measured; see layoutChrome). */\n.app.tl-off .timeline:not(:has(.timeline-context:not([hidden]))) { display: none; }\n.app.tl-off .timeline:has(.timeline-context:not([hidden])) { height: auto; padding: 5px 8px; }\n/* Very short compact hosts: the current tool, the colour well and Options stay at the bottom left; the artwork takes the room beside them. */\n.app.short .quick { display: none; }\n.app.short .palette { right: auto; }\n.app.short .bar.ctx { display: none !important; }\n.app.tools-collapsed .rail { left: var(--pixiful-edge-l) !important; right: auto !important; margin: 0 !important; transform: none !important; flex-wrap: nowrap !important; width: auto !important; }\n.tools-pop { display: grid; grid-template-columns: repeat(4, var(--pixiful-tool)); gap: 4px; padding: 6px; }\n.tools-pop button { width: var(--pixiful-tool); height: var(--pixiful-tool); border-radius: 50%; }\n.tools-pop button[aria-pressed=\"true\"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }\n.options-more { width: max-content; height: calc(var(--pixiful-ctl) + 12px); padding: 0 18px 0 14px; }\n.options-more[aria-expanded=\"true\"] { background: var(--pixiful-fill); }\n\n/* ---------------------------------------------------------------- chrome modes */\n.app[data-chrome=\"minimal\"] .bar:not(.ctx),\n.app[data-chrome=\"minimal\"] .host-status,\n.app[data-chrome=\"none\"] .host-status,\n.app.focus-mode .host-status { display: none; }\n.app[data-chrome=\"none\"] .float { display: none; }\n\n/* Measure hosted options at their natural width even when positioned off centre. */\n@container pe (width > 640px) {\n  .app:has(.host-controls:not([hidden])) .bar.ctx { width: max-content; }\n}\n/* ---------------------------------------------------------------- compact hosts (embeds, phones) */\n@container pe (max-width: 1000px) {\n  .bar.trail button.labelled .label-text { display: none; }\n  .bar.trail button.labelled { padding: 0; width: var(--pixiful-ctl); }\n  .bar.ctx .hint { display: none; }\n}\nbutton.toggle { gap: 6px; padding: 0 10px; color: var(--pixiful-label-2); font-weight: 500; border-radius: 999px; white-space: nowrap; flex: none; }\nbutton.toggle[aria-pressed=\"true\"] { background: var(--pixiful-fill); color: var(--pixiful-label); }\nbutton.toggle[aria-pressed=\"true\"] svg { color: var(--pixiful-accent); }\nbutton.toggle svg { width: 18px; height: 18px; }\n/* Toggle labels collapse to icons only when the options would not otherwise fit (measured). */\n.app.ctx-icons .bar.ctx button.toggle .label-text { display: none; }\n.app.ctx-icons .bar.ctx button.toggle { padding: 0; width: var(--pixiful-ctl); }\n@container pe (max-width: 640px) {\n  /* A bottom stack: tools in a dock, colours in a row above it, selection actions above that. */\n  .rail { top: auto; bottom: var(--pixiful-edge-b); left: 50%; transform: translateX(-50%); flex-direction: row; max-width: calc(100% - 2 * var(--pixiful-gap)); max-height: none; overflow-x: auto; overflow-y: hidden; border-radius: 999px; }\n  .rail { gap: 0; padding: 4px; }\n  .rail .rule { display: none; }\n  .palette {\n    left: var(--pixiful-pal-l, var(--pixiful-edge-l)); right: var(--pixiful-edge-r); translate: none; max-width: none;\n    bottom: var(--pixiful-pal-b, calc(var(--pixiful-edge-b) + var(--pixiful-gap) + var(--pixiful-tool) + 8px));\n    height: calc(var(--pixiful-tool) + 10px); padding: 0 4px;\n  }\n  .quick { flex: 1 1 0; max-width: none; }\n  .quick-options { display: inline-flex; flex: none; border-radius: 999px; color: var(--pixiful-label-2); }\n  .quick-options[aria-expanded=\"true\"] { background: var(--pixiful-fill); color: var(--pixiful-label); }\n  /* Tool options open from the Options button; the bar itself shows only while a selection is active. */\n  .bar.ctx { display: none; top: auto; bottom: var(--pixiful-ctx-b, calc(var(--pixiful-edge-b) + 2 * (var(--pixiful-gap) + var(--pixiful-tool) + 8px))); padding: 0 6px; gap: 2px; }\n  .app.ctx-live .bar.ctx { display: flex; }\n  .bar.ctx .tool-name, .bar.ctx .tool-name + .sep, .bar.ctx .seg, .bar.ctx .value, .bar.ctx .ctx-more, .bar.ctx .native-options > button.icon, .bar.ctx .native-options > button.toggle, .bar.ctx .native-options > .sep, .bar.ctx .host-options-inline { display: none; }\n  .app.ctx-tight .bar.ctx .acts .xf { display: none; }\n  /* The colour popover becomes a bottom sheet. */\n  .pop:has(.colors) { left: 12px !important; right: 12px !important; top: auto !important; bottom: var(--pixiful-edge-b) !important; width: auto !important; border-radius: 20px; max-height: 60%; overflow: auto; overscroll-behavior: contain; }\n  .pop:has(.colors) .colors { width: 100%; }\n  .pop:has(.colors) .sheet-done { display: inline-flex; }\n  .pop:has(.colors) .targets { flex-wrap: wrap; gap: 6px; min-width: 0; }\n  .pop:has(.colors) .targets .pin { display: none; }\n  .pop:has(.colors) .colors, .pop:has(.colors) .colors-body { grid-template-columns: minmax(0, 1fr); min-width: 0; }\n  .zoombar { top: calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px); bottom: auto; }\n  .zoombar .coords { display: none; }\n  .pop:has(.options-pop) { max-width: calc(100% - 16px); }\n  .app:has(.timeline-context:not([hidden])) .layer-list { min-height: 0; }\n  .panel { left: var(--pixiful-gap); right: var(--pixiful-gap); width: auto; z-index: 4; max-height: calc(100% - (var(--pixiful-gap) * 5 + var(--pixiful-ctl) * 2 + var(--pixiful-tool) + 30px)); }\n  .timeline {\n    /* Never wider than the host: a long filmstrip scrolls inside it. */\n    left: var(--pixiful-gap); right: var(--pixiful-gap); transform: none; max-width: calc(100% - 2 * var(--pixiful-gap)); z-index: 4;\n    bottom: var(--pixiful-tl-b, calc(var(--pixiful-edge-b) + 2 * (var(--pixiful-gap) + var(--pixiful-tool) + 8px)));\n    height: auto; padding: 4px 6px;\n  }\n  .timeline .wide-only { display: none; }\n  .timeline .compact-only { display: inline-flex; }\n  .timeline .frame-list { flex: 1 1 auto; }\n}\n.app:has(.host-controls:not([hidden])) .panel {\n  top: max(calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px), var(--pixiful-protected-bottom, 0px));\n  max-height: calc(100% - var(--pixiful-protected-bottom, 0px) - var(--pixiful-edge-b));\n}\n@container pe (max-width: 640px) {\n  .app:has(.host-controls:not([hidden])) .zoombar {\n    top: max(calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px), var(--pixiful-protected-bottom, 0px));\n  }\n}\n\n/* Tiny boxes (small embeds): zoom steps back; pinch/wheel still zoom and Fit lives in the Document menu. */\n@container pe (max-width: 640px) and (max-height: 520px) {\n  .zoombar { display: none; }\n}\n/* Short hosts: the zoom capsule steps back (pinch, wheel and Document > Fit remain). */\n@container pe (max-height: 360px) { .zoombar { display: none; } }\n@media (pointer: coarse) { @container pe (max-height: 500px) { .zoombar { display: none; } } }\n/* Phones: pinch zooms and Fit lives in the Document menu, so the zoom capsule steps back. */\n@media (pointer: coarse) { @container pe (max-width: 640px) { .zoombar { display: none; } } }\n@container pe (max-width: 360px) {\n  .rail { flex-wrap: wrap; justify-content: center; overflow: visible; padding: 2px; left: var(--pixiful-safe-l); right: var(--pixiful-safe-r); transform: none; margin-inline: auto; width: fit-content; max-width: calc(100% - 4px - var(--pixiful-safe-l) - var(--pixiful-safe-r)); border-radius: 24px; }\n}\n@container pe (max-width: 440px) {\n  .save-btn:has(.save-compact-text:not([hidden])) .save-text { display: none; }\n  .save-compact-text:not([hidden]) { display: inline; }\n  .host-controls .host-select { flex-direction: column; align-items: stretch; gap: 2px; min-width: calc(var(--pixiful-ctl) + 2ch); }\n  .host-controls .host-select select { width: 100%; padding-inline-start: 6px; padding-inline-end: 22px; }\n  .host-controls .host-select .chev { right: 4px; }\n  .doc-btn .name { display: none !important; }\n  /* The unsaved dot becomes a badge on the document glyph. */\n  .doc-btn { position: relative; }\n  .doc-btn .dot { position: absolute; top: 9px; left: 24px; width: 7px; height: 7px; margin: 0; background: var(--pixiful-accent); box-shadow: 0 0 0 2px var(--pixiful-surface-solid); }\n  .doc-btn .doc-glyph { display: inline-flex; }\n  .doc-btn { padding: 0 6px 0 10px; }\n  .bar.lead .sep { display: none; }\n}\n", K = [
	.125,
	.25,
	.5,
	1,
	2,
	3,
	4,
	5,
	6,
	8,
	10,
	12,
	16,
	20,
	24,
	32,
	40,
	48,
	64,
	80,
	96,
	128
], Ee = 18, De = 26, Oe = class e {
	editor;
	canvas;
	stage;
	zoom = 8;
	panX = 0;
	panY = 0;
	grid = !0;
	showRulers;
	onViewChange = null;
	getInsets = () => ({
		top: 0,
		right: 0,
		bottom: 0,
		left: 0
	});
	onPan = null;
	ctx;
	comp;
	compCanvas;
	compCtx;
	compImage;
	onionCanvas = null;
	playCache = null;
	static PLAY_CACHE_BYTES = 67108864;
	setPlaying(e) {
		e !== !!this.playCache && (this.playCache = e ? /* @__PURE__ */ new Map() : null, this.onionCanvas = null, this.invalidate(null));
	}
	dpr = 1;
	frameReq = 0;
	dirtyAll = !0;
	dirtyRect = null;
	antsOffset = 0;
	antsTimer = 0;
	ro;
	pointers = /* @__PURE__ */ new Map();
	penEraser = !1;
	panning = null;
	middleClick = null;
	pinch = null;
	multiTap = null;
	onMultiTap = null;
	drawingPointer = null;
	drawingType = "";
	lastInsets = {
		top: 0,
		right: 0,
		bottom: 0,
		left: 0
	};
	pendingTap = null;
	fitted = !1;
	lastZoom = 0;
	userAdjusted = !1;
	disposers = [];
	dprCleanup = null;
	display = null;
	overlays = [];
	interaction = null;
	hostGesture = null;
	onPlaybackTap = null;
	onHostError = null;
	constructor(e, t, n, r = {}) {
		this.editor = e, this.canvas = t, this.stage = n, this.showRulers = r.showRulers ?? !1;
		let i = t.getContext("2d", { alpha: !1 });
		if (!i) throw Error("Canvas 2D is not available.");
		this.ctx = i, this.compCanvas = document.createElement("canvas"), this.compCtx = this.compCanvas.getContext("2d", { willReadFrequently: !1 }), this.comp = new s(1, 1), this.compImage = new ImageData(1, 1), this.allocComposite(), this.ro = new ResizeObserver(() => this.resize()), this.ro.observe(n);
		let a = () => {
			let e = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`), t = () => {
				this.resize(), a();
			};
			e.addEventListener("change", t, { once: !0 }), this.dprCleanup = () => e.removeEventListener("change", t);
		};
		a(), this.bindInput();
		let o = [
			e.events.on("pixels", ({ frameId: t, rect: n }) => {
				this.playCache?.clear(), this.display ? this.invalidate(null) : t === e.displayFrameId ? this.invalidate(n) : e.onionSkin && this.invalidate(null);
			}),
			e.events.on("display", () => {
				this.invalidatePendingTap(), this.onionCanvas = null, this.invalidate(null);
			}),
			e.events.on("overlay", () => this.request()),
			e.events.on("history", () => this.playCache?.clear()),
			e.events.on("frame", () => {
				this.invalidatePendingTap(), this.onionCanvas = null, this.invalidate(null);
			}),
			e.events.on("clip", () => {
				this.onionCanvas = null, this.invalidate(null);
			}),
			e.events.on("state", () => {
				this.invalidatePendingTap(), this.syncAnts(), this.request();
			}),
			e.events.on("document", () => {
				this.pendingTap = null, this.playCache?.clear(), this.allocComposite(), this.fitted = !1, this.fit();
			})
		];
		this.disposers.push(...o), this.resize();
	}
	get cssZoom() {
		return this.zoom / this.dpr;
	}
	get insetX() {
		return this.showRulers ? Math.round(De * this.dpr) : 0;
	}
	get insetY() {
		return this.showRulers ? Math.round(Ee * this.dpr) : 0;
	}
	toDoc(e, t) {
		let n = this.canvas.getBoundingClientRect(), r = (e - n.left) * this.dpr, i = (t - n.top) * this.dpr;
		return {
			x: (r - this.panX) / this.zoom,
			y: (i - this.panY) / this.zoom
		};
	}
	toClient(e, t) {
		let n = this.canvas.getBoundingClientRect();
		return {
			x: n.left + (this.panX + e * this.zoom) / this.dpr,
			y: n.top + (this.panY + t * this.zoom) / this.dpr
		};
	}
	setDisplay(e) {
		this.display = e, this.playCache?.clear(), this.invalidate(null);
	}
	cancelRasterGesture() {
		this.pendingTap = null, this.drawingPointer = null, this.drawingType = "", this.editor.cancelStroke(), this.penEraser && (this.penEraser = !1, this.editor.releaseTool());
	}
	get hasDisplay() {
		return this.display !== null;
	}
	sampleDisplay(e, t, n) {
		let r = this.displayPicture(e);
		if (!r) return;
		let i = new Uint8ClampedArray(t * n * 4);
		for (let e = 0; e < n; e++) {
			let a = Math.floor((e + .5) * r.height / n);
			for (let n = 0; n < t; n++) {
				let o = Math.floor((n + .5) * r.width / t), s = (a * r.width + o) * 4, c = (e * t + n) * 4;
				for (let e = 0; e < 4; e++) i[c + e] = r.data[s + e];
			}
		}
		return i;
	}
	displayPicture(e) {
		if (!this.display) return;
		let { width: t, height: n } = this.editor.doc;
		try {
			let r = this.display.render(e);
			if (r.width !== t || r.height !== n || r.data.length !== t * n * 4) throw RangeError(`The display picture must be ${t}×${n} RGBA (${t * n * 4} bytes).`);
			return r;
		} catch (e) {
			this.onHostError?.(e);
		}
	}
	addOverlay(e) {
		return this.overlays.push(e), this.overlays.sort((e, t) => e.order - t.order || e.seq - t.seq), this.request(), () => {
			let t = this.overlays.indexOf(e);
			t >= 0 && (this.overlays.splice(t, 1), this.request());
		};
	}
	setInteraction(e, t = "tool-change") {
		this.cancelHostGesture(t), this.interaction?.hover && this.safe(() => this.interaction.hover(null)), this.interaction = e, this.request();
	}
	get interactionCursor() {
		return this.interaction?.cursor ?? null;
	}
	get gestureActive() {
		return this.hostGesture !== null;
	}
	cancelHostGesture(e) {
		let t = this.hostGesture;
		if (t) {
			this.hostGesture = null;
			try {
				this.canvas.hasPointerCapture?.(t.pointerId) && this.canvas.releasePointerCapture(t.pointerId);
			} catch {}
			this.safe(() => t.gesture.cancel(e)), this.request();
		}
	}
	safe(e) {
		try {
			e();
		} catch (e) {
			this.onHostError?.(e);
		}
	}
	sample(e) {
		let t = this.toDoc(e.clientX, e.clientY);
		return {
			documentX: t.x,
			documentY: t.y,
			clientX: e.clientX,
			clientY: e.clientY,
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
		};
	}
	resize() {
		let e = window.devicePixelRatio || 1, t = this.stage.getBoundingClientRect(), n = Math.max(1, Math.round(t.width * e)), r = Math.max(1, Math.round(t.height * e));
		if (e !== this.dpr && this.fitted) {
			let t = this.zoom / this.dpr;
			this.dpr = e, this.zoom = q(t * e);
		}
		if (this.dpr = e, this.canvas.width !== n || this.canvas.height !== r) {
			let e = (this.canvas.width / 2 - this.panX) / (this.lastZoom || this.zoom), t = (this.canvas.height / 2 - this.panY) / (this.lastZoom || this.zoom);
			if (this.canvas.width = n, this.canvas.height = r, !this.userAdjusted) this.fit();
			else {
				this.panX = Math.round(n / 2 - e * this.zoom), this.panY = Math.round(r / 2 - t * this.zoom);
				let { width: i, height: a } = this.editor.doc, o = this.panX + i * this.zoom / 2, s = this.panY + a * this.zoom / 2;
				(o < 0 || s < 0 || o > n || s > r) && this.fit();
			}
			this.frameReq &&= (cancelAnimationFrame(this.frameReq), 0), this.lastZoom = this.zoom, this.draw();
		} else this.lastZoom = this.zoom, this.request();
	}
	area(e = !1) {
		let t = this.getInsets(e);
		this.lastInsets = t;
		let n = this.dpr, r = Math.max(this.insetX, t.left * n), i = Math.max(this.insetY, t.top * n);
		return {
			x: r,
			y: i,
			w: Math.max(1, this.canvas.width - r - t.right * n),
			h: Math.max(1, this.canvas.height - i - t.bottom * n)
		};
	}
	fit(e = !1) {
		let { width: t, height: n } = this.editor.doc, r = this.area(e), i = 24 * this.dpr;
		!e && (r.w < i || r.h < i) && (e = !0, r = this.area(!0));
		let a = Math.max(this.dpr, r.w), o = Math.max(this.dpr, r.h), s = K[0];
		for (let e of K) t * e <= a && n * e <= o && (s = e);
		(t * s > a || n * s > o) && (s = Math.max(.01, Math.min(a / t, o / n))), s = Math.min(s, q(40 * this.dpr)), this.fitOverBottom = e, this.zoom = s, this.fitted = !0, this.userAdjusted = !1, this.center();
	}
	refit() {
		this.userAdjusted ? this.request() : this.fit();
	}
	fitOverBottom = !1;
	center() {
		let { width: e, height: t } = this.editor.doc, n = this.area(this.fitOverBottom);
		this.panX = Math.round(n.x + (n.w - e * this.zoom) / 2), this.panY = Math.round(n.y + (n.h - t * this.zoom) / 2), this.request(), this.onViewChange?.();
	}
	actualSize() {
		this.setZoom(q(this.dpr));
	}
	setZoom(e, t = this.canvas.width / 2, n = this.canvas.height / 2) {
		if (this.middleClick = null, e = Math.max(K[0], Math.min(K.at(-1), e)), e === this.zoom) return;
		let r = (t - this.panX) / this.zoom, i = (n - this.panY) / this.zoom;
		this.zoom = e, this.panX = Math.round(t - r * e), this.panY = Math.round(n - i * e), this.fitted = !0, this.userAdjusted = !0, this.request(), this.onViewChange?.();
	}
	getView() {
		return {
			zoom: this.zoom,
			panX: this.panX,
			panY: this.panY,
			dpr: this.dpr,
			userAdjusted: this.userAdjusted
		};
	}
	setView(e) {
		if (!e.userAdjusted) {
			this.fit();
			return;
		}
		let t = this.dpr / e.dpr;
		this.zoom = Math.max(K[0], Math.min(K.at(-1), e.zoom * t)), this.panX = Math.round(e.panX * t), this.panY = Math.round(e.panY * t), this.fitted = !0, this.userAdjusted = !0, this.request(), this.onViewChange?.();
	}
	zoomStep(e, t, n) {
		let r = K.findIndex((e) => e >= this.zoom - 1e-6), i = Math.max(0, Math.min(K.length - 1, (r < 0 ? K.length - 1 : r) + e));
		this.setZoom(K[i], t, n);
	}
	panBy(e, t) {
		this.panX = Math.round(this.panX + e), this.panY = Math.round(this.panY + t), this.fitted = !0;
		let n = !this.userAdjusted;
		this.userAdjusted = !0, this.request(), n && this.onViewChange?.();
	}
	allocComposite() {
		let { width: e, height: t } = this.editor.doc;
		this.comp = new s(e, t), this.compImage = new ImageData(this.comp.bytes(), e, t), this.compCanvas.width = e, this.compCanvas.height = t, this.onionCanvas = null, this.dirtyAll = !0, this.request();
	}
	invalidate(e) {
		if (!e) this.dirtyAll = !0;
		else if (!this.dirtyAll) {
			let t = this.dirtyRect;
			this.dirtyRect = t ? {
				x: Math.min(t.x, e.x),
				y: Math.min(t.y, e.y),
				w: Math.max(t.x + t.w, e.x + e.w) - Math.min(t.x, e.x),
				h: Math.max(t.y + t.h, e.y + e.h) - Math.min(t.y, e.y)
			} : { ...e };
		}
		this.request();
	}
	request() {
		this.frameReq ||= requestAnimationFrame(() => {
			this.frameReq = 0, this.draw();
		});
	}
	updateComposite() {
		let t = this.editor.doc;
		(this.comp.width !== t.width || this.comp.height !== t.height) && this.allocComposite();
		let n = this.dirtyAll && this.displayPicture(this.editor.displayFrameId);
		if (n) this.comp.bytes().set(n.data), this.compCtx.putImageData(this.compImage, 0, 0), this.dirtyAll = !1, this.dirtyRect = null, this.onionCanvas = null;
		else {
			if (this.dirtyAll) {
				let n = this.editor.displayFrameId, r = this.playCache?.get(n);
				if (r) this.compCtx.clearRect(0, 0, t.width, t.height), this.compCtx.drawImage(r, 0, 0);
				else if (t.composite(n, this.comp), this.compCtx.putImageData(this.compImage, 0, 0), this.playCache && (this.playCache.size + 1) * t.width * t.height * 4 <= e.PLAY_CACHE_BYTES) {
					let e = document.createElement("canvas");
					e.width = t.width, e.height = t.height, e.getContext("2d").drawImage(this.compCanvas, 0, 0), this.playCache.set(n, e);
				}
				this.onionCanvas = null;
			} else if (this.dirtyRect) {
				let e = this.dirtyRect;
				t.composite(this.editor.displayFrameId, this.comp, e), this.compCtx.putImageData(this.compImage, 0, 0, e.x, e.y, e.w, e.h);
			}
			this.dirtyAll = !1, this.dirtyRect = null;
		}
	}
	onion() {
		let e = this.editor;
		if (!e.onionSkin || e.doc.frames.length < 2 || this.playCache || this.display) return null;
		if (this.onionCanvas) return this.onionCanvas;
		let t = e.doc, n = document.createElement("canvas");
		n.width = t.width, n.height = t.height;
		let r = n.getContext("2d");
		for (let [n, i] of e.onionNeighbours()) {
			let e = t.composite(n), a = document.createElement("canvas");
			a.width = t.width, a.height = t.height, a.getContext("2d").putImageData(new ImageData(e.bytes(), t.width, t.height), 0, 0), r.globalAlpha = i, r.drawImage(a, 0, 0);
		}
		return this.onionCanvas = n, n;
	}
	draw() {
		this.updateComposite();
		let e = this.ctx, { width: t, height: n } = this.canvas, r = this.editor.doc, i = this.zoom, a = r.width * i, o = r.height * i, s = getComputedStyle(this.stage);
		this.css = s;
		let c = s.backgroundColor || "#555";
		e.setTransform(1, 0, 0, 1, 0, 0), e.imageSmoothingEnabled = !1, e.fillStyle = c, e.fillRect(0, 0, t, n);
		let l = Math.max(2, Math.round(8 * this.dpr)), u = this.grid && i >= 6 * Math.max(1, this.dpr * .75), d = u ? i * Math.max(1, Math.round(l / i)) : l, f = Math.max(0, this.panX), p = Math.max(0, this.panY), m = Math.min(t, this.panX + a), h = Math.min(n, this.panY + o);
		if (m > f && h > p) {
			e.save(), e.shadowColor = this.token("--pixiful-artboard-shadow-color", "rgba(0,0,0,0.38)"), e.shadowBlur = 36 * this.dpr, e.shadowOffsetY = 10 * this.dpr, e.fillStyle = this.token("--pixiful-check-a", "#ccc"), e.fillRect(this.panX, this.panY, a, o), e.restore(), e.fillStyle = this.token("--pixiful-check-a", "#ccc"), e.fillRect(f, p, m - f, h - p), e.fillStyle = this.token("--pixiful-check-b", "#aaa");
			let t = Math.floor((f - this.panX) / d), n = Math.floor((p - this.panY) / d);
			for (let r = n; this.panY + r * d < h; r++) for (let n = t + (t + r & 1 ? 0 : 1); this.panX + n * d < m; n += 2) {
				let t = this.panX + n * d, i = this.panY + r * d, a = Math.max(t, f), o = Math.max(i, p);
				e.fillRect(a, o, Math.min(t + d, m) - a, Math.min(i + d, h) - o);
			}
			let r = this.onion();
			r && e.drawImage(r, this.panX, this.panY, a, o), e.drawImage(this.compCanvas, this.panX, this.panY, a, o);
		}
		if (u) {
			e.fillStyle = this.token("--pixiful-grid", "rgba(0, 0, 0, 0.18)");
			let a = Math.max(0, Math.floor(-this.panX / i)), o = Math.min(r.width, Math.ceil((t - this.panX) / i)), s = Math.max(0, Math.floor(-this.panY / i)), c = Math.min(r.height, Math.ceil((n - this.panY) / i));
			for (let t = a + 1; t < o; t++) e.fillRect(this.panX + t * i, Math.max(p, 0), 1, h - p);
			for (let t = s + 1; t < c; t++) e.fillRect(Math.max(f, 0), this.panY + t * i, m - f, 1);
		}
		this.canvas.dataset.view = `${this.panX},${this.panY},${this.zoom},${this.dpr},${t},${n}`;
		let g = `${Math.round((this.panX + a / 2) / this.dpr)}px`, _ = `${Math.round((this.panY + o) / this.dpr)}px`, v = (n - (this.panY + o)) / this.dpr - this.lastInsets.bottom, y = this.stage.style;
		y.getPropertyValue("--pixiful-art-x") !== g && y.setProperty("--pixiful-art-x", g), y.getPropertyValue("--pixiful-art-bottom") !== _ && y.setProperty("--pixiful-art-bottom", _);
		let b = v < 40 || this.panX < 0 || this.panX + a > t ? "low" : "ok";
		this.stage.dataset.artRoom !== b && (this.stage.dataset.artRoom = b), this.drawFloatingOverhang(), this.drawSelection(), this.drawMirrorAxes(a, o), this.drawOverlays(t, n), this.drawCursor(), this.showRulers && this.drawRulers();
	}
	drawOverlays(e, t) {
		if (!this.overlays.length) return;
		let n = this.ctx;
		for (let r of [...this.overlays]) {
			let i = 0, a = n.save, o = n.restore;
			n.save = function() {
				i++, a.call(this);
			}, n.restore = function() {
				i > 0 && (i--, o.call(this));
			}, a.call(n);
			try {
				n.setTransform(1, 0, 0, 1, 0, 0), n.globalAlpha = 1, n.setLineDash([]), r.render({
					ctx: n,
					zoom: this.zoom,
					dpr: this.dpr,
					panX: this.panX,
					panY: this.panY,
					width: e,
					height: t
				});
			} catch (e) {
				this.onHostError?.(e);
			} finally {
				for (delete n.save, delete n.restore; i > 0; i--) o.call(n);
				o.call(n);
			}
		}
	}
	drawMirrorAxes(e, t) {
		let n = this.editor.settings;
		if (!n.mirrorX && !n.mirrorY || this.editor.hostTool !== null || ![
			"pencil",
			"eraser",
			"fill",
			"shape"
		].includes(this.editor.tool)) return;
		let r = this.ctx;
		if (r.save(), r.strokeStyle = this.token("--pixiful-accent", "#0a84ff"), r.lineWidth = Math.max(1, Math.round(this.dpr)), r.setLineDash([6 * this.dpr, 4 * this.dpr]), r.beginPath(), n.mirrorX) {
			let e = Math.round(this.panX + this.editor.rasterEdgeX(this.editor.doc.width / 2) * this.zoom) + .5;
			r.moveTo(e, this.panY - 8 * this.dpr), r.lineTo(e, this.panY + t + 8 * this.dpr);
		}
		if (n.mirrorY) {
			let n = Math.round(this.panY + t / 2) + .5;
			r.moveTo(this.panX - 8 * this.dpr, n), r.lineTo(this.panX + e + 8 * this.dpr, n);
		}
		r.stroke(), r.restore();
	}
	drawFloatingOverhang() {
		let e = this.editor, t = e.floating;
		if (!t || !e.floatingOverhangs) return;
		let n = e.floatingBounds(), r = this.ctx, i = this.zoom;
		r.save(), r.globalAlpha = .5;
		let { buffer: a } = t;
		for (let o = 0; o < a.height; o++) {
			let s = o + t.y;
			for (let c = 0; c < a.width; c++) {
				let l = a.data[o * a.width + c];
				if (!(l >>> 24)) continue;
				let u = c + t.x;
				u >= n.x && s >= n.y && u < n.x + n.w && s < n.y + n.h || (r.fillStyle = k(l), r.fillRect(this.panX + e.rasterPixelX(u) * i, this.panY + s * i, i, i));
			}
		}
		r.restore();
	}
	drawSelection() {
		let e = this.editor.selection;
		if (!e) return;
		let t = this.ctx, n = this.zoom;
		t.beginPath();
		for (let [r, i, a, o] of e.edges()) t.moveTo(this.panX + this.editor.rasterEdgeX(r) * n + .5, this.panY + i * n + .5), t.lineTo(this.panX + this.editor.rasterEdgeX(a) * n + .5, this.panY + o * n + .5);
		let r = Math.max(3, Math.round(4 * this.dpr));
		t.lineWidth = Math.max(1, Math.round(this.dpr)), t.setLineDash([]), t.strokeStyle = "#14121c", t.stroke(), t.setLineDash([r, r]), t.lineDashOffset = -this.antsOffset * r, t.strokeStyle = "#ffffff", t.stroke(), t.setLineDash([]);
	}
	drawCursor() {
		let e = this.editor, t = e.hover;
		if (!t || e.hostTool !== null || e.tool === "hand" || e.tool === "move" || e.tool === "select") return;
		let n = e.footprint();
		if (!n) return;
		let r = e.displayReflection ? n.map(([t, n]) => [e.rasterDeltaX(t), n]) : n;
		if (!r.some(([n, r]) => t.x + n >= 0 && t.y + r >= 0 && t.x + n < e.doc.width && t.y + r < e.doc.height)) return;
		let i = this.ctx, a = this.zoom, o = e.tool === "eraser" ? null : e.primary;
		if (o !== null && u(o) > 0 && e.tool !== "picker" && e.tool !== "fill") {
			i.fillStyle = k(o), i.globalAlpha = .85;
			for (let [n, o] of r) {
				let r = t.x + n, s = t.y + o;
				r < 0 || s < 0 || r >= e.doc.width || s >= e.doc.height || i.fillRect(this.panX + r * a, this.panY + s * a, a, a);
			}
			i.globalAlpha = 1;
		}
		let s = Infinity, c = Infinity, l = -Infinity, d = -Infinity;
		for (let [e, t] of r) s = Math.min(s, e), c = Math.min(c, t), l = Math.max(l, e), d = Math.max(d, t);
		let f = this.panX + (t.x + s) * a, p = this.panY + (t.y + c) * a, m = (l - s + 1) * a, h = (d - c + 1) * a, g = Math.max(1, Math.round(this.dpr));
		i.lineWidth = g, i.strokeStyle = "rgba(0,0,0,0.8)", i.strokeRect(f - g * 1.5, p - g * 1.5, m + g * 3, h + g * 3), i.strokeStyle = "rgba(255,255,255,0.95)", i.strokeRect(f - g * .5, p - g * .5, m + g, h + g);
	}
	drawRulers() {
		let e = this.ctx, t = this.editor.doc, n = this.zoom, r = this.dpr, i = this.insetY, a = this.insetX, o = this.canvas.width, s = this.canvas.height, c = this.token("--pixiful-surface-solid", "#26262a"), l = this.token("--pixiful-fill-2", "rgba(118,118,128,0.16)"), u = this.token("--pixiful-separator", "rgba(255,255,255,0.1)"), d = this.token("--pixiful-label-3", "#999"), f = this.token("--pixiful-accent-fill", "#0062cc"), p = this.token("--pixiful-on-accent", "#fff"), m = Math.max(1, Math.round(r));
		e.fillStyle = c, e.fillRect(0, 0, o, i), e.fillRect(0, 0, a, s), e.fillStyle = u, e.fillRect(0, i - m, o, m), e.fillRect(a - m, 0, m, s);
		let h = 1;
		for (; h * n < 40 * r;) h *= 2;
		let g = n >= 6 * r, _ = Math.round(10 * r);
		e.font = `600 ${_}px ${(this.css ?? getComputedStyle(this.stage)).fontFamily}`, e.textBaseline = "middle";
		let v = this.editor.hover, y = !!v && v.x >= 0 && v.y >= 0 && v.x < t.width && v.y < t.height, b = Math.round(3 * r);
		e.save(), e.beginPath(), e.rect(a, 0, o - a, i - m), e.clip();
		let x = Math.max(0, Math.floor((a - this.panX) / n)), S = Math.min(t.width, Math.ceil((o - this.panX) / n)), C = Math.round(i * .55);
		if (g) {
			e.fillStyle = l, e.fillRect(this.panX + x * n, C, (S - x) * n, i - C - m), e.fillStyle = u;
			for (let t = x; t <= S; t++) e.fillRect(this.panX + t * n, C, m, i - C);
		} else {
			e.fillStyle = d;
			for (let t = x; t <= S; t++) {
				if (t % Math.max(1, h / 4) !== 0) continue;
				let r = t % h === 0;
				e.fillRect(this.panX + t * n, r ? C - b : i - b, m, i);
			}
		}
		e.fillStyle = d;
		for (let t = x - x % h; t <= S; t += h) t < 0 || y && Math.abs(t - v.x) < h / 2 || e.fillText(String(t), this.panX + t * n + 2 * r, C / 2 + r);
		if (y) {
			let t = this.panX + v.x * n;
			e.fillStyle = f, e.fillRect(t + (g ? m : 0), C, Math.max(n - (g ? m : 0), 2 * r), i - C - m);
			let a = String(v.x), o = e.measureText(a).width + 6 * r;
			e.fillRect(t, 0, Math.max(o, n), C), e.fillStyle = p, e.fillText(a, t + 3 * r, C / 2 + r);
		}
		e.restore(), e.save(), e.beginPath(), e.rect(0, i, a - m, s - i), e.clip();
		let w = Math.max(0, Math.floor((i - this.panY) / n)), T = Math.min(t.height, Math.ceil((s - this.panY) / n)), E = a - Math.round(7 * r);
		if (g) {
			e.fillStyle = l, e.fillRect(E, this.panY + w * n, a - E - m, (T - w) * n), e.fillStyle = u;
			for (let t = w; t <= T; t++) e.fillRect(E, this.panY + t * n, a - E, m);
		} else {
			e.fillStyle = d;
			for (let t = w; t <= T; t++) {
				if (t % Math.max(1, h / 4) !== 0) continue;
				let r = t % h === 0;
				e.fillRect(r ? E - b : a - b, this.panY + t * n, a, m);
			}
		}
		e.textAlign = "right", e.fillStyle = d;
		let ee = (e) => this.panY + e * n + (g ? n / 2 : _ / 2 + 2 * r);
		for (let t = w - w % h; t <= T; t += h) t < 0 || y && Math.abs(t - v.y) < h / 2 || e.fillText(String(t), E - 2 * r, ee(t));
		if (y) {
			let t = this.panY + v.y * n;
			e.fillStyle = f, e.fillRect(E, t + (g ? m : 0), a - E - m, Math.max(n - (g ? m : 0), 2 * r));
			let i = Math.max(n, _ + 4 * r);
			e.fillRect(0, t + (n - i) / 2, E, i), e.fillStyle = p, e.fillText(String(v.y), E - 2 * r, t + n / 2);
		}
		e.textAlign = "left", e.restore(), e.fillStyle = c, e.fillRect(0, 0, a - m, i - m);
	}
	syncAnts() {
		let e = !!this.editor.selection && !matchMedia("(prefers-reduced-motion: reduce)").matches;
		e && !this.antsTimer ? this.antsTimer = window.setInterval(() => {
			this.antsOffset = (this.antsOffset + 1) % 2, this.request();
		}, 240) : !e && this.antsTimer && (clearInterval(this.antsTimer), this.antsTimer = 0);
	}
	input(e) {
		let t = this.toDoc(e.clientX, e.clientY);
		return {
			x: t.x,
			y: t.y,
			button: e.button === 2 ? 2 : 0,
			shift: e.shiftKey,
			alt: e.altKey,
			ctrl: e.ctrlKey || e.metaKey
		};
	}
	invalidatePendingTap() {
		let e = this.pendingTap;
		if (!e) return;
		let t = this.editor;
		(t.playing || t.stroking || t.hostTool !== null || t.tool !== e.tool || t.activeLayerId !== e.layerId || t.activeFrameId !== e.frameId) && (this.pendingTap = null);
	}
	bindInput() {
		let e = this.canvas, t = (t, n, r) => {
			e.addEventListener(t, n, r), this.disposers.push(() => e.removeEventListener(t, n, r));
		};
		t("contextmenu", (e) => e.preventDefault()), t("auxclick", (e) => {
			e.button === 1 && e.preventDefault();
		}), t("pointerdown", (t) => {
			if (e.focus({ preventScroll: !0 }), t.button !== 1 && (this.middleClick = null), t.pointerType === "touch" && this.drawingType === "pen") return;
			t.pointerType === "pen" && (this.hostGesture && this.hostGesture.pointerId !== t.pointerId && this.cancelHostGesture("second-pointer"), this.drawingPointer !== null && this.drawingType === "touch" && this.editor.cancelStroke(), this.drawingType === "touch" && (this.drawingPointer = null), this.pointers.clear(), this.pinch = null, this.multiTap = null, this.pendingTap = null), this.pointers.set(t.pointerId, {
				x: t.clientX,
				y: t.clientY,
				type: t.pointerType,
				t: t.timeStamp,
				x0: t.clientX,
				y0: t.clientY
			}), e.setPointerCapture(t.pointerId);
			let n = [...this.pointers.values()].filter((e) => e.type === "touch");
			if (this.pointers.size > 1 && (this.pendingTap = null), t.pointerType === "touch" && n.length === 2 && this.pointers.size === 2) {
				this.panning && (this.panning = null, delete this.stage.dataset.cursor), this.cancelHostGesture("pinch"), this.drawingPointer !== null && (this.editor.cancelStroke(), this.drawingPointer = null);
				let r = n[0], i = n[1], a = e.getBoundingClientRect(), o = ((r.x + i.x) / 2 - a.left) * this.dpr, s = ((r.y + i.y) / 2 - a.top) * this.dpr;
				this.pinch = {
					dist: Math.hypot(r.x - i.x, r.y - i.y),
					zoom: this.zoom,
					cx: o,
					cy: s,
					sx: o,
					sy: s,
					active: !1
				};
				let c = n.find((e) => e !== this.pointers.get(t.pointerId)) ?? r, l = t.timeStamp - c.t < 180 && Math.hypot(c.x - c.x0, c.y - c.y0) < 10;
				this.multiTap = l ? {
					fingers: 2,
					start: c.t,
					moved: !1
				} : null;
				return;
			}
			if (this.pointers.size > 1) {
				t.pointerType === "touch" && this.multiTap && n.length === this.pointers.size && (this.multiTap.fingers = Math.max(this.multiTap.fingers, n.length)), this.cancelHostGesture("second-pointer");
				return;
			}
			if (t.button === 1 || this.editor.tool === "hand") {
				t.preventDefault(), this.panning = {
					x: t.clientX,
					y: t.clientY,
					px: this.panX,
					py: this.panY,
					middle: t.button === 1,
					moved: !1
				}, this.stage.dataset.cursor = "grabbing";
				return;
			}
			if (this.editor.playing) {
				this.pointers.delete(t.pointerId), this.onPlaybackTap?.();
				return;
			}
			if (this.interaction && this.editor.hostTool !== null) {
				if (t.button !== 0) return;
				let e = this.interaction, n = this.editor, r = () => `${n.doc.sessionId}|${n.activeLayerId}/${n.activeFrameId}|${n.playing}`, i = r(), a;
				this.safe(() => a = e.begin(this.sample(t)) ?? void 0);
				let o = a;
				o && (this.interaction !== e || n.hostTool === null) ? this.safe(() => o.cancel("tool-change")) : o && r() !== i ? this.safe(() => o.cancel(n.doc.sessionId === i.split("|")[0] ? n.playing ? "playback" : "target-change" : "document")) : o && (this.hostGesture = {
					pointerId: t.pointerId,
					gesture: o
				}), this.request();
				return;
			}
			let r = t.pointerType === "pen" && (t.button === 5 || !!(t.buttons & 32));
			if (t.button !== 0 && t.button !== 2 && !r) return;
			r && this.editor.tool !== "eraser" && (this.penEraser = this.editor.holdTool("eraser"));
			let i = this.editor;
			if (t.pointerType === "touch" && (i.tool === "fill" || i.tool === "picker")) this.pendingTap = {
				id: t.pointerId,
				input: this.input(t),
				tool: i.tool,
				layerId: i.activeLayerId,
				frameId: i.activeFrameId
			};
			else {
				this.drawingPointer = t.pointerId, this.drawingType = t.pointerType;
				try {
					this.editor.pointerDown(this.input(t));
				} catch (e) {
					this.drawingPointer = null, this.drawingType = "", this.penEraser && (this.penEraser = !1, this.editor.releaseTool()), this.editor.events.emit("notice", {
						message: e instanceof Error ? e.message : String(e),
						tone: "error"
					});
				}
			}
		}), t("pointermove", (t) => {
			let n = this.pointers.get(t.pointerId);
			if (n && (n.x = t.clientX, n.y = t.clientY), this.pinch && this.pointers.size >= 2) {
				let [t, n] = [...this.pointers.values()].filter((e) => e.type === "touch");
				if (!t || !n) return;
				let r = e.getBoundingClientRect(), i = ((t.x + n.x) / 2 - r.left) * this.dpr, a = ((t.y + n.y) / 2 - r.top) * this.dpr;
				if (!this.pinch.active) {
					let e = 8 * this.dpr, r = Math.abs(Math.hypot(t.x - n.x, t.y - n.y) - this.pinch.dist) * this.dpr;
					if (Math.hypot(i - this.pinch.sx, a - this.pinch.sy) < e && r < e) return;
					this.pinch.active = !0, this.multiTap && (this.multiTap.moved = !0), this.pinch.cx = i, this.pinch.cy = a;
				}
				this.panBy(i - this.pinch.cx, a - this.pinch.cy), this.pinch.cx = i, this.pinch.cy = a;
				let o = q(this.pinch.zoom * (Math.hypot(t.x - n.x, t.y - n.y) / this.pinch.dist));
				o !== this.zoom && this.setZoom(o, i, a);
			} else if (this.panning) {
				let e = this.panning;
				if (e.middle && !e.moved && Math.hypot(t.clientX - e.x, t.clientY - e.y) < 1) return;
				e.moved = !0, this.middleClick = null, this.panX = Math.round(this.panning.px + (t.clientX - this.panning.x) * this.dpr), this.panY = Math.round(this.panning.py + (t.clientY - this.panning.y) * this.dpr), this.fitted = !0;
				let n = !this.userAdjusted;
				this.userAdjusted = !0, this.request(), n && this.onViewChange?.();
			} else if (this.hostGesture && this.hostGesture.pointerId === t.pointerId) {
				let e = this.hostGesture.gesture, n = typeof t.getCoalescedEvents == "function" ? t.getCoalescedEvents() : [], r = (n.length ? n : [t]).map((e) => this.sample(e));
				this.safe(() => e.update(r)), this.request();
			} else if (this.interaction && this.editor.hostTool !== null && !this.hostGesture) {
				let e = this.interaction;
				e.hover && this.safe(() => e.hover(this.sample(t))), this.editor.setHover(this.toDoc(t.clientX, t.clientY));
			} else if (this.drawingPointer === t.pointerId) {
				let e = typeof t.getCoalescedEvents == "function" ? t.getCoalescedEvents() : [];
				for (let n of e.length ? e : [t]) this.editor.pointerMove(this.input(n));
			} else this.editor.setHover(this.toDoc(t.clientX, t.clientY));
		});
		let n = (e, t, n = "pointercancel") => {
			let r = this.hostGesture;
			if (r && r.pointerId === e.pointerId) {
				this.pointers.delete(e.pointerId), this.hostGesture = null, t ? this.safe(() => r.gesture.cancel(n)) : this.safe(() => r.gesture.commit(this.sample(e))), this.request();
				return;
			}
			if (!this.pointers.has(e.pointerId) && this.drawingPointer !== e.pointerId) return;
			this.pointers.delete(e.pointerId), this.invalidatePendingTap();
			let i = this.pendingTap;
			if (i && i.id === e.pointerId && (this.pendingTap = null, !t)) try {
				this.editor.pointerDown(i.input), this.editor.pointerUp(i.input);
			} catch (e) {
				this.editor.events.emit("notice", {
					message: e instanceof Error ? e.message : String(e),
					tone: "error"
				});
			}
			this.pointers.size < 2 && (this.pinch = null);
			let a = this.multiTap;
			if (a && this.pointers.size === 0 ? (this.multiTap = null, !t && !a.moved && e.timeStamp - a.start < 400 && this.onMultiTap?.(a.fingers)) : a && t && (this.multiTap = null), this.panning && this.pointers.size === 0) {
				let n = this.panning;
				this.panning = null, delete this.stage.dataset.cursor;
				let r = n.middle && !n.moved && !t && Math.hypot(e.clientX - n.x, e.clientY - n.y) < 1, i = this.middleClick;
				this.middleClick = r ? {
					x: e.clientX,
					y: e.clientY,
					time: e.timeStamp
				} : null, r && i && e.timeStamp - i.time <= 400 && Math.hypot(e.clientX - i.x, e.clientY - i.y) < 6 ? (this.middleClick = null, this.fit()) : this.onViewChange?.();
			}
			this.drawingPointer === e.pointerId && (this.drawingPointer = null, this.drawingType = "", t ? this.editor.cancelStroke() : this.editor.pointerUp(this.input(e)), this.penEraser && (this.penEraser = !1, this.editor.releaseTool()));
		};
		t("pointerup", (e) => n(e, !1)), t("pointercancel", (e) => n(e, !0)), t("lostpointercapture", (e) => {
			(this.drawingPointer === e.pointerId || this.hostGesture?.pointerId === e.pointerId || this.pointers.has(e.pointerId)) && n(e, !0, "capture-lost");
		}), t("pointerleave", () => {
			if (this.drawingPointer === null && this.editor.setHover(null), !this.hostGesture && this.interaction?.hover) {
				let e = this.interaction;
				this.safe(() => e.hover(null));
			}
		}), t("wheel", (t) => {
			t.preventDefault(), this.middleClick = null;
			let n = e.getBoundingClientRect(), r = (t.clientX - n.left) * this.dpr, i = (t.clientY - n.top) * this.dpr, a = t.deltaMode === 1, o = a || t.deltaX === 0 && Math.abs(t.deltaY) >= 50 && Number.isInteger(t.deltaY);
			t.ctrlKey && !a && !o ? (this.pinchAccum += -t.deltaY, Math.abs(this.pinchAccum) > 12 && (this.zoomStep(this.pinchAccum > 0 ? 1 : -1, r, i), this.pinchAccum = 0)) : o || t.ctrlKey ? this.zoomStep(t.deltaY < 0 ? 1 : -1, r, i) : this.panBy(-(t.shiftKey ? t.deltaY : t.deltaX) * this.dpr, -(t.shiftKey ? 0 : t.deltaY) * this.dpr), this.editor.setHover(this.toDoc(t.clientX, t.clientY));
		}, { passive: !1 });
	}
	pinchAccum = 0;
	css = null;
	token(e, t) {
		return (this.css ?? getComputedStyle(this.stage)).getPropertyValue(e).trim() || t;
	}
	destroy() {
		this.cancelHostGesture("teardown"), this.interaction = null, this.overlays = [], this.display = null, cancelAnimationFrame(this.frameReq), clearInterval(this.antsTimer), this.ro.disconnect(), this.dprCleanup?.();
		for (let e of this.disposers) e();
		this.disposers = [];
	}
};
function q(e) {
	let t = K[0];
	for (let n of K) Math.abs(Math.log(n / e)) < Math.abs(Math.log(t / e)) && (t = n);
	return t;
}
// src/ui/workspace.ts
var J = [
	{
		id: "pencil",
		name: "Pencil",
		key: "B",
		icon: "pencil",
		about: "Draw one pixel at a time"
	},
	{
		id: "eraser",
		name: "Eraser",
		key: "E",
		icon: "eraser",
		about: "Rub pixels out"
	},
	{
		id: "fill",
		name: "Fill",
		key: "G",
		icon: "fill",
		about: "Fill an area with your colour"
	},
	{
		id: "picker",
		name: "Eyedropper",
		key: "I",
		icon: "picker",
		about: "Pick a colour from the canvas. Right-click for the secondary colour."
	},
	{
		id: "shape",
		name: "Shapes",
		key: "U",
		icon: "shape",
		about: "Lines, rectangles and ovals"
	},
	{
		id: "select",
		name: "Select",
		key: "M",
		icon: "select",
		about: "Mark part of your drawing to move or change it"
	},
	{
		id: "move",
		name: "Move",
		key: "V",
		icon: "move",
		about: "Slide your drawing around"
	}
], ke = 48, Ae = [
	16,
	32,
	64,
	128
], je = "abcdefghilmnosuvwxyz";
function Me(e) {
	let t = (e) => (e ?? "").replaceAll("|", "/") || void 0;
	return X(t(e.label), t(e.key), t(e.about));
}
function Ne(e) {
	let t = "http://www.w3.org/2000/svg", n = document.createElementNS(t, "svg");
	for (let [e, t] of Object.entries({
		class: "icon",
		viewBox: "0 0 24 24",
		width: "20",
		height: "20",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.75",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
		focusable: "false"
	})) n.setAttribute(e, t);
	for (let r of e) {
		let e = document.createElementNS(t, "path");
		e.setAttribute("d", r), n.append(e);
	}
	return n;
}
var Pe = class {
	editor;
	viewport;
	root;
	title;
	opts;
	app;
	els = {};
	drawerOpen = !1;
	drawerTouched = !1;
	framesOpen = !1;
	get timelineAvailable() {
		return this.editor.clips === null || this.editor.activeClip !== null;
	}
	playing = 0;
	noticeTimer = 0;
	popover = null;
	popoverAnchor = null;
	popoverCleanup = null;
	saving = !1;
	disposers = [];
	renderQueued = !1;
	thumbsQueued = !1;
	constructor(e, t) {
		this.root = e, this.opts = t, this.title = t.title ?? "Untitled";
		let r = new c({
			width: t.width ?? 32,
			height: t.height ?? 32,
			palette: t.palette?.map(E).filter((e) => e !== null) ?? n,
			history: { maxBytes: (t.historyLimitMB ?? 128) * 1024 * 1024 }
		});
		this.editor = new de(r), this.build(), this.viewport = new Oe(this.editor, this.els.canvas, this.els.stage), this.viewport.onViewChange = () => this.renderStatus(), this.viewport.getInsets = (e) => this.measureInsets(e), this.layoutChrome(), this.viewport.fit();
		let i = "", a = 0, o = () => {
			this.layoutChrome();
			let e = [...this.app.querySelectorAll(":scope > .float")].map((e) => `${e.offsetWidth}x${e.offsetHeight}`).join();
			e !== i && (i = e, this.refitChrome());
		}, s = new ResizeObserver((e) => {
			e.some((e) => e.target === this.app) && o(), a ||= requestAnimationFrame(() => {
				a = 0, o(), this.refitChrome();
			});
		});
		s.observe(this.app);
		for (let e of this.app.querySelectorAll(":scope > .float")) s.observe(e);
		this.disposers.push(() => {
			s.disconnect(), cancelAnimationFrame(a);
		}), this.bind(), this.render();
	}
	build() {
		let e = Fe(this.root), t = this.els, n = (e, t, n, r, i = {}) => L("button", {
			type: "button",
			class: "icon",
			"aria-label": t,
			"data-tip": n,
			html: U(e),
			onclick: r,
			...i
		});
		t.docName = L("span", { class: "name" }, this.title), t.dirtyDot = L("span", {
			class: "dot",
			hidden: !0
		}), t.docBtn = L("button", {
			type: "button",
			class: "doc-btn",
			"aria-haspopup": "menu",
			"data-tip": X("Document", void 0, "New, open, save and resize")
		}, L("span", {
			class: "doc-glyph",
			html: U("file")
		}), t.docName, t.dirtyDot, L("span", { html: U("chevronDown") })), t.undo = n("undo", "Undo", X("Undo", `${B}Z`), () => this.undoAnnounced()), t.redo = n("redo", "Redo", X("Redo", `${B}${H}Z`), () => this.redoAnnounced()), t.undo.classList.add("hist"), t.redo.classList.add("hist");
		let r = L("div", {
			class: "float bar lead",
			role: "toolbar",
			"aria-label": "Document"
		}, t.docBtn, L("span", { class: "sep hist" }), t.undo, t.redo);
		t.nativeOptions = L("div", { class: "native-options" }), t.hostOptions = L("div", {
			class: "host-options-inline",
			hidden: !0
		}), this.hostOptionControls = new G(t.hostOptions), t.options = L("div", {
			class: "float bar ctx",
			role: "toolbar",
			"aria-label": "Tool options"
		}, t.nativeOptions, t.hostOptions), t.optionsMore = L("button", {
			type: "button",
			class: "float options-more",
			"aria-haspopup": "dialog",
			"aria-label": "Tool options"
		}, L("span", { html: U("sliders") }), L("span", {}, "Options")), t.optionsMore.addEventListener("click", () => this.openOptionsPopover(t.optionsMore)), t.ctxMore = L("button", {
			type: "button",
			class: "icon ctx-more",
			"aria-label": "More options",
			"aria-haspopup": "dialog",
			"data-tip": "More options",
			html: U("more")
		}), t.ctxMore.addEventListener("click", () => this.openOptionsPopover(t.ctxMore)), t.layersBtn = L("button", {
			type: "button",
			class: "labelled layers-btn",
			"aria-pressed": "false",
			"aria-label": "Layers",
			"data-tip": X("Layers", void 0, "Stack parts of your drawing"),
			html: U("layers")
		}, L("span", { class: "label-text" }, "Layers")), t.animateBtn = L("button", {
			type: "button",
			class: "labelled",
			"aria-pressed": "false",
			"aria-label": "Animate",
			"data-tip": X("Animate", void 0, "Add frames and play them"),
			html: U("frames")
		}, L("span", { class: "label-text" }, "Animate"));
		let i = !!this.opts.onSave && this.opts.saveButton !== !1;
		t.exportBtn = L("button", {
			type: "button",
			class: i ? "labelled" : "labelled export-btn",
			"data-tip": X("Export", `${B}${H}E`, "Download or copy your picture"),
			"aria-label": "Export",
			onclick: () => this.openExportDialog()
		}, L("span", { html: U("share") }), L("span", { class: "label-text" }, "Export")), t.saveText = L("span", { class: "save-text" }, this.opts.saveLabel ?? "Save"), t.saveCompactText = L("span", {
			class: "save-compact-text",
			hidden: !0
		}), t.saveIndicator = L("span", {
			class: "save-indicator",
			hidden: !0,
			"aria-hidden": "true"
		}), t.saveBtn = L("button", {
			type: "button",
			class: "primary save-btn",
			hidden: !i,
			onclick: () => void this.save()
		}, t.saveText, t.saveCompactText, t.saveIndicator);
		let a = this.opts.closeLabel ?? "Close editor", o = this.opts.onClose ? n("close", a, a.replaceAll("|", "/"), () => this.opts.onClose?.(), { class: "icon close-btn" }) : null;
		t.animateBtn.classList.add("opt"), i && t.exportBtn.classList.add("opt"), t.redo.classList.add("opt2"), t.toolbarFit = n("fit", "Fit to window", X("Fit to window", "0"), () => this.viewport.fit()), t.toolbarFit.hidden = !0;
		let s = L("div", {
			class: "float bar trail",
			role: "toolbar",
			"aria-label": "Panels and output"
		}, t.layersBtn, t.animateBtn, L("span", { class: "sep" }), t.exportBtn, t.toolbarFit, t.saveBtn, o);
		t.hostControls = L("div", {
			class: "float bar host-controls",
			hidden: !0
		}), this.hostControls = new G(t.hostControls), t.hostStatus = L("div", {
			class: "host-status",
			hidden: !0,
			"aria-hidden": "true"
		}), t.hostStatusLive = L("div", {
			class: "sr-only",
			role: "status",
			"aria-atomic": "true"
		}), t.rail = L("div", {
			class: "float rail",
			role: "toolbar",
			"aria-label": "Tools",
			"aria-orientation": "vertical"
		});
		for (let e of J) e.id === "shape" && t.rail.append(L("span", {
			class: "rule",
			role: "separator"
		})), t.rail.append(L("button", {
			type: "button",
			"data-tool": e.id,
			"aria-label": e.name,
			"aria-pressed": "false",
			"data-tip": X(e.name, e.key, e.about),
			html: U(e.icon),
			onclick: (t) => {
				if (this.app.classList.contains("tools-collapsed") && this.editor.tool === e.id) return this.openToolsPopover(t.currentTarget);
				this.editor.setTool(e.id);
			}
		}));
		t.wellB = L("span", { class: "b checks" }), t.wellA = L("span", { class: "a checks" }), t.well = L("button", {
			type: "button",
			class: "well",
			"aria-label": "Colours",
			"aria-haspopup": "dialog",
			"data-tip": X("Colours", "X swaps", "Mix any colour and edit the palette")
		}, t.wellB, t.wellA), t.well.addEventListener("click", () => this.openColors("primary")), t.quick = L("div", {
			class: "quick",
			role: "listbox",
			"aria-label": "Palette",
			"aria-orientation": "horizontal"
		}), Ie(t.quick, ".swatch"), t.quick.addEventListener("wheel", (e) => {
			t.quick.scrollWidth <= t.quick.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || (e.preventDefault(), t.quick.scrollLeft += e.deltaY);
		}, { passive: !1 }), t.quick.addEventListener("scroll", () => this.syncQuickFade(), { passive: !0 }), t.quickOptions = L("button", {
			type: "button",
			class: "icon quick-options",
			"aria-label": "Tool options",
			"aria-haspopup": "dialog",
			"data-tip": "Tool options",
			html: U("sliders")
		}), t.quickOptions.addEventListener("click", () => this.openOptionsPopover(t.quickOptions)), t.palette = L("div", {
			class: "float palette",
			role: "toolbar",
			"aria-label": "Colours"
		}, t.well, t.quick, t.quickOptions), t.canvas = L("canvas", {
			tabindex: 0,
			"aria-label": $(32, 32),
			role: "application",
			"aria-roledescription": "drawing canvas"
		}), t.notice = L("div", {
			class: "notice",
			"aria-hidden": "true",
			hidden: !0
		}), t.startHint = L("div", {
			class: "start-hint",
			"aria-hidden": "true"
		}, L("span", { class: "long" }, (this.opts.chrome ?? "full") === "full" ? matchMedia("(pointer: coarse)").matches ? "Draw with one finger · pinch to zoom · two-finger tap undoes" : "Click or drag to draw · drop an image to open it" : "Draw anywhere"), L("span", { class: "short" }, "Draw here")), t.stage = L("main", { class: "stage" }, t.canvas, t.startHint, L("div", { class: "drop" }, "Drop an image or project to open it")), t.zoom = L("button", {
			type: "button",
			class: "zoom-btn",
			"aria-haspopup": "menu",
			"data-tip": X("View", void 0, "Zoom, grid and rulers")
		}), t.coords = L("span", {
			class: "coords",
			"aria-label": "Pointer position",
			hidden: !0
		});
		let c = L("div", {
			class: "float zoombar",
			role: "toolbar",
			"aria-label": "View"
		}, t.coords, n("minus", "Zoom out", X("Zoom out", "−"), () => this.viewport.zoomStep(-1)), t.zoom, n("plus", "Zoom in", X("Zoom in", "+"), () => this.viewport.zoomStep(1)), t.fit = n("fit", "Fit to window", X("Fit to window", "0"), () => this.viewport.fit()));
		t.fit.hidden = !0, t.layerList = L("ul", {
			class: "layer-list",
			"aria-label": "Layers"
		}), t.layerProps = L("div", { class: "layer-props" }), t.drawer = L("aside", {
			class: "float panel",
			"aria-label": "Layers",
			hidden: !0
		}, L("header", {}, L("h2", {}, "Layers"), n("plus", "New layer", X("New layer", `${H}N`), () => this.editor.addLayer(), { "data-requires": "layers" }), n("more", "Layer actions", "Layer actions", void 0, { "aria-haspopup": "menu" }), n("close", "Close layers", "Close", () => this.toggleDrawer(!1))), t.layerList, t.layerProps), t.drawer.querySelector("[aria-label=\"Layer actions\"]").addEventListener("click", (e) => this.openLayerMenu(e.currentTarget)), t.playBtn = n("play", "Play", X("Play", "Enter"), () => this.togglePlay()), t.onionBtn = n("onion", "Onion skin", X("Onion skin", "O", "Show the frames before and after, faintly"), () => this.editor.setOnionSkin(!this.editor.onionSkin), { "aria-pressed": "false" }), t.frameList = L("div", {
			class: "frame-list",
			role: "listbox",
			"aria-label": "Frames",
			"aria-orientation": "horizontal"
		}), t.frameDuration = L("input", {
			type: "number",
			min: 10,
			max: 1e4,
			step: 10,
			"aria-label": "Frame duration in milliseconds",
			"data-tip": X("Frame time", void 0, "How long this frame shows, in milliseconds")
		}), t.frameDuration.addEventListener("change", () => this.attempt(() => this.editor.doc.setFrameDuration(this.editor.activeFrameId, Number(t.frameDuration.value))));
		let l = (e) => (e.classList.add("wide-only"), e), u = t.frameActions = n("more", "Frame actions", "Frame actions", void 0, { "aria-haspopup": "menu" });
		u.hidden = !0, u.addEventListener("click", () => this.openFrameMenu(u)), t.prevFrame = n("prev", "Previous frame", X("Previous frame", ","), () => this.editor.stepFrame(-1)), t.nextFrame = n("next", "Next frame", X("Next frame", "."), () => this.editor.stepFrame(1)), t.clipName = L("span", {
			class: "clip-name",
			hidden: !0
		}), t.timelineControls = L("div", {
			class: "timeline-context",
			hidden: !0
		}), this.timelineControls = new G(t.timelineControls), t.frames = L("section", {
			class: "float timeline",
			"aria-label": "Animation",
			hidden: !0
		}, l(t.prevFrame), t.playBtn, l(t.nextFrame), l(t.onionBtn), l(L("span", { class: "sep" })), l(t.clipName), t.timelineControls, t.frameList, n("plus", "New frame", X("New frame", `${V}N`), () => this.editor.addFrame(!1), { "data-requires": "frames" }), l(n("duplicate", "Duplicate frame", X("Duplicate frame", `${H}${V}N`), () => this.editor.addFrame(!0), { "data-requires": "frames" })), l(n("trash", "Delete frame", "Delete frame", () => this.editor.doc.removeFrame(this.editor.activeFrameId), { "data-requires": "frames" })), l(L("span", {
			class: "sep",
			"data-requires": "timing"
		})), l(L("label", {
			class: "ms",
			"data-requires": "timing"
		}, L("span", { class: "sr-only" }, "Duration"), t.frameDuration, "ms")), u), t.exitFocus = L("button", {
			type: "button",
			class: "float exit-focus",
			hidden: !0,
			onclick: () => this.setFocusMode(!1)
		}, "Show controls"), t.live = L("div", {
			class: "sr-only",
			role: "status",
			"aria-live": "polite",
			"aria-atomic": "true"
		}), t.tip = L("div", {
			class: "tip",
			"aria-hidden": "true",
			hidden: !0
		});
		let d = L("div", { class: "feedback" }, t.hostStatus, t.notice);
		this.app = L("div", {
			class: "app",
			"data-chrome": this.opts.chrome ?? "full"
		}, r, t.hostControls, s, t.options, t.optionsMore, t.rail, t.palette, t.stage, t.drawer, t.frames, c, d, t.exitFocus, t.live, t.hostStatusLive, t.tip), this.root.append(e, this.app);
	}
	fittedChromeKey = "";
	refitChrome() {
		if (this.hostChrome?.timelineControls?.length) {
			let e = [
				this.app.clientWidth,
				this.app.clientHeight,
				this.drawerOpen,
				this.framesOpen,
				this.timelineAvailable,
				this.editor.doc.width,
				this.editor.doc.height
			].join("/");
			if (e === this.fittedChromeKey) return;
			this.fittedChromeKey = e;
		} else this.fittedChromeKey = "";
		this.viewport.refit();
	}
	measureInsets(e = !1) {
		let t = getComputedStyle(this.app), n = (e) => Number.parseFloat(t.getPropertyValue(`--pixiful-safe-${e}`)) || 0, r = {
			top: n("t") + 4,
			right: n("r") + 4,
			bottom: n("b") + 4,
			left: n("l") + 4
		};
		if (this.app.dataset.chrome === "none") return r;
		let i = this.app.getBoundingClientRect();
		if (!i.width || !i.height) return r;
		let a = i.width <= 640, o = this.app.classList.contains("short");
		for (let t of this.app.querySelectorAll(a ? ":scope > .float:not(.panel)" : ":scope > .float")) {
			if (t.hidden || getComputedStyle(t).display === "none") continue;
			let n = t.getBoundingClientRect();
			if (!n.width || !n.height) continue;
			let s = t.matches(".rail") ? a && !o ? "bottom" : "left" : t.matches(".palette") ? o ? "left" : "bottom" : t.matches(".bar.ctx, .options-more") ? a ? "bottom" : "top" : t.matches(".zoombar") ? a ? "top" : "bottom" : t.matches(".timeline") ? "bottom" : t.matches(".panel") ? "right" : "top";
			if (e && s === "bottom") continue;
			let c = s === "top" ? n.bottom - i.top : s === "bottom" ? i.bottom - n.top : s === "left" ? n.right - i.left : i.right - n.left;
			r[s] = Math.max(r[s], c + 4);
		}
		return r;
	}
	layoutChrome() {
		let e = this.app, t = this.els, n = `${e.className}|${t.well.parentElement === t.rail}`, r = e.clientWidth <= 640;
		r !== this.lastCompact && (this.lastCompact = r, requestAnimationFrame(() => requestAnimationFrame(() => this.refitChrome())));
		let i = this.framesOpen && this.timelineAvailable;
		e.classList.toggle("animating", i), e.classList.toggle("ctx-live", !!(this.editor.selection || this.editor.floating)), e.classList.remove("ctx-tight", "ctx-below", "tight", "tighter", "tightest", "save-compact", "save-wrap", "tiniest", "rail-2col", "ctx-icons", "ctx-collapsed", "sheet-covers", "tools-collapsed", "pal-off", "tl-compact", "tl-off", "short");
		for (let t of [
			"--pixiful-pal-x",
			"--pixiful-pal-max",
			"--pixiful-pal-b",
			"--pixiful-pal-l",
			"--pixiful-ctx-b",
			"--pixiful-tl-b",
			"--pixiful-tl-left",
			"--pixiful-tl-right",
			"--pixiful-rail-top",
			"--pixiful-rail-shift"
		]) e.style.removeProperty(t);
		for (let t of [
			"--pixiful-host-ctx-top",
			"--pixiful-host-ctx-x",
			"--pixiful-protected-bottom",
			"--pixiful-save-max"
		]) e.style.removeProperty(t);
		this.protectedChromeBottom = 0, t.well.parentElement !== t.palette && t.palette.prepend(t.well);
		let a = e.getBoundingClientRect(), o = t.rail, s = t.palette, c = t.frames, l = t.options, u = (e) => `${Math.round(e)}px`, d = 8, f = (e, t) => {
			let n = e.getBoundingClientRect(), r = t.getBoundingClientRect();
			return !n.width || !r.width ? !1 : n.left < r.right + d && r.left < n.right + d && n.top < r.bottom && r.top < n.bottom;
		}, p = e.querySelector(".bar.lead"), m = e.querySelector(".bar.trail");
		for (let t of [
			"tight",
			"tighter",
			"tightest",
			"save-compact",
			"tiniest"
		]) {
			if (!f(p, m)) break;
			e.classList.add(t);
		}
		let h = t.saveBtn;
		if (h && !h.hidden && f(p, m)) {
			let t = m.getBoundingClientRect().right - p.getBoundingClientRect().right - d, n = m.offsetWidth - h.offsetWidth;
			e.style.setProperty("--pixiful-save-max", u(Math.floor(t - n - 1))), e.classList.add("save-wrap");
		}
		let g = (...e) => Math.max(0, ...e.filter((e) => e.offsetHeight).map((e) => e.getBoundingClientRect().bottom - a.top)), _ = t.hostControls;
		_.style.removeProperty("left"), _.style.removeProperty("top");
		let v = !!_.offsetHeight, y = _.getBoundingClientRect(), b = g(p, m);
		v && (f(_, p) || f(_, m)) && (_.style.top = u(b + d));
		let x = (t) => {
			this.protectedChromeBottom = t + d, e.style.setProperty("--pixiful-protected-bottom", u(this.protectedChromeBottom));
		}, S = Math.max(b, g(_));
		if (v && (e.style.setProperty("--pixiful-host-ctx-top", u(S + d)), x(S)), r) {
			let t = o.querySelector("button[data-tool]")?.offsetHeight || 44, n = o.offsetHeight > t + 24, r = v ? this.protectedChromeBottom : b + 8;
			if (!n) {
				let e = a.bottom - o.getBoundingClientRect().top + 8 + s.offsetHeight + 8, t = v && i ? c.offsetHeight + 8 : 0;
				a.height - r - e - t < Math.max(140, a.height * .45) && (n = !0);
			}
			n && e.classList.add("tools-collapsed"), n && a.height - r - (a.bottom - o.getBoundingClientRect().top + 8) < ke && e.classList.add("short");
			let d = o.getBoundingClientRect();
			n ? (e.style.setProperty("--pixiful-pal-l", u(d.right - a.left + 8)), e.style.setProperty("--pixiful-pal-b", u(a.bottom - d.bottom))) : e.style.setProperty("--pixiful-pal-b", u(a.bottom - d.top + 8)), l.scrollWidth > l.clientWidth + 1 && e.classList.add("ctx-tight");
			let f = a.bottom - Math.min(d.top, s.offsetHeight ? s.getBoundingClientRect().top : d.top);
			e.style.setProperty("--pixiful-ctx-b", u(f + 8)), l.offsetHeight && (f += 8 + l.offsetHeight), e.style.setProperty("--pixiful-tl-b", u(f + 8));
		} else {
			a.height < (i ? 560 : 460) && (e.classList.add("pal-off"), o.append(t.well));
			let n = o.querySelectorAll(":scope > button:not([hidden])").length, r = o.querySelector("button")?.offsetHeight || 40, s = a.height - 2 * ((t.undo.offsetHeight || 32) + 12) - 48 - 12, c = Math.max(1, Math.floor(s / (r + 4))), l = Math.ceil(n / c);
			if (l === 1 && o.scrollHeight > o.clientHeight + 1 && (l = 2), l > 1) for (e.classList.add("rail-2col"), e.style.setProperty("--pixiful-rail-cols", String(l)); l < 4 && o.getBoundingClientRect().height > s + 16;) l++, e.style.setProperty("--pixiful-rail-cols", String(l));
			let d = o.getBoundingClientRect();
			e.style.setProperty("--pixiful-tl-left", u(d.right - a.left + 12)), this.drawerOpen && !t.drawer.hidden && e.style.setProperty("--pixiful-tl-right", u(a.right - t.drawer.getBoundingClientRect().left + 12));
		}
		if (!r) {
			d = 12, (f(l, p) || f(l, m)) && e.classList.add("ctx-below"), l.scrollWidth > l.clientWidth + 1 && e.classList.add("ctx-icons");
			let n = l.scrollWidth > l.clientWidth + 1, r = _.style.top, i = (t) => {
				let n = t.getBoundingClientRect().width, i = y.width + d + n, o = getComputedStyle(e), s = (e) => (Number.parseFloat(o.getPropertyValue(`--pixiful-safe-${e}`)) || 0) + (Number.parseFloat(o.getPropertyValue("--pixiful-gap")) || 0), c = s("l"), l = a.width - s("r");
				if (n && i <= l - c) {
					let t = p.offsetWidth ? p.getBoundingClientRect().right - a.left + d : c, r = m.offsetWidth ? m.getBoundingClientRect().left - a.left - d : l, o = i <= r - t, s = o ? t : c, u = (o ? r : l) - i, f = Math.max(s, Math.min(u, (c + l - i) / 2)), h = o ? y.top - a.top : b + d;
					_.style.left = `${f + y.width / 2}px`, _.style.top = `${h}px`, e.style.setProperty("--pixiful-host-ctx-x", `${f + y.width + d + n / 2}px`), e.style.setProperty("--pixiful-host-ctx-top", `${h}px`), S = Math.max(b, g(_));
				} else _.style.removeProperty("left"), _.style.top = r, S = Math.max(b, g(_)), e.style.removeProperty("--pixiful-host-ctx-x"), e.style.setProperty("--pixiful-host-ctx-top", u(S + 8));
			};
			v && !n && i(l);
			let s = this.measureInsets();
			(n || a.height - s.top - s.bottom < Math.max(112, a.height * .5)) && (e.classList.add("ctx-collapsed"), v && i(t.optionsMore)), v && x(Math.max(S, g(l, t.optionsMore)));
			let c = v ? this.protectedChromeBottom + 4 : g(p, l, t.optionsMore) + 12;
			o.getBoundingClientRect().top - a.top < c && (e.style.setProperty("--pixiful-rail-top", u(c)), e.style.setProperty("--pixiful-rail-shift", "none"));
		}
		if (t.frameActions.hidden = !i || !this.frameMenuItems().length, i && c.scrollWidth > c.clientWidth + 1 && e.classList.add("tl-compact"), t.frameActions.hidden = !i || !this.frameMenuItems().length, i) {
			let t = this.measureInsets();
			a.height - t.top - t.bottom < ke && (e.classList.add("tl-off"), e.classList.remove("animating"));
		}
		let C = i && !e.classList.contains("tl-off");
		if (this.popoverAnchor === t.frameActions) {
			let e = this.frameMenuItems().map(({ label: e }) => e).join("|");
			(!C || t.frameActions.hidden || e !== this.openFrameMenuLabels) && (this.closePopover(), (C ? t.playBtn : t.animateBtn).focus({ preventScroll: !0 }));
		}
		let w = C || !t.timelineControls.hidden;
		if (t.animateBtn.setAttribute("aria-pressed", String(C)), !r && !e.classList.contains("pal-off")) {
			let n = e.querySelector(".zoombar"), r = o.getBoundingClientRect().right - a.left + 12, i = a.width - 12;
			w ? (e.style.setProperty("--pixiful-pal-b", u(a.bottom - c.getBoundingClientRect().top + 8)), this.drawerOpen && !t.drawer.hidden && (i = t.drawer.getBoundingClientRect().left - a.left - 12)) : n.offsetWidth && (i = n.getBoundingClientRect().left - a.left - 12);
			let l = Math.max(0, Math.min(s.offsetWidth, i - r)), d = this.measureInsets(), f = (d.left + a.width - d.right) / 2;
			e.style.setProperty("--pixiful-pal-max", u(l)), e.style.setProperty("--pixiful-pal-x", u(Math.max(r + l / 2, Math.min(i - l / 2, f))));
		}
		if (r && this.drawerOpen) {
			let n = t.drawer.getBoundingClientRect().top, r = (e) => {
				let t = e.filter((e) => !e.hidden && e.offsetHeight && getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect().top);
				return t.length ? Math.min(...t) - n - 8 : Infinity;
			}, i = r(w ? [c] : [
				l,
				s,
				o
			]);
			i < 112 && !w && (e.classList.add("sheet-covers"), i = r([o])), Number.isFinite(i) ? t.drawer.style.maxHeight = `${Math.max(w ? 0 : 112, i)}px` : t.drawer.style.removeProperty("max-height");
		} else t.drawer.style.removeProperty("max-height");
		let T = r ? g(e.querySelector(".zoombar")) : g(l, t.optionsMore);
		e.style.setProperty("--pixiful-feedback-top", u(Math.max(S, T, g(t.exitFocus)) + 4)), this.syncQuickFade(), C && t.frameList.clientWidth !== this.lastFrameListWidth && this.revealFrame(), this.lastFrameListWidth = t.frameList.clientWidth, `${e.className}|${t.well.parentElement === t.rail}` !== n && queueMicrotask(() => this.refitChrome());
		let E = this.popoverAnchor;
		if (v && E && !E.offsetWidth) {
			let e = this.popover?.contains(this.root.activeElement);
			if (this.closePopover(), e) {
				let e = [
					t.ctxMore,
					t.optionsMore,
					t.quickOptions
				].find((e) => e.offsetWidth);
				e ? e.focus() : this.focus();
			}
		} else this.repositionPopover?.();
	}
	syncQuickFade() {
		let e = this.els.quick, t = (e.scrollLeft > 1 ? "l" : "") + (e.scrollLeft + e.clientWidth < e.scrollWidth - 1 ? "r" : "");
		e.dataset.more !== t && (e.dataset.more = t);
	}
	lastCompact = null;
	get timelineShown() {
		return this.timelineAvailable && this.framesOpen && !this.app.classList.contains("tl-off");
	}
	toggleTimelineByUser() {
		let e = "No room for the timeline. Make the editor taller.";
		this.framesOpen && this.app.classList.contains("tl-off") ? this.notify(e) : (this.toggleFrames(), requestAnimationFrame(() => {
			this.framesOpen && this.app.classList.contains("tl-off") && this.notify(e);
		}));
	}
	repositionPopover = null;
	setFocusMode(e) {
		this.app.classList.toggle("focus-mode", e), this.els.exitFocus.hidden = !e, this.refitChrome(), e || this.focus();
	}
	bind() {
		let e = this.editor, t = this.els, n = (e) => this.disposers.push(e);
		n(e.events.on("state", () => {
			this.queueRender();
			let t = e.doc.layers.length, n = e.doc.frames.length;
			this.lastCounts && this.lastCounts.doc === e.doc && (t === this.lastCounts.layers ? n !== this.lastCounts.frames && this.announce(n > this.lastCounts.frames ? `Frame ${e.doc.frameIndex(e.activeFrameId) + 1} added` : "Frame deleted") : this.announce(t > this.lastCounts.layers ? "Layer added" : "Layer deleted")), this.lastCounts = {
				doc: e.doc,
				layers: t,
				frames: n
			}, e.tool !== this.lastAnnouncedTool && (this.lastAnnouncedTool && this.announce(J.find((t) => t.id === e.tool)?.name ?? (e.tool === "hand" ? "Hand" : e.tool)), this.lastAnnouncedTool = e.tool);
		})), n(e.events.on("document", (e) => this.els.canvas.setAttribute("aria-label", $(e.width, e.height)))), t.canvas.setAttribute("aria-label", $(e.doc.width, e.doc.height)), n(e.events.on("document", () => {
			this.drawerTouched = !1, this.lastLayersKey = "", this.stopPlay(), this.queueRender();
		})), n(e.events.on("pixels", ({ frameId: e, layerId: t, rect: n }) => this.markThumbs(e, t, n))), n(e.events.on("document", (e) => {
			this.hasArt = !e.layers.every((t) => e.frames.every((n) => !e.peekCel(t.id, n.id) || e.peekCel(t.id, n.id).isEmpty())), this.hasHistory = !1, (this.hasArt || e.host) && (this.els.startHint.hidden = !0), this.staleLayerThumbs.all = !0, this.staleFrameThumbs.all = !0, this.callHost(() => this.opts.onDocumentChange?.());
		})), n(e.events.on("frame", () => {
			this.playing && this.stopPlay(!1), this.staleLayerThumbs.all = !0, this.queueThumbs();
		})), n(e.events.on("history", () => {
			this.stopPlay(), this.els.startHint.hidden = !0, this.hasArt = !0;
		})), n(e.events.on("overlay", () => this.renderCoords())), n(e.events.on("history", () => this.callHost(() => this.opts.onChange?.()))), n(e.events.on("notice", (e) => this.notify(e.message, e.tone))), n(e.events.on("refused", (t) => {
			e.quietRefusals || this.notify(t.message, "info");
		})), this.viewport.onPlaybackTap = () => this.stopPlay(), this.viewport.onMultiTap = (t) => {
			let n = e.doc.history;
			if (t === 2) {
				let e = n.undoLabel, t = this.undoAnnounced();
				t === "undone" ? this.notify(e ? `Undo: ${e}` : "Undo") : t === "cancelled" && this.notify("Cancelled");
			} else if (t === 3) {
				let e = n.redoLabel;
				this.redoAnnounced() === "redone" && this.notify(e ? `Redo: ${e}` : "Redo");
			}
		}, n(e.events.on("display", (t) => {
			for (let n of this.els.frameList.querySelectorAll(".frame")) {
				let r = e.playing && (n.dataset.occ === void 0 ? n.dataset.id === t : n.dataset.occ === String(e.playOccurrence));
				n.classList.toggle("frame-playing", r);
			}
		})), n(e.events.on("clip", () => {
			this.playing && this.stopPlay(!1);
		})), n(e.events.on("dirty", (e) => {
			t.dirtyDot.hidden = !e, this.callHost(() => this.opts.onDirtyChange?.(e)), this.app.dispatchEvent(new CustomEvent("pixiful-dirty", {
				detail: e,
				bubbles: !0,
				composed: !0
			}));
		})), Ie(t.frameList, ".frame"), t.docBtn.addEventListener("click", () => this.openDocMenu()), t.zoom.addEventListener("click", () => this.openViewMenu()), t.layersBtn.addEventListener("click", () => this.toggleDrawer()), t.animateBtn.addEventListener("click", () => this.toggleTimelineByUser());
		let r = this.root.host, i = () => this.hasFocus = !0, a = (e) => {
			let t = e.relatedTarget;
			t && (r.contains(t) || this.root.contains(t)) || t && (this.hasFocus = !1);
		};
		r.addEventListener("focusin", i), r.addEventListener("focusout", a), this.disposers.push(() => {
			r.removeEventListener("focusin", i), r.removeEventListener("focusout", a);
		});
		let o = (e) => this.onKey(e), s = (t) => {
			t.key === " " && e.tool === "hand" && e.releaseTool(), t.key === "Alt" && e.tool === "picker" && e.releaseTool();
		};
		r.addEventListener("keydown", o), r.addEventListener("keyup", s);
		let c = () => e.releaseTool();
		window.addEventListener("blur", c);
		let l = (e) => void this.onPaste(e);
		r.addEventListener("paste", l), this.disposers.push(() => {
			r.removeEventListener("keydown", o), r.removeEventListener("keyup", s), window.removeEventListener("blur", c), r.removeEventListener("paste", l);
		});
		let u = t.stage;
		u.addEventListener("dragover", (e) => {
			[...e.dataTransfer?.types ?? []].includes("Files") && (e.preventDefault(), this.editor.doc.can("replaceDocument") && u.classList.add("dragging"));
		}), u.addEventListener("dragleave", () => u.classList.remove("dragging")), u.addEventListener("drop", (e) => {
			e.preventDefault(), u.classList.remove("dragging");
			let t = e.dataTransfer?.files?.[0];
			t && this.editor.doc.can("replaceDocument") && this.openFile(t);
		}), this.els.canvas.addEventListener("pointermove", () => this.kbdCursor = !1);
		let d = matchMedia("(prefers-color-scheme: dark)"), f = () => this.refreshTheme();
		d.addEventListener("change", f), this.disposers.push(() => d.removeEventListener("change", f)), this.app.addEventListener("pixiful-error", (e) => {
			let t = e.detail;
			t instanceof j || this.notify(t instanceof Error ? t.message : String(t), "error");
		}), this.app.addEventListener("pointerdown", (e) => {
			let t = e.composedPath()[0]?.closest?.("button");
			this.lastPressed = t instanceof HTMLButtonElement ? t : null;
		}, !0), this.bindTips();
	}
	bindTips() {
		let e = this.els.tip, t = this.app, n = 0, r = null, i = 0, a = () => {
			clearTimeout(n), r && (i = performance.now()), r = null, e.hidden = !0;
		}, o = (n) => {
			let [i, a, o] = (n.dataset.tip ?? "").split("|");
			if (!i || !n.isConnected || n.getAttribute("aria-expanded") === "true") return;
			R(e), e.append(L("span", { class: "tip-name" }, i)), a && e.append(L("kbd", {}, a)), o && e.append(L("span", { class: "tip-about" }, o)), e.hidden = !1;
			let s = t.getBoundingClientRect(), c = n.getBoundingClientRect(), l = e.offsetWidth, u = e.offsetHeight, d, f;
			n.closest(".rail") && s.width > 640 ? (d = c.right - s.left + 10, f = (c.top + c.bottom) / 2 - s.top - u / 2) : (d = (c.left + c.right) / 2 - s.left - l / 2, f = c.bottom - s.top + 8, f + u > s.height - 8 && (f = c.top - s.top - u - 8)), e.style.left = `${Math.round(Math.max(8, Math.min(s.width - l - 8, d)))}px`, e.style.top = `${Math.round(Math.max(8, Math.min(s.height - u - 8, f)))}px`, r = n;
		}, s = (e) => e.composedPath()[0]?.closest?.("[data-tip]") ?? null;
		t.addEventListener("pointerover", (e) => {
			if (e.pointerType !== "mouse") return;
			let t = s(e);
			t === r && t || (a(), t && (n = window.setTimeout(() => o(t), performance.now() - i < 500 ? 80 : 500)));
		}), t.addEventListener("pointerleave", a), t.addEventListener("pointerdown", a, !0), t.addEventListener("focusin", (e) => {
			let t = s(e);
			a(), t?.matches(":focus-visible") && o(t);
		}), t.addEventListener("focusout", a), t.addEventListener("keydown", a, !0), this.disposers.push(() => clearTimeout(n));
	}
	hasArt = !1;
	hasHistory = !1;
	onKey(e) {
		this.lastPressed = null;
		let t = e.composedPath()[0];
		if (t?.hasAttribute("data-host-select")) {
			(e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && (e.preventDefault(), e.stopPropagation(), this.save());
			return;
		}
		if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
			e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), t.blur());
			return;
		}
		if ((e.key === " " || e.key === "Enter") && t && t !== this.els.canvas && t.closest("button, [role=menuitem], [role=option], [role=radio], a")) return;
		let n = this.editor, r = e.key.length === 1 ? e.key.toLowerCase() : e.key, i = e.ctrlKey || e.metaKey, a = (t) => {
			e.preventDefault(), e.stopPropagation();
			try {
				t();
			} catch (e) {
				e instanceof j || this.notify(e instanceof Error ? e.message : String(e), "error");
			}
		};
		if (this.popover && e.key === "Escape") return a(() => this.dismissTransient());
		if (this.hostController?.handleKey(e)) return a(() => {});
		if (i) return r === "z" && !e.shiftKey ? a(() => this.undoAnnounced()) : r === "z" && e.shiftKey || r === "y" ? a(() => this.redoAnnounced()) : r === "s" ? a(() => void this.save()) : r === "e" && e.shiftKey ? a(() => this.openExportDialog()) : r === "o" ? a(() => void this.openFromPicker()) : r === "n" && e.altKey ? a(() => this.openNewDialog()) : r === "a" ? a(() => n.selectAll()) : r === "d" ? a(() => n.deselect()) : r === "c" ? a(() => void this.copy()) : r === "x" ? a(() => void this.cut()) : r === "0" ? a(() => this.viewport.fit()) : r === "'" ? a(() => this.toggleGrid()) : void 0;
		if (e.altKey && r === "n") return a(() => n.addFrame(!!e.shiftKey));
		if (e.shiftKey && r === "i") return a(() => n.invertSelection());
		if (e.shiftKey && r === "s") return a(() => n.updateSettings({ mirrorX: !n.settings.mirrorX }));
		if (e.shiftKey && r === "n") return a(() => n.addLayer());
		if (e.key === "Alt" && !e.repeat) return [
			"pencil",
			"eraser",
			"fill",
			"shape"
		].includes(n.tool) ? a(() => n.holdTool("picker")) : void 0;
		if (e.key === " " && !e.repeat) return a(() => n.holdTool("hand"));
		if (e.key === " ") return a(() => {});
		let o = J.find((e) => e.key.toLowerCase() === r);
		if (o && !e.shiftKey && !e.altKey) return a(() => n.setTool(o.id));
		let s = this.hostTools.find((e) => e.key?.toLowerCase() === r);
		if (s && !e.shiftKey && !e.altKey) return a(() => this.callHost(() => s.select()));
		if (e.shiftKey && r === "u") return a(() => {
			n.setTool("shape"), n.updateSettings({ shapeKind: n.settings.shapeKind === "ellipse" ? "rect" : "ellipse" });
		});
		if (r === "l") return a(() => {
			n.setTool("shape"), n.updateSettings({ shapeKind: "line" });
		});
		if (r === "w") return a(() => {
			n.setTool("select"), n.updateSettings({ selectMode: "wand" });
		});
		if (r === "h") return a(() => n.setTool("hand"));
		if (r === "x") return a(() => n.swapColors());
		if (r === "[" || r === "]") return a(() => {
			let e = r === "]" ? 1 : -1;
			n.tool === "eraser" ? n.updateSettings({ eraserSize: n.settings.eraserSize + e }) : n.updateSettings({ size: n.settings.size + e });
		});
		if (r === "+" || r === "=") return a(() => (this.viewport.zoomStep(1), this.announceZoom()));
		if (r === "-" || r === "_") return a(() => (this.viewport.zoomStep(-1), this.announceZoom()));
		if (r === "0") return a(() => (this.viewport.fit(), this.announceZoom()));
		if (r === "1") return a(() => (this.viewport.actualSize(), this.announceZoom()));
		if (r === ",") return a(() => n.stepFrame(-1));
		if (r === ".") return a(() => n.stepFrame(1));
		let c = n.hostTool === null && !n.playing && [
			"pencil",
			"eraser",
			"fill",
			"picker",
			"shape",
			"select"
		].includes(n.tool), l = n.tool === "shape" || n.tool === "select" && n.settings.selectMode === "rect", u = this.root.activeElement === this.els.canvas;
		if (e.key === "Enter" && u && c && !this.kbdCursor && !n.floating) return a(() => {
			let e = n.doc.width >> 1, t = n.doc.height >> 1;
			this.kbdCursor = !0, n.setHover({
				x: e,
				y: t
			}), this.announce(`Crosshair at ${e}, ${t}. Arrow keys move it, Enter applies the tool.`);
		});
		if (e.key === "Enter" && u && c && this.kbdCursor && n.hover && !n.floating) return a(() => {
			let t = n.hover, r = {
				x: t.x + .5,
				y: t.y + .5,
				button: 0,
				shift: e.shiftKey,
				alt: !1,
				ctrl: !1
			}, i = !1, a = n.events.on("refused", () => {
				i = !0;
			});
			try {
				l ? n.stroking ? n.pointerUp(r) : n.pointerDown(r) : (n.pointerDown(r), n.pointerUp(r));
			} finally {
				a();
			}
			i || n.tool === "shape" && n.paintRejected || this.announce(l && n.stroking ? `Start at ${t.x}, ${t.y}. Move and press Enter to finish.` : n.tool === "select" ? n.selection ? `Selected ${n.selection.bounds?.w ?? ""} by ${n.selection.bounds?.h ?? ""}` : "Nothing selected" : `Applied at ${t.x}, ${t.y}`);
		});
		if (e.key === "Enter") return n.floating ? a(() => void n.placeFloating()) : n.doc.frames.length > 1 ? a(() => this.togglePlay()) : void 0;
		if (e.key === "Escape") return n.stroking ? a(() => n.cancelStroke()) : n.floating ? a(() => n.cancelFloating()) : n.selection ? a(() => n.deselect()) : this.app.classList.contains("focus-mode") ? a(() => this.setFocusMode(!1)) : void 0;
		if (e.key === "Delete" || e.key === "Backspace") return a(() => n.deleteSelection());
		if (e.key.startsWith("Arrow") && u && c && (!n.selection || l && n.stroking)) return a(() => {
			let t = e.shiftKey ? 8 : 1, r = {
				ArrowLeft: [-t, 0],
				ArrowRight: [t, 0],
				ArrowUp: [0, -t],
				ArrowDown: [0, t]
			}[e.key], i = n.doc, a = this.kbdCursor && n.hover ? n.hover : {
				x: Math.floor(i.width / 2),
				y: Math.floor(i.height / 2)
			}, o = Math.max(0, Math.min(i.width - 1, a.x + (this.kbdCursor ? r[0] : 0))), s = Math.max(0, Math.min(i.height - 1, a.y + (this.kbdCursor ? r[1] : 0)));
			this.kbdCursor = !0, n.setHover({
				x: o,
				y: s
			}), n.stroking && l && n.pointerMove({
				x: o + .5,
				y: s + .5,
				button: 0,
				shift: e.shiftKey,
				alt: !1,
				ctrl: !1
			}), n.tool === "shape" && n.paintRejected || this.announce(`${o}, ${s}`);
		});
		if (e.key.startsWith("Arrow") && (n.selection || n.tool === "move")) {
			let t = e.shiftKey ? 8 : 1, r = {
				ArrowLeft: [-t, 0],
				ArrowRight: [t, 0],
				ArrowUp: [0, -t],
				ArrowDown: [0, t]
			}[e.key];
			return a(() => n.nudge(r[0], r[1]));
		}
		if (r === "f" && !e.shiftKey && !e.altKey && !this.hostChrome?.timelineControls?.length) return a(() => this.setFocusMode(!this.app.classList.contains("focus-mode")));
		if (r === "o" && !e.shiftKey && !e.altKey && !this.viewport.hasDisplay) return a(() => n.setOnionSkin(!n.onionSkin));
		if (e.key === "?" || e.shiftKey && r === "/") return a(() => this.openShortcuts());
	}
	setTitle(e) {
		this.title = e, this.queueRender();
	}
	queueRender() {
		this.renderQueued || (this.renderQueued = !0, queueMicrotask(() => {
			this.renderQueued = !1, this.render();
		}));
	}
	hasFocus = !1;
	restoreFocus() {
		if (!this.hasFocus || this.root.activeElement) return;
		let e = document.activeElement;
		e && e !== document.body && e !== this.root.host || this.els.canvas.focus({ preventScroll: !0 });
	}
	render() {
		queueMicrotask(() => this.restoreFocus()), this.app.classList.toggle("stroking", this.editor.stroking);
		let e = this.hostChromeChanged;
		this.hostChromeChanged = !1, queueMicrotask(() => {
			this.destroyed || this.editor.stroking || (this.layoutChrome(), e && this.refitChrome());
		});
		let t = this.editor, n = t.doc, r = this.els, i = !n.history.canUndo && !t.floating, a = !n.history.canRedo;
		i || (r.undo.disabled = !1), a || (r.redo.disabled = !1);
		let o = this.root.activeElement;
		if (o === r.undo && i || o === r.redo && a) {
			let e = o === r.undo ? r.redo : r.undo;
			((e === r.undo ? i : a) ? r.canvas : e).focus({ preventScroll: !0 });
		}
		r.undo.disabled = i, r.redo.disabled = a, r.undo.disabled && r.redo.disabled || (this.hasHistory = !0), this.app.classList.toggle("has-history", this.hasHistory), r.undo.dataset.tip = X(n.history.undoLabel ? `Undo ${n.history.undoLabel}` : "Undo", `${B}Z`), r.redo.dataset.tip = X(n.history.redoLabel ? `Redo ${n.history.redoLabel}` : "Redo", `${B}${H}Z`), r.dirtyDot.hidden = !t.dirty, r.docName.textContent = this.title, this.title !== this.shownTitle && (this.shownTitle = this.title, this.app.dispatchEvent(new CustomEvent("pixiful-title", {
			detail: this.title,
			bubbles: !0,
			composed: !0
		}))), r.docBtn.setAttribute("aria-label", `Document: ${this.title}${t.dirty ? " (unsaved changes)" : ""}`), r.docBtn.dataset.tip = X(this.title, void 0, t.doc.can("replaceDocument") ? t.dirty ? "Not saved yet · new, open, save and resize" : "New, open, save and resize" : "Editor commands and recovery"), r.exportBtn.classList.contains("export-btn") && r.exportBtn.classList.toggle("primary", this.hasArt && !this.saveShown), r.exportBtn.hidden = !t.doc.can("export");
		for (let e of this.app.querySelectorAll("[data-requires]")) {
			let n = e.dataset.requires;
			e.hidden = !t.doc.can(n);
		}
		r.exportBtn.classList.toggle("opt", this.saveShown), this.renderSaveButton();
		let s = this.hostTools.findIndex((e) => e.active());
		for (let e of r.rail.querySelectorAll("button[data-tool]")) e.setAttribute("aria-pressed", String(t.hostTool === null && e.dataset.tool === t.tool)), e.toggleAttribute("data-current", s < 0 && e.dataset.tool === t.tool), e.hidden = !t.toolAllowed(e.dataset.tool);
		for (let e of r.rail.querySelectorAll("button[data-host-tool]")) {
			let t = Number(e.dataset.hostTool) === s;
			e.setAttribute("aria-pressed", String(t)), e.toggleAttribute("data-current", t);
		}
		this.els.stage.dataset.tool = t.hostTool === null ? t.tool : "host", this.els.canvas.style.cursor = t.hostTool === null ? t.tool === "hand" ? "grab" : t.tool === "move" ? "move" : "crosshair" : this.viewport.interactionCursor ?? "default", this.renderOptions(), this.popover && this.popoverAnchor && !this.popoverAnchor.isConnected && this.closePopover(), this.renderColors(), this.renderLayers(), this.renderFrames(), this.renderStatus(), !this.drawerTouched && n.layers.length > 1 && !this.drawerOpen && this.app.clientWidth >= 900 && this.toggleDrawer(!0, !1);
		let c = this.timelineAvailable;
		r.animateBtn.hidden === c && (r.animateBtn.hidden = !c, this.syncTimelineBar(), queueMicrotask(() => {
			this.destroyed || (this.layoutChrome(), this.refitChrome());
		})), c && n.frames.length > 1 && !this.framesOpen && !this.framesDismissed && this.toggleFrames(!0), r.layersBtn.setAttribute("aria-pressed", String(this.drawerOpen)), r.layersBtn.dataset.tip = X("Layers", void 0, n.layers.length > 1 ? `${n.layers.length} layers · stack parts of your drawing` : "Stack parts of your drawing"), r.animateBtn.setAttribute("aria-pressed", String(this.timelineShown)), r.onionBtn.hidden = this.viewport.hasDisplay, r.onionBtn.setAttribute("aria-pressed", String(t.onionSkin)), this.describeTips();
	}
	describeTips(e = this.app) {
		for (let t of e.querySelectorAll("[data-tip]")) {
			let [, e, n] = t.dataset.tip.split("|"), r = [e, n].filter(Boolean).join(". ");
			r ? t.getAttribute("aria-description") !== r && t.setAttribute("aria-description", r) : t.hasAttribute("aria-description") && t.removeAttribute("aria-description");
		}
	}
	framesDismissed = !1;
	shownTitle = "";
	renderStatus() {
		let e = Le(this.viewport.cssZoom), t = !this.hostChrome?.fitLabel && this.viewport.getView().userAdjusted;
		this.els.fit.hidden === t && (!t && this.root.activeElement === this.els.fit && this.els.zoom.focus(), this.els.fit.hidden = !t), this.els.zoom.textContent = e, this.els.zoom.setAttribute("aria-label", `View: zoom ${e}`), this.renderCoords();
	}
	renderCoords() {
		let e = this.els.coords, t = this.viewport.showRulers;
		if (e.hidden === t && (e.hidden = !t, queueMicrotask(() => this.layoutChrome())), !t) return;
		let n = this.editor.hover, r = this.editor.doc;
		e.textContent = n && n.x >= 0 && n.y >= 0 && n.x < r.width && n.y < r.height ? `${n.x}, ${n.y}` : `${r.width} × ${r.height}`;
	}
	seg(e, t, n, r) {
		return L("div", {
			class: "seg",
			role: "radiogroup",
			"aria-label": e
		}, ...n.map((e) => L("button", {
			type: "button",
			role: "radio",
			"aria-checked": String(e.value === t),
			"aria-label": e.text ?? e.title.replace(/ \(.*\)$/, ""),
			"data-tip": e.text ? X(e.text, (e.title.match(/ \((.*)\)$/) ?? [])[1], e.title.replace(/ \(.*\)$/, "")) : e.title,
			html: e.icon ? U(e.icon) : void 0,
			onclick: () => r(e.value)
		}, e.text ?? "")));
	}
	sizeControl(e, t) {
		let n = L("span", {
			class: "value",
			"aria-live": "polite"
		}, `${e} px`);
		return [
			L("button", {
				type: "button",
				class: "icon",
				"aria-label": "Smaller brush",
				"data-tip": X("Smaller", "["),
				html: U("minus"),
				disabled: e <= 1,
				onclick: () => t(e - 1)
			}),
			n,
			L("button", {
				type: "button",
				class: "icon",
				"aria-label": "Larger brush",
				"data-tip": X("Larger", "]"),
				html: U("plus"),
				disabled: e >= 64,
				onclick: () => t(e + 1)
			})
		];
	}
	toggle(e, t, n, r = "check") {
		return L("button", {
			type: "button",
			class: "toggle",
			"aria-pressed": String(t),
			"aria-label": e,
			"data-key": e,
			"data-tip": e,
			onclick: () => n(!t)
		}, L("span", { html: U(r) }), L("span", { class: "label-text" }, e));
	}
	switchRow(e, t, n, r) {
		return L("button", {
			type: "button",
			class: "op-switch",
			role: "switch",
			"aria-checked": String(n),
			"aria-label": e,
			onclick: () => r(!n)
		}, L("span", { class: "op-text" }, L("span", { class: "op-label" }, e), L("span", { class: "op-about" }, t)), L("span", {
			class: "sw",
			"aria-hidden": "true"
		}));
	}
	hostChrome = null;
	matchesHostTool = () => !1;
	syncTimelineBar() {
		let e = !this.els.timelineControls.hidden, t = this.timelineAvailable && this.framesOpen;
		this.els.frames.hidden = !t && !e, this.els.frames.classList.toggle("context-only", !t && e);
	}
	hostControls;
	timelineControls;
	hostOptionControls;
	protectedChromeBottom = 0;
	paintPaletteSession;
	get activeHostOptions() {
		return this.matchesHostTool() ? this.hostChrome?.toolOptions : void 0;
	}
	setHostChrome(e, t) {
		let n = this.hostChrome, r = (e) => e?.paintPalette?.join(","), i = (e) => JSON.stringify([
			e?.controls,
			e?.timelineControls,
			e?.fitLabel,
			e?.renameLayers,
			e?.toolOptions?.controls,
			e?.toolOptions?.details
		]), a = n?.toolOptions?.tool !== e?.toolOptions?.tool || i(n) !== i(e);
		this.hostChrome = e;
		let o = this.editor, s = this.paintPaletteSession !== o.doc.sessionId;
		if (r(n) !== r(e) || e?.paintPalette?.length && s) {
			let t = e?.paintPalette?.map(E).filter((e) => e !== null);
			if (o.paintPalette = t ?? null, t?.length) {
				let e = (e) => 2126 * ie(e) + 7152 * S(e) + 722 * f(e), n = t[0], r = n;
				for (let i of t) e(i) < e(n) && (n = i), e(i) > e(r) && (r = i);
				(s || !t.includes(o.primary)) && o.setPrimary(n), (s || !t.includes(o.secondary)) && o.setSecondary(r), this.paintPaletteSession = o.doc.sessionId;
			}
			this.queueRender();
		}
		this.matchesHostTool = t, this.hostControls.update(e?.controls), this.els.hostControls.hidden = !e?.controls?.length, this.timelineControls.update(e?.timelineControls), this.els.timelineControls.hidden = !e?.timelineControls?.length, this.syncTimelineBar(), this.els.toolbarFit.hidden = !e?.fitLabel, e?.fitLabel && (this.els.toolbarFit.setAttribute("aria-label", e.fitLabel), this.els.toolbarFit.dataset.tip = X(e.fitLabel.replaceAll("|", "/"), "0"));
		let c = e?.status?.text ?? "";
		this.els.hostStatus.hidden = !c, this.els.hostStatus.dataset.tone = e?.status?.tone ?? "info", this.els.hostStatus.textContent !== c && (this.els.hostStatus.textContent = c), this.els.hostStatusLive.textContent !== c && (this.els.hostStatusLive.textContent = c), a ? (this.hostChromeChanged = !0, this.queueRender()) : e?.toolOptions?.controls && this.renderOptions();
	}
	lastOptionsKey = "";
	hostChromeChanged = !1;
	renderOptions() {
		let e = this.editor, t = e.settings, n = this.activeHostOptions, r = n && e.hostTool ? e.hostTool : null, i = JSON.stringify([
			e.tool,
			r,
			t,
			!!e.selection,
			!!e.floating,
			e.isHolding,
			!!n?.details?.length
		]);
		i !== this.lastOptionsKey && (this.lastOptionsKey = i, this.fillOptions(this.els.nativeOptions, !1, r, !!n?.details?.length)), (n || this.els.hostOptions.childElementCount) && (this.hostOptionControls.update(n?.controls), this.els.hostOptions.hidden = !n?.controls?.length), this.optionsPopRefresh?.();
	}
	optionsPopRefresh = null;
	fillOptions(e, t, n, r = !1) {
		if (n !== null) {
			e.replaceChildren(L("span", { class: "tool-name" }, n), ...!t && r ? [this.els.ctxMore] : []);
			return;
		}
		let i = this.editor, a = i.settings, o = this.root.activeElement, s = o && e.contains(o) ? o.getAttribute("aria-label") : null;
		s && queueMicrotask(() => {
			let t = [...e.querySelectorAll("[aria-label]")].find((e) => e.getAttribute("aria-label") === s);
			(t && !t.disabled ? t : e.querySelector("button:not(:disabled)"))?.focus();
		}), R(e);
		let c = i.tool === "hand" ? "Hand" : J.find((e) => e.id === i.tool)?.name ?? i.tool;
		e.append(L("span", { class: "tool-name" }, c));
		let l = () => L("span", { class: "sep" }), u = (e) => L("span", { class: "hint" }, e), d = (e, ...n) => t ? [L("div", { class: "op-row" }, L("span", { class: "op-label" }, e), L("span", { class: "op-ctl" }, ...n))] : [l(), ...n], f = (e, n, r, i = "") => L("button", {
			type: "button",
			class: `${t ? "op-act" : "icon"} ${i}`.trim(),
			"aria-label": n.replace(/ \(.*\)$/, ""),
			"data-tip": t ? void 0 : n,
			html: U(e),
			onclick: r
		}, t ? L("span", {}, n.replace(/ \(.*\)$/, "")) : null), p = [{
			value: "square",
			icon: "square",
			title: "Square tip"
		}, {
			value: "round",
			icon: "round",
			title: "Round tip"
		}], m = () => {
			let e = () => i.updateSettings({ mirrorX: !a.mirrorX }), n = () => i.updateSettings({ mirrorY: !a.mirrorY });
			if (t) return [this.switchRow("Mirror left–right", "Draws the same on both sides", a.mirrorX, e), this.switchRow("Mirror top–bottom", "Draws the same above and below", a.mirrorY, n)];
			let r = [];
			return a.mirrorX && r.push(this.toggle("Mirror left–right", !0, e, "flipV")), a.mirrorY && r.push(this.toggle("Mirror top–bottom", !0, n, "flipH")), r.length ? [l(), ...r] : [];
		}, h = !1;
		switch (i.tool) {
			case "pencil":
				e.append(...d("Size", ...this.sizeControl(a.size, (e) => i.updateSettings({ size: e })))), t && (a.size > 2 && e.append(...d("Tip", this.seg("Tip", a.shape, p, (e) => i.updateSettings({ shape: e })))), e.append(this.switchRow("Clean lines", a.size === 1 ? "Removes the extra corner pixels as you draw (pixel-perfect)" : "Works with a 1 px pencil", a.pixelPerfect, (e) => i.updateSettings({ pixelPerfect: e })))), e.append(...m()), h = !0;
				break;
			case "eraser":
				e.append(...d("Size", ...this.sizeControl(a.eraserSize, (e) => i.updateSettings({ eraserSize: e })))), t && a.eraserSize > 2 && e.append(...d("Tip", this.seg("Tip", a.shape, p, (e) => i.updateSettings({ shape: e })))), e.append(...m()), h = !0;
				break;
			case "fill":
				e.append(...d("Fill", this.seg("Fill", a.fillGlobal ? "global" : "contiguous", [{
					value: "contiguous",
					text: "This area",
					title: "Fill the area you click"
				}, {
					value: "global",
					text: "Everywhere",
					title: "Fill every pixel of that colour"
				}], (e) => i.updateSettings({ fillGlobal: e === "global" })))), e.append(...m()), h = !0;
				break;
			case "picker":
				t && e.append(u("Pick a colour from the canvas."));
				break;
			case "shape":
				e.append(...d("Shape", this.seg("Shape", a.shapeKind, [
					{
						value: "line",
						icon: "line",
						title: "Line (L)"
					},
					{
						value: "rect",
						icon: "rect",
						title: "Rectangle (U)"
					},
					{
						value: "ellipse",
						icon: "ellipse",
						title: `Oval (${H}U)`
					}
				], (e) => i.updateSettings({ shapeKind: e })))), a.shapeKind !== "line" && (t ? e.append(this.switchRow("Filled", "Fills the shape with your colour", a.shapeFilled, (e) => i.updateSettings({ shapeFilled: e }))) : e.append(this.toggle("Filled", a.shapeFilled, (e) => i.updateSettings({ shapeFilled: e }), "filled"))), e.append(...m()), h = !0;
				break;
			case "select":
				e.append(...d("Select", this.seg("Selection mode", a.selectMode, [{
					value: "rect",
					text: "Box",
					title: "Drag a box (M)"
				}, {
					value: "wand",
					text: "Same colour",
					title: "Click a colour to select it (W)"
				}], (e) => i.updateSettings({ selectMode: e }))));
				break;
			case "move":
				!i.selection && !i.floating && t && e.append(u("Drag to move this layer"));
				break;
			case "hand": e.append(u("Drag to pan"));
		}
		if (i.selection || i.floating || i.tool === "move") {
			let n = L("div", { class: t ? "op-acts" : "acts" });
			(i.tool === "select" || i.tool === "move") && (n.append(f("flipH", "Flip horizontally", () => i.transform("flipH"), "xf"), f("flipV", "Flip vertically", () => i.transform("flipV"), "xf"), f("rotate", "Rotate 90°", () => i.transform("rotate"), "xf")), i.selection && !i.floating && n.append(f("crop", "Crop to selection", () => i.cropToSelection(), "xf"), f("trash", "Erase selection (Delete)", () => i.deleteSelection()))), i.selection && !i.floating && n.append(f("close", `Deselect (${B}D)`, () => i.deselect())), n.childElementCount && e.append(...t ? [] : [l()], n), i.floating && e.append(...t ? [] : [l()], L("button", {
				type: "button",
				class: "primary",
				onclick: () => void i.placeFloating()
			}, "Done"));
		}
		(h || r) && !t && e.append(this.els.ctxMore);
	}
	lastPaletteKey = "";
	get paintColors() {
		return this.editor.paintPalette ?? this.editor.doc.palette;
	}
	renderColors() {
		let e = this.editor, t = this.els;
		t.wellA.style.setProperty("--c", k(e.primary)), t.wellB.style.setProperty("--c", k(e.secondary)), t.well.setAttribute("aria-label", `Colours: primary ${k(e.primary)}, secondary ${k(e.secondary)}`);
		let n = this.paintColors.join(",") + "|" + e.primary + "|" + e.secondary;
		n !== this.lastPaletteKey && (this.lastPaletteKey && !this.lastPaletteKey.endsWith(`|${e.primary}|${e.secondary}`) && (t.well.classList.remove("changed"), t.well.offsetWidth, t.well.classList.add("changed")), this.lastPaletteKey = n, this.renderQuick(), this.syncQuickFade(), this.colorsRefresh?.());
	}
	quickKey = "";
	renderQuick() {
		let e = this.editor, t = this.els.quick, n = this.paintColors.join(",");
		if (n !== this.quickKey) {
			this.quickKey = n;
			let r = this.root.activeElement, i = r && t.contains(r) ? r.dataset.hex : void 0;
			R(t);
			for (let n of this.paintColors) {
				let r = k(n), i = L("button", {
					type: "button",
					class: "swatch checks",
					role: "option",
					"data-hex": r,
					"aria-label": r,
					style: `--c:${r}`
				});
				i.addEventListener("click", () => {
					e.setPrimary(n), i.classList.remove("picked"), i.offsetWidth, i.classList.add("picked");
				}), i.addEventListener("contextmenu", (t) => {
					t.preventDefault(), e.setSecondary(n);
				}), t.append(i);
			}
			i && t.querySelector(`[data-hex="${i}"]`)?.focus();
		}
		let r = k(e.primary), i = null;
		for (let e of t.querySelectorAll(".swatch")) {
			let t = e.dataset.hex === r;
			e.setAttribute("aria-selected", String(t)), e.tabIndex = t && !i ? 0 : -1, t && !i && (i = e);
		}
		if (!i && t.firstElementChild && (t.firstElementChild.tabIndex = 0), i && t.clientWidth && t.scrollWidth > t.clientWidth) {
			let e = i.offsetLeft - t.offsetLeft;
			(e < t.scrollLeft || e + i.offsetWidth > t.scrollLeft + t.clientWidth) && (t.scrollLeft = e - (t.clientWidth - i.offsetWidth) / 2);
		}
	}
	colorsRefresh = null;
	lastLayersKey = "";
	renderLayers() {
		let e = this.editor, t = e.doc, n = this.els, r = t.can("layers"), i = this.hostChrome?.renameLayers !== !1 && t.can("layerProperties"), a = JSON.stringify([
			t.layers,
			t.width,
			t.height,
			r,
			i
		]);
		if (a !== this.lastLayersKey) {
			this.lastLayersKey = a;
			let o = this.root.activeElement, s = this.pendingLayerFocus ?? (o && n.layerList.contains(o) ? o.dataset.key : void 0);
			this.pendingLayerFocus = void 0, queueMicrotask(() => {
				s && n.layerList.querySelector(`[data-key="${s}"]`)?.focus();
			}), R(n.layerList), [...t.layers].reverse().forEach((a) => {
				let o = L("canvas", {
					class: "thumb",
					width: Math.min(t.width, 64),
					height: Math.min(t.height, 64),
					"data-layer": a.id
				}), s = L("span", { class: "name" }, a.name), c = L("li", {
					class: `layer${a.visible ? "" : " hidden-layer"}`,
					draggable: String(r),
					"data-id": a.id
				}, L("button", {
					type: "button",
					class: "layer-select",
					"data-key": `${a.id}:select`,
					"data-tip": X(a.name, void 0, [i && "Double-click or Enter renames", r && "Drag to reorder"].filter(Boolean).join(" · "))
				}, o, L("span", { class: "text" }, s, L("span", { class: "sub" }, a.locked ? "Locked" : a.visible ? a.alphaLocked ? "Transparency locked" : a.opacity < 1 ? `${Math.round(a.opacity * 100)}%` : "" : "Hidden"))), L("button", {
					type: "button",
					class: "icon",
					"data-key": `${a.id}:eye`,
					"aria-label": a.visible ? `Hide ${a.name}` : `Show ${a.name}`,
					"data-tip": a.visible ? "Hide" : "Show",
					html: U(a.visible ? "eye" : "eyeOff"),
					onclick: (e) => {
						e.stopPropagation(), t.updateLayer(a.id, { visible: !a.visible }, a.visible ? "Hide layer" : "Show layer");
					}
				}), L("button", {
					type: "button",
					class: "icon",
					"data-key": `${a.id}:lock`,
					"aria-label": a.locked ? `Unlock ${a.name}` : `Lock ${a.name}`,
					"data-tip": a.locked ? "Unlock" : X("Lock", void 0, "Protect this layer from changes"),
					"aria-pressed": String(a.locked),
					html: U(a.locked ? "lock" : "unlock"),
					onclick: (e) => {
						e.stopPropagation(), t.updateLayer(a.id, { locked: !a.locked }, a.locked ? "Unlock layer" : "Lock layer");
					}
				}));
				c.addEventListener("click", () => e.setActiveLayer(a.id)), c.querySelector(".layer-select").addEventListener("keydown", (o) => {
					let c = o, l = t.layerIndex(a.id);
					if (c.key === "ArrowUp" || c.key === "ArrowDown") {
						c.preventDefault(), c.stopPropagation();
						let i = c.key === "ArrowUp" ? 1 : -1;
						if (c.altKey && r) this.attempt(() => t.moveLayer(a.id, l + i));
						else {
							let n = t.layers[l + i];
							n && e.setActiveLayer(n.id);
						}
						queueMicrotask(() => n.layerList.querySelector(".layer.selected .layer-select")?.focus());
					} else i && (c.key === "F2" || c.key === "Enter") && (c.preventDefault(), c.stopPropagation(), this.renameLayer(s, a.id));
				}), i && s.addEventListener("dblclick", () => this.renameLayer(s, a.id)), c.addEventListener("dragstart", (e) => {
					e.dataTransfer?.setData("text/x-layer", a.id), e.dataTransfer && (e.dataTransfer.effectAllowed = "move");
				}), c.addEventListener("dragover", (e) => {
					[...e.dataTransfer?.types ?? []].includes("text/x-layer") && e.preventDefault();
				}), c.addEventListener("drop", (e) => {
					let n = e.dataTransfer?.getData("text/x-layer");
					r && n && (e.preventDefault(), e.stopPropagation(), this.attempt(() => t.moveLayer(n, t.layerIndex(a.id))));
				}), n.layerList.append(c);
			}), this.staleLayerThumbs.all = !0, this.queueThumbs();
		}
		let o = n.layerList.querySelector(".layer.selected"), s = n.layerList.querySelector(`.layer[data-id="${CSS.escape(e.activeLayerId)}"]`);
		o !== s && (o?.classList.remove("selected"), o?.querySelector(".layer-select")?.removeAttribute("aria-current"), s?.classList.add("selected"), s?.querySelector(".layer-select")?.setAttribute("aria-current", "true"));
		let c = e.activeLayer;
		if (!this.opacityRange) {
			let e = L("input", {
				type: "range",
				min: 0,
				max: 100,
				"aria-label": "Layer opacity"
			}), t = L("output", {}), r = null, i = () => r ??= this.editor.activeLayerId;
			e.addEventListener("pointerdown", i), e.addEventListener("focus", i), e.addEventListener("blur", () => r = null), e.addEventListener("input", () => {
				i(), t.textContent = `${e.value}%`;
			}), e.addEventListener("change", () => {
				let t = r ?? this.editor.activeLayerId;
				this.attempt(() => this.editor.doc.updateLayer(t, { opacity: Number(e.value) / 100 }, "Layer opacity")), this.root.activeElement !== e && (r = null);
			}), n.layerProps.append(L("span", { class: "muted" }, "Opacity"), e, t), this.opacityRange = e, this.opacityOut = t;
		}
		this.root.activeElement !== this.opacityRange && (this.opacityRange.value = String(Math.round(c.opacity * 100))), this.opacityOut.textContent = `${this.opacityRange.value}%`;
	}
	opacityRange = null;
	dialogCount = 0;
	transientDialogs = /* @__PURE__ */ new Set();
	exportScale = {};
	kbdCursor = !1;
	undoAnnounced() {
		let e = this.editor;
		if (this.viewport.gestureActive) return this.viewport.cancelHostGesture("undo"), this.announce("Cancelled"), "cancelled";
		if (e.floating) {
			let t = !e.floating.lifted;
			return e.undo(), this.announce(t ? "Paste cancelled" : "Selection put back"), "cancelled";
		}
		if (e.stroking) return e.undo(), this.announce("Stroke cancelled"), "cancelled";
		let t = e.doc.history.undoLabel;
		return t ? (e.undo(), this.announce(`Undid ${t}`), "undone") : "nothing";
	}
	redoAnnounced() {
		let e = this.editor;
		if (this.viewport.gestureActive || e.stroking || e.floating) return "nothing";
		let t = e.doc.history.redoLabel;
		return t ? (e.redo(), this.announce(`Redid ${t}`), "redone") : "nothing";
	}
	lastAnnouncedTool = "";
	lastCounts = null;
	announce(e) {
		this.els.live.textContent = this.els.live.textContent === e ? `${e}\u00a0` : e;
	}
	announceZoom() {
		this.announce(`Zoom ${Le(this.viewport.cssZoom)}`);
	}
	exportAbort = null;
	lastPressed = null;
	opacityOut = null;
	pendingLayerFocus;
	renameLayer(e, t) {
		let n = this.editor.doc, r = n.layer(t);
		if (!r) return;
		let i = L("input", {
			type: "text",
			value: r.name,
			"aria-label": "Layer name",
			maxlength: 64
		});
		R(e), e.append(i), i.focus(), i.select();
		let a = !1, o = (e) => {
			if (a) return;
			a = !0;
			let o = i.value.trim();
			this.pendingLayerFocus = `${t}:select`, e && o && o !== r.name ? this.attempt(() => n.updateLayer(t, { name: o }, "Rename layer")) : (this.lastLayersKey = "", this.renderLayers());
		};
		i.addEventListener("keydown", (e) => {
			e.stopPropagation(), e.key === "Enter" && o(!0), e.key === "Escape" && (e.preventDefault(), o(!1));
		}), i.addEventListener("blur", () => o(!0));
	}
	revealFrame(e = this.els.frameList.querySelector(".frame-current")) {
		let t = this.els.frameList;
		if (!e || !t.clientWidth) return;
		let n = t.getBoundingClientRect(), r = e.getBoundingClientRect();
		(r.left < n.left || r.right > n.right + 1) && (t.scrollLeft += (r.left + r.right - n.left - n.right) / 2);
	}
	lastFrameListWidth = 0;
	lastFramesKey = "";
	renderFrames() {
		let e = this.editor, t = e.doc, n = this.els, r = e.clips !== null, i = e.activeClip, a = r ? (i?.occurrences ?? []).flatMap((e, n, r) => {
			if (!t.frame(e.frameId)) return [];
			let a = r.findIndex((t) => t.frameId === e.frameId), o = e.label ?? String(n + 1), s = `${i.name}, ${n + 1} of ${r.length}${e.label ? ` (${e.label})` : ""}: frame ${t.frameIndex(e.frameId) + 1}${a < n ? `, the same frame as ${a + 1}` : ""}`;
			return [{
				id: e.frameId,
				occ: n,
				label: o,
				name: s,
				repeat: a < n
			}];
		}) : t.frames.map((e, t) => ({
			id: e.id,
			occ: null,
			label: String(t + 1),
			name: `Frame ${t + 1}`,
			repeat: !1
		})), o = (t) => t.occ === null ? t.id === e.activeFrameId : t.occ === e.activeOccurrence, s = r && !i;
		n.clipName.hidden = !r || !n.timelineControls.hidden, n.clipName.textContent = r ? i?.name ?? "No clip" : "", n.frameList.setAttribute("aria-label", r ? i ? `${i.name}: frames` : "No clip" : "Frames");
		for (let e of [
			n.prevFrame,
			n.nextFrame,
			n.playBtn
		]) e.disabled = s;
		let c = JSON.stringify([
			r,
			i?.key,
			a.map((e) => [
				e.id,
				e.label,
				e.name
			]),
			t.frames.map((e) => e.id),
			t.width,
			t.height,
			t.can("frames")
		]), l = t.frame(e.activeFrameId);
		if (l && this.root.activeElement !== n.frameDuration && (n.frameDuration.value = String(l.duration)), c === this.lastFramesKey) for (let e of n.frameList.querySelectorAll(".frame")) {
			let t = o({
				id: e.dataset.id,
				occ: e.dataset.occ === void 0 ? null : Number(e.dataset.occ)
			});
			e.classList.contains("frame-current") !== t && (e.classList.toggle("frame-current", t), e.setAttribute("aria-selected", String(t)), e.tabIndex = t ? 0 : -1, t && (this.revealFrame(e), n.frameList.contains(this.root.activeElement) && e.focus({ preventScroll: !0 })));
		}
		else this.lastFramesKey = c, this.staleFrameThumbs.all = !0, this.root.activeElement && n.frameList.contains(this.root.activeElement) && queueMicrotask(() => n.frameList.querySelector(".frame-current")?.focus()), R(n.frameList), a.forEach((r, i) => {
			let a = L("canvas", {
				width: Math.min(t.width, 64),
				height: Math.min(t.height, 64),
				"data-frame": r.id
			}), s = o(r), c = L("button", {
				type: "button",
				class: `frame${s ? " frame-current" : ""}${r.repeat ? " frame-repeat" : ""}`,
				role: "option",
				"aria-selected": String(s),
				tabindex: s ? 0 : -1,
				"aria-label": r.name,
				"data-id": r.id,
				...r.occ === null ? {} : { "data-occ": String(r.occ) },
				onclick: () => r.occ === null ? e.setActiveFrame(r.id) : e.selectOccurrence(r.occ),
				draggable: String(r.occ === null && t.can("frames"))
			}, a, L("span", { class: "num" }, r.label));
			if (r.occ !== null || !t.can("frames")) return void n.frameList.append(c);
			let l = { id: r.id };
			c.addEventListener("dragstart", (e) => e.dataTransfer?.setData("text/x-frame", l.id)), c.addEventListener("dragover", (e) => {
				[...e.dataTransfer?.types ?? []].includes("text/x-frame") && e.preventDefault();
			}), c.addEventListener("drop", (e) => {
				let n = e.dataTransfer?.getData("text/x-frame");
				n && this.attempt(() => t.moveFrame(n, i));
			}), n.frameList.append(c);
		}), this.revealFrame(), this.queueThumbs();
	}
	queueThumbs() {
		this.thumbsQueued || (this.thumbsQueued = !0, setTimeout(() => {
			this.thumbsQueued = !1, this.drawThumbs();
		}, 50));
	}
	staleLayerThumbs = {
		all: !0,
		ids: /* @__PURE__ */ new Set()
	};
	staleFrameThumbs = {
		all: !0,
		ids: /* @__PURE__ */ new Set()
	};
	thumbSize() {
		let { width: e, height: t } = this.editor.doc, n = Math.min(1, 64 / Math.max(e, t));
		return [Math.max(1, Math.round(e * n)), Math.max(1, Math.round(t * n))];
	}
	paintThumb(e, t) {
		(e.width !== t.width || e.height !== t.height) && (e.width = t.width, e.height = t.height), e.getContext("2d").putImageData(t, 0, 0);
	}
	markThumbs(e, t, n) {
		if (!n || !t) this.staleLayerThumbs.all = !0, this.staleFrameThumbs.all = !0;
		else {
			let { activeClip: n, activeOccurrence: r } = this.editor, i = r === null ? void 0 : n?.occurrences[r];
			(e === this.editor.activeFrameId || e === i?.frameId || e === i?.alternateFrameId) && this.staleLayerThumbs.ids.add(t), this.staleFrameThumbs.ids.add(e);
			let a = e === i?.frameId ? void 0 : n?.occurrences.find(({ alternateFrameId: t }) => t === e)?.frameId;
			a && this.staleFrameThumbs.ids.add(a);
		}
		this.queueThumbs();
	}
	drawThumbs() {
		let e = this.editor.doc, { activeFrameId: t, activeClip: n, activeOccurrence: r } = this.editor, i = r === null ? void 0 : n?.occurrences[r], [a, o] = this.thumbSize();
		if (this.drawerOpen) {
			let n = this.staleLayerThumbs;
			for (let r of this.els.layerList.querySelectorAll("canvas[data-layer]")) {
				let s = r.dataset.layer;
				if (e.layer(s) && (n.all || n.ids.has(s))) {
					let n = i?.alternateFrameId, l = n && e.host?.bounds.has(c.key(s, n)) ? n : i?.frameId ?? t;
					this.paintThumb(r, new ImageData(e.sample(l, a, o, s), a, o));
				}
			}
			this.staleLayerThumbs = {
				all: !1,
				ids: /* @__PURE__ */ new Set()
			};
		}
		if (this.framesOpen) {
			let t = this.staleFrameThumbs, n = /* @__PURE__ */ new Map();
			for (let e of this.els.frameList.querySelectorAll("canvas[data-frame]")) {
				let r = e.dataset.frame;
				if (!t.all && !t.ids.has(r)) continue;
				let i = n.get(r);
				i ? i.push(e) : n.set(r, [e]);
			}
			for (let [t, r] of n) {
				if (!e.frame(t)) continue;
				let n = new ImageData(this.viewport.sampleDisplay(t, a, o) ?? e.sample(t, a, o), a, o);
				for (let e of r) this.paintThumb(e, n);
			}
			this.staleFrameThumbs = {
				all: !1,
				ids: /* @__PURE__ */ new Set()
			};
		}
	}
	get oneSheet() {
		return this.app.clientWidth <= 640 && this.app.clientHeight < 600;
	}
	toggleDrawer(e = !this.drawerOpen, t = !0) {
		t && (this.drawerTouched = !0), e && this.framesOpen && this.oneSheet && this.toggleFrames(!1), this.drawerOpen = e, this.els.drawer.hidden = !e, queueMicrotask(() => this.refitChrome()), this.els.layersBtn.setAttribute("aria-pressed", String(e)), e && (this.lastLayersKey = "", this.staleLayerThumbs.all = !0, this.renderLayers());
	}
	toggleFrames(e = !this.framesOpen) {
		e && this.drawerOpen && this.oneSheet && this.toggleDrawer(!1, !1), this.framesOpen = e, this.app.classList.toggle("animating", e), queueMicrotask(() => this.layoutChrome()), queueMicrotask(() => this.refitChrome()), e || (this.framesDismissed = !0), this.syncTimelineBar(), this.els.animateBtn.setAttribute("aria-pressed", String(e)), e ? (this.lastFramesKey = "", this.staleFrameThumbs.all = !0, this.renderFrames()) : this.stopPlay();
	}
	togglePlay() {
		if (this.playing) return this.stopPlay();
		let e = this.editor, t = e.playSequence();
		if (t.length < 2) return;
		e.commitFloating(), this.els.playBtn.innerHTML = U("pause"), this.els.playBtn.setAttribute("aria-label", "Pause");
		let n = e.playStart(t);
		e.setPlayFrame(t[n].frameId, t[n].occurrence);
		let r = performance.now() + t[n].duration, i = () => {
			if (t = e.playSequence(), t.length < 2) return this.stopPlay();
			n >= t.length && (n = 0);
			let a = performance.now(), o = 0;
			for (; a >= r && o++ < t.length * 4;) n = (n + 1) % t.length, r += t[n].duration;
			o >= t.length * 4 && (r = a + t[n].duration), e.setPlayFrame(t[n].frameId, t[n].occurrence), this.playing = window.setTimeout(i, Math.max(4, r - performance.now()));
		};
		this.playing = window.setTimeout(i, Math.max(4, r - performance.now())), this.viewport.setPlaying(!0), this.announce("Playing");
	}
	stopPlay(e = !0) {
		if (!this.playing) return;
		clearTimeout(this.playing), this.playing = 0;
		let t = this.editor, n = t.playFrameId;
		t.setPlayFrame(null), e && n && !t.doc.host && t.setActiveFrame(n), this.viewport.setPlaying(!1), this.announce("Stopped"), this.els.playBtn.innerHTML = U("play"), this.els.playBtn.setAttribute("aria-label", "Play");
	}
	toggleGrid() {
		this.viewport.grid = !this.viewport.grid, this.viewport.request();
	}
	notify(e, t = "info") {
		let n = this.els.notice;
		n.textContent = e, n.dataset.tone = t, n.hidden = !1, this.announce(e), clearTimeout(this.noticeTimer), this.noticeTimer = window.setTimeout(() => n.hidden = !0, t === "error" ? 6e3 : 2600);
	}
	dismissTransient() {
		let e = [...this.transientDialogs].at(-1);
		if (e) return e(), !0;
		let t = this.popoverAnchor;
		return t ? (this.closePopover(), t.offsetWidth ? t.focus({ preventScroll: !0 }) : this.focus(), !0) : !1;
	}
	closePopover() {
		this.repositionPopover = null, this.optionsPopRefresh = null, this.popoverAnchor?.setAttribute("aria-expanded", "false"), this.popoverAnchor = null, this.popoverCleanup?.(), this.popoverCleanup = null, this.popover?.remove(), this.popover = null;
	}
	openPopover(e, t, n = "below", r) {
		this.closePopover();
		let i = L("div", { class: "pop" }, t);
		this.app.append(i);
		let a = () => {
			let r = typeof n == "function" ? n() : n, a = this.app.getBoundingClientRect(), o = e.getBoundingClientRect(), s = {
				left: o.left - a.left,
				right: o.right - a.left,
				top: o.top - a.top,
				bottom: o.bottom - a.top
			}, c = a.width, l = a.height, u = getComputedStyle(this.app), d = 0;
			if (i.style.removeProperty("max-width"), r === "art-side") {
				let e = this.viewport.toClient(0, 0).x - a.left, t = this.viewport.toClient(this.editor.doc.width, 0).x - a.left, n = (Number.parseFloat(u.getPropertyValue("--pixiful-safe-l")) || 0) + 12, o = c - (Number.parseFloat(u.getPropertyValue("--pixiful-safe-r")) || 0) - 12, l = this.els.drawer, f = l.offsetWidth ? Math.min(o, l.getBoundingClientRect().left - a.left - 8) : o, p = this.els.rail, m = p.offsetWidth ? Math.max(n, p.getBoundingClientRect().right - a.left + 8) : n, h = Math.min(e, s.left) - 12, g = f - Math.max(t, s.right) - 12, _ = h - m, v = Math.max(g, _);
				v >= 220 ? (i.offsetWidth > v && (i.style.maxWidth = `${Math.floor(v)}px`), d = (g >= _ ? f : h) - i.offsetWidth) : r = "below";
			}
			let f = Math.max(8, this.protectedChromeBottom);
			if (this.protectedChromeBottom) {
				let e = l - (Number.parseFloat(u.getPropertyValue("--pixiful-safe-b")) || 0) - 12, n = e - f;
				if ((r === "above" || r === "below") && !t.classList.contains("colors")) {
					let t = s.top - f - 6, a = e - Math.max(f, s.bottom + 6), o = r === "above" ? t : a;
					i.style.maxHeight = `${Math.max(0, n)}px`, i.offsetHeight > o && (r === "above" ? a > t : t > a) && (r = r === "above" ? "below" : "above"), n = r === "above" ? t : a;
				}
				i.style.maxHeight = `${Math.max(0, n)}px`;
			} else i.style.removeProperty("max-height");
			let p = {
				width: i.offsetWidth,
				height: i.offsetHeight
			}, m, h;
			if (r === "art-side" && (m = d, h = Math.max(f, Math.min(s.top, l - p.height - 12))), r === "aside") {
				let e = this.els.rail.getBoundingClientRect().right - a.left, t = this.viewport.toClient(0, 0).x - a.left;
				c > 640 && t - e >= p.width + 24 ? (m = Math.max(e + 10, t - p.width - 14), h = Math.max(8, l - p.height - 12)) : r = "above";
			}
			if (r !== "aside" && r !== "art-side") {
				if (r === "beside") m = Math.min(s.right + 10, c - p.width - 8), h = Math.min(Math.max(8, (s.top + s.bottom) / 2 - p.height / 2), l - p.height - 8);
				else {
					m = Math.min(Math.max(8, s.left), c - p.width - 8), h = r === "below" ? s.bottom + 6 : s.top - p.height - 6, r === "above" && this.els.palette.contains(e) && c > 640 && (m = Math.min(Math.max(8, (s.left + s.right) / 2 - p.width / 2), c - p.width - 8)), h + p.height > l - 8 && (h = s.top - p.height - 6), h < 8 && (h = Math.min(l - p.height - 8, s.bottom + 6));
					let t = this.els.rail;
					if (c > 640 && !t.contains(e) && t.offsetParent) {
						let e = t.getBoundingClientRect(), n = e.right - a.left;
						m < n && h < e.bottom - a.top && h + p.height > e.top - a.top && n + 8 + p.width <= c - 8 && (m = n + 8);
					}
				}
			}
			m = Math.max(8, m), h = Math.max(f, h), i.style.left = `${m}px`, i.style.top = `${h}px`, i.style.transformOrigin = `${Math.min(Math.max(0, (s.left + s.right) / 2 - m), p.width)}px ${Math.min(Math.max(0, (s.top + s.bottom) / 2 - h), p.height)}px`;
		};
		a(), this.repositionPopover = () => {
			i.isConnected && e.isConnected && a();
		}, e.setAttribute("aria-expanded", "true"), this.describeTips(i), this.popover = i, this.popoverAnchor = e;
		let o = (t) => {
			let n = t.composedPath();
			n.includes(i) || n.includes(e) || r?.() || this.closePopover();
		}, s = () => Y(i), c = (e) => {
			if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), this.dismissTransient();
			else if (e.key === "Tab" && !e.defaultPrevented && !r?.()) {
				let t = s(), n = this.root.activeElement, r = t[0], a = t[t.length - 1];
				if (!r || !a) return;
				e.shiftKey && (n === r || !i.contains(n)) ? (e.preventDefault(), a.focus()) : e.shiftKey || n !== a && i.contains(n) || (e.preventDefault(), r.focus());
			}
		}, l = setTimeout(() => window.addEventListener("pointerdown", o, !0));
		i.addEventListener("keydown", c), this.popoverCleanup = () => {
			clearTimeout(l), window.removeEventListener("pointerdown", o, !0);
		}, s()[0]?.focus();
	}
	menu(e, t, n) {
		let r = L("div", {
			class: "menu",
			role: "menu"
		});
		t = t.filter((e, t, n) => e !== "sep" || t > 0 && t < n.length - 1 && n[t - 1] !== "sep");
		for (let e of t) e === "sep" ? r.append(L("hr")) : "note" in e ? r.append(L("div", { class: "menu-note" }, e.note)) : r.append(L("button", {
			type: "button",
			role: "menuitem",
			disabled: e.disabled,
			onclick: () => {
				this.closePopover();
				try {
					e.run();
				} catch (e) {
					e instanceof j || this.notify(e instanceof Error ? e.message : String(e), "error");
				}
			}
		}, e.icon ? L("span", { html: U(e.icon) }) : L("span", { style: "width:18px;flex:none" }), e.label, e.kbd ? L("span", { class: "kbd" }, e.kbd) : null));
		r.addEventListener("keydown", (t) => {
			if (t.key === "Tab") {
				t.preventDefault(), t.stopPropagation(), this.closePopover(), e.focus();
				return;
			}
			let n = [...r.querySelectorAll("button:not(:disabled)")], i = n.indexOf(this.root.activeElement);
			(t.key === "ArrowDown" || t.key === "ArrowUp") && (t.preventDefault(), t.stopPropagation(), n[(i + (t.key === "ArrowDown" ? 1 : -1) + n.length) % n.length]?.focus());
		}), this.openPopover(e, r, n);
	}
	openDocMenu() {
		let e = this.editor, t = e.doc, n = (e) => !e || getComputedStyle(e).display === "none" || !!e.closest("[hidden]") || getComputedStyle(e.parentElement).display === "none", r = n(this.app.querySelector(".zoombar")), i = this.hostChrome?.fullscreen, a = this.root.host, o = !!i && !!document.fullscreenEnabled && typeof a.requestFullscreen == "function", s = i && (document.fullscreenElement ? i.exitLabel : i.enterLabel), c = (e, t) => e ? [t] : [];
		this.menu(this.els.docBtn, [
			...[this.hostSaveControl?.feedback === "button" && this.hostSaveMessage, this.hostSaveControl?.detail].filter((e) => !!e).map((e) => ({ note: e })),
			...c(t.can("replaceDocument"), {
				label: "New…",
				icon: "plus",
				kbd: `${B}${V}N`,
				run: () => this.openNewDialog()
			}),
			...c(t.can("replaceDocument"), {
				label: "Open…",
				icon: "folder",
				kbd: `${B}O`,
				run: () => void this.openFromPicker()
			}),
			...c(!this.hostChrome?.timelineControls?.length || n(this.els.saveBtn), {
				label: this.saveLabel,
				icon: "save",
				kbd: `${B}S`,
				disabled: this.hostSaveStatus === "saving",
				run: () => void this.save()
			}),
			...c(!!this.opts.onSave && this.opts.projectDownload !== !1 && t.can("export"), {
				label: "Download project file",
				icon: "download",
				run: () => void this.downloadProject()
			}),
			"sep",
			...c(this.hasHistory && n(this.els.undo), {
				label: t.history.undoLabel ? `Undo ${t.history.undoLabel}` : "Undo",
				icon: "undo",
				kbd: `${B}Z`,
				disabled: !t.history.canUndo && !e.floating,
				run: () => this.undoAnnounced()
			}),
			...c(this.hasHistory && n(this.els.redo), {
				label: t.history.redoLabel ? `Redo ${t.history.redoLabel}` : "Redo",
				icon: "redo",
				kbd: `${B}${H}Z`,
				disabled: !t.history.canRedo,
				run: () => this.redoAnnounced()
			}),
			"sep",
			...c(t.can("replaceDocument"), {
				label: "Rename…",
				icon: "pencil",
				run: () => this.openRenameDialog()
			}),
			...c(t.can("canvasSize"), {
				label: "Canvas size…",
				icon: "crop",
				kbd: `${t.width} × ${t.height}`,
				run: () => this.openResizeDialog()
			}),
			...c(t.can("export"), {
				label: "Export…",
				icon: "share",
				kbd: `${B}${H}E`,
				run: () => this.openExportDialog()
			}),
			"sep",
			...c(o, {
				label: s || "Full screen",
				icon: "fit",
				run: () => {
					(document.fullscreenElement ? document.exitFullscreen() : a.requestFullscreen()).catch((e) => this.notify(e instanceof Error ? e.message : String(e), "error"));
				}
			}),
			...c(r && !this.hostChrome?.fitLabel && !o, {
				label: "Fit to window",
				icon: "fit",
				kbd: "0",
				run: () => this.viewport.fit()
			}),
			...c(n(this.els.layersBtn), {
				label: this.drawerOpen ? "Hide layers" : "Show layers",
				icon: "layers",
				run: () => this.toggleDrawer()
			}),
			...c(this.timelineAvailable && n(this.els.animateBtn), {
				label: this.timelineShown ? "Hide timeline" : "Show timeline",
				icon: "frames",
				run: () => this.toggleTimelineByUser()
			}),
			...c(r, {
				label: "View options",
				icon: "grid",
				run: () => this.openViewMenu(this.els.docBtn)
			}),
			"sep",
			...this.hostMenuItems(),
			"sep",
			{
				label: "Shortcuts and gestures",
				icon: "keyboard",
				kbd: "?",
				run: () => this.openShortcuts()
			}
		]);
	}
	hostMenuItems() {
		let e = [];
		try {
			e = this.opts.documentMenuItems?.() ?? [];
		} catch (e) {
			this.callHost(() => {
				throw e;
			});
		}
		return e.map((e) => ({
			label: String(e.label),
			disabled: !!e.disabled,
			run: () => {
				let t = e.run();
				t instanceof Promise && t.catch((e) => this.notify(e instanceof Error ? e.message : String(e), "error"));
			}
		}));
	}
	openViewMenu(e = this.els.zoom) {
		let t = this.viewport;
		this.menu(e, [
			{
				label: "Zoom in",
				kbd: "+",
				run: () => t.zoomStep(1)
			},
			{
				label: "Zoom out",
				kbd: "−",
				run: () => t.zoomStep(-1)
			},
			...this.hostChrome?.fitLabel ? [] : [{
				label: "Fit to window",
				kbd: "0",
				run: () => t.fit()
			}],
			{
				label: "Actual size (1×)",
				kbd: "1",
				run: () => t.actualSize()
			},
			"sep",
			{
				label: t.grid ? "Hide pixel grid" : "Show pixel grid",
				kbd: `${B}'`,
				run: () => this.toggleGrid()
			},
			{
				label: t.showRulers ? "Hide rulers" : "Show rulers",
				run: () => {
					t.showRulers = !t.showRulers, t.center(), this.renderCoords();
				}
			},
			...t.hasDisplay ? [] : [{
				label: this.editor.onionSkin ? "Hide onion skin" : "Show onion skin",
				kbd: "O",
				run: () => this.editor.setOnionSkin(!this.editor.onionSkin)
			}],
			...this.hostChrome?.timelineControls?.length ? [] : [{
				label: "Hide controls",
				kbd: "F",
				run: () => this.setFocusMode(!0)
			}]
		]);
	}
	openPaletteMenu(e) {
		let t = this.editor;
		this.menu(e, [
			{
				label: "Load palette…",
				icon: "folder",
				disabled: !t.doc.can("palette"),
				run: () => void this.loadPalette()
			},
			{
				label: "Save palette (.hex)",
				icon: "download",
				run: () => P(new Blob([T(t.doc.palette)], { type: "text/plain" }), `${I(this.title)}.hex`)
			},
			{
				label: "Colours used in image",
				disabled: !t.doc.can("palette"),
				run: () => {
					let e = [];
					for (let n of t.doc.layers) for (let r of t.doc.frames) t.doc.hasCel(n.id, r.id) && e.push(t.doc.cel(n.id, r.id).data);
					let n = m(e, 256);
					n.length ? t.doc.setPalette(n, "Palette from image") : this.notify("The image has no colours yet.");
				}
			},
			{
				label: "Default palette",
				disabled: !t.doc.can("palette"),
				run: () => t.doc.setPalette(n, "Reset palette")
			}
		], "above");
	}
	colorsPinned = !1;
	openColors(e) {
		let t = this.editor, n = e, r = () => n === "primary" ? t.primary : t.secondary, i = (e) => n === "primary" ? t.setPrimary(e) : t.setSecondary(e), a = (e, t) => L("button", {
			type: "button",
			class: "target checks",
			role: "radio",
			"data-which": e,
			"data-tip": X(t, void 0, e === "primary" ? "The colour you draw with" : "Right-click draws with this one"),
			onclick: () => {
				n = e, y(), _.set(r());
			}
		}), o = a("primary", "Main colour"), s = a("secondary", "Second colour"), c = L("span", { class: "which" }), l = L("button", {
			type: "button",
			class: "icon pin",
			html: U("pin"),
			onclick: () => {
				this.colorsPinned = !this.colorsPinned, y(), this.repositionPopover?.();
			}
		}), u = L("div", {
			class: "targets",
			role: "radiogroup",
			"aria-label": "Colour to edit"
		}, o, s, c, L("span", { class: "grow" }), L("button", {
			type: "button",
			class: "icon",
			"aria-label": "Swap colours",
			"data-tip": X("Swap the two colours", "X"),
			html: U("swap"),
			onclick: () => t.swapColors()
		}), l, L("button", {
			type: "button",
			class: "sheet-done",
			onclick: () => {
				this.closePopover(), this.els.well.focus();
			}
		}, "Done")), d = L("div", {
			class: "swatches",
			role: "listbox",
			"aria-label": "Palette"
		});
		Ie(d, ".swatch");
		let f = "", p = () => {
			let e = this.root.activeElement?.closest?.(".swatches") ? this.root.activeElement.dataset.hex : void 0;
			R(d), this.paintColors.forEach((e, n) => {
				let r = L("button", {
					type: "button",
					class: "swatch checks",
					role: "option",
					"data-hex": k(e),
					"aria-label": k(e),
					"data-tip": X(k(e), void 0, t.doc.can("palette") ? `${V.replace("+", "")}-click removes it from the palette` : void 0),
					style: `--c:${k(e)}`
				});
				r.addEventListener("click", (r) => {
					r.altKey ? this.attempt(() => t.doc.setPalette(t.doc.palette.filter((e, t) => t !== n), "Remove colour")) : i(e);
				}), r.addEventListener("contextmenu", (n) => {
					n.preventDefault(), t.setSecondary(e);
				}), d.append(r);
			}), e && d.querySelector(`[data-hex="${e}"]`)?.focus();
		}, m = L("button", {
			type: "button",
			hidden: !t.doc.can("palette"),
			class: "swatch add",
			"aria-label": "Add this colour to the palette",
			"data-tip": "Add this colour to the palette",
			html: U("plus"),
			onclick: () => {
				let e = r();
				t.doc.palette.includes(e) || t.doc.setPalette([...t.doc.palette, e], "Add colour");
			}
		}), h = !!this.hostChrome?.timelineControls?.length && !t.doc.can("palette"), g = L("button", {
			type: "button",
			hidden: h,
			"aria-label": "Palette actions",
			"aria-haspopup": "menu",
			html: U("more")
		});
		g.addEventListener("click", () => this.openPaletteMenu(g));
		let _ = ye(r(), (e) => i(e)), v = L("div", {
			class: "colors",
			role: "dialog",
			"aria-label": "Colours"
		}, u, L("div", { class: "colors-body" }, L("div", { class: "section-title" }, L("span", {}, "Palette"), L("span", { class: "title-actions" }, m, g)), L("div", { class: "palette-row" }, d), h ? null : _.el)), y = () => {
			let e = this.paintColors.join(",");
			e !== f && (f = e, p()), o.style.setProperty("--c", k(t.primary)), s.style.setProperty("--c", k(t.secondary)), o.setAttribute("aria-label", `Main colour ${k(t.primary)}`), s.setAttribute("aria-label", `Second colour ${k(t.secondary)}`), o.setAttribute("aria-checked", String(n === "primary")), s.setAttribute("aria-checked", String(n === "secondary")), c.textContent = n === "primary" ? "Main colour" : "Second colour", l.setAttribute("aria-pressed", String(this.colorsPinned)), l.setAttribute("aria-label", "Pin colours"), l.dataset.tip = this.colorsPinned ? "Unpin colours" : X("Pin colours", void 0, "Stays open while you draw");
			let i = r(), a = !1;
			for (let e of d.querySelectorAll(".swatch")) {
				let t = e.dataset.hex === k(i);
				e.setAttribute("aria-selected", String(t)), e.tabIndex = t && !a ? 0 : -1, t && (a = !0);
			}
			!a && d.firstElementChild && (d.firstElementChild.tabIndex = 0), _.set(i);
		};
		y(), this.colorsRefresh = () => {
			v.isConnected && y();
		}, this.openPopover(this.els.well, v, () => this.els.well.parentElement === this.els.rail ? "beside" : this.colorsPinned ? "aside" : "above", () => this.colorsPinned);
	}
	openToolsPopover(e) {
		let t = L("div", {
			class: "tools-pop",
			role: "toolbar",
			"aria-label": "Tools"
		});
		for (let n of J.filter((e) => this.editor.toolAllowed(e.id))) t.append(L("button", {
			type: "button",
			"aria-label": n.name,
			"aria-pressed": String(this.editor.hostTool === null && this.editor.tool === n.id),
			"data-tip": X(n.name, n.key, n.about),
			html: U(n.icon),
			onclick: () => {
				this.editor.setTool(n.id), this.closePopover(), e.isConnected && this.els.rail.querySelector(`[data-tool="${n.id}"]`)?.focus();
			}
		}));
		this.hostTools.forEach((n, r) => {
			let i = L("button", {
				type: "button",
				"aria-label": n.label,
				"aria-pressed": String(n.active()),
				"data-tip": Me(n),
				onclick: () => {
					this.callHost(() => n.select()), this.closePopover(), e.isConnected && this.els.rail.querySelector(`[data-host-tool="${r}"]`)?.focus();
				}
			});
			i.append(Ne(n.icon)), t.append(i);
		}), this.openPopover(e, t, "above");
	}
	openOptionsPopover(e) {
		if (this.popoverAnchor === e) {
			this.dismissTransient();
			return;
		}
		let t = L("div", {
			class: "options-pop",
			role: "dialog",
			"aria-label": "Tool options",
			tabindex: -1
		}), n = L("div", { class: "native-options" }), r = new G(L("div", { class: "host-options-full" })), i = L("div", { class: "host-option-details" });
		t.append(n, r.container, i);
		let a = "", o = () => {
			let o = this.root.activeElement, s = o && t.contains(o) ? Y(t) : [], c = s.findIndex((e) => e === o), l = this.activeHostOptions;
			a !== this.lastOptionsKey && (a = this.lastOptionsKey, this.fillOptions(n, !0, l ? this.editor.hostTool : null)), r.update(e === this.els.ctxMore ? [] : l?.controls);
			let u = l?.details ?? [];
			for (; i.children.length > u.length;) i.lastElementChild?.remove();
			if (u.forEach((e, t) => {
				let n = i.children[t] ?? i.appendChild(L("p"));
				n.textContent !== e && (n.textContent = e);
			}), c < 0) return;
			let d = Y(t), f = d.find((e) => e === o);
			if (f === this.root.activeElement) return;
			let p = s.slice(c + 1).find((e) => d.includes(e)), m = s.slice(0, c).findLast((e) => d.includes(e)), h = p ?? m ?? d[Math.min(c, d.length - 1)] ?? t;
			f ? f.focus({ preventScroll: !0 }) : h.focus();
		};
		o(), this.openPopover(e, t, () => {
			let t = this.app.getBoundingClientRect();
			return this.activeHostOptions && t.width >= 640 && t.height <= 480 ? "art-side" : e.getBoundingClientRect().top - t.top > t.height / 2 ? "above" : "below";
		}), this.optionsPopRefresh = o, t.contains(this.root.activeElement) || t.focus({ preventScroll: !0 });
	}
	openFrameMenuLabels = "";
	frameMenuItems() {
		let e = this.editor, t = e.doc, n = (e) => !e.getClientRects().length, r = (e) => this.els.frames.querySelector(`[aria-label="${e}"]`);
		return [
			...n(this.els.prevFrame) ? [{
				label: "Previous frame",
				icon: "prev",
				kbd: ",",
				run: () => e.stepFrame(-1)
			}] : [],
			...n(this.els.nextFrame) ? [{
				label: "Next frame",
				icon: "next",
				kbd: ".",
				run: () => e.stepFrame(1)
			}] : [],
			...!this.viewport.hasDisplay && n(this.els.onionBtn) ? [{
				label: e.onionSkin ? "Hide onion skin" : "Show onion skin",
				icon: "onion",
				kbd: "O",
				run: () => e.setOnionSkin(!e.onionSkin)
			}] : [],
			...t.can("timing") && n(this.els.frameDuration) ? [{
				label: "Frame duration…",
				run: () => this.openDurationDialog()
			}] : [],
			...t.can("frames") ? [
				...n(r("Duplicate frame")) ? [{
					label: "Duplicate frame",
					kbd: `${H}${V}N`,
					run: () => e.addFrame(!0)
				}] : [],
				{
					label: "Move earlier",
					disabled: t.frameIndex(e.activeFrameId) <= 0,
					run: () => t.moveFrame(e.activeFrameId, t.frameIndex(e.activeFrameId) - 1)
				},
				{
					label: "Move later",
					disabled: t.frameIndex(e.activeFrameId) >= t.frames.length - 1,
					run: () => t.moveFrame(e.activeFrameId, t.frameIndex(e.activeFrameId) + 1)
				},
				...n(r("Delete frame")) ? [{
					label: "Delete frame",
					disabled: t.frames.length <= 1,
					run: () => t.removeFrame(e.activeFrameId)
				}] : []
			] : []
		];
	}
	openFrameMenu(e) {
		let t = this.frameMenuItems();
		t.length && (this.openFrameMenuLabels = t.map(({ label: e }) => e).join("|"), this.menu(e, t, "above"));
	}
	openOpacityDialog() {
		let e = this.editor.doc, t = e.layer(this.editor.activeLayerId);
		if (!t) return;
		let n = String(Math.round(t.opacity * 100)), r = L("input", {
			type: "range",
			min: 0,
			max: 100,
			value: n,
			"aria-label": "Layer opacity"
		}), i = L("output", { class: "muted" }, `${n}%`);
		r.addEventListener("input", () => i.textContent = `${r.value}%`), this.dialog("Layer opacity", L("div", { class: "row" }, L("span", {}, t.name), r, i), [{
			label: "Cancel",
			run: () => {}
		}, {
			label: "Set",
			primary: !0,
			run: () => e.updateLayer(t.id, { opacity: Number(r.value) / 100 }, "Layer opacity")
		}]);
	}
	openDurationDialog() {
		let e = this.editor.doc.frame(this.editor.activeFrameId);
		if (!e) return;
		let t = L("input", {
			type: "number",
			min: 10,
			max: 1e4,
			step: 10,
			value: e.duration,
			"aria-label": "Duration in milliseconds"
		});
		this.dialog("Frame duration", L("div", { class: "row" }, L("span", {}, "Duration"), t, L("span", { class: "muted" }, "ms")), [{
			label: "Cancel",
			run: () => {}
		}, {
			label: "Set",
			primary: !0,
			run: () => {
				let n = Number(t.value);
				if (!Number.isFinite(n) || n < 10 || n > 1e4) throw Error("Enter a duration from 10 to 10000 ms.");
				this.editor.doc.setFrameDuration(e.id, n);
			}
		}]);
	}
	openLayerMenu(e) {
		let t = this.editor, n = t.doc, r = n.layerIndex(t.activeLayerId);
		this.menu(e, [
			...this.hostChrome?.renameLayers !== !1 && n.can("layerProperties") ? [{
				label: "Rename",
				run: () => {
					let e = this.els.layerList.querySelector(".layer.selected .name");
					e && this.renameLayer(e, t.activeLayerId);
				}
			}] : [],
			{
				label: "Opacity…",
				run: () => this.openOpacityDialog()
			},
			{
				label: n.layer(t.activeLayerId)?.alphaLocked ? "Unlock transparency" : "Lock transparency",
				run: () => {
					let e = n.layer(t.activeLayerId);
					n.updateLayer(e.id, { alphaLocked: !e.alphaLocked }, e.alphaLocked ? "Unlock transparency" : "Lock transparency"), this.announce(n.layer(e.id)?.alphaLocked ? "Transparency locked" : "Transparency unlocked");
				}
			},
			...n.can("layers") ? [
				{
					label: "Duplicate",
					run: () => this.duplicateLayer()
				},
				{
					label: "Move up",
					disabled: r >= n.layers.length - 1,
					run: () => n.moveLayer(t.activeLayerId, r + 1)
				},
				{
					label: "Move down",
					disabled: r <= 0,
					run: () => n.moveLayer(t.activeLayerId, r - 1)
				},
				{
					label: "Merge with layer below",
					disabled: r <= 0,
					run: () => n.mergeDown(t.activeLayerId)
				},
				{
					label: "Delete layer",
					disabled: n.layers.length <= 1,
					run: () => n.removeLayer(t.activeLayerId)
				}
			] : []
		]);
	}
	dialog(e, t, n) {
		this.closePopover();
		let r = `pe-dlg-${++this.dialogCount}`, i = L("dialog", {
			"aria-labelledby": r,
			"aria-modal": "true",
			tabindex: -1
		}), a = L("form", { method: "dialog" }), o = L("div", { class: "scrim" }, i), s = this.root.activeElement, c = s && s !== this.els.canvas ? s : this.lastPressed ?? s, l = [];
		for (let e of this.app.children) e instanceof HTMLElement && !e.inert && e !== o && !e.classList.contains("sr-only") && (e.inert = !0, l.push(e));
		let u = L("div", {
			class: "error-text",
			role: "alert"
		});
		a.append(L("h2", { id: r }, e), L("div", { class: "body" }, t, u), L("div", { class: "actions" }, ...n.map((e) => L("button", {
			type: e.primary ? "submit" : "button",
			class: e.primary ? "primary" : e.danger ? "danger" : "btn",
			autofocus: e.primary ? !0 : void 0,
			onclick: async (t) => {
				t.preventDefault();
				let n = t.currentTarget;
				if (!n.dataset.busy) {
					n.dataset.busy = "1", e.primary && (this.root.activeElement === n && (i.querySelector(".actions button:not(.primary)") ?? i).focus(), n.disabled = !0);
					try {
						await e.run() !== !1 && p();
					} catch (e) {
						i.open && !(e instanceof DOMException && e.name === "AbortError") && (u.textContent = e instanceof Error ? e.message : String(e));
					} finally {
						delete n.dataset.busy, n.disabled = !1;
					}
				}
			}
		}, e.label)))), i.append(a), i.addEventListener("keydown", (e) => {
			if (e.stopPropagation(), e.key === "Tab") {
				let t = [...i.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex='-1'])")];
				if (!t.length) return;
				let n = t[0], r = t[t.length - 1], a = this.root.activeElement;
				e.shiftKey && (a === n || !i.contains(a)) ? (e.preventDefault(), r.focus()) : e.shiftKey || a !== r && i.contains(a) || (e.preventDefault(), n.focus());
			} else e.key === "Escape" && (e.preventDefault(), p());
		});
		let d = !1, f = () => {
			if (!d) {
				d = !0, this.transientDialogs.delete(p), this.exportAbort?.abort(), o.remove();
				for (let e of l) e.inert = !1;
				(c && c.isConnected && !c.closest("[inert]") ? c : this.els.canvas).focus({ preventScroll: !0 });
			}
		}, p = () => {
			i.close(), f();
		};
		return i.addEventListener("close", f), this.app.append(o), this.describeTips(i), i.show(), this.transientDialogs.add(p), i.querySelector("[autofocus]")?.focus({ preventScroll: !0 }), i.scrollTop = 0, i;
	}
	async confirmDiscard() {
		return !this.editor.dirty || new Promise((e) => {
			let t = !1;
			this.dialog("Discard unsaved changes?", L("p", { style: "margin:0;color:var(--pixiful-label-2)" }, `“${this.title}” has changes that are not saved.`), [{
				label: "Keep editing",
				run: () => {
					t = !0, e(!1);
				}
			}, {
				label: "Discard",
				danger: !0,
				run: () => {
					t = !0, e(!0);
				}
			}]).addEventListener("close", () => {
				t || e(!1);
			});
		});
	}
	sizeFields(e, t) {
		let n = L("input", {
			type: "number",
			min: 1,
			max: 4096,
			value: e,
			"aria-label": "Width in pixels",
			required: !0
		}), r = L("input", {
			type: "number",
			min: 1,
			max: 4096,
			value: t,
			"aria-label": "Height in pixels",
			required: !0
		});
		return {
			wi: n,
			hi: r,
			read: () => {
				let e = Number(n.value), t = Number(r.value);
				if (!Number.isInteger(e) || !Number.isInteger(t) || e < 1 || t < 1 || e > 4096 || t > 4096) throw Error("Width and height must be whole numbers from 1 to 4096.");
				return [e, t];
			}
		};
	}
	openNewDialog() {
		if (!this.allowed("replaceDocument")) return;
		let e = this.editor.doc, t = this.sizeFields(e.width, e.height), n = L("div", { class: "presets" }, ...Ae.map((e) => L("button", {
			type: "button",
			"data-n": e,
			"aria-pressed": "false",
			onclick: () => {
				t.wi.value = String(e), t.hi.value = String(e), r();
			}
		}, `${e} × ${e}`))), r = () => {
			for (let e of n.querySelectorAll("button")) e.setAttribute("aria-pressed", String(t.wi.value === e.dataset.n && t.hi.value === e.dataset.n));
		};
		t.wi.addEventListener("input", r), t.hi.addEventListener("input", r), queueMicrotask(r);
		let i = L("select", { "aria-label": "Background" }, L("option", { value: "transparent" }, "Transparent"), L("option", { value: "white" }, "White"), L("option", { value: "secondary" }, "Second colour"));
		this.dialog("New drawing", L("div", { style: "display:grid;gap:10px" }, L("div", { class: "row" }, L("span", {}, "Size"), t.wi, L("span", {}, "×"), t.hi, L("span", { style: "color:var(--pixiful-label-2)" }, "px")), n, L("div", { class: "row" }, L("span", {}, "Background"), W(i))), [{
			label: "Cancel",
			run: () => {}
		}, {
			label: "Create",
			primary: !0,
			run: async () => {
				let [e, n] = t.read();
				if (!await this.confirmDiscard()) return !1;
				let r = i.value === "white" ? 4294967295 : i.value === "secondary" ? this.editor.secondary : void 0;
				this.newDocument(e, n, r);
			}
		}]);
	}
	openRenameDialog() {
		let e = L("input", {
			type: "text",
			value: this.title,
			"aria-label": "Name",
			maxlength: 80,
			style: "width:100%"
		});
		this.dialog("Rename", e, [{
			label: "Cancel",
			run: () => {}
		}, {
			label: "Rename",
			primary: !0,
			run: () => {
				let t = e.value.trim();
				if (!t) throw Error("Give your drawing a name.");
				this.title = t, this.queueRender(), this.opts.onChange?.();
			}
		}]), queueMicrotask(() => e.select());
	}
	openResizeDialog() {
		if (!this.allowed("canvasSize")) return;
		let e = this.editor.doc, t = this.sizeFields(e.width, e.height), n = "c", r = [
			"nw",
			"n",
			"ne",
			"w",
			"c",
			"e",
			"sw",
			"s",
			"se"
		], i = L("div", {
			class: "anchor-grid",
			role: "radiogroup",
			"aria-label": "Anchor"
		}), a = () => i.querySelectorAll("button").forEach((e) => e.setAttribute("aria-checked", String(e.dataset.a === n))), o = {
			nw: "Top left",
			n: "Top",
			ne: "Top right",
			w: "Left",
			c: "Centre",
			e: "Right",
			sw: "Bottom left",
			s: "Bottom",
			se: "Bottom right"
		};
		for (let e of r) i.append(L("button", {
			type: "button",
			role: "radio",
			"data-a": e,
			"aria-label": o[e],
			"data-tip": o[e],
			onclick: () => {
				n = e, a();
			}
		}));
		a(), this.dialog("Canvas size", L("div", { style: "display:grid;gap:10px" }, L("div", { class: "row" }, L("span", {}, "Size"), t.wi, L("span", {}, "×"), t.hi), L("div", { class: "row" }, L("span", {}, "Keep art at"), i), L("p", { style: "margin:0;color:var(--pixiful-label-2)" }, "Adds or trims space around your drawing. Your pixels stay the same size.")), [{
			label: "Cancel",
			run: () => {}
		}, {
			label: "Apply",
			primary: !0,
			run: () => {
				let [e, r] = t.read();
				this.editor.commitFloating(), this.editor.doc.resize(e, r, n), this.viewport.fit();
			}
		}]);
	}
	openExportDialog() {
		if (!this.allowed("export")) return;
		let e = this.editor.doc, t = e.frames.length > 1, n = L("select", { "aria-label": "Format" }, L("option", { value: "png" }, t ? "Picture of this frame (PNG)" : "Picture (PNG)"), t ? L("option", { value: "gif" }, "Animation (GIF)") : null, t ? L("option", { value: "spritesheet" }, "All frames on one sheet (PNG)") : null);
		t && (n.value = "gif");
		let r = (t) => this.exportScale[t] ?? Re(e, t), i = {
			value: String(r(n.value)),
			max: "64"
		}, a = [], o = L("input", {
			type: "number",
			min: 1,
			max: 64,
			value: i.value,
			"aria-label": "Custom scale",
			style: "width:64px",
			hidden: !0
		}), s = ![
			1,
			2,
			4,
			8
		].includes(Number(i.value)), c = L("input", {
			type: "text",
			value: I(this.title),
			"aria-label": "File name",
			style: "flex:1"
		}), l = L("output", { class: "muted" }), u = L("div", {
			class: "seg",
			role: "radiogroup",
			"aria-label": "Scale"
		}), d = () => {
			let t = Math.max(1, Math.min(64, Q(e, n.value)));
			i.max = o.max = String(t), Number(i.value) > t && (i.value = String(t));
			let r = Number(i.value);
			!s && ![
				1,
				2,
				4,
				8
			].includes(r) && (s = !0);
			let c = s && this.root.activeElement === o && Number(o.value) > t;
			this.root.activeElement !== o && (o.value = String(r)), o.setAttribute("aria-invalid", String(c));
			for (let e of a) e.disabled = c;
			o.hidden = !s;
			for (let e of u.querySelectorAll("button[data-s]")) e.dataset.s !== "custom" && (e.disabled = Number(e.dataset.s) > t);
			this.exportScale[n.value] = r;
			let d = n.value === "spritesheet", f = d ? O(e) : 1, p = d ? Math.ceil(e.frames.length / f) : 1;
			l.textContent = Q(e, n.value) < 1 ? "Too large to export as one image" : `${e.width * r * f} × ${e.height * r * p} px${r > 1 ? " · pixels stay sharp" : ""}${d && p > 1 ? ` · ${f} × ${p} frames` : ""}${c ? ` · up to ${t}× for this image` : ""}`;
			for (let e of u.querySelectorAll("button")) e.setAttribute("aria-checked", String(e.dataset.s === "custom" ? s : !s && Number(e.dataset.s) === r));
		};
		for (let e of [
			1,
			2,
			4,
			8
		]) u.append(L("button", {
			type: "button",
			role: "radio",
			"data-s": e,
			onclick: () => {
				s = !1, i.value = String(e), d();
			}
		}, `${e}×`));
		u.append(L("button", {
			type: "button",
			role: "radio",
			"data-s": "custom",
			onclick: () => {
				s = !0, d(), o.focus(), o.select();
			}
		}, "Custom")), o.addEventListener("input", () => {
			let e = Math.round(Number(o.value));
			e >= 1 && (i.value = String(e), d());
		}), o.addEventListener("blur", () => queueMicrotask(d)), n.addEventListener("change", () => {
			i.value = String(r(n.value)), s = ![
				1,
				2,
				4,
				8
			].includes(Number(i.value)), d();
		}), d();
		let f = L("canvas", {
			class: "export-preview",
			width: e.width,
			height: e.height,
			"aria-hidden": "true"
		}), p = 0, m = (e) => {
			(f.width !== e.width || f.height !== e.height) && (f.width = e.width, f.height = e.height), f.getContext("2d").putImageData(new ImageData(e.bytes(), e.width, e.height), 0, 0);
			let t = Math.max(e.width, e.height), n = t <= 168 ? Math.floor(168 / t) : 168 / t;
			f.style.width = `${Math.max(1, Math.round(e.width * n))}px`, f.style.aspectRatio = `${e.width} / ${e.height}`;
		}, h = () => {
			clearTimeout(p);
			let t = n.value;
			if (!(Q(e, t) < 1)) {
				if (t === "spritesheet") return m(se(e, { scale: 1 }).image);
				if (t === "gif" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
					let t = 0, n = () => {
						let r = e.frames[t++ % e.frames.length];
						m(_(e, r.id, 1)), p = window.setTimeout(n, r.duration);
					};
					return n();
				}
				m(_(e, t === "gif" ? e.frames[0].id : this.editor.activeFrameId, 1));
			}
		};
		h(), n.addEventListener("change", h);
		let g = this.dialog("Export", L("div", { style: "display:grid;gap:10px" }, L("div", { class: "export-stage" }, f), t ? L("div", { class: "row" }, L("span", {}, "Save as"), W(n)) : null, L("div", { class: "row" }, L("span", {}, "Size"), u, o), L("div", { class: "row" }, L("span", {}, ""), l), L("div", { class: "row" }, L("span", {}, "Name"), c)), [
			{
				label: "Cancel",
				run: () => {}
			},
			{
				label: t ? "Copy this frame" : "Copy image",
				run: async () => {
					let t = await F(_(e, this.editor.activeFrameId, Number(i.value)));
					this.notify(t ? "Image copied" : "Could not copy the image. Use Download.", t ? "info" : "error");
				}
			},
			{
				label: "Download",
				primary: !0,
				run: async () => {
					let e = n.value, t = new AbortController();
					this.exportAbort = t;
					let r = setTimeout(() => this.notify(`Encoding ${e === "gif" ? "GIF" : "image"}…`), 250), a;
					try {
						a = await this.exportImage({
							format: e,
							scale: Number(i.value),
							signal: t.signal
						});
					} finally {
						clearTimeout(r), this.exportAbort = null;
					}
					t.signal.throwIfAborted();
					let o = e === "gif" ? "gif" : "png";
					P(a, `${I(c.value)}${e === "spritesheet" ? "-sheet" : ""}.${o}`);
				}
			}
		]);
		g.addEventListener("close", () => clearTimeout(p)), a = [...g.querySelectorAll(".actions button")].slice(1);
	}
	openShortcuts() {
		let e = this.editor, t = e.doc, n = (e, t, n) => e ? [[t, n]] : [], r = [
			["Touch", [
				["Zoom", "Pinch"],
				["Move the view", "Two-finger drag"],
				["Undo", "Two-finger tap"],
				["Redo", "Three-finger tap"],
				["Cancel a stroke", "Add a second finger"],
				["Pen", "Draws; your palm is ignored"]
			]],
			["Tools", [
				...J.filter(({ id: t }) => e.toolAllowed(t)).map(({ name: e, key: t }) => [e, t]),
				...this.hostTools.flatMap(({ label: e, key: t }) => n(!!t, e, t ?? "")),
				["Move the view (hold)", "Space"],
				["Pick a colour (hold)", V.replace("+", "")]
			]],
			["Drawing", [
				["Undo", `${B}Z`],
				["Redo", `${B}${H}Z`],
				["Brush size", "[ ]"],
				["Swap the two colours", "X"],
				["Draw with the second colour", "Right-click"],
				...n(e.toolAllowed("shape"), "Straight or square shape", `${H.replace("+", "")} drag`),
				["Mirror left–right", `${H}S`],
				["Draw with the keyboard", "Arrows, then Enter"]
			]],
			["Selection", e.toolAllowed("select") ? [
				["Select all", `${B}A`],
				["Deselect", `${B}D`],
				["Select everything else", `${H}I`],
				["Copy / cut / paste", `${B}C / X / V`],
				["Nudge", "Arrows (Shift ×8)"],
				["Place / cancel", "Enter / Esc"],
				["Erase selection", "Delete"]
			] : []],
			["View", [
				["Zoom", "+ / − / wheel / pinch"],
				["Fit to window", "0 / double middle-click"],
				["Actual size", "1"],
				["Pixel grid", `${B}'`],
				...n(!this.hostChrome?.timelineControls?.length, "Hide controls", "F")
			]],
			["Layers and frames", [
				...n(t.can("layers"), "New layer", `${H}N`),
				...n(t.can("frames"), "New frame", `${V}N`),
				...n(t.can("frames"), "Duplicate frame", `${H}${V}N`),
				...n(this.timelineAvailable, "Previous / next frame", ", / ."),
				...n(this.timelineAvailable, "Play / pause", "Enter"),
				...n(this.timelineAvailable && !this.viewport.hasDisplay, "Onion skin", "O")
			]],
			["File", [
				...n(t.can("replaceDocument"), "New", `${B}${V}N`),
				...n(t.can("replaceDocument"), "Open", `${B}O`),
				["Save", `${B}S`],
				...n(t.can("export"), "Export", `${B}${H}E`)
			]]
		], i = matchMedia("(any-pointer: coarse)").matches, a = L("div", { class: "sheet" });
		for (let [e, t] of r) t.length && (e !== "Touch" || i) && a.append(L("section", {}, L("h3", {}, e), ...t.map(([e, t]) => L("div", {}, L("span", {}, e), L("kbd", {}, t)))));
		let o = this.dialog("Shortcuts and gestures", a, [{
			label: "Done",
			primary: !0,
			run: () => {}
		}]);
		o.classList.add("wide"), o.scrollTop = 0;
	}
	newDocument(e, t, n) {
		this.editor.doc.requireCapability("replaceDocument"), this.openGeneration++;
		let r = new c({
			width: e,
			height: t,
			palette: this.editor.doc.palette,
			background: n,
			history: this.historyOptions
		});
		this.title = "Untitled", this.framesDismissed = !1, this.toggleFrames(!1), this.framesDismissed = !1, this.editor.setDocument(r);
	}
	async openFromPicker() {
		if (!this.allowed("replaceDocument")) return;
		let e = await _e(`image/png,image/gif,image/jpeg,image/webp,${o},application/json,.json`);
		e && await this.openFile(e);
	}
	async openFile(e) {
		if (!this.editor.doc.can("replaceDocument")) try {
			this.editor.doc.requireCapability("replaceDocument");
		} catch {}
		else if (await this.confirmDiscard()) try {
			await this.open(e), this.title = e.name.replace(/\.(pxproj|json|png|gif|jpe?g|webp)$/i, "") || "Untitled", this.queueRender();
		} catch (e) {
			this.notify(e instanceof Error ? e.message : "This file could not be opened.", "error");
		}
	}
	openGeneration = 0;
	get historyOptions() {
		return { maxBytes: (this.opts.historyLimitMB ?? 128) * 1024 * 1024 };
	}
	async open(e) {
		this.editor.doc.requireCapability("replaceDocument");
		let t = ++this.openGeneration, n = (e) => {
			t === this.openGeneration && (this.editor.doc.requireCapability("replaceDocument"), this.setDoc(e));
		}, r = this.historyOptions;
		if (e && typeof e == "object" && "project" in e) {
			let t = e.project;
			n(await h(typeof t == "string" ? t : t instanceof Blob ? await t.text() : t, { history: r }));
			return;
		}
		if (e instanceof Blob && (e.type === "application/json" || e instanceof File && /\.(pxproj|json)$/i.test(e.name))) {
			n(await h(await e.text(), { history: r }));
			return;
		}
		let i = await he(e);
		if (t !== this.openGeneration) return;
		let a = new c({
			width: i.width,
			height: i.height,
			palette: this.editor.doc.palette,
			history: r
		});
		a.layers[0].name = "Image", a.cel(a.layers[0].id, a.frames[0].id).data.set(i.data), n(a);
	}
	adoptDocument(e, t) {
		this.openGeneration++, this.title = t, this.setDoc(e);
	}
	setDoc(e) {
		this.framesDismissed = !1, this.toggleFrames(!1), this.framesDismissed = !1, this.editor.setDocument(e);
	}
	async loadPalette() {
		if (!this.allowed("palette")) return;
		let e = await _e(".hex,.gpl,.txt,text/plain");
		if (!e) return;
		let t = ee(await e.text());
		if (!t.length) return this.notify("That file has no colours we can read. Try a .hex or .gpl palette file.", "error");
		this.editor.doc.setPalette(t, "Load palette"), this.notify(`Loaded ${t.length} colours`);
	}
	async exportImage(e = {}, t, n) {
		let r = t ?? this.editor.doc, i = e.format ?? "png";
		if (i !== "png" && i !== "gif" && i !== "spritesheet") throw TypeError(`Unknown export format "${String(i)}". Use "png", "gif" or "spritesheet".`);
		let a = e.scale ?? 1;
		if (!Number.isInteger(a) || a < 1) throw RangeError("Export scale must be a whole number of 1 or more.");
		if (e.columns !== void 0 && (!Number.isInteger(e.columns) || e.columns < 1 || e.columns > r.frames.length)) throw RangeError(`Sprite sheet columns must be a whole number from 1 to ${r.frames.length}.`);
		if (e.frame !== void 0 && (!Number.isInteger(e.frame) || e.frame < 0 || e.frame >= r.frames.length)) throw RangeError(`Frame must be a whole number from 0 to ${r.frames.length - 1}.`);
		let o = a, s = Q(r, i, e.columns);
		if (o > s) throw RangeError(`That export would be too large for the browser. The largest scale for this ${i === "gif" ? "animation" : "image"} is ${s}×.`);
		if (i === "gif") {
			let { encodeDocumentGif: t } = await import("./gif-encode-BaBIbafC.js");
			return t(r, o, e.signal);
		}
		if (i === "spritesheet") return N(se(r, {
			scale: o,
			columns: e.columns
		}).image);
		let c = e.frame === void 0 ? r.frame(n ?? this.editor.activeFrameId) : r.frames[e.frame];
		if (!c) throw RangeError("No such frame");
		return N(_(r, c.id, o));
	}
	async projectBlob(e) {
		return new Blob([await te(e ?? this.editor.doc.snapshot({ committed: !0 }))], { type: "application/json" });
	}
	async downloadProject() {
		if (!this.allowed("export")) return;
		this.editor.commitFloating();
		let e = this.editor.doc, t = e.history.revision;
		P(await this.projectBlob(), `${I(this.title)}${o}`), !this.opts.onSave && !e.host && this.editor.doc === e && this.editor.markSaved(t);
	}
	allowed(e) {
		if (this.editor.doc.can(e)) return !0;
		try {
			this.editor.doc.requireCapability(e);
		} catch {}
		return !1;
	}
	callHost(e) {
		try {
			e();
		} catch (e) {
			typeof reportError == "function" ? reportError(e) : console.error(e);
		}
	}
	attempt(e) {
		try {
			e();
		} catch (e) {
			e instanceof j || this.notify(e instanceof Error ? e.message : String(e), "error");
		}
	}
	async buildSaveResult() {
		this.editor.commitFloating();
		let e = this.editor.doc, t = e.history.revision, n = this.editor.doc.snapshot({ committed: !0 }), r = this.editor.activeFrameId, [i, a] = await Promise.all([this.exportImage({ format: "png" }, n, r), this.projectBlob(n)]);
		return {
			result: {
				png: i,
				project: a,
				gif: n.frames.length > 1 ? () => this.exportImage({ format: "gif" }, n) : null,
				width: n.width,
				height: n.height,
				frames: n.frames.length,
				layers: n.layers.length,
				title: this.title
			},
			revision: t,
			doc: e
		};
	}
	hostTools = [];
	reservedKey(e) {
		return je.includes(e.toLowerCase());
	}
	setHostTools(e) {
		if (this.destroyed) return;
		this.popover?.querySelector(".tools-pop") && this.dismissTransient(), this.hostTools = e;
		let t = this.els.rail;
		for (let e of t.querySelectorAll("[data-host-tool], .host-rule")) e.remove();
		let n = this.els.well.parentElement === t ? this.els.well : null;
		e.length && t.insertBefore(L("span", {
			class: "rule host-rule",
			role: "separator"
		}), n), e.forEach((e, r) => {
			let i = L("button", {
				type: "button",
				"data-host-tool": String(r),
				"aria-label": e.label,
				"aria-pressed": "false",
				"data-tip": Me(e),
				onclick: (t) => {
					if (this.app.classList.contains("tools-collapsed") && e.active()) return this.openToolsPopover(t.currentTarget);
					this.callHost(() => e.select());
				}
			});
			i.append(Ne(e.icon)), t.insertBefore(i, n);
		}), this.render(), queueMicrotask(() => this.layoutChrome());
	}
	hostSaveControl = null;
	hostSaveStatus = "idle";
	hostSaveMessage = "";
	get saveShown() {
		return this.hostSaveControl ? this.hostSaveControl.visible : !!this.opts.onSave && this.opts.saveButton !== !1;
	}
	get saveLabel() {
		return this.hostSaveControl?.label ?? this.opts.saveLabel ?? (this.opts.onSave || this.editor.doc.host ? "Save" : "Save project");
	}
	setHostSaveControl(e) {
		this.hostSaveControl = e, this.queueRender();
	}
	setHostSaveState(e, t) {
		this.hostSaveStatus = e, this.hostSaveMessage = t ?? (e === "saved" ? "Saved" : e === "error" ? "Could not save. Try again." : e === "saving" ? "Saving…" : ""), this.hostSaveControl?.feedback === "button" ? this.hostSaveMessage && this.announce(this.hostSaveMessage) : (e === "saved" || e === "error") && this.notify(this.hostSaveMessage, e === "error" ? "error" : "info"), this.renderSaveButton();
	}
	renderSaveButton() {
		let e = this.els.saveBtn;
		if (!e || (e.hidden = !this.saveShown, this.saving)) return;
		let t = this.hostSaveStatus === "saving", n = this.hostSaveControl?.feedback === "button";
		e.disabled = t && !n, t && n ? e.setAttribute("aria-disabled", "true") : e.removeAttribute("aria-disabled"), e.setAttribute("aria-busy", String(t));
		let r = this.saveLabel, i = t && !n ? "Saving…" : r, a = t && !n ? null : this.hostSaveControl?.compactLabel, o = [n && this.hostSaveMessage, this.hostSaveControl?.detail].filter(Boolean).join(" "), s = `${B}S`;
		e.setAttribute("aria-description", [s, o].filter(Boolean).join(". "));
		let c = this.els.saveIndicator, l = this.hostSaveStatus;
		c.hidden = !n || l === "idle", c.dataset.state !== l && (c.dataset.state = l, c.innerHTML = l === "saved" ? U("check") : l === "error" ? U("close") : ""), this.els.saveText.textContent !== i && (this.els.saveText.textContent = i), this.els.saveCompactText.textContent !== (a ?? "") && (this.els.saveCompactText.textContent = a ?? ""), this.els.saveCompactText.hidden = !a, e.setAttribute("aria-label", i), e.dataset.tip = X(r.replaceAll("|", "/"), s, o.replaceAll("|", "/"));
	}
	async save() {
		if (this.saving) return !1;
		if (this.editor.doc.host) return this.hostSaveStatus === "saving" ? (this.announce("Already saving"), !1) : this.editor.floatingOverhangs ? (this.editor.events.emit("refused", {
			code: "clipped",
			message: "Place the selection inside the piece, or press Escape to cancel it, then save."
		}), !1) : (this.editor.commitFloating() && this.editor.events.emit("saverequest", void 0), !1);
		if (this.opts.onSaveStart?.(), !this.opts.onSave) return await this.downloadProject(), !0;
		this.saving = !0;
		let e = this.els.saveBtn;
		e && (e.disabled = !0, this.els.saveText.textContent = "Saving…", this.els.saveCompactText.hidden = !0, e.setAttribute("aria-label", "Saving…"));
		try {
			let { result: e, revision: t, doc: n } = await this.buildSaveResult();
			return await this.opts.onSave(e), this.editor.doc === n && this.editor.markSaved(t), this.notify("Saved"), !0;
		} catch (e) {
			return this.notify(`Could not save. Try again. ${e instanceof Error ? e.message : String(e)}`, "error"), !1;
		} finally {
			this.saving = !1, this.renderSaveButton();
		}
	}
	async copy() {
		let e = this.editor.copy();
		e && (await F(e), this.notify(this.editor.selection ? "Copied selection" : "Copied layer"));
	}
	async cut() {
		let e = this.editor.cut();
		e && await F(e);
	}
	async onPaste(e) {
		let t = e.composedPath()[0];
		if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
		e.preventDefault();
		let n = ge(e);
		try {
			if (n) {
				let e = await he(n);
				this.editor.paste(e, {
					x: 0,
					y: 0
				}), (e.width > this.editor.doc.width || e.height > this.editor.doc.height) && this.notify(`The ${e.width} × ${e.height} image extends past the canvas. Placing it trims the edges.`);
			} else this.editor.paste();
		} catch (e) {
			this.notify(e instanceof Error ? e.message : "Could not paste.", "error");
		}
	}
	info() {
		let e = this.editor.doc;
		return {
			width: e.width,
			height: e.height,
			layers: e.layers.length,
			frames: e.frames.length,
			dirty: this.editor.dirty,
			title: this.title
		};
	}
	focus() {
		this.els.canvas.focus({ preventScroll: !0 });
	}
	duplicateLayer() {
		let e = this.editor.doc.duplicateLayer(this.editor.activeLayerId);
		e && this.editor.setActiveLayer(e.id);
	}
	state() {
		let e = this.editor, t = e.settings;
		return {
			tool: e.tool,
			shapeKind: t.shapeKind,
			selectMode: t.selectMode,
			primary: k(e.primary),
			secondary: k(e.secondary),
			brushSize: t.size,
			mirrorX: t.mirrorX,
			mirrorY: t.mirrorY,
			pixelPerfect: t.pixelPerfect,
			fillMode: t.fillGlobal ? "everywhere" : "area",
			shapeFilled: t.shapeFilled,
			brushShape: t.shape
		};
	}
	setToolOptions(e) {
		if (!e || typeof e != "object") throw TypeError("Tool options must be an object.");
		let t = {};
		for (let [n, r] of Object.entries(e)) {
			if (r === void 0) continue;
			let e = () => {
				if (typeof r != "boolean") throw TypeError(`Tool option "${n}" must be true or false.`);
				return r;
			};
			if (n === "mirrorX") t.mirrorX = e();
			else if (n === "mirrorY") t.mirrorY = e();
			else if (n === "pixelPerfect") t.pixelPerfect = e();
			else if (n === "shapeFilled") t.shapeFilled = e();
			else if (n === "fillMode") {
				if (r !== "area" && r !== "everywhere") throw RangeError("Tool option \"fillMode\" must be \"area\" or \"everywhere\".");
				t.fillGlobal = r === "everywhere";
			} else if (n === "brushShape") {
				if (r !== "square" && r !== "round") throw RangeError("Tool option \"brushShape\" must be \"square\" or \"round\".");
				t.shape = r;
			} else throw RangeError(`Unknown tool option "${n}". Use mirrorX, mirrorY, pixelPerfect, fillMode, shapeFilled or brushShape.`);
		}
		this.editor.updateSettings(t);
	}
	setTool(e) {
		let t = e === "line" || e === "rect" || e === "ellipse" ? "shape" : e === "wand" ? "select" : e;
		if ((J.some((e) => e.id === t) || t === "hand") && !this.editor.toolAllowed(t)) throw D({
			code: "tool-disabled",
			message: `The ${e} tool is not available in this editor.`
		});
		if (e === "line" || e === "rect" || e === "ellipse") this.editor.setTool("shape"), this.editor.updateSettings({ shapeKind: e });
		else if (e === "wand" || e === "select") this.editor.setTool("select"), this.editor.updateSettings({ selectMode: e === "wand" ? "wand" : "rect" });
		else {
			if (!J.some((t) => t.id === e) && e !== "hand") throw RangeError(`Unknown tool "${e}".`);
			if (!this.editor.setTool(e)) throw D({
				code: "tool-disabled",
				message: `The ${e} tool is not available in this editor.`
			});
		}
	}
	setColor(e, t) {
		let n = E(e);
		if (n === null) throw TypeError(`"${e}" is not a hex colour.`);
		t === "primary" ? this.editor.setPrimary(n) : this.editor.setSecondary(n);
	}
	refreshTheme() {
		requestAnimationFrame(() => {
			this.viewport.invalidate(null), this.staleLayerThumbs.all = !0, this.staleFrameThumbs.all = !0, this.queueThumbs();
		});
	}
	setChrome(e) {
		this.app.dataset.chrome = e;
	}
	hostController = null;
	hostControllerLoading = null;
	destroyed = !1;
	controller() {
		return this.hostControllerLoading ??= import("./controller-CL7PjyFC.js").then(({ HostController: e }) => {
			let t = this, n = new e({
				editor: this.editor,
				viewport: this.viewport,
				adoptDocument: (e, t) => this.adoptDocument(e, t),
				setTool: (e) => this.setTool(e),
				undoAnnounced: () => this.undoAnnounced(),
				redoAnnounced: () => this.redoAnnounced(),
				togglePlay: () => this.togglePlay(),
				stopPlay: () => this.stopPlay(),
				get isPlaying() {
					return t.playing !== 0;
				},
				historyOptions: () => this.historyOptions,
				announce: (e) => this.announce(e),
				setHostSaveControl: (e) => this.setHostSaveControl(e),
				setHostSaveState: (e, t) => this.setHostSaveState(e, t),
				setHostTools: (e) => this.setHostTools(e),
				setHostChrome: (e, t) => this.setHostChrome(e, t),
				dismissTransient: () => this.dismissTransient(),
				reservedKey: (e) => this.reservedKey(e)
			});
			return this.destroyed ? n.dispose() : (this.hostController = n, this.app.dataset.hostSession = ""), n;
		}), this.hostControllerLoading;
	}
	destroy() {
		for (this.destroyed = !0, this.hostController?.dispose(), this.hostController = null, this.stopPlay(), clearTimeout(this.noticeTimer); this.dismissTransient(););
		for (let e of this.disposers) e();
		this.viewport.destroy(), this.editor.destroy(), R(this.root), Z && (this.root.adoptedStyleSheets = this.root.adoptedStyleSheets.filter((e) => e !== Z));
	}
};
function Y(e) {
	return [...e.querySelectorAll("button, input, select, [tabindex]")].filter((e) => e.tabIndex >= 0 && !e.matches(":disabled") && e.offsetParent !== null);
}
function X(e, t, n) {
	return [
		e,
		t ?? "",
		n ?? ""
	].join("|").replace(/\|+$/, "");
}
var Z = null;
function Fe(e) {
	try {
		if (!Z) {
			let e = new CSSStyleSheet();
			e.replaceSync(Te), Z = e;
		}
		return e.adoptedStyleSheets.includes(Z) || (e.adoptedStyleSheets = [...e.adoptedStyleSheets, Z]), document.createComment(" pixiful-editor styles are adopted ");
	} catch {
		return L("style", {}, Te);
	}
}
function Ie(e, t) {
	e.addEventListener("keydown", (n) => {
		if (![
			"ArrowLeft",
			"ArrowRight",
			"ArrowUp",
			"ArrowDown",
			"Home",
			"End"
		].includes(n.key)) return;
		let r = [...e.querySelectorAll(t)], i = e.getRootNode(), a = r.indexOf(i.activeElement);
		if (a < 0) return;
		n.preventDefault(), n.stopPropagation();
		let o = n.key === "Home" ? 0 : n.key === "End" ? r.length - 1 : a + (n.key === "ArrowLeft" || n.key === "ArrowUp" ? -1 : 1), s = r[Math.max(0, Math.min(r.length - 1, o))];
		if (s) {
			for (let e of r) e.tabIndex = e === s ? 0 : -1;
			s.focus();
		}
	});
}
function Q(e, t, n) {
	let a = r, o = i, s = e.frames.length, c = t === "spritesheet" ? O(e, n) : 1, l = t === "spritesheet" ? Math.ceil(s / c) : 1, u = e.width * c, d = e.height * l, f = Math.floor(Math.min(a / u, a / d, Math.sqrt(o / (u * d))));
	return t === "gif" && (f = Math.min(f, Math.floor(Math.sqrt(536870912 / (e.width * e.height * s))))), Math.max(0, Math.min(64, f));
}
function Le(e) {
	return `${e >= 10 ? Math.round(e) : Math.round(e * 10) / 10}×`;
}
function Re(e, t) {
	let n = Q(e, t), r = t === "spritesheet" ? O(e) : 1, i = t === "spritesheet" ? Math.ceil(e.frames.length / r) : 1, a = Math.max(e.width * r, e.height * i), o = 1;
	for (let e of [
		2,
		4,
		8
	]) e <= n && a * e <= 512 && (o = e);
	return Math.max(1, Math.min(o, Math.max(1, n)));
}
function $(e, t) {
	return `Canvas, ${e} by ${t} pixels. Arrow keys move the crosshair, Enter applies the tool.`;
}
// src/ui/mount.ts
function ze(e, t) {
	return d(), new Pe(e, t);
}
export { ze as mount };
