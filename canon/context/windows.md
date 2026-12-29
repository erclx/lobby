---
title: Windows
description: How open windows find each other over sockets, how a click goes back to one or opens it, the 20 second wait, and where the keyboard lands
---

# Windows

## Overview

Owns what is open and how you get there. VS Code tells an extension nothing about its other windows, so each window answers for itself over a small socket, and nothing leaves the machine. What a row shows is in `canon/context/list.md`, and what VS Code allows is in `canon/context/extension.md`.

## Layout

### `src/windows/`

Holds the socket each window listens on, the roster that asks them all, and the switch itself. The first two know nothing of VS Code, so another program can use them.

- A window listens on `windows/<process number>.sock` in the list folder, which only you can open. It gets that name once it listens, so a socket that refuses belongs to a dead window and is removed.
- On Windows the `.sock` file holds the name of a pipe, since no socket file opens there. Others on the computer can open the pipe, and only you or an administrator can ask it anything.
- A question is one line of JSON, `{"ask":"folders"}`, and so is the answer. A window answers `unknown` to a question it does not know, so an older Lobby and a newer one can talk.
- A window has half a second to answer, which the first drawing of the list and a click on a `closed` project wait for. A slow one keeps its last state, and one that never answered is asked again.
- Going back opens the address the window gave, since VS Code returns to a window only by the exact folder or workspace file it was opened with. A project that opens has 20 seconds to answer.

## Gotchas

- `workbench.action.terminal.focus` opens a panel somebody hid, so `leaveTheList` moves down from the editor area instead, which a hidden panel ignores. A panel at the side is not reached that way.
- VS Code never says that the keyboard is on the list, so Lobby remembers `Alt+L` until you type or click in a file. Adding a project always goes to the editor area, even from a terminal.
- A reload takes a window's socket away for about half a second, so its row can say `closed` that long
- Linux allows about 107 characters for a socket's path. A window that cannot listen still switches, and the others read it as closed.
- A test has to bring another window forward before it checks which one a click put in front, or a click that did nothing passes
