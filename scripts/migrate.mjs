// Works on Windows, macOS and Linux. Needs no psql.
import { readdirSync, readFileSync } from 'node\:fs';
import pg from 'pg';

const db = new pg.Client({
connectionString: process.env.ADMIN_DATABASE_URL,
});

await db.connect();

try {
await db.query(
'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)',
);

const done = new Set(
(
await db.query('SELECT name FROM schema_migrations')
).rows.map((r) => r.name),
);

if (
!done.size &&
(await db.query("SELECT to_regclass('public.users') t")).rows[0].t
) {
await db.query(
"INSERT INTO schema_migrations VALUES ('0001_foundation')",
);
done.add('0001_foundation');
}

const dir = 'packages/database/prisma/migrations';

for (const name of readdirSync(dir).sort()) {
if (done.has(name)) continue;

await db.query('BEGIN');

try {
  await db.query(
    readFileSync(`${dir}/${name}/migration.sql`, 'utf8'),
  );

  await db.query(
    'INSERT INTO schema_migrations VALUES ($1)',
    [name],
  );

  await db.query('COMMIT');
  console.log('applied', name);
} catch (error) {
  await db.query('ROLLBACK');
  throw error;
}

}

const password = decodeURIComponent(
new URL(process.env.DATABASE_URL).password,
);

await db.query(`     DO $$     BEGIN       IF NOT EXISTS (         SELECT 1 FROM pg_roles WHERE rolname = 'sellflow_app'       ) THEN         CREATE ROLE sellflow_app NOLOGIN NOSUPERUSER NOBYPASSRLS;       END IF;     END     $$;   `);

const result = await db.query(
"SELECT format('ALTER ROLE sellflow_app LOGIN PASSWORD %L', $1) AS sql",
[password],
);

await db.query(result.rows[0].sql);

console.log('Database role configured successfully.');
} finally {
await db.end();
}
