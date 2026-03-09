import * as vscode from "vscode";
import { DiagnosticsService } from "./application/diagnostics-service";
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
import { probeTcpOpen } from "./infrastructure/tcp-wait";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Renode Workbench");
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  const stateStore = new SessionStateStore();
  const orchestrator = new WorkflowOrchestrator(stateStore);
  const diagnostics = new DiagnosticsService();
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

  const logLine = (line: string) => {
    output.appendLine(line);
    diagnostics.recordLog(line);
  };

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
      const line =
        mode === "remote"
          ? `[ok] connectRemote -> ${stateStore.getState()} (${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port})`
          : `[ok] connectRemote(local) -> ${stateStore.getState()}`;
      logLine(line);
      diagnostics.recordCommand("connectRemote", "ok", line);
    } catch (error) {
      const line = `[error] connectRemote: ${formatError(error)}`;
      logLine(line);
      diagnostics.recordCommand("connectRemote", "error", formatError(error));
      void vscode.window.showErrorMessage(`Connect failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.startSimulation", async () => {
    try {
      if (mode === "remote") {
        const syncConfig = getArtifactSyncConfig();
        const syncService = new ArtifactSyncService(remoteConfig, syncConfig);
        const syncResult = await syncService.syncArtifacts();
        logLine(
          `[ok] syncArtifacts -> elf=${syncResult.elfRemotePath}, resc=${syncResult.rescRemotePath}`
        );
        await renodeController.start();
        logLine("[ok] renodeController.start -> gdb ready");
      } else {
        await localRuntime.start();
        logLine("[ok] localRuntime.start -> gdb ready");
      }
      orchestrator.startSimulation();
      const line = `[ok] startSimulation -> ${stateStore.getState()}`;
      logLine(line);
      diagnostics.recordCommand("startSimulation", "ok", line);
    } catch (error) {
      logLine(`[error] startSimulation: ${formatError(error)}`);
      diagnostics.recordCommand("startSimulation", "error", formatError(error));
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
      const line = `[ok] attachGdb -> ${stateStore.getState()} (${debugConfig.serverAddress})`;
      logLine(line);
      diagnostics.recordCommand("attachGdb", "ok", line);
    } catch (error) {
      logLine(`[error] attachGdb: ${formatError(error)}`);
      diagnostics.recordCommand("attachGdb", "error", formatError(error));
      void vscode.window.showErrorMessage(`Attach GDB failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.stopSimulation", async () => {
    try {
      if (mode === "remote") {
        await renodeController.stop();
        logLine("[ok] renodeController.stop");
      } else {
        localRuntime.stop();
        logLine("[ok] localRuntime.stop");
      }
      orchestrator.stopSimulation();
      const line = `[ok] stopSimulation -> ${stateStore.getState()}`;
      logLine(line);
      diagnostics.recordCommand("stopSimulation", "ok", line);
    } catch (error) {
      logLine(`[error] stopSimulation: ${formatError(error)}`);
      diagnostics.recordCommand("stopSimulation", "error", formatError(error));
      void vscode.window.showErrorMessage(`Stop simulation failed: ${formatError(error)}`);
    }
  });

  register("renodeWorkbench.showSessionDiagnostics", () => {
    output.show(true);
    const header =
      mode === "remote"
        ? `mode=remote remote=${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port}, timeoutMs=${remoteConfig.connectTimeoutMs}`
        : `mode=local renode=${localRunConfig.renodeBinary} resc=${localRunConfig.rescPath}`;
    output.appendLine(diagnostics.render(header, orchestrator.diagnostics()));
  });

  void recoverSession(mode, remoteExecutor, orchestrator, renodeRunConfig, diagnostics, logLine);
}

export function deactivate(): void {}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

async function recoverSession(
  mode: "remote" | "local",
  remoteExecutor: RemoteExecutor,
  orchestrator: WorkflowOrchestrator,
  renodeRunConfig: { gdbHost: string; gdbPort: number },
  diagnostics: DiagnosticsService,
  logLine: (line: string) => void
): Promise<void> {
  try {
    if (mode !== "remote") {
      return;
    }
    await remoteExecutor.checkConnection();
    const running = await remoteExecutor.runCommand("pgrep -x renode");
    if (running.code !== 0) {
      return;
    }
    orchestrator.recoverConnected();
    const gdbReady = await probeTcpOpen(renodeRunConfig.gdbHost, renodeRunConfig.gdbPort, 800);
    if (gdbReady) {
      orchestrator.recoverRenodeReady();
    }
    const line = gdbReady
      ? `[ok] recovery -> renodeReady (${renodeRunConfig.gdbHost}:${renodeRunConfig.gdbPort})`
      : "[ok] recovery -> connected (renode running without ready gdb port)";
    logLine(line);
    diagnostics.recordCommand("recovery", "ok", line);
  } catch (error) {
    diagnostics.recordCommand("recovery", "error", formatError(error));
    logLine(`[error] recovery: ${formatError(error)}`);
  }
}
