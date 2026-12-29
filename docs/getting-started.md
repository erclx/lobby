---
title: Getting started
description: Install Lobby, find its section, and add your first projects
---

# Getting started

> [!NOTE]
> Lobby has no release yet. The part on installing gets written with it.

## Install it

From the VS Code Marketplace, from Open VSX, or from a file on a GitHub release.

On Windows, Lobby goes where your projects are.

- **With WSL:** install it from a window that is connected to WSL, and it runs inside WSL
- **Without WSL:** install it from any window, and it runs on Windows

If you do both, install it on each side. Each side then has [a list of its own](settings.md#where-your-list-is-kept).

## Find the section

Lobby is a section in the Explorer, the side bar page that shows your files. The first time it runs, it opens that section once and says so.

- Press `Alt+L` to go to it from anywhere, a terminal too
- Drag its title to move it higher, or onto another side bar

## Add your first projects

Press **Add this project** to add the folder you have open. For any other project, press `+` on the section's title.

1. Type part of the project's name.
2. Pick it from the box with `Enter`.

The box offers every folder with a `.git` in `~/repos`, up to three levels down. Pick **Browse for a folder** for anything else, or [search another folder](settings.md#settings).

The project opens in a window of its own. Every VS Code window shows the same list, so you add a project once.

## Switch between them

Click a project, or press `Enter` on it.

- An open project comes to the front, with its files and terminals as you left them
- A closed one opens in a new window, and its row shows a spinner until it is there

The keyboard goes back to your file or terminal, so you can type at once when you return. A row says whether its project is [here, closed, or opening](projects.md#what-a-row-says).
