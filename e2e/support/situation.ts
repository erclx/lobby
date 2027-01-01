import { existsSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Icon } from '../../src/list/icon'
import { NEW_LIST } from '../../src/list/projects'
import { patiently } from '../../src/list/store'

/** A made-up Claude Code session, in the fields the real one answers with. */
export interface MadeUpSession {
  /** Where it runs, given from the made-up home folder. */
  folder: string
  kind: 'interactive' | 'background'
  /** What a live process does. A session without one has no process. */
  status?: 'busy' | 'waiting' | 'idle'
  /** Its process. Without one, a live session gets a number nobody has. */
  pid?: number
  /** How far the task of a background session is. */
  state?: 'working' | 'blocked' | 'done' | 'failed' | 'stopped'
}

/** Made-up projects, each given from the made-up home folder. */
interface Setup {
  /** The projects there are, the first of which VS Code opens. */
  folders: readonly [string, ...string[]]
  /** The ones on the list. Without it, Lobby has never run. */
  list?: readonly string[]
  /** Groups on the list, each by its name and with its projects. */
  groups?: Readonly<
    Record<string, { isFolded?: boolean; projects: readonly string[] }>
  >
  /** Icons by project, with each image given from the made-up home folder. */
  icons?: Readonly<Record<string, Icon>>
  /** The images there are, each by its color. */
  images?: Readonly<Record<string, string>>
  /**
   * What the made-up Claude Code answers. Without it, nobody has a session.
   * `changed` answers in a way Lobby does not know, `slow` takes a while to
   * say nobody waits, and `missing` is not there.
   */
  claude?: readonly MadeUpSession[] | 'changed' | 'slow' | 'missing'
}

const ALPHA = 'repos/alpha'
const BRAVO = 'repos/bravo'
const CHARLIE = 'repos/charlie'
const DELTA = 'repos/delta'
const ECHO = 'repos/tools/echo'
const FOXTROT = 'repos/tools/foxtrot'

const ASKING: Omit<MadeUpSession, 'folder'> = {
  kind: 'interactive',
  status: 'waiting',
}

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
  waiting: {
    folders: [ALPHA, BRAVO, CHARLIE, DELTA],
    list: [ALPHA, BRAVO, CHARLIE, DELTA],
    claude: [
      { folder: ALPHA, kind: 'interactive', status: 'idle' },
      { folder: BRAVO, ...ASKING },
      { folder: BRAVO, kind: 'background', state: 'blocked' },
      { folder: BRAVO, kind: 'background', status: 'busy', state: 'working' },
      ...Array.from({ length: 11 }, () => ({ folder: CHARLIE, ...ASKING })),
      { folder: `${DELTA}/.claude/worktrees/fix`, ...ASKING },
    ],
  },
  groups: {
    folders: [ALPHA, BRAVO, CHARLIE, DELTA, ECHO, FOXTROT, 'repos/golf'],
    list: [ALPHA, BRAVO, CHARLIE, DELTA, ECHO, FOXTROT],
    groups: {
      Work: { projects: [CHARLIE, DELTA] },
      Hobby: { isFolded: true, projects: [ECHO, FOXTROT] },
      Later: { projects: [] },
    },
    claude: [
      { folder: CHARLIE, ...ASKING },
      { folder: ECHO, ...ASKING },
      { folder: FOXTROT, ...ASKING },
      { folder: FOXTROT, ...ASKING },
    ],
  },
  'counts-off': {
    folders: [ALPHA, BRAVO, CHARLIE],
    list: [ALPHA, BRAVO, CHARLIE],
    claude: 'changed',
  },
  'slow-counts': {
    folders: [ALPHA, BRAVO, CHARLIE],
    list: [ALPHA, BRAVO, CHARLIE],
    claude: 'slow',
  },
  'no-claude': {
    folders: [ALPHA, BRAVO, CHARLIE],
    list: [ALPHA, BRAVO, CHARLIE],
    claude: 'missing',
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

const IS_WINDOWS = process.platform === 'win32'

/** What a `claude` can be called, which on Windows ends in more than one way. */
const CLAUDE_NAMES = IS_WINDOWS ? ['claude.cmd', 'claude.exe'] : ['claude']

/**
 * Answers the one question Lobby asks, and fails on any other. A slow one takes
 * just less than the time after which Lobby gives up.
 */
function madeUpClaude(isSlow: boolean): string {
  if (IS_WINDOWS) {
    // Windows has no `sleep`, and its `timeout` needs somebody at the keyboard
    const wait = String.raw`%SystemRoot%\System32\ping.exe -n 5 127.0.0.1 >nul`
    return [
      '@echo off',
      'if not "%*"=="agents --json --all" exit /b 1',
      ...(isSlow ? [wait] : []),
      'type "%~dp0sessions.json"',
      '',
    ].join('\r\n')
  }
  return `#!/bin/sh
[ "$*" = "agents --json --all" ] || exit 1
${isSlow ? 'sleep 4.5\n' : ''}exec cat "$(dirname "$0")/sessions.json"
`
}

/** Bash reads the first on Linux, and the second in a terminal on macOS. */
const BASH_FILES = ['.bashrc', '.bash_profile']

/** What a VS Code needs to show a situation. */
export interface Stage {
  /** The folder it opens. */
  project: string
  /** Keeps it to the made-up home, away from the person's own list and shell. */
  env: { HOME: string; LOBBY_HOME: string; PATH: string; SHELL: string }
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

function claudeFolder(home: string): string {
  return path.join(home, 'bin')
}

/** Leaves out every folder with a `claude`, for a situation that has none. */
function withoutClaude(searched: string): string {
  return searched
    .split(path.delimiter)
    .filter((folder) =>
      CLAUDE_NAMES.every((name) => !existsSync(path.join(folder, name))),
    )
    .join(path.delimiter)
}

/** Changes what the made-up Claude Code answers from now on. */
export async function answerAsClaude(
  home: string,
  answer: readonly MadeUpSession[] | 'changed',
): Promise<void> {
  const sessions =
    answer === 'changed'
      ? { sessions: [] }
      : answer.map(({ folder, ...fields }, index) => ({
          ...fields,
          cwd: path.join(home, folder),
          startedAt: 1_767_225_600_000 + index,
          ...(fields.status && { pid: fields.pid ?? 90_000 + index }),
        }))
  const file = path.join(claudeFolder(home), 'sessions.json')
  // Swapped in one step, or a read in between would find half an answer
  await writeFile(`${file}.next`, JSON.stringify(sessions))
  await patiently(() => rename(`${file}.next`, file))
}

/** Builds a situation in the empty folder it is given, which acts as home. */
export async function buildSituation(
  name: Situation,
  home: string,
  searched = process.env.PATH ?? '',
): Promise<Stage> {
  const {
    folders,
    list,
    groups = {},
    icons = {},
    images = {},
    claude = [],
  }: Setup = SITUATIONS[name]
  const lobby = path.join(home, 'lobby')
  // First on it, the made-up one keeps the person's real sessions out
  const PATH = [
    claudeFolder(home),
    claude === 'missing' ? withoutClaude(searched) : searched,
  ].join(path.delimiter)
  await Promise.all([mkdir(lobby), mkdir(claudeFolder(home))])
  await Promise.all([
    ...BASH_FILES.map((file) =>
      // VS Code asks bash for its PATH, and the system's own files reset it
      writeFile(
        path.join(home, file),
        `${BASH_SETTINGS}export PATH='${PATH.replaceAll("'", `'\\''`)}'\n`,
      ),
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
  if (claude !== 'missing') {
    await answerAsClaude(home, claude === 'slow' ? [] : claude)
    await writeFile(
      path.join(claudeFolder(home), IS_WINDOWS ? 'claude.cmd' : 'claude'),
      madeUpClaude(claude === 'slow'),
      { mode: 0o755 },
    )
  }
  if (list) {
    const projects = list.map((folder) => {
      const icon = icons[folder]
      const group = Object.keys(groups).find((name) =>
        groups[name]?.projects.includes(folder),
      )
      return {
        path: path.join(home, folder),
        ...(group && { group }),
        ...(icon && { icon: placeIcon(icon, home) }),
      }
    })
    await writeFile(
      path.join(lobby, 'list.json'),
      JSON.stringify({
        ...NEW_LIST,
        projects,
        ...(Object.keys(groups).length > 0 && {
          groups: Object.entries(groups).map(
            ([name, { isFolded = false }]) => ({
              // Lobby makes up an id, and a name does for one nobody renamed
              id: name,
              name,
              isFolded,
            }),
          ),
        }),
      }),
    )
  }
  return {
    project: path.join(home, folders[0]),
    env: { HOME: home, LOBBY_HOME: lobby, PATH, SHELL: '/bin/bash' },
  }
}
