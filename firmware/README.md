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
  - `stm32f103 uart smoke test booted`
  - `heartbeat N: hello from usart2 on renode`

## Renode

The matching Renode script is:

- `renode/platform.resc`

It exposes:

- UART TCP socket: `4322`
- GDB server: `3333`
