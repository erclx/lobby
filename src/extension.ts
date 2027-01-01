import { homedir } from 'node:os'

import * as vscode from 'vscode'

import type { contributes } from '../package.json'
import type { Machine } from './claude/sessions'
import { registerCommand } from './list/command'
import { registerCommands } from './list/commands'
import { showFirstRun } from './list/first-run'
import { createKeyboardRow } from './list/keyboard-row'
import { registerKeys } from './list/keys'
import { createStore, listFolder } from './list/store'
import { createTypedNumber } from './list/typed-number'
import { createListView } from './list/view'
import { createNumbers } from './waiting/numbers'
import { answerClose, createCloser } from './windows/close'
import { createDesktop, hasDesktop, startPowerShell } from './windows/desktop'
import script from './windows/desktop.ps1'
import { createSwitcher, thisWindow } from './windows/go'
import { createLineUp, type LineUp } from './windows/line-up'
import { answerFolders, createRoster, type Roster } from './windows/roster'
import { listenAsWindow, windowsFolder } from './windows/socket'

/** What Alt+L passes, by where the keyboard is when it is pressed. */
interface FocusArgs {
  from?: string
}

const LINE_UP_WIDTH = 1920

/** The width asked for, or the default for anything VS Code marks as wrong. */
function lineUpWidth(settings: vscode.WorkspaceConfiguration): number {
  const width = settings.get<unknown>('lobby.lineUpWidth')
  return typeof width === 'number' && width >= 400 ? width : LINE_UP_WIDTH
}

/** Readies lining up, or nothing where Lobby cannot reach the desktop. */
function prepareLineUp(roster: Roster): LineUp | undefined {
  const { platform, env } = process
  const { remoteName, uiKind } = vscode.env
  const isWeb = uiKind === vscode.UIKind.Web
  if (!hasDesktop({ platform, remoteName, isWeb })) return undefined
  return createLineUp({
    desktop: createDesktop(() => startPowerShell(script, platform, env), {
      home: homedir(),
      env,
    }),
    suffix: remoteName === 'wsl' ? ` [WSL: ${env.WSL_DISTRO_NAME}]` : '',
    openWindows: async () => {
      await roster.look()
      return [thisWindow(), ...roster.windows()]
    },
    look: () => {
      const settings = vscode.workspace.getConfiguration()
      return {
        separator: settings.get('window.titleSeparator', ' - '),
        width: lineUpWidth(settings),
      }
    },
  })
}

/**
 * Each command that a row's menu or icon can run. The buttons beside the title
 * stay out, since they pass no row whenever the keyboard is elsewhere.
 */
function rowCommands({
  packageJSON,
}: vscode.Extension<unknown>): ReadonlySet<string> {
  const { menus }: typeof contributes = packageJSON.contributes
  return new Set(menus['view/item/context'].map(({ command }) => command))
}

/** Lets the other windows ask this one what it has open, or to close. */
async function answerWindows(
  folder: string,
  machine: Machine,
): Promise<vscode.Disposable> {
  try {
    const answers = { ...answerFolders(thisWindow), ...answerClose(machine) }
    return { dispose: await listenAsWindow(folder, answers) }
  } catch {
    // Too long a path, say. This window can still switch, and reads as closed.
    return { dispose() {} }
  }
}

export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  const folder = listFolder(process.env, homedir())
  const windows = windowsFolder(folder)
  const machine = {
    platform: process.platform,
    home: homedir(),
    env: process.env,
  }
  const store = createStore(folder)
  const roster = createRoster(windows)
  const switcher = createSwitcher(roster)
  const view = createListView(store, switcher)
  const keyboard = createKeyboardRow({
    selected: () => view.selected,
    toggle: async () => {
      await vscode.commands.executeCommand('list.toggleSelection')
    },
    draws: () => view.draws,
    isSettled: () => view.isSettled,
  })
  const number = createTypedNumber((text) => void view.showNumber(text))
  const lineUp = prepareLineUp(roster)
  if (lineUp) {
    void vscode.commands.executeCommand('setContext', 'lobby.canLineUp', true)
  }
  context.subscriptions.push(
    switcher,
    view,
    switcher.onDidChange(() => view.redraw()),
    createNumbers(view, switcher, machine),
    ...registerCommands({
      store,
      view,
      switcher,
      lineUp,
      closeWindow: createCloser(switcher, roster, machine),
      keyboard,
      number,
      rowCommands: rowCommands(context.extension),
    }),
    ...registerKeys(view, switcher, keyboard, number),
    registerCommand('focusTheList', async (args?: FocusArgs) => {
      number.drop()
      // Pressed again on the list, it still knows the first place
      if (args?.from !== 'list' || !switcher.isOnTheList) {
        switcher.enterTheList(args?.from === 'terminal' ? 'terminal' : 'editor')
      }
      await keyboard.inTurn(view.focus)
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => view.refresh()),
    // A second way to notice a change, for a folder that sends no events
    vscode.window.onDidChangeWindowState(({ focused }) => {
      if (!focused) return
      void view.refresh()
      void roster.look()
    }),
  )
  context.subscriptions.push(await answerWindows(windows, machine))
  await showFirstRun(store)
  context.subscriptions.push({
    dispose: store.watch(() => void view.refresh()),
  })
  await view.refresh()
}
