$ErrorActionPreference = "Stop"

# Configuration
$workspaceRoot = Split-Path -Parent $PSScriptRoot
$toolchainRoot = "D:\Toolchains\ArmGNU\14.2.Rel1\bin"

$project = @{
  Name = "firmware"
  BuildDir = Join-Path $workspaceRoot "build"
  LinkerScript = Join-Path $workspaceRoot "firmware\stm32f103.ld"
  Sources = @(
    Join-Path $workspaceRoot "firmware\src\startup_stm32f103.c"
    Join-Path $workspaceRoot "firmware\src\main.c"
  )
}

$compileFlags = @(
  "-mcpu=cortex-m3"
  "-mthumb"
  "-ffreestanding"
  "-fdata-sections"
  "-ffunction-sections"
  "-fno-builtin"
  "-Wall"
  "-Wextra"
  "-Werror"
  "-Og"
  "-g3"
)

$linkFlags = @(
  "-mcpu=cortex-m3"
  "-mthumb"
  "-nostdlib"
  "-Wl,--gc-sections"
  "-Wl,--build-id=none"
  "-Wl,--print-memory-usage"
)

# Toolchain resolution
function Resolve-Tool([string]$toolName) {
  $candidate = Join-Path $toolchainRoot "$toolName.exe"
  if (Test-Path $candidate) {
    return $candidate
  }
  return $toolName
}

$gcc = Resolve-Tool "arm-none-eabi-gcc"
$objcopy = Resolve-Tool "arm-none-eabi-objcopy"
$size = Resolve-Tool "arm-none-eabi-size"

# Paths
$output = @{
  Elf = Join-Path $project.BuildDir "$($project.Name).elf"
  Bin = Join-Path $project.BuildDir "$($project.Name).bin"
  Map = Join-Path $project.BuildDir "$($project.Name).map"
}

$objectFiles = foreach ($source in $project.Sources) {
  $objectName = [System.IO.Path]::GetFileNameWithoutExtension($source) + ".o"
  Join-Path $project.BuildDir $objectName
}

# Helpers
function Invoke-Step([string]$label, [string]$command, [string[]]$arguments) {
  Write-Host "[$label] $command $($arguments -join ' ')"
  & $command @arguments
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}

# Build
New-Item -ItemType Directory -Force $project.BuildDir | Out-Null

for ($i = 0; $i -lt $project.Sources.Count; $i++) {
  Invoke-Step "cc" $gcc ($compileFlags + "-c" + $project.Sources[$i] + "-o" + $objectFiles[$i])
}

$finalLinkFlags = @(
  $linkFlags
  "-Wl,-Map,$($output.Map)"
  "-T"
  $project.LinkerScript
)

Invoke-Step "ld" $gcc ($finalLinkFlags + $objectFiles + "-o" + $output.Elf)
Invoke-Step "objcopy" $objcopy @("-O", "binary", $output.Elf, $output.Bin)
Invoke-Step "size" $size @($output.Elf)

Write-Host "Built $($output.Elf)"
