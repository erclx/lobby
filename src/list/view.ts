import { homedir } from 'node:os'
import { isDeepStrictEqual } from 'node:util'

import * as vscode from 'vscode'

import { type Counts, isSame, totalOf, waitingIn } from '../waiting/counts'
import { type ProjectState, type Switcher, thisWindow } from '../windows/go'
import { createDrag } from './drag'
import { isGone, realFolder } from './folder'
import { createFolds } from './folds'
import { arrange, foldGroup, groupsOf } from './groups'
import { drawIcon, type DrawnIcon } from './icon'
import { showLatest } from './latest'
import {
  type Answer,
  type Group,
  isListed,
  type Project,
  type ProjectList,
  projectName,
  shortFolder,
  tellApart,
} from './projects'
import { ListError, NEWER_LIST, type Store } from './store'

const LIST = 'lobby.list'

const TITLE = 'Lobby'

/** Longer than VS Code takes from one step of drawing the rows to the next. */
const SETTLED_MS = 300

export interface ProjectRow {
  kind: 'project'
  /** What tells its row from the others, however often they are drawn again. */
  key: string
  folder: string
  /** The `id` of the group it is in. */
  group: string | undefined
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
  key: string
  folder: string
}

export interface GroupRow {
  kind: 'group'
  key: string
  /** The `id` of the group. */
  group: string
  name: string
  projects: readonly ProjectRow[]
}

export type Row = ProjectRow | AddRow | GroupRow

/** What one look at the list found. */
interface Reading {
  rows: Row[]
  groups: readonly Group[]
  state: 'ready' | 'unreadable'
  message?: string
}

export interface ListView extends vscode.Disposable {
  readonly isVisible: boolean
  /** Every project in the order of the rows, those in a folded group too. */
  readonly projects: readonly ProjectRow[]
  /** Every row in sight, from top to bottom. */
  readonly rows: readonly Row[]
  /** The groups that are folded, whose projects are out of sight. */
  readonly folded: readonly GroupRow[]
  /** The rows selected, which says nothing about where the keyboard is. */
  readonly selected: readonly Row[]
  /** Grows with every step of drawing the rows, when `selected` can miss some. */
  readonly draws: number
  /** Whether nothing was drawn for a while, nor is about to be. */
  readonly isSettled: boolean
  /**
   * Reads the list again, checks each folder, and draws the rows unless they
   * are the same. `rows` is at least as new as this call once it settles.
   */
  refresh(): Promise<void>
  /** Draws the rows again from what is in memory. */
  redraw(): void
  /** Fires after each refresh and each fold, when other rows can be in sight. */
  readonly onDidRefresh: vscode.Event<void>
  /** Shows how many sessions wait, or why nobody knows. */
  showWaiting(counts: Counts, why?: string): void
  /** Puts the keyboard on the open project, or else on the first row. */
  focus(): Promise<void>
  /**
   * Puts the keyboard on a row by its key, or else on the first one. A project
   * in a folded group leads to the group, which stays folded.
   */
  focusRow(key?: string): Promise<void>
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

/** The address the number of a folded group hangs on, as `rowAddress` is a project's. */
export function groupAddress(id: string): vscode.Uri {
  return vscode.Uri.from({
    scheme: 'lobby',
    authority: 'group',
    path: `/${id}`,
  })
}

/** The key of a group's row. No folder starts this way, so it is never one. */
export function groupKey(id: string): string {
  return `group:${id}`
}

async function buildProject(
  project: Project,
  group: Group | undefined,
  projects: readonly Project[],
): Promise<ProjectRow> {
  const [gone, { icon, missing }] = await Promise.all([
    isGone(project.path),
    drawIcon(project.icon),
  ])
  return {
    kind: 'project',
    key: project.path,
    folder: project.path,
    group: group?.id,
    real: realFolder(project.path),
    isGone: gone,
    where: tellApart(project, projects, homedir()),
    icon,
    missingImages: missing,
  }
}

/** The rows outside every group, and the groups with the rows inside them. */
async function buildRows(list: ProjectList): Promise<Row[]> {
  // Two rows of one path would stop VS Code from drawing any
  const projects = [
    ...new Map(
      list.projects.map((project) => [project.path, project]),
    ).values(),
  ]
  const { loose, groups } = arrange({ ...list, projects })
  const build = (some: readonly Project[], group?: Group) =>
    Promise.all(some.map((project) => buildProject(project, group, projects)))
  const rows: Row[] = [
    ...(await build(loose)),
    ...(await Promise.all(
      groups.map(async ({ group, projects: inside }) => ({
        kind: 'group' as const,
        key: groupKey(group.id),
        group: group.id,
        name: group.name,
        projects: await build(inside, group),
      })),
    )),
  ]
  const here = openFolder()
  if (rows.length > 0 && here && !isListed(list, here, realFolder)) {
    rows.unshift({ kind: 'add', key: 'add', folder: here })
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

/** What a click on a row runs, but for a group, which VS Code folds itself. */
export function clickOn(row: ProjectRow | AddRow): vscode.Command {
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

/** What a group says beside its name, which is most while it is folded. */
function aboutGroup(
  { projects }: GroupRow,
  isFolded: boolean,
  stateOf: (real: string) => ProjectState,
): string[] {
  if (projects.length === 0) return ['empty']
  if (!isFolded) return []
  const states = new Set(projects.map(({ real }) => stateOf(real)))
  return [
    projects.length === 1 ? '1 project' : `${projects.length} projects`,
    ...(['here', 'opening'] as const).filter((state) => states.has(state)),
  ]
}

function drawGroup(
  row: GroupRow,
  id: string,
  isFolded: boolean,
  about: readonly string[],
  waiting: number,
): vscode.TreeItem {
  const { Collapsed, Expanded } = vscode.TreeItemCollapsibleState
  const item = new vscode.TreeItem(row.name, isFolded ? Collapsed : Expanded)
  item.id = id
  // On some groups alone, an icon theme with folders puts rows out of line
  item.resourceUri = groupAddress(row.group)
  item.description = about.join(', ')
  item.tooltip = [
    row.name,
    ...about,
    ...(isFolded && waiting > 0 ? [`${waiting} waiting`] : []),
  ].join(', ')
  item.contextValue = 'group'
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
  let lastDraw = -Infinity
  let counts: Counts = new Map()
  /** Why there are no numbers, when there are none. */
  let why: string | undefined
  /** What to know about the list itself, which matters more than its numbers. */
  let aboutList: string | undefined
  const changed = new vscode.EventEmitter<void>()
  const refreshed = new vscode.EventEmitter<void>()
  const folds = createFolds({
    save: (id, isFolded) =>
      change((list) => ({ list: foldGroup(list, id, isFolded), says: '' })),
    refresh: () => void refresh(),
  })
  const tree = vscode.window.createTreeView<Row>(LIST, {
    dragAndDropController: createDrag({
      rowOf,
      async save(rule) {
        await change(rule)
        await refresh()
      },
    }),
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren(row) {
        noteDraw()
        if (!row) return [...rows]
        return row.kind === 'group' ? [...row.projects] : []
      },
      // VS Code asks for it before it can go to a row
      getParent: groupAround,
      getTreeItem(row) {
        noteDraw()
        if (row.kind === 'add') return drawAdd(row)
        if (row.kind === 'project') {
          const waiting = counts.get(row.real) ?? 0
          return drawProject(row, switcher.stateOf(row.real), waiting)
        }
        const isFolded = folds.isFolded(row.group)
        return drawGroup(
          row,
          folds.rowId(row.group),
          isFolded,
          aboutGroup(row, isFolded, switcher.stateOf),
          waitingIn(counts, row.projects),
        )
      },
    },
  })

  function noteDraw(): void {
    draws += 1
    lastDraw = performance.now()
  }

  /** Has VS Code draw every row again, which it starts a moment later. */
  function redraw(): void {
    noteDraw()
    changed.fire()
  }

  /** Saves what a person did to a row itself, which shows without words. */
  async function change(rule: (list: ProjectList) => Answer): Promise<void> {
    try {
      await store.change(rule)
    } catch (error) {
      if (!(error instanceof ListError)) throw error
      void vscode.window.showErrorMessage(error.message)
    }
  }

  /** The group a project is in, as its row shows now. */
  function groupAround(row: Row): GroupRow | undefined {
    if (row.kind !== 'project' || row.group === undefined) return undefined
    return rows
      .filter((other) => other.kind === 'group')
      .find((other) => other.group === row.group)
  }

  function projectRows(): ProjectRow[] {
    return rows.flatMap((row) => {
      if (row.kind === 'group') return row.projects
      return row.kind === 'project' ? [row] : []
    })
  }

  function rowOf(key: string): Row | undefined {
    return [...rows, ...projectRows()].find((row) => row.key === key)
  }

  function isFoldedGroup(row: Row): row is GroupRow {
    return row.kind === 'group' && folds.isFolded(row.group)
  }

  /** Saves a fold that VS Code already shows, and tells what it hides. */
  async function fold(row: Row, isFolded: boolean): Promise<void> {
    if (row.kind !== 'group' || folds.isFolded(row.group) === isFolded) return
    const saving = folds.fold(row.group, isFolded)
    redraw()
    refreshed.fire()
    await saving
  }

  /** Puts what waits above the rows, or in the title when those are folded. */
  function drawAround(): void {
    // Words above an empty list would take the place of its welcome
    const words = aboutList ?? (rows.length > 0 ? why : undefined)
    if (tree.message !== words) tree.message = words
    const total = totalOf(counts)
    const title = tree.visible || total === 0 ? TITLE : `${TITLE} (${total})`
    if (tree.title !== title) tree.title = title
  }
  const watching = vscode.Disposable.from(
    tree.onDidChangeVisibility(drawAround),
    tree.onDidCollapseElement(({ element }) => fold(element, true)),
    tree.onDidExpandElement(({ element }) => fold(element, false)),
  )

  async function read(): Promise<Reading> {
    try {
      const { list, isNewer } = await store.read()
      return {
        rows: await buildRows(list),
        groups: groupsOf(list),
        state: 'ready',
        ...(isNewer && {
          message: NEWER_LIST,
        }),
      }
    } catch (error) {
      if (!(error instanceof ListError)) throw error
      return { rows: [], groups: [], state: 'unreadable' }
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
    const isRefolded = folds.read(next.groups)
    aboutList = next.message
    drawAround()
    await vscode.commands.executeCommand(
      'setContext',
      'lobby.listState',
      next.state,
    )
    // Drawing a row takes away the hover text it shows or is about to show
    if (isNew || isRefolded) redraw()
    refreshed.fire()
  }

  const refresh = showLatest(readOnceReady, show)

  /** Puts the keyboard on a row, or on the section when it has none. */
  async function moveTo(row: Row | undefined): Promise<void> {
    const around = row && groupAround(row)
    // Going to a project inside would unfold its group, in every window
    const target = around && isFoldedGroup(around) ? around : row
    // Opening a folded section alone leaves the keys dead until it has rows
    if (target) await tree.reveal(target, { select: false, focus: true })
    else await vscode.commands.executeCommand(`${LIST}.focus`)
  }

  return {
    get isVisible() {
      return tree.visible
    },
    get projects() {
      return projectRows()
    },
    get rows() {
      return rows.flatMap((row) =>
        row.kind === 'group' && !folds.isFolded(row.group)
          ? [row, ...row.projects]
          : [row],
      )
    },
    get folded() {
      return rows.filter(isFoldedGroup)
    },
    get selected() {
      return tree.selection
    },
    get draws() {
      return draws
    },
    get isSettled() {
      return performance.now() - lastDraw > SETTLED_MS
    },
    refresh,
    redraw,
    onDidRefresh: refreshed.event,
    showWaiting(next, reason) {
      const isNew = !isSame(counts, next)
      counts = next
      why = reason
      drawAround()
      if (isNew) redraw()
    },
    async focus() {
      await refresh()
      const here = openFolder()
      const real = here && realFolder(here)
      await moveTo(
        projectRows().find((project) => project.real === real) ?? rows[0],
      )
    },
    focusRow: (key) =>
      moveTo((key === undefined ? undefined : rowOf(key)) ?? rows[0]),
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
