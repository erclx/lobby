import { type ChildProcessByStdio, spawn } from 'node:child_process'
import { once } from 'node:events'
import type { Readable } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'

/** Runs a script under a shell that waits on it, as `bun run` does. */
const SCRIPT = `import { endWithParent } from './scripts/dev/parent.ts'
endWithParent()
console.log(process.pid)`

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

// `bun run dev` needs a Linux shell, which on Windows is WSL's
describe.skipIf(process.platform === 'win32')('dev parent', () => {
  let parent: ChildProcessByStdio<null, Readable, null>
  let pid: number | undefined

  afterEach(() => {
    parent.kill('SIGKILL')
    if (pid && isRunning(pid)) process.kill(pid, 'SIGKILL')
  })

  it('ends the script when the command that ran it is killed', async () => {
    parent = spawn('sh', ['-c', 'bun -e "$1"; :', 'sh', SCRIPT], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const [output] = await once(parent.stdout, 'data')
    const script = Number(output)
    pid = script
    expect(isRunning(script)).toBe(true)

    parent.kill('SIGKILL')

    await vi.waitFor(() => expect(isRunning(script)).toBe(false), 3_000)
  })
})
