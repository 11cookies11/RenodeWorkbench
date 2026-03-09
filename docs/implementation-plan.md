# Renode Workbench 实施计划（多层级）

## 1. 阶段目标

### 1.1 M1：远端链路打通（兼容现有流程）

#### 1.1.1 交付目标
- 完成 `Build -> Sync -> Start Renode -> Attach GDB` 一键链路。
- 保持与 `RtosOfArm` 现有 `tasks + launch + resc` 流程行为一致。

#### 1.1.2 核心任务
- 建立 `SessionStateStore` 与状态机守卫。
- 实现 `RemoteExecutor`（SSH 命令执行、超时、日志流）。
- 实现 `ArtifactSyncService`（ELF/RESC 同步到远端目录）。
- 实现 `RenodeController`（远端启停、端口就绪探测）。
- 实现 `DebugIntegration`（触发 `cppdbg`，注入远端 GDB 地址）。

#### 1.1.3 验收标准
- 用户可通过单命令完成远端仿真启动并进入调试。
- 错误可定位（认证失败、端口超时、路径错误）且有可执行提示。

### 1.2 M2：本地 Renode 模式

#### 1.2.1 交付目标
- 引入 `local` 模式，支持本机直接启动 Renode 与 GDB 附加。

#### 1.2.2 核心任务
- 实现 `LocalExecutor`（本机进程启动、停止、输出采集）。
- 实现 `LocalRenodeRuntime`，对齐 `RemoteRenodeRuntime` 接口。
- 在命令层统一模式分发（同命令，不同运行时实现）。

#### 1.2.3 验收标准
- `mode=local` 下不依赖 SSH/SCP 也能完整调试。
- `mode=remote` 与 `mode=local` 命令行为一致，状态转换一致。

### 1.3 M3：可观测性与恢复能力

#### 1.3.1 交付目标
- 强化诊断、状态展示和异常恢复，降低使用门槛。

#### 1.3.2 核心任务
- 增加状态栏与命令可用性联动。
- 实现 `DiagnosticsService`（最近命令、日志、关键路径和端口）。
- 实现插件重启后的会话探测与状态恢复（至少远端进程探测）。

#### 1.3.3 验收标准
- 常见失败场景可在 1 分钟内定位原因。
- 插件重启后可恢复会话上下文或给出明确恢复动作。

## 2. 工作分解结构（WBS）

### 2.1 配置与模型

#### 2.1.1 配置模型
- `renodeWorkbench.mode`（`remote` / `local`）。
- `remote.*`（host/user/port/workspaceDir/auth）。
- `local.*`（renodeBinary/rescPath/elfPath/gdbPort）。

#### 2.1.2 领域模型
- `RenodeSession`、`RemoteTarget`、`DebugSessionSpec`。
- 统一错误类型：认证、超时、路径、进程退出、调试连接失败。

### 2.2 运行时抽象

#### 2.2.1 统一接口
- `connect()`
- `start(rescPath)`
- `stop()`
- `isReady(gdbPort)`
- `runResetSequence(elfPath)`

#### 2.2.2 远端实现
- SSH 长连接复用。
- SCP 或等效同步机制。
- 远端日志与 PID 管理。

#### 2.2.3 本地实现
- 子进程生命周期管理。
- 本地端口探测。
- 本地日志输出与退出码上报。

### 2.3 命令与编排

#### 2.3.1 命令清单
- `Connect Remote`
- `Start Simulation`
- `Attach GDB`
- `Start And Attach GDB`
- `Stop Simulation`
- `Disconnect`
- `Show Session Diagnostics`

#### 2.3.2 编排动作
- `Build Firmware`
- `Sync Artifacts`
- `Wait Renode Ready`
- `Attach Debugger`
- `Reset Firmware In Running Session`

### 2.4 测试策略

#### 2.4.1 单元测试
- 状态机迁移与非法命令拦截。
- 配置校验与默认值。
- 错误映射与消息格式化。

#### 2.4.2 集成测试
- `remote` 模式最小链路测试。
- `local` 模式最小链路测试。
- 失败注入（超时、认证失败、路径不存在、端口占用）。

## 3. 时间节奏建议

### 3.1 周计划（建议）

#### 3.1.1 第 1 周
- M1 骨架：状态机、远端执行器、基础命令。

#### 3.1.2 第 2 周
- M1 完整链路：Build/Sync/Start/Attach 与诊断输出。

#### 3.1.3 第 3 周
- M2：本地模式接入与统一命令分发。

#### 3.1.4 第 4 周
- M3：恢复能力、可观测性与文档完善。

## 4. 风险与对策

### 4.1 远端环境差异

#### 4.1.1 风险
- 不同设备路径和权限差异导致脚本失效。

#### 4.1.2 对策
- 关键路径全部配置化，并在启动前做预检查。

### 4.2 本地环境依赖

#### 4.2.1 风险
- 本地未安装 Renode 或 GDB 版本不兼容。

#### 4.2.2 对策
- 提供环境检查命令和可操作修复提示。

### 4.3 状态一致性

#### 4.3.1 风险
- 命令并发触发导致状态错乱。

#### 4.3.2 对策
- 编排器串行执行，状态迁移加锁与幂等校验。

