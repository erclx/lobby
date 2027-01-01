---
title: Groups
description: How the list file holds the order and the groups, why a row gets a new id after a fold elsewhere, and what a drop means
---

# Groups

## Overview

Owns the order of the projects and the named groups around them, from the two fields in the list file to folding and dragging. The file itself, its lock, and undo are in `canon/context/list.md`, and which row a key means is in `canon/context/keys.md`.

The file holds `groups`, a list in order of `{ "id", "name", "isFolded" }`, and a project's `group` is that id. `version` stays 1, since an older Lobby keeps both fields and shows a flat list.

### How rows come from the file

The rules are in `groups.ts` and know nothing of VS Code.

- `projects` is one list in one order. `arrange` turns it into rows, with the projects in no group first, and a project whose `group` is not there counts as in none.
- A group has the `contextValue` `group`, and its commands take `{ group: id }`. A project's row names its group too, so `isGroup` looks for a missing `folder`.
- Folding is saved outside undo, and undo leaves it alone. A removed group comes back open, since its projects were in sight.
- Going to a project in a folded group stops at the group, since VS Code would unfold it, in every window

### What a drop means

A project dropped on a group's name joins it at the top, and one dropped on a project takes that project's row. In the empty space below, it leaves its group. A group dropped on a project goes beside the group around it, and never into it.

## Gotchas

- VS Code never folds a row it has drawn, whatever it is told later. So `folds.ts` gives a group's row a new id when another window folded it, and keeps the id for a fold of this window.
- A new id takes the keyboard off that group in a window nobody was looking at, and the next key starts at the top
- Every group has the `resourceUri` its number needs, and an icon theme with folders draws one there, which the default has not. With an address on some groups alone, the rows stand out of line.
- While you drag, VS Code unfolds a group you stay on for half a second, which saves it as open
- In a section too short for its rows, the list scrolls under a dragged row, so a window test makes room first with `goToLongList`
