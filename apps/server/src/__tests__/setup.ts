import { DEFAULT_RATE_LIMITERS } from '@sharkord/shared';
import type { Database } from 'bun:sqlite';
import { afterAll, afterEach, beforeAll, beforeEach, mock } from 'bun:test';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import fs from 'fs/promises';
import path from 'path';
import { config } from '../config';
import { clearCallsForTests } from '../helpers/calls';
import { DATA_PATH } from '../helpers/paths';
import { setRateLimits } from '../helpers/rate-limits';
import { clearVoiceMoveGrantsForTests } from '../helpers/voice-move-grants';
import { createHttpServer } from '../http';
import { pluginManager } from '../plugins';
import { drainActivityLogQueue } from '../queues/activity-log';
import { drainLoginsQueue } from '../queues/logins';
import { VoiceRuntime } from '../runtimes/voice';
import { loadMediasoup } from '../utils/mediasoup';
import { clearRateLimitersForTests } from '../utils/rate-limiters/rate-limiter';
import { clearUserSocketsForTests } from '../utils/wss';
import { createTestSqlite, setTestDb } from './mock-db';

/**
 * Global test setup - creates a fresh isolated database before each test.
 * This ensures tests don't interfere with each other.
 *
 * The database is:
 * 1. Copied in-memory from the template mock-db.ts migrated and seeded once (fast, isolated)
 * 2. Set as the mocked db (via setTestDb)
 * 3. Cleaned up after the test
 */

const DISABLE_CONSOLE = true;
const CLEANUP_AFTER_FINISH = true;

type TTestLogEntry = {
  level: 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'fatal';
  message: string;
};

// the suite silences the logger, which used to make "caught the error, logged it and carried
// on" indistinguishable from success. entries are collected here so a test can assert that a
// path really did fail quietly. cleared before every test by the beforeEach below
const testLogs: TTestLogEntry[] = [];

const findTestLog = (level: TTestLogEntry['level'], substring: string) =>
  testLogs.find(
    (entry) => entry.level === level && entry.message.includes(substring)
  );

if (DISABLE_CONSOLE) {
  const noop = () => {};

  global.console.log = noop;
  global.console.info = noop;
  global.console.warn = noop;
  global.console.debug = noop;

  const record =
    (level: TTestLogEntry['level']) =>
    (...args: unknown[]) => {
      testLogs.push({ level, message: args.map(String).join(' ') });
    };

  mock.module('../logger', () => ({
    logger: {
      info: record('info'),
      warn: record('warn'),
      error: record('error'),
      debug: record('debug'),
      trace: record('trace'),
      fatal: record('fatal')
    }
  }));
}

let tdb: BunSQLiteDatabase;
let sqlite: Database | null = null;
let testsBaseUrl: string;

// bun's node:http server drops a pooled keep alive socket on its own timer, and with tests
// firing requests back to back the next fetch lands on the dead socket as an ECONNRESET
const originalFetch = globalThis.fetch;

globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
    originalFetch(input, { ...init, keepalive: false }),
  originalFetch
);

beforeAll(async () => {
  const server = await createHttpServer(0);
  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Test HTTP server did not bind to a TCP port');
  }

  config.webRtc.port = 20_000 + Number(process.env.BUN_TEST_WORKER_ID ?? 0);

  await loadMediasoup();

  testsBaseUrl = `http://localhost:${address.port}`;
});

beforeEach(async () => {
  testLogs.length = 0;

  clearCallsForTests();
  clearRateLimitersForTests();
  setRateLimits(DEFAULT_RATE_LIMITERS);
  clearVoiceMoveGrantsForTests();
  VoiceRuntime.clearServerMutesForTests();
  clearUserSocketsForTests();

  if (sqlite) {
    try {
      sqlite.close();
    } catch {
      // ignore
    }
  }

  sqlite = createTestSqlite();
  tdb = drizzle({ client: sqlite });

  // updates the mocked db to use this new test database
  setTestDb(tdb);
});

afterEach(async () => {
  clearCallsForTests();

  // the plugin manager is a process wide singleton, so a plugin a test loaded would otherwise
  // keep its hooks running in every test file after it (a beforeFileSave hook rewriting uploads)
  await pluginManager.unloadPlugins();

  // a test that turns rate limiting off and fails before turning it back on would leave it off
  globalThis.disableRateLimiting = false;

  // spies replace exports on the shared module objects, so they have to be undone before the
  // next test, or the next test file, imports the stub instead of the real function
  mock.restore();

  // the queues outlive the test, so a job still in flight here would land in whichever database
  // the next test creates, or throw against a closed one. draining first is what keeps a queued
  // side effect inside the test that caused it
  await drainLoginsQueue();
  await drainActivityLogQueue();

  if (sqlite) {
    try {
      sqlite.close();
      sqlite = null;
    } catch {
      // ignore
    }
  }
});

afterAll(async () => {
  if (!CLEANUP_AFTER_FINISH) return;

  if (!path.basename(DATA_PATH).startsWith('data-test')) return;

  try {
    await fs.rm(DATA_PATH, { recursive: true });
  } catch {
    // ignore
  }
});

export { findTestLog, tdb, testLogs, testsBaseUrl };
