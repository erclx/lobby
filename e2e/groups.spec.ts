import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Page } from '@playwright/test'

import {
  chooseInMenu,
  dragRow,
  expectNumber,
  goToLongList,
  goToRow,
  inputBox,
  keyboardRow,
  message,
  openAndLose,
  press,
  pressTo,
  projectNames,
  projectRow,
} from './support/lobby'
import { expect, test } from './support/window'

test.use({ situation: 'groups' })

const WORK_FOLDED = ['alpha', 'bravo', 'Work', 'Hobby', 'Later']
const WORK_OPEN = [
  'alpha',
  'bravo',
  'Work',
  'charlie',
  'delta',
  'Hobby',
  'Later',
]

function namesAre(window: Page, rows: string) {
  return expect(projectNames(window)).toHaveText(rows.split(' '))
}

async function runCommand(window: Page, name: string): Promise<void> {
  await window.keyboard.press('F1')
  await window.keyboard.type(name)
  await window.keyboard.press('Enter')
}

test('folds a group in every window, and a reload keeps it', async ({
  window,
  desktop,
  home,
}, testInfo) => {
  await goToLongList(window)
  await expect(projectNames(window)).toHaveText(WORK_OPEN)
  const second = await desktop.openWindow(path.join(home, 'repos/bravo'))
  await goToLongList(second)
  await expect(projectNames(second)).toHaveText(WORK_OPEN)

  await projectRow(window, 'Work').click()

  await expect(projectNames(window)).toHaveText(WORK_FOLDED)
  await expect(projectNames(second)).toHaveText(WORK_FOLDED)
  await expect(projectRow(second, 'Work')).toContainText('2 projects')
  await second.screenshot({ path: testInfo.outputPath('second.png') })

  await runCommand(second, 'Developer: Reload Window')
  // The list from before, or the next key would go to it
  await expect(keyboardRow(second)).toHaveCount(0)
  await goToRow(second)
  await expect(projectNames(second)).toHaveText(WORK_FOLDED)

  await projectRow(second, 'Work').click()

  await expect(projectNames(window)).toHaveText(WORK_OPEN)
})

test('a folded group you are in says so, and stays folded when you go to it', async ({
  window,
  desktop,
}, testInfo) => {
  await goToLongList(window)
  await press(window, '2J')
  await namesAre(window, 'bravo Work alpha charlie delta Hobby Later')
  await pressTo(window, 'h', 'Work')
  await press(window, 'h')
  const work = projectRow(window, 'Work')
  await expect(work).toContainText('3 projects, here')
  await window.screenshot({ path: testInfo.outputPath('here.png') })
  await pressTo(window, 'gg', 'bravo')

  await window.keyboard.press('Alt+L')

  await expect(keyboardRow(window)).toContainText('Work')
  await expectNumber(window, 'Work', '1')
  // Charlie is next after alpha, and both are in the folded group
  await window.keyboard.press('Alt+Shift+L')
  await desktop.windowOf('charlie')
  await namesAre(window, 'bravo Work Hobby Later')
})

test('a folded group says who waits and who opens, and an open one does not', async ({
  window,
}, testInfo) => {
  await goToLongList(window)
  const work = projectRow(window, 'Work')
  await expect(projectRow(window, 'Later')).toContainText('empty')
  await expect(projectRow(window, 'Hobby')).toContainText('2 projects')
  await expectNumber(window, 'Hobby', '3')
  await expectNumber(window, 'charlie', '1')
  await expectNumber(window, 'Work', 'none')
  await openAndLose(window, 'delta')
  await expect(projectRow(window, 'delta')).toContainText('opening')

  await work.click()

  await expect(work).toContainText('2 projects, opening')
  await expectNumber(window, 'Work', '1')
  // The click left the pointer there, and hover text needs it to arrive
  await projectRow(window, 'Later').hover()
  await work.hover()
  await expect(window.locator('.workbench-hover')).toContainText(
    'Work, 2 projects, opening, 1 waiting',
  )
  await window.screenshot({ path: testInfo.outputPath('folded.png') })
})

for (const vim of [false, true]) {
  test.describe(`group keys ${vim ? 'beside' : 'without'} the Vim extension`, () => {
    test.use({ vim, file: 'notes.md' })

    test.beforeEach(async ({ window }) => {
      await expect(window.getByText('-- NORMAL --')).toHaveCount(vim ? 1 : 0, {
        timeout: 20_000,
      })
      await goToLongList(window)
      await expect(keyboardRow(window)).toContainText('alpha')
    })

    test('carry a project through the groups, and out of the first', async ({
      window,
    }) => {
      await press(window, 'J')
      await namesAre(window, 'bravo alpha Work charlie delta Hobby Later')
      await press(window, '2J')
      await namesAre(window, 'bravo Work charlie alpha delta Hobby Later')
      await expect(keyboardRow(window)).toContainText('alpha')
      await window.keyboard.press('Alt+ArrowUp')
      await namesAre(window, 'bravo Work alpha charlie delta Hobby Later')

      await press(window, 'K')

      await namesAre(window, 'bravo alpha Work charlie delta Hobby Later')
      await window.keyboard.press('Alt+ArrowDown')
      await namesAre(window, 'bravo Work alpha charlie delta Hobby Later')
      await press(window, 'uuuuu')
      await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
    })

    test('unfold a folded group that a project is carried into', async ({
      window,
    }) => {
      await press(window, '3J')
      await press(window, '3J')

      await namesAre(
        window,
        'bravo Work charlie delta Hobby echo alpha foxtrot Later',
      )
      await expect(keyboardRow(window)).toContainText('alpha')
    })

    test('carry a group past the next one', async ({ window }) => {
      await pressTo(window, 'jj', 'Work')

      await press(window, 'J')

      await namesAre(window, 'alpha bravo Hobby Work charlie delta Later')
      await expect(keyboardRow(window)).toContainText('Work')
      await press(window, 'K')
      await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
    })

    test('fold and unfold, going to the group first', async ({ window }) => {
      await pressTo(window, '3j', 'charlie')

      await pressTo(window, 'h', 'Work')
      await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
      await press(window, 'h')
      await namesAre(window, 'alpha bravo Work Hobby Later')
      await press(window, 'l')
      await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
      await pressTo(window, 'l', 'charlie')
      await pressTo(window, '3l', 'charlie')
      await pressTo(window, 'hoj', 'Hobby')
      await namesAre(window, 'alpha bravo Work Hobby Later')
      await press(window, '4l')
      await namesAre(window, 'alpha bravo Work Hobby echo foxtrot Later')
      await window.keyboard.press('Enter')
      await namesAre(window, 'alpha bravo Work Hobby Later')
      await window.keyboard.press('Enter')
      await namesAre(window, 'alpha bravo Work Hobby echo foxtrot Later')
      await window.keyboard.press('Enter')
      await namesAre(window, 'alpha bravo Work Hobby Later')
    })

    test('do nothing on a project that only a group has a use for', async ({
      window,
      desktop,
    }) => {
      await press(window, 'jo')
      await press(window, 'r')

      await expect(
        message(window, 'Only a group can be renamed.'),
      ).toBeVisible()
      await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
      expect(desktop.app.windows()).toHaveLength(1)
    })

    test('move to a group, rename, and take a group off', async ({
      window,
    }, testInfo) => {
      await press(window, 'jm')
      await expect(inputBox(window).getByText('Hobby')).toBeVisible()
      await window.screenshot({ path: testInfo.outputPath('move.png') })
      await window.keyboard.type('Work')
      await window.keyboard.press('Enter')
      await namesAre(window, 'alpha Work charlie delta bravo Hobby Later')
      await expect(keyboardRow(window)).toContainText('bravo')

      await pressTo(window, '3k', 'Work')
      await press(window, 'r')
      // The box before it can still be closing, with the same word in it
      await expect(inputBox(window)).toContainText('Rename the group')
      await expect(inputBox(window).getByRole('textbox')).toHaveValue('Work')
      await window.keyboard.type('hobby')
      await expect(inputBox(window)).toContainText('already a group called')
      await window.screenshot({ path: testInfo.outputPath('taken.png') })
      await inputBox(window).getByRole('textbox').fill('Play')
      await window.keyboard.press('Enter')
      await namesAre(window, 'alpha Play charlie delta bravo Hobby Later')
      await expect(keyboardRow(window)).toContainText('Play')

      await press(window, 'dd')
      await namesAre(window, 'alpha charlie delta bravo Hobby Later')
      await expect(keyboardRow(window)).toContainText('charlie')
      await message(window, 'Ungrouped Play')
        .getByRole('button', { name: 'Undo' })
        .click()
      await namesAre(window, 'alpha Play charlie delta bravo Hobby Later')
    })

    test('make a group, and say what a group cannot do', async ({ window }) => {
      await press(window, 'N')
      await expect(inputBox(window)).toContainText('Name the new group')
      await window.keyboard.type('Play')
      await window.keyboard.press('Enter')
      await expect(message(window, 'Made the group Play')).toBeVisible()
      await expect(keyboardRow(window)).toContainText('Play')

      await press(window, 'i')
      await expect(message(window, 'A group has no icon.')).toBeVisible()
      await press(window, 'm')

      await expect(
        message(window, 'A group cannot go into a group.'),
      ).toBeVisible()
    })
  })
}

test('the menu of a project moves it to a new group, and one Undo takes back both', async ({
  window,
}, testInfo) => {
  await goToLongList(window)
  await projectRow(window, 'charlie').click({ button: 'right' })
  await expect(
    window.getByRole('menuitem', { name: 'Put it higher on the list' }),
  ).toBeVisible()
  await window.screenshot({ path: testInfo.outputPath('menu.png') })
  await window.getByRole('menuitem', { name: 'Move to a group' }).click()
  await expect(inputBox(window).getByText('No group')).toBeVisible()
  await window.keyboard.type('New group')
  await window.keyboard.press('Enter')
  await expect(inputBox(window)).toContainText('Name the new group')
  await window.keyboard.type('Play')
  await window.keyboard.press('Enter')
  await namesAre(window, 'alpha bravo Work delta Hobby Later Play charlie')

  await goToRow(window)
  await press(window, 'u')

  await namesAre(window, 'alpha bravo Work charlie delta Hobby Later')
})

test('the menu of a group moves, renames, and ungroups it', async ({
  window,
}, testInfo) => {
  await goToLongList(window)
  await projectRow(window, 'Hobby').click({ button: 'right' })
  await expect(
    window.getByRole('menuitem', { name: 'Rename the group' }),
  ).toBeVisible()
  await expect(
    window.getByRole('menuitem', { name: 'Close window' }),
  ).toHaveCount(0)
  await window.screenshot({ path: testInfo.outputPath('menu.png') })
  await window.keyboard.press('Escape')

  await chooseInMenu(window, 'Hobby', 'Put it higher')
  await namesAre(window, 'alpha bravo Hobby Work charlie delta Later')
  await chooseInMenu(window, 'Hobby', 'Put it higher')
  await expect(message(window, 'Hobby is already at the top.')).toBeVisible()
  await chooseInMenu(window, 'Hobby', 'Ungroup and keep the projects')

  await namesAre(window, 'alpha bravo echo foxtrot Work charlie delta Later')
})

test('the box that adds a project makes a group by the name typed', async ({
  window,
}, testInfo) => {
  await goToLongList(window)
  await press(window, 'n')
  await expect(inputBox(window).getByText('golf')).toBeVisible()
  await window.screenshot({ path: testInfo.outputPath('box.png') })

  // A project that fits comes first, or this would make a group
  await window.keyboard.type('lf')
  const first = inputBox(window).getByRole('option').first()
  await expect(first).toContainText('golf')
  await inputBox(window).getByRole('textbox').fill('Play')
  await expect(first).toContainText('called Play')
  await window.screenshot({ path: testInfo.outputPath('typed.png') })
  await window.keyboard.press('Enter')

  await namesAre(window, 'alpha bravo Work charlie delta Hobby Later Play')
})

test('drags a project to where it was dropped, in every window', async ({
  window,
  desktop,
  home,
}, testInfo) => {
  const second = await desktop.openWindow(path.join(home, 'repos/bravo'))
  await goToLongList(second)
  await desktop.bringForward(window)
  await goToLongList(window)

  await dragRow(window, 'alpha', 'bravo')
  await namesAre(window, 'bravo alpha Work charlie delta Hobby Later')
  await dragRow(window, 'delta', 'charlie')
  await namesAre(window, 'bravo alpha Work delta charlie Hobby Later')
  await dragRow(window, 'alpha', 'Work')
  await namesAre(window, 'bravo Work alpha delta charlie Hobby Later')
  await dragRow(window, 'delta', 'space')
  await namesAre(window, 'bravo delta Work alpha charlie Hobby Later')
  await dragRow(window, 'bravo', 'Hobby')
  await window.screenshot({ path: testInfo.outputPath('dragged.png') })

  const rows = 'delta Work alpha charlie Hobby bravo echo foxtrot Later'
  await namesAre(window, rows)
  await namesAre(second, rows)
  await goToRow(window)
  await press(window, 'u')
  await namesAre(
    window,
    'bravo delta Work alpha charlie Hobby echo foxtrot Later',
  )
})

test('drags a group beside another, and never into it', async ({ window }) => {
  await goToLongList(window)

  await dragRow(window, 'Later', 'charlie')
  await namesAre(window, 'alpha bravo Later Work charlie delta Hobby')
  await dragRow(window, 'Hobby', 'alpha')
  await namesAre(window, 'alpha bravo Hobby Later Work charlie delta')
  await dragRow(window, 'Hobby', 'space')

  await namesAre(window, 'alpha bravo Later Work charlie delta Hobby')
})

test.describe('on a list without this project', () => {
  test.use({ situation: 'not-listed' })

  test('drags nothing away from "Add this project", and saves no drop that moves nothing', async ({
    window,
    home,
  }) => {
    await goToLongList(window)

    await dragRow(window, 'Add this project', 'bravo')
    await dragRow(window, 'alpha', 'Add this project')
    await dragRow(window, 'bravo', 'bravo')
    await dragRow(window, 'bravo', 'space')
    await dragRow(window, 'alpha', 'space')

    const names = projectNames(window)
    await expect(names).toHaveText(['Add this project', 'bravo', 'alpha'])
    const saved = await readFile(path.join(home, 'lobby/list.json'), 'utf8')
    expect(JSON.parse(saved).undo).toHaveLength(1)
    await expect(window.locator('.notification-toast')).toHaveCount(0)
  })
})
