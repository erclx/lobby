import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { buildSituation, readSituation } from './situation'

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

  it('builds a made-up project and gives back the one to open', async () => {
    const project = await buildSituation(readSituation('empty'), home)

    expect(project).toBe(path.join(home, 'alpha'))
    expect(await readdir(home)).toEqual(['alpha'])
  })
})
