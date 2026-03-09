import test from "node:test";
import assert from "node:assert/strict";
import { SessionStateStore } from "../application/session-state-store";
import { WorkflowOrchestrator } from "../application/workflow-orchestrator";

test("recoverConnected moves idle state to connected", () => {
  const store = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(store);
  orchestrator.recoverConnected();
  assert.equal(store.getState(), "connected");
});

test("recoverRenodeReady moves idle state to renodeReady", () => {
  const store = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(store);
  orchestrator.recoverRenodeReady();
  assert.equal(store.getState(), "renodeReady");
});
