import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findProjects, searchFolder } from './search'

describe('the search folder', () => {
  it.each([
    ['~/repos', '/home/sam/repos'],
    ['~', '/home/sam'],
    ['/srv/code', '/srv/code'],
    ['code', '/home/sam/code'],
    ['~other', '/home/sam/~other'],
  ])('set to %s is %s', (setting, folder) => {
    // Windows puts a drive in front of these
    const home = path.resolve('/home/sam')

    expect(searchFolder(setting, home)).toBe(path.resolve(folder))
  })
})

describe('finding projects', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'lobby-search-'))
  })

  afterEach(() => rm(root, { recursive: true, force: true }))

  async function makeProjects(...names: string[]): Promise<void> {
    await Promise.all(
      names.map((name) =>
        mkdir(path.join(root, name, '.git'), { recursive: true }),
      ),
    )
  }

  async function found(): Promise<string[] | undefined> {
    const projects = await findProjects(root)
    return projects?.map((project) => path.relative(root, project))
  }

  it('looks three levels down and no further', async () => {
    await makeProjects('one', 'a/two', 'a/b/three', 'a/b/c/four')

    expect(await found()).toEqual(
      ['one', 'a/b/three', 'a/two'].map(path.normalize).toSorted(),
    )
  })

  it('stops at each project', async () => {
    await makeProjects('alpha', 'alpha/inside')

    expect(await found()).toEqual(['alpha'])
  })

  it('skips hidden folders and node_modules', async () => {
    await makeProjects('.cache/alpha', 'node_modules/bravo', 'charlie')

    expect(await found()).toEqual(['charlie'])
  })

  it('counts a folder whose .git is a file', async () => {
    await mkdir(path.join(root, 'alpha'))
    await writeFile(path.join(root, 'alpha', '.git'), 'gitdir: elsewhere')

    expect(await found()).toEqual(['alpha'])
  })

  it('follows no links, which can lead round in a circle', async () => {
    await makeProjects('alpha')
    await symlink(root, path.join(root, 'again'))

    expect(await found()).toEqual(['alpha'])
  })

  it('tells an empty folder from one that does not exist', async () => {
    expect(await findProjects(root)).toEqual([])
    expect(await findProjects(path.join(root, 'nowhere'))).toBeUndefined()
  })
})
