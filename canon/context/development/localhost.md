---
title: Localhost
description: What bun run dev serves, who can reach it, the license it runs under, and what a browser cannot show
---

# Localhost

## Overview

Owns `bun run dev`, which opens Lobby in VS Code's browser build with made-up projects, so a person or a session can click around in a change before it merges. It has a made-up home folder too, so the list and the projects on the page are never yours. The window tests cover what a script can prove, and nothing here replaces them.

It takes the name of a situation, such as `bun run dev empty`, and shares the situations and the pinned VS Code version with the window tests. The first run downloads the browser build, about 230 MB, into `~/.cache/vscode-test`. A terminal on the page has a plain prompt, since bash's own would film your name.

## Layout

### `scripts/dev/`

Holds the parts of the command, which starts Microsoft's server with a random key and an opening page that forwards to it. The page has no banner or Welcome tab, so a film shows Lobby. A film needs a fresh server and 9 seconds to load, since a small extension in `tidy-page/` first brings the page in order.

- `tidy-page/` closes an empty panel that a slow page draws, and moves Lobby to the top of the Explorer, where a person drags it. VS Code draws that order only on the next load, so the page loads twice the first time.
- The opening page starts at port 8420 and takes the next free one, so each worktree can serve its own
- A link points at the opening page, which holds the key, so the key never reaches a pull request
- The opening page answers a request for `localhost` or `127.0.0.1` alone, since a website can point a name of its own at this machine
- A guard process owns the server and the made-up folder, and removes both once the command ends, even by a kill
- Killing the guard itself can leave the server running and its folder in the system's temporary folder, so end that server by hand

## Gotchas

- Whoever reaches the server can run commands as you, and any program on the machine can open the page. Leave it off on a machine other people log in to.
- Each person accepts Microsoft's license once, with `bun run dev --accept-license`. Its terms allow one user and no hosting, so neither CI nor a script accepts it.
- A browser cannot go back to a project that is already open or line up windows. It opens a second tab instead, so use `bun run try` for those.
- The page trusts every folder, so Restricted Mode shows in a window test alone
- Two worktrees share one cookie on `localhost`, so reloading the older tab can be refused. Open its link again.
