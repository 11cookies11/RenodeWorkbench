import test from "node:test";
import assert from "node:assert/strict";
import { DiagnosticsService } from "../application/diagnostics-service";

test("diagnostics service records and renders entries", () => {
  const diagnostics = new DiagnosticsService(3, 3);
  diagnostics.recordLog("line1");
  diagnostics.recordLog("line2");
  diagnostics.recordCommand("connectRemote", "ok", "connected");
  const text = diagnostics.render("mode=remote", "state=connected");
  assert.match(text, /mode=remote/);
  assert.match(text, /state=connected/);
  assert.match(text, /connectRemote/);
  assert.match(text, /line1/);
});

test("diagnostics service trims old records", () => {
  const diagnostics = new DiagnosticsService(2, 2);
  diagnostics.recordLog("l1");
  diagnostics.recordLog("l2");
  diagnostics.recordLog("l3");
  diagnostics.recordCommand("c1", "ok", "d1");
  diagnostics.recordCommand("c2", "ok", "d2");
  diagnostics.recordCommand("c3", "ok", "d3");
  const text = diagnostics.render("h", "s");
  assert.doesNotMatch(text, /l1/);
  assert.match(text, /l2/);
  assert.match(text, /l3/);
  assert.doesNotMatch(text, /c1/);
  assert.match(text, /c2/);
  assert.match(text, /c3/);
});
