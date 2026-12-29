import { expect, type Page } from '@playwright/test'

import { goToLobby, projectNames } from '../../support/lobby'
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
