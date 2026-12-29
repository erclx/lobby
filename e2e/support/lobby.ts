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

/** One project's row, by the name of its folder. */
export function projectRow(window: Page, name: string): Locator {
  return lobbySection(window).getByRole('treeitem', {
    name: new RegExp(`^${name},`),
  })
}

/** The row the keyboard is on. */
export function keyboardRow(window: Page): Locator {
  return lobbySection(window).locator('.monaco-list:focus .focused')
}

/** The names on the list from top to bottom, whatever else each row says. */
export function projectNames(window: Page): Locator {
  return lobbySection(window).getByRole('treeitem').locator('.label-name')
}

/** The message at the bottom right holding this text. */
export function message(window: Page, text: string): Locator {
  return window.locator('.notification-toast').filter({ hasText: text })
}

/** The box at the top that commands open. */
export function inputBox(window: Page): Locator {
  return window.locator('.quick-input-widget')
}
