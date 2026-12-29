import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { holdScreen } from './screen'

/** The person's own desktop, which no part may get. */
const DESKTOP = ':0'

describe.runIf(process.platform === 'linux')('a hidden screen', () => {
  let tools: string

  beforeEach(async () => {
    tools = await mkdtemp(path.join(tmpdir(), 'lobby-screen-'))
  })

  afterEach(() => rm(tools, { recursive: true, force: true }))

  /** Stands in for the real tool, which not every machine has. */
  async function fakeTool(script: string): Promise<NodeJS.ProcessEnv> {
    const file = path.join(tools, 'xvfb-run')
    await writeFile(file, `#!/bin/sh\n${script}\n`)
    await chmod(file, 0o755)
    return { PATH: `${tools}:/usr/bin:/bin`, DISPLAY: DESKTOP }
  }

  test('is the one the tool made, and never the desktop', async () => {
    const env = await fakeTool(
      'shift; DISPLAY=:99 XAUTHORITY="/tmp/a key" exec "$@"',
    )

    const screen = await holdScreen(env)
    await screen.release()

    expect(screen.env).toEqual({
      DISPLAY: ':99',
      XAUTHORITY: '/tmp/a key',
      WAYLAND_DISPLAY: '',
      XDG_SESSION_TYPE: 'x11',
    })
  })

  test('is gone once it is let go', async () => {
    const env = await fakeTool(
      `shift; DISPLAY=:99 XAUTHORITY=/tmp/key "$@"; touch ${tools}/gone`,
    )
    const screen = await holdScreen(env)

    await screen.release()

    await expect(rm(path.join(tools, 'gone'))).resolves.toBeUndefined()
  })

  test('stops the run when the tool is missing', async () => {
    const env = { PATH: tools, DISPLAY: DESKTOP }

    await expect(holdScreen(env)).rejects.toThrow(/Install xvfb/)
  })

  test('stops the run when the tool ends without a screen', async () => {
    const env = await fakeTool('exit 1')

    await expect(holdScreen(env)).rejects.toThrow(/no hidden screen/i)
  })
})
