import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'

import * as vscode from 'vscode'

import type { CloseWindow } from '../windows/close'
import { DesktopError } from '../windows/desktop'
import type { Switcher } from '../windows/go'
import type { LineUp } from '../windows/line-up'
import type { PutBack } from '../windows/spot'
import { chooseIcon } from './choose-icon'
import { registerCommand } from './command'
import { isGone, realFolder } from './folder'
import type { KeyboardRow } from './keyboard-row'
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
} from './projects'
import { findProjects, searchFolder } from './search'
import { ListError, NEWER_LIST, type Store } from './store'
import type { TypedNumber } from './typed-number'
import { rememberLineUp, undoChange } from './undo'
import {
  clickOn,
  type ListView,
  openFolder,
  type ProjectRow,
  type Row,
} from './view'

/** A second click this soon was meant for the row that just went. */
const DOUBLE_CLICK_MS = 500

const OPEN_FILE = 'Open the list file'

const FIND_FOLDER = 'Find the folder'

const LOST_ROW =
  'The list was just changing, so that click did nothing. Try again.'

const NO_LINE_UP = 'Lobby can line up windows on Windows only, for now.'

/** What a key in the list passes, so it means the row the keyboard is on. */
interface FromList {
  from: 'list'
}

/** What a command acts on, being a row of the list or a folder alone. */
type Target = ProjectRow | { folder: string }

function isFromList(target?: Target | FromList): target is FromList {
  return target !== undefined && 'from' in target && target.from === 'list'
}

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
    if (error instanceof DesktopError) {
      void vscode.window.showErrorMessage(error.message)
      return
    }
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

/** What the commands work with. */
interface Parts {
  store: Store
  view: ListView
  switcher: Switcher
  /** Missing where Lobby cannot move windows. */
  lineUp: LineUp | undefined
  closeWindow: CloseWindow
  keyboard: KeyboardRow<Row>
  number: TypedNumber
  /**
   * Each command that a row's menu or icon can run, by its full name. VS Code
   * passes an empty row for a click that comes while it draws them again.
   */
  rowCommands: ReadonlySet<string>
}

export function registerCommands({
  store,
  view,
  switcher,
  lineUp,
  closeWindow,
  keyboard,
  number,
  rowCommands,
}: Parts): vscode.Disposable[] {
  let lastTaken = -Infinity

  async function save(
    rule: (list: ProjectList) => Answer,
  ): Promise<{ changed: boolean; says: string }> {
    const outcome = await store.change(rule)
    await view.refresh()
    return outcome
  }

  async function remember(
    windows: readonly PutBack[],
    id: string,
  ): Promise<void> {
    await save((list) => ({
      list: rememberLineUp(list, windows, id),
      says: '',
    }))
  }

  /** Puts windows back, and keeps the undo when that fails. */
  async function putBack(windows: readonly PutBack[]): Promise<string> {
    if (!lineUp) return NO_LINE_UP
    try {
      return await lineUp.putBack(windows)
    } catch (error) {
      await remember(windows, randomUUID())
      throw error
    }
  }

  async function undo(id?: string): Promise<void> {
    const windows: PutBack[] = []
    const { says } = await save((list) => {
      const answer = undoChange(list, realFolder, id)
      windows.push(...(answer.windows ?? []))
      return answer
    })
    void vscode.window.showInformationMessage(
      windows.length > 0 ? await putBack(windows) : says,
    )
  }

  function sayWithUndo(says: string, id: string): void {
    void vscode.window
      .showInformationMessage(says, 'Undo')
      .then(async (pressed) => {
        if (pressed) await explain(store, () => undo(id))
      })
  }

  /** Adds a project, and says whether it was new. */
  async function add(folder: string): Promise<boolean> {
    const { changed, says } = await save((list) =>
      addProject(list, folder, randomUUID(), realFolder),
    )
    // The new row says it, unless the section is out of sight
    if (!changed || !view.isVisible) {
      void vscode.window.showInformationMessage(says)
    }
    return changed
  }

  async function findFolder(from: string): Promise<void> {
    const to = await browse(
      `Find the folder of ${projectName(from)}`,
      'Use this folder',
    )
    if (!to) return
    const { changed, says } = await save((list) =>
      pointProject(list, from, to, randomUUID(), realFolder),
    )
    if (!changed) void vscode.window.showInformationMessage(says)
  }

  function sayGone(folder: string): void {
    void vscode.window
      .showWarningMessage(
        `The folder of ${projectName(folder)} was not found.`,
        FIND_FOLDER,
      )
      .then(async (pressed) => {
        if (pressed) await explain(store, () => findFolder(folder))
      })
  }

  async function chooseTarget(): Promise<string | undefined> {
    if (view.projects.length === 0) {
      void vscode.window.showInformationMessage('Add a project first.')
      return undefined
    }
    const choice = await vscode.window.showQuickPick(
      view.projects.map(({ folder }) => choiceOf(folder)),
      { placeHolder: 'Pick the project to go to' },
    )
    return choice?.folder
  }

  /** Asks which project to go to, whether or not the list has the keyboard. */
  async function search(isOnTheList: boolean): Promise<void> {
    const folder = await chooseTarget()
    // A box gives the keyboard back to where it was, which can be the list
    if (folder) await goTo(folder, isOnTheList || switcher.isOnTheList)
  }

  /** Does what a click does, on the keyboard's row or the one in this place. */
  async function clickRow(place?: number): Promise<void> {
    if (place === undefined) {
      await vscode.commands.executeCommand('list.select')
      return
    }
    const row = view.rows[place - 1]
    if (!row) {
      void vscode.window.showInformationMessage(`There is no row ${place}.`)
      return
    }
    if (row.kind === 'group') {
      await view.focusRow(row.key)
      await vscode.commands.executeCommand('list.toggleExpand')
      return
    }
    const { command, arguments: args = [] } = clickOn(row)
    // Not waited for, as after a click, or the next key would wait for a window
    void vscode.commands.executeCommand(command, ...args)
  }

  async function goTo(folder: string, isOnTheList: boolean): Promise<void> {
    if (await isGone(folder)) {
      sayGone(folder)
      await view.refresh()
      return
    }
    if (isOnTheList) await switcher.leaveTheList()
    await switcher.go(folder)
  }

  async function takeOff(folder: string): Promise<void> {
    const id = randomUUID()
    const { changed, says } = await save((list) =>
      removeProject(list, folder, id, realFolder),
    )
    const real = realFolder(folder)
    // Another row can lead to the same folder, and still waits for it
    if (!view.projects.some((project) => project.real === real)) {
      switcher.stopWaiting(folder)
    }
    if (changed) sayWithUndo(says, id)
    else void vscode.window.showInformationMessage(says)
  }

  /** Takes off the row the keyboard is on, and goes to the next or the last. */
  async function takeOffByKey(): Promise<void> {
    const row = await keyboard.ask()
    // Never the project in front instead, which the person did not point at
    if (row?.kind !== 'project') return
    const { rows } = view
    const place = rows.findIndex(({ key }) => key === row.key)
    const next = rows[place + 1] ?? rows[place - 1]
    await takeOff(row.folder)
    await view.focusRow(next?.key)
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

  async function changeIcon(folder: string): Promise<void> {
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
  }

  function takeItBack(): Promise<void> {
    return keyboard.inTurn(() => undo())
  }

  const commands: Record<string, (row?: Target) => Promise<void>> = {
    async addProject() {
      const folder = searched()
      const { list } = await store.read()
      const choice = (await isGone(folder))
        ? { folder: undefined }
        : await chooseProject(list, folder)
      if (!choice) return
      const picked = choice.folder ?? (await browse('Add project', 'Add'))
      if (!picked || !(await add(picked))) return
      await switcher.leaveTheList()
      await switcher.go(picked)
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
      if (from) await findFolder(from)
    },
    async goToTheProject(row) {
      if (!row) return search(false)
      await goTo(row.folder, 'kind' in row || switcher.isOnTheList)
    },
    searchTheList: () => search(false),
    async changeTheIcon(row) {
      const folder = row?.folder ?? openFolder()
      if (folder) await changeIcon(folder)
      else void vscode.window.showInformationMessage('Open a project first.')
    },
    async closeTheWindow(row) {
      const folder = row?.folder ?? openFolder()
      if (folder) await closeWindow(folder)
      else void vscode.window.showInformationMessage('Open a project first.')
    },
    async lineUpWindows() {
      if (!lineUp) {
        void vscode.window.showInformationMessage(NO_LINE_UP)
        return
      }
      const { list, isNewer } = await store.read()
      // Windows that moved with nothing to undo them would be lost
      if (isNewer) throw new ListError('newer', NEWER_LIST)
      const listed = new Set(list.projects.map(({ path }) => realFolder(path)))
      const { says, windows } = await lineUp.run((folder) =>
        listed.has(realFolder(folder)),
      )
      if (windows.length === 0) {
        void vscode.window.showInformationMessage(says)
        return
      }
      const id = randomUUID()
      await remember(windows, id)
      sayWithUndo(says, id)
    },
    undo: takeItBack,
    openTheListFile: () => openListFile(store),
  }

  /** Runs a command as a click on the row the keyboard is on would. */
  function onItsRow(run: (row: ProjectRow) => Promise<void>) {
    return async () => {
      const row = await keyboard.inTurn(keyboard.ask)
      if (row?.kind === 'project') await run(row)
    }
  }

  /** Runs a command once the keys before it can no longer close its box. */
  function afterTheRest(run: () => Promise<void>) {
    return async () => {
      await keyboard.settled()
      await run()
    }
  }

  /** What a key in the list does instead, given the number typed before it. */
  const byKey: Record<string, (count?: number) => Promise<void>> = {
    takeItOffTheList: () => keyboard.inTurn(takeOffByKey),
    findTheFolder: onItsRow(({ folder }) => findFolder(folder)),
    changeTheIcon: onItsRow(({ folder }) => changeIcon(folder)),
    closeTheWindow: onItsRow(({ folder }) => closeWindow(folder)),
    // At once, or a key pressed right after it would go first
    undo: takeItBack,
    goToTheProject: (count) => keyboard.inTurn(() => clickRow(count)),
    searchTheList: afterTheRest(() => search(true)),
  }

  /** Never the project in front instead, which nobody clicked. */
  async function sayLostRow(): Promise<void> {
    void vscode.window.showInformationMessage(LOST_ROW)
  }

  return Object.entries(commands).map(([name, run]) =>
    registerCommand(
      name,
      (target?: Target | FromList) =>
        explain(store, () => {
          // Used up by a key that has no use for it, so `3dd` takes off one
          const count = number.take()
          if (!isFromList(target)) return run(target)
          return (byKey[name] ?? afterTheRest(run))(count)
        }),
      rowCommands.has(`lobby.${name}`) ? sayLostRow : undefined,
    ),
  )
}
