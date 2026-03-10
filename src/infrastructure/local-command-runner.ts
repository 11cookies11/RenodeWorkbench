import { spawn } from "node:child_process";

export type LocalCommandResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

export type LocalCommandOptions = {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly onStdout?: (chunk: string) => void;
  readonly onStderr?: (chunk: string) => void;
};

export async function runLocalCommand(command: string, options?: LocalCommandOptions): Promise<LocalCommandResult> {
  return new Promise<LocalCommandResult>((resolve, reject) => {
    const child = spawn(command, {
      cwd: options?.cwd,
      env: options?.env,
      shell: true,
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      const chunk = data.toString();
      stdout += chunk;
      options?.onStdout?.(chunk);
    });
    child.stderr.on("data", (data) => {
      const chunk = data.toString();
      stderr += chunk;
      options?.onStderr?.(chunk);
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
