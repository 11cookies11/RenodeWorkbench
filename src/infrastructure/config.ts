import * as vscode from "vscode";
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
