import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { bootstrapWorkspaceTemplates, getDefaultBuildCommand } from "../infrastructure/workspace-template-bootstrap";

test("bootstrapWorkspaceTemplates creates bundled template files and workspace settings", async () => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), "renode-workbench-templates-"));

  try {
    const result = await bootstrapWorkspaceTemplates(workspaceRoot);

    assert.ok(result.createdFiles.includes("firmware/build.ps1"));
    assert.ok(result.createdFiles.includes("firmware/README.md"));
    assert.equal(result.createdFiles.includes("renode/platform.resc"), false);
    assert.equal(result.updatedSettings, true);
    assert.equal(result.skippedSettingsUpdate, false);

    const buildScript = await readFile(join(workspaceRoot, "firmware", "build.ps1"), "utf8");
    const readme = await readFile(join(workspaceRoot, "firmware", "README.md"), "utf8");
    const settings = JSON.parse(await readFile(join(workspaceRoot, ".vscode", "settings.json"), "utf8")) as Record<
      string,
      unknown
    >;

    assert.match(buildScript, /Fill in your actual toolchain, source files, linker script, and outputs/);
    assert.match(buildScript, /throw "Update firmware\/build\.ps1 with your real build steps before using Renode Build\."/);
    assert.match(readme, /This folder was created by Renode Workbench as a minimal starting point/);
    assert.equal(settings["renodeWorkbench.build.command"], getDefaultBuildCommand());
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("bootstrapWorkspaceTemplates preserves non-json workspace settings files", async () => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), "renode-workbench-templates-"));

  try {
    await mkdir(join(workspaceRoot, ".vscode"), { recursive: true });
    await writeFile(join(workspaceRoot, ".vscode", "settings.json"), "{\n  // comment\n}\n", "utf8");

    const result = await bootstrapWorkspaceTemplates(workspaceRoot);

    assert.equal(result.skippedSettingsUpdate, true);
    assert.equal(result.updatedSettings, false);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
