---
title: Groups
description: Make named groups, move projects in and out, and fold them
---

# Groups

A group is a named part of your list, such as Work or Hobby, which you fold when you do not need it. The projects in no group stay on top, and every VS Code window shows the same groups.

## Make a group

Press `+` on the title of the Lobby section, type a name that is no project's, and press `Enter` on **New group**. On the list, `N` asks for the name right away.

A new group goes last and starts empty. Each name can be there once, whatever its capitals, and no group can be called None.

## Move projects in and out

Drag a project onto a group's name and it goes to the top of the group. Drop it on a project in the group instead, and it takes that place.

- Right-click a project and pick **Move to a group**, or press `m` on its row, and it goes to the end of the group you pick
- To take a project out, pick **No group** in the same box, or drop the project on the empty space below the list
- To make a group around a project, pick **New group** there

A folded group unfolds when a project joins it, so you see where the project went. While you drag, one also unfolds when you stay on it for a moment.

When the list fills its section, there is no empty space to drop on. Use `m`, or press `K` until the project is above the first group.

## Fold a group

Click a group to fold it, and click it again to unfold it. [On the list](keys.md#working-with-groups), `h` folds and `l` unfolds. It folds in every window, and it stays that way after you close VS Code.

Beside the name of a folded group you see:

- How many projects it holds
- `here` when you are in one of them, and `opening` while one opens
- One yellow [number](waiting.md) for everybody who waits inside

Folding is no change to your list, so **Undo** never folds or unfolds.

## Rename or move a group

Point at the group and press the pencil, or press `r` on it. Drag the group onto another one to take its place, or press `J` and `K` on it. Its projects go with it, and a group never goes into a group.

## Open or close a whole group

> [!NOTE]
> This part gets written with its feature, which comes next.

## Remove a group

Point at the group and press the trash can, or press `dd` on it. Its projects stay on the list, after the others in no group. **Undo** in the message brings the group back with its projects.
