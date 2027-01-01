import { commands } from 'vscode'

/** How many sections can sit above Lobby when VS Code starts. */
const SECTIONS_ABOVE = 5

/** Set once the page has Lobby on top. The browser keeps it with the order. */
const IS_ON_TOP = 'isOnTop'

/**
 * Brings the localhost page to where a film starts, with no panel at the right
 * and Lobby on top of the Explorer, where a person drags it.
 */
export async function activate({ globalState }) {
  // A slow page draws it before the setting that hides it arrives
  await commands.executeCommand('workbench.action.closeAuxiliaryBar')
  if (globalState.get(IS_ON_TOP)) return
  await commands.executeCommand('lobby.focusTheList')
  for (let above = SECTIONS_ABOVE; above > 0; above -= 1) {
    await commands.executeCommand('views.moveViewUp')
  }
  await globalState.update(IS_ON_TOP, true)
  // VS Code keeps the new order, and draws it only when the page loads
  await commands.executeCommand('workbench.action.reloadWindow')
}
