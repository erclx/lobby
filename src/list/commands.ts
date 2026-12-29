import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'

import * as vscode from 'vscode'

import { chooseIcon } from './choose-icon'
import { isGone, realFolder } from './folder'
import {
  addProject,
  type Answer,
  findProject,
  pointProject,
  type ProjectList,
  projectName,
  removeProject,
  setIcon,
  shortFolder,
  undoChange,
} from './projects'
import { findProjects, searchFolder } from './search'
import { ListError, type Store } from './store'
import { type ListView, openFolder, type ProjectRow } from './view'

/** A second click this soon was meant for the row that just went. */
const DOUBLE_CLICK_MS = 500

const OPEN_FILE = 'Open the list file'

interface Choice extends vscode.QuickPickItem {
  /** The project's folder, missing on the item that browses for one. */
  folder?: string
}

function browseChoice(): Choice {
  return {
    label: 'Browse for a folder',
    iconPath: new vscode.ThemeIcon('folder-opened'),
  }
}

function searched(): string {
  const setting = vscode.workspace
    .getConfiguration('lobby')
    .get<string>('searchFolder', '~/repos')
  return searchFolder(setting, homedir())
}

async function browse(
  title: string,
  openLabel: string,
): Promise<string | undefined> {
  const start = searched()
  const [picked] =
    (await vscode.window.showOpenDialog({
      title,
      openLabel,
      canSelectFiles: false,
      canSelectFolders: true,
      defaultUri: vscode.Uri.file((await isGone(start)) ? homedir() : start),
    })) ?? []
  return picked?.fsPath
}

function choiceOf(folder: string): Choice {
  return {
    label: projectName(folder),
    description: shortFolder(path.dirname(folder), homedir()),
    iconPath: new vscode.ThemeIcon('window'),
    folder,
  }
}

/** Shows the box at once and fills it in, since a search can take a while. */
async function chooseProject(
  list: ProjectList,
  folder: string,
): Promise<Choice | undefined> {
  const box = vscode.window.createQuickPick<Choice>()
  box.title = 'Add project'
  box.placeholder = 'Type a project name'
  box.busy = true
  box.items = [browseChoice()]
  const chosen = new Promise<Choice | undefined>((resolve) => {
    box.onDidAccept(() => {
      const [choice] = box.selectedItems
      if (!choice) return
      resolve(choice)
      box.hide()
    })
    box.onDidHide(() => resolve(undefined))
  })
  box.show()
  void findProjects(folder).then((found = []) => {
    const known = new Set(list.projects.map(({ path }) => realFolder(path)))
    box.items = [
      ...found
        .filter((project) => !known.has(realFolder(project)))
        .map(choiceOf),
      // Shown for any text once the search is over, and never picked before it
      { ...browseChoice(), alwaysShow: true },
    ]
    box.busy = false
  })
  try {
    return await chosen
  } finally {
    box.dispose()
  }
}

/** Runs a command, and puts what stopped it in words with a way forward. */
async function explain(store: Store, work: () => Promise<void>): Promise<void> {
  try {
    await work()
  } catch (error) {
    if (!(error instanceof ListError)) throw error
    const ways = error.code === 'unreadable' ? [OPEN_FILE] : []
    void vscode.window
      .showErrorMessage(error.message, ...ways)
      .then(async (way) => {
        if (way) await openListFile(store)
      })
  }
}

async function openListFile({ file }: Store): Promise<void> {
  await vscode.window.showTextDocument(vscode.Uri.file(file))
}

export function registerCommands(
  store: Store,
  view: ListView,
): vscode.Disposable[] {
  let lastTaken = -Infinity

  async function save(
    rule: (list: ProjectList) => Answer,
  ): Promise<{ changed: boolean; says: string }> {
    const outcome = await store.change(rule)
    await view.refresh()
    return outcome
  }

  async function undo(id?: string): Promise<void> {
    const { says } = await save((list) => undoChange(list, realFolder, id))
    void vscode.window.showInformationMessage(says)
  }

  async function add(folder: string): Promise<void> {
    const { changed, says } = await save((list) =>
      addProject(list, folder, randomUUID(), realFolder),
    )
    // The new row says it, unless the section is out of sight
    if (!changed || !view.isVisible) {
      void vscode.window.showInformationMessage(says)
    }
  }

  async function takeOff(folder: string): Promise<void> {
    const id = randomUUID()
    const { changed, says } = await save((list) =>
      removeProject(list, folder, id, realFolder),
    )
    void vscode.window
      .showInformationMessage(says, ...(changed ? ['Undo'] : []))
      .then(async (pressed) => {
        if (pressed) await explain(store, () => undo(id))
      })
  }

  async function chooseGone(): Promise<string | undefined> {
    const gone = view.projects.filter((project) => project.isGone)
    if (gone.length === 0) {
      void vscode.window.showInformationMessage(
        'Every project on the list has its folder.',
      )
      return undefined
    }
    const choice = await vscode.window.showQuickPick(
      gone.map(({ folder }) => choiceOf(folder)),
      { placeHolder: 'Pick the project whose folder moved' },
    )
    return choice?.folder
  }

  const commands: Record<string, (row?: ProjectRow) => Promise<void>> = {
    async addProject() {
      const folder = searched()
      const { list } = await store.read()
      const choice = (await isGone(folder))
        ? { folder: undefined }
        : await chooseProject(list, folder)
      if (!choice) return
      const picked = choice.folder ?? (await browse('Add project', 'Add'))
      if (picked) await add(picked)
    },
    async addThisProject() {
      const here = openFolder()
      if (here) await add(here)
      else void vscode.window.showInformationMessage('Open a project first.')
    },
    async takeItOffTheList(row) {
      const now = performance.now()
      if (row && now - lastTaken < DOUBLE_CLICK_MS) return
      lastTaken = now
      const folder = row?.folder ?? openFolder()
      if (folder) await takeOff(folder)
      else void vscode.window.showInformationMessage('Open a project first.')
    },
    async findTheFolder(row) {
      const from = row?.folder ?? (await chooseGone())
      if (!from) return
      const to = await browse(
        `Find the folder of ${projectName(from)}`,
        'Use this folder',
      )
      if (!to) return
      const { changed, says } = await save((list) =>
        pointProject(list, from, to, randomUUID(), realFolder),
      )
      if (!changed) void vscode.window.showInformationMessage(says)
    },
    async changeTheIcon(row) {
      const folder = row?.folder ?? openFolder()
      if (!folder) {
        void vscode.window.showInformationMessage('Open a project first.')
        return
      }
      const { list } = await store.read()
      const project = findProject(list, folder, realFolder)
      if (!project) {
        void vscode.window.showInformationMessage(
          `${projectName(folder)} is not on the list.`,
        )
        return
      }
      const choice = await chooseIcon(project)
      if (!choice) return
      const { changed, says } = await save((now) =>
        setIcon(now, project.path, choice.icon, randomUUID()),
      )
      // The row shows it, unless the section is out of sight
      if (!changed || !view.isVisible) {
        void vscode.window.showInformationMessage(says)
      }
    },
    undo: () => undo(),
    openTheListFile: () => openListFile(store),
  }
  return Object.entries(commands).map(([name, run]) =>
    vscode.commands.registerCommand(`lobby.${name}`, (row?: ProjectRow) =>
      explain(store, () => run(row)),
    ),
  )
}
