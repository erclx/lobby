import { expect, type Locator, type Page } from '@playwright/test'

/** The Lobby section in the Explorer, title included. */
export function lobbySection(window: Page): Locator {
  return window
    .locator('.pane')
    .filter({ has: window.getByRole('button', { name: 'Lobby Section' }) })
}

/**
 * Presses Alt+L and waits for the keyboard to reach the section. A press moves
 * the keyboard when it lands, so another one follows only when the first was
 * lost, or it would land later and close whatever the test opened since.
 */
export async function goToLobby(window: Page): Promise<void> {
  const section = lobbySection(window)
  // Until the section shows, VS Code does not know Lobby's keys either
  await expect(section).toBeVisible({ timeout: 20_000 })
  await expect(async () => {
    await window.keyboard.press('Alt+L')
    await expect(section.locator(':focus')).toBeAttached({ timeout: 10_000 })
  }).toPass({ timeout: 25_000 })
}

/** Goes to a list that has rows, and waits until the keyboard is on one. */
export async function goToRow(window: Page): Promise<void> {
  await goToLobby(window)
  await expect(keyboardRow(window)).toBeVisible()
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

/** Opens a closed project, and closes its window before Lobby runs in it. */
export async function openAndLose(window: Page, name: string): Promise<void> {
  const [page] = await Promise.all([
    window.context().waitForEvent('page'),
    projectRow(window, name).click(),
  ])
  await page.close()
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
