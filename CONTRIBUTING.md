# Contributing to Lobby

This page covers getting a working checkout, how to test a change, and the commit and pull request rules the hooks enforce.

## Setup

You need [Bun](https://bun.sh), Node.js 22 or newer, and VS Code. The checks also need `jq` on Linux and macOS, and the window tests need `xvfb` on Linux.

```bash
git clone https://github.com/erclx/lobby.git
cd lobby
bun install
bun run check
```

Installing turns on the git hooks. `bun run check` runs the type check, the linter, the format check, the tests, and the build.

## Layout

| Path       | What it holds                                 |
| ---------- | --------------------------------------------- |
| `src/`     | The extension                                 |
| `src/cli/` | The `lobby` command                           |
| `e2e/`     | Tests that drive a real VS Code window        |
| `canon/`   | Requirements, design, and notes for each area |

## Tests

- `bun run test:run` runs the unit tests, which need no VS Code
- `bun run dev` opens Lobby in a VS Code in your browser, with made-up projects, so you can click around. Microsoft's license for it needs your yes once, with `bun run dev --accept-license`.
- `bun run try` opens Lobby in a separate VS Code on your desktop, with the same made-up projects. Your own VS Code stays as it is. On Windows, run it in WSL.
- `bun run test:window` packages the extension, installs it in a VS Code of its own, and drives that window. It leaves pictures and a clip in `test-results/`.
- `bun run screenshot` retakes the pictures in `e2e/evidence/`. Run it when a change shows on screen, and commit what it moves.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org), and release-please reads them to cut each release.

- The header reads `<type>(<scope>): <subject>`, such as `fix(server): close the socket on shutdown`
- The header is at most 72 characters
- The first word of the subject is lowercase, and the subject ends with no period

The types are `feat`, `fix`, `refactor`, `docs`, `chore`, `perf`, `test`, `style`, `build`, `ci`, and `revert`.

## Pull requests

Branch from `main` and open the pull request against it. Say what the change does and why, which files it touches, and how you tested it.

CI runs on every pull request, and a pull request merges once it passes. Keep each one to a single concern. A refactor that a feature needs reads better as its own pull request ahead of the feature.

## Releases

release-please cuts every release from the conventional commits on `main`. Each push to `main` keeps one release pull request open, holding the next version and its `CHANGELOG.md` entry. Merging that pull request tags the release.

## AI-assisted contributions

Contributions written with a coding agent are welcome. You are the author of what you submit, so read every line before you open the pull request and be ready to explain it.
