# Pixiful

Full of pixels, not tools. A high-performance, minimalistic pixel art editor for the browser: draw and animate with just the controls you need, or embed it in any web app as a web component.

Pixiful is a free, open-source (MIT), client-only TypeScript library and standalone app with no runtime dependencies, published to npm as `pixiful` by each release and hosted at https://pixiful.app/. PixelDoll (https://github.com/Shilo/PixelDoll) is a separate first-party host app that embeds it through the host controller; keep its integration working.

## Docs

- Product and design: PRODUCT.md, DESIGN.md, docs/design/design-principles.md
- Architecture and public API: docs/architecture/
- Accepted limits: docs/project/known-issues.md
- Releases and installs: docs/project/releasing.md
- Localization: docs/project/localizing-code.md. Edit only the `en.json` of a catalog (src/locales, src/locales/ai, app/locales); after a change run `npx whisper-i18n todo`, translate what it lists with the `whisper-translate` skill in node_modules/whisper-i18n/skills/ and src/locales/TRANSLATING.md, and `npx whisper-i18n apply <file>`. `npm run check:locales` must pass.
- Before changing rendering, the UI update path or startup loading, or claiming a speedup: docs/performance/working-rules.md

## Tasks

- Tasks are draft cards on the public [Pixiful board](https://github.com/users/Shilo/projects/9), which is also the roadmap; there is no TODO file, and GitHub Issues are for user reports. Write each card for the maintainer and agents alike: a short imperative title, then one to three short lines on what and why (technical terms are fine; details belong in the Refs), then "Refs: <paths or links>"; no progress logs.
- Statuses: Ready (approved; top is next), Progress, Done, Later (deferred). Dropped cards are archived. The user orders cards by dragging; list prints board order and new cards land at the bottom.
- A body's first line may be "Blocked:", "Needs decision:" or "Needs device:" (real hardware or assistive technology an agent cannot run); list shows it. Add the marker whenever it applies.
- From the repo root: node scripts/board.mjs list [status|archived] | show <card> | add <title> [--body b] [--status s] | move <card> <status> | edit <card> [--title t] [--body b] | archive <card>. A card is its ID or a unique part of its title. Single-quote bodies; \n is a newline; --body replaces the whole body.
- When adding a task, link the generated board card directly in the reply.
- Reuse saved GitHub CLI authorization; follow docs/project/github-cli-workflow.md for the active session's execution policy before requesting login or new scopes.
- Tracking: every explicit request to change the project authorizes tracking, including tiny fixes; use one card per independent outcome and keep follow-ups on it. No cards for discussion, incidental findings, task steps or delegated work. New tracking-only cards go to Later.
- Matching: before edits, check list and list archived and inspect likely active matches by scope; reuse a matching unfinished card, or recheck before adding Ready. Ask before choosing or adding if scope remains ambiguous. Keep its scope, Refs and markers accurate without dropping unrequested remaining work. For likely archived matches, ask for restoration to inspect scope; defer adding until resolved.
- Authorization: a direct request authorizes only its requested scope on a matching Ready/Later card; prerequisite approvals remain separate. Resume another session's Progress only on explicit continuation; coordinate a handoff if another agent is active. A question or "maybe" is not approval.
- Broad execution requests ("work on pending tasks", "do everything") cover only unmarked Ready cards, from the top, one at a time; list the marked ones you skipped. Leave Later, Progress and unrelated cards alone.
- "What's next?": report Progress cards, then recommend the top eligible Ready card; move nothing.
- Starting: show the card, read its Refs, recheck status, then move it to Progress before edits. Resolve blockers and obtain missing approval for required installs, accounts, devices or decisions before dependent work; mark unmet prerequisites and keep or return to Ready. Reuse approval already given.
- Completion: move to Done only when the entire card is complete, the checks in Commands pass and no requested review remains. Otherwise record "Left: …" as the body's last line and keep Progress; if only unrequested scope remains, return to Ready, or Later if that remainder was deferred. Remove Left once complete.
- History: reopen Done only for incomplete original delivery; later regressions or new outcomes get a new linked card.
- Delegating: the coordinating agent manages the card; sub-agents use it without creating cards or changing its status.
- Tracking failures: if board access fails or restoration is pending, report the pending tracking and continue only independently authorized file work. Recheck the board before reconciling or retrying uncertain mutations; never claim unsynchronized updates succeeded.
- Archiving: only when the user drops a card or asks to clear Done.
- Rationale and accepted CLI limits: docs/project/task-management.md.

## Commands

- Checks: npm run typecheck and npm test; end-to-end tests need npm run build:app first, and npm run size needs npm run build:lib. README.md lists every suite. Skip them all for docs-only changes.
- Give each concurrent Playwright run a free `PE_TEST_PORT_BASE` and its own results directory. Pass `--output <dir>` to Playwright. When running in the same checkout, use a reporter such as `--reporter=list` to avoid sharing the default HTML report directory.
- Live PixelLab tests (`npm run test:live`) spend real credit and read `PIXELLAB_API_KEY_AGENT_DEV` from the git-ignored repo-root `.env`, the same name and file PixelDoll and pixellab-gallery use. Never open, print, log, screenshot or commit the key or `.env`; any helper that needs the key resolves it through `test/live/agent-key.ts`.
- Reproduce CI-only failures against the production build with CI's operating system, Node, and Playwright browser versions when available. Match the failing test and use the logs to narrow the cause. Keep geometry and timing assertions tied to the behavior they cover.

## Deployment

- Keep work local until publication is separately authorized. After an authorized push to `main`, follow CI for the exact pushed commit and address failures before publishing more changes.
- When a Pages deployment is expected, confirm it succeeded, verify the expected version in a fresh browser session, and exercise the affected workflow on the live site. Report local checks, CI, and live verification separately. See [Releasing Pixiful](docs/project/releasing.md#verifying-a-push-to-main).

## Rules

- Search for existing logic before adding a helper or duplicating behavior. Fix the root cause where callers share it and preserve the behavior of unaffected callers.
- Decide how to verify a behavior change before editing. Reproduce bugs first and use the smallest existing check that proves the fix, or add a focused regression test if needed. Keep assertions that cover intended behavior. If a test's assumption is wrong, correct it and explain why.
- Use American English.
- Follow the Git Conventional Commits standard for every commit.
- Never revert, stash, reformat or commit changes you did not make; the owner and other agents work in this tree.
- Report what you verified, what failed and what you skipped; never claim a check you did not run.
