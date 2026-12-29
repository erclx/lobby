import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ClaudeAnswer } from '../claude/sessions'
import { createReader, type Reader } from './reader'

const NOBODY: ClaudeAnswer = { kind: 'ready', sessions: [] }

describe('when Lobby reads', () => {
  /** Ends each read that was started, in the order they were. */
  let answers: ((answer: ClaudeAnswer) => void)[]
  let isInFront: boolean
  let heard: ReturnType<typeof vi.fn<(answer: ClaudeAnswer) => void>>
  let isSlow: ReturnType<typeof vi.fn<() => void>>
  let reader: Reader

  beforeEach(() => {
    vi.useFakeTimers()
    answers = []
    isInFront = true
    heard = vi.fn()
    isSlow = vi.fn()
    reader = createReader({
      read: () => new Promise((resolve) => answers.push(resolve)),
      isInFront: () => isInFront,
      heard,
      isSlow,
    })
  })

  afterEach(() => {
    reader.dispose()
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  async function answer(): Promise<void> {
    answers.at(-1)?.(NOBODY)
    await vi.advanceTimersByTimeAsync(0)
  }

  it.each([
    ['3 seconds in the window in front', true, 3000],
    ['15 seconds in the others', false, 15_000],
  ])('reads again after %s', async (_, front, wait) => {
    isInFront = front
    await answer()

    await vi.advanceTimersByTimeAsync(wait - 1)
    expect(answers).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)

    expect(answers).toHaveLength(2)
    expect(heard).toHaveBeenCalledExactlyOnceWith(NOBODY)
  })

  it('never starts a read while another one runs', async () => {
    void reader.readNow()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(answers).toHaveLength(1)
  })

  it('reads at once when asked, and counts the wait from there', async () => {
    await answer()
    await vi.advanceTimersByTimeAsync(2000)

    void reader.readNow()
    expect(answers).toHaveLength(2)
    await answer()
    await vi.advanceTimersByTimeAsync(2999)

    expect(answers).toHaveLength(2)
  })

  it('says a first read is slow after a second, and says it once', async () => {
    await vi.advanceTimersByTimeAsync(999)
    expect(isSlow).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(isSlow).toHaveBeenCalledOnce()

    await answer()
    await vi.advanceTimersByTimeAsync(10_000)

    expect(answers).toHaveLength(2)
    expect(isSlow).toHaveBeenCalledOnce()
  })

  it('says nothing about a quick first read', async () => {
    await answer()
    await vi.advanceTimersByTimeAsync(2000)

    expect(isSlow).not.toHaveBeenCalled()
  })

  it('stops for good, with a read still running', async () => {
    reader.dispose()
    await answer()
    await reader.readNow()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(answers).toHaveLength(1)
    expect(heard).not.toHaveBeenCalled()
  })
})
