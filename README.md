<div align="center">

<img src="assets/icon.png" alt="Lobby logo" width="64" height="64">

# Lobby

Switch between your VS Code projects, and see where Claude Code is waiting.

[![Verify](https://img.shields.io/github/actions/workflow/status/erclx/lobby/verify.yml?branch=main&label=Verify)](https://github.com/erclx/lobby/actions/workflows/verify.yml)
[![License](https://img.shields.io/github/license/erclx/lobby)](LICENSE)

</div>

> [!NOTE]
> Lobby is being built and has no release yet. This version keeps your projects in one list that every window shows, in your own order and groups. It takes you to any of them with a click, and counts who waits in each.

## What it will do

- **Switch:** click a project, or press its key, and its window comes to the front as you left it
- **See who waits:** a number beside a project says how many Claude Code sessions need an answer there
- **Keep your order:** drag projects, put them in groups, and fold what you are not using
- **Stay on the keyboard:** move through the list with Vim keys, and change any of them
- **Let Claude help:** a `lobby` command does everything you can do

It targets VS Code on Windows with WSL first, then macOS, then Windows on its own. Removing a project from the list never touches its files.

## Try it

```bash
git clone https://github.com/erclx/lobby.git
cd lobby
bun install
bun run package
code --install-extension lobby.vsix
```

Press `Alt+L` to open the Lobby section in the Explorer, then `+` to add a project. [Getting started](https://github.com/erclx/lobby/blob/main/docs/getting-started.md) has the rest.

## Docs

[docs/](https://github.com/erclx/lobby/blob/main/docs/index.md) outlines the guide, which grows with each feature.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) covers the setup, the tests, and the commit rules.

## License

[MIT](LICENSE)
