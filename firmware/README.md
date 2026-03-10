# STM32F103 UART Demo

This is a minimal bare-metal STM32F103 firmware used to validate the Renode workflow in this repository.

## Build

```powershell
.\firmware\build.ps1
```

Build outputs:

- `build/firmware.elf`
- `build/firmware.bin`
- `build/firmware.map`

## Behavior

- Target: Cortex-M3 / STM32F103-style MCU
- UART: `USART2`
- Message:
  - `[BOOT] stm32f103 uart log test ready`
  - `[UART] heartbeat N: hello from usart2 on renode`

## Renode

The matching Renode script is:

- `renode/platform.resc`

It exposes:

- UART TCP socket: `4322`
- GDB server: `3333`

## UART Log Test

Run the end-to-end UART log validation locally:

```powershell
.\firmware\test-uart-log.ps1 -RenodeBinary "renode"
```

What it does:

- builds `build/firmware.elf`
- generates a temporary Renode script in `build/uart-log-test.resc`
- starts Renode locally
- connects to `USART2` on TCP `127.0.0.1:4322`
- verifies the boot banner and heartbeat log lines

## Remote UART Log Test

Run the same validation against the configured remote Renode session:

```powershell
$env:RENODE_REMOTE_PASSWORD = "your-password"
node .\firmware\test-uart-log-remote.mjs --sessionId orangepi-renode
```

Notes:

- the script reads remote host/user/workspace/renode path from `.vscode/renode-sessions.json`
- password auth uses `RENODE_REMOTE_PASSWORD` or `--password`
- key auth uses `--identityFile`
- it uploads `build/firmware.elf`, creates a temporary remote `uart-log-test.resc`, attaches `USART2` to a remote file backend, polls that UART output file for lines, then cleans up
