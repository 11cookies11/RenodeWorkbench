# Changelog

Language: English | [简体中文](CHANGELOG.zh-CN.md)

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Extension runtime for Renode local/remote workflows.
- Session state machine, diagnostics service, and startup recovery.
- Remote artifact sync, Renode controller, and cppdbg attach integration.
- One-click commands: Start And Attach GDB, Restart Firmware, Preflight Check.
- Webview-based control panel for command actions and live status/diagnostic snapshots.
- Password/private-key remote authentication support via ssh2.
- Integration and failure-injection tests.

### Changed

- Stabilized remote Renode startup with headless background launch options.
