# Requirements

People who work in several projects at once lose track of which VS Code window holds which project, and which ones have a Claude Code session waiting for an answer.

This record holds at most 600 words.

## Goals

- Every project sits in one list, and every VS Code window shows the same list.
- One click or key brings a project's window to the front, with its files and terminals as they were.
- The list shows which projects have Claude Code sessions waiting, without opening them.
- The list keeps your own order, and named groups you can fold.
- One press puts every project window back in the center of the main screen.

### Control

- Claude can do everything you can, through a `lobby` command whose docs it reads one topic at a time.
- The keys in the list follow Vim, and every shortcut can be changed.
- Every change to the list can be undone, and closing a window asks first when it would stop Claude.

## Non-goals

- Several projects inside one VS Code window, which VS Code does not allow
- Reading or answering Claude Code sessions, which `claude agents` already does
- Changing, moving, renaming, or deleting anything in a project's folder
- Moving windows on a plain switch

### Left for later

- Lining up windows on macOS (deferred)
- Agents outside Claude Code (deferred)
- Support for VS Code forks such as Cursor (deferred)

## Constraints

- VS Code draws the list, so a row is an icon, a name, a short dimmed text, and a number of at most two characters.
- VS Code does not tell an extension which other windows are open, so each window has to report itself.
- The waiting count rests on `claude agents --json`, part of a research preview that can change.

### Machines and privacy

- Windows with WSL comes first, then macOS, then Windows without WSL. Each machine keeps its own list, and Windows and WSL on one machine each keep theirs.
- A switch has to feel instant.
- Nothing leaves the machine. Lobby sends no telemetry and needs no account.
- Pictures and demos show made-up projects, never someone's real ones.
