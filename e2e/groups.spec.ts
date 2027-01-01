import path from 'node:path'

import type { Page } from '@playwright/test'

import {
  expectNumber,
  goToLongList,
  goToRow,
  keyboardRow,
  openAndLose,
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
  await window.screenshot({ path: testInfo.outputPath('folded.png') })
})
