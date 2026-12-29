import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import tasks from '../../.vscode/tasks.json'
import { buildSituation, readSituation, SITUATION_NAMES } from './situation'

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

  it('builds a made-up project and gives back the one to open', async () => {
    const project = await buildSituation(readSituation('empty'), home)

    expect(project).toBe(path.join(home, 'alpha'))
    expect(await readdir(home)).toEqual(['alpha'])
  })
})
