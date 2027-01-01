---
title: Window tests
description: How a change is tested and photographed in a real VS Code window, and where the pictures are kept
---

# Window tests

## Overview

Owns the tests that drive a real VS Code. `bun run test:window` packages the extension, installs that package into a VS Code with settings of its own, and presses keys in it. On Linux it runs on hidden screens, so no window opens over your work. It runs on macOS and Windows too, where the windows open on your screen.

The first run downloads VS Code, about 350 MB, into `~/.cache/vscode-test`. Later runs take a few seconds a test.

## Layout

### `e2e/`

Holds the specs, one per part of the product.

### `e2e/capture/`

Holds the screenshot script and its cases. A test says whether something works, and a picture shows whether it looks right. `bun run screenshot` brings a window to each case's state and takes the side bar in dark and light.

Each part of the product has its own file under `cases/`, listed in `screenshot.ts`. A change that adds a state adds its case, which names the situation it starts from.

### `e2e/evidence/`

Holds the pictures `bun run screenshot` writes, named `<part>/<case>--<theme>.png`. They are committed, so a pull request shows what changed on screen, and `canon pr evidence` sets the old and new side by side. `[painted]` in `canon/config/app.toml` names the code that can move them, so canon asks for new pictures when that code changes.

### `e2e/support/`

Holds what every way of opening Lobby shares, the localhost page included. A spec takes its window from `window.ts`, which can open a second one, and sets the theme, the situation, whether VS Code trusts the folder, whether the Vim extension is there, and a file to start in with `test.use`.

- `vscode.ts` pins the versions of VS Code and the Vim extension, so a new release never breaks a run by surprise
- `window.ts` sets `USERPROFILE` to the made-up home, since Windows ignores `HOME`, and takes that folder by its true name, since Windows can give a short one such as `RUNNER~1`
- `onTop` in `window.ts` starts VS Code with Lobby above the files, by writing the order of the sections into VS Code's own `state.vscdb` first. The pictures take it, all but `section/folded`, which shows what a new user finds. The other tests keep Lobby at the bottom.
- `screen.ts` gives each part of a run its hidden screen on Linux, and stops the run when there is none
- `situation.ts` names what the list can show, and builds the made-up home folder for it. A feature adds its own there and to the picker in `.vscode/tasks.json`, which a test compares.

### `test-results/`

Holds what a run leaves, and git ignores it. Each test gets a folder with its pictures and a clip of the whole run, and the next run replaces them.

## Gotchas

- `xvfb-run` has to be installed on Linux.
- Save a list the way Lobby does, by swapping in a finished file. Lobby can read one that is written in place while it is still half there.
- VS Code's folder picker writes its start folder over a path typed too soon, so `pickPath` waits until it lists that folder
- Take the committed pictures on Linux or WSL, since fonts differ between systems and every picture would change.

### Side by side

Two tests on one screen take the keyboard from each other, so `playwright.config.ts` runs them side by side only where each part has a screen of its own.

- On Linux a run splits into at most four parts, each on a hidden screen of its own
- One machine holds one hidden screen for each eight cores, over every session's runs together. A part waits for a free place, which is a lock on a file in `~/.cache/lobby-screens`.
- Linux gives each user 128 file watchers by default, and a VS Code takes about 10. Ten at once leave Lobby with none, and it then hears of a change up to a second late.
- macOS and Windows have one screen for everybody, and GitHub's machines have few cores. A run has one part there, and more machines share the work.
- On WSL, `Xvfb -displayfd` fails because `/tmp/.X11-unix` is read-only, and VS Code also reaches the desktop through Wayland until both of its variables are set

### Playwright and VS Code

VS Code is an Electron app, which Playwright drives in ways a web page never meets.

- Playwright reads a badge only through its `::after` content, since VS Code draws the number in CSS.
- A picture of one element lets go of the pointer, so a state that needs hovering is gone from it. Use the keyboard to reach that state.
- Playwright calls its support for Electron apps experimental, so a new version of it can change how a window starts.
- VS Code keeps its secrets in memory here. The made-up home has no keychain, and macOS would cover the window to ask about it, so no key would reach Lobby.
- VS Code's own variables, such as `VSCODE_*`, tie a new window to the one the test ran from. The fixture drops them.

### Before VS Code is ready

A window looks ready while VS Code is still reading files, so a key can land early and be lost for good. Wait for what the key needs, since a longer wait after it changes nothing.

- The key that opens a terminal leaves the keyboard where it was while VS Code still looks for the machine's shells, so a test clicks into the terminal too
- A file takes the keyboard when it opens, even from a terminal opened after it
- In VS Code's first start on a Mac, a window asked to the front can stay behind, so each part there starts VS Code once before its tests
- In VS Code's own file picker, the button goes up a folder until the folder of the typed path is listed
