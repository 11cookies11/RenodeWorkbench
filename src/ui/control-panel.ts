import * as vscode from "vscode";
import type { RenodeSession, SessionDraft } from "../domain/renode-session";

export type SessionActionName = "check" | "start" | "startWithDebug" | "stop" | "connect";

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
      --bg: var(--vscode-sideBar-background);
      --panel: var(--vscode-editorWidget-background);
      --panel-2: color-mix(in srgb, var(--panel) 94%, var(--text) 6%);
      --line: var(--vscode-panel-border);
      --text: var(--vscode-foreground);
      --muted: var(--vscode-descriptionForeground);
      --focus: var(--vscode-focusBorder);
      --button-bg: var(--vscode-button-secondaryBackground);
      --button-fg: var(--vscode-button-secondaryForeground);
      --button-hover: var(--vscode-button-secondaryHoverBackground);
      --input-bg: var(--vscode-input-background);
      --input-fg: var(--vscode-input-foreground);
      --input-border: var(--vscode-input-border);
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: var(--vscode-font-family, "Segoe UI", sans-serif);
      font-size: var(--vscode-font-size, 13px);
    }
    .app {
      height: 100%;
      padding: 10px;
      overflow: auto;
    }
    button {
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--button-bg);
      color: var(--button-fg);
      font-size: 12px;
      padding: 8px;
      cursor: pointer;
    }
    button:hover { background: var(--button-hover); }
    .body {
      min-height: 0;
      border: 0;
      border-radius: 16px;
      background: transparent;
      display: block;
    }
    .content {
      display: grid;
      gap: 12px;
      align-content: start;
    }
    .section-label {
      margin: 2px 4px 0;
      color: var(--muted);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .group {
      border: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
      border-radius: 14px;
      background: var(--panel);
      overflow: hidden;
    }
    .setting-row {
      width: 100%;
      border: 0;
      border-bottom: 1px solid color-mix(in srgb, var(--line) 65%, transparent);
      background: transparent;
      color: var(--text);
      padding: 10px 12px;
      display: grid;
      gap: 6px;
      text-align: left;
    }
    .setting-row:last-child {
      border-bottom: 0;
    }
    .setting-row.clickable {
      cursor: pointer;
    }
    .setting-row.clickable:hover {
      background: color-mix(in srgb, var(--panel) 90%, var(--text) 10%);
    }
    .setting-row.active {
      background: color-mix(in srgb, var(--panel) 87%, var(--focus) 13%);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .k {
      color: var(--muted);
      font-size: 12px;
    }
    .v {
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
    }
    .hint {
      margin: 0;
      color: var(--muted);
      font-size: 12px;
      line-height: 1.45;
    }
    .action-label {
      color: var(--vscode-textLink-foreground, var(--text));
      font-weight: 600;
    }
    .destructive {
      color: var(--vscode-errorForeground, #d9534f);
      font-weight: 600;
    }
    .chevron {
      color: var(--muted);
      font-size: 14px;
    }
    .row-input {
      display: grid;
      grid-template-columns: minmax(88px, 0.35fr) minmax(0, 0.65fr);
      align-items: center;
      gap: 10px;
    }
    input, select {
      border: 1px solid var(--input-border);
      border-radius: 8px;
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
    }
  </style>
</head>
<body>
  <main class="app">
    <section class="body" id="body"></section>
  </main>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const body = document.getElementById("body");

    const state = {
      sessions: [],
      activeSessionId: undefined,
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
        scriptPath: session?.scriptPath || "",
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
      const content = document.createElement("div");
      content.className = "content";

      const label = document.createElement("p");
      label.className = "section-label";
      label.textContent = "Sessions";
      content.appendChild(label);

      const group = document.createElement("div");
      group.className = "group";
      const addRow = document.createElement("button");
      addRow.className = "setting-row clickable";
      addRow.innerHTML = '<div class="row"><span class="action-label">Add Session</span><span class="chevron">›</span></div>';
      addRow.addEventListener("click", openCreate);
      group.appendChild(addRow);
      content.appendChild(group);

      const hint = document.createElement("p");
      hint.className = "hint";
      hint.style.padding = "0 6px";
      hint.textContent = "Create a local or remote session first.";
      content.appendChild(hint);

      body.appendChild(content);
    }

    function renderEditor(editing) {
      body.innerHTML = "";
      const session = editing ? activeSession() : undefined;
      if (!state.draft) {
        state.draft = withDefaults(draftFromSession(session));
      }
      const draft = state.draft;

      const wrap = document.createElement("div");
      wrap.className = "content";
      const title = document.createElement("h3");
      title.className = "section-label";
      title.textContent = editing ? "Edit Session" : "Create Session";
      wrap.appendChild(title);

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
      form.appendChild(buildInput("f-scriptPath", "Script Path", draft.scriptPath));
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

      const actionLabel = document.createElement("p");
      actionLabel.className = "section-label";
      actionLabel.textContent = "Actions";
      wrap.appendChild(actionLabel);

      const actions = document.createElement("div");
      actions.className = "group";
      const save = document.createElement("button");
      save.className = "setting-row clickable";
      save.innerHTML =
        '<div class="row"><span class="action-label">' +
        (editing ? "Save Session" : "Create Session") +
        '</span><span class="chevron">›</span></div>';
      const cancel = document.createElement("button");
      cancel.className = "setting-row clickable";
      cancel.innerHTML = '<div class="row"><span>Cancel</span><span class="chevron">›</span></div>';
      actions.appendChild(save);
      actions.appendChild(cancel);
      wrap.appendChild(actions);

      body.appendChild(wrap);

      const updateDraft = () => {
        const read = (id) => document.getElementById(id)?.value || "";
        state.draft = {
          name: read("f-name"),
          type: read("f-type") || "local",
          renodePath: read("f-renodePath"),
          workspace: read("f-workspace"),
          scriptPath: read("f-scriptPath"),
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
      });

      cancel.addEventListener("click", () => {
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
          scriptPath: draft.scriptPath || undefined,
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

    function renderListDetail() {
      body.innerHTML = "";
      const content = document.createElement("div");
      content.className = "content";

      const sessionsTitle = document.createElement("p");
      sessionsTitle.className = "section-label";
      sessionsTitle.textContent = "Sessions";
      content.appendChild(sessionsTitle);
      const list = document.createElement("div");
      list.className = "group";

      state.sessions.forEach((session) => {
        const row = document.createElement("button");
        row.className = "setting-row clickable" + (session.id === state.activeSessionId ? " active" : "");
        row.innerHTML =
          '<div class="row">' +
          '<span class="v">' + session.name + "</span>" +
          '<span class="k">' + session.type + " · " + session.status + "</span>" +
          "</div>";
        row.addEventListener("click", () => {
          vscode.postMessage({ type: "selectSession", sessionId: session.id });
        });
        list.appendChild(row);
      });
      const addRow = document.createElement("button");
      addRow.className = "setting-row clickable";
      addRow.innerHTML = '<div class="row"><span class="action-label">Add Session</span><span class="chevron">›</span></div>';
      addRow.addEventListener("click", openCreate);
      list.appendChild(addRow);
      content.appendChild(list);

      const detailTitle = document.createElement("p");
      detailTitle.className = "section-label";
      detailTitle.textContent = "Active Session";
      content.appendChild(detailTitle);
      const detailBody = document.createElement("div");
      detailBody.className = "group";

      const active = activeSession();
      if (active) {
        [
          ["Name", active.name],
          ["Type", active.type],
          ["Status", active.status],
          ["Workspace", active.workspace],
          ["Renode", active.renodePath],
          ["GDB Port", String(active.gdbPort)]
        ].forEach(([k, v]) => {
          const row = document.createElement("div");
          row.className = "setting-row";
          row.innerHTML =
            '<div class="row"><span class="k">' + k + '</span><span class="v">' + v + "</span></div>";
          detailBody.appendChild(row);
        });

        if (active.type === "remote") {
          const row = document.createElement("div");
          row.className = "setting-row";
          row.innerHTML =
            '<div class="row"><span class="k">Remote</span><span class="v">' +
            (active.user || "-") +
            "@" +
            (active.host || "-") +
            ":" +
            (active.port || 22) +
            "</span></div>";
          detailBody.appendChild(row);
        }
        content.appendChild(detailBody);

        const actionTitle = document.createElement("p");
        actionTitle.className = "section-label";
        actionTitle.textContent = "Actions";
        content.appendChild(actionTitle);
        const actionGroup = document.createElement("div");
        actionGroup.className = "group";
        [
          ["Check Session", "check"],
          ["Connect", "connect"],
          ["Start Renode", "start"],
          ["Start with Debug", "startWithDebug"],
          ["Stop Session", "stop"]
        ].forEach(([label, action]) => {
          const btn = document.createElement("button");
          btn.className = "setting-row clickable";
          btn.innerHTML =
            '<div class="row"><span class="action-label">' + label + '</span><span class="chevron">›</span></div>';
          btn.addEventListener("click", () => runAction(action));
          actionGroup.appendChild(btn);
        });
        const editBtn = document.createElement("button");
        editBtn.className = "setting-row clickable";
        editBtn.innerHTML = '<div class="row"><span class="action-label">Edit Session</span><span class="chevron">›</span></div>';
        editBtn.addEventListener("click", () => {
          state.mode = "edit";
          state.draft = draftFromSession(active);
          render();
        });
        const delBtn = document.createElement("button");
        delBtn.className = "setting-row clickable";
        delBtn.innerHTML = '<div class="row"><span class="destructive">Delete Session</span><span class="chevron">›</span></div>';
        delBtn.addEventListener("click", () => {
          vscode.postMessage({ type: "deleteSession", sessionId: active.id });
        });
        actionGroup.appendChild(editBtn);
        actionGroup.appendChild(delBtn);
        content.appendChild(actionGroup);
      } else {
        const hint = document.createElement("p");
        hint.className = "hint";
        hint.textContent = "Select one session from the list.";
        detailBody.appendChild(hint);
        content.appendChild(detailBody);
      }

      body.appendChild(content);
    }

    function openCreate() {
      state.mode = "create";
      state.draft = withDefaults(draftFromSession(undefined));
      render();
    }

    function withDefaults(draft) {
      const isRemote = draft.type === "remote";
      return {
        ...draft,
        name: draft.name || (isRemote ? "remote-session" : "local-session"),
        renodePath: draft.renodePath || "renode",
        workspace: draft.workspace || "\${workspaceFolder}",
        scriptPath: draft.scriptPath || "\${workspaceFolder}/renode/platform.resc",
        firmwarePath: draft.firmwarePath || "\${workspaceFolder}/build/firmware.elf",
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
      if (!state.activeSessionId && state.sessions.length > 0) {
        state.activeSessionId = state.sessions[0].id;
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
