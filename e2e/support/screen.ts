import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as pause } from 'node:timers/promises'

/** A screen nobody sees, kept until it is let go. */
export interface HiddenScreen {
  /** What a program needs in its environment to open its windows there. */
  env: Record<string, string>
  release: () => Promise<void>
}

export interface ScreenRequest {
  env: NodeJS.ProcessEnv
  /** Holds one file for each place, and every run on the machine shares it. */
  folder: string
  places: number
  /** Called once when every place is taken. */
  waiting: () => void
}

/** Where every checkout on this machine looks for a free place. */
export const PLACES_FOLDER = path.join(homedir(), '.cache', 'lobby-screens')

/**
 * How many hidden screens one machine holds, over every run on it. A VS Code
 * loads about three cores, so this leaves half of them to the person.
 */
export function screenPlaces(cores: number): number {
  return Math.max(1, Math.floor(cores / 8))
}

/** What `flock` exits with when somebody else has the place. */
const TAKEN = 75

const LOOK_AGAIN_MS = 500

/**
 * Says which screen it got, then keeps it until its input closes, which it does
 * however this process ends.
 */
const HOLD = 'printf "%s\\n" "$DISPLAY" "$XAUTHORITY"; exec cat > /dev/null'

/** Starts a screen in one place, or answers nothing when it is taken. */
async function tryPlace(
  file: string,
  env: NodeJS.ProcessEnv,
): Promise<HiddenScreen | undefined> {
  const holder = spawn(
    'flock',
    // Closed in the screen, the lock goes with `flock` whatever outlives it
    [
      '--nonblock',
      '--close',
      `--conflict-exit-code=${TAKEN}`,
      file,
      ...['xvfb-run', '-a', 'sh', '-c', HOLD],
    ],
    // Detached, since Ctrl+C would end the screen before VS Code
    { env, stdio: ['pipe', 'pipe', 'inherit'], detached: true },
  )
  const ended = once(holder, 'exit')
  ended.catch(() => {})

  const lines = createInterface({ input: holder.stdout })[
    Symbol.asyncIterator
  ]()
  const display = (await lines.next()).value
  if (!display) {
    const [code] = await ended
    if (code === TAKEN) return undefined
    throw new Error(`xvfb-run ended with ${code}`)
  }
  const authority = (await lines.next()).value ?? ''

  return {
    env: {
      DISPLAY: display,
      XAUTHORITY: authority,
      // Without these VS Code also connects to the desktop's Wayland, as on WSL
      WAYLAND_DISPLAY: '',
      XDG_SESSION_TYPE: 'x11',
    },
    release: async () => {
      holder.stdin.end()
      await ended
    },
  }
}

/**
 * Starts a hidden screen on Linux once the machine has a place for it, or
 * throws. It never falls back to the screen in `env`, the person's own desktop.
 */
export async function holdScreen({
  env,
  folder,
  places,
  waiting,
}: ScreenRequest): Promise<HiddenScreen> {
  await mkdir(folder, { recursive: true })
  for (let round = 0; ; round += 1) {
    for (let place = 1; place <= places; place += 1) {
      try {
        const screen = await tryPlace(path.join(folder, String(place)), env)
        if (screen) return screen
      } catch (cause) {
        throw new Error(
          'No hidden screen for the window tests, so none ran. Is xvfb installed?',
          { cause },
        )
      }
    }
    if (round === 0) waiting()
    await pause(LOOK_AGAIN_MS)
  }
}
