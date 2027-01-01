import {
  type Answer,
  type Group,
  isRecord,
  notAt,
  pathsAbove,
  type Project,
  type ProjectList,
  projectName,
  remember,
} from './projects'

/** The list as its rows show it, with the projects in no group on top. */
export interface Arranged {
  readonly loose: readonly Project[]
  readonly groups: readonly {
    readonly group: Group
    readonly projects: readonly Project[]
  }[]
}

/** Where a project goes, being some rows away, onto another, or to a group. */
export type ProjectSpot =
  | { readonly by: number }
  | { readonly onto: string }
  | { readonly group: string | undefined; readonly place: 'top' | 'end' }

/** Where a group goes among the other groups, which it never goes into. */
export type GroupSpot =
  | { readonly by: number }
  | { readonly onto: string }
  | { readonly to: 'top' | 'end' }

/** One row of the list, folded or not. */
type Line = { readonly project: Project } | { readonly group: Group }

const GONE = 'That group is no longer on the list.'

/** One entry among the groups in the file, whatever somebody wrote there. */
interface Entry {
  readonly entry: unknown
  /** Missing when it cannot be read as a group. */
  readonly group?: Group
  /** Set when an entry before it has the same id, since rows cannot share one. */
  readonly isTwin?: boolean
}

function entriesOf({ groups }: ProjectList): Entry[] {
  const entries: readonly unknown[] = Array.isArray(groups) ? groups : []
  const known = new Set<string>()
  return entries.map((entry) => {
    if (!isRecord(entry)) return { entry }
    const { id, name, isFolded } = entry
    if (typeof id !== 'string' || typeof name !== 'string') return { entry }
    if (known.has(id)) return { entry, isTwin: true }
    known.add(id)
    return {
      entry,
      group: { ...entry, id, name, isFolded: isFolded === true },
    }
  })
}

/** The groups that can be read, each once and in order. */
export function groupsOf(list: ProjectList): Group[] {
  return entriesOf(list).flatMap(({ group }) => group ?? [])
}

/**
 * The list with other groups. An entry that cannot be read keeps its place, and
 * a twin goes last, or it would be read in place of the group it shadows.
 */
export function withGroups(
  list: ProjectList,
  next: readonly Group[],
): ProjectList {
  const entries = entriesOf(list)
  const left = [...next]
  const groups = entries
    .filter(({ isTwin }) => !isTwin)
    .flatMap(({ entry, group }) => (group ? left.splice(0, 1) : [entry]))
  const twins = entries.filter(({ isTwin }) => isTwin)
  return {
    ...list,
    groups: [...groups, ...left, ...twins.map(({ entry }) => entry)],
  }
}

export function findGroup(list: ProjectList, id: unknown): Group | undefined {
  return groupsOf(list).find((group) => group.id === id)
}

export function arrange(list: ProjectList): Arranged {
  const groups = groupsOf(list)
  const known = new Set<unknown>(groups.map(({ id }) => id))
  return {
    loose: list.projects.filter(({ group }) => !known.has(group)),
    groups: groups.map((group) => ({
      group,
      projects: list.projects.filter((project) => project.group === group.id),
    })),
  }
}

function linesOf(list: ProjectList): Line[] {
  const { loose, groups } = arrange(list)
  return [
    ...loose.map((project) => ({ project })),
    ...groups.flatMap(({ group, projects }) => [
      { group },
      ...projects.map((project) => ({ project })),
    ]),
  ]
}

export function withGroup(project: Project, group?: string): Project {
  const { group: _old, ...rest } = project
  return group === undefined ? rest : { ...rest, group }
}

/** The row a project moves to, once it is out of `rest`, or why there is none. */
function placeFor(
  spot: ProjectSpot,
  at: number,
  lines: readonly Line[],
  rest: readonly Line[],
): number | string {
  if ('by' in spot) return Math.max(0, Math.min(at + spot.by, rest.length))
  if ('onto' in spot) {
    const onto = lines.findIndex(
      (line) => 'project' in line && line.project.path === spot.onto,
    )
    return onto < 0 ? notAt(spot.onto) : onto
  }
  const { group, place } = spot
  const head = rest.findIndex(
    (line) => 'group' in line && line.group.id === group,
  )
  if (group !== undefined && head < 0) return GONE
  if (place === 'top') return head + 1
  const next = rest.findIndex((line, index) => index > head && 'group' in line)
  return next < 0 ? rest.length : next
}

/** Why a row did not move, in the words that end `is already`. */
function whereItIs(spot: ProjectSpot | GroupSpot): string {
  if (!('by' in spot)) return 'there'
  return spot.by < 0 ? 'at the top' : 'at the end'
}

/** Moves a project, and unfolds the group it joins so that it stays in sight. */
export function moveProject(
  list: ProjectList,
  folder: string,
  spot: ProjectSpot,
  id: string,
): Answer {
  const lines = linesOf(list)
  const at = lines.findIndex(
    (line) => 'project' in line && line.project.path === folder,
  )
  const line = lines[at]
  if (!line || !('project' in line)) return { list, says: notAt(folder) }
  const rest = lines.toSpliced(at, 1)
  const to = placeFor(spot, at, lines, rest)
  if (typeof to === 'string') return { list, says: to }
  const name = projectName(folder)
  if (to === at) return { list, says: `${name} is already ${whereItIs(spot)}.` }

  const { project } = line
  const before = findGroup(list, project.group)
  const head = rest.slice(0, to).findLast((other) => 'group' in other)
  const group = head?.group
  const moved = { project: withGroup(project, group?.id) }
  const projects = rest
    .toSpliced(to, 0, moved)
    .flatMap((other) => ('project' in other ? [other.project] : []))
  const isJoining = group !== undefined && group.id !== before?.id
  const next = { ...list, projects }
  return {
    list: remember(isJoining ? foldGroup(next, group.id, false) : next, {
      id,
      did: 'move',
      path: folder,
      ...(before && { group: before.id }),
      above: pathsAbove(list, project),
    }),
    says:
      group?.id === before?.id
        ? `Moved ${name}.`
        : `${name} is in ${group?.name ?? 'no group'}.`,
  }
}

/** Says why a group cannot have a name, or nothing when it can. */
export function refuseName(
  list: ProjectList,
  name: string,
  own?: string,
): string | undefined {
  const wanted = name.trim().toLowerCase()
  if (wanted === '') return 'A group needs a name.'
  if (wanted === 'none') return 'None means no group, so pick another name.'
  const taken = groupsOf(list).find(
    (group) => group.id !== own && group.name.toLowerCase() === wanted,
  )
  return taken && `There is already a group called ${taken.name}.`
}

/** Makes a group, empty or with one project. The change's id is the group's. */
export function makeGroup(
  list: ProjectList,
  typed: string,
  id: string,
  folder?: string,
): Answer {
  const refusal = refuseName(list, typed)
  if (refusal) return { list, says: refusal }
  const project = list.projects.find(({ path }) => path === folder)
  if (folder !== undefined && !project) return { list, says: notAt(folder) }
  const name = typed.trim()
  const before = project && findGroup(list, project.group)
  return {
    list: remember(
      {
        ...withGroups(list, [...groupsOf(list), { id, name, isFolded: false }]),
        projects: list.projects.map((other) =>
          other === project ? withGroup(other, id) : other,
        ),
      },
      {
        id,
        did: 'group',
        group: id,
        ...(project && {
          took: {
            path: project.path,
            ...(before && { group: before.id }),
            above: pathsAbove(list, project),
          },
        }),
      },
    ),
    says: project
      ? `${projectName(project.path)} is in ${name}.`
      : `Made the group ${name}. Drag projects onto it, or right-click one to move it.`,
  }
}

export function setName(
  list: ProjectList,
  group: string,
  name: string,
): ProjectList {
  return withGroups(
    list,
    groupsOf(list).map((other) =>
      other.id === group ? { ...other, name } : other,
    ),
  )
}

export function renameGroup(
  list: ProjectList,
  group: string,
  typed: string,
  id: string,
): Answer {
  const before = findGroup(list, group)
  if (!before) return { list, says: GONE }
  const refusal = refuseName(list, typed, group)
  if (refusal) return { list, says: refusal }
  const name = typed.trim()
  if (name === before.name) {
    return { list, says: `The group is already called ${name}.` }
  }
  return {
    list: remember(setName(list, group, name), {
      id,
      did: 'rename',
      group,
      before: before.name,
    }),
    says: `Renamed the group to ${name}.`,
  }
}

/** The place a group moves to among the others, or nothing when it is gone. */
function placeAmong(
  spot: GroupSpot,
  at: number,
  groups: readonly Group[],
): number | undefined {
  const last = groups.length - 1
  if ('by' in spot) return Math.max(0, Math.min(at + spot.by, last))
  if ('to' in spot) return spot.to === 'top' ? 0 : last
  const onto = groups.findIndex(({ id }) => id === spot.onto)
  return onto < 0 ? undefined : onto
}

export function moveGroup(
  list: ProjectList,
  group: string,
  spot: GroupSpot,
  id: string,
): Answer {
  const groups = groupsOf(list)
  const at = groups.findIndex((other) => other.id === group)
  const moved = groups[at]
  const to = placeAmong(spot, at, groups)
  if (!moved || to === undefined) return { list, says: GONE }
  if (to === at) {
    return { list, says: `${moved.name} is already ${whereItIs(spot)}.` }
  }
  return {
    list: remember(
      withGroups(list, groups.toSpliced(at, 1).toSpliced(to, 0, moved)),
      {
        id,
        did: 'move-group',
        group,
        above: groups.slice(0, at).map((other) => other.id),
      },
    ),
    says: `Moved the group ${moved.name}.`,
  }
}

/** Removes a group and puts its projects after the others in no group. */
export function dissolve(list: ProjectList, id: string): ProjectList {
  const { loose, groups } = arrange(list)
  const own = groups.find(({ group }) => group.id === id)
  const others = groups.filter((other) => other !== own)
  return {
    ...withGroups(
      list,
      others.map(({ group }) => group),
    ),
    projects: [
      ...loose,
      ...(own?.projects ?? []).map((project) => withGroup(project)),
      ...others.flatMap(({ projects }) => projects),
    ],
  }
}

export function ungroup(list: ProjectList, group: string, id: string): Answer {
  const { groups } = arrange(list)
  const at = groups.findIndex((other) => other.group.id === group)
  const own = groups[at]
  if (!own) return { list, says: GONE }
  return {
    list: remember(dissolve(list, group), {
      id,
      did: 'ungroup',
      group: own.group,
      above: groups.slice(0, at).map((other) => other.group.id),
      projects: own.projects.map(({ path }) => path),
    }),
    says: `Ungrouped ${own.group.name}. Its projects stay on the list.`,
  }
}

/** Folds or unfolds a group, which is never part of undo. */
export function foldGroup(
  list: ProjectList,
  id: string,
  isFolded: boolean,
): ProjectList {
  const group = findGroup(list, id)
  if (!group || group.isFolded === isFolded) return list
  return withGroups(
    list,
    groupsOf(list).map((other) =>
      other.id === id ? { ...other, isFolded } : other,
    ),
  )
}
