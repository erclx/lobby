import * as vscode from 'vscode'

import {
  type ClaudeAnswer,
  type Machine,
  readSessions,
} from '../claude/sessions'
import { type ListView, rowAddress } from '../list/view'
import type { Switcher } from '../windows/go'
import {
  type Counts,
  countWaiting,
  isSame,
  nextWaiting,
  totalOf,
} from './counts'
import { createReader } from './reader'

const NOBODY: Counts = new Map()

/** Why there are no numbers, which is never the same as nobody waiting. */
const WHY = {
  checking: 'Checking which sessions need you.',
  missing: 'Claude Code was not found, so nothing shows as waiting.',
  unreadable:
    'Could not read your Claude sessions, so waiting numbers are off.',
} as const

function badge(count: number): vscode.FileDecoration {
  // VS Code refuses a badge of more than two characters
  return new vscode.FileDecoration(
    count > 9 ? '9+' : String(count),
    undefined,
    new vscode.ThemeColor('list.warningForeground'),
  )
}

/** Shows who waits, on each row and in the Status Bar, and goes to the next. */
export function createNumbers(
  view: ListView,
  switcher: Switcher,
  machine: Machine,
): vscode.Disposable {
  let answer: ClaudeAnswer | undefined
  let counts = NOBODY
  let updates = 0
  let isSlow = false
  const changed = new vscode.EventEmitter<vscode.Uri[]>()
  const total = vscode.window.createStatusBarItem(
    'lobby.waiting',
    vscode.StatusBarAlignment.Left,
  )
  total.name = 'Lobby waiting numbers'

  function isHere(real: string): boolean {
    return switcher.stateOf(real) === 'here'
  }

  /** Why there are no numbers now, or nothing when there are. */
  function reason(): string | undefined {
    if (!answer) return isSlow ? WHY.checking : undefined
    return answer.kind === 'ready' ? undefined : WHY[answer.kind]
  }

  function drawTotal(): void {
    if (answer?.kind === 'unreadable' && view.projects.length > 0) {
      total.text = 'Lobby: no counts'
      total.tooltip = 'Lobby could not read your Claude sessions. Try again.'
      total.color = undefined
      total.command = 'lobby.countAgain'
      total.show()
      return
    }
    if (counts.size === 0) {
      total.hide()
      return
    }
    const isOnlyHere = [...counts.keys()].every(isHere)
    total.text = `Lobby: ${totalOf(counts)} waiting`
    total.tooltip = isOnlyHere
      ? 'Only this project needs you'
      : 'Go to the next project that needs you'
    total.color = isOnlyHere
      ? new vscode.ThemeColor('disabledForeground')
      : undefined
    total.command = isOnlyHere ? undefined : 'lobby.goToNextWaiting'
    total.show()
  }

  /** Counts again, from what Claude Code said last and the list as it is now. */
  async function update(): Promise<void> {
    updates += 1
    const mine = updates
    const next =
      answer?.kind === 'ready'
        ? await countWaiting(
            answer.sessions,
            view.projects.map(({ real }) => real),
          )
        : NOBODY
    // A later answer can be counted first, and an older one must not cover it
    if (mine !== updates) return
    if (!isSame(counts, next)) {
      const touched = new Set([...counts.keys(), ...next.keys()])
      counts = next
      changed.fire([...touched].map(rowAddress))
    }
    view.showWaiting(counts, reason())
    drawTotal()
  }

  const reader = createReader({
    read: () => readSessions(machine),
    isInFront: () => vscode.window.state.focused,
    heard(said) {
      answer = said
      void update()
    },
    isSlow() {
      isSlow = true
      view.showWaiting(counts, reason())
    },
  })

  function say(words: string): void {
    void vscode.window.showInformationMessage(words)
  }

  async function goToNext(): Promise<void> {
    if (answer?.kind !== 'ready') return say(WHY[answer?.kind ?? 'checking'])
    const next = nextWaiting(view.projects, counts, isHere)
    if (!next) return say('No other project is waiting.')
    await vscode.commands.executeCommand('lobby.goToTheProject', {
      folder: next.folder,
    })
  }

  async function countAgain(): Promise<void> {
    await reader.readNow()
    // Nothing on screen moves when it fails again, so this says it did
    if (answer && answer.kind !== 'ready') say(WHY[answer.kind])
  }

  return vscode.Disposable.from(
    reader,
    changed,
    total,
    vscode.window.registerFileDecorationProvider({
      onDidChangeFileDecorations: changed.event,
      provideFileDecoration(uri) {
        for (const [real, count] of counts) {
          if (rowAddress(real).toString() === uri.toString()) {
            return badge(count)
          }
        }
        return undefined
      },
    }),
    view.onDidRefresh(() => void update()),
    switcher.onDidChange(drawTotal),
    vscode.window.onDidChangeWindowState(({ focused }) => {
      if (focused) void reader.readNow()
    }),
    vscode.commands.registerCommand('lobby.goToNextWaiting', goToNext),
    vscode.commands.registerCommand('lobby.countAgain', countAgain),
  )
}
