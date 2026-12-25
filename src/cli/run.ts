/** What the command prints, and the code it exits with. */
export interface Answer {
  text: string
  exitCode: number
}

const HELP = `lobby shows and changes your project list in VS Code.

lobby --version
lobby --help`

export function run(args: readonly string[], version: string): Answer {
  const [word, ...rest] = args
  if (word === '--version' && rest.length === 0) {
    return { text: version, exitCode: 0 }
  }
  if (word === undefined || word === '--help')
    return { text: HELP, exitCode: 0 }
  return {
    text: `There is no lobby ${args.join(' ')}. Try lobby --help.`,
    exitCode: 2,
  }
}
