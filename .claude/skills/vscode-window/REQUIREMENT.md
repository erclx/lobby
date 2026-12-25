---
name: vscode-window
description: Why a change to Lobby needs proof from a real window, and where that proof stops
---

# VS Code window requirement

## Gap

Without this skill, a session checks its change by reading the code or by running unit tests, and neither shows what VS Code does with it. A key then acts on the wrong row, or a section starts folded where nobody finds it. Canon's own proof tools photograph web pages alone, so a session reaching for them leaves no picture of the extension.

## Must

- A change that shows on screen is tried in a real window with the packaged extension before it is called done
- The run leaves pictures in dark and light, and a clip
- The session looks at the pictures, and says what the run did not cover

## Must not

- Touch the person's own VS Code, settings, or projects
- Show a real project's name in a picture
- Stand in for a unit test on a rule that needs no window

## Out of scope

- How a test is written and which layer it belongs at, which `canon:test-craft` owns
- Posting the proof on a pull request, which `canon:pr-evidence` owns
