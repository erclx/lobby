---
description: Prove and review a visible change with window tests, a checklist, a UI reviewer, and a film
---

# Window review standards

## Proving a change

- Prove a change that shows on screen with the `vscode-window` skill, and commit the pictures `bun run screenshot` moves.
- Run `canon:ui-checklist` and film a reel through `canon:pr-evidence` for it, with `bun run dev <situation>` running.
- Name the situation each checklist group opens on, and serve one page for each.
- Keep boxes to what localhost shows. Put the rest, such as going back to an open window, in the Testing part with the window test that proves it.

## Filming it

- Film from a fresh server, since the list keeps earlier changes.
- Wait about 9 seconds before the first step, and keep `"push": false`.
- Film on your own machine and never in CI, since Microsoft's license allows no hosting.
- Show made-up projects alone in any film, picture, or page.

## Driving the page

- As the UI reviewer, run `canon:review-ui` on localhost each time. A film settles no box.
- Drive a page once, top to bottom. The builder restarts it before each pass, and pushes nothing during one.
- Count what VS Code draws as a reading and never a finding, such as its `html` tag, a section's header, and the size of the `+`.

## Reviewing the code

- As the code reviewer, run `bun run test:window` at the head yourself, and open every changed picture under `e2e/evidence/`.
- Say what the run showed and missed. Name changes needing a Mac window, which no pull request opens.
- When `src/` changed and no picture moved, run `bun run screenshot` to confirm, then waive each uncaptured path with that reason.
- For a change nobody can film, write a `Waived reel` line with the reason, or canon holds the pull request as `reel-unsettled`.
