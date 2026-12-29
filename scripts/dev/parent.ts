/**
 * Ends this process once the command that ran it is gone. A hard kill of
 * `bun run` reaches that command alone, which leaves nobody to stop this one.
 */
export function endWithParent(): void {
  const parent = process.ppid
  setInterval(() => {
    if (process.ppid !== parent) process.exit(1)
  }, 500)
}
