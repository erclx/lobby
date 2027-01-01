import path from 'node:path'
import { pathToFileURL } from 'node:url'

import type { Locator, Page } from '@playwright/test'

import { answerFolders } from '../src/windows/roster'
import { listenAsWindow, windowsFolder } from '../src/windows/socket'
import {
  expectNumber,
  goToLongList,
  goToRow,
  inputBox,
  keyboardRow,
  message,
  projectNames,
  projectRow,
} from './support/lobby'
import { expect, test } from './support/window'

/** Long enough for Lobby to hear of a window and draw its rows, on a slow Mac. */
const HELD_MS = 3_000

/** Opens a row's menu, and gives the entry of that name. */
async function menuEntry(row: Locator, name: string): Promise<Locator> {
  await row.click({ button: 'right' })
  const entry = row.page().getByRole('menuitem', { name })
  await expect(entry).toBeVisible()
  return entry
}

/** Brings out a row's icons, and gives the one of that name. */
async function icon(row: Locator, name: string): Promise<Locator> {
  await row.hover()
  return row.getByRole('button', { name })
}

/** Makes up another window with a folder open, which has Lobby draw its rows. */
function openElsewhere(
  home: string,
  folder: string,
  pid: number,
): Promise<() => void> {
  return listenAsWindow(
    windowsFolder(path.join(home, 'lobby')),
    answerFolders(() => ({
      folders: [folder],
      address: pathToFileURL(folder).href,
    })),
    pid,
  )
}

/**
 * Clicks while VS Code has no rows. It forgets them when Lobby has them drawn,
 * and asks for them again at once, so this holds the page still in between.
 */
async function clickWithoutRow(
  window: Page,
  home: string,
  target: Locator,
): Promise<void> {
  const isHeld = window.waitForEvent('console', {
    predicate: (line) => line.text() === 'held',
  })
  const clicked = target.evaluate(async (element, ms) => {
    const { defaultView: view } = element.ownerDocument
    if (!view) throw new Error('The window has no page to click in')
    // VS Code hears a mouse in a menu after this long, by a timer set before it
    await new Promise((resolve) => view.setTimeout(resolve, 100))
    console.log('held')
    const end = Date.now() + ms
    while (Date.now() < end);
    // A menu acts on the second of these, and an icon on the third
    for (const type of ['mousedown', 'mouseup', 'click']) {
      element.dispatchEvent(
        new view.MouseEvent(type, { bubbles: true, cancelable: true }),
      )
    }
  }, HELD_MS)
  await isHeld
  await openElsewhere(home, path.join(home, 'elsewhere'), 2)
  await clicked
}

test.use({ situation: 'folder-missing' })

for (const [name, project, find] of [
  ['Close window', 'charlie', menuEntry],
  ['Go to the project', 'charlie', menuEntry],
  ['Find the folder', 'bravo', menuEntry],
  ['Take it off the list', 'charlie', icon],
  ['Change icon', 'charlie', icon],
] as const) {
  test(`a click on ${name} without its project does nothing and says so`, async ({
    window,
    desktop,
    home,
  }) => {
    await goToRow(window)
    await openElsewhere(home, path.join(home, 'repos/charlie'), 1)
    await expect(projectRow(window, 'charlie')).toHaveText('charlie')
    const target = await find(projectRow(window, project), name)

    await clickWithoutRow(window, home, target)

    await expect(message(window, 'that click did nothing')).toBeVisible()
    await expect(inputBox(window)).toBeHidden()
    await expect(projectNames(window)).toHaveText(['alpha', 'bravo', 'charlie'])
    expect(desktop.app.windows()).toHaveLength(1)
  })
}

test.describe('on a list with groups', () => {
  test.use({ situation: 'groups' })

  for (const [name, row, find] of [
    ['Put it higher on the list', 'bravo', menuEntry],
    ['Move to a group', 'bravo', menuEntry],
    ['Put it lower on the list', 'Work', menuEntry],
    ['Rename the group', 'Work', icon],
    ['Ungroup and keep the projects', 'Work', icon],
  ] as const) {
    test(`a click on ${name} without its row, ${row}, does nothing and says so`, async ({
      window,
      home,
    }) => {
      await goToLongList(window)
      await expectNumber(window, 'Hobby', '3')
      const names = await projectNames(window).allTextContents()
      const target = await find(projectRow(window, row), name)

      await clickWithoutRow(window, home, target)

      await expect(message(window, 'that click did nothing')).toBeVisible()
      await expect(inputBox(window)).toBeHidden()
      await expect(projectNames(window)).toHaveText(names)
    })
  }
})

test('the Command Palette means the project in front, whatever row has the keyboard', async ({
  window,
}) => {
  await goToRow(window)
  await window.keyboard.press('ArrowDown')
  await expect(keyboardRow(window)).toContainText('bravo')

  await window.keyboard.press('F1')
  await window.keyboard.type('Lobby: Take it off the list')
  await expect(
    inputBox(window).getByRole('option', {
      name: 'Lobby: Take it off the list',
    }),
  ).toBeVisible()
  await window.keyboard.press('Enter')

  await expect(projectNames(window)).toHaveText([
    'Add this project',
    'bravo',
    'charlie',
  ])
})
