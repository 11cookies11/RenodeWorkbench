import * as vscode from "vscode";
import { toServerAddress } from "./debug-config-utils";

export type DebugAttachConfig = {
  readonly name: string;
  readonly cwd: string;
  readonly program: string;
  readonly miDebuggerPath: string;
  readonly serverAddress: string;
  readonly targetArchitecture: string;
};

export class DebugIntegration {
  public async attach(config: DebugAttachConfig): Promise<void> {
    const debugConfig: vscode.DebugConfiguration = {
      name: config.name,
      type: "cppdbg",
      request: "launch",
      cwd: config.cwd,
      program: config.program,
      miDebuggerPath: config.miDebuggerPath,
      miDebuggerServerAddress: config.serverAddress,
      stopAtEntry: true,
      externalConsole: false,
      targetArchitecture: config.targetArchitecture
    };

    const started = await vscode.debug.startDebugging(undefined, debugConfig);
    if (!started) {
      throw new Error("Failed to start VS Code debug session.");
    }
  }
}
export { toServerAddress };
