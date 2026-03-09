import { access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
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
import { ControlPanel } from "./ui/control-panel";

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
  const panel = new ControlPanel();
  let panelMessageDisposable: vscode.Disposable | undefined;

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
    panel.update({
      mode,
      status: state,
      logs: diagnostics.getRecentLogs(12),
      commands: diagnostics.getRecentCommands(12).map((item) => `[${item.status}] ${item.command}: ${item.detail}`)
    });
  };
  context.subscriptions.push({ dispose: stateStore.onChange(() => void refreshUi()) });
  void refreshUi();

  const logLine = (line: string) => {
    output.appendLine(line);
    diagnostics.recordLog(line);
  };

  const reportCommand = (name: string, status: "ok" | "error", detail: string) => {
    diagnostics.recordCommand(name, status, detail);
  };

  const showCommandError = (action: string, error: unknown) => {
    const message = formatErrorWithHint(error);
    logLine(`[error] ${action}: ${message}`);
    reportCommand(action, "error", message);
    void vscode.window.showErrorMessage(`${action} failed: ${message}`);
  };

  const connectAction = async () => {
    if (mode === "remote") {
      await remoteExecutor.checkConnection();
      const line = `[ok] connectRemote -> ${stateStore.getState()} (${remoteConfig.user}@${remoteConfig.host}:${remoteConfig.port})`;
      orchestrator.connectRemote();
      logLine(line);
      reportCommand("connectRemote", "ok", line);
      return;
    }
    localRuntime.connect();
    orchestrator.connectRemote();
    const line = `[ok] connectRemote(local) -> ${stateStore.getState()}`;
    logLine(line);
    reportCommand("connectRemote", "ok", line);
  };

  const startAction = async () => {
    if (mode === "remote") {
      const syncConfig = getArtifactSyncConfig();
      const syncService = new ArtifactSyncService(remoteConfig, syncConfig);
      const syncResult = await syncService.syncArtifacts();
      logLine(`[ok] syncArtifacts -> elf=${syncResult.elfRemotePath}, resc=${syncResult.rescRemotePath}`);
      await renodeController.start();
      logLine("[ok] renodeController.start -> gdb ready");
    } else {
      await localRuntime.start();
      logLine("[ok] localRuntime.start -> gdb ready");
    }
    orchestrator.startSimulation();
    const line = `[ok] startSimulation -> ${stateStore.getState()}`;
    logLine(line);
    reportCommand("startSimulation", "ok", line);
  };

  const attachAction = async () => {
    const debugConfig = getDebugAttachConfig(
      mode === "remote" ? renodeRunConfig.gdbHost : localRunConfig.gdbHost,
      mode === "remote" ? renodeRunConfig.gdbPort : localRunConfig.gdbPort
    );
    await debugIntegration.attach(debugConfig);
    orchestrator.attachGdb();
    const line = `[ok] attachGdb -> ${stateStore.getState()} (${debugConfig.serverAddress})`;
    logLine(line);
    reportCommand("attachGdb", "ok", line);
  };

  const stopAction = async () => {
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
    reportCommand("stopSimulation", "ok", line);
  };

  const register = (command: string, handler: () => void | Thenable<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, handler));
  };

  register("renodeWorkbench.openControlPanel", () => {
    panel.show(context);
    if (!panelMessageDisposable) {
      panelMessageDisposable = panel.onDidReceiveCommand((command) => {
        void vscode.commands.executeCommand(command);
      });
      if (panelMessageDisposable) {
        context.subscriptions.push(panelMessageDisposable);
      }
    }
    void refreshUi();
  });

  register("renodeWorkbench.connectRemote", async () => {
    try {
      await connectAction();
    } catch (error) {
      showCommandError("connectRemote", error);
    }
  });

  register("renodeWorkbench.startSimulation", async () => {
    try {
      await startAction();
    } catch (error) {
      showCommandError("startSimulation", error);
    }
  });

  register("renodeWorkbench.attachGdb", async () => {
    try {
      await attachAction();
    } catch (error) {
      showCommandError("attachGdb", error);
    }
  });

  register("renodeWorkbench.startAndAttachGdb", async () => {
    try {
      await startAction();
      await attachAction();
      reportCommand("startAndAttachGdb", "ok", "Started simulation and attached debugger.");
    } catch (error) {
      showCommandError("startAndAttachGdb", error);
    }
  });

  register("renodeWorkbench.restartFirmware", async () => {
    try {
      const shouldReattach = stateStore.getState() === "debugging";
      await stopAction();
      await startAction();
      if (shouldReattach) {
        await attachAction();
      }
      reportCommand("restartFirmware", "ok", shouldReattach ? "Restarted and reattached." : "Restarted.");
    } catch (error) {
      showCommandError("restartFirmware", error);
    }
  });

  register("renodeWorkbench.stopSimulation", async () => {
    try {
      await stopAction();
    } catch (error) {
      showCommandError("stopSimulation", error);
    }
  });

  register("renodeWorkbench.preflightCheck", async () => {
    try {
      const result = await runPreflightCheck(mode, remoteExecutor, remoteConfig.host, renodeRunConfig.renodeBinary);
      logLine(`[ok] preflightCheck: ${result}`);
      reportCommand("preflightCheck", "ok", result);
      void vscode.window.showInformationMessage(`Preflight check passed: ${result}`);
    } catch (error) {
      showCommandError("preflightCheck", error);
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

function formatErrorWithHint(error: unknown): string {
  const base = formatError(error);
  if (base.includes("Permission denied")) {
    return `${base}. Hint: set renodeWorkbench.remote.identityFile or verify SSH password/key.`;
  }
  if (base.includes("GDB port is not ready")) {
    return `${base}. Hint: verify Renode StartGdbServer port and firewall.`;
  }
  if (base.includes("ENOENT")) {
    return `${base}. Hint: verify local file paths and tool installation.`;
  }
  return base;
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

async function runPreflightCheck(
  mode: "remote" | "local",
  remoteExecutor: RemoteExecutor,
  remoteHost: string,
  remoteRenodeBinary: string
): Promise<string> {
  if (mode === "remote") {
    await remoteExecutor.checkConnection();
    const remoteRenode = await remoteExecutor.runCommand(`[ -x "${remoteRenodeBinary}" ]`);
    if (remoteRenode.code !== 0) {
      throw new Error(`Remote renode binary not executable: ${remoteRenodeBinary}`);
    }
    return `remote host=${remoteHost}, renode=${remoteRenodeBinary}`;
  }

  const renodeCheck = spawnSync("renode", ["--version"], { windowsHide: true });
  if (renodeCheck.status !== 0) {
    throw new Error("Local Renode is not available in PATH.");
  }
  const gdbCheck = spawnSync("arm-none-eabi-gdb", ["--version"], { windowsHide: true });
  if (gdbCheck.status !== 0) {
    throw new Error("arm-none-eabi-gdb is not available in PATH.");
  }
  await access("."); // local filesystem basic permission probe
  return "local renode/gdb available";
}
