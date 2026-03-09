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
  isAlive: () => boolean;
  close: () => Promise<void>;
};

type LiveTunnel = {
  readonly handle: SshTunnelHandle;
};

type OpenTunnelFn = (
  config: SshTunnelConfig,
  onClosed: () => void
) => Promise<SshTunnelHandle>;

export class SshTunnelManager {
  private readonly tunnels = new Map<string, LiveTunnel>();
  private readonly inflight = new Map<string, Promise<SshTunnelHandle>>();

  public constructor(private readonly opener: OpenTunnelFn = openSshTunnel) {}

  public async ensure(sessionId: string, config: SshTunnelConfig): Promise<SshTunnelHandle> {
    const existing = this.tunnels.get(sessionId);
    if (existing && existing.handle.isAlive()) {
      return existing.handle;
    }
    if (existing) {
      this.tunnels.delete(sessionId);
      await existing.handle.close();
    }

    const pending = this.inflight.get(sessionId);
    if (pending) {
      return pending;
    }

    const build = this.opener(config, () => {
      const tracked = this.tunnels.get(sessionId);
      if (tracked && !tracked.handle.isAlive()) {
        this.tunnels.delete(sessionId);
      }
    })
      .then((handle) => {
        this.tunnels.set(sessionId, { handle });
        return handle;
      })
      .finally(() => {
        this.inflight.delete(sessionId);
      });

    this.inflight.set(sessionId, build);
    return build;
  }

  public async close(sessionId: string): Promise<void> {
    const pending = this.inflight.get(sessionId);
    if (pending) {
      await pending.catch(() => undefined);
    }

    const existing = this.tunnels.get(sessionId);
    if (!existing) {
      return;
    }
    this.tunnels.delete(sessionId);
    await existing.handle.close();
  }

  public async closeAll(): Promise<void> {
    const pending = [...this.inflight.values()];
    if (pending.length > 0) {
      await Promise.allSettled(pending);
    }

    const entries = [...this.tunnels.entries()];
    this.tunnels.clear();
    for (const [, tunnel] of entries) {
      await tunnel.handle.close();
    }
  }
}

async function openSshTunnel(config: SshTunnelConfig, onClosed: () => void): Promise<SshTunnelHandle> {
  const localHost = config.localHost ?? "127.0.0.1";
  const localPort = config.localPort ?? 0;
  const client = new Client();
  const connect = await buildConnectConfig(config.remote);
  connect.keepaliveInterval = 10_000;
  connect.keepaliveCountMax = 3;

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

  let alive = true;
  let closePromise: Promise<void> | undefined;
  const markClosed = () => {
    if (!alive) {
      return;
    }
    alive = false;
    onClosed();
    void closeServer(server);
  };

  client.on("close", () => {
    markClosed();
  });
  client.on("error", () => {
    markClosed();
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error) => {
      markClosed();
      reject(error);
    });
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
    isAlive: () => alive,
    close: async () => {
      if (closePromise) {
        return closePromise;
      }
      closePromise = (async () => {
        markClosed();
        await closeServer(server);
        client.end();
      })();
      return closePromise;
    }
  };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}
