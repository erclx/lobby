import { projectName } from '../list/projects'
import type { Desktop } from './desktop'
import type { OpenWindow } from './roster'
import { isOnScreen, type LineUpPlan, planLineUp, type PutBack } from './spot'

/** What a press did, in words, and what undoes it. */
export interface LinedUp {
  says: string
  /** Where each window that moved was. Empty when none did. */
  windows: readonly PutBack[]
}

export interface LineUp {
  /** Puts the open windows of these projects in the center. */
  run(isListed: (folder: string) => boolean): Promise<LinedUp>
  /** Puts windows back where they were, and says how that went. */
  putBack(windows: readonly PutBack[]): Promise<string>
}

/** Joins two names or more. `Intl` can take seconds on Windows the first time. */
function inWords(names: readonly string[]): string {
  const comma = names.length > 2 ? ',' : ''
  return `${names.slice(0, -1).join(', ')}${comma} and ${names.at(-1)}`
}

function describeMissed(names: readonly string[]): string {
  return names.length === 1
    ? `The window of ${names[0]} was not found, since its title leaves out that name.`
    : `The windows of ${inWords(names)} were not found, since their titles leave out those names.`
}

function describeUnsure(names: readonly string[]): string {
  return names.length === 1
    ? `The window of ${names[0]} was left alone, since that name can also mean an open project off the list.`
    : `The windows of ${inWords(names)} were left alone, since those names can also mean an open project off the list.`
}

function describe(
  { moves, missed, unsure, centered }: LineUpPlan,
  moved: number,
): string {
  const says: string[] = []
  if (moved === 1) says.push('The window is back in the center.')
  if (moved > 1) says.push(`${moved} windows are back in the center.`)
  const stuck = moves.length - moved
  if (stuck > 0) {
    const them = stuck === 1 ? 'one window' : `${stuck} windows`
    says.push(`Windows did not let Lobby move ${them}.`)
  }
  if (missed.length > 0) says.push(describeMissed(missed))
  if (unsure.length > 0) says.push(describeUnsure(unsure))
  if (says.length > 0) return says.join(' ')
  return centered > 0
    ? 'Every window is already in the center.'
    : 'Every project window is minimized or in full screen.'
}

/** Lines up windows on one desktop, one press after the other. */
export function createLineUp({
  desktop,
  suffix,
  openWindows,
  look,
}: {
  desktop: Desktop
  /** What VS Code adds to a project's name in WSL, which no list shows. */
  suffix: string
  /** Every open window, this one included, asked anew. */
  openWindows: () => Promise<readonly OpenWindow[]>
  /** The settings that matter here, read at each press. */
  look: () => { separator: string; width: number }
}): LineUp {
  let last: Promise<unknown> = Promise.resolve()

  /** Two at once would each remember windows the other is moving. */
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = last.then(work)
    last = mine.catch(() => {})
    return mine
  }

  async function lineUp(
    isListed: (folder: string) => boolean,
  ): Promise<LinedUp> {
    const projects = (await openWindows()).flatMap(({ folders, name }) => {
      const [first] = folders
      if (first === undefined) return []
      return {
        name: name ?? `${projectName(first)}${suffix}`,
        isListed: folders.some(isListed),
      }
    })
    if (!projects.some((project) => project.isListed)) {
      return { says: 'No project on the list is open.', windows: [] }
    }
    let plan: LineUpPlan = {
      moves: [],
      missed: [],
      unsure: [],
      centered: 0,
    }
    const moved = await desktop.move((seen) => {
      plan = planLineUp({ seen, projects, ...look() })
      return plan.moves
    })
    const asListed = (name: string): string =>
      name.endsWith(suffix) ? name.slice(0, name.length - suffix.length) : name
    return {
      says: describe(
        {
          ...plan,
          missed: plan.missed.map(asListed),
          unsure: plan.unsure.map(asListed),
        },
        moved.size,
      ),
      windows: plan.moves
        .filter(({ handle }) => moved.has(handle))
        .map(({ handle, pid, from }) => ({ handle, pid, to: from })),
    }
  }

  async function putBack(windows: readonly PutBack[]): Promise<string> {
    let stranded = 0
    const moved = await desktop.move((seen) => {
      const open = windows.filter(({ handle, pid }) =>
        seen.windows.some((one) => one.handle === handle && one.pid === pid),
      )
      const reachable = open.filter(({ to }) => isOnScreen(to, seen.screens))
      stranded = open.length - reachable.length
      return reachable
    })
    const says: string[] = []
    if (moved.size > 0) says.push('Undid lining up the windows.')
    if (stranded === 1) {
      says.push('One window stayed, since the screen it was on is gone.')
    }
    if (stranded > 1) {
      says.push(
        `${stranded} windows stayed, since the screen they were on is gone.`,
      )
    }
    return says.length > 0
      ? says.join(' ')
      : 'No window went back, since each one is closed or minimized.'
  }

  return {
    run: (isListed) => inTurn(() => lineUp(isListed)),
    putBack: (windows) => inTurn(() => putBack(windows)),
  }
}
