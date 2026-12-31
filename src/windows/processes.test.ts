import { describe, expect, it } from 'vitest'

import { readWindowsTable } from './processes'

/** One line as PowerShell prints it, with when the process started. */
function line(
  pid: number,
  parent: number,
  started: number,
  name: string,
): string {
  return `${pid} ${parent} ${started} ${name}\r\n`
}

describe('the processes Windows prints', () => {
  it('gives each one its parent, whatever is in its name', () => {
    const printed = line(7, 8, 20, 'my tool 9.exe') + line(8, 8, 10, 'cmd.exe')

    expect(readWindowsTable(printed).get(7)).toBe(8)
  })

  it('knows no parent for one that a Git Bash script left behind', () => {
    const parents = readWindowsTable(line(7, 6, 20, 'sh.exe'))

    expect(parents.has(7)).toBe(true)
    expect(parents.get(7)).toBeUndefined()
  })

  it('knows no parent when a younger process has its number', () => {
    const printed = line(7, 6, 20, 'sh.exe') + line(6, 1, 30, 'notepad.exe')

    expect(readWindowsTable(printed).get(7)).toBeUndefined()
  })

  it.each(['explorer.exe', 'Explorer.EXE', 'wininit.exe'])(
    'takes %s as the top, whose own parent always ended',
    (name) => {
      expect(readWindowsTable(line(7, 6, 20, name)).get(7)).toBe(0)
    },
  )
})
