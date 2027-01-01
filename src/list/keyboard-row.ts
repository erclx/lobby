import { setTimeout as pause } from 'node:timers/promises'

/** What tells one row from another, however often the list is drawn again. */
interface Row {
  key: string
}

/** The list as VS Code shows it, down to what this needs of it. */
export interface Selectable<R extends Row> {
  /** The selected rows, which need not hold the one the keyboard is on. */
  selected(): readonly R[]
  /** Selects the row the keyboard is on, or takes that back. */
  toggle(): Promise<void>
  /** A number that grows with every step of drawing the rows again. */
  draws(): number
  /** Whether the rows were left alone for a while, and none are on their way. */
  isSettled(): boolean
}

export interface KeyboardRow<R extends Row> {
  /** The row the keyboard is on, or nothing when the list gives no answer. */
  ask(): Promise<R | undefined>
  /**
   * The same, and waits for rows that are still to be drawn. A click can move
   * the keyboard meanwhile, so it is only for a key that changes no project.
   */
  waitFor(): Promise<R | undefined>
  /** Runs what a key does once the key before it is done. */
  inTurn<T>(work: () => Promise<T>): Promise<T>
  /**
   * Settles once the keys before this one are done. A key that opens a box waits
   * for that alone, since the next key would wait for the box in turn.
   */
  settled(): Promise<void>
}

/** How long a key waits for the rows to be drawn, before it does nothing. */
const PATIENCE_MS = 2_000

const PAUSE_MS = 10

function difference<R extends Row>(
  some: readonly R[],
  others: readonly R[],
): R[] {
  return some.filter((row) => !others.some((o) => o.key === row.key))
}

/** The rows that are selected in one of two moments alone. */
function changed<R extends Row>(before: readonly R[], after: readonly R[]) {
  return [...difference(after, before), ...difference(before, after)]
}

/**
 * Finds the row the keyboard is on, by toggling its selection and back. A row
 * reads as not selected from the moment it is to be drawn again until it was,
 * so an answer from that time is asked for again.
 */
export function createKeyboardRow<R extends Row>(
  list: Selectable<R>,
  { patience = PATIENCE_MS }: { patience?: number } = {},
): KeyboardRow<R> {
  let last: Promise<void> = Promise.resolve()

  async function askOnce(): Promise<R | undefined> {
    const before = [...list.selected()]
    await list.toggle()
    const [row, ...more] = changed(before, list.selected())
    // Without an answer too, since the toggle can have reached another list
    await list.toggle()
    // Somebody clicked meanwhile, so the row that changed can be any
    if (changed(before, list.selected()).length > 0) return undefined
    return more.length > 0 ? undefined : row
  }

  async function look(isPatient: boolean): Promise<R | undefined> {
    const end = performance.now() + patience
    do {
      const wasSettled = list.isSettled()
      const draws = list.draws()
      const row = await askOnce()
      if (list.draws() === draws && (row || wasSettled || !isPatient)) {
        return row
      }
      await pause(PAUSE_MS)
    } while (performance.now() < end)
    return undefined
  }

  return {
    ask: () => look(false),
    waitFor: () => look(true),

    inTurn(work) {
      const turn = last.then(work)
      last = turn.then(
        () => {},
        () => {},
      )
      return turn
    },

    settled: () => last,
  }
}
