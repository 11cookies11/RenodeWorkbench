import * as vscode from "vscode";
import { homedir } from "node:os";
import { join } from "node:path";
import { ArtifactSyncConfig } from "./artifact-sync-service";
import { RemoteConfig } from "./remote-executor";

export function getRemoteConfig(): RemoteConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  return {
    host: config.get<string>("remote.host", "192.168.31.135"),
    user: config.get<string>("remote.user", "root"),
    port: config.get<number>("remote.port", 22),
    connectTimeoutMs: config.get<number>("remote.connectTimeoutMs", 5000)
  };
}

export function getArtifactSyncConfig(): ArtifactSyncConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    throw new Error("No workspace folder is open.");
  }

  const defaultElfPath = join(workspace, "build", "firmware.elf");
  const defaultRescPath = join(workspace, "renode", "platform.resc");
  const localElfPath = resolveWorkspaceToken(config.get<string>("sync.localElfPath", defaultElfPath), workspace);
  const localRescPath = resolveWorkspaceToken(config.get<string>("sync.localRescPath", defaultRescPath), workspace);
  const remoteWorkspaceDir = config.get<string>("remote.workspaceDir", "/home/orangepi/object/renode_portable");

  return {
    localElfPath,
    localRescPath,
    remoteWorkspaceDir
  };
}

function resolveWorkspaceToken(value: string, workspacePath: string): string {
  return value.replace(/\$\{workspaceFolder\}/g, workspacePath).replace(/^~(?=$|[\\/])/, homedir());
}
