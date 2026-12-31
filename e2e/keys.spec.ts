import {
  goToRow,
  keyboardRow,
  message,
  projectNames,
  projectRow,
} from './support/lobby'
import { expect, test } from './support/window'

test.use({ situation: 'projects' })

test.describe('the row the keyboard is on', () => {
  test('dd takes off the row the keyboard is on, not the one clicked last', async ({
    window,
  }, testInfo) => {
    await goToRow(window)
    // The project that is open, so a click goes nowhere
    await projectRow(window, 'alpha').click()
    await goToRow(window)
    await window.keyboard.press('ArrowDown')
    await expect(keyboardRow(window)).toContainText('bravo')

    await window.keyboard.type('dd')

    await expect(projectNames(window)).toHaveText(['alpha', 'charlie'])
    await expect(message(window, 'bravo is off the list')).toBeVisible()
    await expect(keyboardRow(window)).toContainText('charlie')
    await window.screenshot({ path: testInfo.outputPath('taken-off.png') })
  })

  test('dd twice in a row takes off the row the keyboard is on each time', async ({
    window,
  }) => {
    await goToRow(window)
    await window.keyboard.press('ArrowDown')
    await expect(keyboardRow(window)).toContainText('bravo')

    await window.keyboard.type('dddd')

    await expect(projectNames(window)).toHaveText(['alpha'])
    await expect(keyboardRow(window)).toContainText('alpha')
  })
})
