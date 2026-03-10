import { access, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const buildCommandPrefix = "powershell -ExecutionPolicy Bypass -File ";
const sessionRootDir = "sessions";

export type WorkspaceTemplateBootstrapResult = {
  readonly createdFiles: readonly string[];
};

export async function bootstrapWorkspaceTemplates(
  workspaceRoot: string,
  sessionName: string
): Promise<WorkspaceTemplateBootstrapResult> {
  const sessionRoot = join(sessionRootDir, slugifySessionName(sessionName));
  const templates = {
    [`${sessionRoot}/firmware/build.ps1`]: buildScriptTemplate(),
    [`${sessionRoot}/firmware/README.md`]: readmeTemplate(sessionRoot)
  } as const;

  const createdFiles: string[] = [];
  for (const [relativePath, content] of Object.entries(templates)) {
    const targetPath = join(workspaceRoot, relativePath);
    if (await exists(targetPath)) {
      continue;
    }
    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, content, "utf8");
    createdFiles.push(relativePath.replace(/\\/g, "/"));
  }

  return { createdFiles };
}

export function getDefaultSessionScaffold(sessionName: string): {
  readonly slug: string;
  readonly rootPath: string;
  readonly buildCommand: string;
  readonly scriptPath: string;
  readonly firmwarePath: string;
} {
  const slug = slugifySessionName(sessionName);
  const rootPath = `\${workspaceFolder}/${sessionRootDir}/${slug}`;
  return {
    slug,
    rootPath,
    buildCommand: `${buildCommandPrefix}.\\${sessionRootDir}\\${slug}\\firmware\\build.ps1`,
    scriptPath: `${rootPath}/renode/platform.resc`,
    firmwarePath: `${rootPath}/build/firmware.elf`
  };
}

function buildScriptTemplate(): string {
  return [
    '$ErrorActionPreference = "Stop"',
    "",
    "# Renode Workbench scaffold",
    "# Fill in your actual toolchain, source files, linker script, and outputs.",
    "# This script is intentionally minimal and will stop until you customize it.",
    "",
    '$sessionRoot = Split-Path -Parent $PSScriptRoot',
    '$buildDir = Join-Path $sessionRoot "build"',
    "",
    'New-Item -ItemType Directory -Force $buildDir | Out-Null',
    "",
    'throw "Update this session-local build.ps1 with your real build steps before using Renode Build."',
    ""
  ].join("\n");
}

function readmeTemplate(sessionRoot: string): string {
  const normalizedRoot = sessionRoot.replace(/\\/g, "/");
  return [
    "# Firmware Scaffold",
    "",
    "This folder was created by Renode Workbench for one session only.",
    "",
    `Session root: \`${normalizedRoot}\``,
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
  ].join("\n");
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function slugifySessionName(sessionName: string): string {
  const slug = sessionName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "session";
}
