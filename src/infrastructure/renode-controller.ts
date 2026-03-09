import { RemoteExecutor } from "./remote-executor";
import { waitForTcpOpen } from "./tcp-wait";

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
    await waitForTcpOpen(this.config.gdbHost, this.config.gdbPort, this.config.readyTimeoutMs, this.config.readyPollIntervalMs);
  }
}

export function buildRenodeStartCommand(renodeBinary: string, remoteRescPath: string): string {
  return `nohup ${renodeBinary} --disable-gui --hide-monitor --execute "i @${remoteRescPath}" > /tmp/renode-workbench.log 2>&1 < /dev/null &`;
}
