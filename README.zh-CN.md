# Renode Workbench

在 VS Code 中管理本地或远端 Renode 会话，支持文件同步、启动、调试附加、诊断与恢复。

语言：简体中文 | [English](README.md)

## 功能

- 远端模式流程：连接、同步产物、启动 Renode、附加 GDB、停止。
- 本地模式流程：启动本机 Renode 并附加本机 GDB。
- 一键命令：`Start And Attach GDB`、`Restart Firmware`、`Preflight Check`。
- 诊断输出：最近命令/日志与启动恢复信息。

## 依赖

- VS Code 1.90+
- Node.js 20+（开发环境）
- 目标环境可用的 Renode（远端或本地）
- 调试所需 GDB（`arm-none-eabi-gdb`）

## 配置

通用：

- `renodeWorkbench.mode`：`remote` 或 `local`
- `renodeWorkbench.gdb.path`：建议配置 `arm-none-eabi-gdb.exe` 绝对路径

远端模式：

- `renodeWorkbench.remote.host`
- `renodeWorkbench.remote.user`
- `renodeWorkbench.remote.port`
- `renodeWorkbench.remote.password`（或 `renodeWorkbench.remote.identityFile`）
- `renodeWorkbench.remote.workspaceDir`

本地模式：

- `renodeWorkbench.local.renodeBinary`
- `renodeWorkbench.local.rescPath`
- `renodeWorkbench.local.gdbHost`
- `renodeWorkbench.local.gdbPort`

## 命令

- `Renode: Open Control Panel`
- `Renode: Connect Remote`
- `Renode: Start Simulation`
- `Renode: Start And Attach GDB`
- `Renode: Attach GDB`
- `Renode: Restart Firmware`
- `Renode: Stop Simulation`
- `Renode: Preflight Check`
- `Renode: Show Session Diagnostics`

## 开发

```bash
npm install
npm run test
```

运行扩展开发宿主：

1. 用 VS Code 打开本仓库。
2. 按 `F5`。
3. 在 Extension Development Host 中从命令面板执行命令。

## 许可证

见 [LICENSE](LICENSE)。
