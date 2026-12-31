import { watch } from 'node:fs'

/** Soon enough to seem at once, and seldom enough to cost nothing. */
const LOOK_MS = 1_000

export interface Watched {
  folder: string
  /** Whether a change to what has this name in the folder matters. */
  isOurs(name: string): boolean
  /**
   * Describes what is there now, in words that differ after any change that
   * matters. It never fails. A folder's own time is not enough, since two
   * changes in a row can carry the same one.
   */
  look(): Promise<string>
}

/**
 * Calls back after a change in a folder. Returns how to stop. Linux gives each
 * person a set number of watchers and refuses the next one, so this looks for
 * itself then. A folder that takes a watcher and sends no events goes unnoticed.
 */
export function watchFolder(
  { folder, isOurs, look }: Watched,
  heard: () => void,
): () => void {
  let isStopped = false
  let stop: () => void

  function keepLooking(): void {
    let last = look()
    const timer = setInterval(async () => {
      const before = last
      const now = look()
      last = now
      if ((await before) !== (await now) && !isStopped) heard()
    }, LOOK_MS)
    stop = () => clearInterval(timer)
  }

  try {
    const watcher = watch(folder, (_event, name) => {
      if (name === null || isOurs(name)) heard()
    })
    stop = () => watcher.close()
    watcher.on('error', () => {
      watcher.close()
      if (isStopped) return
      keepLooking()
      // A change around the failure can have gone unheard
      heard()
    })
  } catch {
    keepLooking()
  }

  return () => {
    isStopped = true
    stop()
  }
}
