import { describe, expect, it, vi } from 'vitest'

import type { Desktop } from './desktop'
import { createLineUp, type LineUp } from './line-up'
import type { OpenWindow } from './roster'
import type { DesktopWindow, PutBack, Rect, Seen } from './spot'

const SUFFIX = ' [WSL: Ubuntu]'

const CENTER = { left: 1000, top: 0, width: 1920, height: 1000 }

const AWAY = { left: 30, top: 40, width: 900, height: 700 }

function project(name: string): OpenWindow {
  return {
    folders: [`/repos/${name}`],
    address: `file:///repos/${name}`,
    name: `${name}${SUFFIX}`,
  }
}

function onDesktop(
  handle: number,
  name: string,
  frame: Rect,
  state: DesktopWindow['state'] = 'normal',
): DesktopWindow {
  return {
    handle,
    pid: 7,
    title: `notes.md - ${name}${SUFFIX} - Visual Studio Code`,
    state,
    frame,
    place: { kind: 'frame', ...frame },
  }
}

/** A made-up desktop, which moves the windows it holds. */
class FakeDesktop implements Desktop {
  windows: DesktopWindow[]
  /** Windows that refuse to move, such as one run as an administrator. */
  stuck: readonly number[] = []

  constructor(...windows: DesktopWindow[]) {
    this.windows = windows
  }

  async move(
    decide: (seen: Seen) => readonly PutBack[],
  ): Promise<ReadonlySet<number>> {
    const area = { left: 0, top: 0, width: 3920, height: 1000 }
    const before = [...this.windows]
    await new Promise((resolve) => setImmediate(resolve))
    const wanted = decide({
      screen: { area, scale: 1 },
      screens: [area],
      windows: before,
    })
    const moved = wanted.filter(
      ({ handle }) =>
        !this.stuck.includes(handle) &&
        this.windows.some((window) => window.handle === handle),
    )
    this.windows = this.windows.map((window) => {
      const to = moved.find(({ handle }) => handle === window.handle)?.to
      if (!to) return window
      const { kind: _kind, ...frame } = to
      return { ...window, frame, place: to }
    })
    return new Set(moved.map(({ handle }) => handle))
  }

  get frames(): Rect[] {
    return this.windows.map(({ frame }) => frame)
  }
}

function lineUpOn(desktop: Desktop, ...open: OpenWindow[]): LineUp {
  return createLineUp({
    desktop,
    suffix: SUFFIX,
    openWindows: async () => open,
    look: () => ({ separator: ' - ', width: 1920 }),
  })
}

const everyFolder = (): boolean => true

describe('lining up', () => {
  it('moves the windows, and gives back where they were', async () => {
    const desktop = new FakeDesktop(
      onDesktop(1, 'alpha', AWAY),
      onDesktop(2, 'bravo', AWAY),
    )
    const lineUp = lineUpOn(desktop, project('alpha'), project('bravo'))

    const { says, windows } = await lineUp.run(everyFolder)

    expect(desktop.frames).toEqual([CENTER, CENTER])
    expect(says).toBe('2 windows are back in the center.')
    await expect(lineUp.putBack(windows)).resolves.toBe(
      'Undid lining up the windows.',
    )
    expect(desktop.frames).toEqual([AWAY, AWAY])
  })

  it('leaves a project off the list where it is', async () => {
    const desktop = new FakeDesktop(
      onDesktop(1, 'alpha', AWAY),
      onDesktop(2, 'echo', AWAY),
    )
    const lineUp = lineUpOn(desktop, project('alpha'), project('echo'))

    await lineUp.run((folder) => folder === '/repos/alpha')

    expect(desktop.frames).toEqual([CENTER, AWAY])
  })

  it('finds the window of an older Lobby by its project', async () => {
    const desktop = new FakeDesktop(onDesktop(1, 'alpha', AWAY))
    const { name: _name, ...older } = project('alpha')

    await lineUpOn(desktop, older).run(everyFolder)

    expect(desktop.frames).toEqual([CENTER])
  })

  it.each([
    [['bravo', 'charlie'], 'The windows of bravo and charlie were'],
    [['bravo', 'charlie', 'delta'], 'of bravo, charlie, and delta were'],
  ])(
    'names what it missed the way the list does, in %j',
    async (missed, words) => {
      const desktop = new FakeDesktop(onDesktop(1, 'alpha', AWAY))
      const lineUp = lineUpOn(desktop, ...['alpha', ...missed].map(project))

      const { says } = await lineUp.run(everyFolder)

      expect(says).toContain(words)
      expect(says).not.toContain('WSL')
    },
  )

  it.each([
    ['every window is there already', [onDesktop(1, 'alpha', CENTER)]],
    ['every window is minimized', [onDesktop(1, 'alpha', AWAY, 'minimized')]],
    ['no window was found', []],
  ])('gives nothing to undo when %s', async (_when, windows) => {
    const lineUp = lineUpOn(new FakeDesktop(...windows), project('alpha'))

    await expect(lineUp.run(everyFolder)).resolves.toMatchObject({
      windows: [],
    })
  })

  it('remembers only the windows that moved', async () => {
    const desktop = new FakeDesktop(
      onDesktop(1, 'alpha', AWAY),
      onDesktop(2, 'bravo', AWAY),
    )
    desktop.stuck = [2]
    const lineUp = lineUpOn(desktop, project('alpha'), project('bravo'))

    const { says, windows } = await lineUp.run(everyFolder)

    expect(windows.map(({ handle }) => handle)).toEqual([1])
    expect(says).toContain('Windows did not let Lobby move one window.')
  })

  it('has a second press wait for the first', async () => {
    const desktop = new FakeDesktop(onDesktop(1, 'alpha', AWAY))
    const lineUp = lineUpOn(desktop, project('alpha'))

    const [first, second] = await Promise.all([
      lineUp.run(everyFolder),
      lineUp.run(everyFolder),
    ])

    expect(first.windows).toHaveLength(1)
    expect(second.windows).toEqual([])
  })

  it('goes on after a press that failed', async () => {
    const desktop = new FakeDesktop(onDesktop(1, 'alpha', AWAY))
    vi.spyOn(desktop, 'move').mockRejectedValueOnce(new Error('blocked'))
    const lineUp = lineUpOn(desktop, project('alpha'))

    const first = lineUp.run(everyFolder)
    const second = lineUp.run(everyFolder)

    await expect(first).rejects.toThrow('blocked')
    await expect(second).resolves.toMatchObject({ windows: [{ handle: 1 }] })
  })
})

describe('putting windows back', () => {
  it('goes on without a window that closed since', async () => {
    const desktop = new FakeDesktop(
      onDesktop(1, 'alpha', AWAY),
      onDesktop(2, 'bravo', AWAY),
    )
    const lineUp = lineUpOn(desktop, project('alpha'), project('bravo'))
    const { windows } = await lineUp.run(everyFolder)
    desktop.windows = desktop.windows.filter(({ handle }) => handle === 2)

    await lineUp.putBack(windows)

    expect(desktop.frames).toEqual([AWAY])
  })

  it('leaves a window whose screen is gone, and says so', async () => {
    const desktop = new FakeDesktop(
      onDesktop(1, 'alpha', CENTER),
      onDesktop(2, 'bravo', CENTER),
    )
    const gone = { ...AWAY, left: 20_000 }

    const says = await lineUpOn(desktop).putBack([
      { handle: 1, pid: 7, to: { kind: 'frame', ...AWAY } },
      { handle: 2, pid: 7, to: { kind: 'frame', ...gone } },
    ])

    expect(desktop.frames).toEqual([AWAY, CENTER])
    expect(says).toBe(
      'Undid lining up the windows. One window stayed, since the screen it was on is gone.',
    )
  })

  it('says so when every window closed since', async () => {
    const lineUp = lineUpOn(new FakeDesktop(), project('alpha'))
    const to = { kind: 'frame', ...AWAY } as const

    await expect(lineUp.putBack([{ handle: 1, pid: 7, to }])).resolves.toBe(
      'No window went back, since each one is closed or minimized.',
    )
  })
})
