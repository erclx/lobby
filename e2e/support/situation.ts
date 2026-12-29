import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { NEW_LIST } from '../../src/list/projects'

/** Made-up projects, each given from the made-up home folder. */
interface Setup {
  /** The projects there are, the first of which VS Code opens. */
  folders: readonly [string, ...string[]]
  /** The ones on the list. Without it, Lobby has never run. */
  list?: readonly string[]
}

const ALPHA = 'repos/alpha'
const BRAVO = 'repos/bravo'
const CHARLIE = 'repos/charlie'
const ECHO = 'repos/tools/echo'

/** What the list shows, by name. */
const SITUATIONS = {
  empty: { folders: [ALPHA, BRAVO, ECHO], list: [] },
  'first-run': { folders: [ALPHA, BRAVO, ECHO] },
  projects: {
    folders: [ALPHA, BRAVO, CHARLIE, ECHO],
    list: [ALPHA, BRAVO, CHARLIE],
  },
  'folder-missing': {
    folders: [ALPHA, CHARLIE, ECHO],
    list: [ALPHA, BRAVO, CHARLIE],
  },
  'same-name': {
    folders: [ALPHA, 'repos/work/web', 'repos/play/web'],
    list: [ALPHA, 'repos/work/web', 'repos/play/web'],
  },
  'not-listed': {
    folders: [ECHO, ALPHA, BRAVO],
    list: [ALPHA, BRAVO],
  },
} as const satisfies Record<string, Setup>

export type Situation = keyof typeof SITUATIONS

export const SITUATION_NAMES: readonly string[] = Object.keys(SITUATIONS)

/**
 * Bash's own prompt names the person and their computer, and a terminal can be
 * filmed. A history would be written while the made-up home is being removed.
 */
const BASH_SETTINGS = `PS1='$ '
unset HISTFILE
`

/** Bash reads the first on Linux, and the second in a terminal on macOS. */
const BASH_FILES = ['.bashrc', '.bash_profile']

/** What a VS Code needs to show a situation. */
export interface Stage {
  /** The folder it opens. */
  project: string
  /** Keeps it to the made-up home, away from the person's own list and shell. */
  env: { HOME: string; LOBBY_HOME: string; SHELL: string }
}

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

/** Builds a situation in the empty folder it is given, which acts as home. */
export async function buildSituation(
  name: Situation,
  home: string,
): Promise<Stage> {
  const { folders, list }: Setup = SITUATIONS[name]
  const lobby = path.join(home, 'lobby')
  await Promise.all([
    mkdir(lobby),
    ...BASH_FILES.map((file) =>
      writeFile(path.join(home, file), BASH_SETTINGS),
    ),
    ...folders.map((folder) =>
      mkdir(path.join(home, folder, '.git'), { recursive: true }),
    ),
  ])
  if (list) {
    const projects = list.map((folder) => ({ path: path.join(home, folder) }))
    await writeFile(
      path.join(lobby, 'list.json'),
      JSON.stringify({ ...NEW_LIST, projects }),
    )
  }
  return {
    project: path.join(home, folders[0]),
    env: { HOME: home, LOBBY_HOME: lobby, SHELL: '/bin/bash' },
  }
}
