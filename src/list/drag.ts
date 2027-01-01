import { randomUUID } from 'node:crypto'

import * as vscode from 'vscode'

import { moveGroup, moveProject } from './groups'
import type { Answer, ProjectList } from './projects'
import type { Row } from './view'

/** The type VS Code gives what is dragged out of the list `lobby.list`. */
const DRAGGED = 'application/vnd.code.tree.lobby.list'

type Rule = (list: ProjectList) => Answer

/**
 * What a drop means by the row it lands on, or on none for the empty space
 * below the list. Nothing when the row dragged stays where it is.
 */
function meaningOf(dragged: Row, onto: Row | undefined): Rule | undefined {
  if (dragged.kind === 'add' || onto?.kind === 'add') return undefined
  if (dragged.key === onto?.key) return undefined
  const id = randomUUID()
  if (dragged.kind === 'project') {
    const { folder } = dragged
    if (onto?.kind === 'project') {
      return (list) => moveProject(list, folder, { onto: onto.folder }, id)
    }
    const spot = onto
      ? ({ group: onto.group, place: 'top' } as const)
      : ({ group: undefined, place: 'end' } as const)
    return (list) => moveProject(list, folder, spot, id)
  }
  const { group } = dragged
  if (!onto) return (list) => moveGroup(list, group, { to: 'end' }, id)
  // Groups come after every project in none, so a drop on one of those is above
  const spot =
    onto.group === undefined ? ({ to: 'top' } as const) : { onto: onto.group }
  return (list) => moveGroup(list, group, spot, id)
}

/** Lets a person drag the rows of the list, each to a place on the same list. */
export function createDrag({
  rowOf,
  save,
}: {
  rowOf: (key: string) => Row | undefined
  save: (rule: Rule) => Promise<void>
}): vscode.TreeDragAndDropController<Row> {
  return {
    dragMimeTypes: [DRAGGED],
    dropMimeTypes: [DRAGGED],

    handleDrag([row], transfer) {
      if (row) transfer.set(DRAGGED, new vscode.DataTransferItem(row.key))
    },

    async handleDrop(onto, transfer) {
      const key: unknown = transfer.get(DRAGGED)?.value
      const dragged = typeof key === 'string' ? rowOf(key) : undefined
      const rule = dragged && meaningOf(dragged, onto)
      if (rule) await save(rule)
    },
  }
}
