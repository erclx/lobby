import { expect, type Page } from '@playwright/test'

import {
  goToRow,
  openAndLose,
  projectNames,
  projectRow,
  typedNumber,
} from '../../support/lobby'
import type { CaptureCase } from '../capture-case'

function showRows(...names: readonly string[]) {
  return async (window: Page): Promise<void> => {
    await goToRow(window)
    await expect(projectNames(window)).toHaveText([...names])
  }
}

export const LIST_CASES: readonly CaptureCase[] = [
  {
    name: 'projects',
    situation: 'projects',
    arrange: showRows('alpha', 'bravo', 'charlie'),
  },
  {
    name: 'opening',
    situation: 'projects',
    arrange: async (window) => {
      await goToRow(window)
      // A window that never answers holds the state for the picture
      await openAndLose(window, 'bravo')
      await expect(projectRow(window, 'bravo')).toContainText('opening')
    },
  },
  {
    name: 'typed-number',
    situation: 'projects',
    arrange: async (window) => {
      await goToRow(window)
      await window.keyboard.type('12')
      await expect(typedNumber(window)).toHaveText('12')
    },
  },
  {
    name: 'folder-missing',
    situation: 'folder-missing',
    arrange: showRows('alpha', 'bravo', 'charlie'),
  },
  {
    name: 'same-name',
    situation: 'same-name',
    arrange: showRows('alpha', 'web', 'web'),
  },
  {
    name: 'not-listed',
    situation: 'not-listed',
    arrange: showRows('Add this project', 'alpha', 'bravo'),
  },
  {
    name: 'icons',
    situation: 'icons',
    arrange: showRows('alpha', 'bravo', 'charlie', 'delta', 'echo'),
  },
]
