import { SessionStateStore } from "./session-state-store";

export class WorkflowOrchestrator {
  public constructor(private readonly stateStore: SessionStateStore) {}

  public connectRemote(): void {
    this.stateStore.apply("connect");
    this.stateStore.apply("sshOk");
  }

  public startSimulation(): void {
    this.stateStore.apply("startRenode");
    this.stateStore.apply("renodeReady");
  }

  public attachGdb(): void {
    this.stateStore.apply("attachGdb");
  }

  public stopSimulation(): void {
    const current = this.stateStore.getState();
    if (current === "debugging") {
      this.stateStore.apply("stopDebug");
    }
    if (this.stateStore.getState() === "renodeReady") {
      this.stateStore.apply("stopRenode");
    }
  }

  public diagnostics(): string {
    const history = this.stateStore
      .getHistory()
      .map((item) => `${item.from} --${item.action}--> ${item.to}`)
      .join("\n");
    return `state=${this.stateStore.getState()}\n${history || "no transitions yet"}`;
  }

  public recoverConnected(): void {
    if (this.stateStore.getState() !== "idle") {
      return;
    }
    this.stateStore.apply("connect");
    this.stateStore.apply("sshOk");
  }

  public recoverRenodeReady(): void {
    this.recoverConnected();
    if (this.stateStore.getState() === "connected") {
      this.stateStore.apply("startRenode");
      this.stateStore.apply("renodeReady");
    }
  }
}
