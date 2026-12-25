---
title: CI
description: GitHub Actions workflow triggers and checks
---

# CI

## Overview

Owns the GitHub Actions workflows, chiefly the one that gates a merge, being which events start a run and which checks have to pass before the branch can land. The checks call package scripts rather than defining commands of their own, so what each one runs is the setup entry's subject.

## Layout

### `.github/workflows/`

Holds `verify.yml`, the merge gate. A pull request targeting `main` starts it, and so does a manual `workflow_dispatch` run from the Actions tab. The synced stacks add other workflows beside it, and each file's `on:` block names what starts it.

- Every job must pass before merge
- Checks runs the format check, the type check, the linter, the unit tests, and the build
- Window Tests drives a packaged Lobby in a real VS Code, and uploads its pictures and clips when it fails

`publish.yml` sends one tested package to both stores and attaches the same file to the GitHub release. It starts by hand until the first release is out.

## Gotchas

- A push is scoped only in a web project at the repository root, whose workflow here runs the full suite and the build. Everywhere else a push runs all of `bun run check`.
- `bun run check` runs the same assert as CI and writes nothing, so a CI format failure is fixed by running `bun run format` locally and committing the diff
