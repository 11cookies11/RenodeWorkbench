import test from "node:test";
import assert from "node:assert/strict";
import type * as vscode from "vscode";
import { RenodeSessionStore } from "../application/renode-session-store";
import type { SessionDraft } from "../domain/renode-session";

class FakeMemento implements vscode.Memento {
  private readonly values = new Map<string, unknown>();

  public get<T>(key: string): T | undefined;
  public get<T>(key: string, defaultValue: T): T;
  public get<T>(key: string, defaultValue?: T): T | undefined {
    if (this.values.has(key)) {
      return this.values.get(key) as T;
    }
    return defaultValue;
  }

  public async update(key: string, value: unknown): Promise<void> {
    this.values.set(key, value);
  }

  public keys(): readonly string[] {
    return [...this.values.keys()];
  }
}

class FakeSecretStorage implements vscode.SecretStorage {
  private readonly values = new Map<string, string>();
  public readonly onDidChange = (() => ({ dispose: () => undefined })) as vscode.Event<vscode.SecretStorageChangeEvent>;

  public async get(key: string): Promise<string | undefined> {
    return this.values.get(key);
  }

  public async store(key: string, value: string): Promise<void> {
    this.values.set(key, value);
  }

  public async delete(key: string): Promise<void> {
    this.values.delete(key);
  }

  public async keys(): Promise<string[]> {
    return [...this.values.keys()];
  }
}

function createContext(): vscode.ExtensionContext {
  const fake = {
    workspaceState: new FakeMemento(),
    secrets: new FakeSecretStorage(),
    subscriptions: []
  };

  return fake as unknown as vscode.ExtensionContext;
}

function buildDraft(overrides: Partial<SessionDraft> = {}): SessionDraft {
  return {
    name: "local-dev",
    type: "local",
    renodePath: "renode",
    workspace: "/tmp/project",
    gdbPort: 3333,
    ...overrides
  };
}

test("session store creates and selects session", () => {
  const store = new RenodeSessionStore(createContext());
  const created = store.create(buildDraft());

  assert.equal(store.list().length, 1);
  assert.equal(store.getActiveId(), created.id);
  assert.equal(store.getActive()?.name, "local-dev");
});

test("session store updates session", () => {
  const store = new RenodeSessionStore(createContext());
  const created = store.create(buildDraft());

  const updated = store.update(
    created.id,
    buildDraft({
      name: "local-ci",
      gdbPort: 4444
    })
  );

  assert.equal(updated.name, "local-ci");
  assert.equal(updated.gdbPort, 4444);
});

test("session store rejects duplicate names", () => {
  const store = new RenodeSessionStore(createContext());
  store.create(buildDraft({ name: "local-dev" }));

  assert.throws(
    () => store.create(buildDraft({ name: "local-dev" })),
    /Session name already exists: local-dev/
  );
});

test("session store enforces remote required fields", () => {
  const store = new RenodeSessionStore(createContext());
  assert.throws(
    () =>
      store.create(
        buildDraft({
          type: "remote"
        })
      ),
    /Remote session host is required/)
  ;
});

test("session store writes and reads secrets", async () => {
  const context = createContext();
  const store = new RenodeSessionStore(context);
  const created = store.create(
    buildDraft({
      type: "remote",
      host: "192.168.1.8",
      user: "root"
    })
  );

  await store.setSessionSecret(created.id, "p@ss", "phrase");
  const secret = await store.getSessionSecret(created.id);

  assert.equal(secret.password, "p@ss");
  assert.equal(secret.passphrase, "phrase");
});
