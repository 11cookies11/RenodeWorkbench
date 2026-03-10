import { spawn } from "node:child_process";

export type LocalCommandResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export async function runLocalCommand(command: string, cwd?: string): Promise<LocalCommandResult> {
  return new Promise<LocalCommandResult>((resolve, reject) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      stdout += data.toString();
    });
    child.stderr.on("data", (data) => {
      stderr += data.toString();
    });
    child.on("error", (error) => {
      reject(error);
    });
    child.on("close", (code) => {
      resolve({
        code: code ?? -1,
        stdout,
        stderr
      });
    });
  });
}
