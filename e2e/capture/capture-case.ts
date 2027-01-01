import type { Page } from '@playwright/test'

import type { Situation } from '../support/situation'

/** One state of Lobby worth a picture. */
export interface CaptureCase {
  /** What the picture shows, which names its file. */
  name: string
  /** What the list holds in it. */
  situation: Situation
  /** Set on what a new user finds, before anybody dragged Lobby to the top. */
  isFirstStart?: boolean
  /** Brings a fresh window to that state, and waits until it is there. */
  arrange: (window: Page) => Promise<void>
}
