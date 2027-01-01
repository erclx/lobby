import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  addProject,
  NEW_LIST,
  pointProject,
  type ProjectList,
  removeProject,
  setIcon,
  tellApart,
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

describe('changing an icon', () => {
  const rocket = { name: 'rocket', color: 'blue' } as const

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
