import { type FSWatcher, watch } from 'node:fs'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { watchFolder } from './watch'

vi.mock('node:fs', { spy: true })

/** More than one look, on a machine that is busy with other tests. */
const SOON = { timeout: 4_000 }

/** Long enough for a look that should find nothing. */
const ONE_LOOK_MS = 1_500

describe('watching a folder', () => {
  let folder: string
  let file: string
  let heard: ReturnType<typeof vi.fn<() => void>>
  let stop: () => void

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-watch-'))
    file = path.join(folder, 'list.json')
    await writeFile(file, 'one')
    heard = vi.fn()
    stop = () => {}
  })

  afterEach(async () => {
    stop()
    vi.useRealTimers()
    vi.mocked(watch).mockClear()
    await rm(folder, { recursive: true, force: true })
  })

  function start(): void {
    stop = watchFolder(
      {
        folder,
        isOurs: (name) => name === 'list.json',
        look: () => readFile(file, 'utf8'),
      },
      heard,
    )
  }

  /** What Linux answers when a person has no watcher left. */
  function refuseWatcher(): void {
    vi.mocked(watch).mockImplementationOnce(() => {
      throw Object.assign(new Error('No watcher left'), { code: 'ENOSPC' })
    })
  }

  function watcher(): FSWatcher {
    const result = vi.mocked(watch).mock.results[0]
    if (result?.type !== 'return') throw new Error('No watcher was made')
    return result.value
  }

  /** Swaps the file in one step, the way Lobby saves. */
  async function swap(text: string): Promise<void> {
    await writeFile(`${file}.next`, text)
    await rename(`${file}.next`, file)
  }

  it('hears a change', async () => {
    start()

    // A Mac begins to watch a moment after it says so, and misses a first save
    await vi.waitFor(async () => {
      await swap('two')
      expect(heard).toHaveBeenCalled()
    }, SOON)
  })

  it('hears each change when it is refused a watcher', async () => {
    refuseWatcher()
    start()

    await swap('two')
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1), SOON)

    await swap('three')
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(2), SOON)
  })

  it('goes on hearing after its watcher fails', async () => {
    start()

    watcher().emit('error', new Error('Gone'))
    // What changed around the failure can have gone unheard
    expect(heard).toHaveBeenCalledTimes(1)

    await swap('two')
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(2), SOON)
  })

  it('hears nothing while nothing changes', async () => {
    refuseWatcher()
    start()

    await pause(ONE_LOOK_MS)

    expect(heard).not.toHaveBeenCalled()
  })

  it.each([
    ['with a watcher', () => {}],
    ['refused one', refuseWatcher],
  ])('hears nothing once stopped, %s', async (_name, prepare) => {
    prepare()
    start()
    stop()

    await swap('two')
    await pause(ONE_LOOK_MS)

    expect(heard).not.toHaveBeenCalled()
  })

  it('drops a look still under way when it is stopped', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    refuseWatcher()
    let answer = (_text: string): void => {}
    const slow = new Promise<string>((resolve) => (answer = resolve))
    const look = vi.fn(() => slow).mockResolvedValueOnce('one')
    stop = watchFolder({ folder, isOurs: () => true, look }, heard)
    vi.advanceTimersByTime(1_000)
    expect(look).toHaveBeenCalledTimes(2)

    stop()
    answer('two')
    await pause(0)

    expect(heard).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('starts nothing when its watcher fails once stopped', async () => {
    start()
    stop()

    watcher().emit('error', new Error('Gone'))
    await swap('two')
    await pause(ONE_LOOK_MS)

    expect(heard).not.toHaveBeenCalled()
  })
})
