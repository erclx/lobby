import {
  chmod,
  copyFile,
  mkdir,
  readdir,
  rename,
  writeFile,
} from 'node:fs/promises'
import path from 'node:path'

import type { Page } from '@playwright/test'

import {
  goToLobby,
  goToRow,
  inputBox,
  keyboardRow,
  lobbySection,
  message,
  pickPath,
  projectNames,
  projectRow,
} from './support/lobby'
import { expect, test } from './support/window'

async function openAddBox(window: Page): Promise<void> {
  const section = lobbySection(window)
  // VS Code hides the button while pointer and keyboard are both elsewhere
  await section.getByRole('button', { name: 'Lobby Section' }).hover()
  await section.getByRole('button', { name: 'Add project' }).click()
}

test.describe('an empty list', () => {
  test('adds a project by name and opens it', async ({
    window,
    desktop,
  }, testInfo) => {
    await goToLobby(window)
    await openAddBox(window)
    await expect(inputBox(window).getByText('echo')).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('box.png') })

    await window.keyboard.type('echo')
    await window.keyboard.press('Enter')

    await expect(projectNames(window)).toHaveText(['Add this project', 'echo'])
    await desktop.windowOf('echo')
    await window.screenshot({ path: testInfo.outputPath('added.png') })
  })

  test('adds a project from a folder elsewhere and opens it', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    const folder = path.join(home, 'notes', 'foxtrot')
    await mkdir(folder, { recursive: true })
    await goToLobby(window)
    await openAddBox(window)
    await expect(inputBox(window).getByText('echo')).toBeVisible()

    await window.keyboard.type('Browse')
    await window.keyboard.press('Enter')
    await pickPath(window, folder, 'Add')

    await expect(projectRow(window, 'foxtrot')).toBeVisible()
    await desktop.windowOf('foxtrot')
    await window.screenshot({ path: testInfo.outputPath('added.png') })
  })

  test('adds the project that is open and stays in it', async ({
    window,
    desktop,
  }) => {
    await goToLobby(window)

    await lobbySection(window)
      .getByRole('button', { name: 'Add this project' })
      .click()

    await expect(projectNames(window)).toHaveText(['alpha'])
    await expect(projectRow(window, 'alpha')).toContainText('here')
    expect(desktop.app.windows()).toHaveLength(1)
  })
})

test.describe('a list with projects', () => {
  test.use({ situation: 'projects' })

  test('Alt+L puts the keyboard on the open project', async ({ window }) => {
    await goToRow(window)
    await expect(keyboardRow(window)).toContainText('alpha')

    await window.keyboard.press('ArrowDown')

    await expect(keyboardRow(window)).toContainText('bravo')
  })

  test('shows a change in a second window', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    const second = await desktop.openWindow(path.join(home, 'repos/bravo'))
    await goToRow(second)
    await expect(projectNames(second)).toHaveText(['alpha', 'bravo', 'charlie'])
    await goToRow(window)

    await openAddBox(window)
    await expect(inputBox(window).getByText('echo')).toBeVisible()
    await window.keyboard.type('echo')
    await window.keyboard.press('Enter')

    await expect(projectNames(second)).toHaveText([
      'alpha',
      'bravo',
      'charlie',
      'echo',
    ])
    await second.screenshot({ path: testInfo.outputPath('second.png') })
  })

  test('shows a change in a second window that cannot watch the list', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    test.skip(process.platform === 'win32', 'Windows ignores these permissions')
    await goToRow(window)
    // Files in it still open by name, and nobody can list or watch the folder
    const lobby = path.join(home, 'lobby')
    await chmod(lobby, 0o300)
    await expect(readdir(lobby)).rejects.toMatchObject({ code: 'EACCES' })
    try {
      const second = await desktop.openWindow(path.join(home, 'repos/bravo'))
      await goToRow(second)
      await expect(projectNames(second)).toHaveText([
        'alpha',
        'bravo',
        'charlie',
      ])
      await goToRow(window)

      await projectRow(window, 'charlie').hover()
      await projectRow(window, 'charlie')
        .getByRole('button', { name: 'Take it off the list' })
        .click()

      await expect(projectNames(second)).toHaveText(['alpha', 'bravo'])
      await second.screenshot({ path: testInfo.outputPath('second.png') })
    } finally {
      // Nobody could clear the folder after the test otherwise
      await chmod(lobby, 0o700)
    }
  })

  test('hover text still comes when the same list is saved meanwhile', async ({
    window,
    home,
  }) => {
    const file = path.join(home, 'lobby/list.json')
    const again = `${file}.again`
    await copyFile(file, again)
    await goToRow(window)

    await projectRow(window, 'bravo').hover()
    // Swapped in one step like every save, since Lobby can read half a file
    await rename(again, file)

    await expect(window.locator('.monaco-hover')).toContainText('repos')
  })

  test('takes off a project, leaves its folder, and undoes it', async ({
    window,
    home,
  }, testInfo) => {
    await goToRow(window)
    const bravo = projectRow(window, 'bravo')
    await bravo.hover()
    await window.screenshot({ path: testInfo.outputPath('trash.png') })

    await bravo.getByRole('button', { name: 'Take it off the list' }).click()

    await expect(projectNames(window)).toHaveText(['alpha', 'charlie'])
    expect(await readdir(path.join(home, 'repos/bravo'))).toEqual(['.git'])
    await window.screenshot({ path: testInfo.outputPath('taken-off.png') })

    await message(window, 'bravo is off the list')
      .getByRole('button', { name: 'Undo' })
      .click()

    await expect(projectNames(window)).toHaveText(['alpha', 'bravo', 'charlie'])
  })

  test('says a list file cannot be read, and leaves it alone', async ({
    window,
    home,
  }, testInfo) => {
    await goToRow(window)
    await expect(projectRow(window, 'alpha')).toBeVisible()

    await writeFile(path.join(home, 'lobby/list.json'), '{ "projects": [')

    await expect(
      lobbySection(window).getByText('Lobby cannot read your list'),
    ).toBeVisible()
    await openAddBox(window)
    await expect(message(window, 'Lobby cannot read')).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('unreadable.png') })

    await lobbySection(window)
      .getByRole('button', { name: 'Open the list file' })
      .click()
    await expect(window.getByRole('tab', { name: 'list.json' })).toBeVisible()
  })
})

test.describe('a project that moved', () => {
  test.use({ situation: 'folder-missing' })

  test('says folder not found, and can be pointed at the new one', async ({
    window,
    home,
  }, testInfo) => {
    await mkdir(path.join(home, 'moved'))
    await rename(
      path.join(home, 'repos/tools/echo'),
      path.join(home, 'moved/bravo'),
    )
    await goToRow(window)
    const bravo = projectRow(window, 'bravo')
    await expect(bravo).toContainText('folder not found')

    await bravo.click({ button: 'right' })
    await window.screenshot({ path: testInfo.outputPath('menu.png') })
    await window.getByRole('menuitem', { name: 'Find the folder' }).click()
    await pickPath(window, path.join(home, 'moved/bravo'), 'Use this folder')

    await expect(bravo).toContainText('closed')
    await expect(projectNames(window)).toHaveText(['alpha', 'bravo', 'charlie'])
    await window.screenshot({ path: testInfo.outputPath('found.png') })
  })
})

test.describe('the first run', () => {
  test.use({ situation: 'first-run', file: 'notes.md' })

  test('first run opens the section once, and leaves the keyboard in the editor', async ({
    window,
    desktop,
    home,
  }, testInfo) => {
    const title = (page: Page) =>
      lobbySection(page).getByRole('button', { name: 'Lobby Section' })
    const welcome = 'Lobby is in your Explorer sidebar'

    await expect(message(window, welcome)).toBeVisible({ timeout: 20_000 })
    await expect(title(window)).toHaveAttribute('aria-expanded', 'true')
    await window.keyboard.type('still here')
    await expect(window.locator('.view-lines')).toContainText('still here')
    await window.screenshot({ path: testInfo.outputPath('first-run.png') })

    const second = await desktop.openWindow(path.join(home, 'repos/bravo'))
    await expect(title(second)).toHaveAttribute('aria-expanded', 'false')
    await goToLobby(second)
    await expect(
      lobbySection(second).getByRole('button', { name: 'Find a project' }),
    ).toBeVisible()
    await expect(message(second, welcome)).toHaveCount(0)
  })
})

test.describe('the search folder', () => {
  async function setSearchFolder(home: string, folder: string): Promise<void> {
    const project = path.join(home, 'repos/alpha/.vscode')
    await mkdir(project)
    await Promise.all([
      writeFile(
        path.join(home, 'user/User/settings.json'),
        JSON.stringify({
          'files.simpleDialog.enable': true,
          'lobby.searchFolder': folder,
        }),
      ),
      writeFile(
        path.join(project, 'settings.json'),
        JSON.stringify({ 'lobby.searchFolder': '~/repos' }),
      ),
    ])
  }

  test('the search folder is a setting no project can change', async ({
    window,
    home,
  }) => {
    await mkdir(path.join(home, 'code/golf/.git'), { recursive: true })
    await setSearchFolder(home, '~/code')
    await goToLobby(window)

    await expect(async () => {
      await window.keyboard.press('Escape')
      await openAddBox(window)
      await expect(inputBox(window).getByText('golf')).toBeVisible({
        timeout: 1_000,
      })
    }).toPass({ timeout: 15_000 })

    await expect(inputBox(window).getByText('echo')).toHaveCount(0)
  })

  test('a search folder that is missing opens the folder picker', async ({
    window,
    home,
  }) => {
    await setSearchFolder(home, '~/nowhere')
    await goToLobby(window)

    await expect(async () => {
      await window.keyboard.press('Escape')
      await openAddBox(window)
      await expect(
        inputBox(window).getByRole('button', { name: 'Add' }),
      ).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
  })
})
