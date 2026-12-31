---
title: Windows
description: How open windows find each other over sockets, how a click goes back to one or opens it, when closing one asks first, where the keyboard lands, and how lining up finds and moves windows
---

# Windows

## Overview

Owns what is open, how you get there, how a window closes, and where the windows sit. VS Code tells an extension nothing about its other windows, so each window answers for itself over a small socket, and nothing leaves the machine. What a row shows is in `canon/context/list.md`, and what VS Code allows is in `canon/context/extension.md`.

## Layout

### `src/windows/`

Holds the socket each window listens on, the roster that asks them all, the switch itself, closing, and lining up. Only `go.ts` and `close.ts` know VS Code, so another program can use the rest.

- A window listens on `windows/<process number>.sock` in the list folder, or on Windows on the pipe that file names. Only you can ask it anything, and one that refuses is dead.
- A question is one line of JSON, `{"ask":"folders"}`, and so is the answer. A window answers `unknown` to a question it does not know, so an older Lobby and a newer one can talk.
- A window has half a second to answer, which the first drawing of the list and a click on a `closed` project wait for. A slow one keeps its last state, and one that never answered is asked again.
- Going back opens the address the window gave, since VS Code returns to a window only by the exact folder or workspace file it was opened with. A project that opens has 20 seconds to answer.
- Each press to line up starts `desktop.ps1` once. It lists VS Code's windows, reads one line saying where each goes, and moves them, or moves nothing when no line comes.

### Closing a window

A window decides for itself whether closing it stops Claude, since no other can see its terminals.

- A session belongs to a window by its process and never by its folder. `owner.ts` follows each one that works or waits up to a terminal of this window.
- The Claude Code panel starts its sessions from the extension's own process, so the same walk finds those
- `claude` says `running`, `quiet`, or `unsure`. `close` closes only when it is `quiet`, and `close-anyway` is for after a yes.
- Whatever cannot be read counts as `unsure`, and so do silence and the `unknown` of an older Lobby. Lobby then asks, since a wrong guess ends somebody's work.
- A window looks for 1.5 seconds, or 4 on Windows, where PowerShell lists the processes. The one that asked waits half a second longer.

## Gotchas

- `workbench.action.terminal.focus` opens a panel somebody hid, so `leaveTheList` moves down from the editor area instead, which a hidden panel ignores. A panel at the side is not reached that way.
- VS Code never says that the keyboard is on the list, so Lobby remembers `Alt+L` until you type or click in a file. Adding a project always goes to the editor area, even from a terminal.
- A reload takes a window's socket away for about half a second, so its row can say `closed` that long
- Linux allows about 107 characters for a socket's path. A window that cannot listen still switches, and the others read it as closed.
- A test has to bring another window forward before it checks which one a click put in front, or a click that did nothing passes

### Telling who is at work

Both of these closed a window that should have stayed open, and nothing on screen said why.

- Git Bash ends the process that starts a script, so on Windows a line of parents can break off. Such a session counts as `unsure`, and so does one whose parent's number went to a younger process.
- A window that was held up hears the question before it hears that nobody waits, so it checks a moment later and stays open

### Lining up

Windows gives a window's title and place, and nothing that says which project it holds.

- A window counts when one whole part of its title is the name its own Lobby gave, which ends in `[WSL: <distro>]` from WSL
- A file or a profile can share a project's name, so a title that can also mean an open project off the list leaves its window alone, and Lobby names it
- Windows counts an invisible border of about 7 pixels into a window's size, so `desktop.ps1` aims by the frame a person sees
- An editor in a window of its own has its project's name in the title too, so it moves with the rest
- PowerShell starts only from WSL or Windows itself. A window test on Linux and a page on localhost run Lobby in neither, so they never reach your desktop.

The script goes to PowerShell in its arguments, where Windows allows 32,767 characters. It takes about 24,000 encoded, so a much longer one has to go another way.
