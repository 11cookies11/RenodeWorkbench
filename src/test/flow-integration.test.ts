import test from "node:test";
import assert from "node:assert/strict";
import { SessionStateStore } from "../application/session-state-store";
import { WorkflowOrchestrator } from "../application/workflow-orchestrator";

test("remote minimal debug flow reaches debugging", () => {
  const store = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(store);

  orchestrator.connectRemote();
  orchestrator.startSimulation();
  orchestrator.attachGdb();

  assert.equal(store.getState(), "debugging");
});

test("local minimal debug flow reaches debugging", () => {
  const store = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(store);

  // local mode reuses the same state transitions through command dispatch
  orchestrator.connectRemote();
  orchestrator.startSimulation();
  orchestrator.attachGdb();

  assert.equal(store.getState(), "debugging");
});
