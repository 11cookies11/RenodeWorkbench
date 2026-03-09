import { access } from "node:fs/promises";
import { basename } from "node:path";
import { spawn } from "node:child_process";
import { RemoteConfig } from "./remote-executor";

export type ArtifactSyncConfig = {
  readonly localElfPath: string;
  readonly localRescPath: string;
  readonly remoteWorkspaceDir: string;
};

export type SyncResult = {
  readonly elfRemotePath: string;
  readonly rescRemotePath: string;
};

export class ArtifactSyncService {
  public constructor(
    private readonly remoteConfig: RemoteConfig,
    private readonly syncConfig: ArtifactSyncConfig
  ) {}

  public async syncArtifacts(): Promise<SyncResult> {
    await ensureReadable(this.syncConfig.localElfPath);
    await ensureReadable(this.syncConfig.localRescPath);

    const elfRemotePath = `${this.syncConfig.remoteWorkspaceDir}/${basename(this.syncConfig.localElfPath)}`;
    const rescRemotePath = `${this.syncConfig.remoteWorkspaceDir}/${basename(this.syncConfig.localRescPath)}`;

    await this.copyWithScp(this.syncConfig.localElfPath, elfRemotePath);
    await this.copyWithScp(this.syncConfig.localRescPath, rescRemotePath);

    return { elfRemotePath, rescRemotePath };
  }

  private copyWithScp(localPath: string, remotePath: string): Promise<void> {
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
}

async function ensureReadable(filePath: string): Promise<void> {
  await access(filePath);
}

export function buildScpArgs(config: RemoteConfig, localPath: string, remotePath: string): string[] {
  const args = [
    "-P",
    String(config.port),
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
