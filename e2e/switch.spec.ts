import { mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Locator, Page } from '@playwright/test'

import { answerFolders } from '../src/windows/roster'
import { listenAsWindow, windowsFolder } from '../src/windows/socket'
import {
  goToRow,
  inputBox,
  keyboardInTerminal,
  keyboardRow,
  lobbySection,
  message,
  openAndLose,
  openTerminal,
  projectRow,
} from './support/lobby'
import { type Desktop, expect, test } from './support/window'

/** What the editor area holds when the keyboard is in it. */
function keyboardInEditor(window: Page): Locator {
  return window.locator('.part.editor').locator('*:focus')
}

/**
 * Waits until the file the window starts in is open. It takes the keyboard when
 * it opens, whatever has it by then.
 */
async function expectFileOpen(window: Page): Promise<void> {
  await expect(
    window.locator('.part.editor .monaco-editor').locator('*:focus'),
  ).toBeAttached({ timeout: 20_000 })
}

/** Runs the command from the Command Palette and picks a project in its box. */
async function pickFromPalette(window: Page, name: string): Promise<void> {
  await window.keyboard.press('F1')
  await window.keyboard.type('Lobby: Go to the project')
  await window.keyboard.press('Enter')
  await expect(inputBox(window).getByText(name)).toBeVisible()
  await window.keyboard.type(name)
  await window.keyboard.press('Enter')
}

async function expectInFront(desktop: Desktop, name: string): Promise<void> {
  await expect
    .poll(async () => (await desktop.front()).split(' - '))
    .toContain(name)
}

/** Goes back to a window by hand, so a test can tell what Lobby brings on top. */
async function returnTo(
  desktop: Desktop,
  window: Page,
  name: string,
): Promise<void> {
  await desktop.bringForward(window)
  await expectInFront(desktop, name)
}

/** Waits until a row says nothing, which means its window answered. */
async function expectOpen(window: Page, name: string): Promise<void> {
  await expect(projectRow(window, name).locator('.label-name')).toHaveText(name)
  await expect(projectRow(window, name)).toHaveText(name, { timeout: 20_000 })
}

test.use({ situation: 'projects' })

test('a click goes back to an open project and opens no second copy', async ({
  window,
  desktop,
  home,
}, testInfo) => {
  await goToRow(window)
  await expect(projectRow(window, 'alpha')).toContainText('here')
  await expect(projectRow(window, 'bravo')).toContainText('closed')
  const bravo = await desktop.openWindow(path.join(home, 'repos/bravo'))
  await expectOpen(window, 'bravo')
  await window.screenshot({ path: testInfo.outputPath('open.png') })
  await goToRow(bravo)

  await projectRow(bravo, 'alpha').click()
  await expectInFront(desktop, 'alpha')
  await projectRow(window, 'bravo').click()
  await expectInFront(desktop, 'bravo')

  expect(desktop.app.windows()).toHaveLength(2)
  await expect(lobbySection(bravo).locator('.selected')).toHaveCount(0)

  await bravo.close()
  await expect(projectRow(window, 'bravo')).toContainText('closed')
})

test('a click goes back to a window opened through a link', async ({
  window,
  desktop,
  home,
}) => {
  await symlink(path.join(home, 'repos/bravo'), path.join(home, 'link'))
  await desktop.openWindow(path.join(home, 'link'))
  await returnTo(desktop, window, 'alpha')
  await goToRow(window)
  await expectOpen(window, 'bravo')

  await projectRow(window, 'bravo').click()

  await expectInFront(desktop, 'link')
  expect(desktop.app.windows()).toHaveLength(2)
})

test('a click goes back to a window with several folders', async ({
  window,
  desktop,
  home,
}) => {
  await desktop.openWindow(
    path.join(home, 'repos/bravo'),
    path.join(home, 'repos/charlie'),
  )
  await returnTo(desktop, window, 'alpha')
  await goToRow(window)
  await expectOpen(window, 'bravo')

  await projectRow(window, 'charlie').click()

  await expectInFront(desktop, 'Untitled (Workspace)')
  expect(desktop.app.windows()).toHaveLength(2)
})

test('a click goes back to a window with a workspace file', async ({
  window,
  desktop,
  home,
}) => {
  const file = path.join(home, 'both.code-workspace')
  await writeFile(
    file,
    JSON.stringify({
      folders: [{ path: 'repos/bravo' }, { path: 'repos/charlie' }],
    }),
  )
  await desktop.openWindow(file)
  await returnTo(desktop, window, 'alpha')
  await goToRow(window)
  await expectOpen(window, 'bravo')

  await projectRow(window, 'charlie').click()

  await expectInFront(desktop, 'both (Workspace)')
  expect(desktop.app.windows()).toHaveLength(2)
})

test('a folder added to this window turns its row to here', async ({
  window,
  desktop,
  home,
}) => {
  await goToRow(window)
  const file = path.join(home, 'both.code-workspace')
  const folders = [{ path: 'repos/bravo' }]
  await writeFile(file, JSON.stringify({ folders }))
  const both = await desktop.openWindow(file)
  await goToRow(both)
  await expect(projectRow(both, 'bravo')).toContainText('here')
  await expect(projectRow(both, 'charlie')).toContainText('closed')

  await writeFile(
    file,
    JSON.stringify({ folders: [...folders, { path: 'repos/charlie' }] }),
  )

  await expect(projectRow(both, 'charlie')).toContainText('here')
})

test('a click asks once more before it opens a project that reads closed', async ({
  window,
  desktop,
  home,
}) => {
  const link = path.join(home, 'link')
  await symlink(path.join(home, 'repos/bravo'), link)
  let folders: string[] = []
  const stop = await listenAsWindow(
    windowsFolder(path.join(home, 'lobby')),
    answerFolders(() => ({ folders, address: pathToFileURL(link).href })),
    1,
  )
  await goToRow(window)
  await expect(projectRow(window, 'bravo')).toContainText('closed')
  folders = [link]

  await projectRow(window, 'bravo').click()

  await expectInFront(desktop, 'link')
  stop()
})

test('Enter opens a closed project, with a spinner in its row until then', async ({
  window,
  desktop,
}, testInfo) => {
  await goToRow(window)
  await window.keyboard.press('ArrowDown')
  await expect(keyboardRow(window)).toContainText('bravo')

  await window.keyboard.press('Enter')

  const bravo = projectRow(window, 'bravo')
  await expect(bravo).toContainText('opening')
  await expect(bravo.locator('.codicon-loading')).toBeVisible()
  await window.screenshot({ path: testInfo.outputPath('opening.png') })
  await expectOpen(window, 'bravo')
  await expect(bravo.locator('.codicon-loading')).toHaveCount(0)
  await expectInFront(desktop, 'bravo')
})

test('two rows and two clicks for one folder open one window', async ({
  window,
  desktop,
  home,
}) => {
  await rm(path.join(home, 'repos/charlie'), { recursive: true })
  await symlink(
    path.join(home, 'repos/bravo'),
    path.join(home, 'repos/charlie'),
  )
  await goToRow(window)

  await projectRow(window, 'bravo').dblclick()
  await expect(projectRow(window, 'charlie')).toContainText('opening')
  await expectInFront(desktop, 'bravo')
  await returnTo(desktop, window, 'alpha')
  await expect(async () => {
    await projectRow(window, 'charlie').click()
    expect(await desktop.front()).toContain('bravo')
  }).toPass({ timeout: 10_000, intervals: [100] })

  await expectOpen(window, 'bravo')
  await expectOpen(window, 'charlie')
  expect(desktop.app.windows()).toHaveLength(2)
})

test('one that never comes goes back to closed and offers Try again, unless it was taken off', async ({
  window,
  desktop,
}, testInfo) => {
  await goToRow(window)
  await openAndLose(window, 'charlie')
  await openAndLose(window, 'bravo')
  await expect(projectRow(window, 'charlie')).toContainText('opening')
  await projectRow(window, 'charlie').hover()
  await projectRow(window, 'charlie')
    .getByRole('button', { name: 'Take it off the list' })
    .click()

  const failed = message(window, 'Lobby has not heard from bravo')
  await expect(failed).toBeVisible({ timeout: 25_000 })
  await expect(projectRow(window, 'bravo')).toContainText('closed')
  await expect(message(window, 'heard from charlie')).toHaveCount(0)
  await window.screenshot({ path: testInfo.outputPath('try-again.png') })

  await failed.getByRole('button', { name: 'Try again' }).click()

  await expectOpen(window, 'bravo')
  await expectInFront(desktop, 'bravo')
})

test('a right-click menu stays open while another window opens', async ({
  window,
  desktop,
  home,
}) => {
  await goToRow(window)
  await projectRow(window, 'charlie').click({ button: 'right' })
  const go = window.getByRole('menuitem', { name: 'Go to the project' })
  await expect(go).toBeVisible()

  await desktop.openWindow(path.join(home, 'repos/bravo'))
  await expectOpen(window, 'bravo')

  await go.click()
  await expectInFront(desktop, 'charlie')
})

test('the command asks which project to go to', async ({ window, desktop }) => {
  await expect(lobbySection(window)).toBeVisible({ timeout: 20_000 })

  await pickFromPalette(window, 'bravo')

  await expectInFront(desktop, 'bravo')
})

test.describe('the keyboard', () => {
  test.describe('with a file open', () => {
    test.use({ file: 'notes.md' })

    test('the keyboard is in the editor on return', async ({
      window,
      desktop,
      home,
    }) => {
      await desktop.openWindow(path.join(home, 'repos/bravo'))
      await returnTo(desktop, window, 'alpha')
      await goToRow(window)
      await expectOpen(window, 'bravo')

      await projectRow(window, 'bravo').click()
      await expectInFront(desktop, 'bravo')

      await expect(keyboardInEditor(window)).toBeAttached()
    })

    test('the keyboard leaves the list on a click on the project you are in', async ({
      window,
      desktop,
    }) => {
      await goToRow(window)

      await projectRow(window, 'alpha').click()

      await expect(keyboardInEditor(window)).toBeAttached()
      await window.keyboard.type('still here')
      await expect(window.locator('.view-lines')).toContainText('still here')
      expect(desktop.app.windows()).toHaveLength(1)
    })

    test('the keyboard leaves the list when the box was opened from it', async ({
      window,
      desktop,
    }) => {
      await goToRow(window)
      await pickFromPalette(window, 'bravo')
      await expectInFront(desktop, 'bravo')

      await expect(keyboardInEditor(window)).toBeAttached()
    })

    test('the keyboard goes back to the terminal after a second Alt+L', async ({
      window,
    }) => {
      await expect(lobbySection(window)).toBeVisible({ timeout: 20_000 })
      await expectFileOpen(window)
      await openTerminal(window)
      await goToRow(window)
      await window.keyboard.press('ArrowDown')
      await expect(keyboardRow(window)).toContainText('bravo')

      await window.keyboard.press('Alt+L')
      await expect(keyboardRow(window)).toContainText('alpha')
      await window.keyboard.press('Enter')

      await expect(keyboardInTerminal(window)).toBeAttached()
    })

    test('the keyboard goes back to the terminal it came from, from a terminal once', async ({
      window,
    }) => {
      await expect(lobbySection(window)).toBeVisible({ timeout: 20_000 })
      await expectFileOpen(window)
      await openTerminal(window)

      await goToRow(window)
      await window.keyboard.press('Enter')
      await expect(keyboardInTerminal(window)).toBeAttached()

      await projectRow(window, 'alpha').click()
      await expect(keyboardInEditor(window)).toBeAttached()
    })
  })

  test('the keyboard goes to an open terminal when no editor is, and leaves a hidden one hidden', async ({
    window,
  }) => {
    await goToRow(window)
    await openTerminal(window)

    await projectRow(window, 'alpha').click()
    await expect(keyboardInTerminal(window)).toBeAttached()

    await window.keyboard.press('ControlOrMeta+J')
    await expect(window.locator('.part.panel')).toBeHidden()
    await projectRow(window, 'alpha').click()
    await expect(keyboardInEditor(window)).toBeAttached()
    await expect(window.locator('.part.panel')).toBeHidden()
  })
})

test.describe('projects with icons of their own', () => {
  test.use({ situation: 'icons' })

  test('the spinner takes the place of a picked icon until the window is there', async ({
    window,
  }) => {
    await goToRow(window)
    const icon = projectRow(window, 'bravo').locator(
      '.custom-view-tree-node-item-icon',
    )
    await expect(icon).toHaveCSS('background-image', /sun\.svg/)

    await projectRow(window, 'bravo').click()

    await expect(icon).toHaveClass(/codicon-loading/)
    await expectOpen(window, 'bravo')
    await expect(icon).toHaveCSS('background-image', /sun\.svg/)
    await expect(icon).not.toHaveClass(/codicon-loading/)
  })
})

test.describe('a project whose folder is gone', () => {
  test.use({ situation: 'folder-missing' })

  test('a click says the folder was not found and offers to find it', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    await mkdir(path.join(home, 'moved/bravo'), { recursive: true })
    await goToRow(window)

    await projectRow(window, 'bravo').click()

    const gone = message(window, 'The folder of bravo was not found')
    await expect(gone).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('gone.png') })
    await gone.getByRole('button', { name: 'Find the folder' }).click()
    await expect(
      inputBox(window).getByRole('button', { name: 'Use this folder' }),
    ).toBeVisible()
    expect(desktop.app.windows()).toHaveLength(1)
  })
})
