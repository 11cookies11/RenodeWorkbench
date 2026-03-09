import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { waitForTcpOpen } from "../infrastructure/tcp-wait";
import { ArtifactSyncService } from "../infrastructure/artifact-sync-service";

test("timeout/port conflict style failure: waitForTcpOpen fails on closed port", async () => {
  await assert.rejects(
    () => waitForTcpOpen("127.0.0.1", 6553, 200, 50),
    /GDB port is not ready/
  );
});

test("waitForTcpOpen succeeds when port opens", async () => {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => resolve());
    server.once("error", reject);
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("Failed to get server port.");
  }

  await waitForTcpOpen("127.0.0.1", address.port, 1000, 50);
  server.close();
});

test("path error: syncArtifacts fails when ELF/RESC is missing", async () => {
  const service = new ArtifactSyncService(
    {
      host: "127.0.0.1",
      user: "root",
      port: 22,
      connectTimeoutMs: 500
    },
    {
      localElfPath: "not-found.elf",
      localRescPath: "not-found.resc",
      remoteWorkspaceDir: "/tmp"
    }
  );

  await assert.rejects(() => service.syncArtifacts());
});
