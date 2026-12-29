import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { isPutBack, type PutBack } from '../windows/spot'
import type { Icon } from './icon'

/** One project. Fields a newer Lobby saved stay in it untouched. */
export interface Project {
  /** The full path of its folder, as the person chose it. */
  readonly path: string
  /** An `Icon`, or whatever a newer Lobby saved in its place. */
  readonly icon?: unknown
  readonly [field: string]: unknown
}

/** What the list file holds. Fields a newer Lobby saved stay in it untouched. */
export interface ProjectList {
  readonly version: number
  readonly projects: readonly Project[]
  /** The last changes, newest last. A newer Lobby can add kinds of its own. */
  readonly undo: readonly unknown[]
  readonly [field: string]: unknown
}

/** A rule's answer. The list is the one it was given when nothing changed. */
export interface Answer {
  readonly list: ProjectList
  readonly says: string
  /** Windows that still have to go back, which no change to the list can do. */
  readonly windows?: readonly PutBack[]
}

/** Follows links, so one folder with two names counts once. */
export type RealFolder = (folder: string) => string

type Change =
  | { id: string; did: 'add'; path: string }
  | { id: string; did: 'remove'; project: Project; above: readonly string[] }
  | { id: string; did: 'find'; from: string; to: string }
  | { id: string; did: 'icon'; path: string; before?: unknown }
  | { id: string; did: 'line-up'; windows: readonly PutBack[] }

/** The newest list file this Lobby can write. */
export const LIST_VERSION = 1

export const NEW_LIST: ProjectList = {
  version: LIST_VERSION,
  projects: [],
  undo: [],
}

const UNDO_LIMIT = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isProject(value: unknown): value is Project {
  return (
    isRecord(value) &&
    typeof value.path === 'string' &&
    path.isAbsolute(value.path)
  )
}

/** Checks what a list file held, before anything trusts it. */
export function isProjectList(value: unknown): value is ProjectList {
  return (
    isRecord(value) &&
    typeof value.version === 'number' &&
    Array.isArray(value.projects) &&
    value.projects.every(isProject) &&
    Array.isArray(value.undo)
  )
}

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

export function projectName(folder: string): string {
  return path.basename(folder) || folder
}

/** A folder the way a person writes it, with `~` for their home. */
export function shortFolder(folder: string, home: string): string {
  const inside = path.relative(home, folder)
  if (inside === '') return '~'
  if (inside.startsWith('..') || path.isAbsolute(inside)) return folder
  return path.join('~', inside)
}

/** Where a project is, when another on the list has the same name. */
export function tellApart(
  project: Project,
  projects: readonly Project[],
  home: string,
): string | undefined {
  const name = projectName(project.path)
  const hasTwin = projects.some(
    (other) => other.path !== project.path && projectName(other.path) === name,
  )
  return hasTwin ? shortFolder(path.dirname(project.path), home) : undefined
}

export function isListed(
  { projects }: ProjectList,
  folder: string,
  real: RealFolder,
): boolean {
  const wanted = real(folder)
  return projects.some((project) => real(project.path) === wanted)
}

function remember(
  list: ProjectList,
  projects: readonly Project[],
  change: Change,
): ProjectList {
  return {
    ...list,
    projects,
    undo: [...list.undo, change].slice(-UNDO_LIMIT),
  }
}

export function addProject(
  list: ProjectList,
  folder: string,
  id: string,
  real: RealFolder,
): Answer {
  const name = projectName(folder)
  if (isListed(list, folder, real)) {
    return { list, says: `${name} is already on the list.` }
  }
  return {
    list: remember(list, [...list.projects, { path: folder }], {
      id,
      did: 'add',
      path: folder,
    }),
    says: `${name} is on the list.`,
  }
}

/**
 * The project a folder means. Two rows can lead to one folder, so the row's
 * own path comes first.
 */
export function findProject(
  { projects }: ProjectList,
  folder: string,
  real: RealFolder,
): Project | undefined {
  return (
    projects.find(({ path }) => path === folder) ??
    projects.find(({ path }) => real(path) === real(folder))
  )
}

export function removeProject(
  list: ProjectList,
  folder: string,
  id: string,
  real: RealFolder,
): Answer {
  const project = findProject(list, folder, real)
  if (!project) {
    return { list, says: `${projectName(folder)} is already off the list.` }
  }
  return {
    list: remember(
      list,
      list.projects.filter(({ path }) => path !== project.path),
      {
        id,
        did: 'remove',
        project,
        above: list.projects
          .slice(0, list.projects.indexOf(project))
          .map(({ path }) => path),
      },
    ),
    says: `${projectName(project.path)} is off the list. Its files are untouched.`,
  }
}

function movePath(
  projects: readonly Project[],
  from: string,
  to: string,
): Project[] {
  return projects.map((project) =>
    project.path === from ? { ...project, path: to } : project,
  )
}

/** Says why a project cannot take another folder, or nothing when it can. */
function refuseFolder(
  list: ProjectList,
  from: string,
  to: string,
  real: RealFolder,
): string | undefined {
  if (!list.projects.some(({ path }) => path === from)) {
    return `${projectName(from)} is no longer on the list.`
  }
  const others = list.projects.filter(({ path }) => path !== from)
  if (from === to || isListed({ ...list, projects: others }, to, real)) {
    return `${projectName(to)} is already on the list.`
  }
  return undefined
}

export function pointProject(
  list: ProjectList,
  from: string,
  to: string,
  id: string,
  real: RealFolder,
): Answer {
  const refusal = refuseFolder(list, from, to, real)
  if (refusal) return { list, says: refusal }
  return {
    list: remember(list, movePath(list.projects, from, to), {
      id,
      did: 'find',
      from,
      to,
    }),
    says: `Found the folder of ${projectName(to)}.`,
  }
}

function withIcon(
  projects: readonly Project[],
  folder: string,
  icon: unknown,
): Project[] {
  return projects.map((project) => {
    if (project.path !== folder) return project
    const { icon: _old, ...rest } = project
    return icon === undefined ? rest : { ...rest, icon }
  })
}

function notAt(folder: string): string {
  return `The list has no project at ${folder}.`
}

/** Gives the project at exactly this path an icon, or without one the plain. */
export function setIcon(
  list: ProjectList,
  folder: string,
  icon: Icon | undefined,
  id: string,
): Answer {
  const project = list.projects.find(({ path }) => path === folder)
  if (!project) return { list, says: notAt(folder) }
  const name = projectName(folder)
  const before = project.icon
  if (isDeepStrictEqual(before, icon)) {
    const which = icon ? 'that icon' : 'the plain icon'
    return { list, says: `${name} already has ${which}.` }
  }
  return {
    list: remember(list, withIcon(list.projects, folder, icon), {
      id,
      did: 'icon',
      path: folder,
      ...(before !== undefined && { before }),
    }),
    says: `Changed the icon of ${name}.`,
  }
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
