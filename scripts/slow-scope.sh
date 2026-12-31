#!/usr/bin/env bash
# Writes run=false only when a pull request changes release files alone, so
# anything it cannot prove safe is tested. Usage: slow-scope.sh <event-name>
# The checkout is GitHub's merge commit, whose first parent is the base.
set -euo pipefail

without_version() {
  git show "$1:package.json" | jq -e 'del(.version)'
}

version_alone() {
  local before after
  before=$(without_version HEAD^1) || return 1
  after=$(without_version HEAD) || return 1
  [ "$before" = "$after" ]
}

release_files_alone() {
  local files file
  git rev-parse --quiet --verify HEAD^2 >/dev/null || return 1
  # A rename reads as both of its names, so moved code is never missed
  files=$(git diff --name-only --no-renames HEAD^1 HEAD) || return 1
  [ -n "$files" ] || return 1
  while IFS= read -r file; do
    case "$file" in
      CHANGELOG.md | .release-please-manifest.json) ;;
      package.json) version_alone || return 1 ;;
      *) return 1 ;;
    esac
  done <<<"$files"
}

run=true
if [ "$1" = pull_request ] && release_files_alone; then run=false; fi
echo "run=$run" | tee -a "$GITHUB_OUTPUT"
