type CommandStatus = "ok" | "error";

type CommandRecord = {
  readonly command: string;
  readonly status: CommandStatus;
  readonly detail: string;
  readonly at: Date;
};

export class DiagnosticsService {
  private readonly logs: string[] = [];
  private readonly commands: CommandRecord[] = [];

  public constructor(
    private readonly maxLogs: number = 50,
    private readonly maxCommands: number = 30
  ) {}

  public recordLog(line: string): void {
    this.logs.push(line);
    this.trim(this.logs, this.maxLogs);
  }

  public recordCommand(command: string, status: CommandStatus, detail: string): void {
    this.commands.push({ command, status, detail, at: new Date() });
    this.trim(this.commands, this.maxCommands);
  }

  public render(header: string, stateInfo: string): string {
    const commandLines =
      this.commands.length === 0
        ? "none"
        : this.commands
            .map((item) => `[${item.status}] ${item.command} - ${item.detail} (${item.at.toISOString()})`)
            .join("\n");
    const logLines = this.logs.length === 0 ? "none" : this.logs.join("\n");

    return [
      "=== Renode Workbench Diagnostics ===",
      header,
      stateInfo,
      "--- Recent Commands ---",
      commandLines,
      "--- Recent Logs ---",
      logLines
    ].join("\n");
  }

  private trim<T>(items: T[], max: number): void {
    if (items.length <= max) {
      return;
    }
    items.splice(0, items.length - max);
  }
}
