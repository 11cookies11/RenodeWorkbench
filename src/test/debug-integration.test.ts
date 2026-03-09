import test from "node:test";
import assert from "node:assert/strict";
import { toServerAddress } from "../infrastructure/debug-config-utils";

test("toServerAddress combines host and port", () => {
  assert.equal(toServerAddress("192.168.31.135", 3333), "192.168.31.135:3333");
});
