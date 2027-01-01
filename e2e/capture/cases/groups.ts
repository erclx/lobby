import { expect, type Page } from '@playwright/test'

import {
  expectNumber,
  goToLongList,
  keyboardRow,
  press,
  pressTo,
  projectRow,
} from '../../support/lobby'
import type { CaptureCase } from '../capture-case'

/** Goes to the list, once everybody who waits is counted. */
async function goToGroups(window: Page): Promise<void> {
  await goToLongList(window)
  await expectNumber(window, 'Hobby', '3')
}

/** Folds the group the keyboard is on, and waits for what it says. */
async function fold(window: Page, name: string, says: string): Promise<void> {
  await press(window, 'h')
  await expect(projectRow(window, name)).toContainText(says)
}

export const GROUP_CASES: readonly CaptureCase[] = [
  { name: 'open', situation: 'groups', arrange: goToGroups },
  {
    name: 'folded',
    situation: 'groups',
    arrange: async (window) => {
      await goToGroups(window)
      await pressTo(window, 'jj', 'Work')
      await fold(window, 'Work', '2 projects')
      await expectNumber(window, 'Work', '1')
    },
  },
  {
    name: 'folded-here',
    situation: 'groups',
    arrange: async (window) => {
      await goToGroups(window)
      await press(window, '2J')
      await pressTo(window, 'h', 'Work')
      await fold(window, 'Work', '3 projects, here')
      await expectNumber(window, 'Work', '1')
    },
  },
  {
    name: 'empty',
    situation: 'groups',
    arrange: async (window) => {
      await goToGroups(window)
      await press(window, 'G')
      await expect(keyboardRow(window)).toContainText('empty')
    },
  },
]
