import test from "node:test";
import assert from "node:assert/strict";
import { buildLocalRenodeArgs } from "../infrastructure/local-renode-runtime";

test("buildLocalRenodeArgs returns resc argument", () => {
  assert.deepEqual(buildLocalRenodeArgs("D:/repo/renode/platform.resc"), ["D:/repo/renode/platform.resc"]);
});
