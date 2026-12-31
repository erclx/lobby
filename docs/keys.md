---
title: Keys
description: Every shortcut, and how to change one
---

# Keys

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

## Every key at a glance

Press `?` in the list, or the question mark on the title of the Lobby section. VS Code's Command Palette opens with each Lobby command and the key it has now. Type to search, and press `Enter` to run one.

A command you run from there acts on the project you are in. A key acts on the row the keyboard is on.

## Moving in the list

These work while the keyboard is on the list, and never while you type in a file or a box.

| Key          | Goes                                   |
| ------------ | -------------------------------------- |
| `j` and `k`  | Down and up, as the arrow keys do      |
| `gg` and `G` | To the first row and to the last       |
| `Esc`        | Back to your file or terminal          |
| `Alt+J`      | Back too, from anywhere in the section |

Type a number first to go further. `5j` goes down five rows, as `5` and the down arrow do, and `3G` goes to the third. The number shows beside the section's title until a key uses it, and `Esc`, `Home`, `End`, the page keys, or a click drops it.

`/` opens a box where you type a project's name and go to it. To filter the list itself, press `F3`, which is VS Code's own key for that.

## Acting on a row

Each of these acts on the row the keyboard is on, never on the one you clicked last.

| Key              | Does                                               |
| ---------------- | -------------------------------------------------- |
| `Enter` or `l`   | Goes to the project, or opens it when it is closed |
| `3` and `Enter`  | Goes to the project on the third row               |
| `dd` or `Delete` | Takes the project off the list                     |
| `i`              | Changes its icon                                   |

A number before `dd` changes nothing, so `3dd` takes off one project.

These act on the list as a whole:

| Key | Does                                            |
| --- | ----------------------------------------------- |
| `n` | Adds a project                                  |
| `u` | Undoes the last change                          |
| `=` | [Lines up your windows](windows.md), on Windows |

`Shift+F10` opens the right-click menu of the row, which is VS Code's own key. A Mac has no such key, so use the mouse there.

## Change a shortcut

1. Open **Keyboard Shortcuts** from VS Code's gear menu, or press `Ctrl+K Ctrl+S`.
2. Search for `lobby`, and double-click the key you want to change.
3. Press the new key, and then `Enter`.

A key changed this way works in the list alone, as the old one did. When you write one into `keybindings.json` yourself, keep both the `when` and the `args`:

```json
{
  "key": "x",
  "command": "lobby.takeItOffTheList",
  "when": "focusedView == lobby.list && listFocus && !inputFocus",
  "args": { "from": "list" }
}
```

Without the `when`, a plain letter would fire while you type in a file. Without the `args`, the command would take off the project you are in, not the row the keyboard is on.

**Close window** has no key, since a closed window cannot be undone. Give `lobby.closeTheWindow` one the same way.

### On a keyboard that is not English

`/`, `?`, and `=` sit on other keys there, such as `Shift+7` for `/` in Swedish. VS Code finds them on Linux by what the key types. On Windows they can end up on another key, so look in the `?` menu for the one you have, or change it.

## Beside the Vim extension

The Vim extension brings keys of its own for every list in VS Code, such as `j`, `gg`, `G`, and `/`. In the Lobby section, Lobby's keys win, so numbers and `/` work as on this page. Every other list keeps the Vim extension's keys, and so does your editor.
