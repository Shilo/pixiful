# Task management rationale and limits

Open work lives on the public [Pixiful board](https://github.com/users/Shilo/projects/9), which is also the roadmap. It replaced
`docs/project/todo.md` on 2026-12-03; that file's ranked items became the board's first cards, in the same order. The
operating rules live in [AGENTS.md, Tasks](../../AGENTS.md#tasks); authorization troubleshooting lives in
[GitHub CLI authorization workflow](github-cli-workflow.md).

The board, its CLI ([scripts/board.mjs](../../scripts/board.mjs)) and these rules are adapted from
[PixelDoll](https://github.com/Shilo/PixelDoll) (`app/scripts/board.mjs`, its AGENTS.md Tasks section and
`docs/task-management.md`), where the policy was challenged in 52 simulated scenarios before adoption. Keep the two
CLIs in step when either gains a fix. Pixiful's differences: the CLI runs from the repository root, and the markers are
`Blocked`, `Needs decision` and `Needs device` (PixelDoll's `Paid` marker has no counterpart here, because Pixiful
spends nothing; real-device and assistive-technology checks are what agents cannot do alone).

## Board setup

| Part | Value |
|---|---|
| Project | `Shilo` user project 9, public, linked to `Shilo/pixiful` |
| Status | Ready (approved, top is next), Progress, Done, Later (deferred) |
| Origin | `AI`, set by `board.mjs add`, so agent-created cards are told apart from the maintainer's |
| Views | Roadmap (board layout, view 3), showing Title, Status and Origin; the link the CLI prints. The API can create a view with chosen fields but cannot edit one, so a view missing a field is replaced, not fixed. |
| Cards | Draft issues. GitHub Issues stay for user reports; an issue can still be added to the board from GitHub. |

## Why the policy uses requested outcomes

Tracking every explicitly requested project change, including tiny fixes, provides a consistent record without an
ambiguous threshold for "significant" work. It deliberately accepts the extra board operations and completed cards.
One card represents an independent outcome; follow-ups and delegated implementation steps stay with that outcome.

Existing cards are matched by scope so differently worded requests do not generate duplicates. A matching card
does not expand the user's request: scope approval, prerequisite approval and another session's ownership are
separate concerns. Routine maintenance applies to the selected work; priorities and unrelated backlog cleanup
remain under the maintainer's control.

Whole-card completion preserves the meaning of Done. A completed slice of a larger card leaves its remaining scope
intact and returns that work to Ready or deferred Later. Requested work still awaiting checks or review remains
unfinished. Incomplete original delivery and a later regression have separate histories: the former reopens its
original card, while the latter gets a linked card.

## Accepted tool limits

| Limit | Consequence |
|---|---|
| Concurrent sessions have no atomic claim or recorded owner. Duplicate-title checking is not atomic and does not detect equivalent scopes with different titles. | Match and status rechecks reduce races but cannot eliminate them. Active overlapping work needs a handoff; dropping a duplicate card remains a maintainer decision. |
| Archived listings expose titles, IDs and markers, but the CLI cannot show archived bodies or restore cards. | A likely match needs manual restoration before its scope can be inspected. Tracking waits; independently authorized file work may continue. |
| Card creation, status assignment and Origin metadata assignment are separate mutations. | A failed add may leave a draft with no status, or a Ready card whose Origin update failed. Reconciliation uses the actual card state before retrying; the CLI cannot inspect or repair Origin metadata. |
| GitHub access or a status update can fail independently of implementation. | File delivery and board synchronization can finish separately. Pending tracking stays visible in the agent's report; an outage supplies no authority to choose unseen backlog work or bypass a known blocker. |
| GitHub's API can create project views but not edit or delete them. | View layout, visible fields and column order are changed by hand on GitHub. |

Repeated duplicate cards, ownership conflicts or lost synchronization would justify revisiting the tooling.
