import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import type { Server } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import { parseArgs } from 'node:util'

import { buildSituation, readSituation } from '../e2e/support/situation'
import {
  cleanEnv,
  downloadVSCode,
  installLobby,
  QUIET_SETTINGS,
  VSCODE_CACHE,
} from '../e2e/support/vscode'
import { createOpener } from './dev/opener'
import { endWithParent } from './dev/parent'

const FIRST_PORT = 8420
const LICENSE = 'https://aka.ms/vscode-server-license'
const ACCEPTED = path.join(VSCODE_CACHE, 'server-license-accepted')

/** Microsoft's name for the browser build that runs on this machine. */
function serverPlatform(): string {
  const { platform, arch } = process
  if (platform === 'linux') return `server-linux-${arch}-web`
  if (platform === 'darwin') {
    return arch === 'arm64' ? 'server-darwin-arm64-web' : 'server-darwin-web'
  }
  throw new Error('bun run dev works on Linux, WSL, and macOS.')
}

/** Records the person's yes, or stops when there is none. */
async function checkLicense(accept: boolean): Promise<void> {
  if (accept) {
    await mkdir(VSCODE_CACHE, { recursive: true })
    await writeFile(ACCEPTED, `${LICENSE}\n`)
  }
  if (existsSync(ACCEPTED)) return
  throw new Error(
    `This runs Microsoft's VS Code Server, which has license terms of its own:
${LICENSE}
Read them, and if you accept, run it once with --accept-license.`,
  )
}

/** The port VS Code's server took, once it is ready to answer. */
async function serverPort(output: Readable): Promise<number> {
  const before: string[] = []
  for await (const line of createInterface({ input: output })) {
    const port = /^Web UI available at http:\/\/localhost:(\d+)/.exec(line)?.[1]
    if (port) return Number(port)
    before.push(line)
  }
  throw new Error(
    ["VS Code's server stopped before it was ready.", ...before].join('\n'),
  )
}

/** Takes the first free port, so each worktree can serve its own page. */
async function listen(opener: Server, port: number): Promise<number> {
  try {
    opener.listen(port, '127.0.0.1')
    await once(opener, 'listening')
    return port
  } catch (error) {
    if (!(error instanceof Error && 'code' in error)) throw error
    if (error.code !== 'EADDRINUSE') throw error
    return listen(opener, port + 1)
  }
}

async function main(): Promise<void> {
  endWithParent()
  const { values, positionals } = parseArgs({
    options: { 'accept-license': { type: 'boolean', default: false } },
    allowPositionals: true,
  })
  const [name = 'empty', ...extra] = positionals
  if (extra.length > 0) throw new Error('Name one situation at a time.')
  const situation = readSituation(name)
  const platform = serverPlatform()
  await checkLicense(values['accept-license'])

  execFileSync('bun', ['run', 'package'], { stdio: 'inherit' })
  const codeServer = await downloadVSCode(platform)

  const home = await mkdtemp(path.join(tmpdir(), 'lobby-dev-'))
  const data = path.join(home, 'server')
  const extensions = path.join(home, 'extensions')
  const made = path.join(home, 'home')
  const machine = path.join(data, 'data', 'Machine')
  const keyFile = path.join(home, 'key')
  const key = randomBytes(32).toString('hex')
  await Promise.all([
    mkdir(made),
    mkdir(machine, { recursive: true }),
    writeFile(keyFile, key, { mode: 0o600 }),
  ])
  const [stage] = await Promise.all([
    buildSituation(situation, made),
    writeFile(
      path.join(machine, 'settings.json'),
      JSON.stringify(QUIET_SETTINGS),
    ),
    cp('scripts/dev/close-panel', path.join(extensions, 'close-panel'), {
      recursive: true,
    }),
  ])

  const command = [
    codeServer,
    '--accept-server-license-terms',
    '--server-data-dir',
    data,
  ]
  const guard = spawn(
    'sh',
    [
      'scripts/dev/guard.sh',
      home,
      ...command,
      '--extensions-dir',
      extensions,
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--connection-token-file',
      keyFile,
      '--telemetry-level',
      'off',
      '--disable-workspace-trust',
      '--default-folder',
      stage.project,
    ],
    {
      detached: true,
      env: { ...cleanEnv(), ...stage.env },
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
  installLobby(command, extensions)
  guard.stdin.write('start\n')

  const port = await serverPort(guard.stdout)
  const page = await listen(createOpener({ port, key }), FIRST_PORT)
  console.log(`
Lobby is open at http://localhost:${page}, showing the ${situation} situation.
VS Code's server is on port ${port}, and answers nothing without its key.
Press Ctrl+C to stop both.`)

  // The key is in the server's own output, so none of it is shown
  guard.stdout.resume()
  await once(guard.stdout, 'end')
  throw new Error("VS Code's server stopped.")
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  // The guard clears up once this process ends, and would keep it open
  process.exit(1)
}
