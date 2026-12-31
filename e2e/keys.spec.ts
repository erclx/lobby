import type { Page } from '@playwright/test'

import {
  bindKey,
  goToLobby,
  goToRow,
  inputBox,
  keyboardRow,
  lobbySection,
  message,
  paletteEntry,
  projectNames,
  projectRow,
  typedNumber,
} from './support/lobby'
import { expect, test } from './support/window'

const PROJECTS = ['alpha', 'bravo', 'charlie']

/**
 * Presses keys one after another, with Shift for a capital or a question mark.
 * Playwright types those without it, and VS Code then sees another key.
 */
async function press(window: Page, keys: string): Promise<void> {
  for (const key of keys) {
    const shifted = key === '?' ? 'Slash' : key
    await window.keyboard.press(/[A-Z?]/.test(key) ? `Shift+${shifted}` : key)
  }
}

/** Presses keys, and waits for the row they lead to. */
async function pressTo(window: Page, keys: string, name: string) {
  await press(window, keys)
  await expect(keyboardRow(window)).toContainText(name)
}

function editor(window: Page) {
  return window.locator('.part.editor .monaco-editor')
}

for (const vim of [false, true]) {
  test.describe(`keys ${vim ? 'beside' : 'without'} the Vim extension`, () => {
    test.use({ situation: 'projects', file: 'notes.md', vim })

    test.beforeEach(async ({ window }) => {
      await expect(window.getByText('-- NORMAL --')).toHaveCount(vim ? 1 : 0, {
        timeout: 20_000,
      })
      await goToRow(window)
      await expect(keyboardRow(window)).toContainText('alpha')
    })

    test.describe('on a longer list', () => {
      test.use({ situation: 'icons' })

      test('move by one, by a number, and to both ends', async ({ window }) => {
        await pressTo(window, 'j', 'bravo')
        await pressTo(window, '3j', 'echo')
        await pressTo(window, 'k', 'delta')
        await pressTo(window, '2k', 'bravo')
        await pressTo(window, 'G', 'echo')
        await pressTo(window, 'gg', 'alpha')
        await pressTo(window, '3G', 'charlie')
        await pressTo(window, '99G', 'echo')
        await pressTo(window, '2gg', 'bravo')
        await pressTo(window, '10k', 'alpha')
        await pressTo(window, '0j', 'bravo')
      })

      test('move by a number with the arrow keys, and drop it on others', async ({
        window,
      }) => {
        await press(window, '2')
        await expect(typedNumber(window)).toHaveText('2')
        await window.keyboard.press('ArrowDown')
        await expect(keyboardRow(window)).toContainText('charlie')
        await expect(typedNumber(window)).toHaveText('')

        await press(window, '2')
        await expect(typedNumber(window)).toHaveText('2')
        await window.keyboard.press('End')
        await expect(keyboardRow(window)).toContainText('echo')
        await expect(typedNumber(window)).toHaveText('')

        await press(window, '2')
        await expect(typedNumber(window)).toHaveText('2')
        await window.keyboard.press('Home')
        await expect(keyboardRow(window)).toContainText('alpha')
        await expect(typedNumber(window)).toHaveText('')
      })
    })

    test('show the number typed, until Esc drops it', async ({
      window,
    }, testInfo) => {
      await press(window, '12')
      await expect(typedNumber(window)).toHaveText('12')
      await window.screenshot({ path: testInfo.outputPath('number.png') })

      await window.keyboard.press('Escape')

      await expect(typedNumber(window)).toHaveText('')
      await pressTo(window, 'j', 'bravo')
    })

    test('go nowhere on a number past the end, or dropped by a click', async ({
      window,
      desktop,
    }) => {
      await press(window, '9')
      await window.keyboard.press('Enter')
      await expect(message(window, 'There is no row 9.')).toBeVisible()

      await press(window, '3')
      await expect(typedNumber(window)).toHaveText('3')
      await projectRow(window, 'alpha').click()

      await expect(typedNumber(window)).toHaveText('')
      expect(desktop.app.windows()).toHaveLength(1)
    })

    test('take off, bring back, and add projects', async ({
      window,
      desktop,
    }) => {
      const names = projectNames(window)
      await pressTo(window, 'j', 'bravo')
      await press(window, '3dd')
      await expect(names).toHaveText(['alpha', 'charlie'])
      await press(window, 'u')
      await expect(names).toHaveText(PROJECTS)
      await pressTo(window, 'gg', 'alpha')
      await pressTo(window, 'G', 'charlie')
      await window.keyboard.press('Delete')
      await expect(names).toHaveText(['alpha', 'bravo'])
      await expect(keyboardRow(window)).toContainText('bravo')

      await press(window, 'n')
      await expect(inputBox(window).getByText('echo')).toBeVisible()
      await window.keyboard.type('echo')
      await window.keyboard.press('Enter')

      await expect(names).toHaveText(['alpha', 'bravo', 'echo'])
      await desktop.windowOf('echo')
    })

    test('open the box of icons and say why nothing lines up', async ({
      window,
    }) => {
      test.skip(process.platform === 'win32', 'Lobby lines up windows there')
      await pressTo(window, 'j', 'bravo')
      await press(window, 'i')
      await expect(inputBox(window)).toContainText('Icon for bravo')
      await window.keyboard.press('Escape')
      await expect(keyboardRow(window)).toContainText('bravo')

      await press(window, '=')

      await expect(
        message(window, 'Lobby can line up windows on Windows only'),
      ).toBeVisible()
    })

    test('go to a project by l, by its number, and by its name', async ({
      window,
      desktop,
    }) => {
      await pressTo(window, 'j', 'bravo')
      await press(window, 'l')
      await desktop.windowOf('bravo')

      await desktop.bringForward(window)
      await goToRow(window)
      await press(window, '3')
      await window.keyboard.press('Enter')
      await desktop.windowOf('charlie')

      await desktop.bringForward(window)
      await goToRow(window)
      await press(window, '/')
      await expect(inputBox(window)).toBeVisible()
      await window.keyboard.type('bravo')
      await window.keyboard.press('Enter')
      await expect(async () => {
        expect(await desktop.front()).toContain('bravo')
      }).toPass({ timeout: 10_000 })
    })

    test('show in the menu of a row, each beside what it does', async ({
      window,
    }, testInfo) => {
      await window.keyboard.press('Shift+F10')

      const at = (name: string) => window.getByRole('menuitem', { name })
      await expect(at('Go to the project')).toHaveText(/project\s*L$/)
      await expect(at('Change icon')).toHaveText(/icon\s*I$/)
      await expect(at('Take it off the list')).toHaveText(/list\s*D D$/)
      await window.screenshot({ path: testInfo.outputPath('menu.png') })
    })

    test('go back to the file by Esc and by Alt+J', async ({ window }) => {
      await window.keyboard.press('Escape')
      await expect(editor(window).locator(':focus')).toBeAttached()

      await goToRow(window)
      await window.keyboard.press('Alt+J')

      await expect(editor(window).locator(':focus')).toBeAttached()
    })
  })
}

test.describe('the row the keyboard is on', () => {
  test.use({ situation: 'projects' })

  test('dd takes off the row the keyboard is on, not the one clicked last', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    // The project that is open, so a click goes nowhere
    await projectRow(window, 'alpha').click()
    await expect(lobbySection(window).locator(':focus')).toHaveCount(0)
    await goToRow(window)
    await window.keyboard.press('ArrowDown')
    await expect(keyboardRow(window)).toContainText('bravo')

    await press(window, 'dd')

    await expect(projectNames(window)).toHaveText(['alpha', 'charlie'])
    await expect(message(window, 'bravo is off the list')).toBeVisible()
    await expect(keyboardRow(window)).toContainText('charlie')
    await window.screenshot({ path: testInfo.outputPath('taken-off.png') })
  })

  test('dd twice in a row takes off the row the keyboard is on each time', async ({
    window,
  }) => {
    await goToRow(window)
    await window.keyboard.press('ArrowDown')
    await expect(keyboardRow(window)).toContainText('bravo')

    await press(window, 'dddd')

    await expect(projectNames(window)).toHaveText(['alpha'])
    await expect(keyboardRow(window)).toContainText('alpha')
  })

  test('dd right after Alt+L takes off the row it leads to', async ({
    window,
  }) => {
    await goToRow(window)
    await pressTo(window, 'G', 'charlie')

    await window.keyboard.press('Alt+L')
    await press(window, 'jdd')

    await expect(projectNames(window)).toHaveText(['alpha', 'charlie'])
  })

  test('u right after dd brings back that project, and not the next', async ({
    window,
  }) => {
    await goToRow(window)
    await pressTo(window, 'j', 'bravo')

    await press(window, 'ddudd')

    await expect(message(window, 'charlie is off the list')).toBeVisible()
    await expect(projectNames(window)).toHaveText(['alpha', 'bravo'])
  })

  test('dd on the open project leaves the keyboard on the next one', async ({
    window,
  }) => {
    await goToRow(window)
    await expect(keyboardRow(window)).toContainText('alpha')

    await press(window, 'dd')

    const left = ['Add this project', 'bravo', 'charlie']
    await expect(projectNames(window)).toHaveText(left)
    await expect(keyboardRow(window)).toContainText('bravo')
  })

  test.describe('with a shortcut that works everywhere', () => {
    test.use({ file: 'notes.md' })

    test('takes off nothing when the keyboard is on no row of the list', async ({
      window,
      home,
    }) => {
      await goToRow(window)
      await bindKey(
        window,
        home,
        'lobby.takeItOffTheList',
        'Take it off the list',
      )

      await window.getByRole('treeitem', { name: 'notes.md' }).click()
      await window.keyboard.press('Control+F9')
      // Takes its turn after the other, which is done once this shows
      await window.keyboard.press('F1')
      await window.keyboard.type('Lobby: Move down')
      await window.keyboard.press('Enter')

      await expect(keyboardRow(window)).toContainText('bravo')
      await expect(projectNames(window)).toHaveText(PROJECTS)
    })
  })

  test.describe('on "Add this project"', () => {
    test.use({ situation: 'not-listed' })

    test('dd does nothing and l adds it', async ({ window }) => {
      await goToRow(window)
      await pressTo(window, 'gg', 'Add this project')

      await press(window, 'dd')
      await press(window, 'l')

      await expect(projectNames(window)).toHaveText(['alpha', 'bravo', 'echo'])
    })
  })
})

test.describe('the menu of keys', () => {
  test.use({ situation: 'projects' })

  /** Reads an entry near the top, since a small window cuts the others off. */
  async function expectMenuOfKeys(window: Page): Promise<void> {
    await expect(paletteEntry(window, 'Lobby: Change icon, I')).toBeVisible()
  }

  test('the menu of keys opens from the list, and runs one', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await press(window, '?')

    await expectMenuOfKeys(window)
    await window.screenshot({ path: testInfo.outputPath('keys.png') })
    await window.keyboard.type('move down')
    await expect(paletteEntry(window, 'Lobby: Change icon')).toHaveCount(0)
    await expect(paletteEntry(window, 'Lobby: Move down, J')).toBeVisible()
    await window.keyboard.press('Enter')

    await expect(keyboardRow(window)).toContainText('bravo')
  })

  test('the menu of keys stays open right after Alt+L', async ({ window }) => {
    await goToRow(window)

    await window.keyboard.press('Alt+L')
    await press(window, '?')
    await expectMenuOfKeys(window)
    // Alt+L has long landed by the time a search is done
    await window.keyboard.type('move up')

    await expect(paletteEntry(window, 'Lobby: Change icon')).toHaveCount(0)
    await expect(paletteEntry(window, 'Lobby: Move up, K')).toBeVisible()
  })

  test('the menu of keys opens from the title', async ({ window }) => {
    await goToRow(window)

    await lobbySection(window)
      .getByRole('button', { name: 'Show every key' })
      .click()

    await expectMenuOfKeys(window)
  })

  test('the menu of keys shows a changed key, which still means its row', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await window.keyboard.press('ControlOrMeta+K')
    await window.keyboard.press('ControlOrMeta+S')
    const shortcuts = window.locator('.keybindings-editor')
    await expect(shortcuts.getByRole('textbox').first()).toBeFocused()
    await window.keyboard.type('lobby.takeItOffTheList')
    const row = shortcuts.locator('.monaco-list-row', { hasText: 'D D' })
    await expect(row).toHaveCount(1)
    await row.dblclick()
    const box = window.locator('.defineKeybindingWidget').getByRole('textbox')
    await expect(box).toBeFocused()
    await press(window, 'x')
    await expect(box).toHaveValue('x')
    await window.keyboard.press('Enter')
    await expect(row).toHaveCount(0)
    await window.screenshot({ path: testInfo.outputPath('changed.png') })
    await window.getByRole('button', { name: 'Close Modal Editor' }).click()
    await expect(shortcuts).toBeHidden()

    await goToRow(window)
    await press(window, '?')
    await expectMenuOfKeys(window)
    await window.keyboard.type('take it off')
    await expect(
      paletteEntry(window, 'Lobby: Take it off the list, X'),
    ).toBeVisible()
    await window.keyboard.press('Escape')
    await pressTo(window, 'j', 'bravo')
    await press(window, 'x')

    await expect(projectNames(window)).toHaveText(['alpha', 'charlie'])
  })
})

test.describe('typing', () => {
  test.use({ situation: 'projects', file: 'notes.md' })

  test('typing in a file, a box, and the filter keeps every letter', async ({
    window,
  }) => {
    const letters = 'jkggG3lnddui=?/'
    await goToRow(window)
    await window.keyboard.press('Escape')
    await expect(editor(window).locator(':focus')).toBeAttached()
    await window.keyboard.type(letters)
    await expect(editor(window).locator('.view-lines')).toHaveText(letters)

    await goToRow(window)
    await press(window, '/')
    await expect(inputBox(window)).toBeVisible()
    await window.keyboard.type(letters)
    await expect(inputBox(window).getByRole('textbox')).toHaveValue(letters)
    await window.keyboard.press('Escape')

    // Back on the list by itself. Another Alt+L could land in the filter's way.
    await expect(keyboardRow(window)).toBeVisible()
    await window.keyboard.press('F3')
    const filter = lobbySection(window).getByRole('textbox')
    await expect(filter).toBeFocused()
    await window.keyboard.type(letters)
    await expect(filter).toHaveValue(letters)
    await expect(projectNames(window)).toHaveText(PROJECTS)
  })
})

test.describe('an empty list', () => {
  test('typing letters on its buttons does nothing', async ({ window }) => {
    await goToLobby(window)
    const buttons = lobbySection(window).locator('.welcome-view')
    // Pressed before VS Code draws the buttons, it leads to the list behind them
    await expect(async () => {
      await window.keyboard.press('Alt+L')
      await expect(buttons.locator(':focus')).toBeAttached({ timeout: 1_000 })
    }).toPass({ timeout: 15_000 })

    await press(window, 'ndd?i3')
    // The one key that works there, so what came before it is done
    await window.keyboard.press('Alt+J')

    await expect(lobbySection(window).locator(':focus')).toHaveCount(0)
    await expect(inputBox(window)).toBeHidden()
    await expect(typedNumber(window)).toHaveCount(0)
  })
})
