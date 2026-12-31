import { watch } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createRoster, type OpenWindow, type Roster } from './roster'
import { listenAsWindow } from './socket'

vi.mock('node:fs', { spy: true })

/** This window's own process number, which no test window has. */
const OWN = 1

describe('the open windows', () => {
  let root: string
  let windows: string
  let roster: Roster
  let stops: (() => void)[]
  let heard: ReturnType<typeof vi.fn<() => void>>

  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'lobby-')))
    windows = path.join(root, 'windows')
    await Promise.all([
      mkdir(path.join(root, 'alpha')),
      mkdir(path.join(root, 'bravo')),
    ])
    roster = createRoster(windows, OWN)
    heard = vi.fn()
    stops = []
  })

  afterEach(async () => {
    for (const stop of stops) stop()
    await rm(root, { recursive: true, force: true })
  })

  async function openWindow(
    pid: number,
    window: OpenWindow | (() => unknown),
  ): Promise<() => void> {
    const stop = await listenAsWindow(
      windows,
      { folders: typeof window === 'function' ? window : () => window },
      pid,
    )
    stops.push(stop)
    return stop
  }

  function showing(...names: readonly string[]): OpenWindow {
    const folders = names.map((name) => path.join(root, name))
    return { folders, address: `file://${folders.join('+')}` }
  }

  it('tells which window holds which project', async () => {
    await openWindow(7, showing('alpha'))
    await openWindow(8, showing('bravo'))

    await roster.look()

    expect(roster.windowOf(path.join(root, 'alpha'))).toEqual(showing('alpha'))
    expect(roster.windowOf(path.join(root, 'bravo'))).toEqual(showing('bravo'))
    expect(roster.windowOf(path.join(root, 'charlie'))).toBeUndefined()
  })

  it('leaves out the window that asks', async () => {
    await openWindow(OWN, showing('alpha'))

    await roster.look()

    expect(roster.windowOf(path.join(root, 'alpha'))).toBeUndefined()
  })

  it('finds a project opened through a link, by its own address', async () => {
    await symlink(path.join(root, 'alpha'), path.join(root, 'link'))
    await openWindow(7, showing('link'))

    await roster.look()

    expect(roster.windowOf(path.join(root, 'alpha'))).toEqual(showing('link'))
  })

  it('finds each project of a window with several folders', async () => {
    await openWindow(7, showing('alpha', 'bravo'))

    await roster.look()

    expect(roster.windowOf(path.join(root, 'bravo'))).toEqual(
      showing('alpha', 'bravo'),
    )
  })

  it('prefers the window that holds a project alone', async () => {
    await openWindow(7, showing('alpha', 'bravo'))
    await openWindow(8, showing('bravo'))

    await roster.look()

    expect(roster.windowOf(path.join(root, 'bravo'))).toEqual(showing('bravo'))
  })

  it.each([
    undefined,
    'alpha',
    { folders: '/alpha', address: '' },
    { folders: [], address: '', name: 7 },
  ])('reads a window answering %j as one it does not know', async (answer) => {
    await openWindow(7, () => answer)

    await roster.look()

    expect(roster.windowOf(path.join(root, 'alpha'))).toBeUndefined()
  })

  it('names every open window, each once', async () => {
    const both = { ...showing('alpha', 'bravo'), name: 'both (Workspace)' }
    const bravo = { ...showing('bravo'), name: 'bravo [WSL: Ubuntu]' }
    await openWindow(7, both)
    await openWindow(8, bravo)

    await roster.look()

    expect(roster.windows()).toHaveLength(2)
    expect(roster.windows()).toEqual(expect.arrayContaining([both, bravo]))
  })

  it('knows a window of an older Lobby, which gives no name', async () => {
    await openWindow(7, showing('alpha'))

    await roster.look()

    expect(roster.windows()).toEqual([showing('alpha')])
  })

  it('takes a new name from a window that stays', async () => {
    let name = 'alpha'
    await openWindow(7, () => ({ ...showing('alpha'), name }))
    await roster.look()
    name = 'mine (Workspace)'

    await roster.look()

    expect(roster.windows()).toEqual([{ ...showing('alpha'), name }])
  })

  it('says when a window comes and when it goes', async () => {
    stops.push(roster.watch(heard))
    await roster.ready
    expect(heard).not.toHaveBeenCalled()

    const close = await openWindow(7, showing('alpha'))
    await vi.waitFor(() =>
      expect(roster.windowOf(path.join(root, 'alpha'))).toBeDefined(),
    )
    expect(heard).toHaveBeenCalledTimes(1)

    close()
    await vi.waitFor(() =>
      expect(roster.windowOf(path.join(root, 'alpha'))).toBeUndefined(),
    )
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it('hears a window come and go when it is refused a watcher', async () => {
    vi.mocked(watch).mockImplementationOnce(() => {
      throw Object.assign(new Error('No watcher left'), { code: 'ENOSPC' })
    })
    stops.push(roster.watch(heard))
    await roster.ready

    const close = await openWindow(7, showing('alpha'))
    await vi.waitFor(
      () => expect(roster.windowOf(path.join(root, 'alpha'))).toBeDefined(),
      { timeout: 4_000 },
    )

    close()
    await vi.waitFor(
      () => expect(roster.windowOf(path.join(root, 'alpha'))).toBeUndefined(),
      { timeout: 4_000 },
    )
    expect(heard).toHaveBeenCalledTimes(2)
  }, 10_000)

  it('says nothing when a look finds what it knew', async () => {
    await openWindow(7, showing('alpha'))
    stops.push(roster.watch(heard))
    await roster.ready
    expect(heard).toHaveBeenCalledTimes(1)

    await roster.look()

    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('keeps what a slow window said last, and hears the others first', async () => {
    let isBusy = false
    const busy = new Promise(() => {})
    await openWindow(7, () => (isBusy ? busy : showing('alpha')))
    await roster.look()
    isBusy = true
    await openWindow(8, showing('bravo'))

    const look = roster.look()
    await vi.waitFor(
      () => expect(roster.windowOf(path.join(root, 'bravo'))).toBeDefined(),
      { timeout: 400, interval: 5 },
    )
    await look

    expect(roster.windowOf(path.join(root, 'alpha'))).toEqual(showing('alpha'))
  })

  it('asks a window again that was too busy to answer at first', async () => {
    let isBusy = true
    const busy = new Promise(() => {})
    await openWindow(7, () => (isBusy ? busy : showing('alpha')))
    stops.push(roster.watch(heard))
    await roster.ready
    expect(roster.windowOf(path.join(root, 'alpha'))).toBeUndefined()

    isBusy = false

    await vi.waitFor(
      () => expect(roster.windowOf(path.join(root, 'alpha'))).toBeDefined(),
      { timeout: 2_000 },
    )
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('is ready without a window that never answers', async () => {
    await openWindow(7, () => new Promise(() => {}))

    stops.push(roster.watch(heard))

    await expect(roster.ready).resolves.toBeUndefined()
  })

  describe('asking one of them', () => {
    async function openAnswering(
      pid: number,
      window: OpenWindow,
      close: () => unknown,
    ): Promise<() => void> {
      const answers = { folders: () => window, close }
      const stop = await listenAsWindow(windows, answers, pid)
      stops.push(stop)
      await roster.look()
      return stop
    }

    it('asks the window that holds the project', async () => {
      await openAnswering(7, showing('alpha'), () => 'from alpha')
      await openAnswering(8, showing('bravo'), () => 'from bravo')

      expect(await roster.ask(path.join(root, 'bravo'), 'close')).toEqual({
        ok: true,
        answer: 'from bravo',
      })
    })

    it('waits longer than a look at the list does', async () => {
      const slowly = () =>
        new Promise((resolve) => setTimeout(() => resolve('late'), 800))
      await openAnswering(7, showing('alpha'), slowly)

      expect(await roster.ask(path.join(root, 'alpha'), 'close')).toEqual({
        ok: true,
        answer: 'late',
      })
    })

    it('says a window is gone that closed, or never was', async () => {
      const stop = await openAnswering(7, showing('alpha'), () => 'closing')
      stop()

      const closed = await roster.ask(path.join(root, 'alpha'), 'close')
      const never = await roster.ask(path.join(root, 'bravo'), 'close')

      expect(closed).toMatchObject({ code: 'gone' })
      expect(never).toMatchObject({ code: 'gone' })
    })

    it(
      'gives up on a window that never answers',
      { timeout: 10_000 },
      async () => {
        await openAnswering(7, showing('alpha'), () => new Promise(() => {}))

        expect(
          await roster.ask(path.join(root, 'alpha'), 'close'),
        ).toMatchObject({ code: 'silent' })
      },
    )
  })
})
