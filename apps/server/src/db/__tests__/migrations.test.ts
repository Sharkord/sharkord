import { Database } from 'bun:sqlite';
import { afterAll, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import fs from 'fs';
import path from 'path';
import { findTestLog, testLogs } from '../../__tests__/setup';
import { config } from '../../config';
import {
  BACKUPS_PATH,
  SRC_MIGRATIONS_PATH,
  TMP_PATH
} from '../../helpers/paths';
import { migrateDatabase } from '../migrate';

// the guard on migrateDatabase's pragma order. a rebuild migration (create __new_x, copy,
// drop x, rename) fires every child foreign key action on the drop unless foreign keys are
// off, and the `PRAGMA foreign_keys=OFF` drizzle writes into those files cannot do it: the
// migrator runs each migration in a transaction and sqlite makes the pragma a no-op inside
// one. this runs the real chain over real rows and proves they survive it
const REBUILD_MIGRATION = '0018_message_parent_reply_foreign_keys';

const workDir = path.join(TMP_PATH, 'migration-fk-test');

const buildPartialMigrationsFolder = (upToExclusive: string) => {
  const folder = path.join(workDir, 'partial');

  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.join(folder, 'meta'), { recursive: true });

  const journal = JSON.parse(
    fs.readFileSync(
      path.join(SRC_MIGRATIONS_PATH, 'meta', '_journal.json'),
      'utf-8'
    )
  ) as { entries: { idx: number; tag: string }[] };

  const cutoff = journal.entries.findIndex(
    (entry) => entry.tag === upToExclusive
  );

  expect(cutoff).toBeGreaterThan(0);

  journal.entries = journal.entries.slice(0, cutoff);

  // only the sql and the journal: the migrator never reads the snapshots, and the
  // hand-written data migrations do not all have one
  for (const entry of journal.entries) {
    fs.copyFileSync(
      path.join(SRC_MIGRATIONS_PATH, `${entry.tag}.sql`),
      path.join(folder, `${entry.tag}.sql`)
    );
  }

  fs.writeFileSync(
    path.join(folder, 'meta', '_journal.json'),
    JSON.stringify(journal)
  );

  return folder;
};

// the real chain with a broken migration appended, so the failure lands after a full run of
// working ones rather than on the first statement the migrator sees
const buildBrokenTailFolder = () => {
  const folder = path.join(workDir, 'broken-tail');

  fs.rmSync(folder, { recursive: true, force: true });
  fs.mkdirSync(path.join(folder, 'meta'), { recursive: true });

  const journal = JSON.parse(
    fs.readFileSync(
      path.join(SRC_MIGRATIONS_PATH, 'meta', '_journal.json'),
      'utf-8'
    )
  ) as { entries: { idx: number; when: number; tag: string }[] };

  for (const entry of journal.entries) {
    fs.copyFileSync(
      path.join(SRC_MIGRATIONS_PATH, `${entry.tag}.sql`),
      path.join(folder, `${entry.tag}.sql`)
    );
  }

  const last = journal.entries.at(-1)!;

  journal.entries.push({
    ...last,
    idx: last.idx + 1,
    when: last.when + 1000,
    tag: '9999_broken'
  });

  fs.writeFileSync(path.join(folder, '9999_broken.sql'), 'THIS IS NOT SQL;');
  fs.writeFileSync(
    path.join(folder, 'meta', '_journal.json'),
    JSON.stringify(journal)
  );

  return folder;
};

afterAll(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
});

describe('migrations', () => {
  // the pragma is turned off for the whole migration run, so the only thing that turns it
  // back on is the finally. a failed migration that left it off would give the process a
  // connection with no cascades and no constraint enforcement at all
  test('should turn foreign keys back on when a migration fails', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbPath = path.join(workDir, `fk-fail-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    const brokenFolder = path.join(workDir, 'broken');

    fs.rmSync(brokenFolder, { recursive: true, force: true });
    fs.mkdirSync(path.join(brokenFolder, 'meta'), { recursive: true });
    fs.writeFileSync(
      path.join(brokenFolder, 'meta', '_journal.json'),
      JSON.stringify({
        version: '7',
        dialect: 'sqlite',
        entries: [
          {
            idx: 0,
            version: '6',
            when: 1,
            tag: '0000_broken',
            breakpoints: true
          }
        ]
      })
    );
    fs.writeFileSync(
      path.join(brokenFolder, '0000_broken.sql'),
      'THIS IS NOT SQL;'
    );

    const foreignKeysOn = () =>
      (sqlite.query('PRAGMA foreign_keys').get() as { foreign_keys: number })
        .foreign_keys === 1;

    testLogs.length = 0;

    await expect(migrateDatabase(sqlite, db, brokenFolder)).rejects.toThrow();

    expect(foreignKeysOn()).toBe(true);

    // the sqlite error alone does not say which file it came from, and the rollback wipes
    // the one table that could be asked afterwards
    const reported = findTestLog('error', 'Migration failed while applying');

    expect(reported).toBeDefined();
    expect(reported!.message).toContain('0000_broken');
    expect(reported!.message).toContain('rolled back');

    sqlite.close();
  });

  // a failed batch must leave the schema where the previous server version expects it,
  // which is what makes reverting the binary a real recovery path
  test('should apply nothing when a migration late in the batch fails', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const folder = buildBrokenTailFolder();
    const dbPath = path.join(workDir, `broken-tail-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    await expect(migrateDatabase(sqlite, db, folder)).rejects.toThrow();

    const tables = (
      sqlite
        .query(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
        )
        .all() as { name: string }[]
    ).map((table) => table.name);

    expect(tables).not.toContain('users');
    expect(
      (
        sqlite.query('SELECT count(*) c FROM __drizzle_migrations').get() as {
          c: number;
        }
      ).c
    ).toBe(0);

    sqlite.close();

    for (const name of fs
      .readdirSync(BACKUPS_PATH)
      .filter((entry) => entry.startsWith(path.basename(dbPath)))) {
      fs.rmSync(path.join(BACKUPS_PATH, name), { force: true });
    }
  });

  // migrations run with foreign keys off, and sqlite never revalidates existing rows when
  // the pragma comes back on, so a dangling reference a migration leaves behind is silent
  test('should name each migration it applies, once', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbPath = path.join(workDir, `log-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    // setup.ts migrates a fresh database before every test, so the buffer already holds a
    // full chain's worth of these lines. cleared before each run rather than once at the top
    testLogs.length = 0;

    // stop short of the rebuild, so the rest of the chain is left to report on a second run
    await migrateDatabase(
      sqlite,
      db,
      buildPartialMigrationsFolder(REBUILD_MIGRATION)
    );

    expect(findTestLog('info', 'Migration 0000')).toBeDefined();
    expect(
      findTestLog('info', `Migration ${REBUILD_MIGRATION} ran`)
    ).toBeUndefined();

    testLogs.length = 0;

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    expect(
      findTestLog('info', `Migration ${REBUILD_MIGRATION} ran`)
    ).toBeDefined();

    // nothing is pending now, so a third run must name nothing at all
    testLogs.length = 0;

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    expect(findTestLog('info', 'Migration')).toBeUndefined();
    expect(findTestLog('debug', 'No migrations to run')).toBeDefined();

    sqlite.close();
  });

  test('should snapshot the database before applying pending migrations', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbName = `backup-${Date.now()}.sqlite`;
    const dbPath = path.join(workDir, dbName);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    // stop short of 0023, the migration that adds users.token_version
    await migrateDatabase(
      sqlite,
      db,
      buildPartialMigrationsFolder('0023_users_token_version')
    );

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    const created = fs
      .readdirSync(BACKUPS_PATH)
      .filter((name) => name.startsWith(dbName))
      .sort();

    expect(created).toHaveLength(2);
    expect(created.at(-1)).toContain('before-0023_users_token_version');

    const hasTokenVersion = (target: Database) =>
      (
        target.query('PRAGMA table_info(users)').all() as { name: string }[]
      ).some((column) => column.name === 'token_version');

    const backup = new Database(path.join(BACKUPS_PATH, created.at(-1)!));

    expect(hasTokenVersion(backup)).toBe(false);
    expect(hasTokenVersion(sqlite)).toBe(true);

    backup.close();
    sqlite.close();

    for (const name of created) {
      fs.rmSync(path.join(BACKUPS_PATH, name), { force: true });
    }
  });

  // a restart loop on a broken migration would otherwise write a full copy of the database
  // per attempt, all of them identical because the failure rolls back
  test('should not snapshot twice for the same pending migration', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const folder = buildBrokenTailFolder();
    const dbName = `retry-${Date.now()}.sqlite`;
    const dbPath = path.join(workDir, dbName);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    await expect(migrateDatabase(sqlite, db, folder)).rejects.toThrow();
    await expect(migrateDatabase(sqlite, db, folder)).rejects.toThrow();
    await expect(migrateDatabase(sqlite, db, folder)).rejects.toThrow();

    const created = fs
      .readdirSync(BACKUPS_PATH)
      .filter((name) => name.startsWith(dbName));

    expect(created).toHaveLength(1);

    sqlite.close();

    for (const name of created) {
      fs.rmSync(path.join(BACKUPS_PATH, name), { force: true });
    }
  });

  test('should not snapshot when server.backupDatabase is off', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbName = `no-backup-${Date.now()}.sqlite`;
    const sqlite = new Database(path.join(workDir, dbName), {
      create: true,
      strict: true
    });
    const db = drizzle({ client: sqlite });

    const original = config.server.backupDatabase;

    config.server.backupDatabase = false;
    testLogs.length = 0;

    try {
      await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

      const created = fs
        .readdirSync(BACKUPS_PATH)
        .filter((name) => name.startsWith(dbName));

      expect(created).toHaveLength(0);
      expect(findTestLog('warn', 'server.backupDatabase off')).toBeDefined();
    } finally {
      config.server.backupDatabase = original;
      sqlite.close();
    }
  });

  test('should report rows left pointing at rows that do not exist', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbPath = path.join(workDir, `fk-check-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    try {
      await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

      expect(findTestLog('error', 'rows that do not exist')).toBeUndefined();

      sqlite.run('PRAGMA foreign_keys = OFF;');
      sqlite.run(
        `INSERT INTO channels (id, type, name, private, is_dm_channel, position, created_at)
         VALUES (1, 'TEXT', 'general', 0, 0, 0, 1)`
      );
      sqlite.run(
        `INSERT INTO messages (id, content, user_id, channel_id, created_at)
         VALUES (1, 'orphan', 999, 1, 1)`
      );
      sqlite.run('PRAGMA foreign_keys = ON;');

      await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

      const reported = findTestLog('error', 'rows that do not exist');

      expect(reported).toBeDefined();
      expect(reported!.message).toContain('messages');
    } finally {
      sqlite.close();
    }
  });

  test('SDK v3 disables plugins with obsolete overrides and retains page and notification grants', async () => {
    const sqlite = new Database(':memory:');
    const db = drizzle({ client: sqlite });
    const partial = buildPartialMigrationsFolder('0046_plugin_permissions_v3');

    await migrateDatabase(sqlite, db, partial);

    sqlite.run(`INSERT INTO roles (id, name, is_persistent, is_default, created_at)
      VALUES (2, 'Member', 1, 1, 1)`);
    sqlite.run(
      `INSERT INTO plugin_data (plugin_id, enabled) VALUES ('a', 1), ('b', 1)`
    );
    sqlite.run(`INSERT INTO plugin_capabilities VALUES
      ('a', 'command', 'ping', 'restricted', 1),
      ('a', 'action', 'ping', 'restricted', 1),
      ('a', 'http_route', 'GET /ping', 'restricted', 1),
      ('a', 'component', 'full_screen', 'restricted', 1),
      ('b', 'notification', 'notifications', 'restricted', 1)`);
    sqlite.run(`INSERT INTO plugin_capability_roles
      SELECT plugin_id, type, name, 2, 1 FROM plugin_capabilities`);

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    const states = sqlite.query(
      'SELECT plugin_id, enabled FROM plugin_data ORDER BY plugin_id'
    );
    const grants = sqlite.query(
      'SELECT plugin_id, name, role_id FROM plugin_capability_roles ORDER BY plugin_id'
    );
    const modes = sqlite.query(
      'SELECT name FROM plugin_capabilities ORDER BY plugin_id'
    );

    expect(states.all()).toEqual([
      { plugin_id: 'a', enabled: 0 },
      { plugin_id: 'b', enabled: 1 }
    ]);
    expect(grants.all()).toEqual([
      { plugin_id: 'a', name: 'pages', role_id: 2 },
      { plugin_id: 'b', name: 'notifications', role_id: 2 }
    ]);
    expect(modes.all()).toEqual([{ name: 'pages' }, { name: 'notifications' }]);

    sqlite.close();
  });

  test('preserves owner visibility only for previously granted components', async () => {
    const sqlite = new Database(':memory:');
    const db = drizzle({ client: sqlite });
    const partial = buildPartialMigrationsFolder(
      '0045_grant_owner_plugin_components'
    );

    await migrateDatabase(sqlite, db, partial);

    sqlite.run(
      `INSERT INTO roles (id, name, is_persistent, is_default, created_at)
       VALUES (1, 'Owner', 1, 0, 1), (2, 'Member', 1, 1, 1)`
    );
    sqlite.run(
      `INSERT INTO plugin_capabilities VALUES
       ('a', 'component', 'background', 'restricted', 1),
       ('b', 'component', 'background', 'restricted', 1),
       ('a', 'command', 'ping', 'restricted', 1)`
    );
    sqlite.run(
      `INSERT INTO plugin_capability_roles VALUES
       ('a', 'component', 'background', 2, 1),
       ('a', 'command', 'ping', 2, 1)`
    );

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    const grants = sqlite.query(
      'SELECT plugin_id, type, name FROM plugin_capability_roles WHERE role_id = 1'
    );

    expect(grants.all()).toEqual([
      { plugin_id: 'a', type: 'component', name: 'background' }
    ]);

    sqlite.close();
  });

  test('should not expire anything on a server that already existed', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbPath = path.join(workDir, `file-expiration-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    await migrateDatabase(
      sqlite,
      db,
      buildPartialMigrationsFolder('0054_file_expiration')
    );

    sqlite.run(
      `INSERT INTO settings (name, server_id, allow_new_users, storage_uploads_enabled, storage_quota, storage_upload_max_file_size, storage_space_quota_by_user, storage_overflow_action, enable_plugins)
       VALUES ('server', 'id', 1, 1, 1, 1, 1, 'prevent', 0)`
    );
    sqlite.run(
      `INSERT INTO channels (id, type, name, private, is_dm_channel, position, created_at)
       VALUES (1, 'TEXT', 'general', 0, 0, 0, 1)`
    );
    sqlite.run(
      `INSERT INTO files (id, name, original_name, md5, user_id, size, mime_type, extension, created_at)
       VALUES (1, 'a.png', 'a.png', 'md5', 1, 1, 'image/png', '.png', 1)`
    );
    sqlite.run(
      `INSERT INTO messages (id, content, channel_id, created_at) VALUES (1, 'root', 1, 1)`
    );
    sqlite.run(
      `INSERT INTO message_files (message_id, file_id, created_at) VALUES (1, 1, 1)`
    );

    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    expect(
      sqlite.query('SELECT message_id, file_id FROM message_files').all()
    ).toEqual([{ message_id: 1, file_id: 1 }]);
    expect(
      sqlite.query('SELECT storage_file_expiration_seconds FROM settings').all()
    ).toEqual([{ storage_file_expiration_seconds: null }]);
    expect(sqlite.query('SELECT expires_at FROM files').all()).toEqual([
      { expires_at: null }
    ]);
    expect(sqlite.query('SELECT files_expired FROM messages').all()).toEqual([
      { files_expired: 0 }
    ]);

    sqlite.close();
  });

  test('should not cascade away message relations when rebuilding a table', async () => {
    fs.mkdirSync(workDir, { recursive: true });

    const dbPath = path.join(workDir, `fk-${Date.now()}.sqlite`);
    const sqlite = new Database(dbPath, { create: true, strict: true });
    const db = drizzle({ client: sqlite });

    // bring the schema to the state a real server was on before the rebuild landed
    await migrateDatabase(
      sqlite,
      db,
      buildPartialMigrationsFolder(REBUILD_MIGRATION)
    );

    sqlite.run(
      `INSERT INTO channels (id, type, name, private, is_dm_channel, position, created_at)
       VALUES (1, 'TEXT', 'general', 0, 0, 0, 1)`
    );
    sqlite.run(
      `INSERT INTO users (id, identity, password, name, last_login_at, created_at)
       VALUES (1, 'reader', 'x', 'Reader', 1, 1)`
    );
    sqlite.run(
      `INSERT INTO files (id, name, original_name, md5, user_id, size, mime_type, extension, created_at)
       VALUES (1, 'a.png', 'a.png', 'md5', 1, 1, 'image/png', '.png', 1)`
    );
    sqlite.run(
      `INSERT INTO messages (id, content, user_id, channel_id, created_at)
       VALUES (1, 'root', 1, 1, 1), (2, 'reply', 1, 1, 2)`
    );
    sqlite.run(`UPDATE messages SET reply_to_message_id = 1 WHERE id = 2`);
    sqlite.run(
      `INSERT INTO message_files (message_id, file_id, created_at) VALUES (1, 1, 1)`
    );
    sqlite.run(
      `INSERT INTO message_reactions (message_id, user_id, emoji, created_at)
       VALUES (1, 1, '👍', 1)`
    );
    sqlite.run(
      `INSERT INTO channel_read_states (user_id, channel_id, last_read_message_id, last_read_at)
       VALUES (1, 1, 2, 1)`
    );

    // now the rest of the chain, through the helper every boot path uses
    await migrateDatabase(sqlite, db, SRC_MIGRATIONS_PATH);

    const count = (sql: string) => (sqlite.query(sql).get() as { c: number }).c;

    expect(count('SELECT COUNT(*) c FROM messages')).toBe(2);
    expect(count('SELECT COUNT(*) c FROM message_files')).toBe(1);
    expect(count('SELECT COUNT(*) c FROM message_reactions')).toBe(1);
    expect(
      count(
        'SELECT COUNT(*) c FROM messages WHERE reply_to_message_id IS NOT NULL'
      )
    ).toBe(1);
    expect(
      count(
        'SELECT COUNT(*) c FROM channel_read_states WHERE last_read_message_id IS NOT NULL'
      )
    ).toBe(1);

    sqlite.close();
  });
});
