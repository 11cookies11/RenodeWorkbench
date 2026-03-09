import test from "node:test";
import assert from "node:assert/strict";
import { canRunSessionAction } from "../domain/session-action-policy";

test("start is blocked when session already running", () => {
  assert.equal(canRunSessionAction("local", "running", "start"), false);
});

test("startWithDebug is allowed from running to support attach", () => {
  assert.equal(canRunSessionAction("remote", "running", "startWithDebug"), true);
});

test("stop is allowed only when running/debugging", () => {
  assert.equal(canRunSessionAction("remote", "running", "stop"), true);
  assert.equal(canRunSessionAction("remote", "debugging", "stop"), true);
  assert.equal(canRunSessionAction("remote", "stopped", "stop"), false);
});

test("connect is blocked while checking/starting", () => {
  assert.equal(canRunSessionAction("remote", "checking", "connect"), false);
  assert.equal(canRunSessionAction("remote", "starting", "connect"), false);
  assert.equal(canRunSessionAction("remote", "stopped", "connect"), true);
});

