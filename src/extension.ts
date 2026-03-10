import { access } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import { DiagnosticsService } from "./application/diagnostics-service";
import { RenodeSessionStore } from "./application/renode-session-store";
import { canRunSessionAction } from "./domain/session-action-policy";
import type { RenodeSession, SessionDraft } from "./domain/renode-session";
import { ArtifactSyncService, type ArtifactSyncConfig } from "./infrastructure/artifact-sync-service";
import { DebugIntegration } from "./infrastructure/debug-integration";
import { toServerAddress } from "./infrastructure/debug-config-utils";
import { LocalExecutor } from "./infrastructure/local-executor";
import { runLocalCommand } from "./infrastructure/local-command-runner";
import { LocalRenodeRuntime, type LocalRenodeConfig } from "./infrastructure/local-renode-runtime";
import { RenodeController, type RenodeRunConfig } from "./infrastructure/renode-controller";
import { RemoteExecutor, type RemoteConfig } from "./infrastructure/remote-executor";
import { SshTunnelManager } from "./infrastructure/ssh-tunnel";
import { bootstrapWorkspaceTemplates } from "./infrastructure/workspace-template-bootstrap";
import { ControlPanel, type SessionActionName } from "./ui/control-panel";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Renode Workbench");
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  const buildStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  const syncStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 98);
  const startStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 97);
  const debugStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 96);
  const stopStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
  const diagnostics = new DiagnosticsService();
  const debugIntegration = new DebugIntegration();
  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const sessionConfigPath = workspaceRoot ? join(workspaceRoot, ".vscode", "renode-sessions.json") : undefined;
  const sessionStore = new RenodeSessionStore(context, { configFilePath: sessionConfigPath });
  const localRuntimeMap = new Map<string, LocalRenodeRuntime>();
  const tunnelManager = new SshTunnelManager();
  const sessionConfig = sessionStore.getConfigFilePath();

  const panel = new ControlPanel(
    {
      sessions: sessionStore.list(),
      activeSessionId: sessionStore.getActiveId()
    },
    {
      onCreateSession: async (draft, secret) => {
        const created = sessionStore.create(draft);
        if (secret) {
          await sessionStore.setSessionSecret(created.id, secret.password, secret.passphrase);
        }
        await bootstrapTemplatesForWorkspace(created.name);
      },
      onUpdateSession: async (sessionId, draft, secret) => {
        const updated = sessionStore.update(sessionId, draft);
        if (secret) {
          await sessionStore.setSessionSecret(updated.id, secret.password, secret.passphrase);
        }
      },
      onDeleteSession: async (sessionId) => {
        const active = sessionStore.getActive();
        if (active?.id === sessionId) {
          stopLocalRuntime(active, localRuntimeMap, output);
        }
        await tunnelManager.close(sessionId);
        sessionStore.remove(sessionId);
      },
      onSelectSession: async (sessionId) => {
        sessionStore.select(sessionId);
      },
      onRunAction: async (action) => {
        await runAction(action);
      }
    }
  );

  const refreshUi = async () => {
    const active = sessionStore.getActive();
    const status = active?.status ?? "idle";
    statusBar.text = active ? `Renode: ${active.name} (${status})` : "Renode: no session";
    statusBar.show();
    buildStatusBar.text = "$(tools)";
    buildStatusBar.command = "renodeWorkbench.buildFirmware";
    buildStatusBar.tooltip = "Renode Build";
    syncStatusBar.text = "$(cloud-upload)";
    syncStatusBar.command = "renodeWorkbench.buildAndSyncArtifacts";
    syncStatusBar.tooltip = "Renode Sync";
    startStatusBar.text = "$(play)";
    startStatusBar.command = "renodeWorkbench.startSimulation";
    startStatusBar.tooltip = "Renode Start";
    debugStatusBar.text = "$(debug-alt-small)";
    debugStatusBar.command = "renodeWorkbench.startAndAttachGdb";
    debugStatusBar.tooltip = "Renode Debug";
    stopStatusBar.text = "$(primitive-square)";
    stopStatusBar.command = "renodeWorkbench.stopSimulation";
    stopStatusBar.tooltip = "Renode Stop";
    const hasActive = Boolean(active);
    const isRemote = active?.type === "remote";
    toggleStatusBar(buildStatusBar, hasActive);
    toggleStatusBar(syncStatusBar, hasActive && isRemote);
    toggleStatusBar(startStatusBar, hasActive);
    toggleStatusBar(debugStatusBar, hasActive);
    toggleStatusBar(stopStatusBar, hasActive);
    panel.updateModel({
      sessions: sessionStore.list(),
      activeSessionId: sessionStore.getActiveId()
    });
    await vscode.commands.executeCommand("setContext", "renodeWorkbench.hasActiveSession", Boolean(active));
    await vscode.commands.executeCommand(
      "setContext",
      "renodeWorkbench.canStart",
      Boolean(active && canRunSessionAction(active.type, active.status, "start"))
    );
    await vscode.commands.executeCommand(
      "setContext",
      "renodeWorkbench.canAttach",
      Boolean(active && canRunSessionAction(active.type, active.status, "startWithDebug"))
    );
    await vscode.commands.executeCommand(
      "setContext",
      "renodeWorkbench.canStop",
      Boolean(active && canRunSessionAction(active.type, active.status, "stop"))
    );
  };

  context.subscriptions.push(
    output,
    statusBar,
    buildStatusBar,
    syncStatusBar,
    startStatusBar,
    debugStatusBar,
    stopStatusBar,
    sessionStore.onDidChange(() => void refreshUi()),
    new vscode.Disposable(() => {
      void tunnelManager.closeAll();
    })
  );
  if (sessionConfig) {
    const watcher = vscode.workspace.createFileSystemWatcher(sessionConfig);
    watcher.onDidCreate(() => void sessionStore.reloadFromConfigFile());
    watcher.onDidChange(() => void sessionStore.reloadFromConfigFile());
    watcher.onDidDelete(() => void sessionStore.reloadFromConfigFile(true));
    context.subscriptions.push(watcher);
  }
  panel.show(context);
  void refreshUi();
  void sessionStore.reloadFromConfigFile();

  const logLine = (line: string) => {
    output.appendLine(line);
    diagnostics.recordLog(line);
  };

  const bootstrapTemplatesForWorkspace = async (sessionName: string) => {
    if (!workspaceRoot) {
      return;
    }

    try {
      const result = await bootstrapWorkspaceTemplates(workspaceRoot, sessionName);
      for (const file of result.createdFiles) {
        logLine(`[ok][${sessionName}] created template ${file}`);
      }
      if (result.createdFiles.length > 0) {
        void vscode.window.showInformationMessage("Renode workspace templates initialized.");
      }
    } catch (error) {
      const message = formatError(error);
      logLine(`[warn][${sessionName}] template bootstrap failed: ${message}`);
      void vscode.window.showWarningMessage(`Template bootstrap failed: ${message}`);
    }
  };

  const showActionError = (action: string, error: unknown) => {
    const message = formatErrorWithHint(error);
    logLine(`[error] ${action}: ${message}`);
    void vscode.window.showErrorMessage(`${action} failed: ${message}`);
  };

  const runAction = async (action: SessionActionName) => {
    let session = sessionStore.getActive();
    if (!session) {
      throw new Error("No active session selected.");
    }
    if (!canRunSessionAction(session.type, session.status, action)) {
      throw new Error(`Action "${action}" is not allowed when session status is "${session.status}".`);
    }

    try {
      switch (action) {
        case "check":
          sessionStore.setStatus(session.id, "checking", "Checking environment");
          await checkSession(session, sessionStore, output);
          sessionStore.setStatus(session.id, "stopped", "Check passed");
          break;
        case "connect":
          if (session.type === "remote") {
            session = await configureRemoteAuthOnConnect(session, sessionStore);
            sessionStore.setStatus(session.id, "checking", "Connecting remote");
            const remoteExecutor = await createRemoteExecutor(session, sessionStore);
            await remoteExecutor.checkConnection();
            sessionStore.setStatus(session.id, "stopped", "SSH connection ready");
            logLine(`[ok][${session.name}] remote connection ready`);
          } else {
            sessionStore.setStatus(session.id, "stopped", "Local session ready");
            logLine(`[ok][${session.name}] local session ready`);
          }
          break;
        case "start":
          await startSession(session, sessionStore, localRuntimeMap, output);
          break;
        case "startWithDebug":
          if (session.status !== "running") {
            await startSession(session, sessionStore, localRuntimeMap, output);
          }
          await attachDebug(session, sessionStore, debugIntegration, tunnelManager, output);
          sessionStore.setStatus(session.id, "debugging", "Debugger attached");
          logLine(`[ok][${session.name}] debugger attached`);
          break;
        case "uartLogTest":
          await runRemoteUartLogTest(session, sessionStore, output);
          sessionStore.setStatus(session.id, "stopped", "UART log test passed");
          break;
        case "stop":
          await stopSession(session, sessionStore, localRuntimeMap, tunnelManager, output);
          break;
      }
    } catch (error) {
      sessionStore.setStatus(session.id, "error", undefined, formatError(error));
      throw error;
    }
  };

  const register = (command: string, handler: () => void | Thenable<void>) => {
    context.subscriptions.push(vscode.commands.registerCommand(command, handler));
  };

  register("renodeWorkbench.openControlPanel", () => {
    panel.show(context);
    void refreshUi();
  });

  register("renodeWorkbench.connectRemote", async () => {
    try {
      await runAction("connect");
    } catch (error) {
      showActionError("connectRemote", error);
    }
  });

  register("renodeWorkbench.startSimulation", async () => {
    try {
      await runAction("start");
    } catch (error) {
      showActionError("startSimulation", error);
    }
  });

  register("renodeWorkbench.attachGdb", async () => {
    try {
      await runAction("startWithDebug");
    } catch (error) {
      showActionError("attachGdb", error);
    }
  });

  register("renodeWorkbench.startAndAttachGdb", async () => {
    try {
      await runAction("startWithDebug");
    } catch (error) {
      showActionError("startAndAttachGdb", error);
    }
  });

  register("renodeWorkbench.restartFirmware", async () => {
    try {
      await runAction("stop");
      await runAction("start");
    } catch (error) {
      showActionError("restartFirmware", error);
    }
  });

  register("renodeWorkbench.stopSimulation", async () => {
    try {
      await runAction("stop");
    } catch (error) {
      showActionError("stopSimulation", error);
    }
  });

  register("renodeWorkbench.preflightCheck", async () => {
    try {
      await runAction("check");
      void vscode.window.showInformationMessage("Session check passed.");
    } catch (error) {
      showActionError("preflightCheck", error);
    }
  });

  register("renodeWorkbench.runUartLogTest", async () => {
    const session = sessionStore.getActive();
    try {
      if (!session) {
        throw new Error("No active session selected.");
      }
      output.show(true);
      await runRemoteUartLogTest(session, sessionStore, output);
      sessionStore.setStatus(session.id, "stopped", "UART log test passed");
      void vscode.window.showInformationMessage("UART log test passed.");
    } catch (error) {
      if (session) {
        sessionStore.setStatus(session.id, "error", undefined, formatError(error));
      }
      showActionError("runUartLogTest", error);
    }
  });

  register("renodeWorkbench.showSessionDiagnostics", () => {
    output.show(true);
    const active = sessionStore.getActive();
    const header = active
      ? `active=${active.name} (${active.type}) status=${active.status}`
      : "active=none";
    output.appendLine(diagnostics.render(header, "Session manager diagnostics"));
  });

  register("renodeWorkbench.sessions.importFromFile", async () => {
    try {
      const loaded = await sessionStore.reloadFromConfigFile();
      if (!loaded) {
        void vscode.window.showWarningMessage("Session file not found: .vscode/renode-sessions.json");
        return;
      }
      void vscode.window.showInformationMessage("Sessions reloaded from .vscode/renode-sessions.json");
    } catch (error) {
      showActionError("sessions.importFromFile", error);
    }
  });

  register("renodeWorkbench.sessions.exportToFile", async () => {
    try {
      await sessionStore.syncToConfigFile();
      void vscode.window.showInformationMessage("Sessions exported to .vscode/renode-sessions.json");
    } catch (error) {
      showActionError("sessions.exportToFile", error);
    }
  });

  register("renodeWorkbench.buildFirmware", async () => {
    const session = sessionStore.getActive();
    try {
      if (!session) {
        throw new Error("No active session selected.");
      }
      output.show(true);
      await buildArtifacts(session, output);
      void vscode.window.showInformationMessage("Firmware build completed.");
    } catch (error) {
      showActionError("buildFirmware", error);
    }
  });

  register("renodeWorkbench.syncArtifacts", async () => {
    const session = sessionStore.getActive();
    try {
      if (!session) {
        throw new Error("No active session selected.");
      }
      output.show(true);
      await syncArtifactsOnly(session, sessionStore, output);
      void vscode.window.showInformationMessage("Artifacts uploaded.");
    } catch (error) {
      showActionError("syncArtifacts", error);
    }
  });

  register("renodeWorkbench.buildAndSyncArtifacts", async () => {
    const session = sessionStore.getActive();
    try {
      if (!session) {
        throw new Error("No active session selected.");
      }
      output.show(true);
      await buildArtifacts(session, output);
      await syncArtifactsOnly(session, sessionStore, output);
      void vscode.window.showInformationMessage("Build and artifact upload completed.");
    } catch (error) {
      showActionError("buildAndSyncArtifacts", error);
    }
  });
}

export function deactivate(): void {}

async function checkSession(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  output: vscode.OutputChannel
): Promise<void> {
  if (session.type === "remote") {
    const remoteExecutor = await createRemoteExecutor(session, sessionStore);
    await remoteExecutor.checkConnection();
    const renodeCheck = await remoteExecutor.runCommand(`[ -x "${session.renodePath}" ]`);
    if (renodeCheck.code !== 0) {
      throw new Error(`Remote Renode binary is not executable: ${session.renodePath}`);
    }
    await buildArtifacts(session, output);
    if (session.firmwarePath) {
      await access(resolveWorkspaceToken(session.firmwarePath));
    }
    if (session.scriptPath) {
      await access(resolveWorkspaceToken(session.scriptPath));
    }
    output.appendLine(`[ok][${session.name}] remote check passed`);
    return;
  }

  const renodeCheck = spawnSync(session.renodePath, ["--version"], { windowsHide: true });
  if (renodeCheck.status !== 0) {
    throw new Error(`Local Renode is not available: ${session.renodePath}`);
  }

  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const gdbPath = config.get<string>("gdb.path", "arm-none-eabi-gdb");
  const gdbCheck = spawnSync(gdbPath, ["--version"], { windowsHide: true });
  if (gdbCheck.status !== 0) {
    throw new Error(`GDB is not available: ${gdbPath}`);
  }
  await access(resolveWorkspaceToken(session.workspace));
  output.appendLine(`[ok][${session.name}] local check passed`);
}

async function startSession(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  localRuntimeMap: Map<string, LocalRenodeRuntime>,
  output: vscode.OutputChannel
): Promise<void> {
  sessionStore.setStatus(session.id, "starting", "Starting session");

  if (session.type === "remote") {
    const remote = await createRemoteConnection(session, sessionStore);
    const remoteExecutor = remote.executor;
    await buildArtifacts(session, output);

    let remoteRescPath = resolveRemoteRescPath(session);
    if (session.firmwarePath && session.scriptPath) {
      const syncService = new ArtifactSyncService(remote.config, buildSyncConfig(session), {
        onProgress: (message) => output.appendLine(`[run][${session.name}] ${message}`)
      });
      const syncResult = await syncService.syncArtifacts();
      output.appendLine(`[ok][${session.name}] syncArtifacts elf=${syncResult.elfRemotePath} resc=${syncResult.rescRemotePath}`);
      remoteRescPath = syncResult.rescRemotePath;
    }

    const controller = new RenodeController(remoteExecutor, buildRenodeRunConfig(session, remoteRescPath));
    await controller.start();
    output.appendLine(`[ok][${session.name}] remote renode started`);
  } else {
    let runtime = localRuntimeMap.get(session.id);
    if (!runtime) {
      runtime = new LocalRenodeRuntime(new LocalExecutor(), buildLocalConfig(session));
      localRuntimeMap.set(session.id, runtime);
    }
    runtime.connect();
    await runtime.start();
    output.appendLine(`[ok][${session.name}] local renode started`);
  }

  sessionStore.setStatus(session.id, "running", "Renode running");
}

async function buildArtifacts(session: RenodeSession, output: vscode.OutputChannel): Promise<void> {
  const buildCommand = getBuildCommand(session);
  if (!buildCommand) {
    return;
  }
  const localWorkspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  output.appendLine(`[run][${session.name}] buildCommand ${buildCommand}`);
  const buildResult = await runLocalCommand(buildCommand, {
    cwd: localWorkspace,
    onStdout: (chunk) => output.append(chunk),
    onStderr: (chunk) => output.append(chunk)
  });
  if (!buildResult.stdout.endsWith("\n") && !buildResult.stderr.endsWith("\n")) {
    output.appendLine("");
  }
  if (buildResult.code !== 0) {
    throw new Error(`Local build failed (${buildResult.code}).`);
  }
}

async function syncArtifactsOnly(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  output: vscode.OutputChannel
): Promise<void> {
  if (session.type !== "remote") {
    throw new Error("Sync Artifacts is only available for remote sessions.");
  }
  if (!session.firmwarePath || !session.scriptPath) {
    throw new Error("Artifact sync requires firmwarePath and scriptPath.");
  }
  const remote = await createRemoteConnection(session, sessionStore);
  const syncService = new ArtifactSyncService(remote.config, buildSyncConfig(session), {
    onProgress: (message) => output.appendLine(`[run][${session.name}] ${message}`)
  });
  const syncResult = await syncService.syncArtifacts();
  output.appendLine(`[ok][${session.name}] syncArtifacts elf=${syncResult.elfRemotePath} resc=${syncResult.rescRemotePath}`);
}

async function runRemoteUartLogTest(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  output: vscode.OutputChannel
): Promise<void> {
  if (session.type !== "remote") {
    throw new Error("UART log test is only available for remote sessions.");
  }

  const authMethod = session.auth?.method ?? "agent";
  if (authMethod === "agent") {
    throw new Error("UART log test currently supports password or private key auth, not ssh-agent.");
  }

  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    throw new Error("No workspace folder is open.");
  }

  sessionStore.setStatus(session.id, "checking", "Running UART log test");
  await buildArtifacts(session, output);

  const remote = await createRemoteConnection(session, sessionStore);
  const scriptPath = join(workspace, "firmware", "test-uart-log-remote.mjs");
  const env: NodeJS.ProcessEnv = { ...process.env };
  let command = `node "${scriptPath}" --sessionId "${session.id}"`;

  if (remote.config.password) {
    env.RENODE_REMOTE_PASSWORD = remote.config.password;
  }
  if (remote.config.identityFile) {
    command += ` --identityFile "${remote.config.identityFile}"`;
  }

  output.appendLine(`[run][${session.name}] uartLogTest ${command}`);
  const result = await runLocalCommand(command, {
    cwd: workspace,
    env,
    onStdout: (chunk) => output.append(chunk),
    onStderr: (chunk) => output.append(chunk)
  });
  if (!result.stdout.endsWith("\n") && !result.stderr.endsWith("\n")) {
    output.appendLine("");
  }
  if (result.code !== 0) {
    throw new Error(`UART log test failed (${result.code}).`);
  }
}

async function stopSession(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  localRuntimeMap: Map<string, LocalRenodeRuntime>,
  tunnelManager: SshTunnelManager,
  output: vscode.OutputChannel
): Promise<void> {
  if (session.type === "remote") {
    const remoteExecutor = await createRemoteExecutor(session, sessionStore);
    const controller = new RenodeController(remoteExecutor, buildRenodeRunConfig(session, resolveRemoteRescPath(session)));
    await controller.stop();
    output.appendLine(`[ok][${session.name}] remote renode stopped`);
    await tunnelManager.close(session.id);
  } else {
    stopLocalRuntime(session, localRuntimeMap, output);
  }

  sessionStore.setStatus(session.id, "stopped", "Session stopped");
}

function stopLocalRuntime(
  session: RenodeSession,
  localRuntimeMap: Map<string, LocalRenodeRuntime>,
  output: vscode.OutputChannel
): void {
  const runtime = localRuntimeMap.get(session.id);
  if (!runtime) {
    return;
  }
  runtime.stop();
  output.appendLine(`[ok][${session.name}] local renode stopped`);
  localRuntimeMap.delete(session.id);
}

async function attachDebug(
  session: RenodeSession,
  sessionStore: RenodeSessionStore,
  debugIntegration: DebugIntegration,
  tunnelManager: SshTunnelManager,
  output: vscode.OutputChannel
): Promise<void> {
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    throw new Error("No workspace folder is open.");
  }

  let serverHost = "127.0.0.1";
  let serverPort = session.gdbPort;
  if (session.type === "remote") {
    const remote = await createRemoteConnection(session, sessionStore);
    const tunnel = await tunnelManager.ensure(session.id, {
      remote: remote.config,
      remoteHost: "127.0.0.1",
      remotePort: session.gdbPort
    });
    serverHost = tunnel.localHost;
    serverPort = tunnel.localPort;
    output.appendLine(`[ok][${session.name}] debug tunnel ${serverHost}:${serverPort} -> 127.0.0.1:${session.gdbPort}`);
  }
  const attachConfig = {
    name: `Debug ${session.name}`,
    cwd: resolveWorkspaceToken(session.workspace),
    program: resolveWorkspaceToken(session.firmwarePath ?? "${workspaceFolder}/build/firmware.elf", workspace),
    miDebuggerPath: config.get<string>("gdb.path", "arm-none-eabi-gdb"),
    serverAddress: toServerAddress(serverHost, serverPort),
    targetArchitecture: config.get<string>("gdb.targetArchitecture", "arm")
  };

  await debugIntegration.attach(attachConfig);
}

async function createRemoteExecutor(session: RenodeSession, sessionStore: RenodeSessionStore): Promise<RemoteExecutor> {
  const remote = await createRemoteConnection(session, sessionStore);
  return remote.executor;
}

async function createRemoteConnection(
  session: RenodeSession,
  sessionStore: RenodeSessionStore
): Promise<{ executor: RemoteExecutor; config: RemoteConfig }> {
  const host = session.host?.trim();
  const user = session.user?.trim();
  if (!host || !user) {
    throw new Error("Remote session host and user are required.");
  }

  const authMethod = session.auth?.method ?? "agent";
  const secret = await sessionStore.getSessionSecret(session.id);
  let password = authMethod === "password" ? secret.password : undefined;
  const config: RemoteConfig = {
    host,
    user,
    port: session.port ?? 22,
    connectTimeoutMs: 5000,
    identityFile: authMethod === "key" ? session.auth?.keyPath : undefined,
    password
  };

  if (authMethod === "password" && !password) {
    password = await vscode.window.showInputBox({
      title: `Password for ${session.name}`,
      password: true,
      ignoreFocusOut: true
    });
    if (!password) {
      throw new Error("Remote password is required.");
    }
    await sessionStore.setSessionSecret(session.id, password, undefined);
    return {
      executor: new RemoteExecutor({
        ...config,
        password
      }),
      config: {
        ...config,
        password
      }
    };
  }

  if (authMethod === "key" && !config.identityFile) {
    throw new Error("Remote key auth requires keyPath.");
  }

  return {
    executor: new RemoteExecutor(config),
    config
  };
}

async function configureRemoteAuthOnConnect(
  session: RenodeSession,
  store: RenodeSessionStore
): Promise<RenodeSession> {
  const currentMethod = session.auth?.method ?? "agent";
  const options: ReadonlyArray<{ label: string; value: "agent" | "password" | "key" }> = [
    { label: "Use ssh-agent", value: "agent" },
    { label: "Use password", value: "password" },
    { label: "Use private key", value: "key" }
  ];
  const selected = await vscode.window.showQuickPick(
    options,
    {
      title: `Authentication for ${session.name}`,
      placeHolder: `Current: ${currentMethod}`
    }
  );

  if (!selected) {
    throw new Error("Connection canceled: authentication method was not selected.");
  }

  let keyPath = session.auth?.keyPath;
  if (selected.value === "key") {
    keyPath = await vscode.window.showInputBox({
      title: `Private key path for ${session.name}`,
      value: keyPath ?? "",
      ignoreFocusOut: true
    });
    if (!keyPath) {
      throw new Error("Connection canceled: private key path is required.");
    }
  }

  const updated = store.update(session.id, toSessionDraft(session, selected.value, keyPath));
  return updated;
}

function buildLocalConfig(session: RenodeSession): LocalRenodeConfig {
  if (!session.scriptPath) {
    throw new Error("Local session requires scriptPath.");
  }
  return {
    renodeBinary: resolveWorkspaceToken(session.renodePath),
    rescPath: resolveWorkspaceToken(session.scriptPath),
    cwd: resolveWorkspaceToken(session.workspace),
    gdbHost: "127.0.0.1",
    gdbPort: session.gdbPort,
    readyTimeoutMs: 15000,
    readyPollIntervalMs: 500
  };
}

function buildRenodeRunConfig(session: RenodeSession, remoteRescPath?: string): RenodeRunConfig {
  return {
    remoteRescPath: remoteRescPath ?? resolveRemoteRescPath(session),
    renodeBinary: session.renodePath,
    gdbHost: session.host ?? "127.0.0.1",
    gdbPort: session.gdbPort,
    readyTimeoutMs: 15000,
    readyPollIntervalMs: 500
  };
}

function buildSyncConfig(session: RenodeSession): ArtifactSyncConfig {
  if (!session.firmwarePath || !session.scriptPath) {
    throw new Error("Artifact sync requires firmwarePath and scriptPath.");
  }

  return {
    localElfPath: resolveWorkspaceToken(session.firmwarePath),
    localRescPath: resolveWorkspaceToken(session.scriptPath),
    remoteWorkspaceDir: session.workspace
  };
}

function resolveRemoteRescPath(session: RenodeSession): string {
  if (session.remoteRescPath) {
    return session.remoteRescPath;
  }
  if (session.type === "remote" && session.scriptPath) {
    const normalized = session.scriptPath.replace(/\\/g, "/");
    const slashIndex = normalized.lastIndexOf("/");
    const fileName = slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized;
    if (fileName.length > 0 && !normalized.startsWith("/")) {
      return `${session.workspace}/${fileName}`;
    }
  }
  return `${session.workspace}/platform.resc`;
}

function resolveWorkspaceToken(value: string, workspacePath?: string): string {
  const workspace = workspacePath ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace) {
    return value.replace(/^~(?=$|[\\/])/, homedir());
  }
  return value.replace(/\$\{workspaceFolder\}/g, workspace).replace(/^~(?=$|[\\/])/, homedir());
}

function formatError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function formatErrorWithHint(error: unknown): string {
  const base = formatError(error);
  if (base.includes("password is required")) {
    return `${base} Hint: choose password mode and enter SSH password when prompted.`;
  }
  if (base.includes("private key path is required") || base.includes("requires keyPath")) {
    return `${base} Hint: choose private key mode and set a valid key path.`;
  }
  if (base.includes("not executable")) {
    return `${base} Hint: verify Renode binary path in session details.`;
  }
  if (base.includes("No active session selected")) {
    return `${base} Hint: create/select a session in Session Manager first.`;
  }
  if (base.includes("not allowed when session status")) {
    return `${base} Hint: stop current run or wait for current step to finish.`;
  }
  if (base.includes("Sync Artifacts is only available")) {
    return `${base} Hint: select a remote session first.`;
  }
  if (base.includes("scp failed")) {
    return `${base} Hint: remote sync uses non-interactive scp; use password/private key auth or start ssh-agent with a loaded key.`;
  }
  return base;
}

function getBuildCommand(session: RenodeSession): string | undefined {
  if (session.buildCommand?.trim()) {
    return session.buildCommand;
  }
  const config = vscode.workspace.getConfiguration("renodeWorkbench");
  const globalBuildCommand = config.get<string>("build.command", "").trim();
  if (globalBuildCommand) {
    return globalBuildCommand;
  }
  return undefined;
}

function toggleStatusBar(item: vscode.StatusBarItem, visible: boolean): void {
  if (visible) {
    item.show();
    return;
  }
  item.hide();
}

function toSessionDraft(
  session: RenodeSession,
  authMethod?: "agent" | "password" | "key",
  keyPath?: string
): SessionDraft {
  return {
    id: session.id,
    name: session.name,
    type: session.type,
    renodePath: session.renodePath,
    workspace: session.workspace,
    buildCommand: session.buildCommand,
    scriptPath: session.scriptPath,
    remoteRescPath: session.remoteRescPath,
    firmwarePath: session.firmwarePath,
    replPath: session.replPath,
    gdbPort: session.gdbPort,
    extraArgs: session.extraArgs,
    host: session.host,
    user: session.user,
    port: session.port,
    auth:
      session.type === "remote"
        ? {
            method: authMethod ?? session.auth?.method ?? "agent",
            keyPath:
              (authMethod ?? session.auth?.method ?? "agent") === "key"
                ? (keyPath ?? session.auth?.keyPath)
                : undefined
          }
        : undefined
  };
}




