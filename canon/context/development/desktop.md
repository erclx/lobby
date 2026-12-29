---
title: Desktop
description: What bun run try opens, how the copy keeps apart from your own VS Code on Windows, macOS, and Linux, and what stops it from starting
---

# Desktop

## Overview

Owns `bun run try`, which opens Lobby in a separate VS Code on your desktop with made-up projects. It shows what a browser cannot, such as moving between two windows. It takes the name of a situation, such as `bun run try projects`, and shares the situations with `bun run dev`.

Closing its last window or pressing `Ctrl+C` ends it and removes its folders. On macOS, quit that VS Code instead, since it stays open with no window. To try a pull request, run it in a worktree of that branch.

## Layout

### `scripts/try/`

Holds the Windows side, since VS Code runs there and Lobby runs in WSL. It starts the VS Code installed on Windows, while macOS and Linux start the version the window tests download.

- The copy gets its own settings, extensions, and Windows home. VS Code keeps recent projects and trusted folders in that home, even for a copy with its own settings.
- WSL resets `HOME`, so nothing passed from Windows can set it. The command copies the WSL extension and adds one line to `scripts/wslServer.sh` in the copy.
- That line sets `HOME`, `LOBBY_HOME`, `PATH`, and the server folder, so a terminal in the copy sees the made-up home too
- Your own WSL server is copied, about 540 MB for a second or so. When its version differs from VS Code's, the copy downloads the right one.
- Both folders of one copy share a random name, and the command ends only programs whose command line holds it

## Gotchas

- When a new WSL extension has no `COMMIT=$1` line in its start script, the command starts nothing and names the file. Without its own line, the copy would use your own server folder.
- The copy keeps its secrets in memory, since its made-up home has no keychain and macOS would cover the window to ask about it
- Updates are off in the copy, since an updated WSL extension would lose the added line
- A hard kill of the script itself, `scripts/try.ts`, skips the clearing up. Close the window, then remove the `lobby-try-` folders from the temporary folders of Windows and WSL.
