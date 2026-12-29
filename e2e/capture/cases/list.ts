import { expect, type Page } from '@playwright/test'

import { goToLobby, projectNames, projectRow } from '../../support/lobby'
import type { CaptureCase } from '../capture-case'

function showRows(...names: readonly string[]) {
  return async (window: Page): Promise<void> => {
    await goToLobby(window)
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
    name: 'trash',
    situation: 'projects',
    arrange: async (window) => {
      await showRows('alpha', 'bravo', 'charlie')(window)
      await projectRow(window, 'bravo').hover()
      await expect(
        projectRow(window, 'bravo').getByRole('button', {
          name: 'Take it off the list',
        }),
      ).toBeVisible()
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
]
