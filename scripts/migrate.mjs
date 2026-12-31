import { createHash } from 'node:crypto';
import {
  readdirSync,
  readFileSync,
  existsSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import pg from 'pg';

export const MIGRATIONS_DIR = resolve(
  process.env.MIGRATIONS_DIR ??
  'packages/database/prisma/migrations',
);

export const LOCK_ID = '731942680125';

export function checksum(content) {
  return createHash('sha256').update(content).digest('hex');
}

export function discoverMigrations(directory = MIGRATIONS_DIR) {
  if (!existsSync(directory)) {
    throw new Error(`Migrations directory not found: ${directory}`);
  }

  const entries = readdirSync(directory, { withFileTypes: true });

  const migrations = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  if (migrations.length === 0) {
    throw new Error('No database migrations were found');
  }

  const seenPrefixes = new Set();

  return migrations.map((name) => {
    if (!/^\d{4}_[a-z0-9_]+$/.test(name)) {
      throw new Error(`Invalid migration directory name: ${name}`);
    }

    const prefix = name.slice(0, 4);

    if (seenPrefixes.has(prefix)) {
      throw new Error(`Duplicate migration sequence number: ${prefix}`);
    }

    seenPrefixes.add(prefix);

    const file = join(directory, name, 'migration.sql');

    if (!existsSync(file)) {
      throw new Error(`Missing migration.sql in ${name}`);
    }

    const sql = readFileSync(file, 'utf8');

    return {
      name,
      sql,
      checksum: checksum(sql),
    };
  });
}

export async function runMigrations(db, migrations) {
  let locked = false;

  try {
    await db.query('SELECT pg_advisory_lock($1::bigint)', [LOCK_ID]);
    locked = true;

    await db.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await db.query(`
      ALTER TABLE schema_migrations
      ADD COLUMN IF NOT EXISTS checksum text
    `);

    await db.query(`
      ALTER TABLE schema_migrations
      ADD COLUMN IF NOT EXISTS applied_at timestamptz NOT NULL DEFAULT now()
    `);

    const history = await db.query(
      'SELECT name, checksum FROM schema_migrations ORDER BY name',
    );

    const appliedMap = new Map(
      history.rows.map((row) => [row.name, row.checksum]),
    );

    const available = new Set(migrations.map((migration) => migration.name));

    for (const name of appliedMap.keys()) {
      if (!available.has(name)) {
        throw new Error(
          `Applied migration is missing from repository: ${name}`,
        );
      }
    }

    // Validate all applied migrations before applying anything new.
    for (const migration of migrations) {
      if (!appliedMap.has(migration.name)) continue;

      const recordedChecksum = appliedMap.get(migration.name);

      if (recordedChecksum === null) {
        await db.query(
          `UPDATE schema_migrations
           SET checksum = $1
           WHERE name = $2 AND checksum IS NULL`,
          [migration.checksum, migration.name],
        );

        console.log(`baselined checksum: ${migration.name}`);
      } else if (recordedChecksum !== migration.checksum) {
        throw new Error(
          `Migration checksum mismatch: ${migration.name}. ` +
          'An already-applied migration has been modified.',
        );
      }
    }

    for (const migration of migrations) {
      if (appliedMap.has(migration.name)) continue;

      await db.query('BEGIN');

      try {
        await db.query(migration.sql);

        await db.query(
          `INSERT INTO schema_migrations (name, checksum)
           VALUES ($1, $2)`,
          [migration.name, migration.checksum],
        );

        await db.query('COMMIT');

        console.log(`applied: ${migration.name}`);
        appliedMap.set(migration.name, migration.checksum);
      } catch (error) {
        try {
          await db.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            'Migration failed and rollback also failed.',
          );
        }

        throw error;
      }
    }

    console.log('Database migrations completed successfully.');
  } finally {
    if (locked) {
      await db.query(
        'SELECT pg_advisory_unlock($1::bigint)',
        [LOCK_ID],
      );
    }
  }
}

// Execute only when invoked directly, not when imported by tests.
const isDirectExecution =
  process.argv[1] &&
  import.meta.url === new URL(`file://${resolve(process.argv[1]).replaceAll('\\', '/')}`).href;

if (isDirectExecution) {
  if (!process.env.ADMIN_DATABASE_URL) {
    throw new Error('ADMIN_DATABASE_URL is required');
  }

  const migrations = discoverMigrations();

  const db = new pg.Client({
    connectionString: process.env.ADMIN_DATABASE_URL,
    connectionTimeoutMillis: 5000,
    application_name: 'sellflow-migrations',
  });

  try {
    await db.connect();
    await runMigrations(db, migrations);
  } finally {
    await db.end();
  }
}