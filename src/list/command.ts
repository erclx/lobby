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
  /** Runs instead on an empty argument. The Command Palette passes none. */
  lost: () => Promise<void> = run,
): vscode.Disposable {
  const id = `lobby.${name}`
  const registration = vscode.commands.registerCommand(
    id,
    (...args: [(T | typeof FIRST_RUN)?]) => {
      const [given] = args
      if (given === FIRST_RUN) return undefined
      return args.length > 0 && given === undefined ? lost() : run(given)
    },
  )
  void vscode.commands.executeCommand(id, FIRST_RUN)
  return registration
}
