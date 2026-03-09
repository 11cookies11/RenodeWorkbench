import net from "node:net";

export async function waitForTcpOpen(
  host: string,
  port: number,
  timeoutMs: number,
  pollIntervalMs: number
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "timeout";

  while (Date.now() < deadline) {
    try {
      await tryConnect(host, port, Math.min(1000, pollIntervalMs));
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(pollIntervalMs);
    }
  }

  throw new Error(`GDB port is not ready (${host}:${port}): ${lastError}`);
}

export async function probeTcpOpen(host: string, port: number, timeoutMs: number): Promise<boolean> {
  try {
    await tryConnect(host, port, timeoutMs);
    return true;
  } catch {
    return false;
  }
}

function tryConnect(host: string, port: number, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const done = (callback: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      socket.destroy();
      callback();
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => done(resolve));
    socket.once("timeout", () => done(() => reject(new Error("connect timeout"))));
    socket.once("error", (error) => done(() => reject(error)));
    socket.connect(port, host);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
