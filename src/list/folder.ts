import { realpathSync } from 'node:fs'
import { stat } from 'node:fs/promises'

/** Follows links to the folder itself. A missing folder keeps its own path. */
export function realFolder(folder: string): string {
  try {
    return realpathSync(folder)
  } catch {
    return folder
  }
}

/** Whether a folder is missing, rather than there and out of reach. */
export async function isGone(folder: string): Promise<boolean> {
  try {
    return !(await stat(folder)).isDirectory()
  } catch (error) {
    if (!(error instanceof Error && 'code' in error)) throw error
    return error.code === 'ENOENT' || error.code === 'ENOTDIR'
  }
}
