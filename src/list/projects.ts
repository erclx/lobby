import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import type { PutBack } from '../windows/spot'
import type { Icon } from './icon'
import type { Change } from './undo'

/** One project. Fields a newer Lobby saved stay in it untouched. */
export interface Project {
  /** The full path of its folder, as the person chose it. */
  readonly path: string
  /** An `Icon`, or whatever a newer Lobby saved in its place. */
  readonly icon?: unknown
  /** The `id` of its group. One that is not there counts as none. */
  readonly group?: unknown
  readonly [field: string]: unknown
}

/** A named part of the list that folds. */
export interface Group {
  readonly id: string
  readonly name: string
  readonly isFolded: boolean
  readonly [field: string]: unknown
}

/** What the list file holds. Fields a newer Lobby saved stay in it untouched. */
export interface ProjectList {
  readonly version: number
  readonly projects: readonly Project[]
  /** Each `Group` in its order, or whatever else somebody wrote there. */
  readonly groups?: unknown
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

/** The newest list file this Lobby can write. */
export const LIST_VERSION = 1

export const NEW_LIST: ProjectList = {
  version: LIST_VERSION,
  projects: [],
  undo: [],
}

const UNDO_LIMIT = 20

export function isRecord(value: unknown): value is Record<string, unknown> {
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

/** A changed list that also holds the way back. */
export function remember(list: ProjectList, change: Change): ProjectList {
  return { ...list, undo: [...list.undo, change].slice(-UNDO_LIMIT) }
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
    list: remember(
      { ...list, projects: [...list.projects, { path: folder }] },
      { id, did: 'add', path: folder },
    ),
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

/** The paths above a project, which find its place again after others moved. */
export function pathsAbove(
  { projects }: ProjectList,
  project: Project,
): string[] {
  return projects.slice(0, projects.indexOf(project)).map(({ path }) => path)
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
      {
        ...list,
        projects: list.projects.filter(({ path }) => path !== project.path),
      },
      { id, did: 'remove', project, above: pathsAbove(list, project) },
    ),
    says: `${projectName(project.path)} is off the list. Its files are untouched.`,
  }
}

export function movePath(
  projects: readonly Project[],
  from: string,
  to: string,
): Project[] {
  return projects.map((project) =>
    project.path === from ? { ...project, path: to } : project,
  )
}

/** Says why a project cannot take another folder, or nothing when it can. */
export function refuseFolder(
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
    list: remember(
      { ...list, projects: movePath(list.projects, from, to) },
      { id, did: 'find', from, to },
    ),
    says: `Found the folder of ${projectName(to)}.`,
  }
}

export function withIcon(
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

export function notAt(folder: string): string {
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
    list: remember(
      { ...list, projects: withIcon(list.projects, folder, icon) },
      {
        id,
        did: 'icon',
        path: folder,
        ...(before !== undefined && { before }),
      },
    ),
    says: `Changed the icon of ${name}.`,
  }
}
