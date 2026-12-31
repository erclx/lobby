---
title: CI
description: GitHub Actions workflow triggers and checks
---

# CI

## Overview

Owns the GitHub Actions workflows, chiefly the one that gates a merge, being which events start a run and which checks have to pass before the branch can land. The checks call package scripts rather than defining commands of their own, so what each one runs is the setup entry's subject.

## Layout

### `.github/workflows/`

Holds `verify.yml`, the merge gate. A pull request targeting `main` starts it, and so do a merge to `main` and a manual run from the Actions tab. The synced stacks add other workflows beside it, and each file's `on:` block names what starts it.

- Every job a pull request runs must pass before merge. On Linux that is Checks and Window Tests, which drives a packaged Lobby in a real VS Code. On macOS and Windows it is the unit tests alone.
- `window-systems.yml` runs the window tests on macOS and Windows after a merge, on a manual run, and before a publish. They are slow, so a pull request skips them. Each system has two machines.
- A merge that breaks only those window tests turns its commit on `main` red, so read that run after each merge
- `publish.yml` sends one tested package to both stores and the GitHub release, once the window tests also pass on both at that tag. It starts by hand until the first release is out.
- A new system takes one entry in the matrix of `verify.yml` for the unit tests. In `window-systems.yml` it takes two, in the `system` list and under `include`.

## Gotchas

- A push is scoped only in a web project at the repository root, whose workflow here runs the full suite and the build. Everywhere else a push runs all of `bun run check`.
- `bun run check` runs the same assert as CI and writes nothing, so a CI format failure is fixed by running `bun run format` locally and committing the diff
- GitHub requires Checks, Window Tests, and the unit tests on macOS and on Windows by their exact names, so renaming one blocks every pull request
- `scripts/slow-scope.sh` lets a pull request of release files alone skip the window tests. The Window Tests check still runs and fails on any other skip, since GitHub counts a skipped check as passed.
- A new test has to pass on Windows, so build its paths with `path.join` or `path.resolve`
