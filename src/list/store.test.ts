import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import {
  chmod,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { promisify } from 'node:util'

import { build } from 'esbuild'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { addProject, NEW_LIST, type ProjectList } from './projects'
import { createStore, listFolder } from './store'

const run = promisify(execFile)

const addAlpha = (list: ProjectList) =>
  addProject(list, '/made-up/alpha', 'one', (folder) => folder)

/**
 * Lets nobody make a file in a folder, the person who runs this included.
 * `S-1-1-0` is everybody, in every language of Windows. Git Bash started by an
 * administrator writes past it, and PowerShell does not.
 */
async function closeFolder(folder: string): Promise<void> {
  if (process.platform === 'win32') {
    await run('icacls', [folder, '/deny', '*S-1-1-0:(WD,AD)'])
  } else {
    await chmod(folder, 0o500)
  }
}

/** Opens a file for 3 seconds in a way that lets nobody remove it. */
function holdOpen(file: string): ChildProcess {
  const marker = `${file}.open`
  const holder = spawn('powershell', [
    '-NoProfile',
    '-Command',
    `$held = [IO.File]::Open('${file}', 'Open', 'Read', 'ReadWrite'); New-Item '${marker}'; Start-Sleep 3; Remove-Item '${marker}'`,
  ])
  // A rule cannot wait, and the lock is there only while one runs
  while (!existsSync(marker)) continue
  return holder
}

/** Reads the list again and again, and returns how long it was each time. */
async function readUntil(
  isDone: () => boolean,
  folder: string,
): Promise<number[]> {
  const store = createStore(folder)
  const lengths: number[] = []
  while (!isDone()) {
    lengths.push((await store.read()).list.projects.length)
  }
  return lengths
}

describe('where the list is kept', () => {
  it.each([
    ['the config folder', {}, path.join('/home/sam/.config/lobby')],
    [
      'the config folder the system names',
      { XDG_CONFIG_HOME: '/etc/sam' },
      path.join('/etc/sam/lobby'),
    ],
    [
      'the folder Lobby is told, over both',
      { XDG_CONFIG_HOME: '/etc/sam', LOBBY_HOME: '/tmp/test' },
      '/tmp/test',
    ],
    [
      'the config folder when the variables are empty',
      { XDG_CONFIG_HOME: '', LOBBY_HOME: '' },
      path.join('/home/sam/.config/lobby'),
    ],
  ])('is %s', (_name, env, folder) => {
    expect(listFolder(env, '/home/sam')).toBe(folder)
  })
})

describe('the list file', () => {
  let programs: string
  let saver: string
  let folder: string
  let file: string

  beforeAll(async () => {
    programs = await mkdtemp(path.join(tmpdir(), 'lobby-saver-'))
    saver = path.join(programs, 'saver.mjs')
    await build({
      entryPoints: ['src/list/fixtures/saver.ts'],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: saver,
    })
  })

  afterAll(() => rm(programs, { recursive: true, force: true }))

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-store-'))
    file = path.join(folder, 'list.json')
  })

  afterEach(() => rm(folder, { recursive: true, force: true }))

  it('is an empty list until somebody saves one', async () => {
    const saved = await createStore(path.join(folder, 'later')).read()

    expect(saved).toEqual({ list: NEW_LIST, isNewer: false })
  })

  it('is made by the first window alone', async () => {
    const windows = [createStore(folder), createStore(folder)]

    const made = await Promise.all(windows.map((store) => store.start()))

    expect(made.toSorted()).toEqual([false, true])
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(NEW_LIST)
  })

  it('keeps a change, and leaves nothing else behind', async () => {
    const { changed, says } = await createStore(folder).change(addAlpha)

    expect(changed).toBe(true)
    expect(says).toBe('alpha is on the list.')
    expect((await createStore(folder).read()).list.projects).toEqual([
      { path: '/made-up/alpha' },
    ])
    expect(await readdir(folder)).toEqual(['list.json'])
  })

  it('is left as it was by a change that changes nothing', async () => {
    const text = JSON.stringify({
      ...NEW_LIST,
      projects: [{ path: '/made-up/alpha' }],
    })
    await writeFile(file, text)

    const { changed } = await createStore(folder).change(addAlpha)

    expect(changed).toBe(false)
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('keeps every field it does not know', async () => {
    await writeFile(
      file,
      JSON.stringify({
        ...NEW_LIST,
        groups: ['Work'],
        projects: [{ path: '/made-up/bravo', icon: 'flask' }],
      }),
    )

    await createStore(folder).change(addAlpha)

    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({
      groups: ['Work'],
      projects: [
        { path: '/made-up/bravo', icon: 'flask' },
        { path: '/made-up/alpha' },
      ],
    })
  })

  it.each([
    ['broken text', '{ "version": 1, "projects": ['],
    ['nothing at all', ''],
    ['a project with no path', '{"version":1,"projects":[{}],"undo":[]}'],
    [
      'a path that is not full',
      '{"version":1,"projects":[{"path":"a"}],"undo":[]}',
    ],
  ])('is never saved over when it holds %s', async (_name, text) => {
    await writeFile(file, text)
    const store = createStore(folder)

    await expect(store.read()).rejects.toMatchObject({ code: 'unreadable' })
    await expect(store.change(addAlpha)).rejects.toMatchObject({
      code: 'unreadable',
    })
    expect(await store.start()).toBe(false)
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('can be read and not changed when a newer Lobby saved it', async () => {
    const text = JSON.stringify({
      version: 2,
      projects: [{ path: '/made-up/bravo' }],
      history: {},
    })
    await writeFile(file, text)
    const store = createStore(folder)

    const { list, isNewer } = await store.read()

    expect(isNewer).toBe(true)
    expect(list.projects).toEqual([{ path: '/made-up/bravo' }])
    await expect(store.change(addAlpha)).rejects.toMatchObject({
      code: 'newer',
    })
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('says when it cannot be saved', async () => {
    await writeFile(path.join(folder, 'taken'), '')

    const store = createStore(path.join(folder, 'taken', 'lobby'))

    await expect(store.change(addAlpha)).rejects.toMatchObject({
      code: 'unwritable',
    })
  })

  it('says so at once when nobody may write to its folder', async () => {
    const closed = path.join(folder, 'closed')
    await mkdir(closed)
    await closeFolder(closed)

    const store = createStore(closed, { patience: 50 })

    // Taken for a held lock, it would wait and then say `busy`
    await expect(store.change(addAlpha)).rejects.toMatchObject({
      code: 'unwritable',
    })
  })

  it('tells a window when another one changed it', async () => {
    const heard = vi.fn()
    const store = createStore(folder)
    const stop = store.watch(heard)

    await createStore(folder).change(addAlpha)

    await vi.waitFor(() => expect(heard).toHaveBeenCalled())
    stop()
  })

  it('loses nothing when several programs save at once', async () => {
    const names = ['a', 'b', 'c', 'd']

    await Promise.all(
      names.map((name) => run(process.execPath, [saver, folder, name, '25'])),
    )

    const { list } = await createStore(folder).read()
    expect(new Set(list.projects.map((project) => project.path)).size).toBe(100)
  }, 30_000)

  it('refuses no save and never looks empty while others read it', async () => {
    await createStore(folder).change(addAlpha)
    let isSaved = false
    const saving = run(process.execPath, [saver, folder, 'bravo', '150'])

    const [lengths] = await Promise.all([
      Promise.all([1, 2, 3].map(() => readUntil(() => isSaved, folder))),
      saving.finally(() => (isSaved = true)),
    ])

    expect(Math.min(...lengths.map((seen) => seen.length))).toBeGreaterThan(0)
    expect(lengths.flat().filter((length) => length < 1)).toEqual([])
    const { list } = await createStore(folder).read()
    expect(list.projects).toHaveLength(151)
  }, 30_000)

  describe.runIf(process.platform === 'win32')(
    'with the list held open',
    () => {
      const addBravo = (list: ProjectList) =>
        addProject(list, '/made-up/bravo', 'two', (project) => project)

      it('is saved once the program that has it is done', async () => {
        const store = createStore(folder)
        await store.change(addAlpha)
        const holder = await open(file)

        const [{ changed }] = await Promise.all([
          store.change(addBravo),
          pause(2_000).then(() => holder.close()),
        ])

        expect(changed).toBe(true)
        expect((await store.read()).list.projects).toHaveLength(2)
      }, 30_000)

      it('says so when that program never ends, and stays whole', async () => {
        const store = createStore(folder)
        await store.change(addAlpha)
        const text = await readFile(file, 'utf8')
        const holder = await open(file)

        await expect(store.change(addBravo)).rejects.toMatchObject({
          code: 'unwritable',
        })

        await holder.close()
        expect(await readFile(file, 'utf8')).toBe(text)
      }, 30_000)
    },
  )

  describe.runIf(process.platform === 'win32')(
    'with its lock held open',
    () => {
      it('is saved, and can be saved again after', async () => {
        const store = createStore(folder)
        let holder: ChildProcess | undefined

        const { changed } = await store.change((list) => {
          holder = holdOpen(path.join(folder, 'list.lock'))
          return addAlpha(list)
        })

        expect(changed).toBe(true)
        expect(holder?.exitCode).toBeNull()
        expect((await store.change(addAlpha)).changed).toBe(false)
      }, 30_000)

      it('can be taken over from a crashed program once it is free', async () => {
        await run(process.execPath, [saver, folder, 'gone', 'crash'])
        const store = createStore(folder)
        holdOpen(path.join(folder, 'list.lock'))

        await expect(store.change(addAlpha)).rejects.toMatchObject({
          code: 'unwritable',
        })

        await vi.waitFor(() => store.change(addAlpha), 15_000)
        expect((await store.read()).list.projects).toHaveLength(1)
      }, 30_000)
    },
  )

  it('loses nothing when several take over from a crashed program', async () => {
    await run(process.execPath, [saver, folder, 'gone', 'crash'])
    expect(await readdir(folder)).toContain('list.lock')
    const names = ['a', 'b', 'c', 'd', 'e', 'f']

    await Promise.all(
      names.map((name) => run(process.execPath, [saver, folder, name, '5'])),
    )

    const { list } = await createStore(folder).read()
    expect(list.projects).toHaveLength(30)
    expect(await readdir(folder)).toEqual(['list.json'])
  }, 30_000)

  it('takes over from a program that crashed while taking over', async () => {
    await run(process.execPath, [saver, folder, 'gone', 'crash'])
    const lock = path.join(folder, 'list.lock')
    await writeFile(`${lock}.next`, await readFile(lock))

    await createStore(folder).change(addAlpha)

    expect(await readdir(folder)).toEqual(['list.json'])
  })

  it('takes over a lock from before the machine started', async () => {
    const lock = path.join(folder, 'list.lock')
    await writeFile(lock, `${process.pid} old`)
    await utimes(lock, 1, 1)

    const { changed } = await createStore(folder).change(addAlpha)

    expect(changed).toBe(true)
  })

  it('gives up on a lock that is held for too long', async () => {
    await mkdir(folder, { recursive: true })
    await writeFile(path.join(folder, 'list.lock'), `${process.pid} held`)

    const store = createStore(folder, { patience: 50 })

    await expect(store.change(addAlpha)).rejects.toMatchObject({ code: 'busy' })
  })
})
