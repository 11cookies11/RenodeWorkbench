# 更新日志

语言：简体中文 | [English](CHANGELOG.md)

所有重要变更都会记录在本文件中。

格式参考 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)，
并遵循 [Semantic Versioning](https://semver.org/spec/v2.0.0.html)。

## [Unreleased]

### 新增

- Renode 本地/远端双模式扩展运行能力。
- 会话状态机、诊断服务与启动恢复能力。
- 远端产物同步、Renode 控制器与 cppdbg 调试附加集成。
- 一键命令：Start And Attach GDB、Restart Firmware、Preflight Check。
- 基于 Webview 的控制面板，支持命令操作与状态/诊断联动展示。
- 基于 ssh2 的远端密码/私钥认证支持。
- 集成测试与失败注入测试。

### 变更

- 远端 Renode 启动方式改为稳定的无界面后台模式。
