import { homedir } from 'node:os'

import * as vscode from 'vscode'

import { registerCommands } from './list/commands'
import { showFirstRun } from './list/first-run'
import { createStore, listFolder } from './list/store'
import { createListView } from './list/view'
import { createNumbers } from './waiting/numbers'
import { createSwitcher, thisWindow } from './windows/go'
import { answerFolders, createRoster } from './windows/roster'
import { listenAsWindow, windowsFolder } from './windows/socket'

/** What Alt+L passes, by where the keyboard is when it is pressed. */
interface FocusArgs {
  from?: string
}

/** Lets the other windows ask this one what it has open. */
async function answerWindows(folder: string): Promise<vscode.Disposable> {
  try {
    return { dispose: await listenAsWindow(folder, answerFolders(thisWindow)) }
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
  const store = createStore(folder)
  const roster = createRoster(windows)
  const switcher = createSwitcher(roster)
  const view = createListView(store, switcher)
  context.subscriptions.push(
    switcher,
    view,
    switcher.onDidChange(() => view.redraw()),
    createNumbers(view, switcher, {
      platform: process.platform,
      home: homedir(),
      env: process.env,
    }),
    ...registerCommands(store, view, switcher),
    vscode.commands.registerCommand(
      'lobby.focusTheList',
      (args?: FocusArgs) => {
        // Pressed again on the list, it still knows the first place
        if (args?.from !== 'list' || !switcher.isOnTheList) {
          switcher.enterTheList(
            args?.from === 'terminal' ? 'terminal' : 'editor',
          )
        }
        return view.focus()
      },
    ),
    vscode.workspace.onDidChangeWorkspaceFolders(() => view.refresh()),
    // A second way to notice a change, for a folder that sends no events
    vscode.window.onDidChangeWindowState(({ focused }) => {
      if (!focused) return
      void view.refresh()
      void roster.look()
    }),
  )
  context.subscriptions.push(await answerWindows(windows))
  await showFirstRun(store)
  context.subscriptions.push({
    dispose: store.watch(() => void view.refresh()),
  })
  await view.refresh()
}
