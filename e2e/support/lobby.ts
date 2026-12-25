import { expect, type Locator, type Page } from '@playwright/test'

/** The Lobby section in the Explorer, title included. */
export function lobbySection(window: Page): Locator {
  return window
    .locator('.pane')
    .filter({ has: window.getByRole('button', { name: 'Lobby Section' }) })
}

/**
 * Presses Alt+L until the keyboard is in the section. VS Code can take the
 * keyboard back while it is still starting, and a second press changes nothing.
 */
export async function goToLobby(window: Page): Promise<void> {
  const focused = lobbySection(window).locator(':focus')
  await expect(async () => {
    await window.keyboard.press('Alt+L')
    await expect(focused).toBeAttached({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
}
