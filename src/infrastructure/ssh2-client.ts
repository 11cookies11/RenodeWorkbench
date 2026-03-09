import { readFile } from "node:fs/promises";
import { Client, ConnectConfig, SFTPWrapper } from "ssh2";
import { RemoteConfig } from "./remote-executor";

export async function buildConnectConfig(config: RemoteConfig): Promise<ConnectConfig> {
  const connect: ConnectConfig = {
    host: config.host,
    port: config.port,
    username: config.user,
    readyTimeout: config.connectTimeoutMs
  };

  if (config.password) {
    connect.password = config.password;
  }
  if (config.identityFile) {
    connect.privateKey = await readFile(config.identityFile, "utf8");
  }

  return connect;
}

export async function withSshClient<T>(
  config: RemoteConfig,
  action: (client: Client) => Promise<T>
): Promise<T> {
  const client = new Client();
  const connect = await buildConnectConfig(config);

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const done = (fn: () => void) => {
      if (settled) {
        return;
      }
      settled = true;
      fn();
      client.end();
    };

    client.on("ready", async () => {
      try {
        const result = await action(client);
        done(() => resolve(result));
      } catch (error) {
        done(() => reject(error));
      }
    });
    client.on("error", (error) => {
      done(() => reject(error));
    });
    client.connect(connect);
  });
}

export function openSftp(client: Client): Promise<SFTPWrapper> {
  return new Promise<SFTPWrapper>((resolve, reject) => {
    client.sftp((error, sftp) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(sftp);
    });
  });
}
