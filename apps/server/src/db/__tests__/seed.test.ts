import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { DRIZZLE_PATH, setTestDb } from '../../__tests__/mock-db';
import { migrateDatabase } from '../migrate';
import { getSettings } from '../queries/server';
import { seedDatabase } from '../seed';

test('should expire files after a year on a new server', async () => {
  const sqlite = new Database(':memory:', { create: true, strict: true });
  const db = drizzle({ client: sqlite });

  await migrateDatabase(sqlite, db, DRIZZLE_PATH);

  setTestDb(db);

  await seedDatabase();

  const settings = await getSettings();

  sqlite.close();

  expect(settings.storageFileExpirationSeconds).toBe(31_536_000);
});
