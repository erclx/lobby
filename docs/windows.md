---
title: Lining up windows
description: Put every project window back in the center of the main screen
---

# Lining up windows

Project windows drift apart as you move them around. One press stacks them all in the center of your main screen again, so switching between projects changes what you see and not where you look.

## Line them up

Point at the title of the Lobby section and press the button left of the `+`, or press `=` while the keyboard is on the list. **Lobby: Line up windows** in the Command Palette does the same. Every open project on your list moves to the center, as tall as the screen allows.

These windows stay where they are:

- One you minimized, or one in full screen
- One whose project is not on the list

The message that follows has an **Undo** button, which puts each window back where it was. Later on, **Lobby: Undo** does the same. A window you closed in between is left out, and so is one whose old place was on a screen you unplugged.

Switching to a project never moves its window.

## Change the width

A window gets 1920 wide, or as wide as the screen when that is narrower. Search the settings for `lobby.lineUpWidth` to change it. Set it higher than your screen is wide, and windows fill the screen. A new width counts from the next press.

A project you open gets its place from VS Code. Set `window.newWindowDimensions` to `inherit` and it opens on the same spot as the window you came from.

## When a window is not found

Lobby finds a window by its title, and names every project it did not find. VS Code puts the project's name in the title unless you changed `window.title`, so add `${rootName}` there to bring it back.

A title can hold more than one name, such as a file or a profile called like a project. When one of them is an open project off your list, Lobby leaves the window alone and says so.

### Windows that move by mistake

An editor you moved into a window of its own carries the project's name too, so it goes to the center with the others.

Lobby cannot tell a window that runs without Lobby from yours when it shows a file or folder named exactly like a project on your list. That window lines up as well. **Undo** puts both kinds back.

## Where it works

Lining up works on Windows, with WSL or without it. On macOS and Linux Lobby shows no button, and the command says that it cannot do this yet.

Lobby moves the windows through PowerShell, which comes with Windows. Some workplaces block scripts there. Lobby then says that it could not move the windows, and gives the reason PowerShell gave.
