import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { homedir } from 'node:os'

import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ClaudeAnswer, Session } from '../claude/sessions'
import { claudeInWindow, type Evidence } from './owner'
import { type Parents, readParents } from './processes'

/**
 * A window whose own process is 50, with a shell in a terminal as 60. The
 * terminal runs 61, which runs 62. Another terminal app, 70, runs 71.
 */
const PARENTS: Parents = new Map([
  [1, 0],
  [40, 1],
  [50, 40],
  [51, 50],
  [60, 40],
  [61, 60],
  [62, 61],
  [70, 1],
  [71, 70],
  [80, undefined],
  [81, 80],
  [90, 999],
  [95, 96],
  [96, 95],
])

const OWN = [50, 60]

function session(
  pid: number | undefined,
  state: 'working' | 'waiting' | 'idle' = 'working',
): Session {
  return {
    folder: '/home/sam/alpha',
    isWorking: state === 'working',
    isWaiting: state === 'waiting',
    ...(pid !== undefined && { pid }),
  }
}

function seeing(
  answer: ClaudeAnswer | readonly Session[],
  more: Partial<Evidence> = {},
): Evidence {
  return {
    readSessions: async () =>
      'kind' in answer ? answer : { kind: 'ready', sessions: answer },
    ownProcesses: async () => OWN,
    readParents: async () => PARENTS,
    ...more,
  }
}

const never = (): Promise<never> => new Promise(() => {})

const failing = (): Promise<never> => Promise.reject(new Error('No.'))

describe('whether closing a window stops Claude', () => {
  it.each([
    ['the terminal itself', 60],
    ['a program in a terminal', 61],
    ['a program two steps down in a terminal', 62],
    ['the Claude Code panel', 51],
  ])('finds a session that is %s', async (_where, pid) => {
    expect(await claudeInWindow(seeing([session(pid)]))).toBe('running')
  })

  it('finds one that waits', async () => {
    const evidence = seeing([session(61, 'waiting')])

    expect(await claudeInWindow(evidence)).toBe('running')
  })

  it.each([
    ['in another terminal app', session(71)],
    ['that ended meanwhile', session(12_345)],
    ['that is idle', session(61, 'idle')],
    ['in the background, which has no process here', session(undefined)],
  ])('leaves out a session %s', async (_where, one) => {
    expect(await claudeInWindow(seeing([one]))).toBe('quiet')
  })

  it('leaves out one in another window of a VS Code with no known parent', async () => {
    const parents: Parents = new Map([...PARENTS, [40, undefined], [45, 40]])
    const evidence = seeing([session(45)], { readParents: async () => parents })

    expect(await claudeInWindow(evidence)).toBe('quiet')
  })

  it.each([
    ['whose parent is hidden', 81],
    ['whose parent is on no list', 90],
    ['whose parents go round in a circle', 95],
  ])('is unsure about a session %s', async (_where, pid) => {
    expect(await claudeInWindow(seeing([session(pid)]))).toBe('unsure')
  })

  it('finds the one here beside one it is unsure about', async () => {
    const evidence = seeing([session(81), session(71), session(61)])

    expect(await claudeInWindow(evidence)).toBe('running')
  })

  it('is unsure about one session even when the others are elsewhere', async () => {
    const evidence = seeing([session(81), session(71)])

    expect(await claudeInWindow(evidence)).toBe('unsure')
  })

  it('is sure that nobody works without Claude Code', async () => {
    expect(await claudeInWindow(seeing({ kind: 'missing' }))).toBe('quiet')
  })

  it('is unsure when the sessions cannot be read', async () => {
    expect(await claudeInWindow(seeing({ kind: 'unreadable' }))).toBe('unsure')
  })

  it('reads no processes while nobody is at work', async () => {
    const evidence = seeing([session(61, 'idle')], { readParents: failing })

    expect(await claudeInWindow(evidence)).toBe('quiet')
  })

  it.each([
    ['the sessions take', { readSessions: never }],
    ['a terminal takes', { ownProcesses: never }],
    ['the processes take', { readParents: never }],
  ])('is unsure when %s too long', async (_what, more) => {
    const evidence = seeing([session(61)], more)

    expect(await claudeInWindow(evidence, 20)).toBe('unsure')
  })

  it('is unsure when the processes cannot be read', async () => {
    const evidence = seeing([session(61)], { readParents: failing })

    expect(await claudeInWindow(evidence)).toBe('unsure')
  })
})

/** Starts a program of its own, and prints the number of that one. */
const PROGRAM = `const { spawn } = require('node:child_process')
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])
console.log(child.pid)
process.stdin.on('end', () => child.kill()).resume()`

describe('a real process', () => {
  const machine = {
    platform: process.platform,
    home: homedir(),
    env: process.env,
  }
  let shell: ChildProcess | undefined

  afterEach(async () => {
    const ended = shell && once(shell, 'exit')
    shell?.stdin?.end()
    await ended
  })

  // PowerShell alone can take seconds on a busy machine
  it(
    'is followed up to the terminal it runs in, and to no other',
    { timeout: 30_000 },
    async () => {
      shell = spawn(process.execPath, ['-e', PROGRAM], {
        stdio: ['pipe', 'pipe', 'inherit'],
      })
      const [printed] = shell.stdout ? await once(shell.stdout, 'data') : []
      // Lobby cuts a look off after 5 seconds, which a slow machine can need
      const parents = await vi.waitFor(() => readParents(machine), 25_000)
      const ownedBy = (own: number | undefined): Evidence =>
        seeing([session(Number(printed))], {
          ownProcesses: async () => (own === undefined ? [] : [own]),
          readParents: async () => parents,
        })

      expect(await claudeInWindow(ownedBy(shell.pid))).toBe('running')
      expect(await claudeInWindow(ownedBy(process.pid))).toBe('running')
      expect(await claudeInWindow(ownedBy(undefined))).toBe('quiet')
    },
  )
})
