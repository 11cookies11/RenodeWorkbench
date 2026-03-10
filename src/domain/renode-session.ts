import { randomUUID } from "node:crypto";

export type SessionType = "local" | "remote";

export const sessionStatuses = [
  "idle",
  "checking",
  "starting",
  "running",
  "debugging",
  "stopped",
  "error"
] as const;

export type SessionStatus = (typeof sessionStatuses)[number];

export type RemoteAuthMethod = "agent" | "password" | "key";

export interface RemoteAuth {
  readonly method: RemoteAuthMethod;
  readonly keyPath?: string;
}

export interface RenodeSession {
  readonly id: string;
  readonly name: string;
  readonly type: SessionType;
  readonly renodePath: string;
  readonly workspace: string;
  readonly buildCommand?: string;
  readonly scriptPath?: string;
  readonly remoteRescPath?: string;
  readonly firmwarePath?: string;
  readonly replPath?: string;
  readonly gdbPort: number;
  readonly extraArgs?: readonly string[];
  readonly host?: string;
  readonly user?: string;
  readonly port?: number;
  readonly auth?: RemoteAuth;
  readonly status: SessionStatus;
  readonly lastMessage?: string;
  readonly lastError?: string;
  readonly updatedAt: number;
}

export interface SessionDraft {
  readonly id?: string;
  readonly name: string;
  readonly type: SessionType;
  readonly renodePath: string;
  readonly workspace: string;
  readonly buildCommand?: string;
  readonly scriptPath?: string;
  readonly remoteRescPath?: string;
  readonly firmwarePath?: string;
  readonly replPath?: string;
  readonly gdbPort: number;
  readonly extraArgs?: readonly string[];
  readonly host?: string;
  readonly user?: string;
  readonly port?: number;
  readonly auth?: RemoteAuth;
}

export function createSessionFromDraft(draft: SessionDraft): RenodeSession {
  const now = Date.now();
  return {
    id: draft.id ?? randomUUID(),
    name: draft.name.trim(),
    type: draft.type,
    renodePath: draft.renodePath.trim(),
    workspace: draft.workspace.trim(),
    buildCommand: normalizeOptional(draft.buildCommand),
    scriptPath: normalizeOptional(draft.scriptPath),
    remoteRescPath: normalizeOptional(draft.remoteRescPath),
    firmwarePath: normalizeOptional(draft.firmwarePath),
    replPath: normalizeOptional(draft.replPath),
    gdbPort: draft.gdbPort,
    extraArgs: draft.extraArgs?.filter((item) => item.trim().length > 0),
    host: normalizeOptional(draft.host),
    user: normalizeOptional(draft.user),
    port: draft.port,
    auth: draft.auth,
    status: "idle",
    updatedAt: now
  };
}

export function updateSessionFromDraft(current: RenodeSession, draft: SessionDraft): RenodeSession {
  const next = createSessionFromDraft({
    ...draft,
    id: current.id
  });
  return {
    ...current,
    ...next,
    status: current.status,
    lastError: current.lastError,
    lastMessage: current.lastMessage,
    updatedAt: Date.now()
  };
}

function normalizeOptional(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
