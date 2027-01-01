import { describe, expect, it } from 'vitest'

import {
  addProject,
  NEW_LIST,
  pointProject,
  type ProjectList,
  removeProject,
  setIcon,
} from './projects'
import { rememberLineUp, undoChange } from './undo'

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

describe('undoing a removal among two rows that lead to one folder', () => {
  const LINK = '/made-up/other/alpha'
  const real = (folder: string): string => (folder === LINK ? ALPHA : folder)
  const before: ProjectList = {
    ...NEW_LIST,
    projects: [{ path: ALPHA }, { path: BRAVO }, { path: LINK, icon: 'flask' }],
  }

  it('brings it back, with every field', () => {
    const taken = removeProject(before, LINK, 'one', real).list

    const { list } = undoChange(taken, real)

    expect(list.projects).toEqual(before.projects)
  })
})

describe('a changed icon', () => {
  const rocket = { name: 'rocket', color: 'blue' } as const
  const star = { name: 'star-full' } as const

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
