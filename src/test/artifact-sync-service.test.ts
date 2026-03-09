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
    "D:/repo/build/firmware.elf",
    "root@192.168.31.135:/home/orangepi/object/renode_portable/firmware.elf"
  ]);
});
