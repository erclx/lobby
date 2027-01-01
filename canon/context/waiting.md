---
title: Waiting
description: What counts as a waiting Claude Code session, how a session finds its project, how often each window reads, and what Claude Code leaves out
---

# Waiting

## Overview

Owns the yellow numbers, from the question Lobby asks Claude Code to the total in the Status Bar. The only source is `claude agents --json --all`, never Claude Code's own files or a conversation, and nothing here answers, stops, or changes a session. The rows the numbers hang on are in `canon/context/list.md`.

## Layout

### `src/claude/`

Finds `claude`, asks it for the sessions, and checks every field of the answer. It knows nothing of projects or of VS Code, so whatever else needs the sessions reads them here.

- A session waits when its `state` is `blocked` or its `status` is `waiting`. One with neither field has just started, and is no error.
- One word or field Lobby does not know turns the whole answer to `unreadable`, since leaving that session out could hide somebody who waits
- `claude` starts by its full path and from the home folder, so no project can slip in a program or settings of its own
- The installer on Windows leaves its folder off `PATH`, so Lobby looks there too. A `claude.cmd` runs through `cmd.exe`.

### `src/waiting/`

Turns sessions into numbers and shows them. The counting and the timing know nothing of VS Code, and `numbers.ts` holds what does.

- A session goes to the innermost project around its folder. A worktree goes to its main project, which its `.git` file names, unless the worktree is on the list itself.
- The window in front reads 3 seconds after the last read ended, and the others 15 seconds after. Two reads never overlap. One that takes 5 seconds is over by then, and everything it started is ended.
- A failed read takes the old numbers away at once, since they could be wrong by now
- Until the first answer nobody knows who waits, so after a second the list says it is checking and keeps saying so
- The rows are drawn again only when a number changed, and a folded group carries the sum of those inside

## Gotchas

- Claude Code reports a session you run as `idle` when it asks in plain text, so that question is in no number
- A row's number hangs on its `resourceUri`, which has the scheme `lobby` so Git adds no colors of its own. The settings under `explorer.decorations` turn it off with the Explorer's.
- Only a project with a number gets that address. VS Code draws such a row again after it asked for its number, or when any extension starts to offer badges, and its hover text is lost.
- Words above the rows take the place of the welcome in an empty list, so Lobby says nothing about numbers there
- A made-up `claude` answers in every situation, first on `PATH`. Bash sets that `PATH` again, since VS Code asks a login shell for it.
