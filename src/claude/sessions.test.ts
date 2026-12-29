import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findClaude, type Machine, readSessions, startOf } from './sessions'

describe('reading the sessions', () => {
  let home: string
  let machine: Machine

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'lobby-claude-'))
    await mkdir(path.join(home, 'bin'))
    machine = {
      platform: 'linux',
      home,
      env: { PATH: `${path.join(home, 'bin')}:/usr/bin:/bin` },
    }
  })

  afterEach(() => rm(home, { recursive: true, force: true }))

  async function placeClaude(script: string): Promise<void> {
    await writeFile(path.join(home, 'bin/claude'), `#!/bin/sh\n${script}\n`, {
      mode: 0o755,
    })
  }

  async function answer(printed: unknown): Promise<void> {
    await writeFile(path.join(home, 'answer.json'), JSON.stringify(printed))
    await placeClaude('cat answer.json')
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
    ['fails', 'echo "[]"; exit 1'],
    ['prints no JSON', 'echo "unknown option --json"'],
    ['prints nothing', 'exit 0'],
  ])('never reads a claude that %s as nobody waiting', async (_, script) => {
    await placeClaude(script)

    expect(await readSessions(machine)).toEqual({ kind: 'unreadable' })
  })

  it('stops a claude that hangs', async () => {
    await placeClaude('echo $$ > running; exec sleep 60')

    expect(await readSessions(machine, 300)).toEqual({ kind: 'unreadable' })

    const pid = Number(await readFile(path.join(home, 'running'), 'utf8'))
    expect(() => process.kill(pid, 0)).toThrow('ESRCH')
  })

  it('gives up on a claude that hangs behind a wrapper, and ends both', async () => {
    await placeClaude('sleep 60 & echo $! > running; wait')

    expect(await readSessions(machine, 300)).toEqual({ kind: 'unreadable' })

    const pid = Number(await readFile(path.join(home, 'running'), 'utf8'))
    await expect
      .poll(() => {
        try {
          return process.kill(pid, 0)
        } catch {
          return false
        }
      })
      .toBe(false)
  })

  it('says when there is no claude', async () => {
    await writeFile(path.join(home, 'bin/claude'), 'not a program')
    machine.env.PATH = path.join(home, 'bin')

    expect(await readSessions(machine)).toEqual({ kind: 'missing' })
  })

  it('asks from the home folder, where no project has settings', async () => {
    await placeClaude(
      '[ "$(pwd -P)" = "$(cd "$HOME" && pwd -P)" ] && echo "[]"',
    )
    machine.env.HOME = home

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
