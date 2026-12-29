import { readFile, rename } from 'node:fs/promises'
import path from 'node:path'

import type { Locator, Page } from '@playwright/test'

import { ICON_NAMES } from '../src/list/icon'
import { goToRow, inputBox, message, projectRow } from './support/lobby'
import { expect, test } from './support/window'

/** The picture at the left of a project's row. */
function iconOf(window: Page, name: string): Locator {
  return projectRow(window, name).locator('.custom-view-tree-node-item-icon')
}

async function pressPencil(window: Page, name: string): Promise<void> {
  await projectRow(window, name).hover()
  await projectRow(window, name)
    .getByRole('button', { name: 'Change icon' })
    .click()
  await expect(inputBox(window)).toContainText(`Icon for ${name}`)
}

/** Takes the entry a box offers, once the box that offers it is there. */
async function take(window: Page, entry: string): Promise<void> {
  const row = inputBox(window)
    .getByRole('option')
    .filter({ has: window.locator('.label-name', { hasText: entry }) })
  await expect(row.first()).toBeVisible()
  await row.first().click()
}

/**
 * Types a path into VS Code's own picker and takes it. Until the picker lists
 * the folder of that path, its button goes up a folder instead.
 */
async function pickImage(window: Page, file: string): Promise<void> {
  const box = inputBox(window)
  const button = box.getByRole('button', { name: 'Use this image' })
  await expect(button).toBeVisible()
  await box.getByRole('textbox').fill(file)
  await expect(
    box.getByRole('option', { name: path.basename(file) }),
  ).toBeVisible()
  await button.click()
}

/** A file's path as VS Code saves it, which writes a Windows drive small. */
function asSaved(file: string): string {
  return file.replace(/^[A-Z]:/, (drive) => drive.toLowerCase())
}

async function savedIcons(home: string): Promise<unknown[]> {
  const text = await readFile(path.join(home, 'lobby/list.json'), 'utf8')
  return JSON.parse(text).projects.map(({ icon }: { icon?: unknown }) => icon)
}

test.describe('project icons', () => {
  test.use({ situation: 'icons' })

  test('an icon is picked by name and color, and undone', async ({
    window,
    home,
  }, testInfo) => {
    await goToRow(window)
    await pressPencil(window, 'charlie')
    await window.screenshot({ path: testInfo.outputPath('kind.png') })
    await take(window, 'A VS Code icon')
    await expect(inputBox(window)).toContainText('Beaker')
    await window.screenshot({ path: testInfo.outputPath('icons.png') })
    await window.keyboard.type('squirrel')
    await take(window, 'Squirrel')
    await expect(inputBox(window)).toContainText('Purple')
    await window.screenshot({ path: testInfo.outputPath('colors.png') })
    await take(window, 'Purple')

    const icon = iconOf(window, 'charlie')
    await expect(icon).toHaveClass(/codicon-squirrel/)
    // The purple of the dark theme
    await expect(icon).toHaveCSS('color', 'rgb(177, 128, 215)')
    await window.screenshot({ path: testInfo.outputPath('picked.png') })

    await window.keyboard.press('F1')
    await window.keyboard.type('Lobby: Undo')
    await take(window, 'Lobby: Undo')

    await expect(message(window, 'Undid changing the icon')).toBeVisible()
    await expect(icon).toHaveClass(/codicon-window/)
    expect((await savedIcons(home))[2]).toBeUndefined()
  })

  test('an icon is left as it was when a box is closed', async ({
    window,
    home,
  }) => {
    const before = await savedIcons(home)
    await goToRow(window)
    await pressPencil(window, 'charlie')
    await take(window, 'A VS Code icon')
    await take(window, 'Beaker')
    await expect(inputBox(window)).toContainText('Purple')

    await window.keyboard.press('Escape')

    await expect(inputBox(window)).toBeHidden()
    expect(await savedIcons(home)).toEqual(before)
  })

  test('an icon goes back to the plain one from the menu', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await expect(iconOf(window, 'alpha')).toHaveClass(/codicon-rocket/)
    await projectRow(window, 'alpha').click({ button: 'right' })
    await window.screenshot({ path: testInfo.outputPath('menu.png') })

    await window.getByRole('menuitem', { name: 'Change icon' }).click()
    await take(window, 'The plain icon')

    await expect(iconOf(window, 'alpha')).toHaveClass(/codicon-window/)
  })

  test('an icon is an image for dark themes and another for light', async ({
    window,
    home,
  }, testInfo) => {
    const dark = path.join(home, 'pictures/sun.svg')
    const light = path.join(home, 'pictures/moon.svg')
    await goToRow(window)
    await pressPencil(window, 'charlie')
    await take(window, 'An image')
    await pickImage(window, dark)
    await expect(inputBox(window)).toContainText('The same image')
    await window.screenshot({ path: testInfo.outputPath('light.png') })
    await take(window, 'Another image')
    await pickImage(window, light)

    await expect(iconOf(window, 'charlie')).toHaveCSS(
      'background-image',
      /sun\.svg/,
    )
    expect((await savedIcons(home))[2]).toEqual({
      dark: asSaved(dark),
      light: asSaved(light),
    })
  })

  test('an icon from a missing image is plain, says so, and comes back', async ({
    window,
    home,
  }, testInfo) => {
    await goToRow(window)
    const delta = projectRow(window, 'delta')
    await expect(iconOf(window, 'delta')).toHaveClass(/codicon-window/)
    await expect(delta).toHaveAccessibleName(
      /image not found at ~[\\/]pictures[\\/]gone\.svg/,
    )
    await delta.hover()
    await expect(window.locator('.monaco-hover')).toContainText(
      'image not found',
    )
    await window.screenshot({ path: testInfo.outputPath('missing.png') })

    await rename(
      path.join(home, 'pictures/sun.svg'),
      path.join(home, 'pictures/gone.svg'),
    )
    await pressPencil(window, 'charlie')
    await take(window, 'A VS Code icon')
    await take(window, 'Beaker')
    await take(window, 'No color')

    await expect(iconOf(window, 'delta')).toHaveCSS(
      'background-image',
      /gone\.svg/,
    )
  })

  test('an icon turns gray while the folder of its project is gone', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    await expect(projectRow(window, 'echo')).toContainText('folder not found')

    const icon = iconOf(window, 'echo')
    await expect(icon).toHaveClass(/codicon-heart/)
    // The dark theme's color for what is turned off, in place of the red picked
    await expect(icon).toHaveCSS('color', 'rgba(204, 204, 204, 0.5)')
    await window.screenshot({ path: testInfo.outputPath('gone.png') })
  })

  test('every icon offered is one VS Code draws', async ({ window }) => {
    await goToRow(window)

    const blank = await iconOf(window, 'charlie').evaluate(
      (icon, names) => {
        const { defaultView: view } = icon.ownerDocument
        if (!view) throw new Error('The window has no styles to read')
        return names.filter((name) => {
          icon.className = `codicon codicon-${name}`
          const { content } = view.getComputedStyle(icon, '::before')
          return content === 'none' || content === 'normal'
        })
      },
      ['no-such-icon', ...ICON_NAMES],
    )

    expect(blank).toEqual(['no-such-icon'])
  })
})

test.describe('project icons in a light theme', () => {
  test.use({ situation: 'icons', theme: 'light' })

  test('an icon shows its image for light themes', async ({
    window,
  }, testInfo) => {
    await goToRow(window)

    await expect(iconOf(window, 'bravo')).toHaveCSS(
      'background-image',
      /moon\.svg/,
    )
    await window.screenshot({ path: testInfo.outputPath('light.png') })
  })
})
