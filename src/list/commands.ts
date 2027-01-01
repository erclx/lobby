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
import {
  createGroupCommands,
  isGroup,
  projectInFront,
  type Target,
} from './group-commands'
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
  type GroupRow,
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
  /** Set on a key that goes into a group, and never folds one. */
  unfold?: boolean
}

function isFromList(target?: Target | FromList): target is FromList {
  return target !== undefined && 'from' in target && target.from === 'list'
}

interface Choice extends vscode.QuickPickItem {
  /** The project's folder, missing on the item that browses for one. */
  folder?: string
  /** Set on the item that makes a group, with the name typed for it. */
  newGroup?: { name?: string }
}

function browseChoice(): Choice {
  return {
    label: 'Browse for a folder',
    iconPath: new vscode.ThemeIcon('folder-opened'),
  }
}

/**
 * Offers a group by the name typed. The name stays out of the label, since VS
 * Code sorts by how well a label fits, and a project that fits comes first.
 */
function groupChoice(typed: string): Choice {
  const name = typed.trim()
  const label = 'New group'
  const iconPath = new vscode.ThemeIcon('add')
  if (label.toLowerCase().startsWith(name.toLowerCase())) {
    return { label, iconPath, newGroup: {} }
  }
  return {
    label,
    iconPath,
    description: `called ${name}`,
    alwaysShow: true,
    newGroup: { name },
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
  box.title = 'Add a project or a group'
  box.placeholder = 'Type a project name, or make a group'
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
    const projects = found
      .filter((project) => !known.has(realFolder(project)))
      .map(choiceOf)
    const offer = (typed: string) => {
      box.items = [
        ...projects,
        groupChoice(typed),
        // Shown for any text once the search is over, and never picked before it
        { ...browseChoice(), alwaysShow: true },
      ]
    }
    offer(box.value)
    box.onDidChangeValue(offer)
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

  /** Saves a change that the rows show, and speaks when they do not. */
  async function saveInSight(
    rule: (list: ProjectList) => Answer,
  ): Promise<boolean> {
    const { changed, says } = await save(rule)
    if (!changed || !view.isVisible) {
      void vscode.window.showInformationMessage(says)
    }
    return changed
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
  function add(folder: string): Promise<boolean> {
    return saveInSight((list) =>
      addProject(list, folder, randomUUID(), realFolder),
    )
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

  const groups = createGroupCommands({
    store,
    save,
    saveInSight,
    sayWithUndo,
  })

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
  async function clickRow(place?: number, unfold = false): Promise<void> {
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
      await vscode.commands.executeCommand(
        unfold ? 'list.expand' : 'list.toggleExpand',
      )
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

  async function takeOffByKey(): Promise<void> {
    const row = await keyboard.ask()
    // Never the project in front instead, which the person did not point at
    if (row && row.kind !== 'add') await takeOffRow(row)
  }

  /** Takes off a row, and puts the keyboard on what comes in its place. */
  async function takeOffRow(row: ProjectRow | GroupRow): Promise<void> {
    const { rows } = view
    const place = rows.findIndex(({ key }) => key === row.key)
    const next = rows[place + 1] ?? rows[place - 1]
    if (row.kind === 'project') await takeOff(row.folder)
    else await groups.remove(row.group)
    const [first] = row.kind === 'group' ? row.projects : []
    await view.focusRow((first ?? next)?.key)
  }

  /** Carries the row the keyboard is on along, by the number typed before it. */
  async function moveByKey(by: number): Promise<void> {
    const row = await keyboard.ask()
    if (!row || row.kind === 'add') return
    // Nothing to say at either end, where the row in sight does not move
    const { changed } = await save(groups.moving(row, by))
    if (changed) await view.focusRow(row.key)
  }

  async function move(target: Target | undefined, by: number): Promise<void> {
    const folder = target ? undefined : projectInFront()
    const moving = target ?? (folder === undefined ? undefined : { folder })
    if (moving) await saveInSight(groups.moving(moving, by))
  }

  /** Goes into a group, and does what a click does on any other row. */
  async function goInto(): Promise<void> {
    const row = await keyboard.waitFor()
    if (!row) return
    await vscode.commands.executeCommand(
      row.kind === 'group' ? 'list.expand' : 'list.select',
    )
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
    await saveInSight((now) =>
      setIcon(now, project.path, choice.icon, randomUUID()),
    )
  }

  function takeItBack(): Promise<void> {
    return keyboard.inTurn(() => undo())
  }

  /** The project a command means, which is the one in front without a row. */
  function folderOf(target?: Target): string | undefined {
    if (!target) return projectInFront()
    return isGroup(target) ? undefined : target.folder
  }

  function groupOf(target?: Target): string | undefined {
    return target && isGroup(target) ? target.group : undefined
  }

  /** Notes a click on a trash can, and says whether the last was a moment ago. */
  function isSecondClick(target?: Target): boolean {
    const now = performance.now()
    const isSecond = target !== undefined && now - lastTaken < DOUBLE_CLICK_MS
    if (!isSecond) lastTaken = now
    return isSecond
  }

  const commands: Record<string, (row?: Target) => Promise<void>> = {
    async addProject() {
      const folder = searched()
      const { list } = await store.read()
      const choice = (await isGone(folder))
        ? { folder: undefined }
        : await chooseProject(list, folder)
      if (!choice) return
      if ('newGroup' in choice) {
        await groups.make(choice.newGroup?.name)
        return
      }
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
      if (isSecondClick(row)) return
      const folder = folderOf(row)
      if (folder) await takeOff(folder)
    },
    async findTheFolder(row) {
      const from = row ? folderOf(row) : await chooseGone()
      if (from) await findFolder(from)
    },
    async goToTheProject(row) {
      if (!row) return search(false)
      const folder = folderOf(row)
      if (folder) await goTo(folder, 'kind' in row || switcher.isOnTheList)
    },
    searchTheList: () => search(false),
    async changeTheIcon(row) {
      const folder = folderOf(row)
      if (folder) await changeIcon(folder)
    },
    async closeTheWindow(row) {
      const folder = folderOf(row)
      if (folder) await closeWindow(folder)
    },
    moveItUp: (row) => move(row, -1),
    moveItDown: (row) => move(row, 1),
    async moveToGroup(row) {
      const folder = folderOf(row)
      if (folder) await groups.moveToGroup(folder)
    },
    async newGroup() {
      await groups.make()
    },
    renameTheGroup: (row) => groups.rename(groupOf(row)),
    async ungroup(row) {
      if (!isSecondClick(row)) await groups.remove(groupOf(row))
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

  /** Runs a command on the project the keyboard is on, or says why not. */
  function onItsRow(
    run: (row: ProjectRow) => Promise<void>,
    sayOnGroup?: string,
  ) {
    return async () => {
      const row = await keyboard.inTurn(keyboard.ask)
      if (row?.kind === 'project') await run(row)
      else if (row?.kind === 'group' && sayOnGroup) {
        void vscode.window.showInformationMessage(sayOnGroup)
      }
    }
  }

  /** Leaves the keyboard on a row that a box took it from. */
  async function goBackTo(key: string): Promise<void> {
    await keyboard.inTurn(() => view.focusRow(key))
  }

  /** Runs a command once the keys before it can no longer close its box. */
  function afterTheRest(run: () => Promise<void>) {
    return async () => {
      await keyboard.settled()
      await run()
    }
  }

  /** What a key in the list does instead, given the number typed before it. */
  const byKey: Record<
    string,
    (count?: number, args?: FromList) => Promise<void>
  > = {
    takeItOffTheList: () => keyboard.inTurn(takeOffByKey),
    findTheFolder: onItsRow(({ folder }) => findFolder(folder)),
    changeTheIcon: onItsRow(
      ({ folder }) => changeIcon(folder),
      'A group has no icon.',
    ),
    closeTheWindow: onItsRow(({ folder }) => closeWindow(folder)),
    // At once, or a key pressed right after it would go first
    undo: takeItBack,
    goToTheProject: (count, args) =>
      keyboard.inTurn(() =>
        args?.unfold && count === undefined
          ? goInto()
          : clickRow(count, args?.unfold),
      ),
    moveItUp: (count = 1) => keyboard.inTurn(() => moveByKey(-count)),
    moveItDown: (count = 1) => keyboard.inTurn(() => moveByKey(count)),
    moveToGroup: onItsRow(async ({ folder, key }) => {
      if (await groups.moveToGroup(folder)) await goBackTo(key)
    }, 'A group cannot go into a group.'),
    newGroup: afterTheRest(async () => {
      const key = await groups.make()
      if (key) await goBackTo(key)
    }),
    async renameTheGroup() {
      const row = await keyboard.inTurn(keyboard.ask)
      if (row?.kind === 'group') await groups.rename(row.group)
      else if (row?.kind === 'project') {
        void vscode.window.showInformationMessage(
          'Only a group can be renamed.',
        )
      }
    },
    ungroup: () =>
      keyboard.inTurn(async () => {
        const row = await keyboard.ask()
        if (row?.kind === 'group') await takeOffRow(row)
      }),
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
          return (byKey[name] ?? afterTheRest(run))(count, target)
        }),
      rowCommands.has(`lobby.${name}`) ? sayLostRow : undefined,
    ),
  )
}
