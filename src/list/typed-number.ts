/** The number typed before a key, such as the 5 of `5j`. */
export interface TypedNumber {
  /** Adds a digit. A zero with nothing before it starts no number. */
  type(digit: number): void
  /** The number for the key pressed now, which uses it up. */
  take(): number | undefined
  /** Drops it, for a key or a click that has no use for one. */
  drop(): void
}

export function createTypedNumber(
  /** Called with what there is to show, which is nothing once it is gone. */
  show: (text: string) => void,
): TypedNumber {
  let text = ''

  function drop(): void {
    if (text === '') return
    text = ''
    show(text)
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
