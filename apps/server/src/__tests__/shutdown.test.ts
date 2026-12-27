import { afterEach, expect, test } from 'bun:test';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';

const workerId = Number(process.env.BUN_TEST_WORKER_ID ?? 0);

let server: Bun.Subprocess | undefined;
let dataPath: string | undefined;

afterEach(async () => {
  server?.kill('SIGKILL');

  if (dataPath) {
    await fs.rm(dataPath, { recursive: true, force: true });
  }
});

const startServer = async () => {
  dataPath = await fs.mkdtemp(path.join(os.tmpdir(), 'sharkord-shutdown-'));

  // a file and not a pipe, the server crashes on its next log when nobody reads the pipe
  const output = Bun.file(path.join(dataPath, 'output.log'));

  server = Bun.spawn(['bun', path.join(import.meta.dir, '..', 'index.ts')], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      SHARKORD_DATA_PATH: dataPath,
      SHARKORD_PORT: String(21_000 + workerId),
      SHARKORD_WEBRTC_PORT: String(22_000 + workerId)
    },
    stdin: 'ignore',
    stdout: output,
    stderr: 'ignore'
  });

  while (server.exitCode === null) {
    const text = await output.text();

    if (text.includes('Interface:')) return server;

    await Bun.sleep(50);
  }

  throw new Error(`Server exited before it was ready: ${await output.text()}`);
};

test.each(['SIGTERM', 'SIGINT'] as const)(
  'should exit cleanly on the first %s',
  async (signal) => {
    const runningServer = await startServer();

    runningServer.kill(signal);

    expect(await runningServer.exited).toBe(0);
  }
);
