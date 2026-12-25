import { describe, expect, it } from 'vitest'

import { run } from './run'

describe('lobby command', () => {
  it('prints the version it was given', () => {
    expect(run(['--version'], '1.2.3')).toEqual({ text: '1.2.3', exitCode: 0 })
  })

  it.each([
    ['no arguments', []],
    ['--help', ['--help']],
  ])('explains itself with %s', (_name, args) => {
    const answer = run(args, '1.2.3')

    expect(answer.exitCode).toBe(0)
    expect(answer.text).toContain('lobby --version')
  })

  it.each([
    ['command', 'fly'],
    ['option', '--fly'],
  ])('refuses an unknown %s and names it', (_name, word) => {
    const answer = run([word], '1.2.3')

    expect(answer.exitCode).toBe(2)
    expect(answer.text).toContain(word)
  })
})
