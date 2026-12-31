import * as vscode from 'vscode'

const FIRST_RUN = Symbol('first run')

/**
 * Registers a Lobby command by the name after `lobby.`, and has VS Code know it
 * by the first key. VS Code holds back the first run of each command to ask who
 * has it, and a second key would overtake that one.
 */
export function registerCommand<T>(
  name: string,
  run: (args?: T) => Promise<void>,
): vscode.Disposable {
  const id = `lobby.${name}`
  const registration = vscode.commands.registerCommand(
    id,
    (args?: T | typeof FIRST_RUN) =>
      args === FIRST_RUN ? undefined : run(args),
  )
  void vscode.commands.executeCommand(id, FIRST_RUN)
  return registration
}
