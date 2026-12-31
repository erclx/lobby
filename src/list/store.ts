import { randomUUID } from 'node:crypto'
import {
  access,
  link,
  mkdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { uptime } from 'node:os'
import path from 'node:path'
import {
  setImmediate as nextTurn,
  setTimeout as pause,
} from 'node:timers/promises'

import {
  type Answer,
  isProject,
  isProjectList,
  LIST_VERSION,
  NEW_LIST,
  type ProjectList,
} from './projects'
import { watchFolder } from './watch'

const LIST_FILE = 'list.json'
const LOCK_FILE = 'list.lock'

const IS_WINDOWS = process.platform === 'win32'

/** What Windows answers while another program has a file open. */
const HELD: readonly unknown[] = ['EPERM', 'EACCES', 'EBUSY']

/** Long enough for a virus scanner, and short enough to wait for a save. */
const HELD_MS = 1_000

/**
 * For the last step of a save, which several windows reading in turn can hold
 * up for longer. It has to stay well inside the wait for a lock.
 */
const SWAP_MS = 5_000

/** How long to try without a pause, which on Windows takes 15 ms or more. */
const EAGER_MS = 100

/** How often to try to remove a lock that somebody else keeps open. */
const RELEASE_MS = 250

/** Looks before a list counts as missing, since Windows can hide a new one. */
const LOOKS = IS_WINDOWS ? 5 : 1

export const NEWER_LIST =
  'A newer Lobby saved this list. Update Lobby to change it.'

/** Why the list could not be read or saved, with words for the person. */
export class ListError extends Error {
  constructor(
    readonly code: 'unreadable' | 'newer' | 'busy' | 'unwritable',
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'ListError'
  }
}

export interface SavedList {
  list: ProjectList
  /** Saved by a newer Lobby, so this one shows it and never changes it. */
  isNewer: boolean
}

export interface Store {
  /** The full path of the list file. */
  readonly file: string
  read(): Promise<SavedList>
  /** Makes an empty list when there is none, and says whether it did. */
  start(): Promise<boolean>
  /** Runs one rule on the list as it is on disk now, and saves its answer. */
  change(
    rule: (list: ProjectList) => Answer,
  ): Promise<{ changed: boolean; says: string }>
  /** Calls back after any program saves. Returns how to stop. */
  watch(heard: () => void): () => void
}

/** The folder holding the list, which `LOBBY_HOME` moves for a test copy. */
export function listFolder(env: NodeJS.ProcessEnv, home: string): string {
  return (
    env.LOBBY_HOME ||
    path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'lobby')
  )
}

export function codeOf(error: unknown): unknown {
  return error instanceof Error && 'code' in error ? error.code : undefined
}

function isHeld(error: unknown): boolean {
  return IS_WINDOWS && HELD.includes(codeOf(error))
}

/**
 * Tries again for a while when another program holds the file. Linux and macOS
 * let a file be replaced or removed while somebody reads it, and Windows does
 * not. Another window is done in a moment, and a virus scanner takes longer.
 */
export async function patiently<T>(
  work: () => Promise<T>,
  patience: number = HELD_MS,
): Promise<T> {
  const start = performance.now()
  for (;;) {
    const waited = performance.now() - start
    try {
      return await work()
    } catch (error) {
      if (!isHeld(error) || waited > patience) throw error
    }
    await (waited < EAGER_MS ? nextTurn() : pause(1 + Math.random() * 9))
  }
}

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch (error) {
    return codeOf(error) !== 'ESRCH'
  }
}

/**
 * The lock's text when its owner is gone, and nothing while it is held. A
 * restart hands old process numbers to new programs, so a lock from before it
 * is dead whatever its number says.
 */
async function readDeadLock(lock: string): Promise<string | undefined> {
  try {
    const [text, { mtimeMs }] = await Promise.all([
      readFile(lock, 'utf8'),
      stat(lock),
    ])
    const startedAt = Date.now() - uptime() * 1000
    if (mtimeMs < startedAt) return text
    const pid = Number.parseInt(text, 10)
    return pid > 0 && !isRunning(pid) ? text : undefined
  } catch (error) {
    if (codeOf(error) === 'ENOENT' || isHeld(error)) return undefined
    throw error
  }
}

/** Removes a lock this program took, until it is gone or somebody else's. */
async function keepReleasing(lock: string, own: string): Promise<void> {
  for (;;) {
    // A program that ends leaves a dead lock, so this need not keep it running
    await pause(RELEASE_MS, undefined, { ref: false })
    try {
      if ((await readFile(lock, 'utf8')) === own) await rm(lock)
      return
    } catch (error) {
      if (!isHeld(error)) return
    }
  }
}

/**
 * Gives back a lock this program took. One that somebody else keeps open goes
 * later, since the save is done and a lock left behind would stop the next.
 */
async function release(lock: string, own: string): Promise<void> {
  try {
    await patiently(() => rm(lock, { force: true }))
  } catch (error) {
    if (!isHeld(error)) throw error
    void keepReleasing(lock, own)
  }
}

/**
 * Takes the lock, or says it is held. Only the holder of `<lock>.next` may
 * replace a dead lock, and it looks again first, so a slow program never
 * removes the lock a faster one just took.
 */
async function tryLock(
  lock: string,
  claim: string,
  own: string,
): Promise<boolean> {
  try {
    await link(claim, lock)
    return true
  } catch (error) {
    // A removed lock stays in the way on Windows until its last reader is done
    if (isHeld(error)) return false
    if (codeOf(error) !== 'EEXIST') throw error
  }
  const dead = await readDeadLock(lock)
  if (dead === undefined) return false
  const next = `${lock}.next`
  if (!(await tryLock(next, claim, own))) return false
  if ((await readDeadLock(lock)) === dead) {
    try {
      await patiently(() => rename(next, lock))
      return true
    } catch (error) {
      await release(next, own)
      throw error
    }
  }
  await release(next, own)
  return false
}

export function createStore(
  folder: string,
  { patience = 10_000 }: { patience?: number } = {},
): Store {
  const file = path.join(folder, LIST_FILE)
  const lock = path.join(folder, LOCK_FILE)

  async function readText(looks = LOOKS): Promise<string | undefined> {
    try {
      return await patiently(() => readFile(file, 'utf8'))
    } catch (error) {
      if (codeOf(error) !== 'ENOENT') throw error
    }
    if (looks <= 1) return undefined
    await pause(5)
    return readText(looks - 1)
  }

  async function read(): Promise<SavedList> {
    let value: unknown
    try {
      const text = await readText()
      if (text === undefined) return { list: NEW_LIST, isNewer: false }
      value = JSON.parse(text)
    } catch (error) {
      throw new ListError('unreadable', `Lobby cannot read ${file}.`, {
        cause: error,
      })
    }
    if (isNewerList(value)) {
      const projects = Array.isArray(value.projects) ? value.projects : []
      return {
        list: { ...value, projects: projects.filter(isProject), undo: [] },
        isNewer: true,
      }
    }
    if (isProjectList(value)) return { list: value, isNewer: false }
    throw new ListError('unreadable', `Lobby cannot read ${file}.`)
  }

  async function waitForLock(claim: string, own: string): Promise<void> {
    const end = performance.now() + patience
    while (!(await tryLock(lock, claim, own))) {
      if (performance.now() > end) {
        throw new ListError(
          'busy',
          `Another program is saving the list. If none is, delete ${lock}.`,
        )
      }
      await pause(1 + Math.random() * 4)
    }
  }

  async function whileLocked<T>(work: () => Promise<T>): Promise<T> {
    const id = randomUUID()
    const claim = `${lock}.${id}`
    const own = `${process.pid} ${id}`
    try {
      await mkdir(folder, { recursive: true })
      await writeFile(claim, own)
      try {
        await waitForLock(claim, own)
      } finally {
        // One left behind does no harm, and failing here would keep the lock
        await patiently(() => rm(claim, { force: true })).catch(() => {})
      }
      try {
        return await work()
      } finally {
        await release(lock, own)
      }
    } catch (error) {
      if (codeOf(error) === undefined || error instanceof ListError) throw error
      throw new ListError('unwritable', `Lobby cannot save ${file}.`, {
        cause: error,
      })
    }
  }

  /** Call it with the lock held, since every save uses the same second file. */
  async function write(list: ProjectList): Promise<void> {
    const next = `${file}.next`
    const text = `${JSON.stringify(list, null, 2)}\n`
    await patiently(() => writeFile(next, text, { flush: true }))
    await patiently(() => rename(next, file), SWAP_MS)
  }

  async function exists(): Promise<boolean> {
    try {
      await patiently(() => access(file))
      return true
    } catch (error) {
      if (codeOf(error) === 'ENOENT') return false
      throw error
    }
  }

  /** A save is always another file, and an editor can write into this one. */
  async function look(): Promise<string> {
    try {
      const { ino, mtimeMs, size } = await stat(file)
      return `${ino} ${mtimeMs} ${size}`
    } catch {
      return 'missing'
    }
  }

  return {
    file,
    read,

    async start() {
      if (await exists()) return false
      return whileLocked(async () => {
        if (await exists()) return false
        await write(NEW_LIST)
        return true
      })
    },

    change: (rule) =>
      whileLocked(async () => {
        const { list, isNewer } = await read()
        if (isNewer) {
          throw new ListError('newer', NEWER_LIST)
        }
        const answer = rule(list)
        const changed = answer.list !== list
        if (changed) await write(answer.list)
        return { changed, says: answer.says }
      }),

    watch: (heard) =>
      watchFolder(
        { folder, isOurs: (name) => name === LIST_FILE, look },
        heard,
      ),
  }
}

function isNewerList(
  value: unknown,
): value is { version: number } & Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    typeof value.version === 'number' &&
    value.version > LIST_VERSION
  )
}
