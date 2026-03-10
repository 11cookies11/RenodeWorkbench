# AGENTS

This file is for coding agents working in this repository.

## Scope

- Main extension source is under `src/`.
- Compiled output is under `out/` and should not be edited directly.
- The bundled demo firmware is under `firmware/`.
- Default Renode scripts are under `renode/`.

## Expected Workflow

1. Read the relevant files in `src/`, `firmware/`, or `renode/`.
2. Make source edits only.
3. Run `npm run compile` after TypeScript changes.
4. Run `npm test` before packaging or handing work back.

## UART Testing

- Local UART smoke test: `firmware/test-uart-log.ps1`
- Remote UART smoke test: `firmware/test-uart-log-remote.mjs`
- For remote headless UART capture, prefer `sysbus.usart2 CreateFileBackend`.
- Do not assume `showAnalyzer sysbus.usart2` is suitable for automated validation.

## Session Model

- Session config file: `.vscode/renode-sessions.json`
- Sensitive credentials are stored in VS Code Secret Storage, not in the JSON file.
- Remote session flows are implemented in `src/extension.ts`.

## Packaging

- Compile: `npm run compile`
- Test: `npm test`
- Package: `npx @vscode/vsce package -o renode-workbench-0.0.1.vsix`

## Notes

- Preserve existing user changes in the worktree.
- Prefer extending the current session/workflow model instead of adding parallel code paths.
