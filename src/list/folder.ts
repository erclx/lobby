import { realpathSync, type Stats } from 'node:fs'
import { stat } from 'node:fs/promises'

/**
 * Follows links to the folder itself, spelled the way the disk has it, since
 * Windows takes `c:\` and `C:\` for one. A missing folder keeps its own path.
 */
export function realFolder(folder: string): string {
  try {
    return realpathSync.native(folder)
  } catch {
    return folder
  }
}

async function isMissing(
  target: string,
  isRight: (found: Stats) => boolean,
): Promise<boolean> {
  try {
    return !isRight(await stat(target))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error)) throw error
    return error.code === 'ENOENT' || error.code === 'ENOTDIR'
  }
}

/** Whether a folder is missing, rather than there and out of reach. */
export function isGone(folder: string): Promise<boolean> {
  return isMissing(folder, (found) => found.isDirectory())
}

/** Whether a file is missing, rather than there and out of reach. */
export function isFileGone(file: string): Promise<boolean> {
  return isMissing(file, (found) => found.isFile())
}
