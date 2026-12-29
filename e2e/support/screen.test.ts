import { type ChildProcess, spawn } from 'node:child_process'
import { once } from 'node:events'
import { access, chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { type HiddenScreen, holdScreen, screenPlaces } from './screen'

/** The person's own desktop, which no part may get. */
const DESKTOP = ':0'

/** Stands in for `xvfb-run`, which not every machine has. */
const FAKE_SCREEN =
  'shift; DISPLAY=:99 XAUTHORITY="/tmp/a key" "$@"; touch "$0.gone"'

describe('the places on a machine', () => {
  test.each([
    { cores: 2, places: 1 },
    { cores: 8, places: 1 },
    { cores: 16, places: 2 },
    { cores: 32, places: 4 },
  ])('are $places on $cores cores', ({ cores, places }) => {
    expect(screenPlaces(cores)).toBe(places)
  })
})

describe.runIf(process.platform === 'linux')('a hidden screen', () => {
  let folder: string
  let holder: ChildProcess | undefined
  const waiting = vi.fn<() => void>()

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-screen-'))
  })

  afterEach(async () => {
    holder?.kill('SIGKILL')
    holder = undefined
    waiting.mockReset()
    await rm(folder, { recursive: true, force: true })
  })

  function hold(places = 1): Promise<HiddenScreen> {
    return holdScreen({
      env: { PATH: `${folder}:/usr/bin:/bin`, DISPLAY: DESKTOP },
      folder: path.join(folder, 'places'),
      places,
      waiting,
    })
  }

  async function fakeTool(script: string): Promise<string> {
    const file = path.join(folder, 'xvfb-run')
    await writeFile(file, `#!/bin/sh\n${script}\n`)
    await chmod(file, 0o755)
    return file
  }

  test('is the one the tool made, and never the desktop', async () => {
    await fakeTool(FAKE_SCREEN)

    const screen = await hold()
    await screen.release()

    expect(screen.env).toEqual({
      DISPLAY: ':99',
      XAUTHORITY: '/tmp/a key',
      WAYLAND_DISPLAY: '',
      XDG_SESSION_TYPE: 'x11',
    })
    expect(waiting).not.toHaveBeenCalled()
  })

  test('is gone once it is let go', async () => {
    const tool = await fakeTool(FAKE_SCREEN)
    const screen = await hold()

    await screen.release()

    await expect(access(`${tool}.gone`)).resolves.toBeUndefined()
  })

  test('stops the run when the tool ends without a screen', async () => {
    await fakeTool('exit 1')

    await expect(hold()).rejects.toThrow(/no hidden screen/i)
  })

  test('waits, and says so once, until a place is free', async () => {
    await fakeTool(FAKE_SCREEN)
    const first = await hold()
    const second = hold()
    await vi.waitFor(() => expect(waiting).toHaveBeenCalled())

    await first.release()

    await (await second).release()
    expect(waiting).toHaveBeenCalledTimes(1)
  })

  test('takes another place beside one that is held', async () => {
    await fakeTool(FAKE_SCREEN)
    const first = await hold(2)

    const second = await hold(2)

    await Promise.all([first.release(), second.release()])
    expect(waiting).not.toHaveBeenCalled()
  })

  test('is free again when the program that held it is killed', async () => {
    await fakeTool(FAKE_SCREEN)
    const code = `
      import { holdScreen } from ${JSON.stringify(path.resolve('e2e/support/screen.ts'))}
      await holdScreen({
        env: { PATH: '${folder}:/usr/bin:/bin' },
        folder: '${folder}/places',
        places: 1,
        waiting: () => {},
      })
      console.log('held')
      setInterval(() => {}, 1000)`
    const script = path.join(folder, 'holder.ts')
    await writeFile(script, code)
    holder = spawn('bun', [script], { stdio: ['ignore', 'pipe', 'inherit'] })
    if (!holder.stdout) throw new Error('No output to read')
    await once(holder.stdout, 'data')

    holder.kill('SIGKILL')

    const screen = await hold()
    await screen.release()
    expect(screen.env.DISPLAY).toBe(':99')
  })
})
