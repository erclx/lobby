---
title: Keys
description: Every shortcut, and how to change one
---

# Keys

> [!NOTE]
> Lobby has no release yet. The parts below that are one line long get written with the features they cover.

## Getting to the list and back

`Alt+L` puts the keyboard on the project you are in, from a file or a terminal. `Enter` goes to the project the keyboard is on. When you came from a terminal, `Enter` on the project you are in takes you back to it.

`Alt+Shift+L` goes to the next project where Claude Code waits, from anywhere. [Waiting numbers](waiting.md#go-to-the-next-one) says which one that is.

### When `Alt+L` does nothing in a terminal

VS Code sends most keys in a terminal to the shell. Lobby asks for an exception for both keys, but a `terminal.integrated.commandsToSkipShell` list of your own replaces it. Add Lobby to your list in `settings.json`:

```json
"terminal.integrated.commandsToSkipShell": [
  "lobby.focusTheList",
  "lobby.goToNextWaiting"
]
```

## Moving in the list

Down and up, first and last, counts, and search.

## Acting on a row

Go, reorder, remove, undo, and the rest.

## Change a shortcut

VS Code’s own shortcut list, and why a plain letter needs a condition.

## Beside the Vim extension

Which keys both want, and who gets them.
