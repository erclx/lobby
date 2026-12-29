import path from 'node:path'

import { isFileGone } from './folder'

/** The icons Lobby offers, by VS Code's own names, since it lists none. */
export const ICON_NAMES = [
  'beaker',
  'bell',
  'book',
  'briefcase',
  'bug',
  'calendar',
  'cloud',
  'coffee',
  'compass',
  'credit-card',
  'database',
  'device-camera',
  'flame',
  'game',
  'gift',
  'globe',
  'heart',
  'home',
  'inbox',
  'key',
  'library',
  'lightbulb',
  'lock',
  'mail',
  'map',
  'mortar-board',
  'music',
  'package',
  'paintcan',
  'piano',
  'robot',
  'rocket',
  'server',
  'shield',
  'snake',
  'squirrel',
  'star-full',
  'telescope',
  'terminal',
  'zap',
] as const

export type IconName = (typeof ICON_NAMES)[number]

/** Each color by Lobby's word for it. Yellow is left out, as it means waiting. */
const THEME_COLORS = {
  blue: 'charts.blue',
  green: 'charts.green',
  orange: 'charts.orange',
  purple: 'charts.purple',
  red: 'charts.red',
} as const

export type IconColor = keyof typeof THEME_COLORS

export const ICON_COLORS: readonly IconColor[] = [
  'blue',
  'green',
  'orange',
  'purple',
  'red',
]

/** What a project in the list file holds as its `icon`. */
export type Icon =
  | { readonly name: IconName; readonly color?: IconColor }
  /** Full paths of two images, the same one twice when it serves both themes. */
  | { readonly dark: string; readonly light: string }

/** What a row shows, with a color by its id in the VS Code theme. */
export type DrawnIcon =
  | { readonly name: string; readonly themeColor?: string }
  | { readonly dark: string; readonly light: string }

const PLAIN: DrawnIcon = { name: 'window' }

function isIconName(value: unknown): value is IconName {
  return ICON_NAMES.some((name) => name === value)
}

function isIconColor(value: unknown): value is IconColor {
  return ICON_COLORS.some((color) => color === value)
}

function isImage(value: unknown): value is string {
  return typeof value === 'string' && path.isAbsolute(value)
}

/** The icon the list file holds, or nothing when this Lobby cannot draw it. */
function readIcon(saved: unknown): Icon | undefined {
  if (typeof saved !== 'object' || saved === null) return undefined
  if ('name' in saved && isIconName(saved.name)) {
    return 'color' in saved && isIconColor(saved.color)
      ? { name: saved.name, color: saved.color }
      : { name: saved.name }
  }
  if (
    'dark' in saved &&
    'light' in saved &&
    isImage(saved.dark) &&
    isImage(saved.light)
  ) {
    return { dark: saved.dark, light: saved.light }
  }
  return undefined
}

/**
 * Turns what the list file holds into what its row shows, and names the images
 * that are missing. Anything it cannot draw shows as the plain icon.
 */
export async function drawIcon(
  saved: unknown,
): Promise<{ icon: DrawnIcon; missing: readonly string[] }> {
  const icon = readIcon(saved)
  if (!icon) return { icon: PLAIN, missing: [] }
  if ('name' in icon) {
    const { name, color } = icon
    return {
      icon: color ? { name, themeColor: THEME_COLORS[color] } : { name },
      missing: [],
    }
  }
  const images = [...new Set([icon.dark, icon.light])]
  const gone = await Promise.all(images.map(isFileGone))
  const missing = images.filter((_, index) => gone[index])
  return { icon: missing.length > 0 ? PLAIN : icon, missing }
}

/** An icon's name or a color the way a person reads it. */
export function iconLabel(name: string): string {
  const words = name.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
