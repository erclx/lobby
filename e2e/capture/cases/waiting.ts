import { expect, type Page } from '@playwright/test'

import {
  expectNumber,
  goToRow,
  lobbySection,
  sectionTitle,
} from '../../support/lobby'
import type { CaptureCase } from '../capture-case'

function showWords(words: string) {
  return async (window: Page): Promise<void> => {
    await goToRow(window)
    await expect(lobbySection(window).getByText(words)).toBeVisible()
  }
}

export const WAITING_CASES: readonly CaptureCase[] = [
  {
    name: 'numbers',
    situation: 'waiting',
    arrange: async (window) => {
      await goToRow(window)
      await expectNumber(window, 'bravo', '2')
      await expectNumber(window, 'charlie', '9+')
      await expectNumber(window, 'delta', '1')
    },
  },
  {
    name: 'folded',
    situation: 'waiting',
    arrange: async (window) => {
      await expect(sectionTitle(window)).toHaveText('Lobby (14)', {
        timeout: 25_000,
      })
    },
  },
  {
    name: 'counts-off',
    situation: 'counts-off',
    arrange: showWords('Could not read your Claude sessions'),
  },
  {
    name: 'no-claude',
    situation: 'no-claude',
    arrange: showWords('Claude Code was not found'),
  },
]
