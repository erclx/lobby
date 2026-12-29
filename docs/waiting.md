---
title: Waiting numbers
description: What the yellow number counts, and how to get to the project that needs you
---

# Waiting numbers

A yellow number beside a project says how many Claude Code sessions need you there. It reads `9+` past nine, and pointing at the row gives the exact count. The Status Bar shows the total, such as `Lobby: 3 waiting`. When you fold the section, the total moves into its title.

## What counts as waiting

Lobby asks Claude Code which of its sessions wait, and counts what it answers.

| Claude Code                               | Counted |
| ----------------------------------------- | ------- |
| Asks for a permission                     | Yes     |
| Asks something in a question box          | Yes     |
| Runs in the background and needs you      | Yes     |
| Is working, has finished, or has failed   | No      |
| Ends its turn on a question in plain text | No      |

The last row is about sessions you run yourself, which Claude Code reports as idle then. A session in the background that asks the same way is counted.

A session counts toward the project whose folder it runs in. One in a Git worktree counts toward the main project, wherever that worktree is. A session outside every project on your list is in no number and not in the total.

## Go to the next one

Press `Alt+Shift+L`, or click the total in the Status Bar. Lobby goes to the next project down the list that waits, starts over at the top, and opens the project when it was closed.

When only the project you are in waits, the total is dimmed and a click on it does nothing.

## How soon a number changes

The window in front asks Claude Code every 3 seconds, and the others every 15. A window asks at once when you come to it. Nothing leaves your machine, and Lobby never reads a conversation or answers for you.

## When the numbers are off

Lobby shows no numbers when it does not know them, and says why above your projects. The list works all the same.

- **Claude Code was not found:** install it, or see [where Lobby looks](troubleshooting.md#numbers-are-missing-or-wrong)
- **Could not read your Claude sessions:** the Status Bar reads `Lobby: no counts`, and a click on it tries again. Lobby also tries again by itself.
