# Third-party extensions: proposal

Status: **proposal, not approved**. Researched 5 December 2026 from the source in this
repository and from public prior art. The board card is
[Add a sandboxed third-party extension system](https://github.com/users/Shilo/projects/9).

Product context: `PRODUCT.md` lists "plugins" under *Deliberately excluded for now*, and
Pixiful deliberately makes no network requests of its own (`docs/project/known-issues.md`,
"Rejected: Lospec (or any) network palette import"). Accepting this proposal changes a
product constraint, so the first decision below is the owner's, not an implementation
question.

## Recommendation in one paragraph

Ship **sandboxed, snapshot-based extensions in the standalone app only**, in phases:
commands and file formats first, panels second, interactive canvas tools only if a
separate latency path is proven. An extension is a self-contained ES module plus a JSON
manifest, run inside a `sandbox="allow-scripts"` iframe with an opaque origin. It never
touches the editor's DOM, storage or JavaScript realm; it talks to a versioned,
capability-checked RPC bridge and returns document edits that are applied as one labelled
undo step. Installation is from a file or a pinned URL, stored locally with a SHA-256
hash, and there is no silent auto-update. There is no hosted marketplace in v1: a
curated static index is optional and is a moderation commitment, not a security boundary.

## What the source already gives us

The extension system is smaller than it looks, because the host controller is already a
capability-checked façade over the editor:

| Need | Existing piece | Source |
|---|---|---|
| Menu entry points | `documentMenuItems`, read every time the menu opens | `src/types.ts:63`, `src/ui/workspace.ts:2863` |
| Native-looking tool button | `HostTool` / `setHostTools`, SVG path data only, no host markup | `src/host/types.ts:255`, `src/host/controller.ts:874` |
| Canvas input ownership | `ViewportInteraction` with synchronous `begin` / `hover` / `keydown` | `src/host/types.ts:420` |
| Overlay drawing | `PassiveOverlay.render`, synchronous, one per animation frame | `src/host/types.ts:433`, `src/host/controller.ts:952` |
| Checked writes | `write`, `translate`, `draft`, `transaction`; policy is enforced inside the document | `src/host/types.ts:314`, `docs/architecture/architecture.md:79` |
| Stale-write protection | Snapshot tokens and `execute(command, expected)` | `src/host/types.ts:79`, `:405` |
| Undo grouping | One `transaction` per extension run | `src/host/types.ts:322` |
| Lazy loading | Workspace and controller are dynamic imports | `src/element.ts:91`, `src/index.ts:297` |
| Compression without a dependency | `deflate-raw` via `DecompressionStream` | `src/core/project.ts` (project format) |
| The standalone shell is just a host | `app/main.ts` passes options to the same element | `app/main.ts:134` |

Three conclusions follow.

1. **Do not expose `HostEditorController` to extensions.** It is a host contract: tokens,
   session ids, host keys, display sources and policy are host concepts (`docs/architecture/host-controller.md`).
   Freezing it as a public extension API would freeze host plumbing. Extensions need a
   smaller, purpose-built façade that reuses the same checked-write path internally.
2. **Synchronous hooks are the wrong shape for remote code.** `PassiveOverlay.render` and
   `ViewportInteraction.begin` run inside the frame loop and the pointer pipeline. A
   cross-frame RPC round trip there adds latency directly to drawing, which violates the
   33.3 ms input budget (`docs/performance/performance-budget.md`). This is the single
   biggest change from the obvious "extensions get tools and overlays" plan.
3. **The editor's own document, not a host session, is the right target.** A host session
   imposes host keys and policy; a standalone user's document has neither. The extension
   bridge should address `Workspace`/`Editor` directly and internally use the same
   `CelEdit` / `batch` machinery for undo.

## Constraints the plan must respect

- Static hosting on GitHub Pages: no server, no accounts, no dynamic headers, no
  secret-holding backend (`docs/project/releasing.md`, `PRODUCT.md`).
- No runtime dependencies; the editor chunk budget is 100 KiB gzip, first interaction
  122 KiB (`docs/performance/performance-budget.md`). Extensions must cost **zero bytes
  and zero requests** when none are installed.
- Strict CSP is a supported host configuration; the fallback path already needs
  `style-src 'unsafe-inline'` and `worker-src blob:` in some browsers
  (`docs/project/known-issues.md`). The extension runtime must not add an `eval`
  requirement to the editor realm.
- The library entry is side-effect free and SSR-safe (`src/index.ts:1`). Nothing here
  may break that.
- Hosts embed Pixiful in *their* pages. A host page must not silently gain the ability to
  run extensions the host did not ask for.
- MIT, no incompatible third-party code; extension authors keep their own licenses.

## Prior art, and what actually transfers

| System | How it runs untrusted code | What transfers | What does not |
|---|---|---|---|
| **Figma** | Two realms: a main sandbox without DOM/network, plus a UI iframe with DOM/network; `manifest.json` declares `networkAccess.allowedDomains`; messages cross a `postMessage` seam ([Figma engineering](https://www.figma.com/blog/how-we-built-the-figma-plugin-system)) | Separate the *capability* realm from the *UI* realm; declare network origins; treat the iframe as the security boundary | Figma builds a JS Realm with same-origin iframe tricks and native sandboxing; a web app cannot do that, and Figma's UI origin is `null`, so origin checks alone prove nothing ([Tony Gorb](https://tonygorb.com/stories/figma-plugin-sandbox)) |
| **VS Code Web Extensions** | Browser Web Worker, no Node APIs, single bundled file, no `importScripts` ([docs](https://code.visualstudio.com/api/extension-guides/web-extensions)) | Single-file bundle, no module graph at runtime, worker for compute | Workers have no DOM, so panels and dialogs cannot live there; desktop VS Code's extension host is explicitly *not* a sandbox for untrusted code ([analysis](https://safeguard.sh/resources/blog/vscode-extension-security-development-guide)) |
| **Aseprite** | Lua plugin API: `plugin:newCommand`, `plugin.preferences`, format handlers; some `io`/`os` calls prompt for permission ([API](https://aseprite.org/api/plugin)) | Manifest-ish packaging, command and format registration, per-plugin preferences | An in-process scripting language cannot isolate a hostile plugin; browser JS has no equivalent embeddable VM without shipping one |
| **WASM plugin runtimes (Extism, Wasmtime)** | Capability-based: no syscalls by default, memory limits, explicit host functions, manifest with allowed hosts/files and hashes ([Extism](https://extism.org/blog/announcing-extism)) | Deny-by-default capabilities, declared host calls, resource limits, pinned hashes | Overkill for v1: no UI, a second toolchain for authors, and the browser still needs a JS boundary for panels |
| **Chrome extensions (MV3)** | No remotely hosted code; one install-time permission prompt; updates are signed and silently auto-install ([MV3 analysis](https://safeguard.sh/resources/blog/chrome-extension-manifest-v3-security)) | Permission diff on update; self-contained bundles; hash pinning | The store review and signing infrastructure assumes an account system and a moderation team Pixiful does not have |
| **Excalidraw / tldraw** | Extensibility through the embeddable SDK, not a runtime marketplace; Excalidraw's ecosystem is libraries and host integrations ([comparison](https://whichtool.fyi/compare/excalidraw-vs-tldraw)) | A published API can be valuable without a store | tldraw's model is source-level customization and a commercial license; it does not answer "install a stranger's code" |

Security guidance common to all of them ([web.dev sandboxed iframes](https://web.dev/articles/sandboxed-iframes),
[iframe security](https://cellwall.io/en/resources/blog/iframe-security-best-practices)):

- Never combine `allow-scripts` with `allow-same-origin` for untrusted content.
- Validate both the sender and the message schema; `postMessage` data is untrusted input.
- Grant the minimum capabilities, as explicit tokens, not convenience flags.
- Do not let a compromised update reach users silently.

## Proposed architecture (v1)

### Package format

```
dither.pxext                 (zip; stored or deflate-raw entries)
  pixiful-extension.json     manifest
  main.js                    one self-contained ES module, no imports except the API
  README.md                  optional
  LICENSE                    optional
```

Manifest (validated as data, size-capped, unknown keys rejected or warned):

```json
{
  "id": "example.dither",
  "name": "Dither",
  "version": "1.2.0",
  "apiVersion": "0.1",
  "description": "Ordered dithering for the current selection or layer.",
  "author": "Example",
  "license": "MIT",
  "homepage": "https://example.com/dither",
  "entry": "main.js",
  "permissions": ["document:read", "document:write", "selection:read"],
  "contributes": {
    "commands": [
      { "id": "apply", "title": "Apply ordered dither", "menu": "extensions" }
    ]
  },
  "engines": { "pixiful": ">=0.4.0 <1.0.0" }
}
```

- **No runtime imports.** A single file keeps loading deterministic, install hashing
  meaningful, and mirrors what VS Code requires of web extensions.
- **No remote code after install.** The bundle is stored locally and executed from local
  bytes. This is the MV3 rule applied to a static host.
- **Zip is optional in Phase 0.** If a minimal reader is more risk than value, the first
  release can accept `manifest.json` + `main.js` selected together. `DecompressionStream`
  already exists in the codebase, so a stored/deflate reader is small, but it still needs
  bounds checks against zip bombs.
- **`.pxext` vs multiple files** is a packaging decision; the manifest is the constant.

### Runtime

```
standalone app (pixiful.app origin)
  └─ <iframe sandbox="allow-scripts" src="extension-frame.html">   ← opaque origin
        └─ extension bundle (stored bytes → module)
             ▲ MessagePort, versioned RPC
             ▼
       extension bridge (lazy chunk in the editor)
        ├─ permission check per call
        ├─ schema validation + limits
        └─ Workspace / Editor (checked writes, one undo step)
```

- **One frame per enabled extension**, created lazily when a command or panel is first
  used, destroyed when the document closes or the extension is disabled. No shared frame:
  one hostile extension must not be able to read another's messages.
- **`sandbox="allow-scripts"` only.** The frame is not same-origin, receives no
  `allow-same-origin`, and gets no access to cookies, `localStorage`, IndexedDB, the
  parent DOM or the editor's objects. It can still use the network if the platform allows
  it, so the frame document sets a `connect-src` policy from the manifest's declared
  origins; the parent also refuses `network` permission when the origin is not declared.
- **A dedicated `MessageChannel`**, created at bootstrap, with a per-frame nonce. The
  parent never accepts a message merely because `event.origin === "null"`; every frame's
  origin is `null`, which proves nothing (the Figma lesson above). Messages are
  `{ v, id, type, payload }`, validated against a closed schema; requests have timeouts;
  pixel buffers are `ArrayBuffer` transferables, never live views into document memory.
- **The editor realm never evaluates extension code.** No `new Function`, no `eval`, no
  same-origin script injection. This is what makes the CSP promise survivable.
- **Frame lifecycle is a resource limit.** A hung extension is killed, not waited on.
  UI notices say the extension stopped and how to disable it.
- **Host embeds default to no extensions.** A new option (`extensions: "none" | "installed"`,
  default `"none"`) decides. The standalone app opts in. The library never downloads the
  runtime chunk unless the option is set and a contribution exists.

### RPC API (v1 shape, deliberately small)

All calls are async. There are no callbacks from the editor into extension code during
input or rendering.

```ts
// Extension side
const pixiful = await connectPixiful();

pixiful.document.info();                  // size, layers, frames, title, dirty
pixiful.document.composite({ frame });    // { width, height, data: ArrayBuffer }  document:read
pixiful.document.cel({ layer, frame });   // RGBA + placement                 document:read
pixiful.document.palette();               // hex strings                      palette:read
pixiful.selection.mask();                 // mask + bounds                    selection:read

pixiful.document.apply(ops, { base });    // one undo step; `base` is the snapshot read
pixiful.ui.notice(text, tone?);
pixiful.storage.get(key) / set(key, value);  // namespaced, JSON, size-capped
```

- `document.apply` takes the snapshot token the extension read from. If the user edited
  meanwhile, the write is refused with a plain notice instead of clobbering work. The
  existing `execute(command, expected)` already implements this idea for hosts
  (`src/host/types.ts:405`).
- Ops are the existing `write` and `transaction` shapes, not arbitrary editor calls. An
  extension can replace pixels; it cannot call `undo`, change tools, open dialogs, or walk
  the DOM.
- The API is versioned (`apiVersion`), additive within a minor line, and documented in
  `docs/architecture/` before the first public extension. It is explicitly experimental
  (`0.x`) until the shapes stop moving.

### Permissions

| Permission | Grants | Default |
|---|---|---|
| `document:read` | info, composite, cel pixels | denied |
| `document:write` | `apply` with checked writes, one undo step | denied |
| `document:export` | render PNG/GIF/sheet through the existing exporter | denied |
| `selection:read` | the selection mask and bounds | denied |
| `palette:read` / `palette:write` | palette read; palette edits as one undo step | denied |
| `storage` | namespaced key/value JSON via the bridge (host-owned IndexedDB) | denied |
| `network:<origin>` | declared HTTPS origins the frame may contact | denied |
| `ui:panel` | one extension panel in a fixed region | denied |

- Permissions are shown in plain language before install, not as codes
  (`PRODUCT.md` principle 6).
- **Updates that add permissions require a fresh approval**, and the dialog shows the
  diff. Silent expansion is the main known supply-chain failure of browser extensions.
- An extension with `network` declares exact origins. Wildcards are rejected; localhost
  and plain `http:` require an explicit developer mode.
- Storage is namespaced by extension id **and** install source, so two bundles cannot
  read each other's keys by claiming the same id.

### Contribution points by phase

| Phase | Contributions | Why |
|---|---|---|
| 1 | Menu commands, notices, storage | Latency-insensitive, naturally snapshot-based, already has a host-side seam (`documentMenuItems`) |
| 2 | File formats, palette import/export, batch filters, a panel iframe | Pure data in/out; the panel is where a real UI belongs |
| 3 (conditional) | Interactive tools, live overlays | Requires a proven low-latency path; see the challenge below |

A command run is: load frame → request snapshot → extension computes → `apply` one
transaction labelled `"Dither"` → the existing history records one undo step.

### Install, storage and distribution

- **Install from a file** (no CORS, no network) or **from a pinned HTTPS URL**. Fetching a
  third-party bundle requires that host to send CORS headers; GitHub raw and jsDelivr do,
  many author sites do not. This is a support-cost fact, not a bug to design around.
- Bundles are stored in IndexedDB (the app already owns an IndexedDB pattern in
  `app/autosave.ts`) with: manifest, bytes, SHA-256, source URL, install date, granted
  permissions. Bytes are re-hashed on every start; a mismatch disables the extension.
- **No silent updates.** The user checks for a new version and approves it, including a
  permission diff. This is a deliberate departure from Chrome/Figma convenience to match
  a no-accounts static host.
- **No hosted marketplace in v1.** The honest options are: (a) file/URL install only;
  (b) a static curated index (`extensions/index.json` plus per-release hashes) that points
  at author-hosted bundles; (c) a full store, which needs accounts, moderation, takedowns
  and abuse handling. (a) ships first; (b) is a content and review commitment the owner
  must accept; (c) is out of scope until there is a reason to staff it.
- A curated index is **not a security guarantee**. Say "reviewed at this version, hash
  pinned", not "safe".
- **Offline:** an installed extension works offline because the bytes are local; only
  install and update need the network.

### Compatibility and support

- `apiVersion` is separate from the extension version and from Pixiful's version.
- The bridge refuses to load an extension built for a higher `apiVersion` and says why.
- Deprecations get one minor line of warning before removal; the API changelog is part of
  the public docs.
- Extensions are third-party software. The UI identifies them as such; Pixiful offers no
  warranty, and the README/legal notice says so.

## Security model

Assume the extension is hostile. The only real boundary is the browser's process/origin
sandbox; everything else is ergonomics.

| Threat | Mitigation | Residual risk |
|---|---|---|
| Read the user's autosave, other tabs, cookies, keys | Opaque-origin iframe; no storage APIs; no DOM/JS object sharing; explicit RPC only | Allowed `document:read` data can be exfiltrated if `network` is also granted |
| Escape into the editor | `allow-scripts` without `allow-same-origin`; no `eval` in the editor realm; no live object references; structured-clone data only | Browser sandbox 0-day; accept and patch |
| Hang or crash the editor | Separate frame, per-request timeouts, kill switch, no synchronous hooks | CPU/battery drain while the frame is alive; cap concurrency and show a stop control |
| Malicious update | No auto-update; hash pinning; permission diff; re-approval | A user can still approve a bad update |
| Bundle swapped after review | Re-hash stored bytes on start; index pins `sha256` per version | Author-hosted URL can change; the hash catches it |
| Message spoofing / cross-extension snooping | Per-frame `MessageChannel` + nonce; one frame per extension; closed message schema | A bug in the bridge; contract tests and fuzzing |
| Zip bomb / oversized input | Manifest and bundle size caps; entry count and decompressed-size caps; abort on exceed | Complexity in the reader; keep the format minimal |
| Phishing inside a panel | Panel is visibly third-party and cannot draw host chrome; no permission prompts inside extension UI | A convincing panel can still lie to the user |
| Extension impersonates another by id | Namespaced storage by id + source; show author and source at install | No accounts means no verified identity; do not imply one |
| Keyboard/shortcut capture | Extensions get no global shortcuts in v1; keys only while their panel is focused | Panel focus can still swallow keys, as any iframe does |

The threat model must be published with the feature. "Sandboxed" is a promise about
capabilities, not a claim that reviewed code is trustworthy.

## The review: how this plan was checked, and what changed

The plan was produced in four passes, and the fourth is the one that matters.

1. **Source audit.** Read the public entry, element, options, workspace option handling,
   host controller types and implementation, standalone app, archiving/session code, and
   the performance and known-issues docs. The goal was to find what already exists rather
   than invent a parallel subsystem.
2. **External evidence.** Compared Figma, VS Code web extensions, Aseprite, Chrome MV3,
   Extism/WASM runtimes, and the Excalidraw/tldraw ecosystem split, then read the browser
   sandbox guidance those systems rely on. Sources are linked above.
3. **Constraint check.** Mapped every mechanism back to this project's constraints:
   static Pages hosting, no accounts, no runtime dependencies, 100/122 KiB budgets, strict
   CSP, SSR-safe entry, host-isolation promise.
4. **Adversarial pass.** Argued against the plan as if reviewing someone else's work.
   The challenges below are the ones that changed it.

### Challenges that changed the design

- **"Give extensions the host tool and overlay API."** Rejected. Both hooks are
  synchronous inside the input and render loops (`src/host/types.ts:420`, `:433`). A frame
  round trip per pointer sample or per animation frame cannot meet the 33 ms input and
  4 ms composite budgets. V1 is snapshot/command based; interactive tools need a different
  latency path (worker/WASM or host-side primitives) and are a separate decision.
- **"Run extensions as same-origin ES modules and rely on Shadow DOM."** Rejected. Shadow
  DOM isolates CSS, not JavaScript; a same-origin module can read the autosave database,
  the host page and every editor object. The iframe is the boundary.
- **"Use `postMessage` and check `event.origin`."** Rejected as insufficient. Every
  sandboxed frame has origin `null`; the check passes for anyone. Use a private
  `MessagePort` established at bootstrap plus schema validation.
- **"Reuse `HostEditorController` as the extension API."** Rejected. It exposes host
  session semantics (tokens, host keys, display sources) that a standalone extension
  should never see, and it would freeze host plumbing as a public contract. Reuse the
  internals, publish a narrower façade.
- **"Auto-update from the index like a browser store."** Rejected. Without accounts,
  signing and review staff, auto-update is a supply-chain hole with extra steps. Manual
  updates with a permission diff cost convenience and buy honesty.
- **"Ship a marketplace with the runtime."** Rejected for v1. A store is moderation,
  abuse handling and legal work. A static index is the largest thing that can be
  supported without pretending otherwise.
- **"One global extension manager UI."** Challenged on product grounds: Pixiful is
  "fewer, better" and hides what the moment does not need (`PRODUCT.md` principles 1–2).
  Extensions therefore appear as a quiet submenu plus a single manager sheet, not a
  toolbar, badge or persistent panel.
- **"Extensions work the same in embeds and the app."** Rejected. A host page that embeds
  Pixiful must opt in; otherwise the library would execute user-installed code inside
  someone else's product. Default off in embeds, on in the standalone app.
- **"Apply whatever pixels the extension returns."** Rejected. Writes carry the snapshot
  token they were computed from, so a slow extension cannot overwrite edits made while it
  ran. The controller already models exactly this (`execute(command, expected)`).

### Challenges that remain open

- **Does the opaque-origin frame actually load a stored ES module in all three engines?**
  The bootstrap plan (served frame document + local bytes) needs a spike in Chromium,
  Firefox and WebKit. Fallbacks exist (evaluate a single bundled script with an internal
  module shim), but each fallback changes the CSP story. **Unverified until Phase 0.**
- **Can the frame be prevented from phoning home when the manifest declares no network?**
  A `connect-src` policy in the frame document is the plan, but GitHub Pages cannot set
  response headers; a meta CSP is the mechanism. Verify it, and verify that a determined
  extension cannot create a new frame of its own (the sandbox should block nested frames
  without `allow-same-origin`, but prove it). **Unverified.**
- **Is the API surface worth freezing at all?** A published extension API creates support
  and compatibility work forever. The falsification test is demand: if two real external
  authors do not build something useful in a preview, the feature is a hobby, not a
  product.
- **Do extensions belong in the PWA's offline story?** Bytes are local, so yes in
  principle; the update path (no service worker interaction, no stale-index confusion)
  needs design.
- **Naming.** "Extensions" (Aseprite, Chrome) is plainer than "plugins" (Figma) and fits
  "plain words". This is a product-naming decision, not a technical one.

## Phased plan and acceptance

| Phase | Work | Exit criteria |
|---|---|---|
| **0. Spike** | Opaque-origin frame bootstrap in three engines; MessagePort RPC; verify `<iframe sandbox>` behavior, meta CSP, blob/module loading, nested-frame blocking; measure runtime chunk | A test extension reads a composite, returns a pixel write, one undo step, zero requests when no extension is installed; findings recorded here |
| **1. Core** | Manifest + validator; install/uninstall/enable; hashed storage; bridge; permissions; menu commands; notices; manager sheet; third-party labeling | Commands work offline; a hostile fixture cannot reach storage/DOM; permission and size tests pass; `npm run size` shows no change with no extensions |
| **2. Data extensions** | Format handlers, palette import/export, batch filters, panel iframe, storage | Round-trip tests for a format; panel is keyboard reachable and labeled; document-change/undo cases covered |
| **3. Interactive (conditional)** | Tool and live-overlay contributions, only with a proven latency path | Pointer-to-pixel stays within budget with a tool active; otherwise this phase stays cancelled |
| **4. Distribution** | Static index, submission process, review checklist, takedown policy | Owner approves the moderation commitment; hashes are reproducible from a public build |

Testing for Phase 1: RPC contract tests (valid, malformed, oversized, replay), adversarial
fixtures (escape attempts, storage probing, message spoofing, zip bombs), an end-to-end
extension in three browsers, the size and no-network assertions, and an accessibility pass
on the manager sheet and panel. Run the existing suites, with `PE_TEST_PORT_BASE` set when
another checkout is testing (`AGENTS.md`).

## Decisions requested

1. **Lift the "plugins" exclusion** in `PRODUCT.md` for third-party extensions, and accept
   that the standalone app can run code the project did not write.
2. **Choose the v1 surface:** commands + formats only (recommended), or add panels in v1.
3. **Choose the distribution ceiling:** file/URL install (recommended), a curated static
   index, or a real store.
4. **Confirm the trust posture:** no accounts, no verified publisher identity, no silent
   updates, published threat model.
5. **Confirm embed behavior:** extensions default off in host embeds.
6. **Approve the API as experimental `0.x`** until two external extensions prove it.

## Non-goals (v1)

- A marketplace with accounts, payments, ratings or reviews.
- Native/desktop plugins, arbitrary filesystem access, or a Node-like runtime.
- Live collaborative extensions or sync.
- Extensions in embedded editors by default.
- Extensions that add drawing tools, filters or effects to the built-in UI without the
  sandbox and permission flow above.
- Automatic updates, telemetry, or any Pixiful-operated network service.

## Refs

Source: `src/types.ts:63`, `src/ui/workspace.ts:2863`, `src/host/types.ts:255`, `:314`,
`:405`, `:420`, `:433`, `src/host/controller.ts:874`, `:952`, `src/element.ts:91`,
`src/index.ts:297`, `src/core/project.ts`, `app/main.ts:134`, `app/autosave.ts`,
`docs/architecture/architecture.md:75`, `docs/architecture/host-controller.md`,
`docs/performance/performance-budget.md`, `docs/project/known-issues.md`,
`docs/project/releasing.md`, `PRODUCT.md:38`.

External: [Figma plugin system](https://www.figma.com/blog/how-we-built-the-figma-plugin-system),
[Figma UI sandbox limits](https://tonygorb.com/stories/figma-plugin-sandbox),
[VS Code web extensions](https://code.visualstudio.com/api/extension-guides/web-extensions),
[VS Code extension security](https://safeguard.sh/resources/blog/vscode-extension-security-development-guide),
[Aseprite plugin API](https://aseprite.org/api/plugin),
[Extism](https://extism.org/blog/announcing-extism),
[Chrome MV3 security](https://safeguard.sh/resources/blog/chrome-extension-manifest-v3-security),
[web.dev sandboxed iframes](https://web.dev/articles/sandboxed-iframes),
[iframe security practices](https://cellwall.io/en/resources/blog/iframe-security-best-practices),
[Excalidraw vs tldraw](https://whichtool.fyi/compare/excalidraw-vs-tldraw).
