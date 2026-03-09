import test from "node:test";
import assert from "node:assert/strict";
import { SshTunnelManager, type SshTunnelConfig, type SshTunnelHandle } from "../infrastructure/ssh-tunnel";

test("reuses alive tunnel and recreates when closed", async () => {
  let createCount = 0;
  const closedCallbacks: Array<() => void> = [];

  const opener = async (_config: SshTunnelConfig, onClosed: () => void): Promise<SshTunnelHandle> => {
    createCount += 1;
    closedCallbacks.push(onClosed);
    let alive = true;
    return {
      localHost: "127.0.0.1",
      localPort: 3000 + createCount,
      isAlive: () => alive,
      close: async () => {
        if (!alive) {
          return;
        }
        alive = false;
        onClosed();
      }
    };
  };

  const manager = new SshTunnelManager(opener);
  const config: SshTunnelConfig = {
    remote: {
      host: "10.0.0.2",
      user: "root",
      port: 22,
      connectTimeoutMs: 5000
    },
    remoteHost: "127.0.0.1",
    remotePort: 3333
  };

  const first = await manager.ensure("s1", config);
  const second = await manager.ensure("s1", config);
  assert.equal(first.localPort, second.localPort);
  assert.equal(createCount, 1);

  await first.close();
  assert.equal(first.isAlive(), false);

  const third = await manager.ensure("s1", config);
  assert.notEqual(third.localPort, first.localPort);
  assert.equal(createCount, 2);
  assert.equal(closedCallbacks.length, 2);
});

