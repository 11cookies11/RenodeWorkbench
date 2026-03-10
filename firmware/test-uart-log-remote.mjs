import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { argv, env, exit } from "node:process";
import { Client } from "ssh2";

function parseArgs(rawArgs) {
  const parsed = {};
  for (let index = 0; index < rawArgs.length; index += 1) {
    const token = rawArgs[index];
    if (!token.startsWith("--")) {
      continue;
    }
    const key = token.slice(2);
    const next = rawArgs[index + 1];
    if (!next || next.startsWith("--")) {
      parsed[key] = "true";
      continue;
    }
    parsed[key] = next;
    index += 1;
  }
  return parsed;
}

async function loadSessionConfig(sessionId) {
  const text = await readFile(join(process.cwd(), ".vscode", "renode-sessions.json"), "utf8");
  const parsed = JSON.parse(text);
  const selectedId = sessionId || parsed.activeSessionId;
  const session = Array.isArray(parsed.sessions)
    ? parsed.sessions.find((item) => item && item.id === selectedId)
    : undefined;

  if (!session) {
    throw new Error(`Remote session not found: ${selectedId || "(active session missing)"}`);
  }
  if (session.type !== "remote") {
    throw new Error(`Session ${session.id} is not remote.`);
  }
  return session;
}

async function buildConnectConfig(session, args) {
  const connect = {
    host: args.host || session.host,
    port: Number(args.port || session.port || 22),
    username: args.user || session.user,
    readyTimeout: Number(args.timeoutMs || 10000)
  };

  const password = args.password || env.RENODE_REMOTE_PASSWORD;
  const identityFile = args.identityFile || session.auth?.keyPath || env.RENODE_REMOTE_KEY;

  if (password) {
    connect.password = password;
    return connect;
  }

  if (identityFile) {
    connect.privateKey = await readFile(identityFile, "utf8");
    return connect;
  }

  throw new Error(
    "Remote credentials missing. Provide --password, set RENODE_REMOTE_PASSWORD, or use --identityFile."
  );
}

function connectSsh(connect) {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let settled = false;

    const done = (fn) => {
      if (settled) {
        return;
      }
      settled = true;
      fn();
    };

    client.on("ready", () => done(() => resolve(client)));
    client.on("error", (error) => done(() => reject(error)));
    client.connect(connect);
  });
}

function execCommand(client, command) {
  return new Promise((resolve, reject) => {
    client.exec(command, (error, stream) => {
      if (error) {
        reject(error);
        return;
      }
      let stdout = "";
      let stderr = "";
      let exitCode = 0;

      stream.on("data", (chunk) => {
        stdout += chunk.toString();
      });
      stream.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });
      stream.on("close", (code) => {
        exitCode = code ?? 0;
        resolve({ code: exitCode, stdout, stderr });
      });
    });
  });
}

function openSftp(client) {
  return new Promise((resolve, reject) => {
    client.sftp((error, sftp) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(sftp);
    });
  });
}

function fastPut(sftp, localPath, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.fastPut(localPath, remotePath, (error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function unlink(sftp, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.unlink(remotePath, (error) => {
      if (!error || String(error.message || "").includes("No such file")) {
        resolve();
        return;
      }
      reject(error);
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollRemoteLog(client, remoteLog, expectedHeartbeats, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastDump = "";

  while (Date.now() < deadline) {
    const result = await execCommand(client, `cat "${remoteLog.replace(/"/g, '\\"')}" 2>/dev/null || true`);
    const text = result.stdout.replace(/\0/g, "");
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const bootSeen = lines.includes("[BOOT] stm32f103 uart log test ready");
    const heartbeatCount = lines.filter((line) =>
      /^\[UART\] heartbeat \d+: hello from usart2 on renode$/.test(line)
    ).length;

    if (text !== lastDump) {
      lastDump = text;
      for (const line of lines) {
        if (
          line === "[BOOT] stm32f103 uart log test ready" ||
          /^\[UART\] heartbeat \d+: hello from usart2 on renode$/.test(line)
        ) {
          process.stdout.write(`[uart] ${line}\n`);
        }
      }
    }

    if (bootSeen && heartbeatCount >= expectedHeartbeats) {
      return { bootSeen, heartbeatCount, lines };
    }

    await sleep(500);
  }

  throw new Error(`UART log timeout. Captured log: ${lastDump.replace(/\s+/g, " ").trim()}`);
}

async function main() {
  const args = parseArgs(argv.slice(2));
  const session = await loadSessionConfig(args.sessionId);
  const connect = await buildConnectConfig(session, args);
  const client = await connectSsh(connect);
  const sftp = await openSftp(client);

  const remoteWorkspace = args.workspace || session.workspace;
  const timeoutMs = Number(args.timeoutMs || 20000);
  const expectedHeartbeats = Number(args.expectedHeartbeats || 2);
  const localElf = join(process.cwd(), "build", "firmware.elf");
  const remoteElf = `${remoteWorkspace}/${basename(localElf)}`;
  const remoteResc = `${remoteWorkspace}/uart-log-test.resc`;
  const remoteLog = `${remoteWorkspace}/uart-log-test.log`;
  const remoteUartLog = `${remoteWorkspace}/uart-output.log`;

  const resc = [
    "using sysbus",
    "",
    'mach create "stm32f103-uart-demo"',
    "machine LoadPlatformDescription @platforms/cpus/stm32f103.repl",
    "",
    `sysbus LoadELF @${remoteElf}`,
    "",
    `sysbus.usart2 CreateFileBackend @${remoteUartLog} true`,
    "",
    "start",
    "",
    "macro reset_demo",
    '"""',
    `    sysbus LoadELF @${remoteElf}`,
    "    cpu Reset",
    '"""'
  ].join("\n");

  try {
    process.stdout.write("[step] ensure local firmware build exists\n");
    await readFile(localElf);

    process.stdout.write("[step] ensure remote workspace exists\n");
    const mkdirResult = await execCommand(client, `mkdir -p "${remoteWorkspace.replace(/"/g, '\\"')}"`);
    if (mkdirResult.code !== 0) {
      throw new Error(`Failed to create remote workspace: ${mkdirResult.stderr || mkdirResult.stdout}`);
    }

    process.stdout.write("[step] upload ELF and temporary RESC\n");
    await fastPut(sftp, localElf, remoteElf);

    const tempRescLocal = join(process.cwd(), "build", "uart-log-test.remote.resc");
    await import("node:fs/promises").then((fs) => fs.writeFile(tempRescLocal, resc, "ascii"));
    await fastPut(sftp, tempRescLocal, remoteResc);
    await execCommand(client, `rm -f "${remoteUartLog.replace(/"/g, '\\"')}" || true`);

    process.stdout.write("[step] stop any previous Renode instance\n");
    await execCommand(client, "pkill -x renode || true");

    process.stdout.write("[step] start remote Renode\n");
    const startCommand =
      `nohup ${session.renodePath} --disable-gui --hide-monitor --execute "i @${remoteResc}" > ${remoteLog} 2>&1 < /dev/null &`;
    const startResult = await execCommand(client, startCommand);
    if (startResult.code !== 0) {
      throw new Error(`Failed to start remote Renode: ${startResult.stderr || startResult.stdout}`);
    }

    process.stdout.write("[step] capture UART output from remote UART file backend\n");
    const result = await pollRemoteLog(client, remoteUartLog, expectedHeartbeats, timeoutMs);

    if (!result.bootSeen) {
      throw new Error("Boot banner not observed.");
    }
    if (result.heartbeatCount < expectedHeartbeats) {
      throw new Error(`Expected ${expectedHeartbeats} heartbeats, observed ${result.heartbeatCount}.`);
    }

    process.stdout.write("Remote UART log test passed.\n");
  } finally {
    try {
      await execCommand(client, "pkill -x renode || true");
    } catch {
    }
    try {
      await unlink(sftp, remoteResc);
    } catch {
    }
    try {
      await execCommand(client, `rm -f "${remoteUartLog.replace(/"/g, '\\"')}" || true`);
    } catch {
    }
    client.end();
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  exit(1);
});
