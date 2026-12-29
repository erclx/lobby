/** A place on the desktop, in true pixels. */
export interface Rect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/**
 * Where a window goes. A `frame` is what a person sees of it, and a
 * `maximized` one is what it goes back to once it is maximized no more.
 */
export interface Place extends Rect {
  readonly kind: 'frame' | 'maximized'
}

/** One VS Code window, found on the desktop. */
export interface DesktopWindow {
  /** Windows' own number for it, which a later window can get again. */
  readonly handle: number
  readonly pid: number
  readonly title: string
  readonly state: 'normal' | 'maximized' | 'minimized' | 'full'
  readonly frame: Rect
  readonly place: Place
}

export interface Screen {
  /** The main screen without the taskbar. */
  readonly area: Rect
  /** 1.5 for a screen at 150%. */
  readonly scale: number
}

/** What one look at the desktop found. */
export interface Seen {
  readonly screen: Screen
  readonly windows: readonly DesktopWindow[]
}

/** One open window of VS Code, by what it said of itself. */
export interface ProjectWindow {
  /** What VS Code puts in its title. */
  readonly name: string
  /** Whether it holds a project of the list. The others stay where they are. */
  readonly isListed: boolean
}

/** A window and where to put it. */
export interface PutBack {
  readonly handle: number
  readonly pid: number
  readonly to: Place
}

export interface Move extends PutBack {
  readonly from: Place
}

export interface LineUpPlan {
  readonly moves: readonly Move[]
  /** The names of the open projects no title held. */
  readonly missed: readonly string[]
  /** How many windows are in the center already. */
  readonly centered: number
}

/** A window this close counts as there, since some tools leave a small gap. */
const CLOSE_PX = 4

/** Where every window goes, as wide as asked in the pixels a person counts. */
export function centerOf({ area, scale }: Screen, width: number): Rect {
  const wide = Math.min(Math.round(width * scale), area.width)
  return {
    ...area,
    left: area.left + Math.round((area.width - wide) / 2),
    width: wide,
  }
}

/** Where a name ends in a title as one whole part, or -1. */
function endOfName(title: string, name: string, separator: string): number {
  const start = `${separator}${title}${separator}`.lastIndexOf(
    `${separator}${name}${separator}`,
  )
  return start < 0 ? -1 : start + name.length
}

/**
 * The name a title belongs to. A file comes first in a title and can be called
 * like another project, so the last name in it is the project's.
 */
function ownerOf(
  title: string,
  names: readonly string[],
  separator: string,
): string | undefined {
  let owner: string | undefined
  let last = -1
  for (const name of names) {
    const end = endOfName(title, name, separator)
    if (end <= last) continue
    owner = name
    last = end
  }
  return owner
}

function isClose(frame: Rect, wanted: Rect): boolean {
  const sides = ['left', 'top', 'width', 'height'] as const
  return sides.every((side) => Math.abs(frame[side] - wanted[side]) <= CLOSE_PX)
}

/** Decides which windows of listed projects move, and names the ones not found. */
export function planLineUp({
  seen,
  projects,
  separator,
  width,
}: {
  seen: Seen
  projects: readonly ProjectWindow[]
  /** What VS Code puts between the parts of a title. */
  separator: string
  width: number
}): LineUpPlan {
  const listed = projects.filter(({ isListed }) => isListed)
  const names = projects.map(({ name }) => name)
  const wanted = new Set(listed.map(({ name }) => name))
  const center = centerOf(seen.screen, width)
  const found: string[] = []
  const moves: Move[] = []
  let centered = 0
  for (const { handle, pid, title, state, frame, place } of seen.windows) {
    const owner = ownerOf(title, names, separator)
    if (owner === undefined || !wanted.has(owner)) continue
    found.push(owner)
    if (state === 'minimized' || state === 'full') continue
    if (isClose(frame, center)) {
      centered += 1
      continue
    }
    moves.push({ handle, pid, to: { kind: 'frame', ...center }, from: place })
  }
  const missed = [...wanted].filter((name) => {
    const count = (all: readonly string[]): number =>
      all.filter((one) => one === name).length
    return count(found) < count(listed.map((project) => project.name))
  })
  return { moves, missed, centered }
}

function isPlace(value: unknown): value is Place {
  if (typeof value !== 'object' || value === null) return false
  const { kind, ...rect }: Record<string, unknown> = { ...value }
  return (
    (kind === 'frame' || kind === 'maximized') &&
    ['left', 'top', 'width', 'height'].every((side) =>
      Number.isInteger(rect[side]),
    )
  )
}

/** Checks what a list file held, before a window moves by it. */
export function isPutBack(value: unknown): value is PutBack {
  return (
    typeof value === 'object' &&
    value !== null &&
    'handle' in value &&
    Number.isInteger(value.handle) &&
    'pid' in value &&
    Number.isInteger(value.pid) &&
    'to' in value &&
    isPlace(value.to)
  )
}
