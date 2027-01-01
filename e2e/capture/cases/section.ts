import { expect } from '@playwright/test'

import { goToLobby, lobbySection } from '../../support/lobby'
import type { CaptureCase } from '../capture-case'

export const SECTION_CASES: readonly CaptureCase[] = [
  {
    name: 'folded',
    situation: 'empty',
    isFirstStart: true,
    arrange: async (window) => {
      await expect(lobbySection(window)).toBeVisible()
    },
  },
  { name: 'empty', situation: 'empty', arrange: goToLobby },
]
