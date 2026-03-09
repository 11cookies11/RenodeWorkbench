import * as vscode from "vscode";
import { homedir } from "node:os";
import { join } from "node:path";
import { ArtifactSyncConfig } from "./artifact-sync-service";
import { toServerAddress } from "./debug-config-utils";
import { LocalRenodeConfig } from "./local-renode-runtime";
import { RenodeRunConfig } from "./renode-controller";
import { RemoteConfig } from "./remote-executor";
import type { DebugAttachConfig } from "./debug-integration";

export function getRemoteConfig(): RemoteConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  return {
    host: config.get<string>("remote.host", "192.168.31.135"),
    user: config.get<string>("remote.user", "root"),
    port: config.get<number>("remote.port", 22),
    connectTimeoutMs: config.get<number>("remote.connectTimeoutMs", 5000),
    identityFile: config.get<string>("remote.identityFile"),
    password: config.get<string>("remote.password")
  };
}

export function getMode(): "remote" | "local" {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const value = config.get<string>("mode", "remote");
  return value === "local" ? "local" : "remote";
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

export function getRenodeRunConfig(remoteHost: string): RenodeRunConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  return {
    remoteRescPath: config.get<string>(
      "renode.remoteRescPath",
      "/home/orangepi/object/renode_portable/platform.resc"
    ),
    renodeBinary: config.get<string>("renode.binary", "/home/orangepi/object/renode_portable/renode"),
    gdbHost: config.get<string>("renode.gdbHost", remoteHost),
    gdbPort: config.get<number>("renode.gdbPort", 3333),
    readyTimeoutMs: config.get<number>("renode.readyTimeoutMs", 15000),
    readyPollIntervalMs: config.get<number>("renode.readyPollIntervalMs", 500)
  };
}

export function getLocalRenodeConfig(): LocalRenodeConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    throw new Error("No workspace folder is open.");
  }
  return {
    renodeBinary: resolveWorkspaceToken(config.get<string>("local.renodeBinary", "renode"), workspace),
    rescPath: resolveWorkspaceToken(config.get<string>("local.rescPath", "${workspaceFolder}/renode/platform.resc"), workspace),
    cwd: workspace,
    gdbHost: config.get<string>("local.gdbHost", "127.0.0.1"),
    gdbPort: config.get<number>("local.gdbPort", 3333),
    readyTimeoutMs: config.get<number>("local.readyTimeoutMs", 15000),
    readyPollIntervalMs: config.get<number>("local.readyPollIntervalMs", 500)
  };
}

export function getDebugAttachConfig(defaultHost: string, defaultPort: number): DebugAttachConfig {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    throw new Error("No workspace folder is open.");
  }

  const program = resolveWorkspaceToken(
    config.get<string>("gdb.elfPath", "${workspaceFolder}/build/firmware.elf"),
    workspace
  );
  const serverHost = config.get<string>("renode.gdbHost", defaultHost);
  const serverPort = config.get<number>("renode.gdbPort", defaultPort);

  return {
    name: config.get<string>("gdb.debugName", "Debug STM32 on Renode Remote"),
    cwd: workspace,
    program,
    miDebuggerPath: config.get<string>("gdb.path", "arm-none-eabi-gdb"),
    serverAddress: toServerAddress(serverHost, serverPort),
    targetArchitecture: config.get<string>("gdb.targetArchitecture", "arm")
  };
}

function resolveWorkspaceToken(value: string, workspacePath: string): string {
  return value.replace(/\$\{workspaceFolder\}/g, workspacePath).replace(/^~(?=$|[\\/])/, homedir());
}
