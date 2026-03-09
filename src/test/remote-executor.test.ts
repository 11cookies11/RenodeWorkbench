import test from "node:test";
import assert from "node:assert/strict";
import { buildSshArgs } from "../infrastructure/remote-executor";

test("buildSshArgs formats ssh arguments", () => {
  const args = buildSshArgs(
    {
      host: "192.168.31.135",
      user: "root",
      port: 2222,
      connectTimeoutMs: 5000
    },
    "echo connected"
  );

  assert.deepEqual(args, [
    "-p",
    "2222",
    "-o",
    "ConnectTimeout=5",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "root@192.168.31.135",
    "echo connected"
  ]);
});

test("buildSshArgs clamps timeout to at least one second", () => {
  const args = buildSshArgs(
    {
      host: "localhost",
      user: "tester",
      port: 22,
      connectTimeoutMs: 500
    },
    "true"
  );
  assert.equal(args[3], "ConnectTimeout=1");
});

test("buildSshArgs includes identity file when configured", () => {
  const args = buildSshArgs(
    {
      host: "localhost",
      user: "tester",
      port: 22,
      connectTimeoutMs: 5000,
      identityFile: "C:/Users/test/.ssh/id_ed25519"
    },
    "true"
  );
  assert.deepEqual(args, [
    "-p",
    "22",
    "-o",
    "ConnectTimeout=5",
    "-i",
    "C:/Users/test/.ssh/id_ed25519",
    "-o",
    "StrictHostKeyChecking=accept-new",
    "tester@localhost",
    "true"
  ]);
});
