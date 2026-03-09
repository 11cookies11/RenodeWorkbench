import { ChildProcess, spawn } from "node:child_process";

export class LocalExecutor {
  private process: ChildProcess | undefined;

  public start(command: string, args: string[], cwd?: string): number {
    if (this.process && !this.process.killed) {
      throw new Error("A local process is already running.");
    }

    this.process = spawn(command, args, {
      cwd,
      windowsHide: true,
      detached: false
    });

    return this.process.pid ?? -1;
  }

  public stop(): void {
    if (!this.process) {
      return;
    }
    if (!this.process.killed) {
      this.process.kill();
    }
    this.process = undefined;
  }

  public isRunning(): boolean {
    return !!this.process && !this.process.killed;
  }
}
