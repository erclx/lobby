import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Session } from '../claude/sessions'
import { countWaiting, isSame, nextWaiting, totalOf, waitingIn } from './counts'

describe('counting who waits', () => {
  let root: string

  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'lobby-counts-')))
  })

  // Windows holds a file for a moment after the program that had it ends
  afterEach(() =>
    rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  )

  async function makeFolders(...names: readonly string[]): Promise<void> {
    await Promise.all(
      names.map((name) => mkdir(path.join(root, name), { recursive: true })),
    )
  }

  function git(folder: string, ...args: readonly string[]): void {
    execFileSync(
      'git',
      ['-c', 'user.name=Sam', '-c', 'user.email=sam@example.com', ...args],
      {
        cwd: path.join(root, folder),
        // A hook that runs the tests points git at the repository it runs in
        env: Object.fromEntries(
          Object.entries(process.env).filter(([name]) => !/^GIT_/.test(name)),
        ),
        stdio: 'pipe',
      },
    )
  }

  async function makeRepository(folder: string): Promise<void> {
    await makeFolders(folder)
    git(folder, 'init')
    git(folder, 'commit', '--allow-empty', '--no-verify', '-m', 'first')
  }

  function waitingIn(folder: string): Session {
    return {
      folder: path.join(root, folder),
      isWaiting: true,
      isWorking: false,
    }
  }

  /** Counts, with every folder given from the test's own root. */
  async function count(
    sessions: readonly Session[],
    projects: readonly string[],
  ): Promise<Record<string, number>> {
    const counts = await countWaiting(
      sessions,
      projects.map((name) => path.join(root, name)),
    )
    return Object.fromEntries(
      [...counts].map(([real, waiting]) => [
        path.relative(root, real).replaceAll(path.sep, '/'),
        waiting,
      ]),
    )
  }

  it('adds up the sessions of each project, in folders below it too', async () => {
    const sessions = [
      waitingIn('alpha'),
      waitingIn('alpha/docs'),
      waitingIn('bravo'),
      { ...waitingIn('bravo'), isWaiting: false },
    ]

    expect(await count(sessions, ['alpha', 'bravo', 'charlie'])).toEqual({
      alpha: 2,
      bravo: 1,
    })
  })

  it('leaves out a session in no project, one with a similar name included', async () => {
    const sessions = [waitingIn('alpha-old'), waitingIn('elsewhere')]

    expect(await count(sessions, ['alpha'])).toEqual({})
  })

  it('gives a session to the inner of two projects', async () => {
    expect(
      await count([waitingIn('outer/inner/src')], ['outer', 'outer/inner']),
    ).toEqual({ 'outer/inner': 1 })
  })

  it('follows a link to the project', async () => {
    await makeFolders('alpha')
    await symlink(path.join(root, 'alpha'), path.join(root, 'link'))

    expect(await count([waitingIn('link')], ['alpha'])).toEqual({ alpha: 1 })
  })

  it.each([
    ['inside its project', 'alpha/.claude/worktrees/fix'],
    ['outside its project', 'elsewhere/fix'],
    ['inside another project', 'bravo/fix'],
  ])('counts a worktree %s toward its main project', async (_, worktree) => {
    await makeRepository('alpha')
    await makeFolders('bravo')
    git('alpha', 'worktree', 'add', path.join(root, worktree))
    await makeFolders(`${worktree}/src`)

    expect(
      await count([waitingIn(`${worktree}/src`)], ['alpha', 'bravo']),
    ).toEqual({ alpha: 1 })
  })

  it('counts a worktree that is on the list as itself', async () => {
    await makeRepository('alpha')
    git('alpha', 'worktree', 'add', path.join(root, 'fix'))

    expect(await count([waitingIn('fix')], ['alpha', 'fix'])).toEqual({
      fix: 1,
    })
  })

  it('finds the same project inside a worktree of the repository around it', async () => {
    await makeRepository('mono')
    await makeFolders('mono/app')
    git('mono', 'worktree', 'add', path.join(root, 'fix'))
    await makeFolders('fix/app')

    expect(await count([waitingIn('fix/app')], ['mono', 'mono/app'])).toEqual({
      'mono/app': 1,
    })
  })

  it('counts a worktree somebody has deleted toward the project around it', async () => {
    await makeRepository('alpha')

    expect(
      await count([waitingIn('alpha/.claude/worktrees/gone')], ['alpha']),
    ).toEqual({ alpha: 1 })
  })
})

describe('the number of a group', () => {
  it('adds up its own projects, and counts two rows of one folder once', () => {
    const counts = new Map([
      ['/alpha', 2],
      ['/bravo', 3],
      ['/charlie', 4],
    ])
    const rows = ['/alpha', '/bravo', '/alpha', '/delta'].map((real) => ({
      real,
    }))

    expect(waitingIn(counts, rows)).toBe(5)
  })
})

describe('the total', () => {
  it('adds every project up', () => {
    expect(
      totalOf(
        new Map([
          ['/alpha', 2],
          ['/bravo', 1],
        ]),
      ),
    ).toBe(3)
  })
})

describe('telling two counts apart', () => {
  const one = new Map([['/alpha', 1]])

  it.each([
    ['the same numbers', new Map([['/alpha', 1]]), true],
    ['another number', new Map([['/alpha', 2]]), false],
    ['another project', new Map([['/bravo', 1]]), false],
    ['nobody left', new Map<string, number>(), false],
  ])('knows %s', (_, other, same) => {
    expect(isSame(one, other)).toBe(same)
  })
})

describe('the next one that waits', () => {
  const rows = ['alpha', 'bravo', 'charlie', 'delta'].map((real) => ({
    real,
    isGone: false,
  }))

  function next(
    here: string | undefined,
    waiting: readonly string[],
    gone: readonly string[] = [],
  ): string | undefined {
    return nextWaiting(
      rows.map(({ real }) => ({ real, isGone: gone.includes(real) })),
      new Map(waiting.map((real) => [real, 1])),
      (real) => real === here,
    )?.real
  }

  it.each([
    [
      'comes after the one you are in',
      'bravo',
      ['alpha', 'charlie'],
      'charlie',
    ],
    ['starts over at the top', 'charlie', ['alpha', 'charlie'], 'alpha'],
    ['is the first one outside a project', undefined, ['bravo'], 'bravo'],
    ['is nobody when only you wait', 'bravo', ['bravo'], undefined],
    ['is nobody when nobody waits', 'bravo', [], undefined],
  ])('%s', (_, here, waiting, expected) => {
    expect(next(here, waiting)).toBe(expected)
  })

  it('leaves a project whose folder is gone for last', () => {
    expect(next('alpha', ['bravo', 'delta'], ['bravo'])).toBe('delta')
    expect(next('alpha', ['bravo'], ['bravo'])).toBe('bravo')
  })
})
