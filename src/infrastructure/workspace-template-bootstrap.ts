import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const defaultBuildCommand = "powershell -ExecutionPolicy Bypass -File .\\firmware\\build.ps1";

const bundledTemplates = {
  "firmware/build.ps1": [
    '$ErrorActionPreference = "Stop"',
    "",
    "# Renode Workbench scaffold",
    "# Fill in your actual toolchain, source files, linker script, and outputs.",
    "# This script is intentionally minimal and will stop until you customize it.",
    "",
    '$workspaceRoot = Split-Path -Parent $PSScriptRoot',
    '$buildDir = Join-Path $workspaceRoot "build"',
    "",
    'New-Item -ItemType Directory -Force $buildDir | Out-Null',
    "",
    'throw "Update firmware/build.ps1 with your real build steps before using Renode Build."',
    ""
  ].join("\n"),
  "firmware/README.md": [
    "# Firmware Scaffold",
    "",
    "This folder was created by Renode Workbench as a minimal starting point.",
    "",
    "What you still need to provide:",
    "",
    "- Your build logic in `firmware/build.ps1`",
    "- Your source files",
    "- Your linker script or project files",
    "- Your Renode script such as `renode/platform.resc` if your workflow needs one",
    "",
    "Expected default build output after you customize the script:",
    "",
    "- `build/firmware.elf`",
    ""
  ].join("\n")
} as const;

type BundledTemplatePath = keyof typeof bundledTemplates;

export type WorkspaceTemplateBootstrapResult = {
  readonly createdFiles: readonly string[];
  readonly updatedSettings: boolean;
  readonly skippedSettingsUpdate: boolean;
};

export async function bootstrapWorkspaceTemplates(workspaceRoot: string): Promise<WorkspaceTemplateBootstrapResult> {
  const createdFiles: string[] = [];

  for (const relativePath of Object.keys(bundledTemplates) as BundledTemplatePath[]) {
    const targetPath = join(workspaceRoot, relativePath);
    if (await exists(targetPath)) {
      continue;
    }
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, bundledTemplates[relativePath], "utf8");
    createdFiles.push(relativePath);
  }

  const settingsResult = await ensureWorkspaceSettings(workspaceRoot);

  return {
    createdFiles,
    updatedSettings: settingsResult.updated,
    skippedSettingsUpdate: settingsResult.skipped
  };
}

type SettingsEnsureResult = {
  readonly updated: boolean;
  readonly skipped: boolean;
};

async function ensureWorkspaceSettings(workspaceRoot: string): Promise<SettingsEnsureResult> {
  const settingsPath = join(workspaceRoot, ".vscode", "settings.json");
  if (!(await exists(settingsPath))) {
    await mkdir(dirname(settingsPath), { recursive: true });
    await writeFile(
      settingsPath,
      `${JSON.stringify({ "renodeWorkbench.build.command": defaultBuildCommand }, null, 2)}\n`,
      "utf8"
    );
    return { updated: true, skipped: false };
  }

  const raw = await readFile(settingsPath, "utf8");
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { updated: false, skipped: true };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { updated: false, skipped: true };
  }

  if (typeof parsed["renodeWorkbench.build.command"] === "string" && parsed["renodeWorkbench.build.command"].trim()) {
    return { updated: false, skipped: false };
  }

  parsed["renodeWorkbench.build.command"] = defaultBuildCommand;
  await writeFile(settingsPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  return { updated: true, skipped: false };
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export function getDefaultBuildCommand(): string {
  return defaultBuildCommand;
}
