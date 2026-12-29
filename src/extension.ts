import { homedir } from 'node:os'

import * as vscode from 'vscode'

import { registerCommands } from './list/commands'
import { showFirstRun } from './list/first-run'
import { createStore, listFolder } from './list/store'
import { createListView } from './list/view'

export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  const store = createStore(listFolder(process.env, homedir()))
  const view = createListView(store)
  context.subscriptions.push(
    view,
    ...registerCommands(store, view),
    vscode.commands.registerCommand('lobby.focusTheList', () =>
      vscode.commands.executeCommand('lobby.list.focus'),
    ),
    vscode.workspace.onDidChangeWorkspaceFolders(() => view.refresh()),
    // A second way to notice a change, for a folder that sends no events
    vscode.window.onDidChangeWindowState(({ focused }) => {
      if (focused) void view.refresh()
    }),
  )
  await showFirstRun(store)
  context.subscriptions.push({
    dispose: store.watch(() => void view.refresh()),
  })
  await view.refresh()
}
