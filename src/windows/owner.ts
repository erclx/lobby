import type { ClaudeAnswer } from '../claude/sessions'
import type { Parents } from './processes'

/** Whether closing a window stops Claude. `unsure` is never a no. */
export type ClaudeAtWork = 'running' | 'quiet' | 'unsure'

/** What a window looks at to tell. */
export interface Evidence {
  readSessions: () => Promise<ClaudeAnswer>
  /** The processes that end with this window, each with all it started. */
  ownProcesses: () => Promise<readonly number[]>
  readParents: () => Promise<Parents>
}

/**
 * How long a window looks before it says it is unsure. Windows gets longer,
 * since PowerShell alone takes up to a second there.
 */
export const LOOK_MS = process.platform === 'win32' ? 4000 : 1500

/** A process and those above it, nearest first, as far as anybody can say. */
function lineOf(pid: number, parents: Parents): number[] {
  const line = new Set<number>()
  let at: number | undefined = pid
  while (at !== undefined && !line.has(at)) {
    line.add(at)
    at = parents.get(at)
  }
  return [...line]
}

/** Tells whether one process runs in this window, going by its line. */
function trace(
  pid: number,
  own: readonly number[],
  parents: Parents,
): ClaudeAtWork {
  // It ended since Claude Code named it, so nothing is left to stop
  if (!parents.has(pid)) return 'quiet'
  const line = lineOf(pid, parents)
  if (line.some((at) => own.includes(at))) return 'running'
  // Meeting what started this window without passing it means another branch
  const above = own.flatMap((at) => lineOf(at, parents))
  return line.some((at) => at === 0 || above.includes(at)) ? 'quiet' : 'unsure'
}

async function look({
  readSessions,
  ownProcesses,
  readParents,
}: Evidence): Promise<ClaudeAtWork> {
  const answer = await readSessions()
  if (answer.kind === 'missing') return 'quiet'
  if (answer.kind === 'unreadable') return 'unsure'
  const atWork = answer.sessions.flatMap(({ pid, isWaiting, isWorking }) =>
    pid !== undefined && (isWaiting || isWorking) ? [pid] : [],
  )
  // Reading processes is slow on Windows, and mostly nobody is at work
  if (atWork.length === 0) return 'quiet'
  const [own, parents] = await Promise.all([ownProcesses(), readParents()])
  const found = atWork.map((pid) => trace(pid, own, parents))
  if (found.includes('running')) return 'running'
  return found.includes('unsure') ? 'unsure' : 'quiet'
}

/**
 * Tells whether a session somebody started in this window is working or
 * waiting. It always answers in time, and never throws.
 */
export async function claudeInWindow(
  evidence: Evidence,
  patience: number = LOOK_MS,
): Promise<ClaudeAtWork> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<ClaudeAtWork>((resolve) => {
    timer = setTimeout(() => resolve('unsure'), patience)
  })
  try {
    return await Promise.race([look(evidence), late])
  } catch {
    return 'unsure'
  } finally {
    clearTimeout(timer)
  }
}
