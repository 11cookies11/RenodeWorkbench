import { canTransit, SessionAction, SessionState, transit } from "../domain/session-state";

export type TransitionRecord = {
  readonly from: SessionState;
  readonly to: SessionState;
  readonly action: SessionAction;
  readonly at: Date;
};

export class SessionStateStore {
  private state: SessionState = "idle";
  private readonly history: TransitionRecord[] = [];
  private readonly listeners = new Set<(state: SessionState) => void>();

  public getState(): SessionState {
    return this.state;
  }

  public getHistory(): readonly TransitionRecord[] {
    return this.history;
  }

  public can(action: SessionAction): boolean {
    return canTransit(this.state, action);
  }

  public apply(action: SessionAction): SessionState {
    const from = this.state;
    const to = transit(from, action);
    this.state = to;
    this.history.push({
      from,
      to,
      action,
      at: new Date()
    });
    for (const listener of this.listeners) {
      listener(this.state);
    }
    return to;
  }

  public onChange(listener: (state: SessionState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
