import { createServer, type Server } from "node:net";
import { Client } from "ssh2";
import { buildConnectConfig } from "./ssh2-client";
import type { RemoteConfig } from "./remote-executor";

export type SshTunnelConfig = {
  readonly remote: RemoteConfig;
  readonly remoteHost: string;
  readonly remotePort: number;
  readonly localHost?: string;
  readonly localPort?: number;
};

export type SshTunnelHandle = {
  readonly localHost: string;
  readonly localPort: number;
  close: () => Promise<void>;
};

type LiveTunnel = {
  readonly handle: SshTunnelHandle;
};

export class SshTunnelManager {
  private readonly tunnels = new Map<string, LiveTunnel>();

  public async ensure(sessionId: string, config: SshTunnelConfig): Promise<SshTunnelHandle> {
    const existing = this.tunnels.get(sessionId);
    if (existing) {
      return existing.handle;
    }

    const handle = await openSshTunnel(config);
    this.tunnels.set(sessionId, { handle });
    return handle;
  }

  public async close(sessionId: string): Promise<void> {
    const existing = this.tunnels.get(sessionId);
    if (!existing) {
      return;
    }
    this.tunnels.delete(sessionId);
    await existing.handle.close();
  }

  public async closeAll(): Promise<void> {
    const entries = [...this.tunnels.entries()];
    this.tunnels.clear();
    for (const [, tunnel] of entries) {
      await tunnel.handle.close();
    }
  }
}

async function openSshTunnel(config: SshTunnelConfig): Promise<SshTunnelHandle> {
  const localHost = config.localHost ?? "127.0.0.1";
  const localPort = config.localPort ?? 0;
  const client = new Client();
  const connect = await buildConnectConfig(config.remote);

  await new Promise<void>((resolve, reject) => {
    client.once("ready", () => resolve());
    client.once("error", (error) => reject(error));
    client.connect(connect);
  });

  const server = createServer((socket) => {
    client.forwardOut(
      socket.remoteAddress ?? "127.0.0.1",
      socket.remotePort ?? 0,
      config.remoteHost,
      config.remotePort,
      (error, stream) => {
        if (error) {
          socket.destroy(error);
          return;
        }
        socket.pipe(stream).pipe(socket);
        socket.on("error", () => stream.destroy());
        stream.on("error", () => socket.destroy());
      }
    );
  });

  client.once("close", () => {
    server.close();
  });
  client.once("error", () => {
    server.close();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error) => reject(error));
    server.listen(localPort, localHost, () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    await closeServer(server);
    client.end();
    throw new Error("Failed to allocate local SSH tunnel port.");
  }

  return {
    localHost: address.address,
    localPort: address.port,
    close: async () => {
      await closeServer(server);
      client.end();
    }
  };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

