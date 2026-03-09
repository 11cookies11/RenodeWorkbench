import test from "node:test";
import assert from "node:assert/strict";
import { buildRenodeStartCommand } from "../infrastructure/renode-controller";

test("buildRenodeStartCommand generates nohup command", () => {
  const command = buildRenodeStartCommand(
    "/home/orangepi/object/renode_portable/renode",
    "/home/orangepi/object/renode_portable/platform.resc"
  );

  assert.equal(
    command,
    "nohup /home/orangepi/object/renode_portable/renode --disable-gui --hide-monitor --execute \"i @/home/orangepi/object/renode_portable/platform.resc\" > /tmp/renode-workbench.log 2>&1 < /dev/null &"
  );
});
