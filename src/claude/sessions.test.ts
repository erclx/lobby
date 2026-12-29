import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findClaude, type Machine, readSessions, startOf } from './sessions'

const IS_WINDOWS = process.platform === 'win32'

/** Starts the made-up program beside it, the way npm's own `claude` does. */
const WRAPPER = IS_WINDOWS
  ? `@"${process.execPath}" "%~dp0claude.mjs" %*\r\n`
  : `#!/bin/sh\n"${process.execPath}" "$(dirname "$0")/claude.mjs"\nexit $?\n`

const HANGS = `import { writeFileSync } from 'node:fs'
writeFileSync('running', String(process.pid))
setInterval(() => {}, 1000)`

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

describe('reading the sessions', () => {
  let home: string
  let machine: Machine

  beforeEach(async () => {
    home = await realpath(await mkdtemp(path.join(tmpdir(), 'lobby-claude-')))
    await mkdir(path.join(home, 'bin'))
    // Windows spells the name of it `Path`, and a copy would hold both
    const others = Object.entries(process.env).filter(
      ([name]) => name.toUpperCase() !== 'PATH',
    )
    machine = {
      platform: process.platform,
      home,
      env: {
        ...Object.fromEntries(others),
        PATH: [path.join(home, 'bin'), process.env.PATH].join(path.delimiter),
      },
    }
  })

  // Windows holds a file for a moment after the program that had it ends
  afterEach(() =>
    rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  )

  async function placeClaude(program: string): Promise<void> {
    const bin = path.join(home, 'bin')
    const wrapper = path.join(bin, IS_WINDOWS ? 'claude.cmd' : 'claude')
    await writeFile(path.join(bin, 'claude.mjs'), program)
    await writeFile(wrapper, WRAPPER, { mode: 0o755 })
  }

  async function answer(printed: unknown): Promise<void> {
    await writeFile(path.join(home, 'answer.json'), JSON.stringify(printed))
    await placeClaude(
      `import { readFileSync } from 'node:fs'
console.log(readFileSync('answer.json', 'utf8'))`,
    )
  }

  const BASE = { cwd: '/work/alpha', kind: 'interactive', startedAt: 1 }

  it.each([
    ['held on a permission', { pid: 7, status: 'waiting' }, true, false],
    ['with no process', { kind: 'background', state: 'blocked' }, true, false],
    ['at work', { pid: 7, status: 'busy' }, false, true],
    [
      'at work between two steps',
      { kind: 'background', state: 'working' },
      false,
      true,
    ],
    ['that is idle', { pid: 7, status: 'idle' }, false, false],
    ['that is done', { kind: 'background', state: 'done' }, false, false],
    ['that failed', { kind: 'background', state: 'failed' }, false, false],
    [
      'that was stopped',
      { kind: 'background', state: 'stopped' },
      false,
      false,
    ],
    ['that has just started', { pid: 7 }, false, false],
  ])('knows a session %s', async (_, fields, isWaiting, isWorking) => {
    await answer([{ ...BASE, ...fields }])

    expect(await readSessions(machine)).toMatchObject({
      kind: 'ready',
      sessions: [{ folder: '/work/alpha', isWaiting, isWorking }],
    })
  })

  it('gives the process of a session you run yourself, and of no other', async () => {
    await answer([
      { ...BASE, pid: 7, status: 'idle' },
      { ...BASE, kind: 'background', pid: 8, status: 'busy', state: 'working' },
    ])

    const read = await readSessions(machine)

    expect(
      read.kind === 'ready' && read.sessions.map(({ pid }) => pid),
    ).toEqual([7, undefined])
  })

  it('reads an empty answer as nobody there', async () => {
    await answer([])

    expect(await readSessions(machine)).toEqual({ kind: 'ready', sessions: [] })
  })

  it.each([
    ['an answer that is no list', { sessions: [] }],
    ['a session that is no object', ['alpha']],
    ['a folder that went away', [{ kind: 'interactive', status: 'waiting' }]],
    ['a kind that went away', [{ cwd: '/work/alpha', status: 'waiting' }]],
    ['a new word for status', [{ ...BASE, status: 'needs-you' }]],
    ['a new word for state', [{ ...BASE, state: 'needs-you' }]],
    ['a process that is no number', [{ ...BASE, pid: '7' }]],
    [
      'one odd session among good ones',
      [
        { ...BASE, status: 'idle' },
        { ...BASE, status: 3 },
      ],
    ],
  ])('never reads %s as nobody waiting', async (_, printed) => {
    await answer(printed)

    expect(await readSessions(machine)).toEqual({ kind: 'unreadable' })
  })

  it.each([
    ['fails', "console.log('[]'); process.exitCode = 1"],
    ['prints no JSON', "console.log('unknown option --json')"],
    ['prints nothing', ''],
  ])('never reads a claude that %s as nobody waiting', async (_, program) => {
    await placeClaude(program)

    expect(await readSessions(machine)).toEqual({ kind: 'unreadable' })
  })

  it('gives up on a claude that hangs, and ends what its wrapper started', async () => {
    await placeClaude(HANGS)

    // Long enough for the program to start and leave its number
    expect(await readSessions(machine, 2000)).toEqual({ kind: 'unreadable' })

    const pid = Number(await readFile(path.join(home, 'running'), 'utf8'))
    await expect.poll(() => isRunning(pid), { timeout: 4000 }).toBe(false)
  }, 10_000)

  it('says when there is no claude', async () => {
    await writeFile(path.join(home, 'bin/claude'), 'not a program')
    machine.env.PATH = path.join(home, 'bin')

    expect(await readSessions(machine)).toEqual({ kind: 'missing' })
  })

  it('asks from the home folder, where no project has settings', async () => {
    await placeClaude(
      `import { realpathSync } from 'node:fs'
if (realpathSync.native('.') === ${JSON.stringify(home)}) console.log('[]')`,
    )

    expect(await readSessions(machine)).toEqual({ kind: 'ready', sessions: [] })
  })
})

describe('finding claude', () => {
  const windows: Machine = {
    platform: 'win32',
    home: 'C:\\Users\\sam',
    env: { PATH: 'C:\\Windows;C:\\npm', SystemRoot: 'C:\\Windows' },
  }

  /** Looks on a machine that holds these files and no others. */
  function find(machine: Machine, ...files: readonly string[]) {
    return findClaude(machine, async (file) => files.includes(file))
  }

  it('finds one on PATH ahead of the one the installer left on Windows', async () => {
    const found = await find(
      windows,
      'C:\\npm\\claude.cmd',
      'C:\\Users\\sam\\.local\\bin\\claude.exe',
    )

    expect(found).toBe('C:\\npm\\claude.cmd')
  })

  it('finds the one the installer left off PATH on Windows', async () => {
    const installed = 'C:\\Users\\sam\\.local\\bin\\claude.exe'

    expect(await find(windows, installed)).toBe(installed)
  })

  it.each([
    ['Windows', { ...windows, env: { PATH: '.;;bin' } }],
    [
      'Linux',
      { platform: 'linux', home: '/home/sam', env: { PATH: '.::bin' } },
    ],
  ] satisfies [string, Machine][])(
    'never takes one from the folder it runs in on %s',
    async (_, machine) => {
      const asked: string[] = []
      await findClaude(machine, async (file) => {
        asked.push(file)
        return false
      })

      expect(asked).toEqual(
        machine.platform === 'win32'
          ? ['C:\\Users\\sam\\.local\\bin\\claude.exe']
          : [],
      )
    },
  )

  it('starts a claude.cmd through cmd.exe, each by its full path', () => {
    expect(startOf('C:\\Program Files\\npm\\claude.cmd', windows)).toEqual({
      file: 'C:\\Windows\\System32\\cmd.exe',
      args: [
        '/d',
        '/s',
        '/c',
        '""C:\\Program Files\\npm\\claude.cmd" agents --json --all"',
      ],
      isVerbatim: true,
    })
  })

  it('starts a claude.exe by itself', () => {
    expect(startOf('C:\\npm\\claude.exe', windows)).toEqual({
      file: 'C:\\npm\\claude.exe',
      args: ['agents', '--json', '--all'],
      isVerbatim: false,
    })
  })
})
