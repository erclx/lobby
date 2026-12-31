import { execFileSync, execSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'

import { downloadAndUnzipVSCode } from '@vscode/test-electron'

const VSCODE_VERSION = '1.151.1'

/** The Vim extension Lobby shares its keys with, and what its file adds up to. */
const VIM_VERSION = '1.33.1'
const VIM_SHA256 =
  '3fcba1b50e7e98cb01969a88542c377b08fe932d0814ae1beb649b56714cd48f'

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

function isVim(file: Buffer): boolean {
  return createHash('sha256').update(file).digest('hex') === VIM_SHA256
}

/** The pinned Vim extension, downloaded once for every checkout. */
export async function downloadVim(): Promise<string> {
  const name = `vscodevim.vim-${VIM_VERSION}.vsix`
  const kept = path.join(VSCODE_CACHE, name)
  const before = await readFile(kept).catch(() => undefined)
  if (before && isVim(before)) return kept
  const address = `https://open-vsx.org/api/vscodevim/vim/${VIM_VERSION}/file/${name}`
  const answer = await fetch(address, { signal: AbortSignal.timeout(60_000) })
  if (!answer.ok) throw new Error(`${address} answered ${answer.status}`)
  const file = Buffer.from(await answer.arrayBuffer())
  if (!isVim(file)) throw new Error(`${address} is not the file it was`)
  await mkdir(VSCODE_CACHE, { recursive: true })
  // Swapped in one step, since another part of the run can be doing the same
  const fresh = `${kept}.${randomUUID()}`
  await writeFile(fresh, file)
  await rename(fresh, kept)
  return kept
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

/**
 * Installs the packaged Lobby, given the command and its data folder, and the
 * files of any extensions to have beside it.
 */
export function installLobby(
  command: readonly string[],
  extensions: string,
  beside: readonly string[] = [],
): void {
  const [cli, ...args] = command
  if (!cli) throw new Error('No VS Code command to install Lobby with')
  const install = [
    ...args,
    '--extensions-dir',
    extensions,
    ...['lobby.vsix', ...beside].flatMap((file) => [
      '--install-extension',
      file,
    ]),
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
