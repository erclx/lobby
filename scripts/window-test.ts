import { spawnSync } from 'node:child_process'

function run(command: string, args: readonly string[]): number {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' })
  if (error) throw error
  return status ?? 1
}

// Without this recorder Playwright hangs on opening a window and never says why
const recorder = run('bunx', ['playwright', 'install', 'ffmpeg'])

// Linux gets a hidden screen, so no window opens over the person's work
const playwright = ['bunx', 'playwright', 'test', ...process.argv.slice(2)]
const [command = 'bunx', ...args] =
  process.platform === 'linux' ? ['xvfb-run', '-a', ...playwright] : playwright

process.exitCode = recorder || run(command, args)
