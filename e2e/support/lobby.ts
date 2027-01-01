import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { expect, type Locator, type Page } from '@playwright/test'

/** The Lobby section in the Explorer, title included. */
export function lobbySection(window: Page): Locator {
  return window.locator('.pane').filter({ has: sectionTitle(window) })
}

/**
 * Its title, which folds it, and carries the total while it is folded, or the
 * number being typed.
 */
export function sectionTitle(window: Page): Locator {
  return window.getByRole('button', {
    name: /^Lobby( \(\d+\)| - \d+)? Section$/,
  })
}

/** Waits for a row's number, or `none`. VS Code draws it in CSS and in no text. */
export async function expectNumber(
  window: Page,
  name: string,
  number: string,
): Promise<void> {
  await expect(
    projectRow(window, name).locator('.monaco-icon-label'),
  ).toHaveCSS('content', number === 'none' ? 'none' : `"${number}"`, {
    pseudo: 'after',
    // A window at the back reads every 15 seconds
    timeout: 25_000,
  })
}

/** What Lobby says in the Status Bar. */
export function statusTotal(window: Page): Locator {
  return window.locator('.part.statusbar').getByRole('button', {
    name: /^Lobby: /,
  })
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

/**
 * Goes to a list with more rows than fit, and folds the files above it. VS Code
 * draws no row that is out of sight, and a list that scrolls moves a drop.
 */
export async function goToLongList(window: Page): Promise<void> {
  await goToRow(window)
  await window.getByRole('button', { name: /^Explorer Section/ }).click()
  let last: number | undefined
  // The sections slide to their new places, and a drag would miss its row
  await expect(async () => {
    const before = last
    last = (await lobbySection(window).boundingBox())?.y
    expect(last).toBe(before)
  }).toPass({ timeout: 10_000, intervals: [200] })
  await goToRow(window)
}

/** The row of a project, by the name of its folder, or of a group by its own. */
export function projectRow(window: Page, name: string): Locator {
  return lobbySection(window).getByRole('treeitem', {
    name: new RegExp(`^${name}(,|$)`),
  })
}

/**
 * Right-clicks a row and picks an entry. VS Code ignores a click in the moment
 * a menu opens, and leaves it open.
 */
export async function chooseInMenu(
  window: Page,
  row: string,
  entry: string,
): Promise<void> {
  await projectRow(window, row).click({ button: 'right' })
  const item = window.getByRole('menuitem', { name: entry })
  await expect(async () => {
    await item.click({ timeout: 1_000 })
    await expect(item).toBeHidden({ timeout: 1_000 })
  }).toPass({ timeout: 10_000 })
}

/** Drags a row onto another, or onto the empty space below the list. */
export async function dragRow(
  window: Page,
  name: string,
  onto: string | 'space',
): Promise<void> {
  const centerOf = async (target: Locator) => {
    const box = await target.boundingBox()
    if (!box) throw new Error('Nothing to drag there')
    return { x: box.x + 60, y: box.y + box.height / 2 }
  }
  const from = await centerOf(projectRow(window, name))
  const below = await lobbySection(window).boundingBox()
  if (!below) throw new Error('The section is out of sight')
  const to =
    onto === 'space'
      ? { x: below.x + 60, y: below.y + below.height - 12 }
      : await centerOf(projectRow(window, onto))
  await window.mouse.move(from.x, from.y)
  await window.mouse.down()
  // VS Code starts a drag after a few pixels, and takes the row last crossed
  await window.mouse.move(from.x + 8, from.y + 4, { steps: 4 })
  await window.mouse.move(to.x, to.y, { steps: 10 })
  // A group lights up together with everything in it
  await expect(
    lobbySection(window).locator('.drop-target').first(),
  ).toBeAttached()
  await window.mouse.up()
}

/** The row the keyboard is on. */
export function keyboardRow(window: Page): Locator {
  return lobbySection(window).locator('.monaco-list:focus .focused')
}

/**
 * Presses keys one after another, with Shift for a capital or a question mark.
 * Playwright types those without it, and VS Code then sees another key.
 */
export async function press(window: Page, keys: string): Promise<void> {
  for (const key of keys) {
    const shifted = key === '?' ? 'Slash' : key
    await window.keyboard.press(/[A-Z?]/.test(key) ? `Shift+${shifted}` : key)
  }
}

/** Presses keys, and waits for the row they lead to. */
export async function pressTo(
  window: Page,
  keys: string,
  name: string,
): Promise<void> {
  await press(window, keys)
  await expect(keyboardRow(window)).toContainText(name)
}

/** Opens a closed project, and closes its window before Lobby runs in it. */
export async function openAndLose(window: Page, name: string): Promise<void> {
  const [page] = await Promise.all([
    window.context().waitForEvent('page'),
    projectRow(window, name).click(),
  ])
  await page.close()
}

/** The names in sight from top to bottom, groups too, whatever else each row says. */
export function projectNames(window: Page): Locator {
  return lobbySection(window).getByRole('treeitem').locator('.label-name')
}

/** The number being typed, which shows beside the section's title. */
export function typedNumber(window: Page): Locator {
  return sectionTitle(window).locator('.description')
}

/** The message at the bottom right holding this text. */
export function message(window: Page, text: string): Locator {
  return window.locator('.notification-toast').filter({ hasText: text })
}

/** The box at the top that commands open. */
export function inputBox(window: Page): Locator {
  return window.locator('.quick-input-widget')
}

/** One line of the Command Palette. */
export function paletteEntry(window: Page, name: string): Locator {
  return inputBox(window).getByRole('option', { name })
}

/**
 * Gives a command of the list the key Ctrl+F9, which works everywhere, and
 * waits until the menu of keys shows it by the command's title.
 */
export async function bindKey(
  window: Page,
  home: string,
  command: string,
  title: string,
): Promise<void> {
  await writeFile(
    path.join(home, 'user/User/keybindings.json'),
    JSON.stringify([{ key: 'ctrl+f9', command, args: { from: 'list' } }]),
  )
  await expect(async () => {
    await window.keyboard.press('Shift+Slash')
    await expect(
      paletteEntry(window, `Lobby: ${title}, Control+F9`),
    ).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  await window.keyboard.press('Escape')
  await expect(inputBox(window)).toBeHidden()
}

function terminal(window: Page): Locator {
  return window.locator('.part.panel .xterm')
}

/** The terminal in the panel, when the keyboard is in it. */
export function keyboardInTerminal(window: Page): Locator {
  return terminal(window).locator('*:focus')
}

/**
 * Opens a terminal and clicks into it. The key alone leaves the keyboard where
 * it was when VS Code is still looking for the machine's shells.
 */
export async function openTerminal(window: Page): Promise<void> {
  await window.keyboard.press('Control+Backquote')
  await terminal(window).click({ timeout: 20_000 })
  await expect(keyboardInTerminal(window)).toBeAttached()
}

/**
 * Takes a path in VS Code's own file picker, with the button of that name. The
 * picker writes its start folder over what was typed until it lists that folder,
 * and until it lists the folder of the typed path, the button goes up instead.
 */
export async function pickPath(
  window: Page,
  target: string,
  button: string,
): Promise<void> {
  const box = inputBox(window)
  const text = box.getByRole('textbox')
  await expect(box.getByRole('button', { name: button })).toBeVisible()
  await expect(box.getByRole('option', { name: '..' })).toBeVisible()
  await text.fill(target)
  await expect(
    box.getByRole('option', { name: path.basename(target) }),
  ).toBeVisible()
  await box.getByRole('button', { name: button }).click()
}
