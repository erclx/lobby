import { execFileSync, execSync } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'

import { downloadAndUnzipVSCode } from '@vscode/test-electron'

const VSCODE_VERSION = '1.151.1'

/** Where every checkout on this machine keeps its copies of VS Code. */
export const VSCODE_CACHE = path.join(homedir(), '.cache', 'vscode-test')

/** Settings that leave VS Code showing Lobby and little else. */
export const QUIET_SETTINGS = {
  'chat.disableAIFeatures': true,
  'extensions.ignoreRecommendations': true,
  'telemetry.telemetryLevel': 'off',
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'workbench.startupEditor': 'none',
} as const

/**
 * Options that open VS Code with nothing in the way. A made-up home has no
 * keychain, and macOS covers the window to ask for one unless secrets stay in memory.
 */
export const QUIET_ARGS = [
  '--skip-welcome',
  '--skip-release-notes',
  '--disable-updates',
  '--use-inmemory-secretstorage',
] as const

/** The pinned VS Code, for this machine's desktop unless a platform is named. */
export function downloadVSCode(platform?: string): Promise<string> {
  return downloadAndUnzipVSCode({
    version: VSCODE_VERSION,
    cachePath: VSCODE_CACHE,
    ...(platform && { platform }),
  })
}

/** VS Code's own variables would tie the new one to the one this ran from. */
export function cleanEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !/^(VSCODE|ELECTRON)_/.test(entry[0]),
    ),
  )
}

/** Installs the packaged Lobby, given the command and its data folder. */
export function installLobby(
  command: readonly string[],
  extensions: string,
): void {
  const [cli, ...args] = command
  if (!cli) throw new Error('No VS Code command to install Lobby with')
  const install = [
    ...args,
    '--extensions-dir',
    extensions,
    '--install-extension',
    'lobby.vsix',
  ]
  const options = {
    env: { ...cleanEnv(), DONT_PROMPT_WSL_INSTALL: '1' },
    stdio: 'pipe',
  } as const
  if (process.platform === 'win32') {
    // The command is a `.cmd` file there, which only a shell can start
    execSync([cli, ...install].map((word) => `"${word}"`).join(' '), options)
  } else {
    execFileSync(cli, install, options)
  }
}
