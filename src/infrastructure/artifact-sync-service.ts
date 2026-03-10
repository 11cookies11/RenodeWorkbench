import { access } from "node:fs/promises";
import { basename } from "node:path";
import { spawn } from "node:child_process";
import { RemoteConfig } from "./remote-executor";
import { openSftp, withSshClient } from "./ssh2-client";

export type ArtifactSyncConfig = {
  readonly localElfPath: string;
  readonly localRescPath: string;
  readonly remoteWorkspaceDir: string;
};

export type SyncResult = {
  readonly elfRemotePath: string;
  readonly rescRemotePath: string;
};

export type ArtifactSyncLogger = {
  readonly onProgress?: (message: string) => void;
};

export class ArtifactSyncService {
  public constructor(
    private readonly remoteConfig: RemoteConfig,
    private readonly syncConfig: ArtifactSyncConfig,
    private readonly logger?: ArtifactSyncLogger
  ) {}

  public async syncArtifacts(): Promise<SyncResult> {
    await ensureReadable(this.syncConfig.localElfPath);
    await ensureReadable(this.syncConfig.localRescPath);

    const elfRemotePath = `${this.syncConfig.remoteWorkspaceDir}/${basename(this.syncConfig.localElfPath)}`;
    const rescRemotePath = `${this.syncConfig.remoteWorkspaceDir}/${basename(this.syncConfig.localRescPath)}`;

    this.logger?.onProgress?.(`upload ${this.syncConfig.localElfPath} -> ${elfRemotePath}`);
    await this.copyWithScp(this.syncConfig.localElfPath, elfRemotePath);
    this.logger?.onProgress?.(`upload ${this.syncConfig.localRescPath} -> ${rescRemotePath}`);
    await this.copyWithScp(this.syncConfig.localRescPath, rescRemotePath);

    return { elfRemotePath, rescRemotePath };
  }

  private copyWithScp(localPath: string, remotePath: string): Promise<void> {
    if (this.remoteConfig.password || this.remoteConfig.identityFile) {
      return this.copyWithSftp(localPath, remotePath);
    }

    const args = buildScpArgs(this.remoteConfig, localPath, remotePath);
    return new Promise<void>((resolve, reject) => {
      const child = spawn("scp", args, { windowsHide: true });
      let stderr = "";
      child.stderr.on("data", (data) => {
        stderr += data.toString();
      });
      child.on("error", (error) => {
        reject(error);
      });
      child.on("close", (code) => {
        if (code === 0) {
          resolve();
          return;
        }
        reject(new Error(`scp failed (${code}): ${stderr || "unknown error"}`));
      });
    });
  }

  private copyWithSftp(localPath: string, remotePath: string): Promise<void> {
    return withSshClient(this.remoteConfig, async (client) => {
      const sftp = await openSftp(client);
      await new Promise<void>((resolve, reject) => {
        sftp.fastPut(localPath, remotePath, (error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    });
  }
}

async function ensureReadable(filePath: string): Promise<void> {
  await access(filePath);
}

export function buildScpArgs(config: RemoteConfig, localPath: string, remotePath: string): string[] {
  const args = [
    "-P",
    String(config.port),
    "-o",
    `ConnectTimeout=${Math.max(1, Math.floor(config.connectTimeoutMs / 1000))}`,
    "-o",
    "BatchMode=yes",
    "-o",
    "StrictHostKeyChecking=accept-new",
    localPath,
    `${config.user}@${config.host}:${remotePath}`
  ];
  if (config.identityFile) {
    args.splice(2, 0, "-i", config.identityFile);
  }
  return args;
}
