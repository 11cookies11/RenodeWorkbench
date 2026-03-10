import test from "node:test";
import assert from "node:assert/strict";
import { buildScpArgs } from "../infrastructure/artifact-sync-service";

test("buildScpArgs formats scp arguments", () => {
  const args = buildScpArgs(
    {
      host: "192.168.31.135",
      user: "root",
      port: 2222,
      connectTimeoutMs: 5000
    },
    "D:/repo/build/firmware.elf",
    "/home/orangepi/object/renode_portable/firmware.elf"
  );

  assert.deepEqual(args, [
    "-P",
    "2222",
    "-o",
    "ConnectTimeout=5",
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "D:/repo/build/firmware.elf",
    "root@192.168.31.135:/home/orangepi/object/renode_portable/firmware.elf"
  ]);
});

test("buildScpArgs includes identity file when configured", () => {
  const args = buildScpArgs(
    {
      host: "192.168.31.135",
      user: "root",
      port: 22,
      connectTimeoutMs: 5000,
      identityFile: "C:/Users/test/.ssh/id_ed25519"
    },
    "local.resc",
    "/tmp/platform.resc"
  );

  assert.deepEqual(args, [
    "-P",
    "22",
    "-i",
    "C:/Users/test/.ssh/id_ed25519",
    "-o",
    "ConnectTimeout=5",
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "local.resc",
    "root@192.168.31.135:/tmp/platform.resc"
  ]);
});
