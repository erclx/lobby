---
title: List
description: The list file every window shares, how a save takes the lock, LOBBY_HOME for a test copy, undo, and the search for projects
---

# List

## Overview

Owns the list of projects, from the file it is saved in to the rows in the Explorer. The rules and the file know nothing of VS Code, so any program can use them. The order and the groups are in `canon/context/groups.md`, the keys in `canon/context/keys.md`, and the words on a row in `canon/context/windows.md`.

The list sits in `~/.config/lobby/list.json`, or under `XDG_CONFIG_HOME` when that is set. `LOBBY_HOME` names another folder and wins over both, which is how a test copy stays away from the real list. Windows and WSL on one machine have a home folder each, so each keeps its own list.

## Layout

### `src/list/`

Holds the rules, the file, the search, and the parts VS Code draws. A rule is a plain function that takes the list and returns the new one with a sentence for the person, and the VS Code parts hold no rule of their own.

- A save takes the lock, reads the file again, runs one rule, and swaps the file in one step, so no save builds on an old copy
- Fields and kinds of undo a Lobby does not know stay in the file. A higher `version` makes the list read-only, so raise it only when an older Lobby would do damage.
- Undo sits in the file with the last 20 changes, and works on the list as it is now, so what another window did since stays. `undo.ts` knows every kind of change, so a new one goes there.
- The first run is the one that makes the file, so deleting the file brings the welcome back

### `src/list/watch.ts`

Tells a window that another one changed something, for the list and for the open windows alike.

- When a folder cannot be watched, such as when Linux has no watcher left, it looks every second instead
- Two changes in a row can leave a folder with the same time, so a look at the open windows compares names
- Some folders take a watcher and send no events, so a window also reads the file when it comes to the front
- Reads of the list can overtake each other, so wait for `view.refresh()` before you look at `view.rows`. It settles once the rows are at least as new as the call, even when a newer read took its place.
- Drawing the rows takes away the hover text one shows or is about to show, so Lobby draws them only when something changed. Whatever changes a row's word has to draw it itself.

### `src/list/icon.ts`

Holds the icons and colors Lobby offers, and turns what the file holds into what a row shows.

- A project's `icon` is `{ "name": "rocket", "color": "blue" }` or `{ "dark": "<path>", "light": "<path>" }`, and the color can be left out. The words are Lobby's own, in `icon.ts`.
- An image stays where it is, and Lobby saves its path. A missing one shows the plain icon and keeps the choice, and so does an icon this Lobby does not know.
- VS Code draws an icon's color on a row and never in a Quick Pick, so the box of colors shows words alone
- VS Code has no call that lists its icons, so Lobby offers 40. A window test fails when one stops drawing.

### `src/list/fixtures/`

Holds a small program the tests start several times over, since only separate programs can prove the lock.

## Gotchas

- Only the holder of `list.lock.next` may replace a dead lock, and it looks at the lock again first. Without that second look, two programs both take over and saves are lost.
- Two rows can lead to one folder, through a link or a drive spelled `c:` and `C:`. `realFolder` decides whether a folder is listed, and a row's exact path which row to take off, put back, or change.
- Windows refuses to replace or remove a file another program has open, so a save tries each step again for a second, and the last for five. A lock it cannot take for that reason counts as held.
- VS Code draws no rows at all when two share an id, so a path written twice by hand shows once
- `lobby.searchFolder` has the scope `machine`, so a project's own settings cannot steer the search
