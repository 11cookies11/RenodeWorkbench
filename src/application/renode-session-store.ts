import type * as vscode from "vscode";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  createSessionFromDraft,
  type RenodeSession,
  type SessionDraft,
  type SessionStatus,
  updateSessionFromDraft
} from "../domain/renode-session";

const STORE_KEY = "renodeWorkbench.sessions.v1";
const ACTIVE_KEY = "renodeWorkbench.sessions.activeId.v1";

type PersistedState = {
  readonly sessions: readonly RenodeSession[];
  readonly activeSessionId?: string;
};

type ConfigFileState = {
  readonly version: 1;
  readonly activeSessionId?: string;
  readonly sessions: readonly RenodeSession[];
};

export class RenodeSessionStore {
  private sessions: RenodeSession[] = [];
  private activeSessionId: string | undefined;
  private readonly listeners = new Set<() => void>();

  public constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly options?: { readonly configFilePath?: string }
  ) {
    const persisted = this.context.workspaceState.get<PersistedState>(STORE_KEY);
    this.sessions = [...(persisted?.sessions ?? [])];
    this.activeSessionId =
      persisted?.activeSessionId ?? this.context.workspaceState.get<string>(ACTIVE_KEY) ?? this.sessions[0]?.id;
  }

  public list(): readonly RenodeSession[] {
    return this.sessions;
  }

  public getActive(): RenodeSession | undefined {
    if (!this.activeSessionId) {
      return undefined;
    }
    return this.sessions.find((item) => item.id === this.activeSessionId);
  }

  public getActiveId(): string | undefined {
    return this.activeSessionId;
  }

  public getConfigFilePath(): string | undefined {
    return this.options?.configFilePath;
  }

  public async reloadFromConfigFile(clearOnMissing = false): Promise<boolean> {
    const path = this.getConfigFilePath();
    if (!path) {
      return false;
    }

    try {
      const raw = await readFile(path, "utf8");
      const parsed = JSON.parse(raw) as ConfigFileState;
      if (!Array.isArray(parsed.sessions)) {
        throw new Error("Invalid renode-sessions.json: sessions must be an array.");
      }
      this.sessions = parsed.sessions.map((item) => this.normalizeSession(item));
      this.activeSessionId = parsed.activeSessionId ?? this.sessions[0]?.id;
      await this.persistWorkspaceStateOnly();
      this.emitChange();
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("ENOENT")) {
        if (clearOnMissing) {
          this.sessions = [];
          this.activeSessionId = undefined;
          await this.persistWorkspaceStateOnly();
          this.emitChange();
        }
        return false;
      }
      throw error;
    }
  }

  public async syncToConfigFile(): Promise<void> {
    await this.persistConfigFile();
  }

  public create(draft: SessionDraft): RenodeSession {
    this.validateDraft(draft);
    const created = createSessionFromDraft(draft);
    this.sessions = [...this.sessions, created];
    this.activeSessionId = created.id;
    void this.persist();
    this.emitChange();
    return created;
  }

  public update(id: string, draft: SessionDraft): RenodeSession {
    const current = this.sessions.find((item) => item.id === id);
    if (!current) {
      throw new Error(`Session not found: ${id}`);
    }
    this.validateDraft(draft, id);
    const updated = updateSessionFromDraft(current, draft);
    this.sessions = this.sessions.map((item) => (item.id === id ? updated : item));
    void this.persist();
    this.emitChange();
    return updated;
  }

  public remove(id: string): void {
    const exists = this.sessions.some((item) => item.id === id);
    if (!exists) {
      return;
    }
    this.sessions = this.sessions.filter((item) => item.id !== id);
    if (this.activeSessionId === id) {
      this.activeSessionId = this.sessions[0]?.id;
    }
    void this.deleteSessionSecret(id);
    void this.persist();
    this.emitChange();
  }

  public select(id: string): void {
    if (!this.sessions.some((item) => item.id === id)) {
      throw new Error(`Session not found: ${id}`);
    }
    this.activeSessionId = id;
    void this.persist();
    this.emitChange();
  }

  public setStatus(id: string, status: SessionStatus, message?: string, error?: string): void {
    let changed = false;
    this.sessions = this.sessions.map((item) => {
      if (item.id !== id) {
        return item;
      }
      changed = true;
      return {
        ...item,
        status,
        lastMessage: message,
        lastError: error,
        updatedAt: Date.now()
      };
    });
    if (!changed) {
      throw new Error(`Session not found: ${id}`);
    }
    void this.persist();
    this.emitChange();
  }

  public async setSessionSecret(id: string, password?: string, passphrase?: string): Promise<void> {
    if (password && password.trim()) {
      await this.context.secrets.store(this.secretKey(id, "password"), password);
    }
    if (passphrase && passphrase.trim()) {
      await this.context.secrets.store(this.secretKey(id, "passphrase"), passphrase);
    }
  }

  public async getSessionSecret(id: string): Promise<{ password?: string; passphrase?: string }> {
    const [password, passphrase] = await Promise.all([
      this.context.secrets.get(this.secretKey(id, "password")),
      this.context.secrets.get(this.secretKey(id, "passphrase"))
    ]);
    return {
      password: password ?? undefined,
      passphrase: passphrase ?? undefined
    };
  }

  public onDidChange(listener: () => void): vscode.Disposable {
    this.listeners.add(listener);
    return {
      dispose: () => this.listeners.delete(listener)
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async persist(): Promise<void> {
    await this.persistWorkspaceStateOnly();
    await this.persistConfigFile();
  }

  private async persistWorkspaceStateOnly(): Promise<void> {
    await this.context.workspaceState.update(STORE_KEY, {
      sessions: this.sessions,
      activeSessionId: this.activeSessionId
    } satisfies PersistedState);
    await this.context.workspaceState.update(ACTIVE_KEY, this.activeSessionId);
  }

  private async persistConfigFile(): Promise<void> {
    const path = this.getConfigFilePath();
    if (!path) {
      return;
    }
    const payload: ConfigFileState = {
      version: 1,
      activeSessionId: this.activeSessionId,
      sessions: this.sessions
    };
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  }

  private async deleteSessionSecret(id: string): Promise<void> {
    await Promise.all([
      this.context.secrets.delete(this.secretKey(id, "password")),
      this.context.secrets.delete(this.secretKey(id, "passphrase"))
    ]);
  }

  private secretKey(id: string, field: "password" | "passphrase"): string {
    return `renodeWorkbench.session.${id}.${field}`;
  }

  private validateDraft(draft: SessionDraft, currentId?: string): void {
    if (!draft.name.trim()) {
      throw new Error("Session name is required.");
    }
    const normalizedName = draft.name.trim().toLowerCase();
    if (
      this.sessions.some((item) => item.id !== currentId && item.name.trim().toLowerCase() === normalizedName)
    ) {
      throw new Error(`Session name already exists: ${draft.name.trim()}`);
    }
    if (!draft.renodePath.trim()) {
      throw new Error("renodePath is required.");
    }
    if (!draft.workspace.trim()) {
      throw new Error("workspace is required.");
    }
    if (!Number.isInteger(draft.gdbPort) || draft.gdbPort <= 0 || draft.gdbPort > 65535) {
      throw new Error("gdbPort must be a valid TCP port.");
    }
    if (draft.type === "remote") {
      if (!draft.host?.trim()) {
        throw new Error("Remote session host is required.");
      }
      if (!draft.user?.trim()) {
        throw new Error("Remote session user is required.");
      }
      if (draft.port !== undefined && (!Number.isInteger(draft.port) || draft.port <= 0 || draft.port > 65535)) {
        throw new Error("Remote SSH port must be a valid TCP port.");
      }
    }
  }

  private normalizeSession(item: RenodeSession): RenodeSession {
    return {
      ...item,
      status: item.status ?? "idle",
      updatedAt: item.updatedAt ?? Date.now()
    };
  }
}
