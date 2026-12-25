import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

import { _electron, type Page, test as base } from '@playwright/test'
import {
  downloadAndUnzipVSCode,
  resolveCliArgsFromVSCodeExecutablePath,
} from '@vscode/test-electron'

const VSCODE_VERSION = '1.151.1'

export type Theme = 'dark' | 'light'

export const THEME_NAMES: readonly Theme[] = ['dark', 'light']

const THEMES = {
  dark: 'Default Dark Modern',
  light: 'Default Light Modern',
} as const satisfies Record<Theme, string>

/** VS Code's own variables would tie the new window to the one this ran from. */
function cleanEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !/^(VSCODE|ELECTRON)_/.test(entry[0]),
    ),
  )
}

function installLobby(
  executable: string,
  user: string,
  extensions: string,
): void {
  // Without reuseMachineInstall it points VS Code at a folder in the repository
  const [cli, ...args] = resolveCliArgsFromVSCodeExecutablePath(executable, {
    reuseMachineInstall: true,
  })
  if (!cli) throw new Error(`No VS Code command beside ${executable}`)
  execFileSync(
    cli,
    [
      ...args,
      '--user-data-dir',
      user,
      '--extensions-dir',
      extensions,
      '--install-extension',
      'lobby.vsix',
    ],
    { env: { ...cleanEnv(), DONT_PROMPT_WSL_INSTALL: '1' }, stdio: 'pipe' },
  )
}

interface WindowFixtures {
  theme: Theme
  window: Page
}

/** A real VS Code with the packaged Lobby installed, and nothing of the user's. */
export const test = base.extend<WindowFixtures, { vscode: string }>({
  vscode: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
    async ({}, use) => {
      await use(
        await downloadAndUnzipVSCode({
          version: VSCODE_VERSION,
          cachePath: path.join(homedir(), '.cache', 'vscode-test'),
        }),
      )
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  theme: ['dark', { option: true }],
  window: async ({ theme, vscode }, use, testInfo) => {
    const home = await mkdtemp(path.join(tmpdir(), 'lobby-'))
    const user = path.join(home, 'user')
    const extensions = path.join(home, 'extensions')
    const project = path.join(home, 'alpha')
    await Promise.all([
      mkdir(path.join(user, 'User'), { recursive: true }),
      mkdir(project),
    ])
    await writeFile(
      path.join(user, 'User', 'settings.json'),
      JSON.stringify({
        'chat.disableAIFeatures': true,
        'extensions.ignoreRecommendations': true,
        'security.workspace.trust.enabled': false,
        'telemetry.telemetryLevel': 'off',
        'update.mode': 'none',
        'window.menuStyle': 'custom',
        'workbench.colorTheme': THEMES[theme],
        'workbench.secondarySideBar.defaultVisibility': 'hidden',
        'workbench.startupEditor': 'none',
      }),
    )
    installLobby(vscode, user, extensions)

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
