import { describe, expect, it } from 'vitest'

import {
  arrange,
  foldGroup,
  makeGroup,
  moveGroup,
  moveProject,
  renameGroup,
  ungroup,
} from './groups'
import { NEW_LIST, type ProjectList } from './projects'

const WORK = 'w'
const HOBBY = 'h'

function at(name: string): string {
  return `/made-up/${name}`
}

/**
 * Builds a list from its rows, with a `+` before the name of a folded group and
 * a `-` before an open one, whose id is its first letter in lower case.
 */
function listOf(...rows: readonly string[]): ProjectList {
  const groups: { id: string; name: string; isFolded: boolean }[] = []
  const projects: { path: string; group?: string }[] = []
  for (const row of rows) {
    const group = groups.at(-1)?.id
    if (/^[+-]/.test(row)) {
      const name = row.slice(1)
      const id = name.slice(0, 1).toLowerCase()
      groups.push({ id, name, isFolded: row.startsWith('+') })
    } else {
      projects.push({ path: at(row), ...(group && { group }) })
    }
  }
  return { ...NEW_LIST, projects, groups }
}

/** The rows of a list, written the way `listOf` takes them. */
function rowsOf(list: ProjectList): string[] {
  const { loose, groups } = arrange(list)
  const names = (projects: typeof loose) =>
    projects.map(({ path }) => path.replace('/made-up/', ''))
  return [
    ...names(loose),
    ...groups.flatMap(({ group, projects }) => [
      `${group.isFolded ? '+' : '-'}${group.name}`,
      ...names(projects),
    ]),
  ]
}

const LIST = listOf(
  'alpha',
  'bravo',
  '-Work',
  'canon',
  'delta',
  '-Hobby',
  'echo',
)

describe('the rows of a list', () => {
  it('are the projects in no group first, then each group with its own', () => {
    const list = {
      ...LIST,
      projects: [
        { path: at('echo'), group: HOBBY },
        { path: at('canon'), group: WORK },
        { path: at('alpha') },
        { path: at('delta'), group: WORK },
      ],
    }

    expect(rowsOf(list)).toEqual([
      'alpha',
      '-Work',
      'canon',
      'delta',
      '-Hobby',
      'echo',
    ])
  })

  it('hold a project whose group is not there', () => {
    const list = {
      ...listOf('-Work'),
      projects: [{ path: at('a'), group: 'x' }],
    }

    expect(rowsOf(list)).toEqual(['a', '-Work'])
  })

  it.each([
    ['are not there', undefined],
    ['are no list', 'Work'],
    ['have no name or no id', [{ id: 'w' }, { name: 'Work' }, null]],
  ])('lose nobody when the groups %s', (_name, groups) => {
    const list = {
      ...NEW_LIST,
      groups,
      projects: [{ path: at('a'), group: 'w' }],
    }

    expect(rowsOf(list)).toEqual(['a'])
  })

  it('show a group written twice once, since two rows cannot share an id', () => {
    const list = { ...listOf('-Work', '+Wood'), projects: [] }

    expect(rowsOf(list)).toEqual(['-Work'])
  })
})

describe('moving a project', () => {
  it.each([
    ['down', 'alpha', 1, ['bravo', 'alpha', '-Work', 'canon', 'delta']],
    [
      'into the group below',
      'bravo',
      1,
      ['alpha', '-Work', 'bravo', 'canon', 'delta'],
    ],
    [
      'out of the first group',
      'canon',
      -1,
      ['alpha', 'bravo', 'canon', '-Work', 'delta'],
    ],
    [
      'by several rows',
      'delta',
      -3,
      ['alpha', 'delta', 'bravo', '-Work', 'canon'],
    ],
    [
      'no further than the top',
      'bravo',
      -9,
      ['bravo', 'alpha', '-Work', 'canon', 'delta'],
    ],
    [
      'no further than the end',
      'alpha',
      99,
      ['bravo', '-Work', 'canon', 'delta', 'alpha'],
    ],
  ])('carries it %s', (_name, project, by, rows) => {
    const list = listOf('alpha', 'bravo', '-Work', 'canon', 'delta')

    const answer = moveProject(list, at(project), { by }, 'one')

    expect(rowsOf(answer.list)).toEqual(rows)
  })

  it.each([
    [
      'further down',
      'alpha',
      'bravo',
      ['bravo', 'alpha', '-Work', 'canon', 'delta'],
    ],
    [
      'further up',
      'delta',
      'alpha',
      ['delta', 'alpha', 'bravo', '-Work', 'canon'],
    ],
    [
      'in a group',
      'alpha',
      'canon',
      ['bravo', '-Work', 'canon', 'alpha', 'delta'],
    ],
  ])('takes the place of one %s', (_name, project, onto, rows) => {
    const list = listOf('alpha', 'bravo', '-Work', 'canon', 'delta')

    const answer = moveProject(list, at(project), { onto: at(onto) }, 'one')

    expect(rowsOf(answer.list)).toEqual(rows)
  })

  it.each([
    [
      'at the top',
      'top',
      ['bravo', '-Work', 'alpha', 'canon', 'delta', '-Hobby', 'echo'],
    ],
    [
      'at the end',
      'end',
      ['bravo', '-Work', 'canon', 'delta', 'alpha', '-Hobby', 'echo'],
    ],
  ] as const)('joins a group %s', (_name, place, rows) => {
    const { list, says } = moveProject(
      LIST,
      at('alpha'),
      { group: WORK, place },
      'one',
    )

    expect(rowsOf(list)).toEqual(rows)
    expect(says).toBe('alpha is in Work.')
  })

  it('leaves its group for the end of the projects in none', () => {
    const { list, says } = moveProject(
      LIST,
      at('echo'),
      { group: undefined, place: 'end' },
      'one',
    )

    expect(rowsOf(list)).toEqual([
      'alpha',
      'bravo',
      'echo',
      '-Work',
      'canon',
      'delta',
      '-Hobby',
    ])
    expect(says).toBe('echo is in no group.')
    expect(list.projects).toContainEqual({ path: at('echo') })
  })

  it('unfolds the group it joins, and no other', () => {
    const list = listOf('alpha', '+Work', 'canon', '+Hobby')

    const answer = moveProject(list, at('alpha'), { by: 1 }, 'one')

    expect(rowsOf(answer.list)).toEqual(['-Work', 'alpha', 'canon', '+Hobby'])
  })

  it('leaves a group folded when it was in it already', () => {
    const list = listOf('+Work', 'canon', 'delta')

    const answer = moveProject(list, at('canon'), { by: 1 }, 'one')

    expect(rowsOf(answer.list)).toEqual(['+Work', 'delta', 'canon'])
  })

  it.each([
    ['up from the top', 'alpha', { by: -1 }, 'at the top'],
    ['down from the end', 'echo', { by: 1 }, 'at the end'],
    ['onto itself', 'canon', { onto: at('canon') }, 'there'],
    ['to its own place', 'canon', { group: WORK, place: 'top' }, 'there'],
  ] as const)('changes nothing %s', (_name, project, spot, where) => {
    const { list, says } = moveProject(LIST, at(project), spot, 'one')

    expect(list).toBe(LIST)
    expect(says).toBe(`${project} is already ${where}.`)
  })

  it.each([
    [
      'another window took off',
      'foxtrot',
      { by: 1 },
      'The list has no project at /made-up/foxtrot.',
    ],
    [
      'onto one that is gone',
      'alpha',
      { onto: at('foxtrot') },
      'The list has no project at /made-up/foxtrot.',
    ],
    [
      'to a group that is gone',
      'alpha',
      { group: 'x', place: 'top' },
      'That group is no longer on the list.',
    ],
  ] as const)('changes nothing for one %s', (_name, project, spot, text) => {
    const { list, says } = moveProject(LIST, at(project), spot, 'one')

    expect(list).toBe(LIST)
    expect(says).toBe(text)
  })
})

describe('making a group', () => {
  it('puts an empty one last, and open', () => {
    const { list, says } = makeGroup(listOf('alpha', '-Work'), ' Hobby ', 'one')

    expect(rowsOf(list)).toEqual(['alpha', '-Work', '-Hobby'])
    expect(says).toMatch(/^Made the group Hobby\. Drag/)
  })

  it('puts a project into it', () => {
    const list = listOf('alpha', '-Work', 'canon')

    const made = makeGroup(list, 'Hobby', 'one', at('canon'))

    expect(rowsOf(made.list)).toEqual(['alpha', '-Work', '-Hobby', 'canon'])
  })

  it('is refused for a project that is gone', () => {
    const { list } = makeGroup(LIST, 'Play', 'one', at('foxtrot'))

    expect(list).toBe(LIST)
  })
})

describe('the name of a group', () => {
  it.each([
    ['taken', 'Work', 'There is already a group called Work.'],
    [
      'taken in other capitals',
      'hOBBY',
      'There is already a group called Hobby.',
    ],
    ['none', 'NONE', 'None means no group, so pick another name.'],
    ['nothing but spaces', '  ', 'A group needs a name.'],
  ])('is refused when it is %s', (_name, name, text) => {
    const made = makeGroup(LIST, name, 'one')
    const renamed = renameGroup(
      listOf('-Play', '-Work', '-Hobby'),
      'p',
      name,
      'one',
    )

    expect(made).toEqual({ list: LIST, says: text })
    expect(renamed.says).toBe(text)
  })

  it('can change its capitals alone', () => {
    const { list, says } = renameGroup(LIST, WORK, 'WORK', 'one')

    expect(rowsOf(list)).toContain('-WORK')
    expect(says).toBe('Renamed the group to WORK.')
  })

  it('changes nothing when it is the same, or the group is gone', () => {
    expect(renameGroup(LIST, WORK, 'Work', 'one').list).toBe(LIST)
    expect(renameGroup(LIST, 'x', 'Play', 'one')).toEqual({
      list: LIST,
      says: 'That group is no longer on the list.',
    })
  })
})

describe('moving a group', () => {
  const list = listOf('alpha', '-Work', 'canon', '+Hobby', 'echo', '-Play')

  it.each([
    [
      'down by a key',
      WORK,
      { by: 1 },
      ['alpha', '+Hobby', 'echo', '-Work', 'canon', '-Play'],
    ],
    [
      'no further than the end',
      WORK,
      { by: 9 },
      ['alpha', '+Hobby', 'echo', '-Play', '-Work', 'canon'],
    ],
    [
      'onto a group further down',
      WORK,
      { onto: 'p' },
      ['alpha', '+Hobby', 'echo', '-Play', '-Work', 'canon'],
    ],
    [
      'onto a group further up',
      'p',
      { onto: HOBBY },
      ['alpha', '-Work', 'canon', '-Play', '+Hobby', 'echo'],
    ],
    [
      'to the top',
      'p',
      { to: 'top' },
      ['alpha', '-Play', '-Work', 'canon', '+Hobby', 'echo'],
    ],
    [
      'to the end',
      WORK,
      { to: 'end' },
      ['alpha', '+Hobby', 'echo', '-Play', '-Work', 'canon'],
    ],
  ] as const)('takes its projects along %s', (_name, group, spot, rows) => {
    const answer = moveGroup(list, group, spot, 'one')

    expect(rowsOf(answer.list)).toEqual(rows)
  })

  it.each([
    ['up from the top', WORK, { by: -1 }],
    ['onto itself', HOBBY, { onto: HOBBY }],
    ['that is gone', 'x', { by: 1 }],
    ['onto one that is gone', WORK, { onto: 'x' }],
  ] as const)('changes nothing for one %s', (_name, group, spot) => {
    expect(moveGroup(list, group, spot, 'one').list).toBe(list)
  })
})

describe('removing a group', () => {
  it('keeps its projects, after the others in no group', () => {
    const { list, says } = ungroup(LIST, WORK, 'one')

    expect(rowsOf(list)).toEqual([
      'alpha',
      'bravo',
      'canon',
      'delta',
      '-Hobby',
      'echo',
    ])
    expect(says).toBe('Ungrouped Work. Its projects stay on the list.')
  })

  it('changes nothing for one that is gone', () => {
    expect(ungroup(LIST, 'x', 'one').list).toBe(LIST)
  })
})

describe('an entry among the groups that nobody can read', () => {
  const BROKEN = { id: 'b', title: 'Broken' }
  const group = (name: string) => ({
    id: name.slice(0, 1).toLowerCase(),
    name,
    isFolded: false,
  })
  const [WORK_GROUP, PLAY_GROUP] = [group('Work'), group('Play')]
  const list: ProjectList = {
    ...NEW_LIST,
    projects: [{ path: at('alpha') }, { path: at('bravo'), group: 'b' }],
    groups: [WORK_GROUP, BROKEN, PLAY_GROUP],
  }

  it.each([
    [
      'a fold',
      foldGroup(list, 'w', true),
      [{ ...WORK_GROUP, isFolded: true }, BROKEN, PLAY_GROUP],
    ],
    [
      'a rename',
      renameGroup(list, 'p', 'Fun', 'one').list,
      [WORK_GROUP, BROKEN, { ...PLAY_GROUP, name: 'Fun' }],
    ],
    [
      'a move',
      moveGroup(list, 'w', { by: 1 }, 'one').list,
      [PLAY_GROUP, BROKEN, WORK_GROUP],
    ],
    ['a removal', ungroup(list, 'w', 'one').list, [PLAY_GROUP, BROKEN]],
    [
      'a new group',
      makeGroup(list, 'Hobby', 'h').list,
      [WORK_GROUP, BROKEN, PLAY_GROUP, group('Hobby')],
    ],
  ])('stays in the list after %s', (_name, changed, groups) => {
    expect(changed.groups).toEqual(groups)
    expect(changed.projects).toContainEqual({ path: at('bravo'), group: 'b' })
  })

  it('never takes the place of the first group with its id', () => {
    const twin = { ...WORK_GROUP, name: 'Wood' }
    const twins = { ...list, groups: [WORK_GROUP, twin, PLAY_GROUP] }

    const moved = moveGroup(twins, 'w', { by: 1 }, 'one').list

    expect(rowsOf(moved)).toEqual(['alpha', 'bravo', '-Play', '-Work'])
    expect(moved.groups).toEqual([PLAY_GROUP, WORK_GROUP, twin])
  })
})

describe('folding a group', () => {
  it('is kept in the list, and never in undo', () => {
    const list = foldGroup(LIST, WORK, true)

    expect(rowsOf(list)).toContain('+Work')
    expect(list.undo).toEqual([])
  })

  it('changes nothing when it is folded already, or gone', () => {
    const folded = listOf('+Work')

    expect(foldGroup(folded, WORK, true)).toBe(folded)
    expect(foldGroup(LIST, 'x', true)).toBe(LIST)
  })

  it('keeps what a newer Lobby saved in the group', () => {
    const list = {
      ...NEW_LIST,
      groups: [{ id: 'w', name: 'Work', color: 'red' }],
    }

    expect(foldGroup(list, WORK, true).groups).toEqual([
      { id: 'w', name: 'Work', color: 'red', isFolded: true },
    ])
  })
})
