import { describe, expect, it } from 'vitest'

import { createTypedNumber } from './typed-number'

function typed(keys: string) {
  const shown: string[] = []
  const number = createTypedNumber((text) => shown.push(text))
  for (const key of keys) number.type(Number(key))
  return { number, shown }
}

describe('a number typed before a key', () => {
  it.each([
    ['5', 5],
    ['3', 3],
    ['10', 10],
    ['205', 205],
  ])('%s is %i', (keys, value) => {
    expect(typed(keys).number.take()).toBe(value)
  })

  it('is nothing when none was typed', () => {
    expect(typed('').number.take()).toBeUndefined()
  })

  it('does not start with a zero', () => {
    const { number, shown } = typed('0')

    expect(number.take()).toBeUndefined()
    expect(shown).toEqual([])
  })

  it('leaves out a zero in front of it', () => {
    expect(typed('03').number.take()).toBe(3)
  })

  it('counts for one key alone', () => {
    const { number } = typed('3')

    number.take()

    expect(number.take()).toBeUndefined()
  })

  it('shows as it is typed, and goes once a key takes it', () => {
    const { number, shown } = typed('12')

    number.take()

    expect(shown).toEqual(['1', '12', ''])
  })

  it('goes when it is dropped, and says whether there was one', () => {
    const { number, shown } = typed('4')

    expect(number.drop()).toBe(true)
    expect(number.drop()).toBe(false)

    expect(number.take()).toBeUndefined()
    expect(shown).toEqual(['4', ''])
  })
})
