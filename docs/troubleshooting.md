---
title: Troubleshooting
description: What to check when something does not work
---

# Troubleshooting

> [!NOTE]
> Lobby has no release yet. The parts below that are one line long get written with the features they cover.

## The section is not there

Whether it is installed on the right side, and how to bring back a hidden section.

## A project does not open

**Lobby has not heard from a project after 20 seconds** means no Lobby answered from its window.

- When the window never came, press **Try again**
- When the window is open, Lobby is turned off or still starting there. Look for Lobby in that window's Extensions view.

**The folder of a project was not found** means it was moved, renamed, or deleted. Press **Find the folder** to [point Lobby at the new one](projects.md#find-a-folder-that-moved).

## A key does nothing, or does something else

Another extension with the same key. For `Alt+L` in a terminal, see [Keys](keys.md#when-altl-does-nothing-in-a-terminal).

## Numbers are missing or wrong

Run the question Lobby asks in a terminal, on the same side as your projects:

```bash
claude agents --json --all
```

A session waits when its `state` is `blocked` or its `status` is `waiting`. Compare the `cwd` of each one with the folders on your list, since a session outside them is not counted.

- **The command prints an error:** Claude Code is too old for it, so update it
- **It prints a list, and Lobby reads `no counts`:** Claude Code changed its answer, so look for a newer Lobby
- **The command is not found:** install Claude Code, or add its folder to `PATH`

### Lobby does not find Claude Code

**Claude Code was not found** means no folder on the `PATH` of VS Code holds `claude`. VS Code reads `PATH` when it starts, so close every window and open it again after you install Claude Code. On Windows without WSL, Lobby also looks in `.local\bin` in your home folder.

### A number has no color, or none shows

VS Code can turn off numbers and colors in the Explorer, and Lobby's go with them. Turn on `explorer.decorations.badges` and `explorer.decorations.colors` in the settings.

## Report a problem

What to include in an issue.
