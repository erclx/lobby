import * as vscode from 'vscode'

import { arrange, type Arranged, findGroup, refuseName } from './groups'
import { type Project, type ProjectList, projectName } from './projects'

interface GroupChoice extends vscode.QuickPickItem {
  /** The group's `id`, missing on the two other ways out of a group. */
  group?: string
  isNew?: boolean
}

function howMany({ projects }: Arranged['groups'][number]): string {
  if (projects.length === 0) return 'empty'
  return projects.length === 1 ? '1 project' : `${projects.length} projects`
}

function choicesOf(groups: Arranged['groups']): GroupChoice[] {
  return groups.map((entry) => ({
    label: entry.group.name,
    description: howMany(entry),
    group: entry.group.id,
  }))
}

/** Asks where a project goes, which is a group, none, or one to be made. */
export async function chooseGroup(
  list: ProjectList,
  project: Project,
): Promise<{ group?: string; isNew?: boolean } | undefined> {
  const now = findGroup(list, project.group)?.id
  const others = arrange(list).groups.filter(({ group }) => group.id !== now)
  return vscode.window.showQuickPick<GroupChoice>(
    [
      ...choicesOf(others),
      ...(now === undefined ? [] : [{ label: 'No group' }]),
      {
        label: 'New group',
        iconPath: new vscode.ThemeIcon('add'),
        isNew: true,
      },
    ],
    { placeHolder: `Move ${projectName(project.path)} to` },
  )
}

/** Asks which group a command means, when it was given none. */
export async function pickGroup(
  list: ProjectList,
  placeHolder: string,
): Promise<string | undefined> {
  const { groups } = arrange(list)
  if (groups.length === 0) {
    void vscode.window.showInformationMessage('Make a group first.')
    return undefined
  }
  const choice = await vscode.window.showQuickPick(choicesOf(groups), {
    placeHolder,
  })
  return choice?.group
}

/**
 * Asks for the name of a group, and says while it is typed why the list cannot
 * have it. Left empty, it counts as leaving the box.
 */
export async function askGroupName(
  list: ProjectList,
  prompt: string,
  own?: string,
): Promise<string | undefined> {
  const name = await vscode.window.showInputBox({
    prompt,
    value: findGroup(list, own)?.name ?? '',
    validateInput: (text) =>
      text.trim() === '' ? undefined : refuseName(list, text, own),
  })
  return name?.trim() || undefined
}
