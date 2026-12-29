import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Icon } from '../../src/list/icon'
import { NEW_LIST } from '../../src/list/projects'

/** Made-up projects, each given from the made-up home folder. */
interface Setup {
  /** The projects there are, the first of which VS Code opens. */
  folders: readonly [string, ...string[]]
  /** The ones on the list. Without it, Lobby has never run. */
  list?: readonly string[]
  /** Icons by project, with each image given from the made-up home folder. */
  icons?: Readonly<Record<string, Icon>>
  /** The images there are, each by its color. */
  images?: Readonly<Record<string, string>>
}

const ALPHA = 'repos/alpha'
const BRAVO = 'repos/bravo'
const CHARLIE = 'repos/charlie'
const DELTA = 'repos/delta'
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
  icons: {
    folders: [ALPHA, BRAVO, CHARLIE, DELTA],
    list: [ALPHA, BRAVO, CHARLIE, DELTA, ECHO],
    icons: {
      [ALPHA]: { name: 'rocket', color: 'blue' },
      [BRAVO]: { dark: 'pictures/sun.svg', light: 'pictures/moon.svg' },
      [DELTA]: { dark: 'pictures/gone.svg', light: 'pictures/gone.svg' },
      [ECHO]: { name: 'heart', color: 'red' },
    },
    images: {
      'pictures/sun.svg': 'turquoise',
      'pictures/moon.svg': 'navy',
    },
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

/** A round image, plain enough to tell apart by its color alone. */
function drawImage(color: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="${color}"/></svg>`
}

function placeIcon(icon: Icon, home: string): Icon {
  if ('name' in icon) return icon
  return {
    dark: path.join(home, icon.dark),
    light: path.join(home, icon.light),
  }
}

/** Builds a situation in the empty folder it is given, which acts as home. */
export async function buildSituation(
  name: Situation,
  home: string,
): Promise<Stage> {
  const { folders, list, icons = {}, images = {} }: Setup = SITUATIONS[name]
  const lobby = path.join(home, 'lobby')
  await Promise.all([
    mkdir(lobby),
    ...BASH_FILES.map((file) =>
      writeFile(path.join(home, file), BASH_SETTINGS),
    ),
    ...folders.map((folder) =>
      mkdir(path.join(home, folder, '.git'), { recursive: true }),
    ),
    ...Object.entries(images).map(async ([name, color]) => {
      const file = path.join(home, name)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, drawImage(color))
    }),
  ])
  if (list) {
    const projects = list.map((folder) => {
      const icon = icons[folder]
      return {
        path: path.join(home, folder),
        ...(icon && { icon: placeIcon(icon, home) }),
      }
    })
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
