---
title: Settings
description: Every setting, and where Lobby keeps your list
---

# Settings

## Settings

Open VS Code's settings and search for `lobby`.

| Setting              | What it does                                                     | Default   |
| -------------------- | ---------------------------------------------------------------- | --------- |
| `lobby.lineUpWidth`  | How wide a window gets when you [line up windows](windows.md)    | `1920`    |
| `lobby.searchFolder` | The folder searched for projects when you add one, 3 levels down | `~/repos` |

When the search folder does not exist, adding a project opens the folder picker. A project's own settings file can change neither setting.

## Where your list is kept

Lobby keeps the list in `~/.config/lobby/list.json`, or in `$XDG_CONFIG_HOME/lobby` when you set that. Run **Lobby: Open the list file** to see it.

- On Windows, `~` is your user folder, such as `C:\Users\Sam`
- In a window connected to WSL, `~` is your home folder inside WSL
- Each machine keeps its own list, since the same project can sit in another folder there

If you use Windows both with and without WSL, each side keeps a list of its own. A project you add on one side never shows on the other.

- Copy the file to back it up
- Set `LOBBY_HOME` to a folder to keep the list somewhere else

When Lobby cannot read the file, it says so and never saves over it. Fix the file, or delete it to start over.
