import { mkdir } from 'node:fs/promises'
import path from 'node:path'

/**
 * What the list shows, by name. Each builds its made-up projects in the folder
 * it is given, and returns the one VS Code opens.
 */
const SITUATIONS = {
  empty: async (home: string): Promise<string> => {
    const project = path.join(home, 'alpha')
    await mkdir(project)
    return project
  },
} as const

export type Situation = keyof typeof SITUATIONS

export const SITUATION_NAMES: readonly string[] = Object.keys(SITUATIONS)

function isSituation(name: string): name is Situation {
  return Object.hasOwn(SITUATIONS, name)
}

/** Checks a name somebody typed, and names the ones that work when it is wrong. */
export function readSituation(name: string): Situation {
  if (isSituation(name)) return name
  throw new Error(
    `There is no situation called ${name}. Try one of: ${SITUATION_NAMES.join(', ')}.`,
  )
}

export function buildSituation(name: Situation, home: string): Promise<string> {
  return SITUATIONS[name](home)
}
