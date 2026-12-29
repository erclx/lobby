import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { copyWslExtension, findCode, findWslExtension } from './wsl'

const START = `#!/usr/bin/env sh
COMMIT=$1
printf '%s\\n' "$COMMIT" "$HOME" "$VSCODE_AGENT_FOLDER"
`

// It looks at Windows from inside WSL, and never runs on Windows itself
describe.skipIf(process.platform === 'win32')('try on Windows', () => {
  let windows: string

  beforeEach(async () => {
    windows = await mkdtemp(path.join(tmpdir(), 'lobby Sam Lee-'))
  })

  afterEach(() => rm(windows, { recursive: true, force: true }))

  async function addFile(name: string, text = ''): Promise<string> {
    const file = path.join(windows, name)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, text)
    return file
  }

  describe('the WSL extension', () => {
    it('starts its server with the given folders', async () => {
      await addFile('wsl-1/scripts/wslServer.sh', START)
      const home = "/tmp/Sam's $& home"

      copyWslExtension(path.join(windows, 'wsl-1'), path.join(windows, 'own'), {
        HOME: home,
        VSCODE_AGENT_FOLDER: `${home}/server`,
      })

      const copy = path.join(windows, 'own/wsl-1/scripts/wslServer.sh')
      const output = execFileSync('sh', [copy, 'abc'], { encoding: 'utf8' })
      expect(output).toBe(`abc\n${home}\n${home}/server\n`)
    })

    it('leaves the installed one as it was', async () => {
      const file = await addFile('wsl-1/scripts/wslServer.sh', START)

      copyWslExtension(path.join(windows, 'wsl-1'), path.join(windows, 'own'), {
        HOME: '/tmp/made',
      })

      expect(await readFile(file, 'utf8')).toBe(START)
    })

    it('refuses a start script it does not know, and names it', async () => {
      const file = await addFile('wsl-1/scripts/wslServer.sh', 'exec node\n')
      const own = path.join(windows, 'own')

      expect(() =>
        copyWslExtension(path.join(windows, 'wsl-1'), own, { HOME: '/tmp/x' }),
      ).toThrow(file)
      expect(existsSync(own)).toBe(false)
    })

    it('refuses an extension with no start script', () => {
      const source = path.join(windows, 'wsl-1')

      expect(() => copyWslExtension(source, windows, { HOME: '/x' })).toThrow(
        path.join(source, 'scripts/wslServer.sh'),
      )
    })

    it('is the newest one installed', async () => {
      const name = '.vscode/extensions/ms-vscode-remote.remote-wsl'
      await addFile(`${name}-1.99.0/package.json`)
      await addFile(`${name}-1.104.7/package.json`)

      expect(findWslExtension(windows)).toBe(
        path.join(windows, `${name}-1.104.7`),
      )
    })

    it('says where it looked when there is none', () => {
      expect(() => findWslExtension(windows)).toThrow(
        path.join(windows, '.vscode/extensions'),
      )
    })
  })

  describe('VS Code', () => {
    it('is found where one person installed it', async () => {
      const code = await addFile('Local/Programs/Microsoft VS Code/Code.exe')

      expect(
        findCode({
          local: path.join(windows, 'Local'),
          programs: path.join(windows, 'Program Files'),
        }),
      ).toBe(code)
    })

    it('is found where it was installed for everybody', async () => {
      const code = await addFile('Program Files/Microsoft VS Code/Code.exe')

      expect(
        findCode({
          local: path.join(windows, 'Local'),
          programs: path.join(windows, 'Program Files'),
        }),
      ).toBe(code)
    })

    it('says every place it looked when there is none', () => {
      const find = () =>
        findCode({ local: '/c/Local', programs: '/c/Programs' })

      expect(find).toThrow('/c/Local/Programs/Microsoft VS Code/Code.exe')
      expect(find).toThrow('/c/Programs/Microsoft VS Code/Code.exe')
    })
  })
})
