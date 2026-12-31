---
title: Extension
description: What runs inside VS Code, what the lobby command is, and the VS Code limits both meet
---

# Extension

## Overview

Owns the code that ships, being the extension VS Code loads and the `lobby` command beside it. Both are built into one package, so they are always the same version. The extension runs where the project is, in WSL or on Windows itself, since the repositories and Claude Code are there.

### Where to look up the VS Code API

Look in this order, since the first answers for the exact version Lobby builds against.

1. `node_modules/@types/vscode/index.d.ts` holds every type and function with its own explanation. Search it for the name, such as `interface TreeView`.
2. VS Code's [guides](https://code.visualstudio.com/api.md) open as plain text with `.md` at the end of the address.
3. VS Code's [source](https://github.com/microsoft/vscode) at the installed version's tag answers what neither says, such as which extension wins a key.

The guides also cover how a part should look and behave, from the [UX overview](https://code.visualstudio.com/api/ux-guidelines/overview.md) on.

What the docs leave open gets tried in a real window, and what that shows goes under Gotchas below, or in `canon/context/keys.md` for a shortcut.

### VS Code's own names

The code and every message use these.

- **View:** one section in a side bar, such as Lobby, Outline, or Timeline
- **Explorer:** the side bar page holding the files, and Lobby
- **Label, description, badge:** a row's name, its dimmed text, and its number
- **Inline actions:** the icons on the row under the pointer
- **Notification:** the message at the bottom right

## Layout

### `src/`

Holds `extension.ts`, which VS Code loads, and which puts the parts together. The list itself sits in `src/list/`, per `canon/context/list.md`.

### `src/cli/`

Holds the `lobby` command. `main.ts` reads the arguments and prints, and `run.ts` decides the answer with no VS Code and no output, so a test calls it directly.

### `assets/`

Holds the logo. `icon.png` is the picture the stores show, and they refuse an SVG there.

## Gotchas

- In a folder nobody has trusted, VS Code turns an extension off unless its `package.json` says it works there. Lobby says so.
- A new section always starts folded, at the bottom of the Explorer.
- A badge holds two characters, and a selected row loses its tint while the list has focus.
- A folded section hides its description, so a count has to go in the title.
- VS Code saves the height of a section per project, so it differs between windows.
