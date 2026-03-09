import { spawn } from "node:child_process";
import { withSshClient } from "./ssh2-client";

export type RemoteConfig = {
  readonly host: string;
  readonly user: string;
  readonly port: number;
  readonly connectTimeoutMs: number;
  readonly identityFile?: string;
  readonly password?: string;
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
    if (this.config.password || this.config.identityFile) {
      return this.runCommandViaSsh2(command);
    }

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

  private runCommandViaSsh2(command: string): Promise<CommandResult> {
    return withSshClient(this.config, (client) => {
      return new Promise<CommandResult>((resolve, reject) => {
        client.exec(command, (error, stream) => {
          if (error) {
            reject(error);
            return;
          }
          let stdout = "";
          let stderr = "";
          let exitCode = 0;

          stream.on("data", (data: Buffer) => {
            stdout += data.toString();
          });
          stream.stderr.on("data", (data: Buffer) => {
            stderr += data.toString();
          });
          stream.on("close", (code: number | undefined) => {
            exitCode = code ?? 0;
            resolve({
              code: exitCode,
              stdout,
              stderr
            });
          });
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
