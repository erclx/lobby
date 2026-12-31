import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createConnection, createServer, type Socket } from 'node:net'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'

import { codeOf, patiently } from '../list/store'

/** Long enough for a busy window, and short enough for a list to wait on. */
const PATIENCE_MS = 500

/**
 * A window that was held up reads the question first, and only then hears that
 * the one who asked gave up. This leaves it time for the second.
 */
const HANGUP_MS = 100

const SOCKET = '.sock'

/**
 * Windows opens no socket file, so a window there listens on a pipe with a name
 * of its own, and its `.sock` file holds that name.
 */
const IS_WINDOWS = process.platform === 'win32'

const PIPE = '\\\\.\\pipe\\lobby-'

/** What asking a window that ended comes back with. */
const DEAD = IS_WINDOWS ? 'ENOENT' : 'ECONNREFUSED'

/** What came back from a window, or why nothing did. */
export type Reply =
  | { ok: true; answer: unknown }
  | {
      ok: false
      /**
       * `unknown` is a question this window does not know, `failed` one it
       * could not answer, `gone` a window that ended, and `silent` one that is
       * there and gave no answer in time.
       */
      code: string
      message: string
    }

/**
 * What a window says to each question, by the question's name. An answer can
 * check that somebody still waits for it before it changes anything.
 */
export type Answers = Readonly<
  Record<string, (isAwaited: () => Promise<boolean>) => unknown>
>

export const GONE: Reply = {
  ok: false,
  code: 'gone',
  message: 'That window is closed.',
}

const SILENT: Reply = {
  ok: false,
  code: 'silent',
  message: 'That window did not answer.',
}

/** The folder each window keeps its socket in, beside the list. */
export function windowsFolder(listFolder: string): string {
  return path.join(listFolder, 'windows')
}

export function socketName(pid: number): string {
  return `${pid}${SOCKET}`
}

export function isSocketName(name: string): boolean {
  return name.endsWith(SOCKET)
}

function parse(line: string): object {
  try {
    const value: unknown = JSON.parse(line)
    return typeof value === 'object' && value !== null ? value : {}
  } catch {
    return {}
  }
}

async function answer(
  line: string,
  answers: Answers,
  isAwaited: () => Promise<boolean>,
): Promise<Reply> {
  const question = parse(line)
  const name = 'ask' in question ? String(question.ask) : ''
  const work = Object.hasOwn(answers, name) ? answers[name] : undefined
  if (!work) {
    return {
      ok: false,
      code: 'unknown',
      message: 'This window does not know that question.',
    }
  }
  try {
    return { ok: true, answer: await work(isAwaited) }
  } catch (error) {
    return {
      ok: false,
      code: 'failed',
      message: error instanceof Error ? error.message : String(error),
    }
  }
}

function readReply(line: string): Reply {
  const reply = parse(line)
  if (!('ok' in reply)) return SILENT
  if (reply.ok === true) {
    return { ok: true, answer: 'answer' in reply ? reply.answer : undefined }
  }
  if (!('code' in reply) || !('message' in reply)) return SILENT
  return {
    ok: false,
    code: String(reply.code),
    message: String(reply.message),
  }
}

/** Calls back with the first line, and ignores what follows it. */
function onLine(socket: Socket, heard: (line: string) => void): void {
  let text = ''
  socket.setEncoding('utf8')
  socket.on('data', function read(part: string) {
    text += part
    const end = text.indexOf('\n')
    if (end < 0) return
    socket.off('data', read)
    heard(text.slice(0, end))
  })
}

/** Leaves a file another window is reading, and the next one to ask removes it. */
function removeSocket(file: string): void {
  try {
    rmSync(file, { force: true })
  } catch {
    // Failing here would take the whole window down with it
  }
}

/**
 * Answers the other windows until the returned function is called. The socket
 * gets its name only once it listens, so one that refuses is always dead.
 */
export async function listenAsWindow(
  folder: string,
  answers: Answers,
  pid: number = process.pid,
): Promise<() => void> {
  const file = path.join(folder, socketName(pid))
  const next = `${file}.next`
  const address = IS_WINDOWS ? PIPE + randomUUID() : next
  await mkdir(folder, { recursive: true, mode: 0o700 })
  await Promise.all([chmod(folder, 0o700), rm(next, { force: true })])
  const server = createServer((socket) => {
    // The one who asked can leave before the answer
    socket.on('error', () => socket.destroy())
    onLine(socket, async (line) => {
      const reply = await answer(line, answers, async () => {
        await pause(HANGUP_MS)
        return !socket.destroyed
      })
      socket.end(`${JSON.stringify(reply)}\n`)
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(address, resolve)
  })
  if (IS_WINDOWS) await writeFile(next, address)
  else await chmod(next, 0o600)
  await patiently(() => rename(next, file))
  return () => {
    // VS Code ends right after this, which leaves no time to wait
    removeSocket(file)
    server.close()
  }
}

/** Where a window listens, or nothing when a crash left its file without it. */
async function addressOf(file: string): Promise<string | undefined> {
  if (!IS_WINDOWS) return file
  const address = await readFile(file, 'utf8')
  return address.startsWith(PIPE) ? address : undefined
}

/** Asks one window one thing, and removes the socket of one that died. */
export async function askWindow(
  file: string,
  question: string,
  patience: number = PATIENCE_MS,
): Promise<Reply> {
  let address: string | undefined
  try {
    address = await addressOf(file)
  } catch (error) {
    // A file somebody else has open belongs to a window that can be there
    return codeOf(error) === 'ENOENT' ? GONE : SILENT
  }
  if (!address) {
    removeSocket(file)
    return GONE
  }
  return new Promise((resolve) => {
    const socket = createConnection(address)
    const timer = setTimeout(() => finish(SILENT), patience)

    function finish(reply: Reply): void {
      clearTimeout(timer)
      socket.destroy()
      resolve(reply)
    }

    socket.on('error', (error) => {
      const code = codeOf(error)
      if (code === DEAD) removeSocket(file)
      finish(code === DEAD || code === 'ENOENT' ? GONE : SILENT)
    })
    socket.on('end', () => finish(SILENT))
    onLine(socket, (line) => finish(readReply(line)))
    socket.write(`${JSON.stringify({ ask: question })}\n`)
  })
}
