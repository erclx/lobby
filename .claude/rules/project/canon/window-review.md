---
description: Prove and review a visible change in a real VS Code window, in place of canon's browser review and reel
---

# Window review standards

## Proving a change

- Prove a change that shows on screen with the `vscode-window` skill, and commit the pictures `bun run screenshot` moves.
- Run no `canon:ui-checklist`, `canon:review-ui`, or reel, since they open a browser and a posted checklist would hold the pull request. Revisit when canon can drive an app outside a browser.

## Reviewing one

- As the reviewer, run `bun run test:window` at the pull request's head yourself, and open every changed picture under `e2e/evidence/`.
- When the change shows on screen, run `bun run dev` at that head and click through it with `canon browser`.
- Say in the review what you saw in the window and on the page, and what the run did not cover, such as macOS.
- When `src/` changed and no picture moved, run `bun run screenshot` to confirm it, then waive each path canon lists as uncaptured with that reason.
