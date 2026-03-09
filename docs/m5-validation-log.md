# M5 实机联调记录（OrangePi）

## 1. 当前验证结论

- 日期：2026-03-09
- 目标：验证 `connect -> sync -> start -> attach -> stop` 全流程
- 结果：
  - `connect`：通过（SSH 密码认证可用）
  - `sync`：通过（SFTP 上传验证通过）
  - `start`：通过（Renode 进程拉起，3333 端口监听）
  - `stop`：通过（Renode 可被远端停止）
  - `attach`：阻塞（本机缺少 `arm-none-eabi-gdb`）

## 2. 已执行验证

1. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "echo connected"`
2. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "ls -ld /home/orangepi/object/renode_portable"`
3. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "pgrep -x renode"`

初始错误（已解决）：

`Permission denied (publickey,password)`（通过接入密码认证后已解除）

当前阻塞：

`arm-none-eabi-gdb` 不在本机 PATH 中（无法完成 attach 阶段）

## 3. 远端配置模板（M5.2）

```json
{
  "renodeWorkbench.mode": "remote",
  "renodeWorkbench.remote.host": "192.168.31.135",
  "renodeWorkbench.remote.user": "root",
  "renodeWorkbench.remote.port": 22,
  "renodeWorkbench.remote.password": "orangepi",
  "renodeWorkbench.remote.identityFile": "C:/Users/<you>/.ssh/id_ed25519",
  "renodeWorkbench.remote.workspaceDir": "/home/orangepi/object/renode_portable",
  "renodeWorkbench.renode.binary": "/home/orangepi/object/renode_portable/renode",
  "renodeWorkbench.renode.remoteRescPath": "/home/orangepi/object/renode_portable/platform.resc",
  "renodeWorkbench.renode.gdbHost": "192.168.31.135",
  "renodeWorkbench.renode.gdbPort": 3333
}
```

## 4. 问题清单与修复策略（M5.3）

1. 问题：首次连接主机指纹未信任
- 现象：首次连接交互阻塞
- 修复：插件已默认加 `StrictHostKeyChecking=accept-new`，首次连接会自动接受指纹。

2. 问题：远端 Renode 路径可能与模板不一致
- 现象：`Remote renode binary not executable`
- 修复：执行 `Renode: Preflight Check`，若失败则调整 `renodeWorkbench.renode.binary`。

3. 问题：本机缺少 GDB（当前阻塞）
- 现象：`arm-none-eabi-gdb` 命令不存在
- 修复：安装 `arm-none-eabi-gdb` 并加入 PATH，然后重新执行 `Start And Attach GDB`。

## 5. 下一步

1. 在本机安装 `arm-none-eabi-gdb` 并验证 `arm-none-eabi-gdb --version`。
2. 执行 `Renode: Start And Attach GDB` 完成 attach 阶段联调。
3. 链路通过后将 `M5.1` 从阻塞改为完成。
