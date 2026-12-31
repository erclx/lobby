import { type ChildProcess, execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'

import type { PutBack, Seen } from './spot'

/** A look and a move take under a second, so one this slow is stuck. */
const PATIENCE_MS = 15_000

const POWERSHELL = String.raw`System32\WindowsPowerShell\v1.0\powershell.exe`

/** Windows could not be asked, for the reason in its message. */
export class DesktopError extends Error {
  constructor(reason: string) {
    super(`Lobby could not move the windows. ${reason}`)
    this.name = 'DesktopError'
  }
}

/** The windows of VS Code on the person's screen. */
export interface Desktop {
  /**
   * Looks once, and moves what the answer names. Gives back the handles of the
   * windows that moved, since one can close or refuse in between.
   */
  move(decide: (seen: Seen) => readonly PutBack[]): Promise<ReadonlySet<number>>
}

/** How to start a program, in the words of `spawn`. */
interface Start {
  file: string
  args: readonly string[]
}

/** Whether the person sits at a Windows this Lobby can reach. */
export function hasDesktop({
  platform,
  remoteName,
  isWeb,
}: {
  platform: NodeJS.Platform
  remoteName: string | undefined
  isWeb: boolean
}): boolean {
  if (isWeb) return false
  return remoteName === 'wsl' || (platform === 'win32' && !remoteName)
}

/**
 * Finds PowerShell by its full path, so no project can slip in its own. The
 * script goes along encoded, since a script in a file is blocked by default.
 */
export async function startPowerShell(
  script: string,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
): Promise<Start> {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded]
  if (platform === 'win32') {
    const root = env.SystemRoot ?? String.raw`C:\Windows`
    return { file: path.win32.join(root, POWERSHELL), args }
  }
  const { stdout } = await promisify(execFile)('/bin/wslpath', [
    '-u',
    path.win32.join(String.raw`C:\Windows`, POWERSHELL),
  ])
  return { file: stdout.trim(), args }
}

/**
 * How PowerShell runs, from the home folder and without `PSModulePath`. Set by
 * a newer PowerShell, that has the old one load parts it cannot run.
 */
export function powerShellOptions({
  home,
  env,
}: {
  home: string
  env: NodeJS.ProcessEnv
}): { cwd: string; env: NodeJS.ProcessEnv; windowsHide: true } {
  return {
    cwd: home,
    env: Object.fromEntries(
      Object.entries(env).filter(([name]) => !/^PSModulePath$/i.test(name)),
    ),
    windowsHide: true,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isSeen(value: unknown): value is Seen {
  return (
    isRecord(value) &&
    isRecord(value.screen) &&
    isRecord(value.screen.area) &&
    typeof value.screen.scale === 'number' &&
    Array.isArray(value.screens) &&
    Array.isArray(value.windows)
  )
}

/** Reads one line of the script, which can hold why it stopped instead. */
function readLine(line: string): unknown {
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    throw new DesktopError(line.trim())
  }
  if (isRecord(value) && typeof value.error === 'string') {
    throw new DesktopError(value.error.trim())
  }
  return value
}

/** Has one talk with the script, being what it sees and what moves. */
async function talk(
  child: ChildProcess,
  decide: (seen: Seen) => readonly PutBack[],
): Promise<ReadonlySet<number>> {
  const { stdin, stdout, stderr } = child
  if (!stdin || !stdout || !stderr) throw new DesktopError('')
  // A script that already ended says why on its other lines
  stdin.on('error', () => {})
  let complaint = ''
  stderr.setEncoding('utf8').on('data', (text: string) => {
    complaint += text
  })
  const failed = new Promise<never>((_resolve, reject) => {
    child.on('error', ({ message }) => reject(new DesktopError(message)))
    child.on('close', () => {
      reject(new DesktopError(complaint.trim() || 'Windows did not answer.'))
    })
  })
  const lines = createInterface({ input: stdout })[Symbol.asyncIterator]()
  const next = async (): Promise<unknown> => {
    const { value, done } = await lines.next()
    return done ? failed : readLine(value)
  }
  const seen = await Promise.race([next(), failed])
  if (!isSeen(seen)) throw new DesktopError('Windows gave no clear answer.')
  const wanted = decide(seen)
  if (wanted.length === 0) {
    stdin.end()
    return new Set()
  }
  const line = wanted.map(({ handle, pid, to }) => ({ handle, pid, ...to }))
  stdin.end(`${JSON.stringify(line)}\n`)
  const answer = await Promise.race([next(), failed])
  if (!isRecord(answer) || !Array.isArray(answer.moved)) {
    throw new DesktopError('Windows gave no clear answer.')
  }
  return new Set(answer.moved)
}

/** Reaches the desktop through a program it starts anew for each move. */
export function createDesktop(
  start: () => Promise<Start>,
  {
    home,
    env,
    patience = PATIENCE_MS,
  }: { home: string; env: NodeJS.ProcessEnv; patience?: number | undefined },
): Desktop {
  const options = powerShellOptions({ home, env })
  return {
    async move(decide) {
      const { file, args } = await start().catch((error: unknown) => {
        throw new DesktopError(error instanceof Error ? error.message : '')
      })
      const child = spawn(file, args, options)
      let timer: NodeJS.Timeout | undefined
      const late = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new DesktopError('Windows took too long.'))
          child.kill()
        }, patience)
      })
      try {
        return await Promise.race([talk(child, decide), late])
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
