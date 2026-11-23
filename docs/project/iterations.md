# Improvement iterations

The owner's instruction (2026-11-22): after iteration 2, keep running full iterations with a **new full team** each time, telling them the goals, having every member run `/impeccable`, challenge everything, research online, and improve design and functionality, until no practical improvements remain. The app must work visually and functionally on all resolutions, aspect ratios, orientations and devices.

## Protocol (every iteration)

1. **Goals.** The orchestrator writes the iteration's goals in `docs/iterations/iteration-N/goals.md`.
2. **Phase A: fresh team, in parallel, read-only on `src/`.** Each member runs `/impeccable` (critique, audit, or the command that fits the role), researches online, exercises the built app in real browsers, and writes ranked findings to `docs/iterations/iteration-N/<role>.md`. Each finding is marked **MUST** (a defect, or a clear gap against the goals) or **NICE** (an improvement whose value must be argued).

   | Role | Agent | Focus |
   |---|---|---|
   | Design director | Claude (fresh subagent) | Apple-grade visual and interaction quality, first run, discoverability, motion, states |
   | Engineering challenger | Codex GPT Sol 6.2 (fresh session) | Functional bugs found by exercising the app, code quality, performance, the API for embedding hosts |
   | Research and red team | DeepSeek 4.1 Flash (fresh session) | What artists and integrators need (online research, competitors, forums), what to cut |
   | QA and devices | Claude (fresh subagent) | Every resolution, aspect ratio, orientation, input type (mouse, touch, pen, keyboard) and assistive technology |

3. **Phase B: triage and debate.** The orchestrator merges the findings. Conflicting recommendations are settled by the evidence, and the decision is recorded in `docs/iterations/iteration-N/decisions.md`. Every MUST gets fixed or rejected with a reason. NICE items are adopted only when they fit "simplicity first".
4. **Phase C: build.** The orchestrator implements, adding regression tests for every defect fixed.
5. **Phase D: verify.** The full suite must pass: typecheck, unit, e2e (three engines), accessibility (axe), the device matrix (21 profiles × three engines), clean-install integration and performance. The Impeccable finish reviewer and a Codex verification pass then review the result.
6. **Cap (owner, 2026-11-22): stop after iteration 5**, even if improvements remain; anything left after iteration 5 is recorded as known issues and future work.
7. **Stop rule (before the cap).** Iterations continue while Phase A produces any MUST, or any NICE the team judges practical and worth its complexity. The loop ends when a fresh team finds nothing practical left. That conclusion is recorded with the team's evidence.

## Log

| Iteration | Team | Outcome |
|---|---|---|
| 1 | Opus (lead), Codex, DeepSeek | Engine, UI, library, tests. The owner rejected the visual design. |
| 2 | Opus (lead), Codex (challenger), Claude researcher, Impeccable finish reviewer | "Studio" redesign, which the owner approved. Followed by 11 MUST fixes from Codex, 8 finish-review fixes and the device matrix. |
| 3 | Fresh team: Claude design director, Codex engineering challenger, DeepSeek research and red team, Claude QA and devices (plus Impeccable documenter findings) | 50 MUST items triaged (`iteration-3/decisions.md`) and built. Data safety: document-scoped save and recovery, and exports that never place a pending paste. A measured adaptive layout for every device class. A GIF worker, a memory budget, keyboard drawing, mirror drawing, typed API errors, dialog focus trapping, a first-run cue and forced-colours support. The device matrix grew to 26 profiles, each run in base, panels and rotation states. Known flake: WebKit foldable rotation fails occasionally under full parallel load and passes in isolation. |
| 4 | Fresh team: Claude design director, Codex engineering challenger, DeepSeek research and red team, Claude QA and devices | 44 MUST items triaged (`iteration-4/decisions.md`). Built:<br>• Recovery-safe save, cancellable export, pixel-perfect with mirror, palm rejection and a playback cache.<br>• A validated embed API with typed errors, and keyboard selection.<br>• Transparency lock, a compact layout that collapses instead of wrapping, one "on" style and a pixel-snapped checkerboard.<br>• Announcements, touch help and 44 px dialog targets.<br>The WebKit rotation flake was root-caused: a blank frame after every resize. The device suite now runs with no retries: 234/234. |
| 5 (final) | Fresh team: Claude design director, Codex engineering challenger, DeepSeek research and red team, Claude QA and devices | 33 MUST items triaged (`iteration-5/decisions.md`). Built:<br>• Committed-only snapshots, recovery identity through reloads, a save context per save, Escape that always cancels an export, setters gated on the initial load, typed pointer ownership and the pen eraser end.<br>• Strict-CSP support (constructable stylesheet, no `unsafe-inline`), `chrome="minimal"` with tool options, a live `name` attribute.<br>• Short hosts and the 280×280 embed: a measured Layers sheet and a single-tool dock; menus clear of the rail; the first-run cue at every size; a phone colour sheet that leaves the art visible; an unsaved badge on phones; opacity at every size.<br>• Blank New frame plus Duplicate frame, Custom export to 64× that never misreports, clearer labels, menu and sheet polish, more announcements.<br>Device matrix 261/261 at retries 0. **The loop stopped here at the owner's cap**; what remains is in [known issues](known-issues.md). |
