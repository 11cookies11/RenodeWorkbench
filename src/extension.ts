import * as vscode from "vscode";
import { SessionStateStore } from "./application/session-state-store";
import { WorkflowOrchestrator } from "./application/workflow-orchestrator";
import {
  getArtifactSyncConfig,
  getDebugAttachConfig,
  getRemoteConfig,
  getRenodeRunConfig
} from "./infrastructure/config";
import { ArtifactSyncService } from "./infrastructure/artifact-sync-service";
import { DebugIntegration } from "./infrastructure/debug-integration";
import { RenodeController } from "./infrastructure/renode-controller";
import { RemoteExecutor } from "./infrastructure/remote-executor";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Renode Workbench");
  const stateStore = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(stateStore);
  const remoteConfig = getRemoteConfig();
  const renodeRunConfig = getRenodeRunConfig(remoteConfig.host);
  const remoteExecutor = new RemoteExecutor(remoteConfig);
  const renodeController = new RenodeController(remoteExecutor, renodeRunConfig);
  const debugIntegration = new DebugIntegration();

  context.subscriptions.push(output);

  const register = (command: string, handler: () => void | Thenable<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, handler));
  };

  register("renodeWorkbench.connectRemote", async () => {
    try {
      await remoteExecutor.checkConnection();
      orchestrator.connectRemote();
      output.appendLine(
        `[ok] connectRemote -> ${stateStore.getState()} (${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port})`
      );
    } catch (error) {
      output.appendLine(`[error] connectRemote: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Connect failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.startSimulation", async () => {
    try {
      const syncConfig = getArtifactSyncConfig();
      const syncService = new ArtifactSyncService(remoteConfig, syncConfig);
      const syncResult = await syncService.syncArtifacts();
      output.appendLine(
        `[ok] syncArtifacts -> elf=${syncResult.elfRemotePath}, resc=${syncResult.rescRemotePath}`
      );
      await renodeController.start();
      output.appendLine("[ok] renodeController.start -> gdb ready");
      orchestrator.startSimulation();
      output.appendLine(`[ok] startSimulation -> ${stateStore.getState()}`);
    } catch (error) {
      output.appendLine(`[error] startSimulation: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Start simulation failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.attachGdb", async () => {
    try {
      const debugConfig = getDebugAttachConfig(renodeRunConfig.gdbHost, renodeRunConfig.gdbPort);
      await debugIntegration.attach(debugConfig);
      orchestrator.attachGdb();
      output.appendLine(`[ok] attachGdb -> ${stateStore.getState()} (${debugConfig.serverAddress})`);
    } catch (error) {
      output.appendLine(`[error] attachGdb: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Attach GDB failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.stopSimulation", async () => {
    try {
      await renodeController.stop();
      output.appendLine("[ok] renodeController.stop");
      orchestrator.stopSimulation();
      output.appendLine(`[ok] stopSimulation -> ${stateStore.getState()}`);
    } catch (error) {
      output.appendLine(`[error] stopSimulation: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Stop simulation failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.showSessionDiagnostics", () => {
    output.show(true);
    output.appendLine(
      `remote=${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port}, timeoutMs=${remoteConfig.connectTimeoutMs}`
    );
    output.appendLine(orchestrator.diagnostics());
  });
}

export function deactivate(): void {}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
