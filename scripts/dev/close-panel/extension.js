import { commands } from 'vscode'

/**
 * Closes the panel on the right of the localhost page. A slow page draws it
 * before the setting that hides it arrives from the server.
 */
export function activate() {
  return commands.executeCommand('workbench.action.closeAuxiliaryBar')
}
