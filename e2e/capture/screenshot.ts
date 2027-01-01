import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import type { Locator } from '@playwright/test'

import { expect, test, THEME_NAMES } from '../support/window'
import type { CaptureCase } from './capture-case'
import { GROUP_CASES } from './cases/groups'
import { LIST_CASES } from './cases/list'
import { SECTION_CASES } from './cases/section'
import { WAITING_CASES } from './cases/waiting'

/** One folder of pictures per part of the product, each with its own cases file. */
const PARTS: Readonly<Record<string, readonly CaptureCase[]>> = {
  groups: GROUP_CASES,
  list: LIST_CASES,
  section: SECTION_CASES,
  waiting: WAITING_CASES,
}

/** Waits for two equal pictures in a row, so nothing is caught half drawn. */
async function writePicture(target: Locator, file: string): Promise<void> {
  let last: Buffer | undefined
  await expect(async () => {
    const before = last
    last = await target.screenshot({ animations: 'disabled' })
    expect(before?.equals(last)).toBe(true)
  }).toPass({ timeout: 10_000, intervals: [400] })
  if (!last) throw new Error(`No picture for ${file}`)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, last)
}

for (const [part, cases] of Object.entries(PARTS)) {
  for (const { name, situation, isFirstStart = false, arrange } of cases) {
    for (const theme of THEME_NAMES) {
      test.describe(`${part}/${name}`, () => {
        test.use({ theme, situation, onTop: !isFirstStart })

        test(theme, async ({ window }) => {
          await arrange(window)

          // The side bar alone, so a change elsewhere in VS Code moves no picture
          await writePicture(
            window.locator('.part.sidebar'),
            `e2e/evidence/${part}/${name}-${theme}-1280.png`,
          )
        })
      })
    }
  }
}
