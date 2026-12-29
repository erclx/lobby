import type { ClaudeAnswer } from '../claude/sessions'

/** How often the window in front reads, and how often the others do. */
const FRONT_MS = 3000
const BACK_MS = 15_000

/** A first read this long leaves somebody wondering about the numbers. */
const SLOW_MS = 1000

export interface ReaderParts {
  read: () => Promise<ClaudeAnswer>
  /** Whether this window is the one in front. */
  isInFront: () => boolean
  heard: (answer: ClaudeAnswer) => void
  /** Called once, when the first answer takes its time. */
  isSlow: () => void
}

export interface Reader {
  /** Reads at once, or waits for the read that is running. */
  readNow(): Promise<void>
  dispose(): void
}

/** Reads again and again, each time some seconds after the last one ended. */
export function createReader({
  read,
  isInFront,
  heard,
  isSlow,
}: ReaderParts): Reader {
  let running: Promise<void> | undefined
  let timer: NodeJS.Timeout | undefined
  let isDone = false
  const slow = setTimeout(isSlow, SLOW_MS)

  async function readOnce(): Promise<void> {
    const answer = await read()
    clearTimeout(slow)
    running = undefined
    if (isDone) return
    timer = setTimeout(() => void readNow(), isInFront() ? FRONT_MS : BACK_MS)
    heard(answer)
  }

  function readNow(): Promise<void> {
    if (isDone) return Promise.resolve()
    clearTimeout(timer)
    running ??= readOnce()
    return running
  }

  void readNow()
  return {
    readNow,
    dispose() {
      isDone = true
      clearTimeout(timer)
      clearTimeout(slow)
    },
  }
}
