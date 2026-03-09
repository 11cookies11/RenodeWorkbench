import { LocalExecutor } from "./local-executor";
import { waitForTcpOpen } from "./tcp-wait";

export type LocalRenodeConfig = {
  readonly renodeBinary: string;
  readonly rescPath: string;
  readonly cwd?: string;
  readonly gdbHost: string;
  readonly gdbPort: number;
  readonly readyTimeoutMs: number;
  readonly readyPollIntervalMs: number;
};

export class LocalRenodeRuntime {
  public constructor(
    private readonly executor: LocalExecutor,
    private readonly config: LocalRenodeConfig
  ) {}

  public connect(): void {
    // local mode has no SSH handshake; keep the API aligned with remote mode
  }

  public async start(): Promise<void> {
    this.stop();
    this.executor.start(this.config.renodeBinary, buildLocalRenodeArgs(this.config.rescPath), this.config.cwd);
    await waitForTcpOpen(this.config.gdbHost, this.config.gdbPort, this.config.readyTimeoutMs, this.config.readyPollIntervalMs);
  }

  public stop(): void {
    this.executor.stop();
  }
}

export function buildLocalRenodeArgs(rescPath: string): string[] {
  return [rescPath];
}
