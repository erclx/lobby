---
title: Projects
description: What each row says, and how to add, reorder, open, close, and remove a project
---

# Projects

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

Click a project to open its window or go back to it. To close one, right-click the project and pick **Close window**, which works for the window you are in too. The project stays on the list and reads `closed`.

Closing a window ends every terminal in it. When a file there is unsaved, VS Code asks about it in that window as usual. Lobby asks first in two cases, and starts on **Keep it open**:

- Claude Code is working or waiting for you in that window, in a terminal or in its own panel
- Lobby could not check, such as when the window did not answer in time

### When it does not ask

Any other window closes right away. Lobby stays quiet about these on purpose:

- **A session in the background:** it goes on without its window
- **A question in plain text:** Claude Code reports a session that ended its turn on one as idle. Run `claude --resume` in the project to bring that conversation back.
- **Claude on another system:** Lobby asks the Claude Code where the project is open. It cannot see one you started in that terminal through `ssh`, in a container, or through `wsl` from Windows.
- **The window's own close button:** it belongs to VS Code, so Lobby never sees the click

## Change the order

Your list keeps the order you give it, in every window. Drag a project onto another one and it takes that place. Drop it on the empty space below the list, and it goes to the end of the projects that are in no [group](groups.md).

- On the list, `J` moves the project down and `K` moves it up, as `Alt+Down` and `Alt+Up` do
- Without a key, right-click the project and pick **Put it higher on the list** or **Put it lower on the list**

`u` or **Lobby: Undo** takes back a move.

## Change an icon

Every project starts with the same plain icon, and Lobby never looks for a logo in its folder. Give a project an icon of its own when you want to find it faster.

1. Point at the project and press the pencil, or right-click it and pick **Change icon**.
2. Pick **A VS Code icon** and then a color, or pick **An image** from a file.
3. For an image, pick the same one or another for light themes.

To go back, pick **The plain icon** in the first box. **Lobby: Undo** takes back a changed icon too. Closing a box changes nothing.

Lobby does not copy your image, so keep it where it is. When it is missing, the project shows the plain icon, and pointing at the row says where the image was. Put it back there and it shows again.

## Remove a project

Press the trash can on its row, right-click the row and pick **Take it off the list**, or press `dd` on it. Its folder and files stay as they are.

The message that follows has an **Undo** button, which puts the project back in its place. Later on, run **Lobby: Undo** from the Command Palette. It takes back the last change to the list, up to 20 changes, from whichever window made it.
