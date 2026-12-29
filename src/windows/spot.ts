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
  /** Every screen there is, taskbars included. */
  readonly screens: readonly Rect[]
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
  /** The names left alone, since they can also mean a project off the list. */
  readonly unsure: readonly string[]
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

/** Every place a name stands in a title as one whole part. */
function placesOf(title: string, name: string, separator: string): number[] {
  const framed = `${separator}${title}${separator}`
  const wanted = `${separator}${name}${separator}`
  const places: number[] = []
  let at = framed.indexOf(wanted)
  while (at >= 0) {
    places.push(at)
    at = framed.indexOf(wanted, at + 1)
  }
  return places
}

/**
 * The names a title can mean. A file or a profile can be called like a project,
 * so there can be several, but never one that is only part of a longer one.
 */
function namesIn(
  title: string,
  names: ReadonlySet<string>,
  separator: string,
): string[] {
  const found = [...names].flatMap((name) =>
    placesOf(title, name, separator).map((start) => ({
      name,
      start,
      end: start + name.length,
    })),
  )
  const whole = found.filter(
    ({ name, start, end }) =>
      !found.some(
        (other) =>
          other.name.length > name.length &&
          other.start <= start &&
          other.end >= end,
      ),
  )
  return [...new Set(whole.map(({ name }) => name))]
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
  const names = new Set(projects.map(({ name }) => name))
  const listed = projects.filter(({ isListed }) => isListed)
  const others = new Set(
    projects.filter(({ isListed }) => !isListed).map(({ name }) => name),
  )
  const center = centerOf(seen.screen, width)
  const found: string[] = []
  const left = new Set<string>()
  const moves: Move[] = []
  let centered = 0
  for (const { handle, pid, title, state, frame, place } of seen.windows) {
    const meant = namesIn(title, names, separator)
    if (meant.length === 0) continue
    if (meant.some((name) => others.has(name))) {
      for (const name of meant) left.add(name)
      continue
    }
    found.push(...meant)
    if (state === 'minimized' || state === 'full') continue
    if (isClose(frame, center)) {
      centered += 1
      continue
    }
    moves.push({ handle, pid, to: { kind: 'frame', ...center }, from: place })
  }
  const lost = [...new Set(listed.map(({ name }) => name))].filter((name) => {
    const windows = found.filter((one) => one === name).length
    return windows < listed.filter((project) => project.name === name).length
  })
  return {
    moves,
    missed: lost.filter((name) => !left.has(name)),
    unsure: lost.filter((name) => left.has(name)),
    centered,
  }
}

/** Whether any part of a place can be seen, since a screen can be gone. */
export function isOnScreen(place: Rect, screens: readonly Rect[]): boolean {
  return screens.some(
    (screen) =>
      place.left < screen.left + screen.width &&
      place.left + place.width > screen.left &&
      place.top < screen.top + screen.height &&
      place.top + place.height > screen.top,
  )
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
