---
title: Projects
description: What each row says, and how to add, reorder, open, close, and remove a project
---

# Projects

> [!NOTE]
> Lobby has no release yet. The parts below that are one line long get written with the features they cover.

## What a row says

A word beside the name says where the project stands.

| The row says       | What it means                             |
| ------------------ | ----------------------------------------- |
| nothing            | Its window is open                        |
| `here`             | You are in it                             |
| `closed`           | It has no window, and a click opens one   |
| `opening`          | Its window is on its way                  |
| `folder not found` | Its folder was moved, renamed, or deleted |

Two projects with the same name also show the folder each one is in.

## Find a folder that moved

A project reads `folder not found` when its folder was moved, renamed, or deleted. Lobby leaves it on the list until you decide.

1. Click the project and press **Find the folder** in the message, or right-click it and pick the same.
2. Pick the folder where it is now.

The project keeps its place on the list.

## Open and close a window

What closing ends, and when Lobby asks first.

## Change the order

Dragging, and the keys that do the same.

## Change an icon

Every project starts with the same plain icon, and Lobby never looks for a logo in its folder. Give a project an icon of its own when you want to find it faster.

1. Point at the project and press the pencil, or right-click it and pick **Change icon**.
2. Pick **A VS Code icon** and then a color, or pick **An image** from a file.
3. For an image, pick the same one or another for light themes.

To go back, pick **The plain icon** in the first box. **Lobby: Undo** takes back a changed icon too. Closing a box changes nothing.

Lobby does not copy your image, so keep it where it is. When it is missing, the project shows the plain icon, and pointing at the row says where the image was. Put it back there and it shows again.

## Remove a project

Press the trash can on its row, or right-click the row and pick **Take it off the list**. Its folder and files stay as they are.

The message that follows has an **Undo** button, which puts the project back in its place. Later on, run **Lobby: Undo** from the Command Palette. It takes back the last change to the list, up to 20 changes, from whichever window made it.
