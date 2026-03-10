import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { bootstrapWorkspaceTemplates, getDefaultSessionScaffold } from "../infrastructure/workspace-template-bootstrap";

test("bootstrapWorkspaceTemplates creates session-local scaffold files", async () => {
  const workspaceRoot = await mkdtemp(join(tmpdir(), "renode-workbench-templates-"));

  try {
    const result = await bootstrapWorkspaceTemplates(workspaceRoot, "Local Session 2");
    const scaffold = getDefaultSessionScaffold("Local Session 2");

    assert.deepEqual(result.createdFiles, [
      `sessions/${scaffold.slug}/firmware/build.ps1`,
      `sessions/${scaffold.slug}/firmware/README.md`
    ]);

    const buildScript = await readFile(
      join(workspaceRoot, "sessions", scaffold.slug, "firmware", "build.ps1"),
      "utf8"
    );
    const readme = await readFile(join(workspaceRoot, "sessions", scaffold.slug, "firmware", "README.md"), "utf8");

    assert.match(buildScript, /Update this session-local build\.ps1 with your real build steps/);
    assert.match(readme, /This folder was created by Renode Workbench for one session only/);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("getDefaultSessionScaffold derives session-local paths", () => {
  const scaffold = getDefaultSessionScaffold("OrangePi Demo");

  assert.equal(scaffold.slug, "orangepi-demo");
  assert.equal(scaffold.rootPath, "${workspaceFolder}/sessions/orangepi-demo");
  assert.equal(
    scaffold.buildCommand,
    "powershell -ExecutionPolicy Bypass -File .\\sessions\\orangepi-demo\\firmware\\build.ps1"
  );
  assert.equal(scaffold.scriptPath, "${workspaceFolder}/sessions/orangepi-demo/renode/platform.resc");
  assert.equal(scaffold.firmwarePath, "${workspaceFolder}/sessions/orangepi-demo/build/firmware.elf");
});
