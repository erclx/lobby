/**
 * Returns a function that reads something and shows it, for reads that can
 * overtake each other. An older one never covers a newer one, and every call
 * settles once what shows is at least as new as that call.
 */
export function showLatest<T>(
  read: () => Promise<T>,
  show: (next: T) => Promise<void>,
): () => Promise<void> {
  let reads = 0
  let latest: Promise<void> = Promise.resolve()

  async function readAndShow(mine: number): Promise<void> {
    const next = await read()
    if (mine !== reads) return latest
    await show(next)
  }

  return () => {
    reads += 1
    latest = readAndShow(reads)
    return latest
  }
}
