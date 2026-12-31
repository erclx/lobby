/** The number typed before a key, such as the 5 of `5j`. */
export interface TypedNumber {
  /** Adds a digit. A zero with nothing before it starts no number. */
  type(digit: number): void
  /** The number for the key pressed now, which uses it up. */
  take(): number | undefined
  /** Drops it, and says whether there was one. */
  drop(): boolean
}

export function createTypedNumber(
  /** Called with what there is to show, which is nothing once it is gone. */
  show: (text: string) => void,
): TypedNumber {
  let text = ''

  function drop(): boolean {
    if (text === '') return false
    text = ''
    show(text)
    return true
  }

  return {
    type(digit) {
      if (text === '' && digit === 0) return
      text += digit
      show(text)
    },
    take() {
      const number = text === '' ? undefined : Number(text)
      drop()
      return number
    },
    drop,
  }
}
