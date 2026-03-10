$ErrorActionPreference = "Stop"

param(
  [string]$RenodeBinary = "renode",
  [int]$TimeoutSeconds = 12,
  [int]$ExpectedHeartbeats = 2
)

if ($ExpectedHeartbeats -lt 1) {
  throw "ExpectedHeartbeats must be >= 1."
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$buildScript = Join-Path $PSScriptRoot "build.ps1"
$buildDir = Join-Path $repoRoot "build"
$firmwareElf = Join-Path $buildDir "firmware.elf"
$tempResc = Join-Path $buildDir "uart-log-test.resc"

& $buildScript

if (-not (Test-Path $firmwareElf)) {
  throw "Firmware ELF not found: $firmwareElf"
}

$resolvedElf = (Resolve-Path $firmwareElf).Path.Replace("\", "/")

$rescLines = @(
  "using sysbus",
  "",
  'mach create "stm32f103-uart-log-test"',
  "machine LoadPlatformDescription @platforms/cpus/stm32f103.repl",
  "",
  "sysbus LoadELF @$resolvedElf",
  "",
  'emulation CreateServerSocketTerminal 4322 "uart2_tcp" false',
  "connector Connect sysbus.usart2 uart2_tcp",
  "",
  "start"
)

Set-Content -Path $tempResc -Value $rescLines -Encoding ascii

$renodeProcess = $null
$client = $null
$stream = $null
$reader = $null

try {
  $renodeProcess = Start-Process -FilePath $RenodeBinary -ArgumentList @("--disable-gui", "--hide-monitor", "--execute", "i @$tempResc") -PassThru -WindowStyle Hidden

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $client = [System.Net.Sockets.TcpClient]::new()
      $client.Connect("127.0.0.1", 4322)
      break
    } catch {
      $client?.Dispose()
      $client = $null
      Start-Sleep -Milliseconds 250
    }
  }

  if (-not $client) {
    throw "Timed out waiting for Renode UART socket on 127.0.0.1:4322."
  }

  $client.ReceiveTimeout = 1000
  $stream = $client.GetStream()
  $reader = [System.IO.StreamReader]::new($stream)

  $captured = [System.Collections.Generic.List[string]]::new()
  $bootSeen = $false
  $heartbeatCount = 0
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)

  while ((Get-Date) -lt $deadline) {
    try {
      $line = $reader.ReadLine()
      if ($null -eq $line) {
        Start-Sleep -Milliseconds 100
        continue
      }

      $captured.Add($line)
      Write-Host "[uart] $line"

      if ($line -eq "[BOOT] stm32f103 uart log test ready") {
        $bootSeen = $true
      }

      if ($line -match '^\[UART\] heartbeat \d+: hello from usart2 on renode$') {
        $heartbeatCount++
      }

      if ($bootSeen -and $heartbeatCount -ge $ExpectedHeartbeats) {
        break
      }
    } catch [System.IO.IOException] {
      Start-Sleep -Milliseconds 100
    }
  }

  if (-not $bootSeen) {
    throw "Boot banner not observed on USART2. Captured lines: $($captured -join ' | ')"
  }

  if ($heartbeatCount -lt $ExpectedHeartbeats) {
    throw "Observed $heartbeatCount heartbeat lines, expected at least $ExpectedHeartbeats. Captured lines: $($captured -join ' | ')"
  }

  Write-Host "UART log test passed."
} finally {
  $reader?.Dispose()
  $stream?.Dispose()
  $client?.Dispose()

  if ($renodeProcess -and -not $renodeProcess.HasExited) {
    Stop-Process -Id $renodeProcess.Id -Force
  }
}
