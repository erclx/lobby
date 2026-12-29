---
description: Prove a visible change with window tests, pictures, and a film, and review its code
---

# Window review standards

## Proving a change

- Prove a change that shows on screen with the `vscode-window` skill, and look at it on `bun run dev` while building.
- Ask for the code review without new pictures or a film, and say so in the pull request.
- Take both once, when the change is next to merge: rebase, run `bun run screenshot`, commit what moved, then film. The UI review follows at that head.
- Run `canon:ui-checklist` and film a reel through `canon:pr-evidence` for it, with `bun run dev <situation>` running.
- Name the situation each checklist group opens on, and serve one page for each.
- Keep boxes to what localhost shows. Put the rest, such as going back to an open window, in the Testing part with the window test that proves it.

## Reviewing the code

- As the code reviewer, run the window tests the change touches, and look at the pictures they leave. CI's full run on the same commit stands for the rest.
- In that review, file no finding and write no waiver for missing pictures or a film, since both come at the final head.
- Look once more at the final head, and open every changed picture under `e2e/evidence/`.
- Say what the run showed and missed. Name changes needing a Mac window, which no pull request opens.
- At the final head, when `src/` changed and no picture moved, run `bun run screenshot` to confirm, then waive each uncaptured path with that reason.
- For a change nobody can film, write a `Waived reel` line there with the reason, or canon holds the pull request as `reel-unsettled`.
