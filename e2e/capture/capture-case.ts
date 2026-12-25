import type { Page } from '@playwright/test'

/** One state of Lobby worth a picture. */
export interface CaptureCase {
  /** What the picture shows, which names its file. */
  name: string
  /** Brings a fresh window to that state, and waits until it is there. */
  arrange: (window: Page) => Promise<void>
}
