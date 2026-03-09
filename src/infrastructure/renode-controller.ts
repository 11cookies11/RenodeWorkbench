import net from "node:net";
import { RemoteExecutor } from "./remote-executor";

export type RenodeRunConfig = {
  readonly remoteRescPath: string;
  readonly renodeBinary: string;
  readonly gdbHost: string;
  readonly gdbPort: number;
  readonly readyTimeoutMs: number;
  readonly readyPollIntervalMs: number;
};

export class RenodeController {
  public constructor(
    private readonly executor: RemoteExecutor,
    private readonly config: RenodeRunConfig
  ) {}

  public async stop(): Promise<void> {
    await this.executor.runCommand("pkill renode || true");
  }

  public async start(): Promise<void> {
    await this.stop();
    const command = buildRenodeStartCommand(this.config.renodeBinary, this.config.remoteRescPath);
    const result = await this.executor.runCommand(command);
    if (result.code !== 0) {
      throw new Error(`Renode start failed: ${result.stderr || "unknown error"}`);
    }
    await waitForTcpOpen(
      this.config.gdbHost,
      this.config.gdbPort,
      this.config.readyTimeoutMs,
      this.config.readyPollIntervalMs
    );
  }
}

export function buildRenodeStartCommand(renodeBinary: string, remoteRescPath: string): string {
  return `nohup ${renodeBinary} ${remoteRescPath} > /tmp/renode-workbench.log 2>&1 &`;
}

async function waitForTcpOpen(
  host: string,
  port: number,
  timeoutMs: number,
  pollIntervalMs: number
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "timeout";

  while (Date.now() < deadline) {
    try {
      await tryConnect(host, port, Math.min(1000, pollIntervalMs));
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(pollIntervalMs);
    }
  }

  throw new Error(`GDB port is not ready (${host}:${port}): ${lastError}`);
}

function tryConnect(host: string, port: number, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const done = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      callback();
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(resolve));
    socket.once("timeout", () => done(() => reject(new Error("connect timeout"))));
    socket.once("error", (error) => done(() => reject(error)));
    socket.connect(port, host);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
