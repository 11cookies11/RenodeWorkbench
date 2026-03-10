import { access } from "node:fs/promises";
import { basename } from "node:path";
import { spawn } from "node:child_process";
import { buildSshArgs, RemoteConfig } from "./remote-executor";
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
    await this.ensureRemoteWorkspace();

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

  private async ensureRemoteWorkspace(): Promise<void> {
    this.logger?.onProgress?.(`ensure remote workspace ${this.syncConfig.remoteWorkspaceDir}`);
    if (this.remoteConfig.password || this.remoteConfig.identityFile) {
      await withSshClient(this.remoteConfig, async (client) => {
        const sftp = await openSftp(client);
        await ensureSftpDirectory(sftp, this.syncConfig.remoteWorkspaceDir);
      });
      return;
    }

    const command = `mkdir -p "${this.syncConfig.remoteWorkspaceDir.replace(/"/g, '\\"')}"`;
    const args = buildSshArgs(this.remoteConfig, command);
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ssh", args, { windowsHide: true });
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
        reject(new Error(`ssh mkdir failed (${code}): ${stderr || "unknown error"}`));
      });
    });
  }
}

async function ensureReadable(filePath: string): Promise<void> {
  await access(filePath);
}

async function ensureSftpDirectory(sftp: Awaited<ReturnType<typeof openSftp>>, directory: string): Promise<void> {
  const normalized = directory.replace(/\\/g, "/");
  const segments = normalized.split("/").filter((segment) => segment.length > 0);
  let current = normalized.startsWith("/") ? "/" : "";

  for (const segment of segments) {
    current = current === "/" ? `/${segment}` : current ? `${current}/${segment}` : segment;
    await new Promise<void>((resolve, reject) => {
      sftp.stat(current, (statError) => {
        if (!statError) {
          resolve();
          return;
        }
        sftp.mkdir(current, (mkdirError) => {
          if (!mkdirError || String(mkdirError.message || "").includes("Failure")) {
            resolve();
            return;
          }
          reject(mkdirError);
        });
      });
    });
  }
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
