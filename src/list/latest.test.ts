import { describe, expect, it } from 'vitest'

import { showLatest } from './latest'

/** A read for each call, which the test finishes in the order it likes. */
function readsByHand() {
  const reads: {
    resolve: (text: string) => void
    reject: (error: Error) => void
  }[] = []
  return {
    reads,
    read: () =>
      new Promise<string>((resolve, reject) => {
        reads.push({ resolve, reject })
      }),
  }
}

describe('showing the latest', () => {
  it('has an overtaken call wait until the newer one shows', async () => {
    const { reads, read } = readsByHand()
    const shown: string[] = []
    const refresh = showLatest(read, async (next) => void shown.push(next))
    const first = refresh().then(() => [...shown])
    void refresh()

    reads[0]?.resolve('old')
    await new Promise((resolve) => setImmediate(resolve))
    reads[1]?.resolve('new')

    await expect(first).resolves.toEqual(['new'])
  })

  it('never covers what is newer with an older read', async () => {
    const { reads, read } = readsByHand()
    const shown: string[] = []
    const refresh = showLatest(read, async (next) => void shown.push(next))
    const calls = [refresh(), refresh()]

    reads[1]?.resolve('new')
    await calls[1]
    reads[0]?.resolve('old')
    await calls[0]

    expect(shown).toEqual(['new'])
  })

  it('fails an overtaken call too when the newer read fails', async () => {
    const { reads, read } = readsByHand()
    const refresh = showLatest(read, async () => {})
    const calls = Promise.allSettled([refresh(), refresh()])

    reads[0]?.resolve('old')
    reads[1]?.reject(new Error('gone'))

    await expect(calls).resolves.toMatchObject([
      { status: 'rejected' },
      { status: 'rejected' },
    ])
  })
})
