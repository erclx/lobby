import { spawnSync } from 'node:child_process'

// Linux gets a hidden screen, so no window opens over the person's work
const hidden = process.platform === 'linux' ? ['xvfb-run', '-a'] : []
const [command = 'bunx', ...args] = [
  ...hidden,
  'bunx',
  'playwright',
  'test',
  ...process.argv.slice(2),
]

const { status, error } = spawnSync(command, args, { stdio: 'inherit' })
if (error) throw error
process.exitCode = status ?? 1
