import { randomUUID } from 'node:crypto'

import * as vscode from 'vscode'

import { askGroupName, chooseGroup, pickGroup } from './choose-group'
import { realFolder } from './folder'
import {
  makeGroup,
  moveGroup,
  moveProject,
  renameGroup,
  ungroup,
} from './groups'
import {
  type Answer,
  findProject,
  type ProjectList,
  projectName,
} from './projects'
import type { Store } from './store'
import { groupKey, openFolder } from './view'

/** What a command acts on, being a row of the list or what it stands for. */
export type Target = { folder: string } | { group: string }

type Rule = (list: ProjectList) => Answer

/** What these commands share with the others on the list. */
interface Parts {
  store: Store
  save: (rule: Rule) => Promise<{ changed: boolean; says: string }>
  /** Saves a change that the rows show, and answers whether there was one. */
  saveInSight: (rule: Rule) => Promise<boolean>
  sayWithUndo: (says: string, id: string) => void
}

/** The commands that change the order and the groups. */
export interface GroupCommands {
  /** The rule that moves a row, up when `by` is below zero. */
  moving(target: Target, by: number): Rule
  /** Asks for a group, and says whether the project went anywhere. */
  moveToGroup(folder: string): Promise<boolean>
  /** Makes an empty group, and answers with the key of its row. */
  make(name?: string): Promise<string | undefined>
  rename(group?: string): Promise<void>
  /** Removes a group, and keeps its projects. */
  remove(group?: string): Promise<void>
}

/** Says whether a command was given a group, since a project names its own. */
export function isGroup(target: Target): target is { group: string } {
  return !('folder' in target)
}

/** The project a command from the Command Palette means. */
export function projectInFront(): string | undefined {
  const folder = openFolder()
  if (!folder) {
    void vscode.window.showInformationMessage('Open a project first.')
  }
  return folder
}

export function createGroupCommands({
  store,
  save,
  saveInSight,
  sayWithUndo,
}: Parts): GroupCommands {
  async function make(name?: string): Promise<string | undefined> {
    const { list } = await store.read()
    const named = name ?? (await askGroupName(list, 'Name the new group'))
    if (!named) return undefined
    const id = randomUUID()
    const { changed, says } = await save((now) => makeGroup(now, named, id))
    if (!changed) {
      void vscode.window.showInformationMessage(says)
      return undefined
    }
    sayWithUndo(says, id)
    return groupKey(id)
  }

  return {
    moving(target, by) {
      const id = randomUUID()
      if (isGroup(target)) {
        const { group } = target
        return (list) => moveGroup(list, group, { by }, id)
      }
      const { folder } = target
      return (list) => {
        // The project in front can be open through a link
        const project = findProject(list, folder, realFolder)
        return moveProject(list, project?.path ?? folder, { by }, id)
      }
    },

    async moveToGroup(folder) {
      const { list } = await store.read()
      const project = findProject(list, folder, realFolder)
      if (!project) {
        void vscode.window.showInformationMessage(
          `${projectName(folder)} is not on the list.`,
        )
        return false
      }
      const choice = await chooseGroup(list, project)
      if (!choice) return false
      const id = randomUUID()
      const { group, isNew } = choice
      if (!isNew) {
        return saveInSight((now) =>
          moveProject(now, project.path, { group, place: 'end' }, id),
        )
      }
      const name = await askGroupName(list, 'Name the new group')
      if (!name) return false
      return saveInSight((now) => makeGroup(now, name, id, project.path))
    },

    make,

    async rename(target) {
      const { list } = await store.read()
      const group = target ?? (await pickGroup(list, 'Pick a group to rename'))
      if (!group) return
      const name = await askGroupName(list, 'Rename the group', group)
      if (!name) return
      await saveInSight((now) => renameGroup(now, group, name, randomUUID()))
    },

    async remove(target) {
      const { list } = await store.read()
      const group = target ?? (await pickGroup(list, 'Pick a group to remove'))
      if (!group) return
      const id = randomUUID()
      const { changed, says } = await save((now) => ungroup(now, group, id))
      if (changed) sayWithUndo(says, id)
      else void vscode.window.showInformationMessage(says)
    },
  }
}
