import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { drawIcon, ICON_NAMES, iconLabel } from './icon'

const PLAIN = { icon: { name: 'window' }, missing: [] }

describe('an icon from VS Code', () => {
  it('is drawn in its color', async () => {
    expect(await drawIcon({ name: 'rocket', color: 'blue' })).toEqual({
      icon: { name: 'rocket', themeColor: 'charts.blue' },
      missing: [],
    })
  })

  it.each([
    ['no color', { name: 'rocket' }],
    ['a color a newer Lobby saved', { name: 'rocket', color: 'teal' }],
    ['a color every object carries', { name: 'rocket', color: 'toString' }],
  ])('is drawn without one for %s', async (_name, saved) => {
    expect(await drawIcon(saved)).toEqual({
      icon: { name: 'rocket' },
      missing: [],
    })
  })

  it('is offered once, 40 in all', () => {
    expect(new Set(ICON_NAMES).size).toBe(40)
    expect(ICON_NAMES).toHaveLength(40)
  })

  it('reads as words', () => {
    expect(iconLabel('mortar-board')).toBe('Mortar board')
  })
})

describe('the plain icon', () => {
  it.each([
    ['a project with none', undefined],
    ['a name a newer Lobby saved', { name: 'hovercraft' }],
    ['a form a newer Lobby saved', { emoji: 'rocket' }],
    ['a word', 'rocket'],
    ['nothing at all', null],
    ['one image without the other', { dark: '/made-up/dark.svg' }],
    ['images with no full path', { dark: 'dark.svg', light: 'light.svg' }],
  ])('is drawn for %s', async (_name, saved) => {
    expect(await drawIcon(saved)).toEqual(PLAIN)
  })
})

describe('an image', () => {
  let folder: string
  let dark: string
  let light: string

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-icon-'))
    dark = path.join(folder, 'dark.svg')
    light = path.join(folder, 'light.svg')
    await Promise.all([writeFile(dark, ''), writeFile(light, '')])
  })

  afterEach(() => rm(folder, { recursive: true, force: true }))

  it('is drawn from where it is, one for dark and one for light', async () => {
    expect(await drawIcon({ dark, light })).toEqual({
      icon: { dark, light },
      missing: [],
    })
  })

  it('gives way to the plain icon when one is missing, and names it', async () => {
    await rm(light)

    expect(await drawIcon({ dark, light })).toEqual({
      ...PLAIN,
      missing: [light],
    })
  })

  it('is named once when it serves both themes', async () => {
    await rm(dark)

    expect(await drawIcon({ dark, light: dark })).toEqual({
      ...PLAIN,
      missing: [dark],
    })
  })

  it('is missing when a folder has its name', async () => {
    await rm(dark)
    await mkdir(dark)

    expect(await drawIcon({ dark, light: dark })).toEqual({
      ...PLAIN,
      missing: [dark],
    })
  })
})
