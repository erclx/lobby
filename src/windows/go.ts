import * as vscode from 'vscode'

import { realFolder } from '../list/folder'
import { projectName } from '../list/projects'
import type { OpenWindow, Roster } from './roster'

/** A project that takes longer than this counts as not opened. */
const PATIENCE_MS = 20_000

/** A second click this soon belongs to the first. */
const DOUBLE_CLICK_MS = 500

const TRY_AGAIN = 'Try again'

/** Where the keyboard was when it came to the list. */
export type Origin = 'editor' | 'terminal'

export type ProjectState = 'here' | 'opening' | 'open' | 'closed'

export interface Switcher extends vscode.Disposable {
  /** Fires when a project's state can have changed. */
  readonly onDidChange: vscode.Event<void>
  /** Settles once the other windows had time to say what they have open. */
  readonly ready: Promise<void>
  /** Where a project stands, given the folder its links lead to. */
  stateOf(real: string): ProjectState
  /** Whether the keyboard came to the list and nothing says it left. */
  readonly isOnTheList: boolean
  /** Remembers where the keyboard comes from, for one way back. */
  enterTheList(origin: Origin): void
  /** Puts the keyboard back where it came from, and leaves no row selected. */
  leaveTheList(): Promise<void>
  /** Brings a project's window to the front, or opens one. */
  go(folder: string): Promise<void>
  /** Drops a project that is opening, so nothing is said about it later. */
  stopWaiting(folder: string): void
}

interface Opening {
  uri: vscode.Uri
  /** Settles once VS Code has made the window. */
  asked: Promise<void>
  timer: NodeJS.Timeout
}

/** What this window has open. */
export function thisWindow(): OpenWindow {
  const folders = (vscode.workspace.workspaceFolders ?? []).filter(
    ({ uri }) => uri.scheme === 'file',
  )
  const address = vscode.workspace.workspaceFile ?? folders[0]?.uri
  return {
    folders: folders.map(({ uri }) => uri.fsPath),
    address: address?.toString() ?? '',
    ...(vscode.workspace.name && { name: vscode.workspace.name }),
  }
}

export function createSwitcher(roster: Roster): Switcher {
  const opening = new Map<string, Opening>()
  const changed = new vscode.EventEmitter<void>()
  let here = thisWindow().folders.map(realFolder)
  let origin: Origin | undefined
  let last = { real: '', at: -Infinity }

  function drop(real: string): boolean {
    clearTimeout(opening.get(real)?.timer)
    return opening.delete(real)
  }

  function dropArrived(): void {
    for (const real of [...opening.keys()]) {
      if (roster.windowOf(real)) drop(real)
    }
    changed.fire()
  }

  async function giveUp(folder: string, real: string): Promise<void> {
    // Some folders send no events, so the window can be there unnoticed
    await roster.look()
    if (roster.windowOf(real)) dropArrived()
    if (!drop(real)) return
    changed.fire()
    // The window can be open with Lobby turned off, so this names no failure
    const pressed = await vscode.window.showWarningMessage(
      `Lobby has not heard from ${projectName(folder)} after ${PATIENCE_MS / 1000} seconds.`,
      TRY_AGAIN,
    )
    if (pressed) await go(folder)
  }

  function openWindow(uri: vscode.Uri): Thenable<unknown> {
    // VS Code goes back to a window that has this open, whatever this says
    return vscode.commands.executeCommand('vscode.openFolder', uri, {
      forceNewWindow: true,
    })
  }

  /** Goes to a project's window by its own address, or opens this one. */
  async function reach(real: string, uri: vscode.Uri): Promise<void> {
    const window = roster.windowOf(real)
    await openWindow(window ? vscode.Uri.parse(window.address, true) : uri)
  }

  /** Asks every window once more first, since one can have been too busy. */
  async function lookAndReach(real: string, uri: vscode.Uri): Promise<void> {
    await roster.look()
    await reach(real, uri)
  }

  async function go(folder: string): Promise<void> {
    const real = realFolder(folder)
    const now = performance.now()
    if (last.real === real && now - last.at < DOUBLE_CLICK_MS) return
    last = { real, at: now }
    if (here.includes(real)) return
    const uri = vscode.Uri.file(folder)
    if (roster.windowOf(real)) return reach(real, uri)
    const waiting = opening.get(real)
    if (waiting) {
      // VS Code has to know the first window before it can go back to it
      await waiting.asked
      return reach(real, waiting.uri)
    }
    const asked = lookAndReach(real, uri)
    const timer = setTimeout(() => void giveUp(folder, real), PATIENCE_MS)
    opening.set(real, { uri, asked, timer })
    changed.fire()
    await asked
  }

  const subscriptions = vscode.Disposable.from(
    changed,
    { dispose: roster.watch(dropArrived) },
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      here = thisWindow().folders.map(realFolder)
      changed.fire()
    }),
    // Somebody who went on to a file wants to come back to it
    vscode.window.onDidChangeTextEditorSelection(({ kind }) => {
      // Output that scrolls moves a selection too, with nobody there
      const { Keyboard, Mouse } = vscode.TextEditorSelectionChangeKind
      if (kind === Keyboard || kind === Mouse) origin = undefined
    }),
  )

  return {
    onDidChange: changed.event,
    ready: roster.ready,

    stateOf(real) {
      if (here.includes(real)) return 'here'
      if (opening.has(real)) return 'opening'
      return roster.windowOf(real) ? 'open' : 'closed'
    },

    get isOnTheList() {
      return origin !== undefined
    },

    enterTheList(from) {
      origin = from
    },

    async leaveTheList() {
      const hasTerminal = vscode.window.terminals.length > 0
      const goesToTerminal = origin === 'terminal' && hasTerminal
      origin = undefined
      // A selected row would join the next Ctrl+click
      await vscode.commands.executeCommand('list.clear')
      if (goesToTerminal) {
        await vscode.commands.executeCommand('workbench.action.terminal.focus')
        return
      }
      await vscode.commands.executeCommand(
        'workbench.action.focusActiveEditorGroup',
      )
      const hasEditor = vscode.window.tabGroups.all.some(
        ({ tabs }) => tabs.length > 0,
      )
      if (hasEditor || !hasTerminal) return
      // Focusing the terminal would open a panel somebody hid, and this does not
      await vscode.commands.executeCommand('workbench.action.navigateDown')
    },

    go,

    stopWaiting(folder) {
      if (drop(realFolder(folder))) changed.fire()
    },

    dispose() {
      for (const real of [...opening.keys()]) drop(real)
      subscriptions.dispose()
    },
  }
}
