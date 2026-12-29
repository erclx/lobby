import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createDesktop, hasDesktop } from './desktop'
import type { PutBack } from './spot'

describe('a desktop to move windows on', () => {
  it.each([
    ['Windows', 'win32', undefined, false, true],
    ['WSL', 'linux', 'wsl', false, true],
    ['Linux', 'linux', undefined, false, false],
    ['macOS', 'darwin', undefined, false, false],
    ['Windows reached over SSH', 'win32', 'ssh-remote', false, false],
    ['a page in a browser on Windows', 'win32', undefined, true, false],
    ['a page in a browser on WSL', 'linux', 'wsl', true, false],
  ] as const)('on %s', (_name, platform, remoteName, isWeb, expected) => {
    expect(hasDesktop({ platform, remoteName, isWeb })).toBe(expected)
  })
})

describe('talking to the script', () => {
  const MOVE: PutBack = {
    handle: 12,
    pid: 7,
    to: { kind: 'frame', left: 1, top: 2, width: 3, height: 4 },
  }

  let folder: string

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-'))
  })

  afterEach(() => rm(folder, { recursive: true, force: true }))

  /**
   * Stands in for PowerShell with a few lines of Node.js. It runs outside the
   * folder, since Windows removes no folder a program still runs in.
   */
  async function speaking(lines: string, patience?: number) {
    const file = path.join(folder, 'script.cjs')
    await writeFile(file, lines)
    return createDesktop(
      async () => ({ file: process.execPath, args: [file] }),
      { home: tmpdir(), env: process.env, patience },
    )
  }

  const SEEN = `console.log(JSON.stringify({ screen: { area: { left: 0, top: 0, width: 9, height: 9 }, scale: 1 }, windows: [] }))`

  it('sends where windows go, and hears which ones moved', async () => {
    const desktop = await speaking(`${SEEN}
      process.stdin.once('data', (line) => {
        const [to] = JSON.parse(line)
        const isWhole = to.pid === 7 && to.kind === 'frame' && to.height === 4
        console.log(JSON.stringify({ moved: isWhole ? [to.handle] : [] }))
        process.exit()
      })`)

    await expect(desktop.move(() => [MOVE])).resolves.toEqual(new Set([12]))
  })

  it('moves nothing when nothing has to go', async () => {
    const desktop = await speaking(
      `${SEEN}\nprocess.stdin.on('data', () => console.log('{"moved":[1]}'))`,
    )

    await expect(desktop.move(() => [])).resolves.toEqual(new Set())
  })

  it.each([
    ['its own reason', `console.log('{"error":"Scripts are off."}')`],
    [
      'what it prints as it fails',
      `console.error('Scripts are off.'); process.exit(1)`,
    ],
  ])('fails with %s', async (_name, lines) => {
    const desktop = await speaking(lines)

    await expect(desktop.move(() => [MOVE])).rejects.toThrow('Scripts are off.')
  })

  it('fails when it answers in another way', async () => {
    const desktop = await speaking(`console.log('{"windows":7}')`)

    await expect(desktop.move(() => [MOVE])).rejects.toThrow('Lobby could not')
  })

  it('fails when it takes too long', async () => {
    const desktop = await speaking('setInterval(() => {}, 1000)', 300)

    await expect(desktop.move(() => [MOVE])).rejects.toThrow('too long')
  })

  it('fails when there is no such program', async () => {
    const desktop = createDesktop(
      async () => ({ file: path.join(folder, 'gone'), args: [] }),
      { home: tmpdir(), env: {} },
    )

    await expect(desktop.move(() => [MOVE])).rejects.toThrow('Lobby could not')
  })
})
