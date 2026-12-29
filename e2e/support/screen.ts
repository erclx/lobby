import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

/** A screen nobody sees, kept until it is let go. */
export interface HiddenScreen {
  /** What a program needs in its environment to open its windows there. */
  env: Record<string, string>
  release: () => Promise<void>
}

/**
 * Says which screen it got, then keeps it until its input closes, which it does
 * however this process ends.
 */
const HOLD =
  'printf "%s\\n" "$DISPLAY" "$XAUTHORITY"; exec cat > /dev/null' as const

function noScreen(reason: string): Error {
  return new Error(
    `No hidden screen for the window tests, so none ran: ${reason}`,
  )
}

/** Starts a hidden screen on Linux, or throws, and never falls back to `env`'s. */
export async function holdScreen(
  env: NodeJS.ProcessEnv,
): Promise<HiddenScreen> {
  const holder = spawn('xvfb-run', ['-a', 'sh', '-c', HOLD], {
    env,
    stdio: ['pipe', 'pipe', 'inherit'],
    // Ctrl+C would end it before VS Code
    detached: true,
  })
  const ended = once(holder, 'exit')
  ended.catch(() => {})

  const lines = createInterface({ input: holder.stdout })[
    Symbol.asyncIterator
  ]()
  const display = (await lines.next()).value
  if (!display) {
    const reason = await ended.then(
      () => 'xvfb-run ended early',
      (error: NodeJS.ErrnoException) =>
        error.code === 'ENOENT'
          ? 'xvfb-run was not found. Install xvfb.'
          : error.message,
    )
    throw noScreen(reason)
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
