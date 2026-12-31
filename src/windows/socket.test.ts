import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { createConnection, createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { askWindow, listenAsWindow } from './socket'

const IS_WINDOWS = process.platform === 'win32'

/** Leaves its socket behind when it is killed, as a crashed window does. */
const PROGRAM =
  "require('node:net').createServer().listen(process.argv[1], () => console.log('up'))"

/** Gives a made-up window the place to listen that a real one would have. */
async function makeAddress(file: string): Promise<string> {
  if (!IS_WINDOWS) return file
  const pipe = `\\\\.\\pipe\\lobby-${randomUUID()}`
  await writeFile(file, pipe)
  return pipe
}

describe('a window that is asked', () => {
  let folder: string
  let file: string
  let stops: (() => void)[]

  beforeEach(async () => {
    folder = path.join(await mkdtemp(path.join(tmpdir(), 'lobby-')), 'windows')
    file = path.join(folder, '7.sock')
    stops = []
  })

  afterEach(async () => {
    for (const stop of stops) stop()
    await rm(path.dirname(folder), { recursive: true, force: true })
  })

  async function openWindow(answers = {}): Promise<void> {
    stops.push(await listenAsWindow(folder, answers, 7))
  }

  async function serve(server: Server): Promise<void> {
    await mkdir(folder)
    server.listen(await makeAddress(file))
    await once(server, 'listening')
    stops.push(() => server.close())
  }

  it('answers a question it knows', async () => {
    await openWindow({ name: async () => ['alpha'] })

    expect(await askWindow(file, 'name')).toEqual({
      ok: true,
      answer: ['alpha'],
    })
  })

  it.each(['close', 'toString'])(
    'says it does not know %s, so two versions can talk',
    async (question) => {
      await openWindow({ name: () => 'alpha' })

      expect(await askWindow(file, question)).toMatchObject({
        ok: false,
        code: 'unknown',
      })
    },
  )

  it('says a question failed, and answers the next one', async () => {
    await openWindow({
      name: () => 'alpha',
      broken: () => {
        throw new Error('No name yet.')
      },
    })

    expect(await askWindow(file, 'broken')).toEqual({
      ok: false,
      code: 'failed',
      message: 'No name yet.',
    })
    expect(await askWindow(file, 'name')).toMatchObject({ ok: true })
  })

  it('knows whether somebody still waits for a slow answer', async () => {
    let isAwaited = (): boolean => false
    await openWindow({
      slow: (check: () => boolean) => {
        isAwaited = check
        return new Promise(() => {})
      },
    })

    const asking = askWindow(file, 'slow', 200)
    await vi.waitFor(() => expect(isAwaited()).toBe(true))
    await asking

    await vi.waitFor(() => expect(isAwaited()).toBe(false))
  })

  it('answers a line that is no question', async () => {
    await openWindow()
    const address = IS_WINDOWS ? await readFile(file, 'utf8') : file
    const socket = createConnection(address).setEncoding('utf8')
    socket.write('hello\n')

    const [answer] = await once(socket, 'data')

    expect(JSON.parse(String(answer))).toMatchObject({
      ok: false,
      code: 'unknown',
    })
  })

  // Windows keeps others from writing to a pipe, and has no modes to read
  it.skipIf(IS_WINDOWS)('lets nobody else in', async () => {
    await mkdir(folder)
    await chmod(folder, 0o755)

    await openWindow()

    const modes = await Promise.all([stat(folder), stat(file)])
    expect(modes.map(({ mode }) => mode & 0o777)).toEqual([0o700, 0o600])
  })

  it('takes its socket away when it stops', async () => {
    await openWindow()

    stops.pop()?.()

    expect(await readdir(folder)).toEqual([])
    expect(await askWindow(file, 'name')).toMatchObject({ code: 'gone' })
  })

  it('takes over what a dead window of the same number left', async () => {
    await mkdir(folder)
    await Promise.all([writeFile(file, ''), writeFile(`${file}.next`, '')])

    await openWindow({ name: () => 'alpha' })

    expect(await askWindow(file, 'name')).toMatchObject({ ok: true })
  })

  // A pipe has a short name of its own, wherever the folder is
  it.skipIf(IS_WINDOWS)(
    'cannot listen in a folder with too long a path',
    async () => {
      folder = path.join(folder, 'a'.repeat(250))

      await expect(listenAsWindow(folder, {}, 7)).rejects.toThrow()
    },
  )

  it('is gone after a crash, and its socket is removed', async () => {
    await mkdir(folder)
    const address = await makeAddress(file)
    const program = spawn(process.execPath, ['-e', PROGRAM, address], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await once(program.stdout, 'data')
    program.kill('SIGKILL')
    await once(program, 'exit')
    expect(await readdir(folder)).toEqual(['7.sock'])

    expect(await askWindow(file, 'name')).toMatchObject({ code: 'gone' })

    expect(await readdir(folder)).toEqual([])
  })

  it.runIf(IS_WINDOWS)(
    'is gone when a crash left its file empty, which is removed',
    async () => {
      await mkdir(folder)
      await writeFile(file, '')

      expect(await askWindow(file, 'name')).toMatchObject({ code: 'gone' })

      expect(await readdir(folder)).toEqual([])
    },
  )

  it('is silent when it never answers, and keeps its socket', async () => {
    await serve(createServer((socket) => stops.push(() => socket.destroy())))

    expect(await askWindow(file, 'name', 50)).toMatchObject({ code: 'silent' })

    expect(await readdir(folder)).toEqual(['7.sock'])
  })

  it.each(['', 'hello\n', '{"ok":false}\n'])(
    'is silent when its answer is %j',
    async (answer) => {
      await serve(createServer((socket) => socket.end(answer)))

      expect(await askWindow(file, 'name')).toMatchObject({ code: 'silent' })
    },
  )
})
