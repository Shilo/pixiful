# ADR-0006: Tiny side-effect-free entry, explicit registration, host-owned persistence

Status: accepted, 2026-11-22

**Problem.** Hosts should pay nothing until they show the editor, and they own storage.

**Alternatives.** Auto-register on import vs explicit `definePixelEditor()`; one bundle vs dynamic import; built-in cloud/OAuth storage vs host callbacks; iframe + postMessage (Photopea model) vs in-page element.

**Evidence.** Engineering lead argued against import-time registration (SSR crashes, tag collisions). Integration tests confirm: the vanilla host loads no editor code until "Edit" is pressed; the entry is ≈2 KB gzip; the no-build static page works from the copied `dist/` folder. Competitor SDKs (Filerobot, TUI) bundle React/fabric up front; Photopea requires an iframe and a hosted service.

**Decision.**
- `@pixeldoll/editor` exports `definePixelEditor`, `createPixelEditor`, `editImage` and types; importing has no side effects and is SSR-safe. The engine + UI chunk loads on first connect.
- Persistence is the host's: `onSave(result)` / `save` event with `waitUntil(promise)`; rejection keeps the document dirty and shows the error. No accounts, no network calls by the editor.
- The standalone app is a host like any other (IndexedDB autosave + File System Access / download).

**Revisit when** a host needs CommonJS, an auto-registering convenience entry, or iframe isolation for untrusted pages.
