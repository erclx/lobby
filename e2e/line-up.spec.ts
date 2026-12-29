import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { goToRow, lobbySection, message, projectRow } from './support/lobby'
import { type Desktop, expect, test } from './support/window'

interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

/** Runs the command from the Command Palette, as a person without a key does. */
async function lineUpFromPalette(window: Page): Promise<void> {
  await window.keyboard.press('F1')
  await window.keyboard.type('Lobby: Line up windows')
  await window.keyboard.press('Enter')
}

async function boundsOf({ app }: Desktop, window: Page): Promise<Bounds> {
  const target = await app.browserWindow(window)
  return target.evaluate((browserWindow) => browserWindow.getBounds())
}

/** Opens a project in a window of its own, and waits until Lobby knows it. */
async function open(
  { openWindow }: Desktop,
  window: Page,
  home: string,
  name: string,
): Promise<Page> {
  const page = await openWindow(path.join(home, 'repos', name))
  await expect(projectRow(window, name)).toHaveText(name, { timeout: 20_000 })
  return page
}

/** Sets the width to line up to, narrower than any screen a test runs on. */
async function setWidth(home: string, width: number): Promise<void> {
  const file = path.join(home, 'user', 'User', 'settings.json')
  const settings = JSON.parse(await readFile(file, 'utf8'))
  await writeFile(
    file,
    JSON.stringify({ ...settings, 'lobby.lineUpWidth': width }),
  )
}

test.use({ situation: 'projects' })

test.describe('on Windows', () => {
  test.skip(process.platform !== 'win32', 'moves windows on Windows alone')

  test('windows line up, a minimized one stays, and Undo scatters them again', async ({
    window,
    desktop,
    home,
  }) => {
    await setWidth(home, 600)
    await goToRow(window)
    const bravo = await open(desktop, window, home, 'bravo')
    const charlie = await open(desktop, window, home, 'charlie')
    const [first, second, last] = await Promise.all(
      [window, bravo, charlie].map((page) => desktop.app.browserWindow(page)),
    )
    await first?.evaluate((target) => {
      target.setBounds({ x: 0, y: 0, width: 560, height: 480 })
    })
    await second?.evaluate((target) => {
      target.setBounds({ x: 120, y: 90, width: 520, height: 440 })
      target.maximize()
    })
    await last?.evaluate((target) => target.minimize())
    const before = {
      alpha: await boundsOf(desktop, window),
      bravo: await boundsOf(desktop, bravo),
    }
    await desktop.bringForward(window)

    await lobbySection(window)
      .getByRole('button', { name: 'Line up windows' })
      .click()
    const said = message(window, '2 windows are back in the center.')
    await expect(said).toBeVisible({ timeout: 20_000 })

    const after = await boundsOf(desktop, window)
    expect(await boundsOf(desktop, bravo)).toEqual(after)
    const area = await desktop.app.evaluate(
      ({ screen }) => screen.getPrimaryDisplay().workArea,
    )
    expect(Math.abs(after.width - 600)).toBeLessThan(20)
    const middle = after.x + after.width / 2
    expect(Math.abs(middle - (area.x + area.width / 2))).toBeLessThan(3)
    expect(Math.abs(after.height - area.height)).toBeLessThan(20)
    await expect(
      last?.evaluate((target) => target.isMinimized()),
    ).resolves.toBe(true)

    await said.getByRole('button', { name: 'Undo' }).click()
    await expect(message(window, 'Undid lining up')).toBeVisible({
      timeout: 20_000,
    })

    expect(await boundsOf(desktop, window)).toEqual(before.alpha)
    expect(await boundsOf(desktop, bravo)).toEqual(before.bravo)
    await expect(
      second?.evaluate((target) => target.isMaximized()),
    ).resolves.toBe(true)
    // A window that is maximized again must not take the keyboard with it
    expect((await desktop.front()).split(' - ')).toContain('alpha')
  })

  test('a window in full screen stays that way', async ({
    window,
    desktop,
  }) => {
    await goToRow(window)
    const target = await desktop.app.browserWindow(window)
    await target.evaluate((browserWindow) => browserWindow.setFullScreen(true))
    await expect
      .poll(() => target.evaluate((full) => full.isFullScreen()))
      .toBe(true)

    await lineUpFromPalette(window)

    await expect(message(window, 'minimized or in full screen')).toBeVisible({
      timeout: 20_000,
    })
    expect(await target.evaluate((full) => full.isFullScreen())).toBe(true)
  })
})

test.describe('elsewhere', () => {
  test.skip(process.platform === 'win32', 'Windows can line up')

  test('it says that it cannot line up, and shows no button for it', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await lobbySection(window).hover()
    await expect(
      lobbySection(window).getByRole('button', { name: 'Add project' }),
    ).toBeVisible()
    await expect(
      lobbySection(window).getByRole('button', { name: 'Line up windows' }),
    ).toHaveCount(0)

    await lineUpFromPalette(window)

    await expect(message(window, 'on Windows only')).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('not-here.png') })
  })
})
