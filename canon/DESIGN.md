# Design

Lobby ships no stylesheet. Every color, font, and space comes from the VS Code theme the person picked, so this record names theme colors in place of properties.

## Overview

A quiet list that reads as part of VS Code. A row says what its project is and whether someone waits there, and nothing competes with that. Lobby speaks only when a change can be undone, or when something happened out of sight.

## Colors

- Name a theme color by its id, and never write a hex value.
- Yellow means someone waits, and nothing else takes it.

| Role    | Property                 | Intent                               |
| ------- | ------------------------ | ------------------------------------ |
| waiting | `list.warningForeground` | the name and number of a waiting row |

## Typography

- VS Code sets every font and size.

## Spacing

- VS Code sets the row height and indent.

## Shapes

- VS Code draws every corner and border.

## Motion

- A spinner while a project opens, VS Code's own, and nothing else moves.

## Iconography

- Use VS Code's built-in icons for actions.
- A project has the plain window icon until the person picks another, and Lobby never looks for a logo.
- A project's icon never changes to say it waits, since the number does that.

## Mark

- A dark armchair on a yellow rounded square, the same on light and dark. `assets/lobby.svg` is the source.
- Where VS Code takes one color, use the armchair alone.

## Behavior

| Surface  | Behavior                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------- |
| `list`   | A click, `Enter`, or `l` brings the project's window to the front, or opens it when closed                |
| `list`   | A row reads `here`, `closed`, `opening`, or nothing when its window is open                               |
| `list`   | A project whose folder is gone reads `folder not found`, and a right-click offers to find the folder      |
| `list`   | The waiting number shows at the right, and reads `9+` past nine                                           |
| `list`   | When nobody knows who waits, no number shows and one line above the rows says why                         |
| `list`   | A pencil and a trash can show to the left of the number on the row under the pointer                      |
| `list`   | A key acts on the row the keyboard is on, never on the row clicked last, and does nothing when unsure     |
| `list`   | The first run opens the section once, leaves the keyboard alone, and says it can be dragged               |
| `list`   | A project that does not open goes back to `closed`, and a message offers Try again                        |
| `groups` | A folded group shows how many projects it holds, who waits, and whether you are inside or one is opening  |
| `groups` | Removing a group keeps its projects                                                                       |
| `undo`   | Removing, moving, and lining up offer Undo, and folding is never part of it                               |
| `close`  | Closing a window asks first when a Claude session you started is working or waiting there                 |
| `close`  | Closing a whole group always asks first, and both questions start on the safe answer                      |
| `add`    | One box adds a project or makes a group, and typing a new name offers a group with it                     |
| `claude` | The `lobby` command opens, closes, and moves windows only when asked, and never its own without `--force` |
