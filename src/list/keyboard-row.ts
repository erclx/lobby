/** What tells one row from another, however often the list is drawn again. */
interface Row {
  folder: string
}

/** The list as VS Code shows it, down to what this needs of it. */
export interface Selectable<R extends Row> {
  /** The selected rows, which need not hold the one the keyboard is on. */
  selected(): readonly R[]
  /** Selects the row the keyboard is on, or takes that back. */
  toggle(): Promise<void>
}

export interface KeyboardRow<R extends Row> {
  /** The row the keyboard is on, or nothing when the list gives no answer. */
  ask(): Promise<R | undefined>
  /** Runs what a key does once the key before it is done. */
  inTurn<T>(work: () => Promise<T>): Promise<T>
  /**
   * Settles once the keys before this one are done. A key that opens a box waits
   * for that alone, since the next key would wait for the box in turn.
   */
  settled(): Promise<void>
}

function difference<R extends Row>(
  some: readonly R[],
  others: readonly R[],
): R[] {
  return some.filter((row) => !others.some((o) => o.folder === row.folder))
}

/** The rows that are selected in one of two moments alone. */
function changed<R extends Row>(before: readonly R[], after: readonly R[]) {
  return [...difference(after, before), ...difference(before, after)]
}

/**
 * Finds the row the keyboard is on, which VS Code never says. Toggling its
 * selection makes it the one row that changed, and toggling it again puts the
 * selection back.
 */
export function createKeyboardRow<R extends Row>(
  list: Selectable<R>,
): KeyboardRow<R> {
  let last: Promise<void> = Promise.resolve()

  return {
    async ask() {
      const before = [...list.selected()]
      await list.toggle()
      const [row, ...more] = changed(before, list.selected())
      // Without an answer too, since the toggle can have reached another list
      await list.toggle()
      // Somebody clicked meanwhile, so the row that changed can be any
      if (changed(before, list.selected()).length > 0) return undefined
      return more.length > 0 ? undefined : row
    },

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
