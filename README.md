# Renode Workbench

Manage local or remote Renode sessions from VS Code, including sync, start, debug attach, diagnostics, and recovery.

Language: English | [简体中文](README.zh-CN.md)

## Features

- Remote mode workflow: connect, sync artifacts, start Renode, attach GDB, stop.
- Local mode workflow: start local Renode and attach local GDB.
- One-click commands: `Start And Attach GDB`, `Restart Firmware`, `Preflight Check`.
- Diagnostics output with recent commands/logs and startup recovery.

## Requirements

- VS Code 1.90+
- Node.js 20+ (for development)
- Renode available on target environment (remote or local)
- GDB (`arm-none-eabi-gdb`) available for debug attach

## Configuration

Common:

- `renodeWorkbench.mode`: `remote` or `local`
- `renodeWorkbench.gdb.path`: absolute path to `arm-none-eabi-gdb.exe` (recommended)

Remote mode:

- `renodeWorkbench.remote.host`
- `renodeWorkbench.remote.user`
- `renodeWorkbench.remote.port`
- `renodeWorkbench.remote.password` (or `renodeWorkbench.remote.identityFile`)
- `renodeWorkbench.remote.workspaceDir`

Local mode:

- `renodeWorkbench.local.renodeBinary`
- `renodeWorkbench.local.rescPath`
- `renodeWorkbench.local.gdbHost`
- `renodeWorkbench.local.gdbPort`

## Commands

- `Renode: Open Control Panel`
- `Renode: Connect Remote`
- `Renode: Start Simulation`
- `Renode: Start And Attach GDB`
- `Renode: Attach GDB`
- `Renode: Restart Firmware`
- `Renode: Stop Simulation`
- `Renode: Preflight Check`
- `Renode: Show Session Diagnostics`

## Development

```bash
npm install
npm run test
```

Run extension host:

1. Open this repository in VS Code.
2. Press `F5`.
3. In Extension Development Host, run commands from the command palette.

## License

See [LICENSE](LICENSE).
