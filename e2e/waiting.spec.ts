import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { NEW_LIST } from '../src/list/projects'
import {
  expectNumber,
  goToLobby,
  goToRow,
  lobbySection,
  message,
  projectNames,
  projectRow,
  sectionTitle,
  statusTotal,
} from './support/lobby'
import { answerAsClaude, type MadeUpSession } from './support/situation'
import { type Desktop, expect, test, THEME_NAMES } from './support/window'

/** Long enough for a window at the back, which reads every 15 seconds. */
const NEXT_READ = { timeout: 25_000 }

/** `list.warningForeground` in the pinned VS Code. */
const YELLOW = { dark: 'rgb(204, 167, 0)', light: 'rgb(133, 95, 0)' } as const

const OFF = 'Could not read your Claude sessions, so waiting numbers are off.'

const MISSING = 'Claude Code was not found, so nothing shows as waiting.'

function waitingIn(...folders: readonly string[]): MadeUpSession[] {
  return folders.map((folder) => ({
    folder,
    kind: 'interactive',
    status: 'waiting',
  }))
}

async function expectInFront(desktop: Desktop, name: string): Promise<void> {
  await expect
    .poll(async () => (await desktop.front()).split(' - '), { timeout: 20_000 })
    .toContain(name)
}

test.describe('who waits', () => {
  test.use({ situation: 'waiting' })

  for (const theme of THEME_NAMES) {
    test.describe(`in the ${theme} theme`, () => {
      test.use({ theme })

      test('a number shows on each project that waits, yellow and 9+ past nine', async ({
        window,
      }, testInfo) => {
        await goToRow(window)

        await expectNumber(window, 'bravo', '2')
        await expectNumber(window, 'charlie', '9+')
        await expectNumber(window, 'delta', '1')
        await expectNumber(window, 'alpha', 'none')
        await expect(projectRow(window, 'charlie')).toHaveAccessibleName(
          /^charlie, closed, 11 waiting,/,
        )
        await expect(statusTotal(window)).toHaveText('Lobby: 14 waiting')
        await expect(
          projectRow(window, 'bravo').locator('.label-name'),
        ).toHaveCSS('color', YELLOW[theme])
        await expect(
          projectRow(window, 'alpha').locator('.label-name'),
        ).not.toHaveCSS('color', YELLOW[theme])
        await window.screenshot({ path: testInfo.outputPath('numbers.png') })
      })
    })
  }

  test('the number stays put when the pointer brings the icons', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await expectNumber(window, 'bravo', '2')
    const row = projectRow(window, 'bravo')

    await row.hover()

    const icon = row.getByRole('button', { name: 'Take it off the list' })
    await expect(icon).toBeVisible()
    await expectNumber(window, 'bravo', '2')
    await window.screenshot({ path: testInfo.outputPath('pointer.png') })
  })

  test('the total number joins the title of a folded section', async ({
    window,
  }, testInfo) => {
    await expect(sectionTitle(window)).toHaveText('Lobby (14)', NEXT_READ)
    await window.screenshot({ path: testInfo.outputPath('folded.png') })

    await goToLobby(window)

    await expect(sectionTitle(window)).toHaveText('Lobby')
  })

  test('a number goes away once somebody answered, and a menu stays open', async ({
    window,
    home,
  }) => {
    await goToRow(window)
    await expectNumber(window, 'bravo', '2')
    await projectRow(window, 'delta').click({ button: 'right' })
    const go = window.getByRole('menuitem', { name: 'Go to the project' })
    await expect(go).toBeVisible()

    await answerAsClaude(home, waitingIn('repos/delta'))

    await expectNumber(window, 'bravo', 'none')
    await expect(statusTotal(window)).toHaveText('Lobby: 1 waiting')
    await expect(go).toBeVisible()
  })

  test('the next one opens on a click on the total, and by key goes on from there', async ({
    window,
    desktop,
  }) => {
    await expect(statusTotal(window)).toBeVisible(NEXT_READ)

    await statusTotal(window).click()
    await expectInFront(desktop, 'bravo')
    const bravo = await desktop.windowOf('bravo')
    await expect(statusTotal(bravo)).toBeVisible(NEXT_READ)
    await bravo.keyboard.press('Alt+Shift+L')

    await expectInFront(desktop, 'charlie')
  })

  test('the next one is a window that is open already, by key from a terminal', async ({
    window,
    desktop,
    home,
  }) => {
    await answerAsClaude(home, waitingIn('repos/charlie'))
    await desktop.openWindow(path.join(home, 'repos/charlie'))
    await desktop.bringForward(window)
    await expectInFront(desktop, 'alpha')
    await expect(statusTotal(window)).toHaveText('Lobby: 1 waiting', NEXT_READ)
    await window.keyboard.press('Control+Backquote')
    await expect(window.locator('.part.panel .xterm :focus')).toBeAttached({
      timeout: 20_000,
    })

    await window.keyboard.press('Alt+Shift+L')

    await expectInFront(desktop, 'charlie')
    expect(desktop.app.windows()).toHaveLength(2)
  })

  test('there is no next one when only this project waits, and the total is dimmed', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    await answerAsClaude(home, waitingIn('repos/alpha'))
    await expect(statusTotal(window)).toHaveText('Lobby: 1 waiting', NEXT_READ)

    await expect(statusTotal(window)).toHaveClass(/disabled/)
    await statusTotal(window).click({ force: true })
    await window.screenshot({ path: testInfo.outputPath('only-here.png') })
    await window.keyboard.press('Alt+Shift+L')

    await expect(message(window, 'No other project is waiting.')).toBeVisible()
    expect(desktop.app.windows()).toHaveLength(1)
  })
})

test.describe('counts that cannot be read', () => {
  test.use({ situation: 'counts-off' })

  test('the counts say they are off, never that nobody waits, and come back', async ({
    window,
    home,
  }, testInfo) => {
    await goToRow(window)
    await expect(lobbySection(window).getByText(OFF)).toBeVisible(NEXT_READ)
    await expect(projectNames(window)).toHaveText(['alpha', 'bravo', 'charlie'])
    await expect(statusTotal(window)).toHaveText('Lobby: no counts')
    await window.screenshot({ path: testInfo.outputPath('off.png') })

    await statusTotal(window).click()
    await expect(message(window, OFF)).toBeVisible()
    await answerAsClaude(home, waitingIn('repos/bravo'))
    await expectNumber(window, 'bravo', '1')
    await expect(lobbySection(window).getByText(OFF)).toBeHidden()

    await answerAsClaude(home, 'changed')
    await expectNumber(window, 'bravo', 'none')
    await expect(statusTotal(window)).toHaveText('Lobby: no counts')
  })
})

test.describe('counts that take their time', () => {
  test.use({ situation: 'slow-counts' })

  test('the counts say Lobby is still checking, whatever else changes the list', async ({
    window,
    home,
  }, testInfo) => {
    const checking = lobbySection(window).getByText(
      'Checking which sessions need you.',
    )
    await goToLobby(window)
    await expect(checking).toBeVisible()

    await writeFile(
      path.join(home, 'lobby/list.json'),
      JSON.stringify({
        ...NEW_LIST,
        projects: [{ path: path.join(home, 'repos/bravo') }],
      }),
    )

    await expect(projectNames(window)).toHaveText(['Add this project', 'bravo'])
    // Read at once, since the answer that takes the words away comes soon
    expect(await checking.isVisible()).toBe(true)
    await window.screenshot({ path: testInfo.outputPath('checking.png') })
    await expect(checking).toBeHidden()
  })
})

test.describe('counts without Claude Code', () => {
  test.use({ situation: 'no-claude' })

  test('the counts say Claude Code was not found, and the list still works', async ({
    window,
    desktop,
  }, testInfo) => {
    await goToRow(window)
    await expect(lobbySection(window).getByText(MISSING)).toBeVisible(NEXT_READ)
    await expect(statusTotal(window)).toHaveCount(0)
    await window.screenshot({ path: testInfo.outputPath('missing.png') })

    await projectRow(window, 'bravo').click()

    await expectInFront(desktop, 'bravo')
  })
})

test.describe('counts in an empty list', () => {
  test.use({ situation: 'empty' })

  test('the counts leave the welcome alone when they are off', async ({
    window,
    home,
  }) => {
    await answerAsClaude(home, 'changed')
    await goToLobby(window)

    await expect(
      lobbySection(window).getByText('Add the projects you switch between.'),
    ).toBeVisible()
    await window.keyboard.press('Alt+Shift+L')
    await expect(message(window, OFF)).toBeVisible(NEXT_READ)
    await expect(lobbySection(window).getByText(OFF)).toHaveCount(0)
    await expect(statusTotal(window)).toHaveCount(0)
  })
})
