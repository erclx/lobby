import { type ChildProcessByStdio, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Readable, Writable } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Says its process id, then stays up like a server, behind a shell as VS Code's is. */
const SERVER = ['sh', '-c', 'sh -c \'echo "$$"; exec sleep 60\'; :']

function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

// `bun run dev` needs a Linux shell, which on Windows is WSL's
describe.skipIf(process.platform === 'win32')('dev guard', () => {
  let folder: string
  let guard: ChildProcessByStdio<Writable, Readable, null>

  function start(command: readonly string[]): void {
    guard = spawn('sh', ['scripts/dev/guard.sh', folder, ...command], {
      detached: true,
      stdio: ['pipe', 'pipe', 'inherit'],
    })
  }

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-guard-'))
  })

  afterEach(async () => {
    guard.stdin.destroy()
    await rm(folder, { recursive: true, force: true })
  })

  it('stops the server and removes its folder once its input ends', async () => {
    start(SERVER)
    guard.stdin.write('start\n')
    const [output] = await once(guard.stdout, 'data')
    const pid = Number(output)
    expect(isRunning(pid)).toBe(true)

    guard.stdin.end()

    await vi.waitFor(() => {
      expect(isRunning(pid)).toBe(false)
      expect(existsSync(folder)).toBe(false)
    })
  })

  it('removes the folder when its input ends before the start', async () => {
    start(SERVER)

    guard.stdin.end()

    await vi.waitFor(() => expect(existsSync(folder)).toBe(false))
  })

  it('ends its output when the server stops on its own', async () => {
    start(['true'])

    guard.stdin.write('start\n')
    guard.stdout.resume()

    await expect(once(guard.stdout, 'end')).resolves.toEqual([])
  })
})
