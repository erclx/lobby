import { availableParallelism } from 'node:os'

import { defineConfig } from '@playwright/test'

/**
 * How many parts of a run go side by side. Two windows on one screen take the
 * keyboard from each other, and Linux alone gives each part a screen of its own.
 * One part loads about three cores. On GitHub, machines are the parts.
 */
const PARTS =
  process.platform === 'linux' && !process.env.CI
    ? Math.min(4, Math.max(1, Math.floor(availableParallelism() / 4)))
    : 1

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  reporter: 'list',
  workers: PARTS,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  projects: [
    { name: 'window', testMatch: '*.spec.ts', fullyParallel: true },
    // Nobody measured whether pictures stay the same with parts side by side
    { name: 'screenshot', testMatch: 'capture/screenshot.ts', workers: 1 },
  ],
})
