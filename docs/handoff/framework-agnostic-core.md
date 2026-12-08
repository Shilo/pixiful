# Handoff: make Whisper framework-agnostic

Status: **proposal and handoff for review only. Do not start implementation until the owner approves it.** The orchestrating agent must read, challenge, research and revise this document before treating any part as a decision.

The most important part is the usage model: the same library has to serve an unrelated Svelte app, a Svelte host app and Pixiful as an embedded raw TypeScript/JavaScript app. The design must be tested across all three, not only in the library's own fixtures.

## Read this first

Read the current `README.md`, `PRODUCT.md`, `AGENTS.md`, `llms.txt`, `index.svelte.js`, `index.d.ts`, tests, size and benchmark scripts, and the three consuming projects before changing anything.

The library's stated priorities, in order:

1. Simplicity.
2. Runtime speed.
3. Bundle size.
4. As little network traffic as possible.

The product promise:

- About 1.8 kB gzipped in a typical app.
- No dependencies beyond the host framework.
- One signal read and one property lookup per translation.
- Lazy locale chunks.
- No build step of its own.
- Plain JSON catalogs.
- Interpolation, plurals, `Intl` formatting, fallback, typed keys and locale tooling.

This refactor is structural. Keep the promise. Minor correctness fixes are allowed when review proves they are needed. Anything larger needs a demonstrated user problem.

## Engineering standards for the whole refactor

"Best practices" here means concrete, current standards, not novelty. They apply to the core, every adapter, the locale editor, the example, the CLI and every consumer migration.

- **Current stable tooling.** Use the latest stable TypeScript, Vite, Svelte 5, React, Vue and Solid releases supported by the project. Do not pin an old version out of habit. If a newer release is incompatible, record why before staying behind.
- **Type safety.** Strict TypeScript where the project already uses it. No new `any`, no unchecked casts in public code. Hand-written declarations must match the runtime. Type tests must cover every public entry.
- **Small public API.** Add a method, option or export only for a demonstrated user problem. Prefer the platform (`Intl`, dynamic `import()`, `subscribe`) over new code. No speculative features.
- **No unnecessary dependencies.** The core stays dependency-free. A wrapper may import only its own framework. The editor keeps its existing small dependency set.
- **Tests first, behavior always.** Every behavior change gets a test. Bugs get a reproduction first. Run the smallest existing check that proves the change, then the full gate. Never claim a check that was not run.
- **Performance and size are requirements.** Measure the core, each adapter and the editor. Keep the library's lookup cost and bundle size close to today. Raise a budget only deliberately, with evidence.
- **Accessibility is part of correctness.** Labels, keyboard operation, focus management, live regions, `lang`/`dir`, reduced motion and touch targets. This applies to the editor and to Pixiful's embedded UI.
- **Security and host isolation.** No `eval`, no `new Function`, no extension or translation HTML injected with `innerHTML`, no page globals, no document-level language changes from an embedded library, no network calls the app did not ask for.
- **Correct framework idioms.** Svelte code uses runes and current Svelte 5 patterns, not Svelte 4 habits. React uses current hooks and cleanup. Vue uses current composition API and scope disposal. Solid uses signals and `onCleanup`. Plain TypeScript uses clear modules, explicit state and small DOM helpers.
- **No duplication.** Search for existing logic before adding a helper. Fix shared causes at the shared point. Keep one source of truth for locale state.
- **Readable code.** Follow the existing naming, file layout and comment style. Comments explain why, not what. Remove dead code and old paths rather than leaving compatibility shims.
- **Commit hygiene.** Conventional Commits, one logical change per commit, no build output, no unrelated working-tree files. Keep documentation, changelog, skills and examples in step with code.
- **Review before merge.** A reviewer who did not write the change checks it. An objection closes with a fix or evidence, not silence. The orchestrator makes the final call.

## Goal

Turn the entire library into:

- A **framework-agnostic core** at the package root.
- Thin adapters for the most common reactive UI frameworks.
- The same translation behavior and quality as today.
- A small core bundle and small adapters.
- App-owned policy for detection, storage, page language and host embedding.
- A structure that supports standalone apps, embedded editors, Svelte, React, Vue and Solid without bundling unused adapters.

The companion locale editor stays on Svelte 5 and Vite. It must not use SvelteKit, but it does not need a framework-free rewrite. Keep its Svelte toolchain on the latest stable releases and verify the editor still builds and behaves after the library split. The current product and the "Declaration Form" visual world stay. Use `/impeccable` only if a visual change is requested.

The name and repository stay `svelte-whisper` for now. The owner will rename later. Do not rename anything in this task. Do not add compatibility aliases for the old Svelte-only import path; the owner controls all consumers.

## Usage model

| Product | Local path | How it uses Whisper | What it needs |
|---|---|---|---|
| `rg-backpack-planner` | `C:\Programming_Files\Shilocity\rg-backpack-planner` | An unrelated Svelte app | Svelte adapter; current API, legacy stores, detection, persistence and page language |
| `PixelDoll` | `C:\Programming_Files\Shilocity\PixelLab\PixelDoll` | A Svelte host app that embeds Pixiful | Svelte adapter; its own language state, picker and storage; passes the chosen locale into Pixiful |
| `Pixiful` | `C:\Programming_Files\Shilocity\pixiful` | The embedded editor and its standalone app | Raw TypeScript/JavaScript core only; no Svelte, React, Vue or Solid runtime |
| `svelte-whisper` | `C:\Programming_Files\Shilocity\svelte-whisper` | The library itself | Framework-agnostic root core plus explicit adapters |

```text
rg-backpack-planner ── Svelte adapter ──┐
                                        ├── same core, separate instances
PixelDoll ── Svelte adapter ────────────┤
   └── embeds Pixiful ── core ──────────┘
```

### Host and embedded case

PixelDoll and Pixiful will both contain Whisper code, but they must not share language state:

- PixelDoll owns its language picker, `pixeldoll.locale`, detection and its own `<html lang>`.
- Pixiful owns an independent core instance for each editor. It reads the host locale. In the embedded case it must not read or write `pixiful.locale`, must not change the host page's `<html lang>`, and must not show a second picker.
- PixelDoll passes its active locale to Pixiful explicitly. A host language change reaches every embedded editor through the Pixiful API/event, not through a module-level global.
- Pixiful's standalone app may use the same core with its own detection, persistence and picker. That is a different instance and a different policy from the embedded case.
- The core must never have a default module-level locale. A Svelte adapter may keep a default instance for simple Svelte apps, but Pixiful must import only the core and create its own.
- If the host bundle and the Pixiful editor chunk each contain a copy of the core, they are separate instances and may even be different versions. That is acceptable only if locale ids, catalog shape and API remain compatible. Test the host and embedded pair together.
- Do not let Pixiful's bundle import the Svelte adapter or its default instance. A core-only build must contain no Svelte code, no `$state`, no DOM policy and no framework imports.

### What Pixiful must do with raw TypeScript/JavaScript

- `import { createWhisper } from 'svelte-whisper'` with no Svelte compiler and no framework runtime.
- Create one instance per editor; pass loaders; call `t`, `setLocale`, `subscribe`; drop the instance when the editor unmounts.
- Use the same JSON catalogs and CLI as the Svelte apps.
- Run its own standalone policy without the library taking over the page.
- Build with Vite/TypeScript and ship only the core bytes it imports.

## Companion editors

There are two different editors in this picture. Do not confuse them with the library.

### svelte-whisper's locale editor

- It is already **plain Vite + Svelte 5, without SvelteKit**. There is no router, no SSR, no server and no SvelteKit dependency.
- The `.svelte-kit/` and `build/` folders that appeared in this checkout were stale artifacts from an older state. They are deleted and ignored in `editor/.gitignore`.
- Keep it on Svelte 5. Do not rewrite it in plain TypeScript.
- Use Svelte 5 runes throughout. Keep `compilerOptions.runes: true`; do not introduce legacy `export let`, `$:`, `$$props`, `$$restProps`, `on:` directives, `<slot>` or `createEventDispatcher`.
- Prefer `$state`, `$derived`, `$derived.by`, `$effect`, `$props` and `$bindable` over stores and manual subscriptions. Use snippets and `{@render}` instead of slots. Use keyed `{#each}` where identity matters. Keep effects for side effects, not for values that should be derived. Clean up listeners and timers in effect teardown.
- Use TypeScript in components and plain modules where it adds safety. Follow current Svelte 5 documentation and accessibility best practices rather than older Svelte 4 patterns.
- Update its Svelte toolchain to the latest stable releases: `svelte`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `vite` and `typescript`, unless a newer release is knowingly incompatible. Run `svelte-check` and the editor build after the update.
- It remains a Svelte consumer of the library. After the library split, its imports must point at `svelte-whisper/svelte`, and its typed-key augmentation must still work.
- Keep the product behavior and the "Declaration Form" visual world in `DESIGN.md`. No redesign. Use `/impeccable` only if the owner asks for a visual change.
- Keep it small, fast and lazy. Do not add dependencies without a measured reason.

### Pixiful's editor

- Pixiful is already raw TypeScript/JavaScript with no Svelte, no SvelteKit and no reactive framework. It is the embedded web component and the standalone app.
- It is the reason the core must be usable without a framework.
- It is unrelated to the locale editor's Svelte toolchain.
- Do not redesign or rewrite Pixiful's UI as part of the Whisper refactor.

## Non-goals

- No rename of the package, repository, CLI, editor or product.
- No backward compatibility, deprecation shims or old import aliases.
- No server-side rendering, hydration or per-request locale work.
- No framework version ranges or peer-dependency policy.
- No full Pixiful localization in this task. That is a separate board card.
- No rewrite of the locale editor. It stays on Svelte 5 and Vite, with runes mode and no legacy syntax.
- No SvelteKit in the locale editor.
- No Pixiful UI rewrite.
- No new message format, ICU parser, compiler or runtime dependency.
- No marketplace, network service or hosted API.
- No `svelte/store` dependency. If legacy Svelte components are supported, the adapter implements the store contract by hand.
- No silent policy in the core: no `localStorage`, `document.documentElement.lang` or `navigator` reads.

## What framework-agnostic means

The core knows about messages, locales, loaders, plurals, `Intl`, missing keys and subscriptions. It does not know about:

- Svelte, React, Vue, Solid or any framework.
- The DOM, `<html>` or `<iframe>`.
- `localStorage`, `sessionStorage`, cookies or IndexedDB.
- `navigator.languages` or browser detection.
- A host page's `lang`, `dir`, theme or CSS.
- A specific app's storage key or picker.
- A singleton that every import shares.

The core exposes a factory. Every app or editor creates its own instance. That is required for embedded editors, not for SSR.

```js
const whisper = createWhisper({
  fallback: 'en',
  loaders: { fr: () => import('./fr.json') },
  onMissing(entry) {},
});

whisper.t('key');
await whisper.setLocale('fr');
whisper.getLocale();
whisper.subscribe(() => render());
```

The exact API is a design decision. Challenge it. Keep it small.

## Policy belongs to the app

| Policy | Owner |
|---|---|
| Browser detection | App. Core may expose a pure matcher that accepts a language list. |
| Remembered choice | App. Core never touches storage. |
| Page `<html lang>` / `dir` | App. Svelte adapter may offer it for standalone apps; Pixiful sets only its own shadow container. |
| Language picker | App. Pixiful and PixelDoll own their pickers. |
| Default/initial locale | App, passed to the core. |
| Missing-key overlay | Development adapter, not core. |
| Locale loading | App supplies loaders. A zero-config fetch helper is acceptable only if explicit or isolated. |

No app should have to fight the library for control of its page.

## Adapters in scope

"The most popular reactive languages" is interpreted as:

- Svelte 5.
- React.
- Vue 3.
- Solid.

Do not build Angular, Preact, Lit or others in this task. The core's `subscribe` API should make them possible later without changing the package structure. Challenge this list if evidence says otherwise.

Each adapter must:

- Import the core.
- Wrap its subscription in that framework's reactivity.
- Expose the same translation and formatting semantics.
- Be a separate entry that is never imported by the core or another adapter.
- Be small enough to justify itself.
- Have tests that prove update-on-locale-change.
- Add no global instance unless the framework's idiom requires it. For React, Vue and Solid, prefer an explicit instance or provider.
- Keep legacy Svelte store forms because they are current functionality, not merely backward compatibility. Verify with rg-backpack-planner.

The Svelte adapter must preserve the current public behavior: `t`, `getLocale`, `setLocale`, `getLocales`, `localeName`, formatters, `init`, `registerLoader`, `addDictionary`, `loadLocale`, `resetLocale`, `detectLocale`, the `locale` store and the `$t`/`$format...` forms. If review decides some are compatibility-only and can go, name them and prove no owner project needs them.

## Package shape

Root is the core. Adapters are explicit subpaths.

```text
svelte-whisper/
  index.js              core
  index.d.ts
  dev-overlay.js        development only, imported by the Svelte adapter
  svelte/
    index.svelte.js
    index.d.ts
  react/
    index.js
    index.d.ts
  vue/
    index.js
    index.d.ts
  solid/
    index.js
    index.d.ts
  bin/                  CLI, framework-agnostic
  skills/               agent skills, updated to the new paths
  test/
  type-tests/
```

Suggested exports:

```json
"exports": {
  ".": { "types": "./index.d.ts", "default": "./index.js" },
  "./svelte": { "types": "./svelte/index.d.ts", "svelte": "./svelte/index.svelte.js", "default": "./svelte/index.svelte.js" },
  "./react": { "types": "./react/index.d.ts", "default": "./react/index.js" },
  "./vue": { "types": "./vue/index.d.ts", "default": "./vue/index.js" },
  "./solid": { "types": "./solid/index.d.ts", "default": "./solid/index.js" },
  "./package.json": "./package.json"
}
```

Rules:

- No root barrel that re-exports adapters.
- No adapter imports another adapter.
- `sideEffects: false`.
- No `peerDependencies` for the MVP. The app already has its framework. A core-only install must not install any framework.
- Test a real core-only install and build to prove Svelte, React, Vue and Solid are absent from the graph.
- Test each adapter import in a real small app or fixture.
- Keep no build step. Ship source. The consumer's bundler compiles its adapter.
- Keep the CLI and editor working with the package name unchanged.

## TypeScript and typed keys

- The `Register` augmentation must continue to type `WhisperKey`.
- It should live in the core types so every adapter sees the same registered dictionary.
- Existing `declare module 'svelte-whisper'` augmentation should keep working for core and Svelte adapter users.
- Verify typed keys for core, Svelte, React, Vue and Solid.
- Keep the untyped fallback: without a registered dictionary, `WhisperKey` is `string`.
- No generated types. No build step.

## Reactive bridge design

The core stores plain data and a version counter. `subscribe(run)` calls `run` now and after every locale or dictionary change. It returns an unsubscribe function.

- Svelte: one `$state` signal in the adapter. Read the signal inside wrapped functions so the Svelte compiler and its minifier keep the dependency. Keep the production minifier test.
- React: `useSyncExternalStore` or the smallest equivalent. No provider is required if an instance is passed explicitly.
- Vue: `shallowRef`/`customRef` or the smallest equivalent, with cleanup on scope dispose.
- Solid: `createSignal` plus `onCleanup`, returning the read function.

Challenge these choices. The wrapper must not copy the core's state or create a second source of truth. One instance is authoritative.

## Core API questions to answer

- Factory name and shape: `createWhisper(options)` returning an object, or a class?
- How are dictionaries and loaders added: constructor options, methods, or both?
- Is `init` part of the core, or only the Svelte adapter's policy layer?
- Does the core expose `resetLocale`?
- How does detection work without `navigator`: `detectLocale(languages)` on the instance, a pure function, or an app helper?
- How does the zero-config `fetch('locales/<id>.json')` behavior survive? Core option, browser helper, or Svelte-only?
- How does the dev overlay subscribe to missing keys without polluting the core?
- How does `localeName` stay available? It is stateless and can be a core export.
- How does `destroy()` or `dispose()` work? Is it needed for embedded editors and tests?
- What happens to in-flight locale loads when a newer switch wins or an instance is disposed?
- Can two instances share a loader or dictionary without sharing state?
- Does `t()` remain a single property lookup after the split?
- Does `setLocale` remain synchronous when the dictionary is already loaded?

## Svelte-specific questions

- The core no longer sets `<html lang>`/`dir`. The Svelte adapter should preserve current behavior for standalone apps. Is that an adapter option, a separate helper, or the app's job? Keep PixelDoll and rg-backpack-planner behavior intact.
- The Svelte adapter currently uses module state. Keep that convenience for Svelte apps, but let tests and unusual apps create an instance.
- Legacy components need stores. If kept, they must remain zero-cost for apps that do not import them, as `/* @__PURE__ */` does today.
- The dev overlay imports only in Vite dev mode. Keep it out of production and out of the core.
- The minifier-before-Svelte-plugin issue in Vite 5 and 6.0 must stay covered.
- Svelte 5.0 through newest must keep working, even though the package declares no version range. Test the current dev dependency and, if cheap, the earliest supported release.

## React, Vue and Solid questions

- Is a provider necessary, or is an explicit instance argument simpler and smaller?
- How does an app read the active locale and re-render without wrapping every string in a hook?
- How does the adapter expose `t` without breaking memoization?
- How is cleanup handled when a component unmounts?
- How does the wrapper avoid a dependency on a specific framework version?
- Are type definitions usable without the framework's types installed? They are only loaded when the adapter is imported.

## Consumer migrations

These are not optional examples. They are the three real uses the design must satisfy.

### rg-backpack-planner — unrelated Svelte app

Local path: `C:\Programming_Files\Shilocity\rg-backpack-planner`

- It uses `t`, `locale`, `$t`, `$locale`, `formatNumber`, `formatPercent`, `detectLocale`, `resetLocale`, `init` and `registerLoader`.
- Change runtime imports to `svelte-whisper/svelte`.
- Keep the typed-key augmentation pointing at the core package (`declare module 'svelte-whisper'`), unless review proves a better shared location.
- Update any code that relied on the package setting `<html lang>`.
- Preserve its storage key (`prefixKey("locale")`) and detection order.
- Run `npm run check`, `npm test` and `npm run build`. If it cannot be run, say so explicitly; do not claim verification.

### PixelDoll — Svelte host app that embeds Pixiful

Local path: `C:\Programming_Files\Shilocity\PixelLab\PixelDoll`

- Change runtime imports to `svelte-whisper/svelte`.
- Keep its own `pixeldoll.locale`, detection, picker and startup wait.
- Keep setting its own `<html lang>` if the adapter no longer does it by default. Verify the document language.
- Add or confirm the path that passes PixelDoll's active locale into the embedded Pixiful editor.
- When PixelDoll changes language, the embedded editor changes with it; Pixiful's own picker and persistence are off.
- Do not change PixelDoll's localization behavior.
- Run its checks and browser tests, including a language switch with Pixiful embedded.

### Pixiful — embedded raw TypeScript/JavaScript app

Local path: `C:\Programming_Files\Shilocity\pixiful`

- This task does not localize Pixiful and does not build its UI catalogs; that is the separate localization card.
- It must be able to import the root core from raw TypeScript/JavaScript, with no Svelte compiler and no framework runtime.
- Add the dependency and a minimal import/build proof only if the owner wants Pixiful wired during this task. Otherwise prove it with an equivalent plain fixture and record that Pixiful itself was not changed.
- It must create its own core instance for each editor and must never import the Svelte adapter or its default instance.
- Embedded: the host locale wins; Pixiful changes only its own shadow container's `lang`.
- Standalone: Pixiful owns detection, `pixiful.locale` and the picker.
- The follow-up Pixiful localization card will supply the catalogs and UI integration.

### Host + embedded integration

- Test PixelDoll and Pixiful together: host language -> Pixiful locale, host language switch -> editor switch, host `<html lang>` unchanged by Pixiful, no second picker, no `pixiful.locale` written in the embedded case.
- Test two Pixiful editors in one page with different locales if the host can do that.
- Test the core-only bundle from Pixiful's build: no Svelte adapter, no `$state`, no framework package.
- If host and editor bundles contain different core copies or versions, verify locale ids, catalog shape and API still work together.

## Testing and release gate

Every behavior change needs a test. The library keeps module-level state today, so tests load fresh copies; preserve isolation per instance.

Required:

- Core unit tests: translation, plurals, placeholders, fallback, lazy loaders, missing keys, subscribe, setLocale races, dispose, two instances, no DOM/storage access.
- Svelte adapter tests: reactivity in runes and legacy components, stores, `init` policy, detection, persistence, dev overlay gating, minifier behavior.
- React adapter tests: subscription, locale change re-render, unmount cleanup, typed keys.
- Vue adapter tests: same.
- Solid adapter tests: same.
- Type tests for every entry, typed and untyped.
- Size tests for core-only, each adapter, and the all-exports worst case. Update the budget deliberately.
- Benchmark tests: core lookup, interpolation, plural and formatting stay close to today. Published claims must come from `npm run bench`.
- Core-only install/build test: no framework packages in the bundle.
- Consumer builds: svelte-whisper example, editor, rg-backpack-planner, PixelDoll, and a raw TypeScript/JavaScript core fixture equivalent to Pixiful's use.
- Locale editor: stays on Svelte 5, no SvelteKit, latest stable Svelte/Vite toolchain, runes mode enforced, `svelte-check` and build green, typed-key augmentation working, no legacy Svelte syntax.
- Host + embedded integration: a PixelDoll-like Svelte host with a Pixiful-like core consumer, sharing locale ids but not state.
- Live local testing: run the example and editor in a browser; run PixelDoll and the raw core fixture; switch locales, reload, fail a loader, check missing keys, check `<html lang>`, check no unused adapter or framework requests, and test the host/embedded pair. Use a free `PE_TEST_PORT_BASE` for Pixiful Playwright runs if they are run.
- `npm run check` green.
- `git status` clean except explicitly ignored build artifacts.

If a test cannot run, report it as not verified. Never claim a check that was not run.

## Commit plan

Use Conventional Commits. Suggested sequence:

1. `docs: add framework-agnostic refactor handoff`
2. `refactor: extract framework-agnostic whisper core`
3. `feat(svelte): add Svelte adapter for the core`
4. `feat(react): add React adapter`
5. `feat(vue): add Vue adapter`
6. `feat(solid): add Solid adapter`
7. `test: cover core and adapters`
8. `docs: update install, API and typed keys for the split`
9. `refactor(example): use the Svelte adapter`
10. `chore: update size and benchmark budgets`
11. `chore(editor): update the Svelte and Vite toolchain`
12. `refactor(editor): use the Svelte adapter and current runes patterns`
13. `test(editor): verify the editor after the library split`
14. `docs(editor): update build and development docs`

Commit only your own changes. Do not commit build output, `.svelte-kit`, `editor/build` or unrelated working-tree files.

## Orchestration

The orchestrator is responsible for:

- Reading and challenging this document.
- Researching the current code, the three consumer projects and the locale editor.
- Updating the locale editor to the current Svelte toolchain and runes patterns, then verifying it against the split library.
- Applying the engineering standards above to every change, not only the library core.
- Assigning review and implementation to Opus 5.5 (medium effort) and DeepSeek 4.1 Flash (low effort) where useful.
- Keeping the work small, evidence-based and committed regularly.
- Resolving disagreements with compiles, tests, bundle inspection or browser runs, never by vote.
- Running the full gate and fixing issues until green.
- Reporting what was verified, what failed and what was not verified.

Reviewers must not approve by silence. An objection closes only with a fix or evidence. The orchestrator owns the final decision and the commits.

## Questions the review must answer

- Is the core split necessary, or can the library stay one file with an adapter subpath?
- Is a factory per app actually needed, or is a singleton safe? What breaks in an embedded editor?
- Which current behaviors are core, and which are Svelte adapter policy?
- Is keeping legacy `$t`/`$locale` required functionality or removable compatibility?
- Does removing `documentElement.lang` from the core break PixelDoll or rg-backpack-planner?
- Can the package stay under the size budget, or what must be cut?
- Does the root export accidentally pull in adapters?
- Do React, Vue and Solid adapters earn their bytes? If one is too large or awkward, drop it and say why.
- Is the one-package/no-peer layout actually safe for a core-only install?
- Is a rename-free package with subpaths confusing enough to justify renaming now? The owner said later, so keep the name.
- Does the CLI, editor, skills and typed-key augmentation still work?
- Is this still the same product: tiny, fast, lazy and simple?
- Does the host + embedded pair work with separate core instances and separate catalogs?
- Can Pixiful build and run the core with raw TypeScript/JavaScript and no framework?
- Is the locale editor on the latest stable Svelte 5 and Vite toolchain, with `compilerOptions.runes: true` and no legacy Svelte syntax?
- Does the editor still preserve the "Declaration Form" product and visual world, all grid states, review flow, keyboard and screen-reader support, mobile layout and CSP?
- Does the editor stay as small and fast as before? Measure it.
- Did every part of the refactor follow the engineering standards: types, tests, size, performance, accessibility, security and current framework idioms?

## References

- README: `README.md`
- Product: `PRODUCT.md`
- Working rules: `AGENTS.md`
- Current runtime: `index.svelte.js`
- Current types: `index.d.ts`
- Tests: `test/`, `type-tests/`
- Size and benchmark: `scripts/size.js`, `scripts/bench.js`
- CLI: `bin/svelte-whisper.js`
- Editor and example: `editor/`, `example/`
- Consumers: https://github.com/Shilo/rg-backpack-planner, https://github.com/Shilo/PixelDoll, https://github.com/Shilo/pixiful
- Pixiful localization plan: `C:\Programming_Files\Shilocity\pixiful\docs\project\locale-support.md`
