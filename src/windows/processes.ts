import { execFile } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

import type { Machine } from '../claude/sessions'
import { codeOf } from '../list/store'
import { powerShellOptions, startPowerShell } from './desktop'

/**
 * Each running process with the one that started it. It is 0 when none did or
 * that one ended, and missing when this system does not say.
 */
export type Parents = ReadonlyMap<number, number | undefined>

/** Longer than a window waits for it, so this only ends one that is stuck. */
const PATIENCE_MS = 5000

/** What reading a process that just ended fails with. */
const GONE: readonly unknown[] = ['ENOENT', 'ESRCH']

const ON_WINDOWS = `$ErrorActionPreference = 'Stop'
Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId |
  ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId)" }`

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

/** Reads lines of two numbers, being a process and its parent. */
function fromLines(printed: string): Map<number, number> {
  const parents = new Map<number, number>()
  for (const [, pid, parent] of printed.matchAll(/^\s*(\d+)\s+(\d+)\s*$/gm)) {
    parents.set(Number(pid), Number(parent))
  }
  return parents
}

async function fromWindows({ platform, home, env }: Machine): Promise<Parents> {
  const { file, args } = await startPowerShell(ON_WINDOWS, platform, env)
  const { stdout } = await promisify(execFile)(file, [...args], {
    ...powerShellOptions({ home, env }),
    timeout: PATIENCE_MS,
    maxBuffer: 16 * 1024 * 1024,
  })
  const parents = fromLines(stdout)
  // Windows goes on naming a parent that ended, which leads nowhere
  for (const [pid, parent] of parents) {
    if (!parents.has(parent)) parents.set(pid, 0)
  }
  return parents
}

async function fromPs(): Promise<Parents> {
  const { stdout } = await promisify(execFile)(
    '/bin/ps',
    ['-axo', 'pid=,ppid='],
    { timeout: PATIENCE_MS, maxBuffer: 16 * 1024 * 1024 },
  )
  return fromLines(stdout)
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
