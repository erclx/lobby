import { readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Session } from '../claude/sessions'
import { realFolder } from '../list/folder'

/** How many sessions wait in each project, by its real folder. Zero is left out. */
export type Counts = ReadonlyMap<string, number>

interface Worktree {
  /** The folder the worktree is in. */
  root: string
  /** The folder of the project it was made from. */
  main: string
}

/** The part of a list row that decides where a jump goes. */
interface Stop {
  real: string
  isGone: boolean
}

function isInside(folder: string, outer: string): boolean {
  // On Windows this also sees past the case of a path, which programs vary
  const way = path.relative(outer, folder)
  return (
    way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way)
  )
}

/** The innermost of these projects that holds a folder. */
function holding(folder: string, reals: readonly string[]): string | undefined {
  return reals
    .filter((real) => isInside(folder, real))
    .toSorted((a, b) => b.length - a.length)[0]
}

/**
 * Finds the worktree around a folder. Git leaves a file named `.git` in one,
 * which points into the project's own `.git` folder.
 */
async function worktreeAround(folder: string): Promise<Worktree | undefined> {
  try {
    const text = await readFile(path.join(folder, '.git'), 'utf8')
    const pointer = /^gitdir: (.+)[\\/]worktrees[\\/][^\\/]+\s*$/.exec(
      text,
    )?.[1]
    if (pointer) {
      const main = path.dirname(path.resolve(folder, pointer))
      return { root: folder, main: realFolder(main) }
    }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error)) throw error
    // The project's own `.git`, so nothing further up is about this folder
    if (error.code === 'EISDIR') return undefined
  }
  const parent = path.dirname(folder)
  return parent === folder ? undefined : worktreeAround(parent)
}

/** The project a session belongs to, or nothing when it is on none. */
async function projectOf(
  { folder }: Session,
  reals: readonly string[],
): Promise<string | undefined> {
  const at = realFolder(folder)
  const around = holding(at, reals)
  const worktree = await worktreeAround(at)
  // A worktree on the list is a project of its own
  if (!worktree || (around && isInside(around, worktree.root))) return around
  const { root, main } = worktree
  return holding(path.join(main, path.relative(root, at)), reals) ?? around
}

/** Counts the sessions that wait in each of these projects. */
export async function countWaiting(
  sessions: readonly Session[],
  reals: readonly string[],
): Promise<Counts> {
  const projects = await Promise.all(
    sessions
      .filter(({ isWaiting }) => isWaiting)
      .map((session) => projectOf(session, reals)),
  )
  const counts = new Map<string, number>()
  for (const real of projects) {
    if (real) counts.set(real, (counts.get(real) ?? 0) + 1)
  }
  return counts
}

export function totalOf(counts: Counts): number {
  return [...counts.values()].reduce((sum, count) => sum + count, 0)
}

/** How many sessions wait in some of the projects, each folder counted once. */
export function waitingIn(
  counts: Counts,
  rows: readonly { readonly real: string }[],
): number {
  const reals = new Set(rows.map(({ real }) => real))
  return [...reals].reduce((sum, real) => sum + (counts.get(real) ?? 0), 0)
}

export function isSame(a: Counts, b: Counts): boolean {
  return (
    a.size === b.size && [...a].every(([real, count]) => b.get(real) === count)
  )
}

/**
 * The next project down the list that waits, starting over at the top. The one
 * you are in is never it, and one whose folder is gone comes after the others.
 */
export function nextWaiting<Row extends Stop>(
  rows: readonly Row[],
  counts: Counts,
  isHere: (real: string) => boolean,
): Row | undefined {
  const here = rows.findIndex(({ real }) => isHere(real))
  const waiting = [...rows.slice(here + 1), ...rows.slice(0, here + 1)].filter(
    ({ real }) => counts.has(real) && !isHere(real),
  )
  return waiting.find(({ isGone }) => !isGone) ?? waiting[0]
}
