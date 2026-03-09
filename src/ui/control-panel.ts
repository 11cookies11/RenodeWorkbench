import * as vscode from "vscode";

type PanelState = {
  readonly mode: "remote" | "local";
  readonly status: string;
  readonly logs: readonly string[];
  readonly commands: readonly string[];
};

export class ControlPanel {
  private panel: vscode.WebviewPanel | undefined;

  public show(context: vscode.ExtensionContext): void {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      "renodeWorkbench.controlPanel",
      "Renode Workbench",
      vscode.ViewColumn.One,
      { enableScripts: true }
    );
    this.panel.iconPath = new vscode.ThemeIcon("pulse");
    this.panel.webview.html = this.html(this.panel.webview);
    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });
    context.subscriptions.push(this.panel);
  }

  public onDidReceiveCommand(handler: (command: string) => void): vscode.Disposable | undefined {
    if (!this.panel) {
      return undefined;
    }
    return this.panel.webview.onDidReceiveMessage((message) => {
      if (typeof message?.command === "string") {
        handler(message.command);
      }
    });
  }

  public update(state: PanelState): void {
    if (!this.panel) {
      return;
    }
    void this.panel.webview.postMessage({
      type: "state",
      payload: state
    });
  }

  private html(webview: vscode.Webview): string {
    const nonce = String(Date.now());
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Renode Workbench</title>
  <style>
    body { font-family: Segoe UI, sans-serif; padding: 16px; color: #ddd; background: #1f2430; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(160px, 1fr)); gap: 8px; margin-bottom: 16px; }
    button { padding: 8px 10px; border: 1px solid #3f4a66; border-radius: 6px; background: #2a3245; color: #fff; cursor: pointer; }
    button:hover { background: #36415b; }
    .meta { margin-bottom: 16px; display: flex; gap: 16px; }
    .card { background: #252c3d; border: 1px solid #3f4a66; border-radius: 8px; padding: 10px; margin-bottom: 12px; }
    .title { margin: 0 0 8px; font-size: 13px; color: #a7b5d6; }
    pre { margin: 0; white-space: pre-wrap; font-size: 12px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="meta">
    <div><strong>Mode:</strong> <span id="mode">-</span></div>
    <div><strong>Status:</strong> <span id="status">-</span></div>
  </div>
  <div class="grid">
    <button data-cmd="renodeWorkbench.connectRemote">Connect</button>
    <button data-cmd="renodeWorkbench.startSimulation">Start</button>
    <button data-cmd="renodeWorkbench.startAndAttachGdb">Start+Attach</button>
    <button data-cmd="renodeWorkbench.attachGdb">Attach</button>
    <button data-cmd="renodeWorkbench.restartFirmware">Restart Firmware</button>
    <button data-cmd="renodeWorkbench.stopSimulation">Stop</button>
    <button data-cmd="renodeWorkbench.preflightCheck">Preflight</button>
    <button data-cmd="renodeWorkbench.showSessionDiagnostics">Diagnostics</button>
  </div>
  <div class="card">
    <p class="title">Recent Commands</p>
    <pre id="commands">-</pre>
  </div>
  <div class="card">
    <p class="title">Recent Logs</p>
    <pre id="logs">-</pre>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const modeEl = document.getElementById("mode");
    const statusEl = document.getElementById("status");
    const logsEl = document.getElementById("logs");
    const commandsEl = document.getElementById("commands");
    document.querySelectorAll("button[data-cmd]").forEach((btn) => {
      btn.addEventListener("click", () => {
        vscode.postMessage({ command: btn.getAttribute("data-cmd") });
      });
    });
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (data?.type !== "state") return;
      const payload = data.payload || {};
      modeEl.textContent = payload.mode || "-";
      statusEl.textContent = payload.status || "-";
      commandsEl.textContent = (payload.commands || []).join("\\n") || "-";
      logsEl.textContent = (payload.logs || []).join("\\n") || "-";
    });
  </script>
</body>
</html>`;
  }
}
