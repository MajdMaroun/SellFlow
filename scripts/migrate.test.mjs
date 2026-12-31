import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  checksum,
  discoverMigrations,
  runMigrations,
} from './migrate.mjs';

function createMigrationDirectory(migrations) {
  const root = mkdtempSync(join(tmpdir(), 'sellflow-migrations-'));

  for (const migration of migrations) {
    const directory = join(root, migration.name);

    mkdirSync(directory);

    writeFileSync(
      join(directory, 'migration.sql'),
      migration.sql,
    );
  }

  return root;
}

function createMockDatabase(applied = []) {
  const history = new Map(
    applied.map(({ name, checksum }) => [name, checksum]),
  );

  const calls = [];
  let transaction = false;

  const db = {
    async query(sql, params = []) {
      const normalized = sql.trim().replace(/\s+/g, ' ');

      calls.push({ sql: normalized, params });

      if (normalized.startsWith('SELECT pg_advisory_lock')) {
        return { rows: [] };
      }

      if (normalized.startsWith('SELECT pg_advisory_unlock')) {
        return { rows: [{ pg_advisory_unlock: true }] };
      }

      if (normalized.startsWith('CREATE TABLE')) {
        return { rows: [] };
      }

      if (normalized.startsWith('ALTER TABLE')) {
        return { rows: [] };
      }

      if (normalized.startsWith('SELECT name, checksum')) {
        return {
          rows: [...history.entries()].map(([name, checksum]) => ({
            name,
            checksum,
          })),
        };
      }

      if (normalized === 'BEGIN') {
        transaction = true;
        return { rows: [] };
      }

      if (normalized === 'COMMIT') {
        transaction = false;
        return { rows: [] };
      }

      if (normalized === 'ROLLBACK') {
        transaction = false;
        return { rows: [] };
      }

      if (normalized.startsWith('UPDATE schema_migrations')) {
        history.set(params[1], params[0]);
        return { rows: [] };
      }

      if (normalized.startsWith('INSERT INTO schema_migrations')) {
        history.set(params[0], params[1]);
        return { rows: [] };
      }

      return { rows: [] };
    },
  };

  return {
    db,
    history,
    calls,
    get transaction() {
      return transaction;
    },
  };
}

test('checksum generates a consistent SHA-256 hash', () => {
  const first = checksum('SELECT 1;');
  const second = checksum('SELECT 1;');

  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, checksum('SELECT 2;'));
});

test('discovers migrations in sorted order', () => {
  const directory = createMigrationDirectory([
    { name: '0002_second', sql: 'SELECT 2;' },
    { name: '0001_first', sql: 'SELECT 1;' },
  ]);

  try {
    const migrations = discoverMigrations(directory);

    assert.deepEqual(
      migrations.map((migration) => migration.name),
      ['0001_first', '0002_second'],
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects duplicate migration sequence numbers', () => {
  const directory = createMigrationDirectory([
    { name: '0001_first', sql: 'SELECT 1;' },
    { name: '0001_second', sql: 'SELECT 2;' },
  ]);

  try {
    assert.throws(
      () => discoverMigrations(directory),
      /Duplicate migration sequence number/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('applies a new migration exactly once', async () => {
  const migrations = [
    {
      name: '0001_first',
      sql: 'SELECT 1;',
      checksum: checksum('SELECT 1;'),
    },
  ];

  const mock = createMockDatabase();

  await runMigrations(mock.db, migrations);
  await runMigrations(mock.db, migrations);

  assert.equal(mock.history.size, 1);

  assert.equal(
    mock.history.get('0001_first'),
    checksum('SELECT 1;'),
  );

  assert.equal(
    mock.calls.filter((call) => call.sql === 'BEGIN').length,
    1,
  );
});

test('rejects a modified applied migration', async () => {
  const mock = createMockDatabase([
    {
      name: '0001_first',
      checksum: checksum('SELECT 1;'),
    },
  ]);

  const migrations = [
    {
      name: '0001_first',
      sql: 'SELECT 2;',
      checksum: checksum('SELECT 2;'),
    },
  ];

  await assert.rejects(
    () => runMigrations(mock.db, migrations),
    /Migration checksum mismatch/,
  );

  assert.equal(
    mock.calls.some((call) => call.sql === 'BEGIN'),
    false,
  );
});

test('rejects an applied migration missing from repository', async () => {
  const mock = createMockDatabase([
    {
      name: '0001_removed',
      checksum: checksum('SELECT 1;'),
    },
  ]);

  await assert.rejects(
    () => runMigrations(mock.db, []),
    /Applied migration is missing from repository/,
  );
});

test('rolls back a failed migration', async () => {
  const migration = {
    name: '0001_failure',
    sql: 'INVALID SQL;',
    checksum: checksum('INVALID SQL;'),
  };

  const mock = createMockDatabase();

  const originalQuery = mock.db.query;

  mock.db.query = async (sql, params = []) => {
    if (sql === migration.sql) {
      throw new Error('Simulated SQL failure');
    }

    return originalQuery(sql, params);
  };

  await assert.rejects(
    () => runMigrations(mock.db, [migration]),
    /Simulated SQL failure/,
  );

  assert.equal(
    mock.calls.some((call) => call.sql === 'ROLLBACK'),
    true,
  );

  assert.equal(mock.history.size, 0);
  assert.equal(mock.transaction, false);
});

test('releases advisory lock after failure', async () => {
  const mock = createMockDatabase([
    {
      name: '0001_first',
      checksum: checksum('SELECT 1;'),
    },
  ]);

  await assert.rejects(
    () =>
      runMigrations(mock.db, [
        {
          name: '0001_first',
          sql: 'SELECT 2;',
          checksum: checksum('SELECT 2;'),
        },
      ]),
    /Migration checksum mismatch/,
  );

  assert.equal(
    mock.calls.some((call) =>
      call.sql.startsWith('SELECT pg_advisory_unlock'),
    ),
    true,
  );
});