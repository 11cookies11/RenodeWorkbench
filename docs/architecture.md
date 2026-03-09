# Renode Workbench 插件架构设计草图

本文档用于将现有 `tasks` 驱动的 Renode 仿真流程，整理为可落地的 VS Code 插件设计方案。

## 1. 目标与范围

- 目标：将 VS Code + GDB + OrangePi 上 Renode 的联动流程整合为插件内的一致体验。
- 扩展目标：同时支持本地 Renode 与远端 Renode，两种模式共用同一套命令与状态机。
- 范围：先聚焦单目标会话（single session），覆盖连接、启动、附加调试、停止与诊断。
- 非目标：首版不处理复杂多机集群与 Web UI 深度可视化。

## 2. 总体结构

```mermaid
flowchart LR
  U[VS Code 用户] --> CMD[命令面板/状态栏/Webview]
  CMD --> EXT[Renode Workbench Extension]

  subgraph EXT[Extension Host 内部]
    CFG[ConfigManager]
    STM[SessionStateMachine]
    ORCH[WorkflowOrchestrator]
    SSH[RemoteExecutor SSH]
    REN[RenodeController]
    DBG[DebugAdapterBridge]
    LOG[OutputChannel + Diagnostics]
  end

  ORCH --> SSH
  ORCH --> REN
  ORCH --> DBG
  STM --> ORCH
  CFG --> ORCH
  LOG --> CMD

  SSH --> OP[OrangePi]
  OP --> RPROC[Renode 进程]
  DBG --> GDB[GDB/MI 或 cppdbg]
  GDB --> RPROC
```

## 3. 分层设计

### 3.1 Presentation 层

- 注册命令（Command Palette、右键菜单、状态栏入口）。
- 输出日志（OutputChannel）、错误提示（Notification）、状态展示（StatusBar）。
- 可选：Webview 用于会话信息与快速操作。

### 3.2 Application 层

- 负责编排具体用例：`connect`、`startSimulation`、`attachGdb`、`stop`、`disconnect`。
- 统一超时、重试与回滚策略，不直接处理 SSH 或进程细节。

### 3.3 Domain 层

- 会话模型：`RenodeSession`、`RemoteTarget`、`DebugSessionSpec`。
- 状态机：约束生命周期和命令合法性，避免顺序错误。
- 错误模型：区分认证失败、端口超时、进程退出、调试附加失败等。

### 3.4 Infrastructure 层

- `RemoteExecutor`：SSH 连接、远端命令执行、输出流处理。
- `LocalExecutor`：本机命令执行、进程生命周期管理、输出流处理。
- `RenodeController`：进程启停、端口探测、健康检查。
- `DebugIntegration`：与 VS Code Debug API 对接，生成或补全调试配置。

## 4. 会话状态机

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> connecting: Connect
  connecting --> connected: SSH OK
  connecting --> error: SSH fail/timeout
  connected --> renodeStarting: Start Renode
  renodeStarting --> renodeReady: Port ready
  renodeStarting --> error: start fail
  renodeReady --> debugging: Attach GDB
  debugging --> renodeReady: Stop debug
  renodeReady --> connected: Stop Renode
  connected --> idle: Disconnect
  error --> idle: Reset
```

### 4.1 简化状态图（用于沟通）

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> connecting: Connect
  connecting --> connected: SSH OK
  connecting --> idle: SSH fail/timeout
  connected --> idle: Disconnect
```

状态约束建议：

- 仅 `connected` 或 `renodeReady` 状态允许执行 `Disconnect`。
- 仅 `renodeReady` 允许执行 `Attach GDB`。
- `debugging` 状态下禁止重复 `Start Simulation`。

## 5. 关键时序（启动并附加调试）

```mermaid
sequenceDiagram
  participant User
  participant VSCode as Extension
  participant SSH as RemoteExecutor
  participant OP as OrangePi
  participant GDB as VSCode Debug

  User->>VSCode: Start Simulation
  VSCode->>SSH: connect()
  SSH->>OP: auth + shell
  VSCode->>SSH: start renode script
  SSH->>OP: renode --disable-gui ...
  VSCode->>SSH: probe monitor/gdb ports
  SSH-->>VSCode: ready
  User->>VSCode: Attach GDB
  VSCode->>GDB: start debug configuration
  GDB->>OP: target remote :PORT
  OP-->>GDB: connected
```

## 6. 核心模块清单

1. `ConfigManager`
   - 读取与校验 `settings.json`。
   - 支持工作区与用户级配置覆盖。
2. `SessionStateStore`
   - 单一状态源，供命令可用性与 UI 状态同步。
3. `WorkflowOrchestrator`
   - 串联 connect/start/attach/stop 的流程，统一异常回滚。
4. `RemoteExecutor`
   - SSH 长连接、命令执行、超时控制、输出捕获。
5. `RenodeController`
   - 启动/停止 Renode，检测进程与端口可用性。
6. `DebugIntegration`
   - 组装调试配置并触发 `vscode.debug.startDebugging`。
7. `DiagnosticsService`
   - 汇总会话上下文、错误摘要、最近命令与日志片段。

## 7. 配置设计草案

```json
{
  "renodeWorkbench.mode": "remote",

  "renodeWorkbench.remote.host": "orangepi.local",
  "renodeWorkbench.remote.port": 22,
  "renodeWorkbench.remote.user": "pi",
  "renodeWorkbench.remote.auth": "keyFile",
  "renodeWorkbench.remote.keyFile": "~/.ssh/id_ed25519",

  "renodeWorkbench.local.enabled": false,
  "renodeWorkbench.local.renodeBinary": "renode",
  "renodeWorkbench.local.rescPath": "${workspaceFolder}/renode/platform.resc",
  "renodeWorkbench.local.gdbAddress": "127.0.0.1:3333",

  "renodeWorkbench.renode.binary": "/usr/bin/renode",
  "renodeWorkbench.renode.script": "/home/pi/sim/platform.resc",
  "renodeWorkbench.renode.monitorPort": 12348,
  "renodeWorkbench.renode.gdbPort": 3333,

  "renodeWorkbench.gdb.path": "arm-none-eabi-gdb",
  "renodeWorkbench.gdb.elfPath": "${workspaceFolder}/build/app.elf",
  "renodeWorkbench.gdb.autoLoadSymbols": true,

  "renodeWorkbench.workflow.autoAttachGdb": false,
  "renodeWorkbench.workflow.startTimeoutMs": 20000
}
```

## 8. 命令设计草案

1. `Renode: Connect Remote`
2. `Renode: Start Simulation`
3. `Renode: Attach GDB`
4. `Renode: Restart Simulation`
5. `Renode: Stop Simulation`
6. `Renode: Disconnect`
7. `Renode: Show Session Diagnostics`

## 9. 错误处理与恢复策略

1. SSH 认证失败
   - 明确提示主机、端口、用户名、认证方式。
   - 保留快速重试入口。
2. 端口就绪超时
   - 自动重试 N 次后失败，输出远端日志片段。
3. GDB 附加失败
   - 不主动终止 Renode，允许单独重试 `Attach GDB`。
4. 插件重启恢复
   - 尝试检测远端 Renode 是否仍在运行并恢复状态。

## 10. 里程碑建议

1. M1：完成远端连接、Renode 启停、日志输出。
2. M2：完成 GDB 附加与一键调试。
3. M3：完成状态栏、诊断命令、基本自动恢复。
4. M4：可选 Webview 与多目标配置扩展。

## 11. 实施顺序建议

1. 先落地 `SessionStateStore` + `WorkflowOrchestrator` 的最小骨架。
2. 再接入 `RemoteExecutor` 与 `RenodeController`，打通启动链路。
3. 最后接入 `DebugIntegration`，完成调试闭环。

实施细化计划见：`docs/implementation-plan.md`。

## 12. 基于 RtosOfArm 现有脚本的设计映射

参考仓库：`D:/GitRepository/RtosOfArm`

关键文件：

- `.vscode/tasks.json`
- `.vscode/launch.json`
- `renode/platform.resc`
- `docs/DEBUG.md`

### 12.1 现有 task 链路（已验证）

1. `CMake Configure` -> `CMake Build`
2. `Upload ELF`：`scp build/firmware.elf` 到远端目录 `/home/orangepi/object/renode_portable/`
3. `Upload RESC`：`scp renode/platform.resc` 到同目录
4. `Close Renode Remote`：`ssh ... "pkill renode || true"`
5. `Run Renode Remote`：`ssh ... "renode /home/orangepi/object/renode_portable/platform.resc"`
6. `launch.json` 中 `preLaunchTask` 指向 `Run Renode Remote`
7. `cppdbg` 连接 `miDebuggerServerAddress=192.168.31.135:3333`
8. `postRemoteConnectCommands`：`monitor machine Pause` -> `monitor sysbus LoadELF @.../firmware.elf` -> `monitor cpu Reset`

### 12.2 platform.resc 行为摘要

- `mach create "stm32f412"`
- `machine LoadPlatformDescription @platforms/cpus/stm32f4.repl`
- `sysbus LoadELF @/home/orangepi/object/renode_portable/firmware.elf`
- `showAnalyzer sysbus.usart2`
- `machine StartGdbServer 3333 true`
- `start`
- `macro stm32f412.reset`（重新加载 ELF + `cpu Reset`）

### 12.3 对插件架构的直接影响

1. 新增 `ArtifactSyncService`
   - 对应 `Upload ELF` 与 `Upload RESC`。
   - 支持增量同步（按 mtime/hash 判断）避免每次全量上传。
2. 新增 `RemoteWorkspaceModel`
   - 显式建模远端工作目录（当前为 `/home/orangepi/object/renode_portable/`）。
   - 统一拼接 ELF/RESC 路径，避免散落在配置和命令里。
3. 强化 `RenodeReadinessProbe`
   - 结合端口探测（3333）与日志特征（如 `Renode, version`、`Loaded SVD`）判定就绪。
4. 新增 `FirmwareResetAction`
   - 将 `Pause -> LoadELF -> Reset` 固化为插件动作，复用在 restart 或重新附加调试时。
5. `DebugIntegration` 兼容两种模式
   - `cppdbg` 模式：继续复用 C/C++ 调试扩展。
   - 可扩展模式：后续可接 DAP 或 MI 自定义桥接。

### 12.4 task 到插件命令映射

1. `CMake Configure` + `CMake Build` -> `Renode: Build Firmware`
2. `Upload ELF` + `Upload RESC` -> `Renode: Sync Artifacts`
3. `Close Renode Remote` -> `Renode: Stop Simulation`
4. `Run Renode Remote` -> `Renode: Start Simulation`
5. `preLaunchTask + cppdbg attach` -> `Renode: Start And Attach GDB`
6. `postRemoteConnectCommands` -> `Renode: Reset Firmware In Running Session`

### 12.5 建议新增配置项

```json
{
  "renodeWorkbench.remote.host": "192.168.31.135",
  "renodeWorkbench.remote.user": "root",
  "renodeWorkbench.remote.port": 22,

  "renodeWorkbench.remote.workspaceDir": "/home/orangepi/object/renode_portable",
  "renodeWorkbench.sync.localElfPath": "${workspaceFolder}/build/firmware.elf",
  "renodeWorkbench.sync.localRescPath": "${workspaceFolder}/renode/platform.resc",
  "renodeWorkbench.sync.mode": "incremental",

  "renodeWorkbench.renode.command": "renode",
  "renodeWorkbench.renode.remoteRescPath": "/home/orangepi/object/renode_portable/platform.resc",
  "renodeWorkbench.renode.gdbPort": 3333,

  "renodeWorkbench.debug.onConnect.resetFirmware": true
}
```

### 12.6 MVP 编排建议（针对现有项目）

1. 命令 `Start And Attach GDB`：内部串联 Build -> Sync -> StopOld -> Start -> WaitReady -> Attach。
2. 命令 `Restart Firmware`：不重启 Renode，仅执行 Pause -> LoadELF -> CPU Reset。
3. 命令 `Show Remote Diagnostics`：输出远端目录、Renode PID、GDB 端口、最近日志片段。

## 13. 本地与远端双模式设计

### 13.1 模式定义

1. `remote`：通过 SSH 在 OrangePi 启动 Renode，GDB 连接远端地址。
2. `local`：在当前开发机直接启动 Renode，GDB 连接本地地址（如 `127.0.0.1:3333`）。

### 13.2 统一抽象（建议接口）

```ts
interface RenodeRuntime {
  connect(): Promise<void>;
  start(rescPath: string): Promise<void>;
  stop(): Promise<void>;
  isReady(gdbPort: number): Promise<boolean>;
  runResetSequence(elfPath: string): Promise<void>;
}
```

- `RemoteRenodeRuntime`：内部依赖 `RemoteExecutor`。
- `LocalRenodeRuntime`：内部依赖 `LocalExecutor`。
- `WorkflowOrchestrator` 只依赖 `RenodeRuntime`，不关心本地还是远端。

### 13.3 命令行为一致性

1. `Renode: Start Simulation`
   - remote：SSH 启动远端 Renode。
   - local：本机启动 Renode 进程。
2. `Renode: Attach GDB`
   - remote：连接 `<remoteHost>:<gdbPort>`。
   - local：连接 `127.0.0.1:<gdbPort>`。
3. `Renode: Show Session Diagnostics`
   - remote：显示 SSH 连接、远端 PID、远端路径。
   - local：显示本地 PID、本地路径、进程退出码。

### 13.4 配置拆分建议

```json
{
  "renodeWorkbench.mode": "local",

  "renodeWorkbench.local.renodeBinary": "renode",
  "renodeWorkbench.local.rescPath": "${workspaceFolder}/renode/platform.resc",
  "renodeWorkbench.local.elfPath": "${workspaceFolder}/build/firmware.elf",
  "renodeWorkbench.local.gdbPort": 3333,

  "renodeWorkbench.remote.host": "192.168.31.135",
  "renodeWorkbench.remote.user": "root",
  "renodeWorkbench.remote.workspaceDir": "/home/orangepi/object/renode_portable"
}
```

### 13.5 迁移策略

1. 首版保持现有远端流程默认不变（`mode=remote`）。
2. 增加 `mode=local` 后，不走 `scp/ssh`，直接运行本地 Renode。
3. 文档和命令说明统一标注“当前模式”，避免用户误解连接目标。
