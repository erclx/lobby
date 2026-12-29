import { goToLobby, lobbySection } from './support/lobby'
import { expect, test, THEME_NAMES } from './support/window'

for (const theme of THEME_NAMES) {
  test.describe(`in the ${theme} theme`, () => {
    test.use({ theme })

    test('Alt+L opens the Lobby section and puts the keyboard in it', async ({
      window,
    }, testInfo) => {
      const title = lobbySection(window).getByRole('button', {
        name: 'Lobby Section',
      })
      await expect(title).toHaveAttribute('aria-expanded', 'false')

      await goToLobby(window)

      await expect(title).toHaveAttribute('aria-expanded', 'true')
      await window.screenshot({ path: testInfo.outputPath('section.png') })
    })
  })
}

test.describe('in an untrusted folder', () => {
  test.use({ trusted: false })

  test('the Lobby section is there', async ({ window }, testInfo) => {
    await expect(window.getByText('Restricted Mode is intended')).toBeVisible()

    await expect(lobbySection(window)).toBeVisible()
    await window.screenshot({ path: testInfo.outputPath('untrusted.png') })
  })
})
