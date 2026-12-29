import { spawnSync } from 'node:child_process'

function run(
  args: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): number {
  const { status, error } = spawnSync('bunx', ['playwright', ...args], {
    stdio: 'inherit',
    env,
  })
  if (error) throw error
  return status ?? 1
}

// Without this recorder Playwright hangs on opening a window and never says why.
// Other tools share its browser cache, so the install must not clear theirs.
const recorder = run(['install', 'ffmpeg'], {
  ...process.env,
  PLAYWRIGHT_SKIP_BROWSER_GC: '1',
})

process.exitCode = recorder || run(['test', ...process.argv.slice(2)])
