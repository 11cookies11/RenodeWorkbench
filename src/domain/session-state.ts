export const sessionStates = [
  "idle",
  "connecting",
  "connected",
  "renodeStarting",
  "renodeReady",
  "debugging",
  "error"
] as const;

export type SessionState = (typeof sessionStates)[number];

export type SessionAction =
  | "connect"
  | "sshOk"
  | "sshFail"
  | "startRenode"
  | "renodeReady"
  | "renodeStartFail"
  | "attachGdb"
  | "stopDebug"
  | "stopRenode"
  | "disconnect"
  | "reset";

const transitionTable: Record<SessionState, Partial<Record<SessionAction, SessionState>>> = {
  idle: {
    connect: "connecting"
  },
  connecting: {
    sshOk: "connected",
    sshFail: "error"
  },
  connected: {
    startRenode: "renodeStarting",
    disconnect: "idle"
  },
  renodeStarting: {
    renodeReady: "renodeReady",
    renodeStartFail: "error"
  },
  renodeReady: {
    attachGdb: "debugging",
    stopRenode: "connected",
    disconnect: "idle"
  },
  debugging: {
    stopDebug: "renodeReady"
  },
  error: {
    reset: "idle"
  }
};

export function canTransit(from: SessionState, action: SessionAction): boolean {
  return transitionTable[from][action] !== undefined;
}

export function transit(from: SessionState, action: SessionAction): SessionState {
  const next = transitionTable[from][action];
  if (!next) {
    throw new Error(`Invalid transition: ${from} --${action}--> ?`);
  }
  return next;
}
