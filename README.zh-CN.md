# Renode Workbench

[![Version](https://img.shields.io/github/v/release/11cookies11/RenodeWorkbench?display_name=tag&label=version)](https://github.com/11cookies11/RenodeWorkbench/releases/latest)
[![VS Code](https://img.shields.io/badge/VS%20Code-1.90%2B-0098FF)](https://code.visualstudio.com/)
[![CI](https://img.shields.io/github/actions/workflow/status/11cookies11/RenodeWorkbench/ci.yml?branch=main&label=CI)](https://github.com/11cookies11/RenodeWorkbench/actions/workflows/ci.yml)
[![Release VSIX](https://img.shields.io/github/v/release/11cookies11/RenodeWorkbench?display_name=tag&label=Release%20VSIX)](https://github.com/11cookies11/RenodeWorkbench/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

在 VS Code 中管理本地或远程 Renode 会话。当前扩展覆盖会话创建、产物同步、Renode 启停、GDB 附加、诊断信息，以及远程 UART 日志测试。

语言：简体中文 | [English](README.md)

## 功能概览

- 在 VS Code Webview 中管理多个本地或远程 Renode 会话。
- 本地构建固件，并将 ELF/RESC 同步到远端 Renode 工作目录。
- 启动 Renode、附加 GDB、停止会话、查看诊断信息。
- 对内置的 STM32F103 示例固件执行远程 UART 日志冒烟测试。

## 仓库结构

- `src/`：VS Code 扩展源码
- `firmware/`：STM32F103 裸机 UART 示例和测试脚本
- `renode/`：扩展默认使用的 Renode 脚本
- `sessions/`：按会话生成的脚手架目录
- `docs/`：架构说明、示例和验证记录

## 环境要求

- VS Code 1.90+
- Node.js 20+（开发环境）
- 目标环境可执行 Renode
- 可用于调试附加的 `arm-none-eabi-gdb`
- 远程会话需要可用的 SSH 连接

## 主要命令

- `Renode: Focus Workbench View`
- `Renode: Connect Remote`
- `Renode: Start Simulation`
- `Renode: Start And Attach GDB`
- `Renode: Build Firmware`
- `Renode: Build And Sync Artifacts`
- `Renode: Stop Simulation`
- `Renode: Preflight Check`
- `Renode: Run UART Log Test`
- `Renode: Show Session Diagnostics`

## 典型远程流程

1. 在 Workbench 视图中创建或选择一个远程 session。
2. 执行 `Renode: Connect Remote`。
3. 执行 `Renode: Build And Sync Artifacts`。
4. 执行 `Renode: Start Simulation` 或 `Renode: Start And Attach GDB`。
5. 需要时执行 `Renode: Run UART Log Test`。

## UART 日志测试

内置固件会输出：

- `[BOOT] stm32f103 uart log test ready`
- `[UART] heartbeat N: hello from usart2 on renode`

远程验证命令：

```powershell
$env:RENODE_REMOTE_PASSWORD = "你的密码"
node .\firmware\test-uart-log-remote.mjs --sessionId orangepi-renode
```

远程测试通过 `sysbus.usart2 CreateFileBackend` 采集 UART 输出。对于 headless 自动化，这条路径比 `showAnalyzer` 更稳定。

## 开发

```bash
npm install
npm run compile
npm test
```

在 VS Code 中运行扩展：

1. 用 VS Code 打开本仓库。
2. 按 `F5`。
3. 在 Extension Development Host 中通过命令面板或 Workbench 视图操作扩展。

## 给 AI Agent

仓库内的 agent 指南见 [AGENTS.md](AGENTS.md)。

关键约定：

- 修改 TypeScript 源码时优先改 `src/`，不要直接改 `out/`。
- TypeScript 改动后执行 `npm run compile`。
- 打包前执行 `npm test`。
- 已验证的远程 UART 测试入口是 `firmware/test-uart-log-remote.mjs`。
- headless UART 采集优先使用 `CreateFileBackend`，不要默认依赖 `showAnalyzer`。
- session 数据位于 `.vscode/renode-sessions.json`，密码等敏感信息在 VS Code Secret Storage 中。

## 打包

```bash
npx @vscode/vsce package -o renode-workbench-0.1.2.vsix
```

## 许可证

见 [LICENSE](LICENSE)。
