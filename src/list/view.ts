import { homedir } from 'node:os'
import { isDeepStrictEqual } from 'node:util'

import * as vscode from 'vscode'

import { type Counts, isSame, totalOf } from '../waiting/counts'
import { type ProjectState, type Switcher, thisWindow } from '../windows/go'
import { isGone, realFolder } from './folder'
import { drawIcon, type DrawnIcon } from './icon'
import { showLatest } from './latest'
import {
  isListed,
  type ProjectList,
  projectName,
  shortFolder,
  tellApart,
} from './projects'
import { ListError, NEWER_LIST, type Store } from './store'

const LIST = 'lobby.list'

const TITLE = 'Lobby'

export interface ProjectRow {
  kind: 'project'
  folder: string
  /** The folder its links lead to, which two rows can share. */
  real: string
  isGone: boolean
  /** Where it is, when another project has the same name. */
  where: string | undefined
  icon: DrawnIcon
  /** The images its icon needs and cannot find. */
  missingImages: readonly string[]
}

interface AddRow {
  kind: 'add'
  folder: string
}

export type Row = ProjectRow | AddRow

/** What one look at the list found. */
interface Reading {
  rows: Row[]
  state: 'ready' | 'unreadable'
  message?: string
}

export interface ListView extends vscode.Disposable {
  readonly isVisible: boolean
  /** The projects as they show now, for a command that offers a choice. */
  readonly projects: readonly ProjectRow[]
  /** Every row as it shows now, from top to bottom. */
  readonly rows: readonly Row[]
  /** The rows selected, which says nothing about where the keyboard is. */
  readonly selected: readonly Row[]
  /** Grows with every step of drawing the rows, when `selected` can miss some. */
  readonly draws: number
  /**
   * Reads the list again, checks each folder, and draws the rows unless they
   * are the same. `rows` is at least as new as this call once it settles.
   */
  refresh(): Promise<void>
  /** Draws the rows again from what is in memory. */
  redraw(): void
  /** Fires after each refresh, when other projects can be on the list. */
  readonly onDidRefresh: vscode.Event<void>
  /** Shows how many sessions wait, or why nobody knows. */
  showWaiting(counts: Counts, why?: string): void
  /** Puts the keyboard on the open project, or else on the first row. */
  focus(): Promise<void>
  /** Puts the keyboard on the row of a folder, or else on the first one. */
  focusRow(folder?: string): Promise<void>
  /** Shows the number being typed beside the title, or nothing once it is gone. */
  showNumber(text: string): Promise<void>
}

/** The folder this window has open, the first one when it has several. */
export function openFolder(): string | undefined {
  return thisWindow().folders[0]
}

/**
 * The address a project's number hangs on, since VS Code puts a number on
 * nothing else. Its own scheme keeps the colors of Git away from the row.
 */
export function rowAddress(real: string): vscode.Uri {
  return vscode.Uri.file(real).with({ scheme: 'lobby' })
}

async function buildRows(list: ProjectList): Promise<Row[]> {
  // Two rows of one path would stop VS Code from drawing any
  const projects = [
    ...new Map(
      list.projects.map((project) => [project.path, project]),
    ).values(),
  ]
  const rows: Row[] = await Promise.all(
    projects.map(async (project) => {
      const [gone, { icon, missing }] = await Promise.all([
        isGone(project.path),
        drawIcon(project.icon),
      ])
      return {
        kind: 'project' as const,
        folder: project.path,
        real: realFolder(project.path),
        isGone: gone,
        where: tellApart(project, projects, homedir()),
        icon,
        missingImages: missing,
      }
    }),
  )
  const here = openFolder()
  if (rows.length > 0 && here && !isListed(list, here, realFolder)) {
    rows.unshift({ kind: 'add', folder: here })
  }
  return rows
}

function iconPath(icon: DrawnIcon, isGone: boolean): vscode.IconPath {
  if ('dark' in icon) {
    return {
      dark: vscode.Uri.file(icon.dark),
      light: vscode.Uri.file(icon.light),
    }
  }
  const color = isGone ? 'disabledForeground' : icon.themeColor
  return new vscode.ThemeIcon(
    icon.name,
    color ? new vscode.ThemeColor(color) : undefined,
  )
}

function contextOf(state: ProjectState, isGone: boolean): string {
  if (isGone) return 'projectGone'
  return state === 'here' || state === 'open' ? 'projectOpen' : 'project'
}

/** What a click on a row runs. */
export function clickOn(row: Row): vscode.Command {
  if (row.kind === 'add') {
    return { command: 'lobby.addThisProject', title: 'Add this project' }
  }
  return {
    command: 'lobby.goToTheProject',
    title: 'Go to the project',
    arguments: [row],
  }
}

function drawProject(
  row: ProjectRow,
  open: ProjectState,
  waiting: number,
): vscode.TreeItem {
  const { folder, real, isGone, where, icon, missingImages } = row
  const item = new vscode.TreeItem(projectName(folder))
  const word = isGone ? 'folder not found' : open
  // Most rows a person looks for are open, so those stay quiet
  const state = word === 'open' ? [] : [word]
  item.id = folder
  // VS Code soon redraws a row that has one, and its hover text is lost
  if (waiting > 0) item.resourceUri = rowAddress(real)
  item.description = [...state, ...(where ? [where] : [])].join(', ')
  item.tooltip = [
    projectName(folder),
    ...state,
    ...(waiting > 0 ? [`${waiting} waiting`] : []),
    shortFolder(folder, homedir()),
    ...missingImages.map(
      (image) => `image not found at ${shortFolder(image, homedir())}`,
    ),
  ].join(', ')
  item.iconPath =
    open === 'opening' && !isGone
      ? new vscode.ThemeIcon('loading~spin')
      : iconPath(icon, isGone)
  item.contextValue = contextOf(open, isGone)
  item.command = clickOn(row)
  return item
}

function drawAdd(row: AddRow): vscode.TreeItem {
  const { folder } = row
  const item = new vscode.TreeItem('Add this project')
  item.description = projectName(folder)
  item.tooltip = `Add this project, ${shortFolder(folder, homedir())}`
  item.iconPath = new vscode.ThemeIcon('add')
  item.command = clickOn(row)
  return item
}

export function createListView(store: Store, switcher: Switcher): ListView {
  let rows: readonly Row[] = []
  let draws = 0
  let counts: Counts = new Map()
  /** Why there are no numbers, when there are none. */
  let why: string | undefined
  /** What to know about the list itself, which matters more than its numbers. */
  let aboutList: string | undefined
  const changed = new vscode.EventEmitter<void>()
  const refreshed = new vscode.EventEmitter<void>()
  const tree = vscode.window.createTreeView<Row>(LIST, {
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren(row) {
        draws += 1
        return row ? [] : [...rows]
      },
      // VS Code asks for it before it can go to a row
      getParent: () => undefined,
      getTreeItem(row) {
        draws += 1
        if (row.kind === 'add') return drawAdd(row)
        const waiting = counts.get(row.real) ?? 0
        return drawProject(row, switcher.stateOf(row.real), waiting)
      },
    },
  })

  /** Puts what waits above the rows, or in the title when those are folded. */
  function drawAround(): void {
    // Words above an empty list would take the place of its welcome
    const words = aboutList ?? (rows.length > 0 ? why : undefined)
    if (tree.message !== words) tree.message = words
    const total = totalOf(counts)
    const title = tree.visible || total === 0 ? TITLE : `${TITLE} (${total})`
    if (tree.title !== title) tree.title = title
  }
  const watching = tree.onDidChangeVisibility(drawAround)

  async function read(): Promise<Reading> {
    try {
      const { list, isNewer } = await store.read()
      return {
        rows: await buildRows(list),
        state: 'ready',
        ...(isNewer && {
          message: NEWER_LIST,
        }),
      }
    } catch (error) {
      if (!(error instanceof ListError)) throw error
      return { rows: [], state: 'unreadable' }
    }
  }

  async function readOnceReady(): Promise<Reading> {
    // Drawn before the windows answered, every open project would say closed
    const [next] = await Promise.all([read(), switcher.ready])
    return next
  }

  async function show(next: Reading): Promise<void> {
    const isNew = !isDeepStrictEqual(rows, next.rows)
    if (isNew) rows = next.rows
    aboutList = next.message
    drawAround()
    await vscode.commands.executeCommand(
      'setContext',
      'lobby.listState',
      next.state,
    )
    // Drawing a row takes away the hover text it shows or is about to show
    if (isNew) changed.fire()
    refreshed.fire()
  }

  const refresh = showLatest(readOnceReady, show)

  /** Puts the keyboard on a row, or on the section when it has none. */
  async function moveTo(row: Row | undefined): Promise<void> {
    // Opening a folded section alone leaves the keys dead until it has rows
    if (row) await tree.reveal(row, { select: false, focus: true })
    else await vscode.commands.executeCommand(`${LIST}.focus`)
  }

  return {
    get isVisible() {
      return tree.visible
    },
    get projects() {
      return rows.filter((row) => row.kind === 'project')
    },
    get rows() {
      return rows
    },
    get selected() {
      return tree.selection
    },
    get draws() {
      return draws
    },
    refresh,
    redraw: () => changed.fire(),
    onDidRefresh: refreshed.event,
    showWaiting(next, reason) {
      const isNew = !isSame(counts, next)
      counts = next
      why = reason
      drawAround()
      if (isNew) changed.fire()
    },
    async focus() {
      await refresh()
      const here = openFolder()
      const real = here && realFolder(here)
      await moveTo(
        rows.find((row) => row.kind === 'project' && row.real === real) ??
          rows[0],
      )
    },
    focusRow: (folder) =>
      moveTo(rows.find((row) => row.folder === folder) ?? rows[0]),
    async showNumber(text) {
      // Shown last, so a key pressed on seeing it already counts as typing one
      await vscode.commands.executeCommand(
        'setContext',
        'lobby.typingNumber',
        text !== '',
      )
      tree.description = text
    },
    dispose() {
      watching.dispose()
      tree.dispose()
      changed.dispose()
      refreshed.dispose()
    },
  }
}
