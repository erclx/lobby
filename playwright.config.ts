import { availableParallelism } from 'node:os'

import { defineConfig } from '@playwright/test'

import { screenPlaces } from './e2e/support/screen'

/**
 * How many parts of a run go side by side. Two windows on one screen take the
 * keyboard from each other, and Linux alone gives each part a screen of its own.
 * More than four were never tried. On GitHub, machines are the parts.
 */
const PARTS =
  process.platform === 'linux' && !process.env.CI
    ? Math.min(4, screenPlaces(availableParallelism()))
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
