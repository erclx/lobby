import { isPutBack, type PutBack } from '../windows/spot'
import {
  type Answer,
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

/** One change to the list, with what it takes to go back. */
export type Change =
  | { id: string; did: 'add'; path: string }
  | { id: string; did: 'remove'; project: Project; above: readonly string[] }
  | { id: string; did: 'find'; from: string; to: string }
  | { id: string; did: 'icon'; path: string; before?: unknown }
  | { id: string; did: 'line-up'; windows: readonly PutBack[] }

function isChange(value: unknown): value is Change {
  if (!isRecord(value) || typeof value.id !== 'string') return false
  if (value.did === 'add' || value.did === 'icon') {
    return typeof value.path === 'string'
  }
  if (value.did === 'remove') {
    return isProject(value.project) && Array.isArray(value.above)
  }
  if (value.did === 'line-up') {
    return Array.isArray(value.windows) && value.windows.every(isPutBack)
  }
  return (
    value.did === 'find' &&
    typeof value.from === 'string' &&
    typeof value.to === 'string'
  )
}

/** Remembers where windows were before they lined up. */
export function rememberLineUp(
  list: ProjectList,
  windows: readonly PutBack[],
  id: string,
): ProjectList {
  return remember(list, list.projects, { id, did: 'line-up', windows })
}

function putBack(
  projects: readonly Project[],
  project: Project,
  above: readonly string[],
): Project[] {
  const neighbor = above.findLast((folder) =>
    projects.some(({ path }) => path === folder),
  )
  const index = projects.findIndex(({ path }) => path === neighbor) + 1
  return projects.toSpliced(index, 0, project)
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
      list: { ...list, projects: putBack(list.projects, project, above) },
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
