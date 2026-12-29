---
name: vscode-window
description: Tests a Lobby change in a real VS Code window with keys and the mouse, and leaves pictures and a clip as proof. Use when a change shows on screen, or when asked to "test it in VS Code", "show me the real window", or "record a clip". Do NOT use for list rules with nothing on screen, which a unit test covers.
---

# VS Code window

A change that reads right in the code can still act wrong in VS Code, such as a key acting on the row clicked last. This drives the packaged extension the way a person would, and keeps what it saw.

## Steps

1. Name what a person should see or be able to do after the change, in one sentence. That sentence is the test's name.
2. For a change new to you, run `bun run dev` and click around the page it prints with `canon browser`, to see what to prove.
   - A person tries what a browser cannot show, such as going back to an open project, with `bun run try` on their desktop.
3. Write the test in the `e2e/` spec for that part of the product, importing `test` from `e2e/support/window.ts`. It hands over a VS Code window with Lobby installed.
4. Act with `window.keyboard` and `window.mouse`, and find a row by its role and name.
5. Assert what changed on screen, then take a picture into `testInfo.outputPath()`.
6. Run it with `bun run test:window -- --grep "<the test's name>"`. On Linux it runs hidden, and waits by itself while other sessions hold every screen.
7. Open the pictures and look at them. A passing test does not say the row looks right.
8. Break the change on purpose, see the test fail, and put it back.
9. Add a case to `e2e/capture/cases/` for each new state.
10. Once the change is next to merge, rebase, run `bun run screenshot`, and commit the pictures that moved.

## Handing over

Give the person the proof along with the result.

- Show one picture in dark and one in light, and the clip only for what the localhost film cannot show, such as going back to an open window
- Name what the run did not cover, such as two windows switching on Windows. A run on Linux covers no Mac window, which CI tests after the merge.
- Leave the committed pictures to `canon:pr-evidence`, which compares old and new on the pull request and posts a short film of the localhost page

## Rules

- Never point the window at the person's own VS Code settings, extensions, or projects
- Use made-up project names such as `alpha` and `bravo`, since the pictures can end up public
- Read a waiting number through the `::after` content of its row, since VS Code draws it in CSS
- Test beside the Vim extension when the change touches a key
