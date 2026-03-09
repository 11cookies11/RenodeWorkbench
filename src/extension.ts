import * as vscode from "vscode";
import { SessionStateStore } from "./application/session-state-store";
import { WorkflowOrchestrator } from "./application/workflow-orchestrator";
import {
  getArtifactSyncConfig,
  getDebugAttachConfig,
  getLocalRenodeConfig,
  getMode,
  getRemoteConfig,
  getRenodeRunConfig
} from "./infrastructure/config";
import { ArtifactSyncService } from "./infrastructure/artifact-sync-service";
import { DebugIntegration } from "./infrastructure/debug-integration";
import { LocalExecutor } from "./infrastructure/local-executor";
import { LocalRenodeRuntime } from "./infrastructure/local-renode-runtime";
import { RenodeController } from "./infrastructure/renode-controller";
import { RemoteExecutor } from "./infrastructure/remote-executor";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Renode Workbench");
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  const stateStore = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(stateStore);
  const mode = getMode();
  const remoteConfig = getRemoteConfig();
  const renodeRunConfig = getRenodeRunConfig(remoteConfig.host);
  const localRunConfig = getLocalRenodeConfig();
  const remoteExecutor = new RemoteExecutor(remoteConfig);
  const renodeController = new RenodeController(remoteExecutor, renodeRunConfig);
  const localRuntime = new LocalRenodeRuntime(new LocalExecutor(), localRunConfig);
  const debugIntegration = new DebugIntegration();

  context.subscriptions.push(output, statusBar);

  const refreshUi = async () => {
    const state = stateStore.getState();
    statusBar.text = `Renode: ${state}`;
    statusBar.show();
    await vscode.commands.executeCommand("setContext", "renodeWorkbench.canStart", stateStore.can("startRenode"));
    await vscode.commands.executeCommand("setContext", "renodeWorkbench.canAttach", stateStore.can("attachGdb"));
    await vscode.commands.executeCommand(
      "setContext",
      "renodeWorkbench.canStop",
      state === "renodeReady" || state === "debugging"
    );
  };
  context.subscriptions.push({ dispose: stateStore.onChange(() => void refreshUi()) });
  void refreshUi();

  const register = (command: string, handler: () => void | Thenable<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, handler));
  };

  register("renodeWorkbench.connectRemote", async () => {
    try {
      if (mode === "remote") {
        await remoteExecutor.checkConnection();
      } else {
        localRuntime.connect();
      }
      orchestrator.connectRemote();
      output.appendLine(
        mode === "remote"
          ? `[ok] connectRemote -> ${stateStore.getState()} (${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port})`
          : `[ok] connectRemote(local) -> ${stateStore.getState()}`
      );
    } catch (error) {
      output.appendLine(`[error] connectRemote: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Connect failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.startSimulation", async () => {
    try {
      if (mode === "remote") {
        const syncConfig = getArtifactSyncConfig();
        const syncService = new ArtifactSyncService(remoteConfig, syncConfig);
        const syncResult = await syncService.syncArtifacts();
        output.appendLine(
          `[ok] syncArtifacts -> elf=${syncResult.elfRemotePath}, resc=${syncResult.rescRemotePath}`
        );
        await renodeController.start();
        output.appendLine("[ok] renodeController.start -> gdb ready");
      } else {
        await localRuntime.start();
        output.appendLine("[ok] localRuntime.start -> gdb ready");
      }
      orchestrator.startSimulation();
      output.appendLine(`[ok] startSimulation -> ${stateStore.getState()}`);
    } catch (error) {
      output.appendLine(`[error] startSimulation: ${formatError(error)}`);
      void vscode.window.showErrorMessage(`Start simulation failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.attachGdb", async () => {
    try {
      const debugConfig = getDebugAttachConfig(
        mode === "remote" ? renodeRunConfig.gdbHost : localRunConfig.gdbHost,
        mode === "remote" ? renodeRunConfig.gdbPort : localRunConfig.gdbPort
      );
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
      if (mode === "remote") {
        await renodeController.stop();
        output.appendLine("[ok] renodeController.stop");
      } else {
        localRuntime.stop();
        output.appendLine("[ok] localRuntime.stop");
      }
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
      mode === "remote"
        ? `mode=remote remote=${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port}, timeoutMs=${remoteConfig.connectTimeoutMs}`
        : `mode=local renode=${localRunConfig.renodeBinary} resc=${localRunConfig.rescPath}`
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
