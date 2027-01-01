import { describe, expect, it } from 'vitest'

import { createKeyboardRow } from './keyboard-row'

/** A list that keeps what VS Code keeps, being the keyboard and the selection. */
function fakeList(...keys: readonly string[]) {
  let rows = keys.map((key) => ({ key }))
  let selected: string[] = []
  let draws = 0
  /** While VS Code draws the list again, no row can be read as selected. */
  let isDrawing = false
  const list = {
    keyboard: keys[0],
    /** Runs before each toggle, as whatever else happens in the window. */
    meanwhile: () => {},
    select(...picked: readonly string[]) {
      selected = [...picked]
    },
    startDrawing() {
      draws += 1
      isDrawing = true
    },
    /** Has VS Code draw the list again before it asked for any row. */
    announceDrawing() {
      isDrawing = true
    },
    endDrawing() {
      rows = rows.map((row) => ({ ...row }))
      isDrawing = false
    },
    remove(key: string) {
      rows = rows.filter((row) => row.key !== key)
      list.keyboard = rows[0]?.key
    },
    draws: () => draws,
    isSettled: () => !isDrawing,
    selected: () =>
      isDrawing ? [] : rows.filter(({ key }) => selected.includes(key)),
    async toggle() {
      list.meanwhile()
      const { keyboard } = list
      if (keyboard === undefined) return
      selected = selected.includes(keyboard)
        ? selected.filter((key) => key !== keyboard)
        : [...selected, keyboard]
    },
  }
  return list
}

describe('the row the keyboard is on', () => {
  it('is found when no row is selected', async () => {
    const list = fakeList('alpha', 'bravo')
    list.keyboard = 'bravo'

    const row = await createKeyboardRow(list).ask()

    expect(row?.key).toBe('bravo')
  })

  it('is found when another row was clicked last', async () => {
    const list = fakeList('alpha', 'bravo')
    list.select('alpha')
    list.keyboard = 'bravo'

    const row = await createKeyboardRow(list).ask()

    expect(row?.key).toBe('bravo')
  })

  it('is found when it is the one selected', async () => {
    const list = fakeList('alpha', 'bravo')
    list.select('alpha')

    const row = await createKeyboardRow(list).ask()

    expect(row?.key).toBe('alpha')
  })

  it('leaves the selection as it was', async () => {
    const list = fakeList('alpha', 'bravo')
    list.select('alpha')
    list.keyboard = 'bravo'

    await createKeyboardRow(list).ask()

    expect(list.selected()).toEqual([{ key: 'alpha' }])
  })

  it('is found when the rows are drawn again meanwhile', async () => {
    const list = fakeList('alpha', 'bravo')
    list.select('alpha')
    list.keyboard = 'bravo'
    list.meanwhile = () => {
      list.meanwhile = list.endDrawing
      list.startDrawing()
    }

    const row = await createKeyboardRow(list).ask()

    expect(row?.key).toBe('bravo')
  })

  it('is found when the rows are drawn later than they were asked to be', async () => {
    const list = fakeList('alpha', 'bravo')
    list.keyboard = 'bravo'
    let toggles = 0
    list.announceDrawing()
    list.meanwhile = () => {
      toggles += 1
      // Longer than any number of tries without a pause would last
      if (toggles === 20) list.endDrawing()
    }

    const row = await createKeyboardRow(list).waitFor()

    expect(row?.key).toBe('bravo')
  })

  it('is nothing for a key that must not wait for the rows', async () => {
    const list = fakeList('alpha', 'bravo')
    list.announceDrawing()

    expect(await createKeyboardRow(list).ask()).toBeUndefined()
  })

  it('is nothing when the list never stops drawing', async () => {
    const list = fakeList('alpha', 'bravo')
    list.meanwhile = list.startDrawing

    const row = await createKeyboardRow(list, { patience: 50 }).ask()

    expect(row).toBeUndefined()
  })

  it('is nothing when the keyboard is on no row, after one look', async () => {
    const list = fakeList('alpha', 'bravo')
    list.select('alpha')
    list.keyboard = undefined
    let toggles = 0
    list.meanwhile = () => {
      toggles += 1
    }

    expect(await createKeyboardRow(list).ask()).toBeUndefined()
    // To select and back, since more would only hold up the next key
    expect(toggles).toBe(2)
  })

  it('is nothing when somebody clicks meanwhile', async () => {
    const list = fakeList('alpha', 'bravo', 'charlie')
    list.select('alpha')
    list.meanwhile = () => {
      list.meanwhile = () => {}
      list.keyboard = 'charlie'
      list.select('charlie')
    }

    expect(await createKeyboardRow(list).ask()).toBeUndefined()
  })
})

describe('a key pressed before the last one is done', () => {
  it('waits, and acts on the row that is left', async () => {
    const list = fakeList('alpha', 'bravo', 'charlie')
    const keyboard = createKeyboardRow(list)
    const taken: (string | undefined)[] = []
    const takeOff = async () => {
      const row = await keyboard.ask()
      taken.push(row?.key)
      if (row) list.remove(row.key)
    }

    await Promise.all([keyboard.inTurn(takeOff), keyboard.inTurn(takeOff)])

    expect(taken).toEqual(['alpha', 'bravo'])
  })

  it('is waited for by a key that opens a box, which holds up nobody', async () => {
    const keyboard = createKeyboardRow(fakeList('alpha'))
    const did: string[] = []
    const first = keyboard.inTurn(async () => {
      await Promise.resolve()
      did.push('first')
    })

    const box = keyboard.settled().then(() => did.push('box'))
    await Promise.all([first, box])

    expect(did).toEqual(['first', 'box'])
  })

  it('still runs when the one before it failed', async () => {
    const keyboard = createKeyboardRow(fakeList('alpha'))
    const failed = keyboard.inTurn(async () => {
      throw new Error('no')
    })

    const next = keyboard.inTurn(async () => 'ran')

    await expect(failed).rejects.toThrow('no')
    expect(await next).toBe('ran')
  })
})
