import { homedir } from 'node:os'
import path from 'node:path'

import * as vscode from 'vscode'

import { type Icon, ICON_COLORS, ICON_NAMES, iconLabel } from './icon'
import { type Project, projectName } from './projects'

const IMAGE_TYPES = ['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp']

/** What the person settled on. Without an icon, it is the plain one. */
export interface IconChoice {
  icon: Icon | undefined
}

type Ask = () => Promise<IconChoice | undefined>

/** Shows a box, and gives back nothing when the person leaves it. */
async function pick<T>(
  title: string,
  placeHolder: string,
  items: readonly (vscode.QuickPickItem & { value: T })[],
): Promise<{ value: T } | undefined> {
  return vscode.window.showQuickPick(items, { title, placeHolder })
}

async function chooseNamed(title: string): Promise<IconChoice | undefined> {
  const named = await pick(
    title,
    'Type the name of an icon',
    ICON_NAMES.map((name) => ({
      label: iconLabel(name),
      iconPath: new vscode.ThemeIcon(name),
      value: name,
    })),
  )
  if (!named) return undefined
  const name = named.value
  // VS Code draws no color in a box, so an icon beside each would mislead
  const colored = await pick(title, `Pick a color for ${iconLabel(name)}`, [
    { label: 'No color', value: undefined },
    ...ICON_COLORS.map((color) => ({ label: iconLabel(color), value: color })),
  ])
  if (!colored) return undefined
  const color = colored.value
  return { icon: color ? { name, color } : { name } }
}

async function browseImage(
  title: string,
  folder: string,
): Promise<string | undefined> {
  const [image] =
    (await vscode.window.showOpenDialog({
      title,
      openLabel: 'Use this image',
      defaultUri: vscode.Uri.file(folder),
      filters: { Images: IMAGE_TYPES },
    })) ?? []
  return image?.fsPath
}

async function chooseImages(title: string): Promise<IconChoice | undefined> {
  const image = await browseImage(title, homedir())
  if (!image) return undefined
  const both = await pick(title, 'Pick what light themes show', [
    {
      label: 'The same image',
      description: path.basename(image),
      value: true,
    },
    { label: 'Another image', value: false },
  ])
  if (!both) return undefined
  if (both.value) return { icon: { dark: image, light: image } }
  const light = await browseImage(
    `${title} in light themes`,
    path.dirname(image),
  )
  return light ? { icon: { dark: image, light } } : undefined
}

/** Asks for an icon, box by box. Leaving any of them changes nothing. */
export async function chooseIcon(
  project: Project,
): Promise<IconChoice | undefined> {
  const title = `Icon for ${projectName(project.path)}`
  const kind = await pick<Ask>(title, 'Pick what the row shows', [
    {
      label: 'A VS Code icon',
      description: 'in a color you choose',
      iconPath: new vscode.ThemeIcon('symbol-color'),
      value: () => chooseNamed(title),
    },
    {
      label: 'An image',
      description: 'from a file, with another for light themes',
      iconPath: new vscode.ThemeIcon('file-media'),
      value: () => chooseImages(title),
    },
    ...(project.icon === undefined
      ? []
      : [
          {
            label: 'The plain icon',
            iconPath: new vscode.ThemeIcon('window'),
            value: async () => ({ icon: undefined }),
          },
        ]),
  ])
  return kind?.value()
}
