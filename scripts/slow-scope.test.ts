import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = path.resolve('scripts/slow-scope.sh')

const MANIFEST = {
  name: 'lobby',
  version: '0.0.1',
  dependencies: { left: '1.0.0', right: '1.0.0' },
}

// A git hook sets variables that would point these commands at the real repository
const ENV = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
}

// CI runs the script on Linux alone
describe.skipIf(process.platform === 'win32')('slow scope', () => {
  let folder: string

  function git(...args: readonly string[]): void {
    execFileSync('git', args, { cwd: folder, env: ENV, stdio: 'pipe' })
  }

  async function write(files: Readonly<Record<string, string>>): Promise<void> {
    await Promise.all(
      Object.entries(files).map(([name, text]) =>
        writeFile(path.join(folder, name), text),
      ),
    )
  }

  function commit(): void {
    git('add', '--all')
    git('commit', '--quiet', '--allow-empty', '--message', 'change')
  }

  /** Merges the branch into main, as GitHub does before it tests a pull request. */
  function merge(): void {
    git('switch', '--quiet', 'main')
    git('merge', '--quiet', '--no-ff', '--message', 'merge', 'branch')
  }

  async function answer(event = 'pull_request'): Promise<string> {
    const output = path.join(folder, '.git', 'output')
    execFileSync('bash', [SCRIPT, event], {
      cwd: folder,
      env: { ...ENV, GITHUB_OUTPUT: output },
      stdio: 'pipe',
    })
    return readFile(output, 'utf8')
  }

  beforeEach(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'lobby-scope-'))
    git('init', '--quiet', '--initial-branch', 'main')
    await write({
      'CHANGELOG.md': '# Changelog\n\n## 0.0.1\n\nThe first version.\n',
      '.release-please-manifest.json': '{ ".": "0.0.1" }\n',
      'package.json': JSON.stringify(MANIFEST),
      'README.md': '# Lobby\n',
      'extension.ts': 'export {}\n',
    })
    commit()
    git('switch', '--quiet', '--create', 'branch')
  })

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true })
  })

  const RELEASE = {
    'CHANGELOG.md': '# Changelog\n\n## 0.0.2\n',
    '.release-please-manifest.json': '{ ".": "0.0.2" }\n',
    'package.json': JSON.stringify({ ...MANIFEST, version: '0.0.2' }),
  }

  describe('leaves the slow tests out', () => {
    it('when a release changes its three files', async () => {
      await write(RELEASE)
      commit()
      merge()

      expect(await answer()).toBe('run=false\n')
    })

    it('when main gained code after the branch started', async () => {
      await write(RELEASE)
      commit()
      git('switch', '--quiet', 'main')
      await write({ 'extension.ts': 'export const later = 1\n' })
      commit()
      merge()

      expect(await answer()).toBe('run=false\n')
    })
  })

  describe('runs the slow tests', () => {
    it.each([
      ['code', { 'extension.ts': 'export const now = 1\n' }],
      ['text that is no release file', { 'README.md': '# New\n' }],
      ['a file nobody listed', { 'new.json': '{}\n' }],
      [
        'a file named much like the changelog',
        { 'OLD-CHANGELOG.md': 'text\n' },
      ],
      [
        'a dependency beside the version',
        {
          'package.json': JSON.stringify({
            ...MANIFEST,
            version: '0.0.2',
            dependencies: { left: '2.0.0', right: '1.0.0' },
          }),
        },
      ],
      [
        'the order of keys',
        {
          'package.json': JSON.stringify({
            ...MANIFEST,
            dependencies: { right: '1.0.0', left: '1.0.0' },
          }),
        },
      ],
      ['a package.json nobody can read', { 'package.json': '{' }],
    ])('when a release also changes %s', async (_, files) => {
      await write({ ...RELEASE, ...files })
      commit()
      merge()

      expect(await answer()).toBe('run=true\n')
    })

    it('when code is renamed to a changelog that was not there', async () => {
      git('switch', '--quiet', 'main')
      git('rm', '--quiet', 'CHANGELOG.md')
      commit()
      git('switch', '--quiet', '--force-create', 'branch')
      await rename(
        path.join(folder, 'extension.ts'),
        path.join(folder, 'CHANGELOG.md'),
      )
      commit()
      merge()

      expect(await answer()).toBe('run=true\n')
    })

    it('when nothing changed', async () => {
      commit()
      merge()

      expect(await answer()).toBe('run=true\n')
    })

    it('when the commit is no merge, so the base is unknown', async () => {
      await write(RELEASE)
      commit()

      expect(await answer()).toBe('run=true\n')
    })

    it.each(['push', 'workflow_dispatch'])('on a %s', async (event) => {
      await write(RELEASE)
      commit()
      merge()

      expect(await answer(event)).toBe('run=true\n')
    })
  })
})
