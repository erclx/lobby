import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  reporter: 'list',
  // Two windows on one hidden screen take the keyboard from each other
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  projects: [
    { name: 'window', testMatch: '*.spec.ts' },
    { name: 'screenshot', testMatch: 'capture/screenshot.ts' },
  ],
})
