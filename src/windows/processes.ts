import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

import type { Machine } from '../claude/sessions'
import { codeOf } from '../list/store'
import { powerShellOptions, startPowerShell } from './desktop'

/**
 * Each running process with the one that started it. It is 0 at the top, and
 * missing when nobody can say, such as when that one ended.
 */
export type Parents = ReadonlyMap<number, number | undefined>

/** Longer than a window waits for it, so this only ends one that is stuck. */
const PATIENCE_MS = 5000

/** What reading a process that just ended fails with. */
const GONE: readonly unknown[] = ['ENOENT', 'ESRCH']

/** Prints a process, its parent, when it started in ms, and its name. */
const ON_WINDOWS = `$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, Name |
  ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $([long]($_.CreationDate.Ticks / 10000)) $($_.Name)" }`

/** What starts everything else on Windows, after its own parent ended. */
const TOP_ON_WINDOWS = /^(explorer|wininit)\.exe$/i

/** Reads the parent of one process on Linux, or nothing when it is hidden. */
async function parentInProc(pid: string): Promise<number | undefined | 'gone'> {
  try {
    const status = await readFile(`/proc/${pid}/status`, 'utf8')
    const parent = /^PPid:\s+(\d+)$/m.exec(status)?.[1]
    return parent === undefined ? undefined : Number(parent)
  } catch (error) {
    // Anything else can be a process that is there, and must not read as gone
    return GONE.includes(codeOf(error)) ? 'gone' : undefined
  }
}

async function fromProc(): Promise<Parents> {
  const names = await readdir('/proc')
  const parents = new Map<number, number | undefined>()
  await Promise.all(
    names
      .filter((name) => /^\d+$/.test(name))
      .map(async (name) => {
        const parent = await parentInProc(name)
        if (parent !== 'gone') parents.set(Number(name), parent)
      }),
  )
  return parents
}

/**
 * Reads what Windows printed, which goes on naming a parent that ended. Git
 * Bash ends the one that starts a script, so such a line leads nowhere known.
 */
export function readWindowsTable(printed: string): Parents {
  const lines = printed.matchAll(/^(\d+) (\d+) (\d+) (.*?)\r?$/gm)
  const table = new Map(
    [...lines].map(([, pid, parent, started, name = '']) => [
      Number(pid),
      { parent: Number(parent), started: Number(started), name },
    ]),
  )
  return new Map(
    [...table].map(([pid, { parent, started, name }]) => {
      if (TOP_ON_WINDOWS.test(name)) return [pid, 0]
      const above = table.get(parent)
      // A younger one only got the number of the parent that ended
      return [pid, above && above.started <= started ? parent : undefined]
    }),
  )
}

async function fromWindows({ platform, home, env }: Machine): Promise<Parents> {
  const { file, args } = await startPowerShell(ON_WINDOWS, platform, env)
  const { stdout } = await promisify(execFile)(file, [...args], {
    ...powerShellOptions({ home, env }),
    timeout: PATIENCE_MS,
    maxBuffer: 16 * 1024 * 1024,
  })
  return readWindowsTable(stdout)
}

async function fromPs(): Promise<Parents> {
  const { stdout } = await promisify(execFile)(
    '/bin/ps',
    ['-axo', 'pid=,ppid='],
    { timeout: PATIENCE_MS, maxBuffer: 16 * 1024 * 1024 },
  )
  const lines = stdout.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)
  return new Map([...lines].map(([, pid, up]) => [Number(pid), Number(up)]))
}

function readTable(machine: Machine): Promise<Parents> {
  switch (machine.platform) {
    case 'win32':
      return fromWindows(machine)
    case 'linux':
      return fromProc()
    default:
      return fromPs()
  }
}

/** Reads every process of this system, and fails when it cannot. */
export async function readParents(machine: Machine): Promise<Parents> {
  const parents = await readTable(machine)
  // Without this very process in it, the answer is no list of processes
  if (!parents.has(process.pid)) throw new Error('No processes to read')
  return parents
}
