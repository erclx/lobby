import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Page } from '@playwright/test'

import {
  bindKey,
  expectNumber,
  goToRow,
  inputBox,
  keyboardRow,
  openTerminal,
  projectRow,
} from './support/lobby'
import { answerAsClaude, type MadeUpSession } from './support/situation'
import { type Desktop, expect, test } from './support/window'

const PRINT_SHELL =
  process.platform === 'win32'
    ? '$PID | Out-File -Encoding ascii '
    : 'echo $$ > '

/** Opens a terminal in a window, and gives the process number of its shell. */
async function openShell(window: Page, home: string): Promise<number> {
  const file = path.join(home, 'shell')
  let pid = 0
  await openTerminal(window)
  await window.keyboard.type(`${PRINT_SHELL}'${file}'`)
  await window.keyboard.press('Enter')
  await expect(async () => {
    pid = Number(await readFile(file, 'utf8'))
    expect(pid).toBeGreaterThan(0)
  }).toPass({ timeout: 20_000 })
  return pid
}

/** Opens bravo beside alpha, with a terminal, and comes back to alpha's list. */
async function openBravo(
  desktop: Desktop,
  window: Page,
  home: string,
): Promise<{ bravo: Page; pid: number }> {
  const bravo = await desktop.openWindow(path.join(home, 'repos/bravo'))
  await goToRow(bravo)
  const pid = await openShell(bravo, home)
  await desktop.bringForward(window)
  await goToRow(window)
  await expect(projectRow(window, 'bravo')).toHaveText('bravo', {
    timeout: 20_000,
  })
  return { bravo, pid }
}

function inBravo(
  status: 'busy' | 'waiting' | 'idle',
  pid: number,
): MadeUpSession {
  return { folder: 'repos/bravo', kind: 'interactive', status, pid }
}

/** VS Code ignores a click in the moment a menu opens, and leaves it open. */
async function pressClose(window: Page, name: string): Promise<void> {
  await projectRow(window, name).click({ button: 'right' })
  const item = window.getByRole('menuitem', { name: 'Close window' })
  await expect(async () => {
    await item.click({ timeout: 1000 })
    await expect(item).toBeHidden({ timeout: 1000 })
  }).toPass({ timeout: 10_000 })
}

test.describe('with Claude Code', () => {
  test.use({ situation: 'projects' })

  for (const [status, number] of [
    ['busy', 'none'],
    ['waiting', '1'],
  ] as const) {
    test(`asks before closing a window where Claude is ${status}, and Enter keeps it`, async ({
      window,
      desktop,
      home,
    }, testInfo) => {
      const { bravo, pid } = await openBravo(desktop, window, home)
      await answerAsClaude(home, [inBravo(status, pid)])
      // A new number has the rows drawn again, and a click then is refused
      await expectNumber(window, 'bravo', number)

      await pressClose(window, 'bravo')
      const question = window.getByPlaceholder('Claude is running in bravo.')
      await expect(question).toBeVisible()
      await window.screenshot({ path: testInfo.outputPath('question.png') })
      await window.keyboard.press('Enter')
      await expect(question).toBeHidden()
      expect(bravo.isClosed()).toBe(false)

      await pressClose(window, 'bravo')
      const closed = bravo.waitForEvent('close')
      await inputBox(window).getByText('Close the window').click()
      await closed
      await expect(projectRow(window, 'bravo')).toContainText('closed')
    })
  }

  test('closes right away when Claude is idle there or works elsewhere', async ({
    window,
    desktop,
    home,
  }) => {
    const { bravo, pid } = await openBravo(desktop, window, home)
    await answerAsClaude(home, [
      inBravo('idle', pid),
      inBravo('busy', process.pid),
    ])

    const closed = bravo.waitForEvent('close')
    await pressClose(window, 'bravo')

    await closed
    await expect(projectRow(window, 'bravo')).toContainText('closed')
  })

  test('asks before closing the window you are in', async ({
    window,
    desktop,
    home,
  }) => {
    await desktop.openWindow(path.join(home, 'repos/bravo'))
    await desktop.bringForward(window)
    await goToRow(window)
    const pid = await openShell(window, home)
    await answerAsClaude(home, [inBravo('busy', pid)])

    await pressClose(window, 'alpha')
    await expect(
      window.getByPlaceholder('Claude is running in alpha.'),
    ).toBeVisible()

    const closed = window.waitForEvent('close')
    await inputBox(window).getByText('Close the window').click()
    await closed
  })
})

test.describe('with sessions nobody can read', () => {
  test.use({ situation: 'counts-off' })

  test('asks when it cannot tell whether Claude runs, and Escape keeps the window', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    const { bravo } = await openBravo(desktop, window, home)

    await pressClose(window, 'bravo')
    const question = window.getByPlaceholder('Could not check whether Claude')
    await expect(question).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('unsure.png') })
    await window.keyboard.press('Escape')

    await expect(question).toBeHidden()
    expect(bravo.isClosed()).toBe(false)
  })
})

test.describe('without Claude Code', () => {
  test.use({ situation: 'no-claude' })

  test('closes right away when Claude Code is not there', async ({
    window,
    desktop,
    home,
  }) => {
    const { bravo } = await openBravo(desktop, window, home)

    const closed = bravo.waitForEvent('close')
    await pressClose(window, 'bravo')

    await closed
  })

  test('closes the row the keyboard is on by a key of your own', async ({
    window,
    desktop,
    home,
  }) => {
    const { bravo } = await openBravo(desktop, window, home)
    await bindKey(window, home, 'lobby.closeTheWindow', 'Close window')
    await window.keyboard.press('j')
    await expect(keyboardRow(window)).toContainText('bravo')

    const closed = bravo.waitForEvent('close')
    await window.keyboard.press('Control+F9')

    await closed
    expect(window.isClosed()).toBe(false)
  })
})
