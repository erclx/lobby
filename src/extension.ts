import * as vscode from 'vscode'

const LIST = 'lobby.list'

const noProjects: vscode.TreeDataProvider<never> = {
  getChildren: () => [],
  getTreeItem: (item) => item,
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.createTreeView(LIST, { treeDataProvider: noProjects }),
    vscode.commands.registerCommand('lobby.focusTheList', () =>
      vscode.commands.executeCommand(`${LIST}.focus`),
    ),
  )
}
