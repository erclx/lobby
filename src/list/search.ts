import type { Dirent } from 'node:fs'
import { readdir } from 'node:fs/promises'
import path from 'node:path'

const LEVELS = 3

/** The folder a person named in the settings, where `~` is their home. */
export function searchFolder(setting: string, home: string): string {
  return path.resolve(home, setting.replace(/^~(?=[/\\]|$)/, home))
}

async function readFolder(folder: string): Promise<Dirent[] | undefined> {
  try {
    return await readdir(folder, { withFileTypes: true })
  } catch {
    return undefined
  }
}

async function findIn(
  folder: string,
  entries: readonly Dirent[],
  levels: number,
): Promise<string[]> {
  const inside = await Promise.all(
    entries
      .filter(
        (entry) =>
          entry.isDirectory() &&
          !entry.name.startsWith('.') &&
          entry.name !== 'node_modules',
      )
      .map(async ({ name }) => {
        const child = path.join(folder, name)
        const found = (await readFolder(child)) ?? []
        if (found.some((entry) => entry.name === '.git')) return [child]
        return levels > 1 ? findIn(child, found, levels - 1) : []
      }),
  )
  return inside.flat()
}

/**
 * Every folder holding a `.git`, up to three levels down and sorted by path.
 * Returns nothing when the folder cannot be read, and an empty list when it
 * holds no project.
 */
export async function findProjects(
  folder: string,
): Promise<string[] | undefined> {
  const entries = await readFolder(folder)
  if (!entries) return undefined
  return (await findIn(folder, entries, LEVELS)).toSorted()
}
