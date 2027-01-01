import { isPutBack, type PutBack } from '../windows/spot'
import {
  dissolve,
  findGroup,
  groupsOf,
  refuseName,
  setName,
  withGroup,
  withGroups,
} from './groups'
import {
  type Answer,
  type Group,
  isProject,
  isRecord,
  movePath,
  notAt,
  type Project,
  type ProjectList,
  projectName,
  type RealFolder,
  refuseFolder,
  remember,
  withIcon,
} from './projects'

/** Where a project was. The paths above it find the place again later. */
interface Place {
  /** Its group, missing for a project in none. */
  group?: string
  above: readonly string[]
}

/** One change to the list, with what it takes to go back. */
export type Change =
  | { id: string; did: 'add'; path: string }
  | { id: string; did: 'remove'; project: Project; above: readonly string[] }
  | { id: string; did: 'find'; from: string; to: string }
  | { id: string; did: 'icon'; path: string; before?: unknown }
  | { id: string; did: 'line-up'; windows: readonly PutBack[] }
  | ({ id: string; did: 'move'; path: string } & Place)
  | { id: string; did: 'group'; group: string; took?: { path: string } & Place }
  | { id: string; did: 'rename'; group: string; before: string }
  | { id: string; did: 'move-group'; group: string; above: readonly string[] }
  | {
      id: string
      did: 'ungroup'
      group: Group
      above: readonly string[]
      projects: readonly string[]
    }

function isMoved(value: unknown): value is { path: string } & Place {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    (value.group === undefined || typeof value.group === 'string') &&
    Array.isArray(value.above)
  )
}

/** Says whether a change to groups can be read. */
function isGroupChange(value: Record<string, unknown>): boolean {
  const { did, group, above, before, projects, took } = value
  if (did === 'ungroup') {
    return (
      isRecord(group) &&
      typeof group.id === 'string' &&
      typeof group.name === 'string' &&
      Array.isArray(above) &&
      Array.isArray(projects)
    )
  }
  if (typeof group !== 'string') return false
  if (did === 'group') return took === undefined || isMoved(took)
  if (did === 'rename') return typeof before === 'string'
  return did === 'move-group' && Array.isArray(above)
}

function isChange(value: unknown): value is Change {
  if (!isRecord(value) || typeof value.id !== 'string') return false
  if (value.did === 'move') return isMoved(value)
  if (value.did === 'add' || value.did === 'icon') {
    return typeof value.path === 'string'
  }
  if (value.did === 'remove') {
    return isProject(value.project) && Array.isArray(value.above)
  }
  if (value.did === 'line-up') {
    return Array.isArray(value.windows) && value.windows.every(isPutBack)
  }
  if (value.did === 'find') {
    return typeof value.from === 'string' && typeof value.to === 'string'
  }
  return isGroupChange(value)
}

/** Remembers where windows were before they lined up. */
export function rememberLineUp(
  list: ProjectList,
  windows: readonly PutBack[],
  id: string,
): ProjectList {
  return remember(list, { id, did: 'line-up', windows })
}

/**
 * Puts a project back under the nearest one that was above it and is still in
 * the same group. In none, when its group is gone.
 */
function putBack(
  list: ProjectList,
  project: Project,
  { group: id, above }: Place,
): ProjectList {
  const group = findGroup(list, id)?.id
  const others = list.projects.filter(({ path }) => path !== project.path)
  const isBeside = (other: Project) =>
    findGroup(list, other.group)?.id === group
  const neighbor = above.findLast((folder) =>
    others.some((other) => other.path === folder && isBeside(other)),
  )
  const first = others.findIndex(isBeside)
  const index =
    neighbor === undefined
      ? Math.max(0, first)
      : others.findIndex(({ path }) => path === neighbor) + 1
  return {
    ...list,
    projects: others.toSpliced(index, 0, withGroup(project, group)),
  }
}

/** Puts a group back under the nearest one that was above it. */
function putGroupBack(
  list: ProjectList,
  group: Group,
  above: readonly string[],
): ProjectList {
  const others = groupsOf(list).filter(({ id }) => id !== group.id)
  const neighbor = above.findLast((id) => others.some((o) => o.id === id))
  const index = others.findIndex(({ id }) => id === neighbor) + 1
  return withGroups(list, others.toSpliced(index, 0, group))
}

type GroupChange = Extract<
  Change,
  { did: 'group' | 'rename' | 'move-group' | 'ungroup' }
>

/** Takes back a removed group, open as its projects are in sight now. */
function regroup(
  list: ProjectList,
  change: Extract<Change, { did: 'ungroup' }>,
): Answer {
  const { group, above, projects } = change
  if (findGroup(list, group.id)) {
    const says = `The list file has another group with the id of ${group.name}.`
    return { list, says }
  }
  const refusal = refuseName(list, group.name)
  if (refusal) return { list, says: refusal }
  const back = putGroupBack(list, { ...group, isFolded: false }, above)
  return {
    list: {
      ...back,
      projects: list.projects.map((project) =>
        projects.includes(project.path) && !findGroup(list, project.group)
          ? withGroup(project, group.id)
          : project,
      ),
    },
    says: `Undid ungrouping ${group.name}.`,
  }
}

function takeBackGroup(list: ProjectList, change: GroupChange): Answer {
  if (change.did === 'ungroup') return regroup(list, change)
  const group = findGroup(list, change.group)
  if (!group) return { list, says: 'That group is no longer on the list.' }
  const { name } = group
  if (change.did === 'rename') {
    const refusal = refuseName(list, change.before, group.id)
    if (refusal) return { list, says: refusal }
    return {
      list: setName(list, group.id, change.before),
      says: `Undid renaming ${change.before}.`,
    }
  }
  if (change.did === 'move-group') {
    return {
      list: putGroupBack(list, group, change.above),
      says: `Undid moving the group ${name}.`,
    }
  }
  const { took } = change
  const taken = list.projects.find(
    (project) => project.path === took?.path && project.group === group.id,
  )
  return {
    list: dissolve(took && taken ? putBack(list, taken, took) : list, group.id),
    says: `Undid making the group ${name}.`,
  }
}

function takeBack(list: ProjectList, change: Change, real: RealFolder): Answer {
  if (change.did === 'add') {
    const name = projectName(change.path)
    const projects = list.projects.filter(({ path }) => path !== change.path)
    return projects.length === list.projects.length
      ? { list, says: `${name} is already off the list.` }
      : { list: { ...list, projects }, says: `Undid adding ${name}.` }
  }
  if (change.did === 'remove') {
    const { project, above } = change
    const name = projectName(project.path)
    if (list.projects.some(({ path }) => path === project.path)) {
      return { list, says: `${name} is already on the list.` }
    }
    return {
      list: putBack(list, project, {
        above,
        ...(typeof project.group === 'string' && { group: project.group }),
      }),
      says: `Undid taking ${name} off the list.`,
    }
  }
  if (change.did === 'icon') {
    const { path: folder, before } = change
    if (!list.projects.some(({ path }) => path === folder)) {
      return { list, says: notAt(folder) }
    }
    return {
      list: { ...list, projects: withIcon(list.projects, folder, before) },
      says: `Undid changing the icon of ${projectName(folder)}.`,
    }
  }
  if (change.did === 'line-up') {
    const { windows } = change
    return { list, says: 'Undid lining up the windows.', windows }
  }
  if (change.did === 'move') {
    const project = list.projects.find(({ path }) => path === change.path)
    if (!project) return { list, says: notAt(change.path) }
    return {
      list: putBack(list, project, change),
      says: `Undid moving ${projectName(change.path)}.`,
    }
  }
  if (change.did !== 'find') return takeBackGroup(list, change)
  const { from, to } = change
  const refusal = refuseFolder(list, to, from, real)
  if (refusal) return { list, says: refusal }
  return {
    list: { ...list, projects: movePath(list.projects, to, from) },
    says: `Undid finding the folder of ${projectName(to)}.`,
  }
}

/**
 * Takes back one change, the last unless one is named. It works on the list as
 * it is now, so what another window did since stays.
 */
export function undoChange(
  list: ProjectList,
  real: RealFolder,
  id?: string,
): Answer {
  const change =
    id === undefined
      ? list.undo.at(-1)
      : list.undo.find((entry) => isRecord(entry) && entry.id === id)
  if (change === undefined) {
    return {
      list,
      says: id
        ? 'That change can no longer be undone.'
        : 'There is nothing to undo.',
    }
  }
  if (!isChange(change)) {
    return {
      list,
      says: 'A newer Lobby made that change. Update Lobby to undo it.',
    }
  }
  const rest = list.undo.filter((entry) => entry !== change)
  return takeBack({ ...list, undo: rest }, change, real)
}
