import { type ChildProcess, execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import path from 'node:path'

/** The one question Lobby asks Claude Code, which changes nothing there. */
const QUESTION = ['agents', '--json', '--all']

/** A read takes about a tenth of a second, so one this slow is stuck. */
const PATIENCE_MS = 5000

const STATUSES: readonly unknown[] = ['busy', 'waiting', 'idle']

const STATES: readonly unknown[] = [
  'working',
  'blocked',
  'done',
  'failed',
  'stopped',
]

export interface Session {
  /** The folder it was started in. */
  folder: string
  /** Whether it needs an answer or a permission before it goes on. */
  isWaiting: boolean
  isWorking: boolean
  /** Its process, only for one you run yourself. */
  pid?: number
}

/** What Claude Code said. Nothing but `ready` says who waits. */
export type ClaudeAnswer =
  | { kind: 'ready'; sessions: readonly Session[] }
  | { kind: 'missing' }
  | { kind: 'unreadable' }

/** Where Lobby runs, passed in so a test can stand in for another system. */
export interface Machine {
  platform: NodeJS.Platform
  home: string
  env: NodeJS.ProcessEnv
}

/** How to start a program, in the words of `execFile`. */
interface Start {
  file: string
  args: readonly string[]
  isVerbatim: boolean
}

async function isProgram(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK)
    return (await stat(file)).isFile()
  } catch {
    return false
  }
}

/**
 * Finds Claude Code by its full path. Starting it by name would let Windows
 * take one from the folder it runs in, which can be a stranger's project.
 */
export async function findClaude(
  { platform, home, env }: Machine,
  isThere: (file: string) => Promise<boolean> = isProgram,
): Promise<string | undefined> {
  const isWindows = platform === 'win32'
  const { delimiter, isAbsolute, join } = isWindows ? path.win32 : path.posix
  const names = isWindows ? ['claude.exe', 'claude.cmd'] : ['claude']
  const folders = (env.PATH ?? '')
    .split(delimiter)
    .filter((folder) => isAbsolute(folder))
  const files = [
    ...folders.flatMap((folder) => names.map((name) => join(folder, name))),
    // The installer on Windows leaves its folder off PATH
    ...(isWindows ? [join(home, '.local', 'bin', 'claude.exe')] : []),
  ]
  // In turn, since PATH in WSL ends with slow folders on the Windows side
  for (const file of files) {
    if (await isThere(file)) return file
  }
  return undefined
}

function system32(program: string, env: NodeJS.ProcessEnv): string {
  const root = env.SystemRoot ?? 'C:\\Windows'
  return path.win32.join(root, 'System32', program)
}

/** Windows starts a `.cmd` only through `cmd.exe`, which reads its own quotes. */
export function startOf(claude: string, { env }: Machine): Start {
  if (!claude.toLowerCase().endsWith('.cmd')) {
    return { file: claude, args: QUESTION, isVerbatim: false }
  }
  return {
    file: system32('cmd.exe', env),
    args: ['/d', '/s', '/c', `""${claude}" ${QUESTION.join(' ')}"`],
    isVerbatim: true,
  }
}

/** Ends a stuck read, with the program that `cmd.exe` started for it. */
function stop(child: ChildProcess, { isVerbatim }: Start, { env }: Machine) {
  if (!isVerbatim) return child.kill('SIGKILL')
  return execFile(
    system32('taskkill.exe', env),
    ['/pid', String(child.pid), '/t', '/f'],
    { windowsHide: true },
    () => child.kill('SIGKILL'),
  )
}

function run(
  start: Start,
  machine: Machine,
  patience: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      start.file,
      start.args,
      {
        // Anywhere else, a project's own settings would apply to the question
        cwd: machine.home,
        env: machine.env,
        maxBuffer: 32 * 1024 * 1024,
        windowsHide: true,
        windowsVerbatimArguments: start.isVerbatim,
      },
      (error, stdout) => {
        clearTimeout(timer)
        if (error) reject(error)
        else resolve(stdout)
      },
    )
    const timer = setTimeout(() => stop(child, start, machine), patience)
  })
}

function readSession(value: unknown): Session | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { cwd, kind, status, state, pid }: Record<string, unknown> = {
    ...value,
  }
  if (typeof cwd !== 'string' || typeof kind !== 'string') return undefined
  // A session that just started has neither for a moment, which is no error
  if (status !== undefined && !STATUSES.includes(status)) return undefined
  if (state !== undefined && !STATES.includes(state)) return undefined
  if (pid !== undefined && typeof pid !== 'number') return undefined
  return {
    folder: cwd,
    isWaiting: status === 'waiting' || state === 'blocked',
    isWorking: status === 'busy' || state === 'working',
    ...(kind === 'interactive' && pid !== undefined && { pid }),
  }
}

/**
 * Reads what Claude Code printed. One session that does not fit spoils the
 * whole answer, since leaving it out could hide somebody who waits.
 */
function readAnswer(printed: string): ClaudeAnswer {
  const answer: unknown = JSON.parse(printed)
  if (!Array.isArray(answer)) return { kind: 'unreadable' }
  const sessions = answer.map(readSession)
  return sessions.every((session) => session !== undefined)
    ? { kind: 'ready', sessions }
    : { kind: 'unreadable' }
}

/** Asks Claude Code which sessions there are. It never throws. */
export async function readSessions(
  machine: Machine,
  patience = PATIENCE_MS,
): Promise<ClaudeAnswer> {
  const claude = await findClaude(machine)
  if (!claude) return { kind: 'missing' }
  try {
    return readAnswer(await run(startOf(claude, machine), machine, patience))
  } catch {
    // It failed, hung, or printed no JSON, and none of those is nobody waiting
    return { kind: 'unreadable' }
  }
}
