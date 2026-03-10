import test from "node:test";
import assert from "node:assert/strict";
import { runLocalCommand } from "../infrastructure/local-command-runner";

test("runLocalCommand streams stdout and stderr while collecting final output", async () => {
  let streamedStdout = "";
  let streamedStderr = "";

  const result = await runLocalCommand(
    'node -e "process.stdout.write(\'hello\\n\'); process.stderr.write(\'warn\\n\')"',
    {
      onStdout: (chunk) => {
        streamedStdout += chunk;
      },
      onStderr: (chunk) => {
        streamedStderr += chunk;
      }
    }
  );

  assert.equal(result.code, 0);
  assert.equal(result.stdout, "hello\n");
  assert.equal(result.stderr, "warn\n");
  assert.equal(streamedStdout, "hello\n");
  assert.equal(streamedStderr, "warn\n");
});

test("runLocalCommand passes environment variables to the child process", async () => {
  const result = await runLocalCommand('node -e "process.stdout.write(process.env.TEST_UART_FLAG || \'\')"', {
    env: {
      ...process.env,
      TEST_UART_FLAG: "enabled"
    }
  });

  assert.equal(result.code, 0);
  assert.equal(result.stdout, "enabled");
});
