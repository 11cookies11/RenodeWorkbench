import * as vscode from "vscode";
import type { RenodeSession, SessionDraft } from "../domain/renode-session";

export type SessionActionName = "check" | "start" | "startWithDebug" | "stop" | "connect" | "uartLogTest";

export type ControlPanelModel = {
  readonly sessions: readonly RenodeSession[];
  readonly activeSessionId?: string;
};

type ControlPanelHandlerSet = {
  readonly onCreateSession: (draft: SessionDraft, secret?: { password?: string; passphrase?: string }) => Promise<void>;
  readonly onUpdateSession: (
    sessionId: string,
    draft: SessionDraft,
    secret?: { password?: string; passphrase?: string }
  ) => Promise<void>;
  readonly onDeleteSession: (sessionId: string) => Promise<void>;
  readonly onSelectSession: (sessionId: string) => Promise<void>;
  readonly onRunAction: (action: SessionActionName) => Promise<void>;
};

export class ControlPanel implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private registered = false;
  private model: ControlPanelModel;

  public constructor(initialModel: ControlPanelModel, private readonly handlers: ControlPanelHandlerSet) {
    this.model = initialModel;
  }

  public show(context: vscode.ExtensionContext): void {
    if (!this.registered) {
      context.subscriptions.push(
        vscode.window.registerWebviewViewProvider("renodeWorkbench.panel", this, {
          webviewOptions: { retainContextWhenHidden: true }
        })
      );
      this.registered = true;
    }
    void vscode.commands.executeCommand("workbench.view.extension.renodeWorkbench");
    void vscode.commands.executeCommand("renodeWorkbench.panel.focus");
  }

  public resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.renderHtml(view.webview);

    view.onDidDispose(() => {
      this.view = undefined;
    });

    view.webview.onDidReceiveMessage((message) => {
      void this.handleMessage(message);
    });

    void this.postModel();
  }

  public updateModel(next: ControlPanelModel): void {
    this.model = next;
    void this.postModel();
  }

  private async postModel(): Promise<void> {
    if (!this.view) {
      return;
    }
    await this.view.webview.postMessage({
      type: "model",
      payload: {
        sessions: this.model.sessions,
        activeSessionId: this.model.activeSessionId
      }
    });
  }

  private async handleMessage(message: unknown): Promise<void> {
    if (!message || typeof message !== "object") {
      return;
    }
    const payload = message as Record<string, unknown>;
    const type = payload.type;

    if (type === "ready") {
      await this.postModel();
      return;
    }

    if (type === "createSession") {
      await this.handlers.onCreateSession(
        payload.draft as SessionDraft,
        payload.secret as { password?: string; passphrase?: string } | undefined
      );
      return;
    }

    if (type === "updateSession") {
      await this.handlers.onUpdateSession(
        String(payload.sessionId ?? ""),
        payload.draft as SessionDraft,
        payload.secret as { password?: string; passphrase?: string } | undefined
      );
      return;
    }

    if (type === "deleteSession") {
      await this.handlers.onDeleteSession(String(payload.sessionId ?? ""));
      return;
    }

    if (type === "selectSession") {
      await this.handlers.onSelectSession(String(payload.sessionId ?? ""));
      return;
    }

    if (type === "runAction") {
      await this.handlers.onRunAction(String(payload.action ?? "check") as SessionActionName);
    }
  }

  private renderHtml(webview: vscode.Webview): string {
    const nonce = String(Date.now());
    const csp = `default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`;
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Renode Session Manager</title>
  <style>
    :root {
      --bg: #f6f5f3;
      --panel: #fbfaf8;
      --panel-strong: #ffffff;
      --line: #ddd8d2;
      --line-soft: #ebe7e2;
      --text: #2e2b27;
      --muted: #8a837b;
      --focus: #7c746b;
      --button-bg: #f1ede8;
      --button-fg: #2e2b27;
      --button-hover: #e9e3dc;
      --input-bg: #fffdfb;
      --input-fg: #2e2b27;
      --input-border: #d8d1ca;
      --accent-local: #3468c7;
      --accent-remote: #15805f;
      --accent-running: #15805f;
      --accent-warn: #b7791f;
      --accent-error: #be4334;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: "Segoe UI", var(--vscode-font-family, sans-serif);
      font-size: var(--vscode-font-size, 13px);
      overflow: auto;
    }
    button {
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--button-bg);
      color: var(--button-fg);
      font-size: 12px;
      padding: 8px;
      cursor: pointer;
    }
    button:hover { background: var(--button-hover); }
    .body {
      min-height: 100%;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: var(--bg);
      display: block;
    }
    .body.empty-mode {
      min-height: calc(100vh - 12px);
      display: grid;
      place-items: center;
    }
    .content {
      display: grid;
      gap: 12px;
      align-content: start;
      padding: 12px;
    }
    .page-header {
      padding: 10px 4px 4px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .page-title-block { display: grid; gap: 2px; }
    .page-title {
      margin: 0;
      color: var(--text);
      font-size: 14px;
      font-weight: 500;
      letter-spacing: 0.03em;
      text-transform: none;
    }
    .page-subtitle {
      margin: 0;
      color: var(--muted);
      font-size: 10px;
      letter-spacing: 0.04em;
      text-transform: none;
    }
    .header-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .icon-button {
      width: 30px;
      height: 30px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      font-size: 16px;
    }
    .icon-button:hover {
      background: var(--panel);
      color: var(--text);
      border-color: var(--line-soft);
    }
    .empty-content {
      width: min(420px, 100%);
      display: grid;
      gap: 16px;
      justify-items: center;
      text-align: center;
    }
    .empty-title {
      margin: 0;
      color: var(--text);
      font-size: 14px;
      font-weight: 500;
      letter-spacing: 0.02em;
    }
    .empty-add {
      min-width: 180px;
      padding: 8px 14px;
      border-radius: 4px;
      font-size: 13px;
      font-weight: 600;
    }
    .nav-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 4px 4px;
    }
    .back-btn {
      width: 28px;
      height: 28px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      padding: 0;
      font-size: 16px;
      line-height: 26px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .back-btn:hover {
      background: var(--panel);
      border-color: var(--line-soft);
      color: var(--text);
    }
    .group {
      border: 1px solid var(--line-soft);
      border-radius: 18px;
      background: var(--panel);
      overflow: hidden;
      box-shadow: 0 1px 0 rgba(255, 255, 255, 0.7) inset;
    }
    .session-list {
      display: grid;
      gap: 12px;
    }
    .session-card {
      border: 1px solid var(--line);
      border-radius: 24px;
      background: rgba(255, 255, 255, 0.72);
      box-shadow:
        0 1px 0 rgba(255, 255, 255, 0.9) inset,
        0 8px 24px rgba(60, 44, 20, 0.04);
      overflow: hidden;
    }
    .setting-row {
      width: 100%;
      border: 0;
      border-bottom: 1px solid var(--line-soft);
      border-radius: 0;
      background: transparent;
      color: var(--text);
      padding: 14px 16px;
      display: grid;
      gap: 4px;
      text-align: left;
    }
    .setting-row:last-child {
      border-bottom: 0;
    }
    .setting-row.clickable {
      cursor: pointer;
    }
    .setting-row.clickable:hover {
      background: rgba(255, 255, 255, 0.65);
    }
    .setting-row.active {
      background: #ffffff;
      color: var(--text);
    }
    .setting-row.active.expanded {
      border-bottom-color: var(--line-soft);
    }
    .setting-row.centered-action {
      min-height: 64px;
      display: grid;
      place-items: center;
      text-align: center;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .row-main {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .session-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: 18px;
      padding: 0 6px;
      border: 1px solid transparent;
      border-radius: 999px;
      font-size: 10px;
      line-height: 16px;
      white-space: nowrap;
      background: rgba(255, 255, 255, 0.7);
    }
    .badge.type-local {
      color: var(--accent-local);
    }
    .badge.type-remote {
      color: var(--accent-remote);
    }
    .badge.status-idle {
      color: var(--text);
    }
    .badge.status-checking,
    .badge.status-starting {
      color: var(--accent-warn);
    }
    .badge.status-running,
    .badge.status-debugging {
      color: var(--accent-running);
    }
    .badge.status-stopped {
      color: var(--muted);
    }
    .badge.status-error {
      color: var(--accent-error);
    }
    .status-dot {
      width: 5px;
      height: 5px;
      border-radius: 999px;
      background: currentColor;
      opacity: 0.9;
      flex: 0 0 auto;
    }
    .k {
      color: var(--muted);
      font-size: 11px;
    }
    .v {
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
    }
    .session-name {
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.01em;
    }
    .hint {
      margin: 0;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.45;
    }
    .action-label {
      color: var(--text);
      font-weight: 600;
    }
    .action-label.subtle {
      font-weight: 500;
      letter-spacing: 0.02em;
    }
    .destructive {
      color: var(--accent-error);
      font-weight: 600;
    }
    .chevron {
      color: var(--muted);
      font-size: 12px;
    }
    .inline-panel {
      padding: 0;
      background: rgba(255, 255, 255, 0.4);
      display: grid;
      gap: 0;
      border-top: 1px solid var(--line-soft);
    }
    .inline-section-label {
      margin: 0;
      padding: 10px 16px 4px;
      color: var(--muted);
      font-size: 9px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .inline-group {
      margin: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      overflow: hidden;
    }
    .inline-panel .setting-row {
      padding: 8px 16px;
      background: transparent;
    }
    .inline-panel .setting-row.clickable:hover {
      background: rgba(255, 255, 255, 0.7);
    }
    .inline-panel .setting-row .k {
      font-size: 11px;
      opacity: 0.86;
    }
    .inline-panel .setting-row .v {
      font-weight: 500;
    }
    .detail-grid {
      display: grid;
      grid-template-columns: minmax(92px, 0.28fr) minmax(0, 0.72fr);
      gap: 10px;
      align-items: center;
    }
    .detail-key {
      color: var(--muted);
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .detail-value {
      color: var(--text);
      font-size: 12px;
      font-weight: 500;
      word-break: break-all;
    }
    .inline-action .action-label,
    .inline-action .destructive {
      font-weight: 600;
    }
    .row-input {
      display: grid;
      grid-template-columns: minmax(88px, 0.35fr) minmax(0, 0.65fr);
      align-items: center;
      gap: 10px;
    }
    input, select {
      border: 1px solid var(--input-border);
      border-radius: 12px;
      background: var(--input-bg);
      color: var(--input-fg);
      height: 30px;
      padding: 0 9px;
      font-size: 12px;
      outline: none;
      width: 100%;
    }
    input:focus, select:focus { border-color: var(--focus); }
    @media (max-width: 780px) {
      .row-input {
        grid-template-columns: 1fr;
      }
      .detail-grid {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <section class="body" id="body"></section>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const body = document.getElementById("body");
    const buildCommandPrefix = "powershell -ExecutionPolicy Bypass -File ";

    const state = {
      sessions: [],
      activeSessionId: undefined,
      expandedSessionId: undefined,
      mode: "list",
      draft: null
    };

    function activeSession() {
      return state.sessions.find((item) => item.id === state.activeSessionId);
    }

    function draftFromSession(session) {
        return {
          name: session?.name || "",
          type: session?.type || "local",
          renodePath: session?.renodePath || "renode",
          workspace: session?.workspace || "",
          buildCommand: session?.buildCommand || "",
          scriptPath: session?.scriptPath || "",
          remoteRescPath: session?.remoteRescPath || "",
          firmwarePath: session?.firmwarePath || "",
        replPath: session?.replPath || "",
        gdbPort: String(session?.gdbPort ?? 3333),
        host: session?.host || "",
        user: session?.user || "",
        port: String(session?.port ?? 22),
        authMethod: session?.auth?.method || "agent",
        keyPath: session?.auth?.keyPath || "",
        password: "",
        passphrase: ""
      };
    }

    function buildInput(id, label, value, type) {
      const row = document.createElement("div");
      row.className = "setting-row";
      const wrap = document.createElement("div");
      wrap.className = "row-input";
      const l = document.createElement("label");
      l.className = "k";
      l.textContent = label;
      const input = document.createElement("input");
      input.id = id;
      input.value = value || "";
      if (type) {
        input.type = type;
      }
      wrap.appendChild(l);
      wrap.appendChild(input);
      row.appendChild(wrap);
      return row;
    }

    function buildSelect(id, label, options, selected) {
      const row = document.createElement("div");
      row.className = "setting-row";
      const wrap = document.createElement("div");
      wrap.className = "row-input";
      const l = document.createElement("label");
      l.className = "k";
      l.textContent = label;
      const select = document.createElement("select");
      select.id = id;
      options.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.value;
        option.textContent = item.label;
        if (item.value === selected) {
          option.selected = true;
        }
        select.appendChild(option);
      });
      wrap.appendChild(l);
      wrap.appendChild(select);
      row.appendChild(wrap);
      return row;
    }

    function renderEmpty() {
      body.innerHTML = "";
      body.classList.add("empty-mode");
      const content = document.createElement("div");
      content.className = "empty-content";

      const label = document.createElement("p");
      label.className = "empty-title";
      label.textContent = "RENODE: WORKBENCH";
      content.appendChild(label);

      const addButton = document.createElement("button");
      addButton.className = "empty-add";
      addButton.textContent = "Add Session";
      addButton.addEventListener("click", openCreate);
      content.appendChild(addButton);

      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = "Create a local or remote session first.";
      content.appendChild(hint);

      body.appendChild(content);
    }

    function renderEditor(editing) {
      body.innerHTML = "";
      body.classList.remove("empty-mode");
      const session = editing ? activeSession() : undefined;
      if (!state.draft) {
        state.draft = withDefaults(draftFromSession(session));
      }
      const draft = state.draft;

      const wrap = document.createElement("div");
      wrap.className = "content";
      const nav = document.createElement("div");
      nav.className = "nav-row";
      const back = document.createElement("button");
      back.className = "back-btn";
      back.type = "button";
      back.title = "Back";
      back.setAttribute("aria-label", "Back");
      back.textContent = "‹";
      const title = document.createElement("h3");
      title.className = "page-title";
      title.textContent = editing ? "Renode" : "Renode";
      const subtitle = document.createElement("p");
      subtitle.className = "page-subtitle";
      subtitle.textContent = editing ? "Edit session" : "Session config";
      nav.appendChild(back);
      nav.appendChild(title);
      nav.appendChild(subtitle);
      wrap.appendChild(nav);

      const form = document.createElement("div");
      form.className = "group";
      form.appendChild(buildInput("f-name", "Name", draft.name));
      form.appendChild(
        buildSelect(
          "f-type",
          "Type",
          [
            { value: "local", label: "Local" },
            { value: "remote", label: "Remote" }
          ],
          draft.type
        )
      );
      form.appendChild(buildInput("f-renodePath", "Renode Path", draft.renodePath));
      form.appendChild(buildInput("f-workspace", "Workspace", draft.workspace));
      form.appendChild(buildInput("f-buildCommand", "Build Command", draft.buildCommand));
      form.appendChild(buildInput("f-scriptPath", "Local RESC Path", draft.scriptPath));
      if (draft.type === "remote") {
        form.appendChild(buildInput("f-remoteRescPath", "Remote RESC Path", draft.remoteRescPath));
      }
      form.appendChild(buildInput("f-firmwarePath", "Firmware/ELF Path", draft.firmwarePath));
      form.appendChild(buildInput("f-replPath", "REPL Path", draft.replPath));
      form.appendChild(buildInput("f-gdbPort", "GDB Port", draft.gdbPort));

      if (draft.type === "remote") {
        form.appendChild(buildInput("f-host", "Host", draft.host));
        form.appendChild(buildInput("f-user", "User", draft.user));
        form.appendChild(buildInput("f-port", "SSH Port", draft.port));
        form.appendChild(
          buildSelect(
            "f-authMethod",
            "Auth Method",
            [
              { value: "agent", label: "ssh-agent" },
              { value: "password", label: "password" },
              { value: "key", label: "private key" }
            ],
            draft.authMethod
          )
        );
        form.appendChild(buildInput("f-keyPath", "Key Path", draft.keyPath));
        form.appendChild(buildInput("f-password", "Password", "", "password"));
        form.appendChild(buildInput("f-passphrase", "Passphrase", "", "password"));
      }
      wrap.appendChild(form);

      const actions = document.createElement("div");
      actions.className = "group";
      const save = document.createElement("button");
      save.className = "setting-row clickable";
      save.innerHTML =
        '<div class="row"><span class="action-label">' +
        "Save Session" +
        '</span><span class="chevron">›</span></div>';
      actions.appendChild(save);
      wrap.appendChild(actions);

      body.appendChild(wrap);

      const updateDraft = () => {
        const read = (id) => document.getElementById(id)?.value || "";
        state.draft = {
          name: read("f-name"),
          type: read("f-type") || "local",
          renodePath: read("f-renodePath"),
          workspace: read("f-workspace"),
          buildCommand: read("f-buildCommand"),
          scriptPath: read("f-scriptPath"),
          remoteRescPath: read("f-remoteRescPath"),
          firmwarePath: read("f-firmwarePath"),
          replPath: read("f-replPath"),
          gdbPort: read("f-gdbPort"),
          host: read("f-host"),
          user: read("f-user"),
          port: read("f-port"),
          authMethod: read("f-authMethod") || "agent",
          keyPath: read("f-keyPath"),
          password: read("f-password"),
          passphrase: read("f-passphrase")
        };
      };

      body.querySelectorAll("input,select").forEach((el) => {
        el.addEventListener("input", updateDraft);
        el.addEventListener("change", () => {
          updateDraft();
          if (el.id === "f-type") {
            render();
          }
        });
      });

      save.addEventListener("click", () => {
        updateDraft();
        const payload = toPayload(state.draft);
        if (!payload) {
          return;
        }
        if (editing && session) {
          vscode.postMessage({ type: "updateSession", sessionId: session.id, draft: payload.draft, secret: payload.secret });
        } else {
          vscode.postMessage({ type: "createSession", draft: payload.draft, secret: payload.secret });
        }
        state.mode = "list";
        state.draft = null;
        render();
      });

      back.addEventListener("click", () => {
        state.mode = "list";
        state.draft = null;
        render();
      });
    }

    function toPayload(draft) {
      const gdbPort = Number(draft.gdbPort);
      if (!Number.isInteger(gdbPort) || gdbPort <= 0 || gdbPort > 65535) {
        return null;
      }
      const remotePort = Number(draft.port || "22");
      const result = {
        draft: {
          name: draft.name || "",
          type: draft.type === "remote" ? "remote" : "local",
          renodePath: draft.renodePath || "",
          workspace: draft.workspace || "",
          buildCommand: draft.buildCommand || undefined,
          scriptPath: draft.scriptPath || undefined,
          remoteRescPath: draft.type === "remote" ? draft.remoteRescPath || undefined : undefined,
          firmwarePath: draft.firmwarePath || undefined,
          replPath: draft.replPath || undefined,
          gdbPort,
          host: draft.type === "remote" ? draft.host || undefined : undefined,
          user: draft.type === "remote" ? draft.user || undefined : undefined,
          port: draft.type === "remote" ? (Number.isInteger(remotePort) ? remotePort : 22) : undefined,
          auth:
            draft.type === "remote"
              ? { method: draft.authMethod, keyPath: draft.authMethod === "key" ? draft.keyPath || undefined : undefined }
              : undefined
        },
        secret:
          draft.type === "remote"
            ? {
                password: draft.authMethod === "password" ? draft.password || undefined : undefined,
                passphrase: draft.authMethod === "key" ? draft.passphrase || undefined : undefined
              }
            : undefined
      };
      return result;
    }

    function runAction(action) {
      vscode.postMessage({ type: "runAction", action });
    }

    function titleCase(value) {
      return String(value || "")
        .replace(/([A-Z])/g, " $1")
        .replace(/[-_]+/g, " ")
        .trim()
        .replace(/^./, (ch) => ch.toUpperCase());
    }

    function renderListDetail() {
      body.innerHTML = "";
      body.classList.remove("empty-mode");
      const content = document.createElement("div");
      content.className = "content";
      const header = document.createElement("div");
      header.className = "page-header";
      const titleBlock = document.createElement("div");
      titleBlock.className = "page-title-block";
      titleBlock.innerHTML =
        '<h1 class="page-title">Renode</h1>' +
        '<p class="page-subtitle">Sessions</p>';
      const actions = document.createElement("div");
      actions.className = "header-actions";
      const addButton = document.createElement("button");
      addButton.className = "icon-button";
      addButton.title = "Add Session";
      addButton.setAttribute("aria-label", "Add Session");
      addButton.textContent = "+";
      addButton.addEventListener("click", openCreate);
      actions.appendChild(addButton);
      header.appendChild(titleBlock);
      header.appendChild(actions);
      content.appendChild(header);
      const list = document.createElement("div");
      list.className = "session-list";

      state.sessions.forEach((session) => {
        const card = document.createElement("div");
        card.className = "session-card";

        const row = document.createElement("button");
        row.className =
          "setting-row clickable" +
          (session.id === state.expandedSessionId ? " active expanded" : "");
        row.innerHTML =
          '<div class="row">' +
          '<span class="row-main"><span class="v session-name">' + session.name + "</span></span>" +
          '<span class="session-meta">' +
          '<span class="badge type-' + session.type + '">' + titleCase(session.type) + "</span>" +
          '<span class="badge status-' + session.status + '"><span class="status-dot"></span>' + titleCase(session.status) + "</span>" +
          "</span>" +
          "</div>";
        row.addEventListener("click", () => {
          state.expandedSessionId = state.expandedSessionId === session.id ? undefined : session.id;
          vscode.postMessage({ type: "selectSession", sessionId: session.id });
          render();
        });
        card.appendChild(row);

        if (session.id === state.expandedSessionId) {
          const expanded = document.createElement("div");
          expanded.className = "inline-panel";

          const detailsLabel = document.createElement("p");
          detailsLabel.className = "inline-section-label";
          detailsLabel.textContent = "Details";
          expanded.appendChild(detailsLabel);

          const detailGroup = document.createElement("div");
          detailGroup.className = "inline-group";
          [
            ["Name", session.name],
            ["Type", session.type],
            ["Status", session.status],
            ["Workspace", session.workspace],
            ["Local RESC", session.scriptPath || "-"],
            ["Remote RESC", session.remoteRescPath || "-"],
            ["Local ELF", session.firmwarePath || "-"],
            ["Renode", session.renodePath],
            ["GDB Port", String(session.gdbPort)]
          ].forEach(([k, v]) => {
            const detailRow = document.createElement("div");
            detailRow.className = "setting-row";
            detailRow.innerHTML =
              '<div class="detail-grid"><span class="detail-key">' + k + '</span><span class="detail-value">' + v + "</span></div>";
            detailGroup.appendChild(detailRow);
          });

          if (session.type === "remote") {
            const remoteRow = document.createElement("div");
            remoteRow.className = "setting-row";
            remoteRow.innerHTML =
              '<div class="detail-grid"><span class="detail-key">Remote</span><span class="detail-value">' +
              (session.user || "-") +
              "@" +
              (session.host || "-") +
              ":" +
              (session.port || 22) +
              "</span></div>";
            detailGroup.appendChild(remoteRow);
          }

          expanded.appendChild(detailGroup);

          const actionsLabel = document.createElement("p");
          actionsLabel.className = "inline-section-label";
          actionsLabel.textContent = "Actions";
          expanded.appendChild(actionsLabel);

          const actionGroup = document.createElement("div");
          actionGroup.className = "inline-group";
          [
            ["Check Session", "check"],
            ["Connect", "connect"],
            ["Start Renode", "start"],
            ["Start with Debug", "startWithDebug"],
            ["Run UART Log Test", "uartLogTest"],
            ["Stop Session", "stop"]
          ].forEach(([label, action]) => {
            const btn = document.createElement("button");
            btn.className = "setting-row clickable inline-action";
            btn.innerHTML =
              '<div class="row"><span class="action-label">' + label + '</span><span class="chevron">›</span></div>';
            btn.addEventListener("click", (e) => {
              e.stopPropagation();
              runAction(action);
            });
            actionGroup.appendChild(btn);
          });

          const editBtn = document.createElement("button");
          editBtn.className = "setting-row clickable inline-action";
          editBtn.innerHTML =
            '<div class="row"><span class="action-label">Edit Session</span><span class="chevron">›</span></div>';
          editBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            state.mode = "edit";
            state.draft = draftFromSession(session);
            render();
          });
          actionGroup.appendChild(editBtn);

          const delBtn = document.createElement("button");
          delBtn.className = "setting-row clickable inline-action";
          delBtn.innerHTML =
            '<div class="row"><span class="destructive">Delete Session</span><span class="chevron">›</span></div>';
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            vscode.postMessage({ type: "deleteSession", sessionId: session.id });
          });
          actionGroup.appendChild(delBtn);

          expanded.appendChild(actionGroup);
          card.appendChild(expanded);
        }

        list.appendChild(card);
      });
      content.appendChild(list);

      body.appendChild(content);
    }

    function openCreate() {
      state.mode = "create";
      state.expandedSessionId = undefined;
      state.draft = withDefaults(draftFromSession(undefined));
      render();
    }

    function slugifySessionName(value) {
      const slug = String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      return slug || "session";
    }

    function nextDefaultName(type) {
      const base = type === "remote" ? "remote-session" : "local-session";
      const existing = new Set(
        state.sessions.map((session) => String(session.name || "").trim().toLowerCase()).filter((name) => name.length > 0)
      );
      if (!existing.has(base)) {
        return base;
      }
      let index = 2;
      while (existing.has(base + "-" + index)) {
        index += 1;
      }
      return base + "-" + index;
    }

    function sessionScaffold(name) {
      const slug = slugifySessionName(name);
      const root = "\${workspaceFolder}/sessions/" + slug;
      return {
        slug,
        localRoot: root,
        buildCommand: buildCommandPrefix + ".\\\\sessions\\\\" + slug + "\\\\firmware\\\\build.ps1",
        scriptPath: root + "/renode/platform.resc",
        firmwarePath: root + "/build/firmware.elf"
      };
    }

    function withDefaults(draft) {
      const isRemote = draft.type === "remote";
      const name = draft.name || nextDefaultName(draft.type);
      const scaffold = sessionScaffold(name);
      const remoteWorkspace = draft.workspace || (isRemote ? "/home/orangepi/object/renode_portable/sessions/" + scaffold.slug : scaffold.localRoot);
      return {
        ...draft,
        name,
        renodePath: draft.renodePath || (isRemote ? "/home/orangepi/object/renode_portable/renode" : "renode"),
        workspace: remoteWorkspace,
        buildCommand: draft.buildCommand || scaffold.buildCommand,
        scriptPath: draft.scriptPath || scaffold.scriptPath,
        remoteRescPath: isRemote ? (draft.remoteRescPath || (remoteWorkspace + "/platform.resc")) : "",
        firmwarePath: draft.firmwarePath || scaffold.firmwarePath,
        gdbPort: draft.gdbPort || "3333",
        host: isRemote ? (draft.host || "192.168.31.135") : "",
        user: isRemote ? (draft.user || "root") : "",
        port: isRemote ? (draft.port || "22") : ""
      };
    }

    function render() {
      if (state.mode === "create") {
        renderEditor(false);
        return;
      }
      if (state.mode === "edit") {
        renderEditor(true);
        return;
      }
      if (state.sessions.length === 0) {
        renderEmpty();
        return;
      }
      renderListDetail();
    }

    window.addEventListener("message", (event) => {
      const data = event.data;
      if (data?.type !== "model") {
        return;
      }
      state.sessions = Array.isArray(data.payload?.sessions) ? data.payload.sessions : [];
      state.activeSessionId = data.payload?.activeSessionId;
      if (
        state.expandedSessionId &&
        !state.sessions.some((session) => session.id === state.expandedSessionId)
      ) {
        state.expandedSessionId = undefined;
      }
      if (state.mode !== "create" && state.mode !== "edit") {
        state.mode = "list";
      }
      render();
    });

    vscode.postMessage({ type: "ready" });
  </script>
</body>
</html>`;
  }
}
