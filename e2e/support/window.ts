import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import {
  _electron,
  type ElectronApplication,
  expect,
  type Page,
  test as base,
} from '@playwright/test'
import { resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron'

import { holdScreen, PLACES_FOLDER, screenPlaces } from './screen'
import { buildSituation, type Situation } from './situation'
import {
  cleanEnv,
  downloadVim,
  downloadVSCode,
  installLobby,
  QUIET_ARGS,
  QUIET_SETTINGS,
} from './vscode'

export type Theme = 'dark' | 'light'

export const THEME_NAMES: readonly Theme[] = ['dark', 'light']

const THEMES = {
  dark: 'Default Dark Modern',
  light: 'Default Light Modern',
} as const satisfies Record<Theme, string>

/** A running VS Code, and how to open and find its windows. */
export interface Desktop {
  app: ElectronApplication
  /** Opens a folder, a workspace file, or several folders in one window. */
  openWindow: (...paths: readonly string[]) => Promise<Page>
  /** The window of a project, by name, once there is one. */
  windowOf: (name: string) => Promise<Page>
  /** The title of the window that has the keyboard. */
  front: () => Promise<string>
  /** Gives a window the keyboard, as clicking it on a desktop does. */
  bringForward: (window: Page) => Promise<void>
}

/** The sections of the Explorer in order, with Lobby above the files. */
const ON_TOP = [
  'lobby.list',
  'workbench.explorer.fileView',
  'outline',
  'timeline',
].map((id, order) => ({ id, isHidden: false, order }))

/** Finds a window by the project in its title, such as `notes.md - alpha`. */
async function findWindow(
  app: ElectronApplication,
  name: string,
): Promise<Page | undefined> {
  const titled = await Promise.all(
    app.windows().map(async (page) => ({ page, title: await page.title() })),
  )
  return titled.find(({ title }) => title.split(' - ').includes(name))?.page
}

interface WindowFixtures {
  theme: Theme
  /** What the list shows, by the name of its situation. */
  situation: Situation
  /** Whether VS Code trusts the project. Off, it opens in Restricted Mode. */
  trusted: boolean
  /** Whether the Vim extension is there too, which wants some of Lobby's keys. */
  vim: boolean
  /**
   * Whether Lobby is the first section of the Explorer, where a person drags
   * it. Off, it is the last, where a new user finds it.
   */
  onTop: boolean
  /** A file of the project to start in, by name. Without one, no editor opens. */
  file: string | undefined
  /** The made-up home folder, holding `repos` and the list in `lobby`. */
  home: string
  desktop: Desktop
  window: Page
}

interface PartFixtures {
  vscode: string
  /** What sends a window to this part's own hidden screen. Empty off Linux. */
  hiddenScreen: Record<string, string>
}

/**
 * Starts VS Code once and closes it. In the first start on a Mac, a window that
 * is asked to come to the front can stay behind, whichever test it falls on.
 */
async function warmUp(vscode: string): Promise<void> {
  const home = await mkdtemp(path.join(tmpdir(), 'lobby-warm-up-'))
  const app = await _electron.launch({
    executablePath: vscode,
    env: { ...cleanEnv(), HOME: home },
    args: [
      '--no-sandbox',
      '--disable-gpu',
      ...QUIET_ARGS,
      `--user-data-dir=${path.join(home, 'user')}`,
      `--extensions-dir=${path.join(home, 'extensions')}`,
    ],
  })
  try {
    const window = await app.firstWindow()
    await expect(window.locator('.monaco-workbench')).toBeVisible({
      timeout: 60_000,
    })
  } finally {
    await app.close()
    await rm(home, { recursive: true, force: true, maxRetries: 10 })
  }
}

/**
 * Puts Lobby above the files in the Explorer, as dragging its title there once
 * does. VS Code keeps the order in this database, for every window.
 */
async function putOnTop(user: string): Promise<void> {
  // Loaded here alone, since Node 22 warns about it and few runs need it
  const { DatabaseSync } = await import('node:sqlite')
  const folder = path.join(user, 'User', 'globalStorage')
  await mkdir(folder, { recursive: true })
  const database = new DatabaseSync(path.join(folder, 'state.vscdb'))
  database.exec(
    'CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)',
  )
  database
    .prepare('INSERT INTO ItemTable VALUES (?, ?)')
    .run('workbench.explorer.views.state.hidden', JSON.stringify(ON_TOP))
  database.close()
}

/** A real VS Code with the packaged Lobby installed, and nothing of the user's. */
export const test = base.extend<WindowFixtures, PartFixtures>({
  hiddenScreen: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
    async ({}, use) => {
      if (process.platform !== 'linux') {
        await use({})
        return
      }
      const places = screenPlaces(availableParallelism())
      const screen = await holdScreen({
        env: process.env,
        folder: PLACES_FOLDER,
        places,
        waiting: () =>
          console.log(
            `Waiting for one of the ${places} hidden screens this machine allows`,
          ),
      })
      await use(screen.env)
      await screen.release()
    },
    // Its own limit, and none, since another session's run can take long
    { scope: 'worker', timeout: 0 },
  ],
  vscode: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
    async ({}, use) => {
      const vscode = await downloadVSCode()
      if (process.platform === 'darwin') await warmUp(vscode)
      await use(vscode)
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  theme: ['dark', { option: true }],
  situation: ['empty', { option: true }],
  trusted: [true, { option: true }],
  vim: [false, { option: true }],
  onTop: [false, { option: true }],
  file: [undefined, { option: true }],
  // oxlint-disable-next-line no-empty-pattern -- Playwright reads the parameter's shape
  home: async ({}, use) => {
    // Windows can give the short name of a folder, and VS Code shows the true one
    const temporary = await realpath(tmpdir())
    const home = await mkdtemp(path.join(temporary, 'lobby-'))
    await use(home)
    // Windows holds a file for a moment after the program that had it ends
    await rm(home, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    })
  },
  desktop: async (
    { theme, situation, trusted, vim, onTop, file, hiddenScreen, vscode, home },
    use,
    testInfo,
  ) => {
    const user = path.join(home, 'user')
    const extensions = path.join(home, 'extensions')
    const [stage] = await Promise.all([
      buildSituation(situation, home),
      mkdir(path.join(user, 'User'), { recursive: true }),
      ...(onTop ? [putOnTop(user)] : []),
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
        // A Mac puts a long dash here, and the tests split a title on this one
        'window.titleSeparator': ' - ',
        'workbench.colorTheme': THEMES[theme],
      }),
    )
    // Without reuseMachineInstall it points VS Code at a folder in the repository
    const cli = resolveCliArgsFromVSCodeExecutablePath(vscode, {
      reuseMachineInstall: true,
    })
    const beside = vim ? [await downloadVim()] : []
    installLobby([...cli, '--user-data-dir', user], extensions, beside)

    const files = file ? [path.join(stage.project, file)] : []
    await Promise.all(files.map((name) => writeFile(name, '')))
    const env = {
      ...cleanEnv(),
      ...stage.env,
      ...hiddenScreen,
      // Windows finds the home folder by this, and ignores `HOME`
      USERPROFILE: home,
    }
    const args = [
      '--no-sandbox',
      '--disable-gpu',
      ...QUIET_ARGS,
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
        openWindow: async (...paths) => {
          const [page] = await Promise.all([
            app.waitForEvent('window'),
            promisify(execFile)(vscode, [...args, '--new-window', ...paths], {
              env,
            }),
          ])
          return page
        },
        windowOf: async (name) => {
          let found: Page | undefined
          await expect(async () => {
            found = await findWindow(app, name)
            expect(found, `a window of ${name}`).toBeDefined()
          }).toPass({ timeout: 20_000 })
          if (!found) throw new Error(`No window of ${name}`)
          return found
        },
        front: () =>
          app.evaluate(
            ({ BrowserWindow }) =>
              BrowserWindow.getFocusedWindow()?.getTitle() ?? '',
          ),
        bringForward: async (page) => {
          const target = await app.browserWindow(page)
          await target.evaluate((browserWindow) => browserWindow.focus())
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
