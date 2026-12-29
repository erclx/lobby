import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { constants, homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { resolveCliArgsFromVSCodeExecutablePath } from '@vscode/test-electron'

import { buildSituation, readSituation } from '../e2e/support/situation'
import {
  cleanEnv,
  downloadVSCode,
  installLobby,
  QUIET_SETTINGS,
} from '../e2e/support/vscode'
import { endWithParent } from './dev/parent'
import {
  type Launch,
  prepareWindows,
  stopOnWindows,
  windowsFolders,
} from './try/wsl'

const SETTINGS = {
  ...QUIET_SETTINGS,
  // An update would put back the start script that keeps the copy apart
  'extensions.autoCheckUpdates': false,
  'extensions.autoUpdate': false,
  'security.workspace.trust.enabled': false,
  'update.mode': 'none',
}

/** Ends every program here whose command line holds this name. */
function stopHere(name: string): void {
  // It answers 0 as long as it found one to end
  while (spawnSync('pkill', ['-KILL', '-f', name]).status === 0);
}

/** Makes the folders of one copy, which go with its programs at the end. */
function makeFolders(windowsTemp?: string): { here: string; windows: string } {
  const here = mkdtempSync(path.join(tmpdir(), 'lobby-try-'))
  const name = path.basename(here)
  const windows = windowsTemp ? path.join(windowsTemp, name) : ''
  process.on('exit', () => {
    if (windows) stopOnWindows(name)
    stopHere(name)
    for (const folder of [windows, here].filter(Boolean)) {
      rmSync(folder, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      })
    }
  })
  if (windows) mkdirSync(windows)
  return { here, windows }
}

async function main(): Promise<void> {
  endWithParent()
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.on(signal, () => process.exit(128 + constants.signals[signal]))
  }
  const { positionals } = parseArgs({ allowPositionals: true })
  const [name = 'empty', ...extra] = positionals
  if (extra.length > 0) throw new Error('Name one situation at a time.')
  const situation = readSituation(name)

  const distro = process.env.WSL_DISTRO_NAME
  const windows = distro ? windowsFolders() : undefined
  const folders = makeFolders(windows?.temp)
  const made = path.join(folders.here, 'home')
  mkdirSync(made)
  const stage = await buildSituation(situation, made)
  const env = cleanEnv()
  const data = path.join(folders.here, 'data')

  let extensions: string
  let launch: Launch | undefined
  if (distro && windows) {
    const server = path.join(made, '.vscode-server')
    extensions = path.join(server, 'extensions')
    launch = prepareWindows({
      windows,
      folder: folders.windows,
      settings: SETTINGS,
      serverEnv: {
        ...stage.env,
        PATH: env.PATH ?? '',
        VSCODE_AGENT_FOLDER: server,
      },
      env,
      distro,
      project: stage.project,
    })
    // Without a server of its own version, the copy downloads one
    const programs = path.join(homedir(), '.vscode-server', 'bin')
    if (existsSync(programs)) {
      cpSync(programs, path.join(server, 'bin'), {
        recursive: true,
        verbatimSymlinks: true,
      })
    }
  } else {
    extensions = path.join(folders.here, 'extensions')
    mkdirSync(path.join(data, 'User'), { recursive: true })
    writeFileSync(
      path.join(data, 'User', 'settings.json'),
      JSON.stringify(SETTINGS),
    )
  }

  execFileSync('bun', ['run', 'package'], { stdio: 'inherit' })
  const code = await downloadVSCode()
  const cli = resolveCliArgsFromVSCodeExecutablePath(code, {
    reuseMachineInstall: true,
  })
  installLobby([...cli, '--user-data-dir', data], extensions)

  launch ??= {
    command: code,
    args: [
      // The download cannot set up Chromium's sandbox on Linux
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      '--user-data-dir',
      data,
      '--extensions-dir',
      extensions,
      stage.project,
    ],
    env: { ...env, ...stage.env },
  }
  const app = spawn(
    launch.command,
    [
      ...launch.args,
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-updates',
    ],
    { env: launch.env, stdio: 'ignore' },
  )
  // A Mac app runs on after its last window closes
  const end =
    process.platform === 'darwin' ? 'Quit it' : 'Close its last window'
  console.log(`
Lobby is opening in a VS Code of its own, showing the ${situation} situation.
${end} or press Ctrl+C to end it and remove its folders.`)
  const [status] = await once(app, 'exit')
  if (status !== 0) throw new Error(`VS Code stopped with ${status}.`)
}

try {
  await main()
  process.exit()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
