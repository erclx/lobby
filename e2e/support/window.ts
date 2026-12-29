import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import {
  _electron,
  type ElectronApplication,
  type Page,
  test as base,
} from '@playwright/test'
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

/** A running VS Code, and how to ask it for one more window. */
interface Desktop {
  app: ElectronApplication
  openWindow: (folder: string) => Promise<Page>
}

interface WindowFixtures {
  theme: Theme
  /** What the list shows, by the name of its situation. */
  situation: Situation
  /** Whether VS Code trusts the project. Off, it opens in Restricted Mode. */
  trusted: boolean
  /** A file of the project to start in, by name. Without one, no editor opens. */
  file: string | undefined
  /** The made-up home folder, holding `repos` and the list in `lobby`. */
  home: string
  desktop: Desktop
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
  file: [undefined, { option: true }],
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
  home: async ({}, use) => {
    const home = await mkdtemp(path.join(tmpdir(), 'lobby-'))
    await use(home)
    await rm(home, { recursive: true, force: true })
  },
  desktop: async (
    { theme, situation, trusted, file, vscode, home },
    use,
    testInfo,
  ) => {
    const user = path.join(home, 'user')
    const extensions = path.join(home, 'extensions')
    const [stage] = await Promise.all([
      buildSituation(situation, home),
      mkdir(path.join(user, 'User'), { recursive: true }),
    ])
    await writeFile(
      path.join(user, 'User', 'settings.json'),
      JSON.stringify({
        ...QUIET_SETTINGS,
        // The system's own picker opens outside the window, out of reach
        'files.simpleDialog.enable': true,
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

    const files = file ? [path.join(stage.project, file)] : []
    await Promise.all(files.map((name) => writeFile(name, '')))
    const env = { ...cleanEnv(), ...stage.env }
    const args = [
      '--no-sandbox',
      '--disable-gpu',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-updates',
      `--user-data-dir=${user}`,
      `--extensions-dir=${extensions}`,
    ]
    const app = await _electron.launch({
      executablePath: vscode,
      env,
      args: [...args, stage.project, ...files],
      recordVideo: {
        dir: testInfo.outputPath('clip'),
        size: { width: 1280, height: 800 },
      },
    })
    try {
      await use({
        app,
        // A second start with the same folders hands over to the first and ends
        openWindow: async (folder) => {
          const [page] = await Promise.all([
            app.waitForEvent('window'),
            promisify(execFile)(vscode, [...args, '--new-window', folder], {
              env,
            }),
          ])
          return page
        },
      })
    } finally {
      await app.close()
    }
  },
  window: async ({ desktop }, use) => {
    await use(await desktop.app.firstWindow())
  },
})

export { expect } from '@playwright/test'
