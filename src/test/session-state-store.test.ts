import test from "node:test";
import assert from "node:assert/strict";
import { SessionStateStore } from "../application/session-state-store";

test("valid transition chain reaches debugging", () => {
  const store = new SessionStateStore();
  store.apply("connect");
  store.apply("sshOk");
  store.apply("startRenode");
  store.apply("renodeReady");
  store.apply("attachGdb");
  assert.equal(store.getState(), "debugging");
});

test("invalid transition throws", () => {
  const store = new SessionStateStore();
  assert.throws(() => store.apply("attachGdb"), /Invalid transition/);
});

test("history records transitions", () => {
  const store = new SessionStateStore();
  store.apply("connect");
  store.apply("sshOk");
  const history = store.getHistory();
  assert.equal(history.length, 2);
  assert.equal(history[0]?.from, "idle");
  assert.equal(history[1]?.to, "connected");
});
