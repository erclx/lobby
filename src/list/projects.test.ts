import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  addProject,
  NEW_LIST,
  pointProject,
  type ProjectList,
  rememberLineUp,
  removeProject,
  setIcon,
  tellApart,
  undoChange,
} from './projects'

const ALPHA = '/made-up/alpha'
const BRAVO = '/made-up/bravo'
const CHARLIE = '/made-up/charlie'
const DELTA = '/made-up/delta'

/** No folder in these lists is a link. */
const asIs = (folder: string): string => folder

function listOf(...folders: string[]): ProjectList {
  return { ...NEW_LIST, projects: folders.map((folder) => ({ path: folder })) }
}

function foldersOf({ projects }: ProjectList): string[] {
  return projects.map((project) => project.path)
}

describe('adding', () => {
  it('puts a project last', () => {
    const { list } = addProject(listOf(ALPHA), BRAVO, 'one', asIs)

    expect(foldersOf(list)).toEqual([ALPHA, BRAVO])
  })

  it('changes nothing for a project already there, and says so', () => {
    const before = listOf(ALPHA, BRAVO)

    const { list, says } = addProject(before, ALPHA, 'one', asIs)

    expect(list).toBe(before)
    expect(says).toBe('alpha is already on the list.')
  })

  it('knows a folder reached through a link', () => {
    const before = listOf(ALPHA)
    const real = (folder: string): string =>
      folder === '/made-up/link' ? ALPHA : folder

    const { list } = addProject(before, '/made-up/link', 'one', real)

    expect(list).toBe(before)
  })
})

describe('taking off', () => {
  it('leaves the other projects in their order', () => {
    const { list } = removeProject(
      listOf(ALPHA, BRAVO, CHARLIE),
      BRAVO,
      'one',
      asIs,
    )

    expect(foldersOf(list)).toEqual([ALPHA, CHARLIE])
  })

  it('changes nothing for a project another window took off', () => {
    const before = listOf(ALPHA)

    const { list, says } = removeProject(before, BRAVO, 'one', asIs)

    expect(list).toBe(before)
    expect(says).toBe('bravo is already off the list.')
  })
})

describe('taking off a project opened through a link', () => {
  it('finds it by the folder itself', () => {
    const real = (folder: string): string =>
      folder === '/made-up/link' ? ALPHA : folder

    const { list } = removeProject(
      listOf(ALPHA, BRAVO),
      '/made-up/link',
      'one',
      real,
    )

    expect(foldersOf(list)).toEqual([BRAVO])
  })
})

describe('two rows that lead to one folder', () => {
  const LINK = '/made-up/other/alpha'
  const real = (folder: string): string => (folder === LINK ? ALPHA : folder)
  const before: ProjectList = {
    ...NEW_LIST,
    projects: [{ path: ALPHA }, { path: BRAVO }, { path: LINK, icon: 'flask' }],
  }

  it('lose only the one taken off', () => {
    const { list } = removeProject(before, LINK, 'one', real)

    expect(foldersOf(list)).toEqual([ALPHA, BRAVO])
  })

  it('are both back after undo, with every field', () => {
    const taken = removeProject(before, LINK, 'one', real).list

    const { list } = undoChange(taken, real)

    expect(list.projects).toEqual(before.projects)
  })
})

describe('pointing at a new folder', () => {
  it('keeps the place and every other field of the project', () => {
    const before: ProjectList = {
      ...NEW_LIST,
      projects: [{ path: ALPHA, icon: 'flask' }, { path: BRAVO }],
    }

    const { list } = pointProject(before, ALPHA, DELTA, 'one', asIs)

    expect(list.projects).toEqual([
      { path: DELTA, icon: 'flask' },
      { path: BRAVO },
    ])
  })

  it('refuses a folder that is another project', () => {
    const before = listOf(ALPHA, BRAVO)

    const { list, says } = pointProject(before, ALPHA, BRAVO, 'one', asIs)

    expect(list).toBe(before)
    expect(says).toBe('bravo is already on the list.')
  })

  it('changes nothing for the folder it already has', () => {
    const before = listOf(ALPHA)

    const { list } = pointProject(before, ALPHA, ALPHA, 'one', asIs)

    expect(list).toBe(before)
  })

  it('changes nothing for a project another window took off', () => {
    const before = listOf(BRAVO)

    const { list } = pointProject(before, ALPHA, DELTA, 'one', asIs)

    expect(list).toBe(before)
  })
})

describe('undo', () => {
  it('puts a project back in its place with every field', () => {
    const before: ProjectList = {
      ...NEW_LIST,
      projects: [{ path: ALPHA }, { path: BRAVO, icon: 'flask' }],
    }
    const taken = removeProject(before, BRAVO, 'one', asIs).list
    const more = addProject(taken, CHARLIE, 'two', asIs).list

    const { list, says } = undoChange(more, asIs, 'one')

    expect(list.projects).toEqual([
      { path: ALPHA },
      { path: BRAVO, icon: 'flask' },
      { path: CHARLIE },
    ])
    expect(says).toBe('Undid taking bravo off the list.')
  })

  it('finds the place again when the project above it is gone too', () => {
    const start = listOf(ALPHA, BRAVO, CHARLIE, DELTA)
    const taken = removeProject(start, CHARLIE, 'one', asIs).list
    const more = removeProject(taken, BRAVO, 'two', asIs).list

    const { list } = undoChange(more, asIs, 'one')

    expect(foldersOf(list)).toEqual([ALPHA, CHARLIE, DELTA])
  })

  it('puts the first project back on top', () => {
    const taken = removeProject(listOf(ALPHA, BRAVO), ALPHA, 'one', asIs).list

    const { list } = undoChange(taken, asIs)

    expect(foldersOf(list)).toEqual([ALPHA, BRAVO])
  })

  it('doubles nothing when the project was added back by hand', () => {
    const taken = removeProject(listOf(ALPHA, BRAVO), ALPHA, 'one', asIs).list
    const back = addProject(taken, ALPHA, 'two', asIs).list

    const { list, says } = undoChange(back, asIs, 'one')

    expect(foldersOf(list)).toEqual([BRAVO, ALPHA])
    expect(says).toBe('alpha is already on the list.')
  })

  it('takes an added project off, and keeps what came after it', () => {
    const added = addProject(listOf(ALPHA), BRAVO, 'one', asIs).list
    const more = addProject(added, CHARLIE, 'two', asIs).list

    const { list } = undoChange(more, asIs, 'one')

    expect(foldersOf(list)).toEqual([ALPHA, CHARLIE])
  })

  it('points a project back at its old folder', () => {
    const moved = pointProject(
      listOf(ALPHA, BRAVO),
      ALPHA,
      DELTA,
      'one',
      asIs,
    ).list

    const { list } = undoChange(moved, asIs)

    expect(foldersOf(list)).toEqual([ALPHA, BRAVO])
  })

  it('points a project back when its old folder is now a link to the new one', () => {
    const moved = pointProject(listOf(ALPHA), ALPHA, DELTA, 'one', asIs).list
    const real = (folder: string): string => (folder === ALPHA ? DELTA : folder)

    const { list } = undoChange(moved, real)

    expect(foldersOf(list)).toEqual([ALPHA])
  })

  it('takes back the last change first, one at a time', () => {
    const one = addProject(NEW_LIST, ALPHA, 'one', asIs).list
    const two = addProject(one, BRAVO, 'two', asIs).list

    const once = undoChange(two, asIs).list
    const twice = undoChange(once, asIs).list

    expect(foldersOf(once)).toEqual([ALPHA])
    expect(foldersOf(twice)).toEqual([])
    expect(undoChange(twice, asIs).says).toBe('There is nothing to undo.')
  })

  it('leaves later changes alone when the named one is already undone', () => {
    const one = addProject(NEW_LIST, ALPHA, 'one', asIs).list
    const undone = undoChange(one, asIs, 'one').list
    const two = addProject(undone, BRAVO, 'two', asIs).list

    const { list, says } = undoChange(two, asIs, 'one')

    expect(list).toBe(two)
    expect(says).toBe('That change can no longer be undone.')
  })

  it('leaves a change it does not know for the Lobby that made it', () => {
    const before = {
      ...listOf(ALPHA),
      undo: [{ id: 'one', did: 'fly', path: ALPHA }],
    }

    const { list, says } = undoChange(before, asIs)

    expect(list).toBe(before)
    expect(says).toBe(
      'A newer Lobby made that change. Update Lobby to undo it.',
    )
  })

  it('remembers the last 20 changes', () => {
    const changes = Array.from({ length: 21 }, (_, n) => `/made-up/${n}`)

    const list = changes.reduce(
      (now, folder) => addProject(now, folder, folder, asIs).list,
      NEW_LIST,
    )

    expect(list.undo).toHaveLength(20)
    expect(list.undo[0]).toMatchObject({ path: '/made-up/1' })
  })
})

describe('changing an icon', () => {
  const rocket = { name: 'rocket', color: 'blue' } as const
  const star = { name: 'star-full' } as const

  it('gives it to the row picked, and to no other row of the same folder', () => {
    const { list, says } = setIcon(listOf(ALPHA, BRAVO), BRAVO, rocket, 'one')

    expect(list.projects).toEqual([
      { path: ALPHA },
      { path: BRAVO, icon: rocket },
    ])
    expect(says).toBe('Changed the icon of bravo.')
  })

  it('goes back to the plain one, and keeps what else the project holds', () => {
    const before = {
      ...NEW_LIST,
      projects: [{ path: ALPHA, icon: rocket, group: 'Work' }],
    }

    const { list } = setIcon(before, ALPHA, undefined, 'one')

    expect(list.projects).toEqual([{ path: ALPHA, group: 'Work' }])
  })

  it.each([
    ['the icon it has', { ...rocket }, 'alpha already has that icon.'],
    ['the plain one twice', undefined, 'alpha already has the plain icon.'],
  ])('changes nothing for %s', (_name, icon, text) => {
    const before = { ...NEW_LIST, projects: [{ path: ALPHA, icon }] }

    const { list, says } = setIcon(before, ALPHA, icon, 'one')

    expect(list).toBe(before)
    expect(says).toBe(text)
  })

  it('changes nothing for a project another window took off', () => {
    const before = listOf(ALPHA)

    const { list, says } = setIcon(before, BRAVO, rocket, 'one')

    expect(list).toBe(before)
    expect(says).toBe('The list has no project at /made-up/bravo.')
  })

  it.each([
    ['none', {}],
    ['another', { icon: star }],
    ['one a newer Lobby saved', { icon: { emoji: 'rocket' } }],
  ])('is undone to %s', (_name, had) => {
    const before = { ...NEW_LIST, projects: [{ path: ALPHA, ...had }] }
    const changed = setIcon(before, ALPHA, rocket, 'one').list

    const { list, says } = undoChange(changed, asIs)

    expect(list.projects).toEqual(before.projects)
    expect(list.undo).toEqual([])
    expect(says).toBe('Undid changing the icon of alpha.')
  })

  it('is not undone on another project once the folder was found elsewhere', () => {
    const changed = setIcon(listOf(ALPHA, BRAVO), ALPHA, rocket, 'one').list
    const moved = pointProject(changed, ALPHA, DELTA, 'two', asIs).list

    const { list, says } = undoChange(moved, asIs, 'one')

    expect(list.projects).toEqual(moved.projects)
    expect(says).toBe('The list has no project at /made-up/alpha.')
  })
})

describe('two projects of one name', () => {
  const work = { path: '/home/sam/work/web' }
  const play = { path: '/srv/play/web' }
  const alpha = { path: '/home/sam/work/alpha' }
  const projects = [work, play, alpha]

  it.each([
    ['the home folder is shortened', work, path.join('~/work')],
    ['another folder is written out', play, '/srv/play'],
    ['a name of its own needs nothing', alpha, undefined],
  ])('are told apart by where they are, and %s', (_name, project, text) => {
    expect(tellApart(project, projects, '/home/sam')).toBe(text)
  })
})

describe('undoing a line-up', () => {
  const WINDOWS = [
    {
      handle: 12,
      pid: 7,
      to: { kind: 'frame', left: 20, top: 30, width: 1300, height: 900 },
    },
  ] as const

  it('answers where the windows go back to, and leaves the projects', () => {
    const { list } = addProject(listOf(ALPHA), BRAVO, 'one', asIs)
    const lined = rememberLineUp(list, WINDOWS, 'two')

    const undone = undoChange(lined, asIs)

    expect(undone.windows).toEqual(WINDOWS)
    expect(undone.list).toEqual(list)
  })

  it('leaves a change made since', () => {
    const lined = rememberLineUp(listOf(ALPHA), WINDOWS, 'one')
    const { list } = addProject(lined, BRAVO, 'two', asIs)

    const undone = undoChange(list, asIs, 'one')

    expect(undone.windows).toEqual(WINDOWS)
    expect(foldersOf(undone.list)).toEqual([ALPHA, BRAVO])
  })

  it('moves nothing by an entry it cannot read', () => {
    const list = {
      ...listOf(ALPHA),
      undo: [{ id: 'one', did: 'line-up', windows: [{ handle: 'all' }] }],
    }

    const undone = undoChange(list, asIs)

    expect(undone.windows).toBeUndefined()
    expect(undone.list).toBe(list)
  })
})
