import { type FSWatcher, mkdirSync, watch } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'

import { realFolder } from '../list/folder'
import { type Answers, askWindow, isSocketName, socketName } from './socket'

/** The question every window answers with what it has open. */
const FOLDERS = 'folders'

/** What one window has open. */
export interface OpenWindow {
  /** The projects in it, each by the path it was opened with. */
  folders: readonly string[]
  /** What VS Code has to open to get back to this window and no new one. */
  address: string
}

export interface Roster {
  /** Settles after the first look, which `watch` starts. */
  readonly ready: Promise<void>
  /** The window holding a project, given the folder its links lead to. */
  windowOf(real: string): OpenWindow | undefined
  /** Asks every window again. */
  look(): Promise<void>
  /** Calls back after what is open changed. Returns how to stop. */
  watch(heard: () => void): () => void
}

interface Known extends OpenWindow {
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
    typeof value.address === 'string'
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
  let tell = (): void => {}
  let settle = (): void => {}
  const ready = new Promise<void>((resolve) => {
    settle = resolve
  })

  function forget(name: string): void {
    if (windows.delete(name)) tell()
  }

  async function ask(name: string): Promise<void> {
    const reply = await askWindow(path.join(folder, name), FOLDERS)
    if (!reply.ok) {
      // A slow window is still there, so what it said last stands
      if (reply.code !== 'silent') forget(name)
      return
    }
    if (!isOpenWindow(reply.answer)) return forget(name)
    const { folders, address } = reply.answer
    const reals = folders.map(realFolder)
    const before = windows.get(name)
    windows.set(name, { folders, address, reals })
    if (
      before?.address !== address ||
      before.reals.join('\0') !== reals.join('\0')
    ) {
      tell()
    }
  }

  async function look(): Promise<void> {
    const names = await socketsIn(folder)
    for (const name of [...windows.keys()]) {
      if (!names.includes(name)) forget(name)
    }
    const others = names.filter((name) => name !== socketName(pid))
    await Promise.all(others.map(ask))
    settle()
  }

  return {
    ready,
    look,

    windowOf(real) {
      const holding = [...windows.values()].filter(({ reals }) =>
        reals.includes(real),
      )
      const found =
        holding.find(({ reals }) => reals.length === 1) ?? holding[0]
      return found && { folders: found.folders, address: found.address }
    },

    watch(heard) {
      tell = heard
      let watcher: FSWatcher | undefined
      try {
        mkdirSync(folder, { recursive: true, mode: 0o700 })
        watcher = watch(folder, (_event, name) => {
          if (name === null || isSocketName(name)) void look()
        })
        watcher.on('error', () => watcher?.close())
      } catch {
        // Some folders send no events, and a window coming forward looks again
      }
      void look()
      return () => {
        tell = () => {}
        watcher?.close()
      }
    },
  }
}
