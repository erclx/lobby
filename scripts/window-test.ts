import { spawnSync } from 'node:child_process'

function run(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): number {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit', env })
  if (error) throw error
  return status ?? 1
}

// Without this recorder Playwright hangs on opening a window and never says why.
// Other tools share its browser cache, so the install must not clear theirs.
const recorder = run('bunx', ['playwright', 'install', 'ffmpeg'], {
  ...process.env,
  PLAYWRIGHT_SKIP_BROWSER_GC: '1',
})

// Linux gets a hidden screen, so no window opens over the person's work
const playwright = ['bunx', 'playwright', 'test', ...process.argv.slice(2)]
const [command = 'bunx', ...args] =
  process.platform === 'linux' ? ['xvfb-run', '-a', ...playwright] : playwright

process.exitCode = recorder || run(command, args)
