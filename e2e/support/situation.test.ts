import { spawnSync } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import tasks from '../../.vscode/tasks.json'
import { arrange } from '../../src/list/groups'
import { createStore, listFolder } from '../../src/list/store'
import {
  answerAsClaude,
  buildSituation,
  readSituation,
  SITUATION_NAMES,
} from './situation'

describe('situation', () => {
  let home: string

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'lobby-situation-'))
  })

  afterEach(() => rm(home, { recursive: true, force: true }))

  it('refuses an unknown name and lists the ones that work', () => {
    expect(() => readSituation('nope')).toThrow(/nope.*empty/)
  })

  it('refuses a name every object carries', () => {
    expect(() => readSituation('constructor')).toThrow(/constructor/)
  })

  it('offers every name in the VS Code task', () => {
    const picker = tasks.inputs.find(({ id }) => id === 'situation')

    expect(picker?.options).toEqual(SITUATION_NAMES)
  })

  it('opens a project that is there', async () => {
    const { project } = await buildSituation('not-listed', home)

    expect(project).toBe(path.join(home, 'repos/tools/echo'))
    expect(await readdir(project)).toEqual(['.git'])
  })

  it('leaves the real list alone', async () => {
    const { env } = await buildSituation('projects', home)

    const folder = listFolder(
      { XDG_CONFIG_HOME: '/home/sam/.config', ...env },
      '/home/sam',
    )
    const { list } = await createStore(folder).read()

    expect(folder).toBe(path.join(home, 'lobby'))
    expect(list.projects).toEqual([
      { path: path.join(home, 'repos/alpha') },
      { path: path.join(home, 'repos/bravo') },
      { path: path.join(home, 'repos/charlie') },
    ])
  })

  it('gives projects icons, with an image and a folder that are missing', async () => {
    const { env } = await buildSituation('icons', home)

    const { list } = await createStore(env.LOBBY_HOME).read()

    expect(list.projects.map(({ icon }) => icon)).toEqual([
      { name: 'rocket', color: 'blue' },
      {
        dark: path.join(home, 'pictures/sun.svg'),
        light: path.join(home, 'pictures/moon.svg'),
      },
      undefined,
      {
        dark: path.join(home, 'pictures/gone.svg'),
        light: path.join(home, 'pictures/gone.svg'),
      },
      { name: 'heart', color: 'red' },
    ])
    expect(await readdir(path.join(home, 'repos'))).not.toContain('tools')
    expect(await readdir(path.join(home, 'pictures'))).toEqual([
      'moon.svg',
      'sun.svg',
    ])
  })

  it('puts projects in groups, with one folded and one empty', async () => {
    const { env } = await buildSituation('groups', home)

    const { loose, groups } = arrange(
      (await createStore(env.LOBBY_HOME).read()).list,
    )

    expect(loose).toHaveLength(2)
    expect(
      groups.map(({ group, projects }) => [
        group.name,
        group.isFolded,
        projects.length,
      ]),
    ).toEqual([
      ['Work', false, 2],
      ['Hobby', true, 2],
      ['Later', false, 0],
    ])
  })

  it('leaves out the folder of a missing project', async () => {
    await buildSituation('folder-missing', home)

    expect(await readdir(path.join(home, 'repos'))).not.toContain('bravo')
  })

  // Nobody films a terminal on Windows, which has no Bash of its own
  it.skipIf(process.platform === 'win32').each([
    ['a terminal on Linux', '-i', 'exit'],
    ['a terminal on macOS', '-il', 'logout'],
  ])('names nobody in %s, and keeps no history', async (_, flags, farewell) => {
    const { env } = await buildSituation('empty', home)

    const { stderr } = spawnSync(env.SHELL, [flags], {
      env: { ...process.env, ...env },
      input: 'true\n',
      encoding: 'utf8',
    })

    // Bash on macOS prints every prompt on one line, and on Linux one a line
    expect(stderr.trimEnd().split('\n').at(-1)).toMatch(
      new RegExp(`^(\\$ )+${farewell}$`),
    )
    expect(await readdir(home)).not.toContain('.bash_history')
  })

  // The window tests cover it on Windows, which has no Bash of its own
  describe.skipIf(process.platform === 'win32')('claude', () => {
    /** Runs `claude` the way a login shell in the situation finds it. */
    function askClaude(env: Record<string, string>) {
      const { stdout } = spawnSync(
        env.SHELL ?? '',
        ['-ilc', 'echo ASKED; command -v claude && claude agents --json --all'],
        { env: { ...process.env, ...env }, encoding: 'utf8' },
      )
      // Ubuntu greets a login shell first, once per home folder
      return stdout.split('ASKED\n')[1]
    }

    /** A folder holding a `claude` that would answer with real sessions. */
    async function placeRealClaude(): Promise<string> {
      const folder = path.join(home, 'real')
      await mkdir(folder)
      await writeFile(path.join(folder, 'claude'), '#!/bin/sh\necho real\n', {
        mode: 0o755,
      })
      return [folder, process.env.PATH].join(path.delimiter)
    }

    it('answers with nobody unless a situation says otherwise', async () => {
      const { env } = await buildSituation(
        'projects',
        home,
        await placeRealClaude(),
      )

      expect(askClaude(env)).toBe(`${path.join(home, 'bin/claude')}\n[]`)
    })

    it('answers with sessions that wait, in the fields of the real one', async () => {
      const { env } = await buildSituation('waiting', home)

      const answer = askClaude(env)?.split('\n')[1] ?? ''

      expect(JSON.parse(answer)).toContainEqual({
        cwd: path.join(home, 'repos/bravo'),
        kind: 'background',
        state: 'blocked',
        startedAt: expect.any(Number),
      })
    })

    it('answers with the process number a test sets', async () => {
      const { env } = await buildSituation('projects', home)
      await answerAsClaude(home, [
        { folder: 'repos/bravo', kind: 'interactive', status: 'busy', pid: 61 },
      ])

      const answer = askClaude(env)?.split('\n')[1] ?? ''

      expect(JSON.parse(answer)).toMatchObject([{ status: 'busy', pid: 61 }])
    })

    it('answers with a real one beside the programs it needs', async () => {
      const shared = path.join(home, 'shared')
      await mkdir(shared)
      await Promise.all(
        ['/bin/cat', '/usr/bin/dirname'].map((program) =>
          symlink(program, path.join(shared, path.basename(program))),
        ),
      )
      await writeFile(path.join(shared, 'claude'), '#!/bin/sh\necho real\n', {
        mode: 0o755,
      })

      const { env } = await buildSituation('projects', home, shared)

      expect(askClaude(env)).toBe(`${path.join(home, 'bin/claude')}\n[]`)
    })

    it('is nowhere to be found when it is missing', async () => {
      const { env } = await buildSituation(
        'no-claude',
        home,
        await placeRealClaude(),
      )

      expect(askClaude(env)).toBe('')
    })
  })

  it('writes no list for a first run', async () => {
    const { env } = await buildSituation('first-run', home)

    expect(await readdir(env.LOBBY_HOME)).toEqual([])
  })
})
