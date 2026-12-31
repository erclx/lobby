import * as vscode from 'vscode'

import type { Switcher } from '../windows/go'
import { registerCommand } from './command'
import type { KeyboardRow } from './keyboard-row'
import type { TypedNumber } from './typed-number'
import { clickOn, type ListView, type Row } from './view'

/** What a key in the list passes, and nothing else does. */
interface KeyArgs {
  from?: string
  /** The digit pressed, on the ten keys that type a number. */
  digit?: number
}

async function run(command: string, ...args: unknown[]): Promise<void> {
  await vscode.commands.executeCommand(command, ...args)
}

/** Registers the keys that move in the list, go on from it, and leave it. */
export function registerKeys(
  view: ListView,
  switcher: Switcher,
  keyboard: KeyboardRow<Row>,
  number: TypedNumber,
): vscode.Disposable[] {
  /** Moves row by row, since VS Code stays put when asked to go past the end. */
  async function step(command: string, count: number): Promise<void> {
    for (let left = Math.min(count, view.rows.length); left > 0; left -= 1) {
      await run(command)
    }
  }

  /** Moves the keyboard to a row by its place, or to the last one. */
  async function moveTo(place: number): Promise<void> {
    await run('list.focusFirst')
    await step('list.focusDown', place - 1)
  }

  async function open(place?: number): Promise<void> {
    if (place === undefined) return run('list.select')
    const row = view.rows[place - 1]
    if (!row) {
      void vscode.window.showInformationMessage(`There is no row ${place}.`)
      return
    }
    const { command, arguments: args = [] } = clickOn(row)
    // Not waited for, as after a click, or the next key would wait for a window
    void run(command, ...args)
  }

  /** What each key does on a list with rows, given the number typed before it. */
  const onRows: Record<string, (count?: number) => Promise<void>> = {
    moveDown: (count = 1) => step('list.focusDown', count),
    moveUp: (count = 1) => step('list.focusUp', count),
    goToTheFirst: (count = 1) => moveTo(count),
    goToTheLast: (count) =>
      count === undefined ? run('list.focusLast') : moveTo(count),
    openTheRow: open,
  }

  const others: Record<string, (args?: KeyArgs) => Promise<void>> = {
    async typeNumber(args) {
      if (args?.digit !== undefined) number.type(args.digit)
    },
    async forgetTheNumber() {
      number.drop()
    },
    async leaveTheList() {
      number.drop()
      await keyboard.inTurn(switcher.leaveTheList)
    },
    async showTheKeys() {
      number.drop()
      await run('workbench.action.quickOpen', '>Lobby: ')
    },
  }

  return [
    ...Object.entries(onRows).map(([name, act]) =>
      registerCommand(name, async (args?: KeyArgs) => {
        // Taken before its turn, since the next key can type another
        const count = number.take()
        await keyboard.inTurn(async () => {
          // VS Code moves in the list used last, which can be its own
          if (args?.from !== 'list') await run('lobby.list.focus')
          if (view.rows.length > 0) await act(count)
        })
      }),
    ),
    ...Object.entries(others).map(([name, act]) => registerCommand(name, act)),
  ]
}
