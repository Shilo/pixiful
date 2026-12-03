import { i as e, n as t, r as n, t as r } from "./chunks/errors-8wZlDw_q.js";
// src/element.ts
var i = typeof HTMLElement > "u" ? class {} : HTMLElement, a = class extends i {
	static observedAttributes = [
		"src",
		"theme",
		"chrome",
		"name"
	];
	_options = {};
	ws = null;
	loading = null;
	generation = 0;
	preserved = null;
	readySettled = !1;
	initialized = !1;
	constructor() {
		super(), this.resetReady();
	}
	resetReady() {
		this.readySettled = !1, this._ready = new Promise((e, t) => {
			this.resolveReady = () => {
				this.readySettled = !0, e();
			}, this.rejectReady = (e) => {
				this.readySettled = !0, t(e);
			};
		}), this._ready.catch(() => {});
	}
	get ready() {
		return this._ready;
	}
	get options() {
		return this._options;
	}
	set options(e) {
		this._options = { ...e };
	}
	adoptPreUpgradeOptions() {
		if (Object.hasOwn(this, "options")) {
			let e = this.options;
			delete this.options, this.options = e;
		}
	}
	connectedCallback() {
		if (this.adoptPreUpgradeOptions(), this.hasAttribute("theme") || this.setAttribute("theme", this._options.theme ?? "dark"), this.ws || this.loading) return;
		this.readySettled && this.resetReady();
		let e = ++this.generation, t = this.shadowRoot ?? this.attachShadow({ mode: "open" });
		this.loading = import("./chunks/mount-Dym0eCQ_.js").then(async ({ mount: n }) => {
			if (e !== this.generation || !this.isConnected) return null;
			let r = this.effectiveOptions(), i = n(t, r);
			this.ws = i;
			let a = null;
			if (this.preserved) i.adoptDocument(this.preserved.doc, this.preserved.title), this.preserved = null;
			else try {
				r.project ? await i.open({ project: r.project }) : r.image && await i.open(r.image);
			} catch (e) {
				a = e, i.notify(e instanceof Error ? e.message : "Could not open the image.", "error");
			}
			return e === this.generation ? (this.initialized = !0, a ? (this.rejectReady(a), this.dispatchEvent(new CustomEvent("error", { detail: a })), i) : (this.resolveReady(), this.dispatchEvent(new CustomEvent("ready")), i)) : null;
		}), this.loading.catch((e) => {
			this.loading = null, this.rejectReady(e), this.dispatchEvent(new CustomEvent("error", { detail: e }));
		});
	}
	disconnectedCallback() {
		queueMicrotask(() => {
			if (this.isConnected) return;
			this.generation++, this.initialized = !1;
			let e = this.readySettled;
			e || this.rejectReady(new DOMException("The editor was removed before it finished loading.", "AbortError")), this.ws && ((e || this.ws.editor.dirty) && (this.preserved = {
				doc: this.ws.editor.doc,
				title: this.ws.title
			}), this.ws.destroy()), this.ws = null, this.loading = null;
		});
	}
	attributeChangedCallback(e, t, n) {
		this.ws && (e === "src" && n && this.open(n).catch((e) => this.ws?.notify(e instanceof Error ? e.message : "Could not open the image.", "error")), e === "chrome" && this.ws.setChrome(n ?? "full"), e === "theme" && this.ws.refreshTheme(), e === "name" && this.ws.setTitle(n || "Untitled"));
	}
	effectiveOptions() {
		let e = { ...this._options }, t = this.getAttribute("src");
		t && !e.image && !e.project && (e.image = t);
		let n = Number(this.getAttribute("width")), r = Number(this.getAttribute("height"));
		n > 0 && !e.width && (e.width = n), r > 0 && !e.height && (e.height = r);
		let i = this.getAttribute("chrome");
		(i === "full" || i === "minimal" || i === "none") && (e.chrome ??= i), e.title ??= this.getAttribute("name") ?? void 0, !e.saveLabel && this.hasAttribute("save-label") && (e.saveLabel = this.getAttribute("save-label") || "Save"), !e.onSave && this.hasAttribute("save-label") && (e.onSave = async (e) => {
			let t = [], n = {
				...e,
				waitUntil: (e) => void t.push(e)
			};
			this.dispatchEvent(new CustomEvent("save", { detail: n })), await Promise.all(t);
		}), !e.onClose && this.hasAttribute("closable") && (e.onClose = () => this.dispatchEvent(new CustomEvent("close")));
		let a = e.onDirtyChange;
		e.onDirtyChange = (e) => {
			a?.(e), this.dispatchEvent(new CustomEvent("dirtychange", { detail: { dirty: e } }));
		};
		let o = e.onDocumentChange;
		return e.onDocumentChange = () => {
			o?.(), this.dispatchEvent(new CustomEvent("documentchange"));
		}, e;
	}
	async workspace() {
		if (this.ws) return this.ws;
		let e = this.loading ? await this.loading : null;
		if (!e) throw Error("<pixiful-editor> must be connected to the document first.");
		return e;
	}
	async open(e) {
		await (await this.workspace()).open(e);
	}
	async loadProject(e) {
		await (await this.workspace()).open({ project: e });
	}
	async newDocument(e = 32, t = 32) {
		(await this.workspace()).newDocument(e, t);
	}
	async exportImage(e) {
		return (await this.workspace()).exportImage(e);
	}
	async getProject() {
		return (await this.workspace()).projectBlob();
	}
	async save() {
		return (await this.workspace()).save();
	}
	markSaved() {
		this.ws?.editor.markSaved();
	}
	get dirty() {
		return this.ws?.editor.dirty ?? !1;
	}
	get info() {
		return this.ws?.info() ?? null;
	}
	undo() {
		this.ws?.undoAnnounced();
	}
	getState() {
		return this.initialized ? this.ws?.state() ?? null : null;
	}
	live() {
		if (!this.ws || !this.initialized) throw new DOMException("Await editor.ready before setting editor state.", "InvalidStateError");
		return this.ws;
	}
	setTool(e) {
		this.live().setTool(e);
	}
	setColor(e, t = "primary") {
		if (t !== "primary" && t !== "secondary") throw RangeError(`Colour target must be "primary" or "secondary", not "${String(t)}".`);
		this.live().setColor(e, t);
	}
	setBrushSize(e) {
		if (!Number.isInteger(e) || e < 1 || e > 64) throw RangeError(`Brush size must be a whole number from 1 to 64, not ${String(e)}.`);
		this.live().editor.updateSettings({
			size: e,
			eraserSize: e
		});
	}
	setToolOptions(e) {
		this.live().setToolOptions(e);
	}
	redo() {
		this.ws?.redoAnnounced();
	}
	async getController() {
		return await this.ready, await this.live().controller();
	}
	focus(e) {
		this.ws ? this.ws.focus() : super.focus(e);
	}
}, o = "pixiful-editor";
function s(e = o) {
	if (typeof customElements > "u") return a;
	let t = customElements.get(e);
	if (t) {
		if (t === a || t.prototype instanceof a) return t;
		throw Error(`<${e}> is already defined by other code on this page. Register the editor under another name: definePixelEditor("my-editor").`);
	}
	let n = e === "pixiful-editor" ? a : class extends a {};
	return customElements.define(e, n), n;
}
async function c(e, t = {}) {
	s();
	let n = document.createElement(o);
	n.options = t, n.style.cssText += ";width:100%;height:100%", e.append(n);
	try {
		await n.ready;
	} catch (e) {
		throw n.remove(), e;
	}
	return n;
}
function l(e, t = {}) {
	return s(), new Promise((n, r) => {
		let i = document.createElement("dialog");
		i.setAttribute("aria-label", t.title ?? "Pixel editor"), i.style.cssText = "position:fixed;inset:0;width:100vw;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent";
		let a = !1, s = (e) => {
			a || (a = !0, i.close(), i.remove(), n(e));
		}, c = document.createElement(o);
		c.style.cssText = "width:100%;height:100%", c.options = {
			...t,
			image: e,
			saveLabel: t.saveLabel ?? "Done",
			onSave: (e) => {
				queueMicrotask(() => s(e));
			},
			onClose: () => {
				(!c.dirty || window.confirm("Close without saving your changes?")) && s(null);
			}
		}, i.addEventListener("cancel", (e) => {
			e.preventDefault(), c.options.onClose?.();
		}), i.append(c), document.body.append(i), i.showModal(), c.ready.then(() => c.focus(), (e) => {
			a || (a = !0, i.close(), i.remove(), r(e));
		});
	});
}
export { o as DEFAULT_TAG, r as EditRefusedError, t as ImageLoadError, n as MemoryBudgetError, a as PixelEditorElement, e as ProjectFormatError, c as createPixelEditor, s as definePixelEditor, l as editImage };
