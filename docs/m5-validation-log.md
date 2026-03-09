# M5 实机联调记录（OrangePi）

## 1. 当前验证结论

- 日期：2026-03-09
- 目标：验证 `connect -> sync -> start -> attach -> stop` 全流程
- 结果：`M5.1` 当前阻塞，原因是 SSH 认证失败，未进入联调链路。

## 2. 已执行验证

1. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "echo connected"`
2. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "ls -ld /home/orangepi/object/renode_portable"`
3. `ssh -o BatchMode=yes -o ConnectTimeout=5 root@192.168.31.135 "pgrep -x renode"`

统一错误：

`Permission denied (publickey,password)`

## 3. 远端配置模板（M5.2）

```json
{
  "renodeWorkbench.mode": "remote",
  "renodeWorkbench.remote.host": "192.168.31.135",
  "renodeWorkbench.remote.user": "root",
  "renodeWorkbench.remote.port": 22,
  "renodeWorkbench.remote.identityFile": "C:/Users/<you>/.ssh/id_ed25519",
  "renodeWorkbench.remote.workspaceDir": "/home/orangepi/object/renode_portable",
  "renodeWorkbench.renode.binary": "/home/orangepi/object/renode_portable/renode",
  "renodeWorkbench.renode.remoteRescPath": "/home/orangepi/object/renode_portable/platform.resc",
  "renodeWorkbench.renode.gdbHost": "192.168.31.135",
  "renodeWorkbench.renode.gdbPort": 3333
}
```

## 4. 问题清单与修复策略（M5.3）

1. 问题：SSH 认证失败
- 现象：`Permission denied (publickey,password)`
- 修复：配置 `renodeWorkbench.remote.identityFile`，并在 OrangePi 上确认公钥已加入 `~/.ssh/authorized_keys`。

2. 问题：可能首次连接主机指纹未信任
- 现象：首次连接交互阻塞
- 修复：插件已默认加 `StrictHostKeyChecking=accept-new`，首次连接会自动接受指纹。

3. 问题：远端 Renode 路径可能与模板不一致
- 现象：`Remote renode binary not executable`
- 修复：执行 `Renode: Preflight Check`，若失败则调整 `renodeWorkbench.renode.binary`。

## 5. 下一步

1. 配置远端私钥路径后重试 `Renode: Preflight Check`。
2. 通过后执行 `Renode: Start And Attach GDB` 验证完整链路。
3. 链路通过后将 `M5.1` 从阻塞改为完成。
