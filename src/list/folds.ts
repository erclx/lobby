import type { Group } from './projects'

/** How this window shows each group, and how it hears of other windows. */
export interface Folds {
  isFolded(id: string): boolean
  /** The id VS Code knows a group's row by, which changes after a fold elsewhere. */
  rowId(id: string): string
  /**
   * Takes over what the list says, but for a fold that is still being saved.
   * Says whether a row has to be drawn again.
   */
  read(groups: readonly Group[]): boolean
  /** Takes over a fold VS Code already shows, and saves it after those before. */
  fold(id: string, isFolded: boolean): Promise<void>
}

interface Shown {
  isFolded: boolean
  /** How often another window folded or unfolded it. */
  turns: number
  /** Folds of this window that are not saved yet. */
  saving: number
}

/**
 * VS Code keeps a row as folded as it first drew it, so a fold that came from
 * another window needs a row with a new id. One of this window's own does not,
 * and a new row there would take the keyboard off the group.
 */
export function createFolds({
  save,
  refresh,
}: {
  save: (id: string, isFolded: boolean) => Promise<void>
  /** Starts a new read of the list at once, which overtakes any older one. */
  refresh: () => void
}): Folds {
  const shown = new Map<string, Shown>()
  let last: Promise<void> = Promise.resolve()

  function shownAs(id: string): Shown {
    const known = shown.get(id) ?? { isFolded: false, turns: 0, saving: 0 }
    shown.set(id, known)
    return known
  }

  return {
    isFolded: (id) => shownAs(id).isFolded,

    rowId: (id) => `group:${id}:${shownAs(id).turns}`,

    read(groups) {
      let isChanged = false
      for (const { id, isFolded } of groups) {
        const group = shownAs(id)
        if (group.saving > 0 || group.isFolded === isFolded) continue
        group.isFolded = isFolded
        group.turns += 1
        isChanged = true
      }
      return isChanged
    },

    async fold(id, isFolded) {
      const group = shownAs(id)
      group.isFolded = isFolded
      group.saving += 1
      const turn = last.then(() => save(id, isFolded))
      last = turn.catch(() => {})
      try {
        await turn
      } finally {
        group.saving -= 1
        refresh()
      }
    },
  }
}
