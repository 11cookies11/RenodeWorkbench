import { spawn } from "node:child_process";

export type RemoteConfig = {
  readonly host: string;
  readonly user: string;
  readonly port: number;
  readonly connectTimeoutMs: number;
  readonly identityFile?: string;
};

export type CommandResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export class RemoteExecutor {
  public constructor(private readonly config: RemoteConfig) {}

  public async checkConnection(): Promise<void> {
    const result = await this.runCommand("echo connected");
    if (result.code !== 0) {
      throw new Error(`SSH check failed: ${result.stderr || "unknown error"}`);
    }
  }

  public runCommand(command: string): Promise<CommandResult> {
    const args = buildSshArgs(this.config, command);

    return new Promise<CommandResult>((resolve, reject) => {
      const child = spawn("ssh", args, { windowsHide: true });
      let stdout = "";
      let stderr = "";

      child.stdout.on("data", (data) => {
        stdout += data.toString();
      });
      child.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      child.on("error", (error) => {
        reject(error);
      });
      child.on("close", (code) => {
        resolve({
          code: code ?? -1,
          stdout,
          stderr
        });
      });
    });
  }
}

export function buildSshArgs(config: RemoteConfig, command: string): string[] {
  const args = [
    "-p",
    String(config.port),
    "-o",
    `ConnectTimeout=${Math.max(1, Math.floor(config.connectTimeoutMs / 1000))}`,
    "-o",
    "StrictHostKeyChecking=accept-new",
    `${config.user}@${config.host}`,
    command
  ];
  if (config.identityFile) {
    args.splice(4, 0, "-i", config.identityFile);
  }
  return args;
}
