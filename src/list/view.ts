import { homedir } from 'node:os'

import * as vscode from 'vscode'

import { isGone, realFolder } from './folder'
import {
  isListed,
  type ProjectList,
  projectName,
  shortFolder,
  tellApart,
} from './projects'
import { ListError, NEWER_LIST, type Store } from './store'

const LIST = 'lobby.list'

export interface ProjectRow {
  kind: 'project'
  folder: string
  isGone: boolean
  /** Where it is, when another project has the same name. */
  where: string | undefined
}

interface AddRow {
  kind: 'add'
  folder: string
}

type Row = ProjectRow | AddRow

export interface ListView extends vscode.Disposable {
  readonly isVisible: boolean
  /** The projects as they show now, for a command that offers a choice. */
  readonly projects: readonly ProjectRow[]
  /** Reads the list again and draws it. */
  refresh(): Promise<void>
  /** Puts the keyboard on the open project, or else on the first row. */
  focus(): Promise<void>
}

/** The folder this window has open, the first one when it has several. */
export function openFolder(): string | undefined {
  return vscode.workspace.workspaceFolders?.find(
    ({ uri }) => uri.scheme === 'file',
  )?.uri.fsPath
}

async function buildRows(list: ProjectList): Promise<Row[]> {
  // Two rows of one path would stop VS Code from drawing any
  const projects = [
    ...new Map(
      list.projects.map((project) => [project.path, project]),
    ).values(),
  ]
  const rows: Row[] = await Promise.all(
    projects.map(async (project) => ({
      kind: 'project' as const,
      folder: project.path,
      isGone: await isGone(project.path),
      where: tellApart(project, projects, homedir()),
    })),
  )
  const here = openFolder()
  if (rows.length > 0 && here && !isListed(list, here, realFolder)) {
    rows.unshift({ kind: 'add', folder: here })
  }
  return rows
}

function drawProject({ folder, isGone, where }: ProjectRow): vscode.TreeItem {
  const item = new vscode.TreeItem(projectName(folder))
  const state = isGone ? ['folder not found'] : []
  item.id = folder
  item.description = [...state, ...(where ? [where] : [])].join(', ')
  item.tooltip = [
    projectName(folder),
    ...state,
    shortFolder(folder, homedir()),
  ].join(', ')
  item.iconPath = new vscode.ThemeIcon(
    'window',
    isGone ? new vscode.ThemeColor('disabledForeground') : undefined,
  )
  item.contextValue = isGone ? 'projectGone' : 'project'
  return item
}

function drawAdd({ folder }: AddRow): vscode.TreeItem {
  const item = new vscode.TreeItem('Add this project')
  item.description = projectName(folder)
  item.tooltip = `Add this project, ${shortFolder(folder, homedir())}`
  item.iconPath = new vscode.ThemeIcon('add')
  item.command = {
    command: 'lobby.addThisProject',
    title: 'Add this project',
  }
  return item
}

export function createListView(store: Store): ListView {
  let rows: readonly Row[] = []
  let reads = 0
  const changed = new vscode.EventEmitter<void>()
  const tree = vscode.window.createTreeView<Row>(LIST, {
    treeDataProvider: {
      onDidChangeTreeData: changed.event,
      getChildren: (row) => (row ? [] : [...rows]),
      // VS Code asks for it before it can go to a row
      getParent: () => undefined,
      getTreeItem: (row) =>
        row.kind === 'add' ? drawAdd(row) : drawProject(row),
    },
  })

  async function read(): Promise<{
    rows: Row[]
    state: 'ready' | 'unreadable'
    message?: string
  }> {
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

  async function refresh(): Promise<void> {
    reads += 1
    const mine = reads
    const next = await read()
    // A later read can finish first, and an older one must not cover it
    if (mine !== reads) return
    rows = next.rows
    tree.message = next.message
    await vscode.commands.executeCommand(
      'setContext',
      'lobby.listState',
      next.state,
    )
    changed.fire()
  }

  return {
    get isVisible() {
      return tree.visible
    },
    get projects() {
      return rows.filter((row) => row.kind === 'project')
    },
    refresh,
    async focus() {
      await refresh()
      const here = openFolder()
      const real = here && realFolder(here)
      const row =
        rows.find(({ folder }) => realFolder(folder) === real) ?? rows[0]
      // Opening a folded section alone leaves the keys dead until it has rows
      if (row) await tree.reveal(row, { select: false, focus: true })
      else await vscode.commands.executeCommand(`${LIST}.focus`)
    },
    dispose() {
      tree.dispose()
      changed.dispose()
    },
  }
}
