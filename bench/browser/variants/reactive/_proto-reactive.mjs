// Copy of the 02-ui-update-model.md prototype (scratchpad proto/reactive.ts, 6 Dec 2026), types stripped with
// node:module stripTypeScriptTypes. Bench reference only; not project source.
// Prototype for size measurement only (not project source).
// Push-pull signals: writes mark dirty and queue effects; effects flush in one microtask.
                                             
                                                                                                                                         

let current              = null;
let batchDepth = 0;
const queue = new Set      ();
let scheduled = false;

                                                   
                                                                                                  

function track(n      ) {
  if (current) { n.subs.add(current); current.deps.add(n); }
}
function notify(n      ) {
  for (const c of [...n.subs]) {
    if (c.dirty) continue;
    c.dirty = true;
    if (c.effect) queue.add(c); else notify(c);
  }
  if (!batchDepth) schedule();
}
function schedule() {
  if (scheduled || !queue.size) return;
  scheduled = true;
  queueMicrotask(flush);
}
export function flush() {
  scheduled = false;
  let guard = 0;
  while (queue.size) {
    if (++guard > 100) throw new Error("reactive loop");
    const run = [...queue];
    queue.clear();
    for (const c of run) if (c.dirty) exec(c);
  }
}
function unlink(c      ) {
  for (const d of c.deps) d.subs.delete(c);
  c.deps.clear();
}
function exec(c      ) {
  unlink(c);
  if (typeof c.cleanup === "function") c.cleanup();
  const prev = current;
  current = c;
  try { c.dirty = false; const v = c.fn(); if (c.effect) c.cleanup = v              ; else return v; }
  finally { current = prev; }
}

export function signal   (v   , eq                          = Object.is)            {
  const n       = { v, subs: new Set() };
  const read = (() => { track(n); return n.v; })             ;
  read.peek = () => n.v     ;
  read.set = (next) => { if (!eq(n.v     , next)) { n.v = next; notify(n); } };
  read.update = (f) => read.set(f(n.v     ));
  return read;
}

export function computed   (fn         , eq                          = Object.is)                {
  const c       = { v: undefined, subs: new Set(), deps: new Set(), fn, dirty: true, effect: false };
  const get = () => {
    if (c.dirty) {
      const old = c.v;
      const next = exec(c)     ;
      if (!eq(old     , next) || old === undefined) c.v = next;
    }
    return c.v     ;
  };
  const read = (() => { track(c); return get(); })                 ;
  read.peek = get;
  return read;
}

export class Scope {
          items                    = [];
  add(d            ) { this.items.push(d); return d; }
  dispose() { for (const d of this.items.splice(0).reverse()) d(); }
}
let scope               = null;
export function inScope   (s       , fn         )    { const p = scope; scope = s; try { return fn(); } finally { scope = p; } }

export function effect(fn                           )             {
  const c       = { v: undefined, subs: new Set(), deps: new Set(), fn, dirty: true, effect: true, owner: scope ?? undefined };
  exec(c);
  const dispose = () => { unlink(c); if (typeof c.cleanup === "function") c.cleanup(); c.dirty = true; queue.delete(c); };
  scope?.add(dispose);
  return dispose;
}

export function batch   (fn         )    {
  batchDepth++;
  try { return fn(); } finally { if (!--batchDepth) schedule(); }
}
export function untracked   (fn         )    { const p = current; current = null; try { return fn(); } finally { current = p; } }

// ---- DOM bindings
                          
const val =    (v      )    => (typeof v === "function" ? (v           )() : v);

export function bindText(el                        , v           ) {
  return effect(() => { const t = val(v); if ((el                   ).textContent !== t) (el                   ).textContent = t; });
}
export function bindAttr(el         , name        , v                            ) {
  return effect(() => {
    const x = val(v);
    if (x === null || x === false) el.removeAttribute(name);
    else { const s = x === true ? "" : x; if (el.getAttribute(name) !== s) el.setAttribute(name, s); }
  });
}
export function bindProp                                     (el   , key   , v         ) {
  return effect(() => { const x = val(v); if (el[key] !== x) el[key] = x; });
}
export function bindClass(el         , name        , v            ) {
  return effect(() => { el.classList.toggle(name, !!val(v)); });
}
export function bindStyle(el             , prop        , v                  ) {
  return effect(() => { const x = val(v); if (x === null) el.style.removeProperty(prop); else el.style.setProperty(prop, x); });
}
/** Keyed list: reuses rows by key, moves them, disposes removed rows' scopes. */
export function bindList   (parent         , items                    , key                  ,
  create                                                 ) {
  const rows = new Map                                                              ();
  return effect(() => {
    const list = items();
    const next = new Map                                                              ();
    for (const t of list) {
      const k = key(t);
      let r = rows.get(k);
      if (r) { r.item.set(t); rows.delete(k); }
      else {
        const s = new Scope(); const item = signal(t);
        r = { node: untracked(() => inScope(s, () => create(item, k))), s, item };
      }
      next.set(k, r);
    }
    for (const r of rows.values()) { r.s.dispose(); (r.node             ).remove(); }
    let ref                         = parent.firstChild;
    for (const r of next.values()) {
      if (r.node !== ref) parent.insertBefore(r.node, ref); else ref = ref.nextSibling;
    }
    rows.clear();
    for (const [k, r] of next) rows.set(k, r);
  });
}
