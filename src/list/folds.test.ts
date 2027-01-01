import { describe, expect, it } from 'vitest'

import { createFolds } from './folds'

function groupOf(isFolded: boolean) {
  return { id: 'w', name: 'Work', isFolded }
}

/** Folds whose saves the test finishes one by one. */
function foldsByHand() {
  const saves: { isFolded: boolean; finish: () => void; fail: () => void }[] =
    []
  let refreshes = 0
  const folds = createFolds({
    save: (_id, isFolded) =>
      new Promise((resolve, reject) => {
        const fail = () => reject(new Error('no'))
        saves.push({ isFolded, finish: resolve, fail })
      }),
    refresh: () => {
      refreshes += 1
    },
  })
  folds.read([groupOf(false)])
  return { folds, saves, refreshes: () => refreshes }
}

describe('a group folded in another window', () => {
  it('gets a row of its own, since VS Code folds a drawn one no more', () => {
    const { folds } = foldsByHand()
    const before = folds.rowId('w')

    expect(folds.read([groupOf(true)])).toBe(true)

    expect(folds.isFolded('w')).toBe(true)
    expect(folds.rowId('w')).not.toBe(before)
  })

  it('keeps its row when it is read again the same', () => {
    const { folds } = foldsByHand()
    const before = folds.rowId('w')

    expect(folds.read([{ ...groupOf(false), name: 'Play' }])).toBe(false)

    expect(folds.rowId('w')).toBe(before)
  })
})

describe('a group folded in this window', () => {
  it('keeps the row that VS Code folded', async () => {
    const { folds, saves } = foldsByHand()
    const before = folds.rowId('w')

    const folding = folds.fold('w', true)
    await Promise.resolve()
    saves[0]?.finish()
    await folding
    expect(folds.read([groupOf(true)])).toBe(false)

    expect(folds.isFolded('w')).toBe(true)
    expect(folds.rowId('w')).toBe(before)
  })

  it('stays folded when the list is read before it is saved', () => {
    const { folds } = foldsByHand()
    const before = folds.rowId('w')

    void folds.fold('w', true)
    folds.read([groupOf(false)])

    expect(folds.isFolded('w')).toBe(true)
    expect(folds.rowId('w')).toBe(before)
  })

  it('ends as the last of two quick folds, saved in their order', async () => {
    const { folds, saves, refreshes } = foldsByHand()

    const both = Promise.all([folds.fold('w', true), folds.fold('w', false)])
    await Promise.resolve()
    expect(saves).toHaveLength(1)
    saves[0]?.finish()
    await expect.poll(() => saves.length).toBe(2)
    folds.read([groupOf(true)])
    expect(folds.isFolded('w')).toBe(false)
    saves[1]?.finish()
    await both

    expect(saves.map(({ isFolded }) => isFolded)).toEqual([true, false])
    expect(refreshes()).toBe(2)
  })

  it('goes back to what the list says when it cannot be saved', async () => {
    const { folds, saves, refreshes } = foldsByHand()

    const folding = folds.fold('w', true)
    await Promise.resolve()
    saves[0]?.fail()
    await expect(folding).rejects.toThrow('no')
    expect(refreshes()).toBe(1)
    folds.read([groupOf(false)])

    expect(folds.isFolded('w')).toBe(false)
  })
})
