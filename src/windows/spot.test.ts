import { describe, expect, it } from 'vitest'

import {
  centerOf,
  type DesktopWindow,
  isOnScreen,
  isPutBack,
  planLineUp,
  type ProjectWindow,
} from './spot'

const WIDE = {
  area: { left: 0, top: 50, width: 5000, height: 1300 },
  scale: 1,
}

const CENTER = { left: 1540, top: 50, width: 1920, height: 1300 }

const AWAY = { left: 200, top: 100, width: 1300, height: 900 }

let handles = 0

function windowOf(
  title: string,
  { state = 'normal', frame = AWAY }: Partial<DesktopWindow> = {},
): DesktopWindow {
  handles += 1
  return {
    handle: handles,
    pid: 7,
    title,
    state,
    frame,
    place: { kind: 'frame', ...frame },
  }
}

function projectOf(name: string, isListed = true): ProjectWindow {
  return { name, isListed }
}

/** The titles of the windows a press moves, and the projects it did not find. */
function lineUp(
  windows: readonly DesktopWindow[],
  projects: readonly ProjectWindow[],
  separator = ' - ',
): {
  moves: string[]
  missed: readonly string[]
  unsure: readonly string[]
} {
  const { moves, missed, unsure } = planLineUp({
    seen: { screen: WIDE, screens: [WIDE.area], windows },
    projects,
    separator,
    width: 1920,
  })
  const titles = moves.map(
    ({ handle }) =>
      windows.find((window) => window.handle === handle)?.title ?? '',
  )
  return { moves: titles, missed, unsure }
}

describe('the center', () => {
  it('has the set width and the whole working height', () => {
    expect(centerOf(WIDE, 1920)).toEqual(CENTER)
  })

  it('is the whole screen when that is narrower', () => {
    const area = { left: 0, top: 0, width: 1366, height: 728 }

    expect(centerOf({ area, scale: 1 }, 1920)).toEqual(area)
  })

  it('has the width a person sees on a scaled screen', () => {
    const area = { left: 0, top: 0, width: 3840, height: 2100 }

    expect(centerOf({ area, scale: 1.5 }, 1920)).toEqual({
      left: 480,
      top: 0,
      width: 2880,
      height: 2100,
    })
  })

  it('stays on whole pixels', () => {
    const area = { left: 100, top: 0, width: 1001, height: 700 }

    expect(centerOf({ area, scale: 1.25 }, 501)).toEqual({
      left: 288,
      top: 0,
      width: 626,
      height: 700,
    })
  })
})

describe('lining up', () => {
  it('sends each window to the center, and remembers where it was', () => {
    const alpha = windowOf('notes.md - alpha - Visual Studio Code')

    const { moves } = planLineUp({
      seen: { screen: WIDE, screens: [WIDE.area], windows: [alpha] },
      projects: [projectOf('alpha')],
      separator: ' - ',
      width: 1920,
    })

    expect(moves).toEqual([
      {
        handle: alpha.handle,
        pid: 7,
        to: { kind: 'frame', ...CENTER },
        from: { kind: 'frame', ...AWAY },
      },
    ])
  })

  it.each([
    ['with no file open', 'alpha - Visual Studio Code'],
    ['alone in its title', 'alpha'],
    ['last in its title', 'Visual Studio Code - alpha'],
  ])('finds a project %s', (_where, title) => {
    expect(lineUp([windowOf(title)], [projectOf('alpha')]).moves).toEqual([
      title,
    ])
  })

  it('finds a project by the whole name alone', () => {
    const old = 'web-old - Visual Studio Code'
    const web = 'web - Visual Studio Code'

    expect(
      lineUp([windowOf(old), windowOf(web)], [projectOf('web')]).moves,
    ).toEqual([web])
  })

  it('finds a project that has the separator in its name', () => {
    const title = 'notes.md - web - old - Visual Studio Code'

    expect(lineUp([windowOf(title)], [projectOf('web - old')]).moves).toEqual([
      title,
    ])
  })

  it('finds a window with several folders by the name of its workspace', () => {
    const title = 'notes.md - both (Workspace) - Visual Studio Code'

    expect(
      lineUp([windowOf(title)], [projectOf('both (Workspace)')]).moves,
    ).toEqual([title])
  })

  it('finds a project between separators somebody changed', () => {
    const title = 'notes.md | alpha | Visual Studio Code'

    expect(
      lineUp([windowOf(title)], [projectOf('alpha')], ' | ').moves,
    ).toEqual([title])
  })

  it('leaves the same project on the Windows side alone', () => {
    const { moves, missed } = lineUp(
      [windowOf('alpha - Visual Studio Code')],
      [projectOf('alpha [WSL: Ubuntu]')],
    )

    expect(moves).toEqual([])
    expect(missed).toEqual(['alpha [WSL: Ubuntu]'])
  })

  it('moves both windows of two projects with one name', () => {
    const title = 'web - Visual Studio Code'

    const { moves, missed } = lineUp(
      [windowOf(title), windowOf(title)],
      [projectOf('web'), projectOf('web')],
    )

    expect(moves).toEqual([title, title])
    expect(missed).toEqual([])
  })

  it('names a project when only its twin was found', () => {
    const { missed } = lineUp(
      [windowOf('web - Visual Studio Code')],
      [projectOf('web'), projectOf('web')],
    )

    expect(missed).toEqual(['web'])
  })

  it('names the projects whose title leaves out their name', () => {
    const { missed } = lineUp(
      [windowOf('notes.md'), windowOf('alpha - Visual Studio Code')],
      [projectOf('alpha'), projectOf('bravo'), projectOf('charlie')],
    )

    expect(missed).toEqual(['bravo', 'charlie'])
  })

  it('leaves a project alone that is not on the list', () => {
    expect(
      lineUp(
        [windowOf('echo - Visual Studio Code')],
        [projectOf('alpha'), projectOf('echo', false)],
      ),
    ).toEqual({ moves: [], missed: ['alpha'], unsure: [] })
  })

  it('leaves another project alone that shows a file of that name', () => {
    expect(
      lineUp(
        [windowOf('alpha - echo - Visual Studio Code')],
        [projectOf('alpha'), projectOf('echo', false)],
      ).moves,
    ).toEqual([])
  })

  it.each([
    [
      'has a twin off the list',
      ['web - Visual Studio Code', 'web - Visual Studio Code'],
      ['web', 'web'],
    ],
    [
      'is also the name of the profile',
      ['a.md - alpha - work - Visual Studio Code'],
      ['work', 'alpha'],
    ],
  ])(
    'leaves every window alone when a listed name %s, and names it',
    (_why, titles, [listed = '', other = '']) => {
      expect(
        lineUp(
          titles.map((title) => windowOf(title)),
          [projectOf(listed), projectOf(other, false)],
        ),
      ).toEqual({ moves: [], missed: [], unsure: [listed] })
    },
  )

  it.each([
    ['old', 'web - old'],
    ['web', 'web - old'],
  ])('reads a listed %s apart from %s off the list', (listed, other) => {
    const mine = `a.md - ${listed} - Visual Studio Code`

    expect(
      lineUp(
        [windowOf(`a.md - ${other} - Visual Studio Code`), windowOf(mine)],
        [projectOf(listed), projectOf(other, false)],
      ),
    ).toEqual({ moves: [mine], missed: [], unsure: [] })
  })

  it('counts a window for each listed project its title names', () => {
    const title = 'a.md - alpha - work - Visual Studio Code'

    expect(lineUp([windowOf(title)], [projectOf('alpha')]).moves).toEqual([
      title,
    ])
  })

  it.each(['minimized', 'full'] as const)(
    'finds a %s window and leaves it alone',
    (state) => {
      expect(
        lineUp(
          [windowOf('alpha - Visual Studio Code', { state })],
          [projectOf('alpha')],
        ),
      ).toEqual({ moves: [], missed: [], unsure: [] })
    },
  )

  it.each([
    ['leaves alone', 4, 0],
    ['moves', 5, 1],
  ])('%s a window %d pixels off', (_what, off, moved) => {
    const frame = { ...CENTER, left: CENTER.left + off }

    expect(
      lineUp(
        [windowOf('alpha - Visual Studio Code', { frame })],
        [projectOf('alpha')],
      ).moves,
    ).toHaveLength(moved)
  })
})

describe('a place on a screen', () => {
  const screens = [
    { left: 0, top: 0, width: 1920, height: 1080 },
    { left: -1280, top: 200, width: 1280, height: 720 },
  ]

  it.each([
    ['inside the main one', { left: 100, top: 100 }, true],
    ['partly on the one beside it', { left: -1900, top: 300 }, true],
    ['on one that is gone', { left: 1920, top: 100 }, false],
    ['above every one', { left: 100, top: -700 }, false],
  ])('%s', (_where, corner, expected) => {
    const place = { ...corner, width: 800, height: 600 }

    expect(isOnScreen(place, screens)).toBe(expected)
  })
})

describe('what an undo holds', () => {
  const PUT_BACK = {
    handle: 12,
    pid: 7,
    to: { kind: 'maximized', left: -8, top: 0, width: 1300, height: 900 },
  }

  it('is taken as it was saved', () => {
    expect(isPutBack(PUT_BACK)).toBe(true)
  })

  it.each([
    undefined,
    { ...PUT_BACK, handle: '12' },
    { ...PUT_BACK, pid: undefined },
    { ...PUT_BACK, to: undefined },
    { ...PUT_BACK, to: { ...PUT_BACK.to, kind: 'other' } },
    { ...PUT_BACK, to: { ...PUT_BACK.to, left: 1.5 } },
  ])('is refused as %j', (value) => {
    expect(isPutBack(value)).toBe(false)
  })
})
