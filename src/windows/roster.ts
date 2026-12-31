import { mkdirSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'

import { realFolder } from '../list/folder'
import { watchFolder } from '../list/watch'
import { LOOK_MS } from './owner'
import {
  type Answers,
  askWindow,
  GONE,
  isSocketName,
  type Reply,
  socketName,
} from './socket'

/** The question every window answers with what it has open. */
const FOLDERS = 'folders'

/** How long to leave a window that has yet to answer, doubled each time. */
const FIRST_RETRY_MS = 500
const LAST_RETRY_MS = 10_000

/** Past the time a window looks for Claude, so a slow look is no silence. */
const ANSWER_MS = LOOK_MS + 500

/** What one window has open. */
export interface OpenWindow {
  /** The projects in it, each by the path it was opened with. */
  folders: readonly string[]
  /** What VS Code has to open to get back to this window and no new one. */
  address: string
  /** What VS Code puts in its title. An older Lobby leaves it out. */
  name?: string
}

export interface Roster {
  /** Settles after the first look, which `watch` starts. */
  readonly ready: Promise<void>
  /** The window holding a project, given the folder its links lead to. */
  windowOf(real: string): OpenWindow | undefined
  /** Asks the window holding a project one thing, which can take seconds. */
  ask(real: string, question: string): Promise<Reply>
  /** Every other window that answered. */
  windows(): readonly OpenWindow[]
  /** Asks every window again. */
  look(): Promise<void>
  /** Calls back after what is open changed. Returns how to stop. */
  watch(heard: () => void): () => void
}

interface Known {
  open: OpenWindow
  /** Its folders, each where its links lead. */
  reals: readonly string[]
}

function isOpenWindow(value: unknown): value is OpenWindow {
  return (
    typeof value === 'object' &&
    value !== null &&
    'folders' in value &&
    Array.isArray(value.folders) &&
    value.folders.every((folder) => typeof folder === 'string') &&
    'address' in value &&
    typeof value.address === 'string' &&
    (!('name' in value) || typeof value.name === 'string')
  )
}

/** What this window answers, asked anew each time since folders can change. */
export function answerFolders(open: () => OpenWindow): Answers {
  return { [FOLDERS]: open }
}

async function socketsIn(folder: string): Promise<string[]> {
  try {
    return (await readdir(folder)).filter(isSocketName)
  } catch {
    // No window ever listened here, or nobody may look
    return []
  }
}

/** Knows the other windows, by asking each one over its socket. */
export function createRoster(
  folder: string,
  pid: number = process.pid,
): Roster {
  const windows = new Map<string, Known>()
  const retries = new Map<string, NodeJS.Timeout>()
  let isWatching = false
  let tell = (): void => {}
  let settle = (): void => {}
  const ready = new Promise<void>((resolve) => {
    settle = resolve
  })

  function forget(name: string): void {
    if (windows.delete(name)) tell()
  }

  /** Asks a silent window again, since nothing else says when it is free. */
  function retry(name: string, wait: number): void {
    if (!isWatching || windows.has(name) || retries.has(name)) return
    const timer = setTimeout(() => {
      retries.delete(name)
      void askFolders(name, Math.min(wait * 2, LAST_RETRY_MS))
    }, wait)
    retries.set(name, timer)
  }

  async function askFolders(
    name: string,
    wait = FIRST_RETRY_MS,
  ): Promise<void> {
    const reply = await askWindow(path.join(folder, name), FOLDERS)
    if (!reply.ok) {
      // A slow window is still there, so what it said last stands
      if (reply.code === 'silent') retry(name, wait)
      else forget(name)
      return
    }
    if (!isOpenWindow(reply.answer)) return forget(name)
    const { folders, address, name: title } = reply.answer
    const reals = folders.map(realFolder)
    const before = windows.get(name)
    const open = {
      folders,
      address,
      ...(title !== undefined && { name: title }),
    }
    windows.set(name, { open, reals })
    if (
      before?.open.address !== address ||
      before.reals.join('\0') !== reals.join('\0')
    ) {
      tell()
    }
  }

  /** The window holding a project, by the name of its socket. */
  function holding(real: string): [string, Known] | undefined {
    const found = [...windows].filter(([, { reals }]) => reals.includes(real))
    return found.find(([, { reals }]) => reals.length === 1) ?? found[0]
  }

  async function look(): Promise<void> {
    const names = await socketsIn(folder)
    for (const name of [...windows.keys()]) {
      if (!names.includes(name)) forget(name)
    }
    const others = names.filter((name) => name !== socketName(pid))
    await Promise.all(others.map((name) => askFolders(name)))
    settle()
  }

  return {
    ready,
    look,

    windowOf: (real) => holding(real)?.[1].open,

    async ask(real, question) {
      const [name] = holding(real) ?? []
      if (name === undefined) return GONE
      return askWindow(path.join(folder, name), question, ANSWER_MS)
    },

    windows: () => [...windows.values()].map(({ open }) => open),

    watch(heard) {
      tell = heard
      isWatching = true
      try {
        mkdirSync(folder, { recursive: true, mode: 0o700 })
      } catch {
        // Nobody can listen there, so there is no window to miss
      }
      const stop = watchFolder(
        {
          folder,
          isOurs: isSocketName,
          look: async () => (await socketsIn(folder)).toSorted().join(),
        },
        () => void look(),
      )
      void look()
      return () => {
        tell = () => {}
        isWatching = false
        for (const timer of retries.values()) clearTimeout(timer)
        retries.clear()
        stop()
      }
    },
  }
}
