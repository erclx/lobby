---
description: Build the extension from VS Code's own parts, and keep its keys and rows inside what VS Code allows
paths:
  - 'src/**/*.ts'
  - 'package.json'
---

# VS Code API standards

## Building

- Read `canon/context/extension.md` before changing a row, a key, or a section. It lists what VS Code does not allow, and where to look up its API.
- Use a tree view, a Quick Pick, or a notification over a webview, and take a webview only when none of them fits.
- Leave out every proposed API, since VS Code says a published extension should not use one.
- Take each color from `ThemeColor` by its id, never a hex value.
- Push every listener, command, and view into `context.subscriptions`, so turning Lobby off leaves nothing running.

## Keys and commands

- Make every action a command with the category `Lobby`, so it reaches the Command Palette and can be given any key.
- Give a key without Ctrl or Alt a `when` naming the `lobby.list` view, or it fires while someone types in a file.
- List Lobby's keys late in `contributes.keybindings`, past the Vim extension's 63rd entry, and keep a window test that fails when Vim wins.
- Never read `TreeView.selection` to find the row a key acts on. Ask the list which row has the keyboard, and do nothing without an answer.
