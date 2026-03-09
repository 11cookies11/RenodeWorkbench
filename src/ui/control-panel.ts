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
      --bg: #101720;
      --panel: #15212e;
      --panel-2: #1a2938;
      --line: rgba(138, 173, 210, 0.24);
      --text: #d7e4f2;
      --muted: #8ea7be;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body {
      background: linear-gradient(180deg, #0e1520, #121d2b 60%, #101a26);
      color: var(--text);
      font-family: "Bahnschrift", "Segoe UI", sans-serif;
    }
    .app {
      height: 100%;
      padding: 10px;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 10px;
    }
    .head {
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--panel);
      padding: 10px 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .title { margin: 0; font-size: 14px; color: var(--muted); text-transform: uppercase; }
    .subtitle { margin: 2px 0 0; font-size: 18px; font-weight: 600; }
    button {
      border: 1px solid rgba(122, 165, 205, 0.35);
      border-radius: 8px;
      background: #152434;
      color: var(--text);
      font-size: 12px;
      padding: 8px;
      cursor: pointer;
    }
    .body {
      min-height: 0;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--panel);
      display: grid;
      overflow: hidden;
    }
    .empty {
      display: grid;
      place-items: center;
      text-align: center;
      gap: 8px;
      padding: 20px;
    }
    .empty h3 { margin: 0; }
    .empty p { margin: 0; color: var(--muted); font-size: 12px; }
    .two-col {
      display: grid;
      grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      min-height: 0;
    }
    .sessions {
      border-right: 1px solid var(--line);
      padding: 10px;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 10px;
    }
    .detail {
      padding: 10px;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 10px;
      min-height: 0;
    }
    .section-title {
      margin: 0;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      font-size: 12px;
    }
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
      overflow: auto;
      display: grid;
      gap: 8px;
      align-content: start;
    }
    .session-item {
      border: 1px solid rgba(122, 160, 194, 0.3);
      border-radius: 10px;
      background: var(--panel-2);
      padding: 8px;
      cursor: pointer;
      display: grid;
      gap: 4px;
    }
    .session-item.active {
      border-color: rgba(97, 181, 245, 0.72);
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .tag { font-size: 10px; color: var(--muted); text-transform: uppercase; }
    .name { margin: 0; font-size: 13px; font-weight: 600; }
    .status { font-size: 11px; color: var(--muted); }
    .detail-body {
      min-height: 0;
      overflow: auto;
      display: grid;
      gap: 10px;
      align-content: start;
    }
    .card {
      border: 1px solid rgba(122, 160, 194, 0.27);
      border-radius: 10px;
      background: var(--panel-2);
      padding: 9px;
      display: grid;
      gap: 8px;
    }
    .hint { margin: 0; color: var(--muted); font-size: 12px; word-break: break-word; }
    .actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .form { display: grid; gap: 8px; }
    .field { display: grid; gap: 4px; }
    .field label { font-size: 11px; color: var(--muted); }
    input, select {
      border: 1px solid rgba(126, 161, 196, 0.32);
      border-radius: 8px;
      background: #0f1823;
      color: var(--text);
      height: 30px;
      padding: 0 9px;
      font-size: 12px;
      outline: none;
    }
    @media (max-width: 780px) {
      .two-col { grid-template-columns: 1fr; }
      .sessions { border-right: 0; border-bottom: 1px solid var(--line); }
      .actions { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <main class="app">
    <header class="head">
      <div>
        <p class="title">Renode</p>
        <p class="subtitle">Session Manager</p>
      </div>
      <button id="add-session">Add Session</button>
    </header>
    <section class="body" id="body"></section>
  </main>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const body = document.getElementById("body");
    const addButton = document.getElementById("add-session");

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
      row.className = "field";
      const l = document.createElement("label");
      l.textContent = label;
      const input = document.createElement("input");
      input.id = id;
      input.value = value || "";
      if (type) {
        input.type = type;
      }
      row.appendChild(l);
      row.appendChild(input);
      return row;
    }

    function buildSelect(id, label, options, selected) {
      const row = document.createElement("div");
      row.className = "field";
      const l = document.createElement("label");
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
      row.appendChild(l);
      row.appendChild(select);
      return row;
    }

    function renderEmpty() {
      body.innerHTML = "";
      const panel = document.createElement("div");
      panel.className = "empty";
      const title = document.createElement("h3");
      title.textContent = "No sessions yet";
      const hint = document.createElement("p");
      hint.textContent = "Create a local or remote session first.";
      const add = document.createElement("button");
      add.textContent = "Add Session";
      add.addEventListener("click", openCreate);
      panel.appendChild(title);
      panel.appendChild(hint);
      panel.appendChild(add);
      body.appendChild(panel);
    }

    function renderEditor(editing) {
      body.innerHTML = "";
      const session = editing ? activeSession() : undefined;
      if (!state.draft) {
        state.draft = draftFromSession(session);
      }
      const draft = state.draft;

      const wrap = document.createElement("div");
      wrap.className = "detail";
      const title = document.createElement("h3");
      title.className = "section-title";
      title.textContent = editing ? "Edit Session" : "Create Session";
      wrap.appendChild(title);

      const content = document.createElement("div");
      content.className = "detail-body";

      const card = document.createElement("div");
      card.className = "card form";
      card.appendChild(buildInput("f-name", "Name", draft.name));
      card.appendChild(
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
      card.appendChild(buildInput("f-renodePath", "Renode Path", draft.renodePath));
      card.appendChild(buildInput("f-workspace", "Workspace", draft.workspace));
      card.appendChild(buildInput("f-scriptPath", "Script Path", draft.scriptPath));
      card.appendChild(buildInput("f-firmwarePath", "Firmware/ELF Path", draft.firmwarePath));
      card.appendChild(buildInput("f-replPath", "REPL Path", draft.replPath));
      card.appendChild(buildInput("f-gdbPort", "GDB Port", draft.gdbPort));
      content.appendChild(card);

      if (draft.type === "remote") {
        const remoteCard = document.createElement("div");
        remoteCard.className = "card form";
        remoteCard.appendChild(buildInput("f-host", "Host", draft.host));
        remoteCard.appendChild(buildInput("f-user", "User", draft.user));
        remoteCard.appendChild(buildInput("f-port", "SSH Port", draft.port));
        remoteCard.appendChild(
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
        remoteCard.appendChild(buildInput("f-keyPath", "Key Path", draft.keyPath));
        remoteCard.appendChild(buildInput("f-password", "Password", "", "password"));
        remoteCard.appendChild(buildInput("f-passphrase", "Passphrase", "", "password"));
        content.appendChild(remoteCard);
      }

      const actionCard = document.createElement("div");
      actionCard.className = "card";
      const row = document.createElement("div");
      row.className = "actions";
      const save = document.createElement("button");
      save.textContent = editing ? "Save Session" : "Create Session";
      const cancel = document.createElement("button");
      cancel.textContent = "Cancel";
      row.appendChild(save);
      row.appendChild(cancel);
      actionCard.appendChild(row);
      content.appendChild(actionCard);

      wrap.appendChild(content);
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
      const shell = document.createElement("div");
      shell.className = "two-col";

      const sessionsPane = document.createElement("section");
      sessionsPane.className = "sessions";
      const sessionsTitle = document.createElement("h3");
      sessionsTitle.className = "section-title";
      sessionsTitle.textContent = "Sessions";
      const list = document.createElement("ul");
      list.className = "list";
      sessionsPane.appendChild(sessionsTitle);
      sessionsPane.appendChild(list);

      state.sessions.forEach((session) => {
        const li = document.createElement("li");
        li.className = "session-item" + (session.id === state.activeSessionId ? " active" : "");
        const top = document.createElement("div");
        top.className = "row";
        const name = document.createElement("p");
        name.className = "name";
        name.textContent = session.name;
        const tag = document.createElement("span");
        tag.className = "tag";
        tag.textContent = session.type;
        top.appendChild(name);
        top.appendChild(tag);
        const status = document.createElement("div");
        status.className = "status";
        status.textContent = "status=" + session.status;
        li.appendChild(top);
        li.appendChild(status);
        li.addEventListener("click", () => {
          vscode.postMessage({ type: "selectSession", sessionId: session.id });
        });
        list.appendChild(li);
      });

      const detail = document.createElement("section");
      detail.className = "detail";
      const detailTitle = document.createElement("h3");
      detailTitle.className = "section-title";
      detailTitle.textContent = "Details";
      const detailBody = document.createElement("div");
      detailBody.className = "detail-body";
      detail.appendChild(detailTitle);
      detail.appendChild(detailBody);

      const active = activeSession();
      if (active) {
        const info = document.createElement("div");
        info.className = "card";
        const n = document.createElement("div");
        n.textContent = active.name;
        const h1 = document.createElement("p");
        h1.className = "hint";
        h1.textContent = "type=" + active.type + ", status=" + active.status;
        const h2 = document.createElement("p");
        h2.className = "hint";
        h2.textContent = "workspace=" + active.workspace;
        const h3 = document.createElement("p");
        h3.className = "hint";
        h3.textContent = "renode=" + active.renodePath + ", gdb=" + active.gdbPort;
        info.appendChild(n);
        info.appendChild(h1);
        info.appendChild(h2);
        info.appendChild(h3);

        if (active.type === "remote") {
          const h4 = document.createElement("p");
          h4.className = "hint";
          h4.textContent = "remote=" + (active.user || "-") + "@" + (active.host || "-") + ":" + (active.port || 22);
          info.appendChild(h4);
        }

        const controls = document.createElement("div");
        controls.className = "card";
        const actions = document.createElement("div");
        actions.className = "actions";
        [
          ["Check Session", "check"],
          ["Connect", "connect"],
          ["Start Renode", "start"],
          ["Start with Debug", "startWithDebug"],
          ["Stop Session", "stop"]
        ].forEach(([label, action]) => {
          const btn = document.createElement("button");
          btn.textContent = label;
          btn.addEventListener("click", () => runAction(action));
          actions.appendChild(btn);
        });
        const editBtn = document.createElement("button");
        editBtn.textContent = "Edit Session";
        editBtn.addEventListener("click", () => {
          state.mode = "edit";
          state.draft = draftFromSession(active);
          render();
        });
        const delBtn = document.createElement("button");
        delBtn.textContent = "Delete Session";
        delBtn.addEventListener("click", () => {
          vscode.postMessage({ type: "deleteSession", sessionId: active.id });
        });
        controls.appendChild(actions);
        controls.appendChild(editBtn);
        controls.appendChild(delBtn);

        detailBody.appendChild(info);
        detailBody.appendChild(controls);
      } else {
        const hint = document.createElement("p");
        hint.className = "hint";
        hint.textContent = "Select one session from the list.";
        detailBody.appendChild(hint);
      }

      shell.appendChild(sessionsPane);
      shell.appendChild(detail);
      body.appendChild(shell);
    }

    function openCreate() {
      state.mode = "create";
      state.draft = draftFromSession(undefined);
      render();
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

    addButton.addEventListener("click", openCreate);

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
