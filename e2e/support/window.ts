import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { _electron, type Page, test as base } from '@playwright/test'
import { resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron'

import { buildSituation, type Situation } from './situation'
import {
  cleanEnv,
  downloadVSCode,
  installLobby,
  QUIET_SETTINGS,
} from './vscode'

export type Theme = 'dark' | 'light'

export const THEME_NAMES: readonly Theme[] = ['dark', 'light']

const THEMES = {
  dark: 'Default Dark Modern',
  light: 'Default Light Modern',
} as const satisfies Record<Theme, string>

interface WindowFixtures {
  theme: Theme
  /** What the list shows, by the name of its situation. */
  situation: Situation
  /** Whether VS Code trusts the project. Off, it opens in Restricted Mode. */
  trusted: boolean
  window: Page
}

/** A real VS Code with the packaged Lobby installed, and nothing of the user's. */
export const test = base.extend<WindowFixtures, { vscode: string }>({
  vscode: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
    async ({}, use) => {
      await use(await downloadVSCode())
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  theme: ['dark', { option: true }],
  situation: ['empty', { option: true }],
  trusted: [true, { option: true }],
  window: async ({ theme, situation, trusted, vscode }, use, testInfo) => {
    const home = await mkdtemp(path.join(tmpdir(), 'lobby-'))
    const user = path.join(home, 'user')
    const extensions = path.join(home, 'extensions')
    const [project] = await Promise.all([
      buildSituation(situation, home),
      mkdir(path.join(user, 'User'), { recursive: true }),
    ])
    await writeFile(
      path.join(user, 'User', 'settings.json'),
      JSON.stringify({
        ...QUIET_SETTINGS,
        'security.workspace.trust.enabled': !trusted,
        // Asked, VS Code covers the window until somebody answers
        'security.workspace.trust.startupPrompt': 'never',
        'update.mode': 'none',
        'window.menuStyle': 'custom',
        'workbench.colorTheme': THEMES[theme],
      }),
    )
    // Without reuseMachineInstall it points VS Code at a folder in the repository
    const cli = resolveCliArgsFromVSCodeExecutablePath(vscode, {
      reuseMachineInstall: true,
    })
    installLobby([...cli, '--user-data-dir', user], extensions)

    const app = await _electron.launch({
      executablePath: vscode,
      env: cleanEnv(),
      args: [
        '--no-sandbox',
        '--disable-gpu',
        '--skip-welcome',
        '--skip-release-notes',
        '--disable-updates',
        `--user-data-dir=${user}`,
        `--extensions-dir=${extensions}`,
        project,
      ],
      recordVideo: {
        dir: testInfo.outputPath('clip'),
        size: { width: 1280, height: 800 },
      },
    })
    try {
      await use(await app.firstWindow())
    } finally {
      await app.close()
      await rm(home, { recursive: true, force: true })
    }
  },
})

export { expect } from '@playwright/test'
