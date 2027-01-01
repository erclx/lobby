---
title: Keys
description: Which row a key in the list acts on, how a typed number counts, why Lobby's keys win over the Vim extension, and what a shortcut has to pass
---

# Keys

## Overview

Owns the shortcuts, from their entries in `package.json` to the row each one acts on. The code sits in `src/list/`, per `canon/context/list.md`, and a person reads about them in `docs/keys.md`.

### The row a key acts on

VS Code names the selected row alone, never the one the keyboard is on. Lobby has VS Code toggle the selection of the keyboard's row, reads which row changed, and toggles it back, all within a few milliseconds.

- Rows are compared by `key`, which is a project's folder or a group's id, since drawing them again makes new objects
- When no row changed, or the selection did not come back as it was, the key does nothing
- A selected row reads as not selected from the moment Lobby has the rows drawn until VS Code is done. A key that folds or goes into a group waits for that, and any other then does nothing.
- Keys wait for each other, the arrow keys too, so a second `dd` asks once the first is done
- A click or a menu entry names its row by itself and asks nothing

### What a shortcut passes

A key in the list passes `{ "from": "list" }`, which makes its command mean the keyboard's row. The same command from the Command Palette means the project in front. VS Code keeps what a key passes when a person changes it in the shortcut list.

`lobby.typingNumber` is true while a number is being typed, for a `when` of your own.

### A click that lost its row

VS Code forgets every row while it draws them again, for a few milliseconds. A click on a menu or an icon in that moment reaches Lobby without its row, and must never mean the project in front.

- Such a click passes an empty argument, and the Command Palette and a key of your own pass none. `registerCommand` tells the two apart by their number.
- Each command under `view/item/context` in `package.json` then does nothing and says so, so a new one is covered from the start
- A button beside the title passes an empty argument too, whenever no row has the keyboard, and runs as always

### `Enter` and `l` on a group

Both carry `lobby.goToTheProject`. `Enter` folds and unfolds a group as a click does, and `l` passes `"unfold": true`, which only unfolds.

### Who gets a key

An extension's key weighs 400 plus its place in that extension's own list, and the highest wins. The Vim extension's last list key is its 63rd, and it has 75 in all. The 76 entries without a key in `package.json` put Lobby's list keys behind that, and VS Code leaves them out of the shortcut list.

## Gotchas

- A shortcut with no `when` works everywhere, so a plain letter would fire while typing in a file
- VS Code holds back the first run of each command, and a second key then overtakes it, so `registerCommand` in `src/list/command.ts` runs each one empty at the start
- `list.focusDown` with a number stays put when that goes past the end, so Lobby moves row by row
- Of two keys for one command, a menu shows the last in `package.json`, unless the `when` of the other alone holds there
- `Ctrl+F` in a list opens the find box of an open file, and the list's own filter is `F3` or `Ctrl+Alt+F`
