# Lobby

A VS Code extension that lists your projects, switches between their windows, and shows which ones have Claude Code waiting.

## Context

- Before non-trivial work in a domain, read its entry under `canon/context/`. Find it from the index anchor below.

@canon/REQUIREMENTS.md
@canon/context/index.md

## Commands

- Run `bun run check:changed` to verify before a push, the gate the pre-push hook runs, and `bun run check` for the full run by hand. Neither writes, so run `bun run format` to fix before committing.
- Run `bun run dev` to open Lobby on localhost with made-up projects and click around.
- Run `bun run try` to open the same projects in a separate VS Code on the desktop, for what a browser cannot show.
- Run `bun run test:window` to prove a change in a real VS Code window. Neither check runs it.
- Run `bun run screenshot` once a change to how Lobby looks is next to merge, and commit the pictures it moves.
- Run `bun run package` to build `lobby.vsix`, the file VS Code installs.

## Key paths

### Code

Everything that ships, and the tests that drive it.

- `src/`: the extension, and the `lobby` command under `src/cli/`
- `e2e/`: tests in a real VS Code window

### Content

What the product should do and how it looks.

- `docs/`: the user guide, an outline until its features ship
- `canon/REQUIREMENTS.md`: goals, non-goals, and limits
- `canon/DESIGN.md`: how the list looks and behaves
