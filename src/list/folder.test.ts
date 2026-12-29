import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { isGone, realFolder } from './folder'

/** Windows and macOS find a folder whatever its capitals, and Linux does not. */
const ignoresCapitals = existsSync(import.meta.filename.toUpperCase())

describe('a project folder', () => {
  let root: string

  beforeEach(async () => {
    root = await realpath(await mkdtemp(path.join(tmpdir(), 'lobby-folder-')))
    await mkdir(path.join(root, 'alpha'))
  })

  afterEach(() => rm(root, { recursive: true, force: true }))

  it('is the same one through a link', async () => {
    await symlink(path.join(root, 'alpha'), path.join(root, 'link'))

    expect(realFolder(path.join(root, 'link'))).toBe(path.join(root, 'alpha'))
  })

  it.skipIf(!ignoresCapitals).each([
    ['capitals', (folder: string) => folder.toUpperCase()],
    ['small letters', (folder: string) => folder.toLowerCase()],
  ])('is the same one written in %s', (_name, rewrite) => {
    const alpha = path.join(root, 'alpha')

    expect(realFolder(rewrite(alpha))).toBe(alpha)
  })

  it('keeps its own path when it is gone', () => {
    expect(realFolder(path.join(root, 'bravo'))).toBe(path.join(root, 'bravo'))
  })

  it('is gone only when nothing is there', async () => {
    expect(await isGone(path.join(root, 'alpha'))).toBe(false)
    expect(await isGone(path.join(root, 'bravo'))).toBe(true)
  })
})
