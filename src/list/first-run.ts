import * as vscode from 'vscode'

import { ListError, type Store } from './store'

const WELCOME = 'Lobby is in your Explorer sidebar. Drag its title to move it.'

/**
 * Shows where Lobby is, once for the whole machine. The window that makes the
 * list file is the first, so nothing else has to be remembered.
 */
export async function showFirstRun(store: Store): Promise<void> {
  try {
    if (!(await store.start())) return
  } catch (error) {
    // The first change says why it cannot save, where the person can act on it
    if (error instanceof ListError) return
    throw error
  }
  await vscode.commands.executeCommand('lobby.list.open', {
    preserveFocus: true,
  })
  void vscode.window.showInformationMessage(WELCOME)
}
