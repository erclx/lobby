import * as vscode from 'vscode'

import { type Machine, readSessions } from '../claude/sessions'
import { realFolder } from '../list/folder'
import { projectName } from '../list/projects'
import { type Switcher, thisWindow } from './go'
import { type ClaudeAtWork, claudeInWindow } from './owner'
import { readParents } from './processes'
import type { Roster } from './roster'
import type { Answers, Reply } from './socket'

const KEEP = 'Keep it open'

const QUESTIONS = {
  running: {
    asks: (name: string) => `Claude is running in ${name}. Close its window?`,
    warns: 'this stops Claude there',
  },
  unsure: {
    asks: (name: string) =>
      `Could not check whether Claude is running in ${name}. Close its window?`,
    warns: 'this may stop Claude there',
  },
} as const

/** What a window says to `close`, being why it stays open or that it goes. */
type Closing = 'closing' | Exclude<ClaudeAtWork, 'quiet'>

/** Closes this window the way its own button does, once a reply is out. */
function closeSoon(): 'closing' {
  setTimeout(() => {
    void vscode.commands.executeCommand('workbench.action.closeWindow')
  })
  return 'closing'
}

/** Whether Claude works in this window, which only this window can tell. */
function claudeHere(machine: Machine): Promise<ClaudeAtWork> {
  return claudeInWindow({
    readSessions: () => readSessions(machine),
    ownProcesses: async () => {
      const shells = await Promise.all(
        vscode.window.terminals.map(({ processId }) => processId),
      )
      // The Claude Code panel starts its sessions from this very process
      return [process.pid, ...shells.filter((pid) => pid !== undefined)]
    },
    readParents: () => readParents(machine),
  })
}

/** Closes only while somebody waits, since others were told it stays open. */
async function closeIfAwaited(
  isAwaited: () => Promise<boolean>,
): Promise<Closing> {
  return (await isAwaited()) ? closeSoon() : 'unsure'
}

async function closeIfQuiet(
  machine: Machine,
  isAwaited: () => Promise<boolean>,
): Promise<Closing> {
  const claude = await claudeHere(machine)
  return claude === 'quiet' ? closeIfAwaited(isAwaited) : claude
}

/** What this window says when another one wants it closed. */
export function answerClose(machine: Machine): Answers {
  return {
    claude: () => claudeHere(machine),
    close: (isAwaited) => closeIfQuiet(machine, isAwaited),
    'close-anyway': closeIfAwaited,
  }
}

/** Reads what a window said to `close`. No clear answer is never a yes. */
function readClosing(reply: Reply): Closing {
  if (!reply.ok) return reply.code === 'gone' ? 'closing' : 'unsure'
  const { answer } = reply
  return answer === 'closing' || answer === 'running' ? answer : 'unsure'
}

async function agrees(
  name: string,
  why: Exclude<Closing, 'closing'>,
): Promise<boolean> {
  const { asks, warns } = QUESTIONS[why]
  const picked = await vscode.window.showQuickPick(
    [{ label: KEEP }, { label: 'Close the window', description: warns }],
    { placeHolder: asks(name) },
  )
  return picked !== undefined && picked.label !== KEEP
}

/** Closes a project's window from the list, and asks before it stops Claude. */
export function createCloser(
  switcher: Switcher,
  roster: Roster,
  machine: Machine,
): vscode.Disposable {
  async function close(row?: { folder: string }): Promise<void> {
    const folder = row?.folder ?? thisWindow().folders[0]
    if (!folder) {
      void vscode.window.showInformationMessage('Open a project first.')
      return
    }
    const real = realFolder(folder)
    const name = projectName(folder)
    const isHere = switcher.stateOf(real) === 'here'
    const said = isHere
      ? await closeIfQuiet(machine, async () => true)
      : readClosing(await roster.ask(real, 'close'))
    if (said === 'closing' || !(await agrees(name, said))) return
    if (isHere) {
      closeSoon()
      return
    }
    const last = readClosing(await roster.ask(real, 'close-anyway'))
    if (last === 'closing') return
    void vscode.window.showWarningMessage(
      `The window of ${name} did not answer, so it is still open. Close it there.`,
    )
  }

  return vscode.commands.registerCommand('lobby.closeTheWindow', close)
}
