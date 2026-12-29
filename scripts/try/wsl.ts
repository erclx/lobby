import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

const EXTENSION = 'ms-vscode-remote.remote-wsl-'

/** The person's own folders on Windows, as WSL reaches them. */
export interface WindowsFolders {
  home: string
  /** Where a program installed for one person goes. */
  local: string
  /** Where a program installed for everybody goes. */
  programs: string
  temp: string
}

/** A VS Code to start, and what keeps it apart from the person's own. */
export interface Launch {
  command: string
  args: readonly string[]
  env: Record<string, string>
}

/** Runs one PowerShell line, and hands back what it printed. */
function powershell(line: string): string {
  return execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${line}`,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
  ).trim()
}

function wslpath(form: '-u' | '-w', name: string): string {
  return execFileSync('wslpath', [form, name], { encoding: 'utf8' }).trim()
}

/** Asks Windows where its folders are, since only Windows knows. */
export function windowsFolders(): WindowsFolders {
  const ask = (line: string): string => wslpath('-u', powershell(line))
  return {
    home: ask("[Environment]::GetFolderPath('UserProfile')"),
    local: ask("[Environment]::GetFolderPath('LocalApplicationData')"),
    programs: ask("[Environment]::GetFolderPath('ProgramFiles')"),
    temp: ask('[IO.Path]::GetTempPath()'),
  }
}

/** The VS Code installed on Windows. */
export function findCode({
  local,
  programs,
}: Pick<WindowsFolders, 'local' | 'programs'>): string {
  const places = [path.join(local, 'Programs'), programs].map((folder) =>
    path.join(folder, 'Microsoft VS Code', 'Code.exe'),
  )
  const code = places.find((place) => existsSync(place))
  if (code) return code
  throw new Error(
    ['There is no VS Code on Windows. Lobby looked for:', ...places].join('\n'),
  )
}

/** The newest WSL extension the person has installed. */
export function findWslExtension(home: string): string {
  const folder = path.join(home, '.vscode', 'extensions')
  const newest = (existsSync(folder) ? readdirSync(folder) : [])
    .filter((name) => name.startsWith(EXTENSION))
    .toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .at(-1)
  if (newest) return path.join(folder, newest)
  throw new Error(
    `VS Code on Windows needs its WSL extension. Lobby looked in:\n${folder}`,
  )
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", String.raw`'\''`)}'`
}

/**
 * Copies the WSL extension, and has the copy start its server with these
 * variables. WSL resets `HOME`, so nothing passed from Windows could do it.
 */
export function copyWslExtension(
  source: string,
  extensions: string,
  env: Record<string, string>,
): void {
  const script = path.join('scripts', 'wslServer.sh')
  const file = path.join(source, script)
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  const variables = Object.entries(env)
    .map(([name, value]) => `${name}=${shellQuote(value)}`)
    .join(' ')
  const after = before.replace(
    /^COMMIT=\$1$/m,
    (line) => `export ${variables}\n${line}`,
  )
  if (after === before) {
    throw new Error(
      `Nothing was started, since this VS Code would share your own WSL server folder.
Lobby does not know this version of the WSL extension's start script:
${file}`,
    )
  }
  const copy = path.join(extensions, path.basename(source))
  cpSync(source, copy, { recursive: true })
  writeFileSync(path.join(copy, script), after)
}

/** Puts a VS Code together in an empty Windows folder, ready to start. */
export function prepareWindows(options: {
  windows: WindowsFolders
  /** The empty folder on Windows. */
  folder: string
  settings: object
  /** What its server and terminals get in WSL. */
  serverEnv: Record<string, string>
  env: Record<string, string>
  distro: string
  project: string
}): Launch {
  const { windows, folder, settings, serverEnv, env, distro, project } = options
  const code = findCode(windows)
  const data = path.join(folder, 'data')
  const extensions = path.join(folder, 'extensions')
  const home = path.join(folder, 'home')
  copyWslExtension(findWslExtension(windows.home), extensions, serverEnv)
  mkdirSync(home)
  mkdirSync(path.join(data, 'User'), { recursive: true })
  writeFileSync(
    path.join(data, 'User', 'settings.json'),
    JSON.stringify(settings),
  )
  return {
    command: code,
    args: [
      '--user-data-dir',
      wslpath('-w', data),
      '--extensions-dir',
      wslpath('-w', extensions),
      '--folder-uri',
      `vscode-remote://${encodeURIComponent(`wsl+${distro}`)}${encodeURI(project)}`,
    ],
    // Copies of VS Code share recent projects and trust through the home folder
    env: {
      ...env,
      USERPROFILE: home,
      WSLENV: ['USERPROFILE/p', env.WSLENV].filter(Boolean).join(':'),
    },
  }
}

/** Ends every Windows program whose command line holds this name. */
export function stopOnWindows(name: string): void {
  // The first program ending can still leave one it was starting
  for (let tries = 0; tries < 20; tries++) {
    const left = powershell(
      `$own = @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*${name}*' }); $own | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; $own.Count`,
    )
    if (left === '0') return
  }
  throw new Error(`Some Windows programs of ${name} are still running.`)
}
